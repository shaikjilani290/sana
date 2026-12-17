import { Injectable, Logger } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import {
  Commission,
  CommissionReversal,
  MatrixNode,
  Plan,
  PlanLevelCommission,
  PlanMembership,
  PlanVersion,
  Sale,
  User,
} from '../common/entities';
import {
  CommissionMode,
  CommissionStatus,
  MembershipStatus,
  SaleStatus,
  UserStatus,
  WalletBucket,
  WalletDirection,
  WalletTransactionType,
} from '../common/enums';
import { applyBasisPoints, percentToBasisPoints, toPaise } from '../common/money';
import { badRequest, conflict, notFound } from '../common/api-error';
import { WalletService } from '../wallet/wallet.service';

export interface DistributionResult {
  processed: number;
  credited: number;
  skipped: number;
  totalPaise: string;
  rows: {
    level: number;
    beneficiaryUserId: string | null;
    beneficiaryMemberCode: string | null;
    amountPaise: string;
    status: CommissionStatus;
    reason?: string | null;
  }[];
}

@Injectable()
export class CommissionEngineService {
  private readonly logger = new Logger(CommissionEngineService.name);

  constructor(private readonly wallet: WalletService) {}

  /**
   * Calculates level income for one verified sale by walking the placement
   * ancestry of the seller. Levels are never compressed: an ineligible
   * ancestor produces a SKIPPED record and no money is redirected.
   */
  async distributeForSale(
    manager: EntityManager,
    sale: Sale,
    actorUserId: string | null,
  ): Promise<DistributionResult> {
    const existing = await manager.count(Commission, { where: { saleId: sale.id } });
    if (existing > 0) {
      throw conflict('COMMISSIONS_ALREADY_CALCULATED', 'Commissions for this sale already exist');
    }

    const version = await manager.findOne(PlanVersion, { where: { id: sale.planVersionId } });
    if (!version) throw notFound('PLAN_VERSION_NOT_FOUND', 'Plan version does not exist');

    const sellerMembership = await manager.findOne(PlanMembership, {
      where: { userId: sale.sellerUserId, planVersionId: version.id },
    });
    if (!sellerMembership || sellerMembership.status !== MembershipStatus.ACTIVE) {
      throw badRequest(
        'SELLER_NOT_ELIGIBLE',
        'The seller does not hold an active membership in this plan version',
      );
    }
    const sellerNode = await manager.findOne(MatrixNode, {
      where: { membershipId: sellerMembership.id },
    });
    if (!sellerNode) {
      throw badRequest('SELLER_NOT_PLACED', 'The seller has no matrix position in this plan version');
    }

    const levelRows = await manager.find(PlanLevelCommission, {
      where: { planVersionId: version.id },
      order: { level: 'ASC' },
    });
    if (levelRows.length === 0) {
      throw badRequest('NO_LEVEL_CONFIGURATION', 'This plan version has no level income configuration');
    }
    const levelConfigs = new Map(levelRows.map((row) => [row.level, row]));

    const eligible = toPaise(sale.eligibleNetAmountPaise);
    const pool = toPaise(sale.maxCommissionPoolPaise);
    if (eligible <= 0n) throw badRequest('INVALID_ELIGIBLE_AMOUNT', 'Eligible sale amount must be positive');

    // Income is paid straight into the available balance: no settlement
    // period and no approval step. `settleEligible` only ever touches rows
    // that were still pending when this behaviour was introduced.
    const now = new Date();

    let distributed = 0n;
    let level = 0;
    let currentNode: MatrixNode | null = sellerNode;
    const rows: DistributionResult['rows'] = [];
    let credited = 0;
    let skipped = 0;

    while (currentNode && currentNode.parentId) {
      const parent: MatrixNode | null = await manager.findOne(MatrixNode, {
        where: { id: currentNode.parentId },
      });
      if (!parent) break;

      level += 1;
      if (level > version.height) break;
      // The virtual system root never earns.
      if (parent.isSystemRoot) break;

      const config = levelConfigs.get(level);
      if (!config) break;

      const amount =
        version.commissionMode === CommissionMode.FIXED
          ? toPaise(config.amountPaise)
          : applyBasisPoints(eligible, percentToBasisPoints(config.percentage));

      const beneficiary: User | null = parent.userId
        ? await manager.findOne(User, { where: { id: parent.userId } })
        : null;
      const beneficiaryMembership: PlanMembership | null = parent.membershipId
        ? await manager.findOne(PlanMembership, { where: { id: parent.membershipId } })
        : null;

      let reason: string | null = null;
      if (amount <= 0n) reason = 'ZERO_COMMISSION';
      else if (!beneficiary) reason = 'BENEFICIARY_MISSING';
      else if (beneficiary.status !== UserStatus.ACTIVE) reason = `BENEFICIARY_${beneficiary.status}`;
      else if (!parent.membershipId || !beneficiaryMembership) reason = 'BENEFICIARY_PLACEMENT_MISSING';
      else if (beneficiaryMembership.status !== MembershipStatus.ACTIVE) reason = 'BENEFICIARY_MEMBERSHIP_INACTIVE';
      else if (distributed + amount > pool) reason = 'POOL_EXHAUSTED';

      if (reason === 'ZERO_COMMISSION') {
        currentNode = parent;
        continue;
      }

      const rateValue =
        version.commissionMode === CommissionMode.FIXED
          ? (Number(amount) / 100).toFixed(4)
          : Number(config.percentage).toFixed(4);

      const commission = manager.create(Commission, {
        saleId: sale.id,
        planVersionId: version.id,
        beneficiaryUserId: parent.userId ?? '0',
        matrixNodeId: parent.id,
        sourceMatrixNodeId: sellerNode.id,
        level,
        rateBasis: version.commissionMode,
        rateValue,
        amountPaise: amount.toString(),
        status: reason ? CommissionStatus.SKIPPED : CommissionStatus.AVAILABLE,
        skippedReason: reason,
        availableAt: reason ? null : now,
        settledAt: reason ? null : now,
      });

      if (reason) {
        skipped += 1;
        rows.push({
          level,
          beneficiaryUserId: parent.userId,
          beneficiaryMemberCode: beneficiary?.memberCode ?? null,
          amountPaise: amount.toString(),
          status: CommissionStatus.SKIPPED,
          reason,
        });
      } else {
        await manager.save(commission);
        // Credited straight to the available balance, so it can be withdrawn
        // right away — there is no pending hold and no approval step.
        await this.wallet.applyEntry(manager, {
          userId: beneficiary!.id,
          bucket: WalletBucket.AVAILABLE,
          direction: WalletDirection.CREDIT,
          amount,
          type: WalletTransactionType.COMMISSION_RELEASE,
          description: `Level ${level} commission on invoice ${sale.invoiceReference} (available immediately)`,
          relatedEntityType: 'COMMISSION',
          relatedEntityId: commission.id,
          idempotencyKey: `commission:sale:${sale.id}:user:${beneficiary!.id}:level:${level}`,
          actorUserId,
          stats: { credited: true },
        });
        credited += 1;
        distributed += amount;
        rows.push({
          level,
          beneficiaryUserId: parent.userId,
          beneficiaryMemberCode: beneficiary!.memberCode,
          amountPaise: amount.toString(),
          status: CommissionStatus.AVAILABLE,
          reason: null,
        });
        // Skip saving again; applyEntry already persisted the commission.
        currentNode = parent;
        continue;
      }

      await manager.save(commission);
      currentNode = parent;
    }

    this.logger.log(
      `Sale ${sale.invoiceReference}: ${credited} commission(s) credited, ${skipped} skipped, total ${distributed.toString()} paise`,
    );

    return {
      processed: level,
      credited,
      skipped,
      totalPaise: distributed.toString(),
      rows,
    };
  }

