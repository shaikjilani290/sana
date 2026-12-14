import { Injectable, Logger } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import {
  Commission,
  CommissionReversal,
  MatrixNode,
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
import { SettingsService } from '../settings/settings.service';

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

  constructor(
    private readonly wallet: WalletService,
    private readonly settings: SettingsService,
  ) {}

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

    const settlementDays = await this.settings.settlementPeriodDays();
    const availableAt = new Date(Date.now() + settlementDays * 86400 * 1000);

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
        status: reason ? CommissionStatus.SKIPPED : CommissionStatus.PENDING,
        skippedReason: reason,
        availableAt: reason ? null : availableAt,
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
        await this.wallet.applyEntry(manager, {
          userId: beneficiary!.id,
          bucket: WalletBucket.PENDING,
          direction: WalletDirection.CREDIT,
          amount,
          type: WalletTransactionType.COMMISSION_PENDING,
          description: `Level ${level} commission on invoice ${sale.invoiceReference}`,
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
          status: CommissionStatus.PENDING,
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
    const now = new Date();
    const rows = await manager
      .createQueryBuilder(Commission, 'c')
      .where('c.status = :status', { status: CommissionStatus.PENDING })
      .andWhere('c.availableAt IS NOT NULL AND c.availableAt <= :now', { now })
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