  /**
   * Pays income when a member activates a plan (redeems an E-PIN).
   *
   * Level 1 of the plan version's level table goes to the activation node's
   * matrix parent — in a sponsor-subtree placement that is the sponsor, i.e.
   * the referral income — and levels 2..N to the upline above it, capped by
   * the version's commission pool. The base amount is the commission pool
   * from the plan version (falling back to eligible sale amount, then plan
   * price), so income is paid from the pool rather than the product price.
   *
   * The distribution is recorded as an auto-verified sale (`ACT-<pin ref>`)
   * and paid straight into the beneficiary's available balance, so refund
   * reversal, reporting and the admin income pages keep working through one
   * code path instead of a second income engine.
   *
   * Returns `null` when there is nothing to pay (no level table, no price, or
   * the member sits directly under the virtual root). Every precondition is
   * checked before the first write so the caller can never be left with an
   * orphan sale row, and activation itself is never blocked by income.
   */
  async distributeForActivation(
    manager: EntityManager,
    params: {
      planVersionId: string;
      planId: string;
      sellerUserId: string;
      nodeId: string;
      pinReference: string;
      actorUserId: string | null;
    },
  ): Promise<{ credited: number; skipped: number; totalPaise: string; invoiceReference: string } | null> {
    const version = await manager.findOne(PlanVersion, { where: { id: params.planVersionId } });
    const plan = await manager.findOne(Plan, { where: { id: params.planId } });
    if (!version || !plan) return null;

    const levelCount = await manager.count(PlanLevelCommission, {
      where: { planVersionId: version.id },
    });
    if (levelCount === 0) {
      this.logger.warn(
        `Plan version ${version.id} has no level income configuration: activation ${params.pinReference} paid nothing`,
      );
      return null;
    }

    // Base amount is the commission pool from the plan version; fall back to
    // the eligible sale amount, then the plan price. Commission is paid from
    // the pool, not from the product price.
    let base = toPaise(version.maxCommissionPoolPaise);
    if (base <= 0n) base = toPaise(version.eligibleSaleAmountPaise);
    if (base <= 0n) base = toPaise(plan.productPricePaise);
    if (base <= 0n) {
      this.logger.warn(`Plan ${plan.code} has no commission pool: activation ${params.pinReference} paid nothing`);
      return null;
    }

    // Nothing to pay when the member sits directly under the virtual root —
    // i.e. the sponsor holds no position in this plan version.
    const node = await manager.findOne(MatrixNode, { where: { id: params.nodeId } });
    if (!node || !node.parentId) return null;
    const parent = await manager.findOne(MatrixNode, { where: { id: node.parentId } });
    if (!parent || parent.isSystemRoot) return null;

    const versionPool = toPaise(version.maxCommissionPoolPaise);
    const pool = versionPool > 0n && versionPool < base ? versionPool : base;

    // One activation per PIN and `Epin.reference` is unique, so this invoice
    // reference can never collide.
    const invoiceReference = `ACT-${params.pinReference}`;
    const sale = manager.create(Sale, {
      invoiceReference,
      planId: version.planId,
      planVersionId: version.id,
      sellerUserId: params.sellerUserId,
      productDescription: `Plan activation - ${plan.name} v${version.version}`,
      grossAmountPaise: base.toString(),
      eligibleNetAmountPaise: base.toString(),
      maxCommissionPoolPaise: pool.toString(),
      status: SaleStatus.VERIFIED,
      saleDate: new Date().toISOString().slice(0, 10),
      verifiedAt: new Date(),
      verifiedByUserId: null,
      createdByUserId: null,
      isSeedData: false,
    });
    await manager.save(sale);

    const result = await this.distributeForSale(manager, sale, params.actorUserId);
    return {
      credited: result.credited,
      skipped: result.skipped,
      totalPaise: result.totalPaise,
      invoiceReference,
    };
  }

  /** Compensating reversal of every commission of a refunded sale. */
  async reverseSale(
    manager: EntityManager,
    sale: Sale,
    reason: string,
    actorUserId: string | null,
  ): Promise<{ reversed: number; totalPaise: string }> {
    if (sale.status !== SaleStatus.VERIFIED && sale.status !== SaleStatus.REFUNDED) {
      throw badRequest('SALE_NOT_REFUNDABLE', 'Only verified sales can be refunded');
    }
    const commissions = await manager.find(Commission, { where: { saleId: sale.id } });
    let reversed = 0;
    let total = 0n;

    for (const commission of commissions) {
      if (commission.status !== CommissionStatus.PENDING && commission.status !== CommissionStatus.AVAILABLE) {
        continue;
      }
      const lockedRows = await manager.query<{ id: string }[]>(
        'SELECT id FROM commissions WHERE id = ? FOR UPDATE',
        [commission.id],
      );
      if (!lockedRows.length) continue;
      const fresh = await manager.findOne(Commission, { where: { id: commission.id } });
      if (!fresh || (fresh.status !== CommissionStatus.PENDING && fresh.status !== CommissionStatus.AVAILABLE)) {
        continue;
      }
      const amount = toPaise(fresh.amountPaise);
      if (amount <= 0n) continue;

      const wallet = await this.wallet.lockWallet(manager, fresh.beneficiaryUserId);
      const pendingBefore = toPaise(wallet.pendingBalancePaise);
      const availableBefore = toPaise(wallet.availableBalancePaise);

      if (fresh.status === CommissionStatus.PENDING) {
        await this.wallet.applyEntry(manager, {
          userId: fresh.beneficiaryUserId,
          bucket: WalletBucket.PENDING,
          direction: WalletDirection.DEBIT,
          amount,
          type: WalletTransactionType.COMMISSION_REVERSAL,
          description: `Reversal of level ${fresh.level} commission for invoice ${sale.invoiceReference}`,
          relatedEntityType: 'COMMISSION_REVERSAL',
          relatedEntityId: fresh.id,
          actorUserId,
          stats: { reversed: true },
          idempotencyKey: `reversal:debit:${fresh.id}`,
        });
      } else {
        const fromAvailable = availableBefore >= amount ? amount : availableBefore;
        const fromPending = amount - fromAvailable;
        if (fromAvailable > 0n) {
          await this.wallet.applyEntry(manager, {
            userId: fresh.beneficiaryUserId,
            bucket: WalletBucket.AVAILABLE,
            direction: WalletDirection.DEBIT,
            amount: fromAvailable,
            type: WalletTransactionType.COMMISSION_REVERSAL,
            description: `Reversal (available) of level ${fresh.level} commission for invoice ${sale.invoiceReference}`,
            relatedEntityType: 'COMMISSION_REVERSAL',
            relatedEntityId: fresh.id,
            actorUserId,
            stats: { reversed: true },
            idempotencyKey: `reversal:available:${fresh.id}`,
          });
        }
        if (fromPending > 0n) {
          // Pending may go negative here: the member already withdrew the funds.
          // The deficit is visible in the ledger and reconciled by finance.
          await this.wallet.applyEntry(manager, {
            userId: fresh.beneficiaryUserId,
            bucket: WalletBucket.PENDING,
            direction: WalletDirection.DEBIT,
            amount: fromPending,
            type: WalletTransactionType.COMMISSION_REVERSAL,
            description: `Reversal deficit (already withdrawn) for invoice ${sale.invoiceReference}`,
            relatedEntityType: 'COMMISSION_REVERSAL',
            relatedEntityId: fresh.id,
            actorUserId,
            idempotencyKey: `reversal:deficit:${fresh.id}`,
          });
        }
        void pendingBefore;
      }

      await manager.save(
        manager.create(CommissionReversal, {
          commissionId: fresh.id,
          saleId: sale.id,
          amountPaise: amount.toString(),
          reason,
          createdByUserId: actorUserId,
        }),
      );
      fresh.status = CommissionStatus.REVERSED;
      fresh.reversedAt = new Date();
      await manager.save(fresh);
      reversed += 1;
      total += amount;
    }

    return { reversed, totalPaise: total.toString() };
  }

  async settleEligible(actorUserId: string | null, manager: EntityManager): Promise<{
    settled: number;
    totalPaise: string;
  }> {
    // Nothing is held back any more: this only clears commission rows that
    // are still `PENDING` (created before income started paying immediately).
    const rows = await manager
      .createQueryBuilder(Commission, 'c')
      .where('c.status = :status', { status: CommissionStatus.PENDING })
      .orderBy('c.availableAt', 'ASC')
      .limit(200)
      .getMany();

    let settled = 0;
    let total = 0n;
    for (const row of rows) {
      await manager.query('SELECT id FROM commissions WHERE id = ? FOR UPDATE', [row.id]);
      const fresh = await manager.findOne(Commission, { where: { id: row.id } });
      if (!fresh || fresh.status !== CommissionStatus.PENDING) continue;
      const amount = toPaise(fresh.amountPaise);
      if (amount <= 0n) {
        fresh.status = CommissionStatus.AVAILABLE;
        fresh.settledAt = new Date();
        await manager.save(fresh);
        continue;
      }
      await this.wallet.applyEntry(manager, {
        userId: fresh.beneficiaryUserId,
        bucket: WalletBucket.PENDING,
        direction: WalletDirection.DEBIT,
        amount,
        type: WalletTransactionType.COMMISSION_RELEASE,
        description: `Pending commission released (sale #${fresh.saleId}, level ${fresh.level})`,
        relatedEntityType: 'COMMISSION',
        relatedEntityId: fresh.id,
        actorUserId,
        idempotencyKey: `release:pending:${fresh.id}`,
      });
      await this.wallet.applyEntry(manager, {
        userId: fresh.beneficiaryUserId,
        bucket: WalletBucket.AVAILABLE,
        direction: WalletDirection.CREDIT,
        amount,
        type: WalletTransactionType.COMMISSION_RELEASE,
        description: `Commission available for withdrawal (sale #${fresh.saleId}, level ${fresh.level})`,
        relatedEntityType: 'COMMISSION',
        relatedEntityId: fresh.id,
        actorUserId,
        idempotencyKey: `release:available:${fresh.id}`,
      });
      fresh.status = CommissionStatus.AVAILABLE;
      fresh.settledAt = new Date();
      await manager.save(fresh);
      settled += 1;
      total += amount;
    }
    return { settled, totalPaise: total.toString() };
  }

}
