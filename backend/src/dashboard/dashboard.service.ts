import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  Commission,
  Epin,
  EpinRedemption,
  MatrixNode,
  Plan,
  PlanMembership,
  PlanVersion,
  Sale,
  User,
  Wallet,
  WalletTransaction,
  WithdrawalRequest,
} from '../common/entities';
import { PlanStatus, UserRole, UserStatus, WithdrawalStatus } from '../common/enums';
import { notFound } from '../common/api-error';
import { toPaise } from '../common/money';
import { env } from '../config/env';
import { SettingsService } from '../settings/settings.service';

function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

@Injectable()
export class DashboardService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Wallet) private readonly wallets: Repository<Wallet>,
    @InjectRepository(Plan) private readonly plans: Repository<Plan>,
    @InjectRepository(PlanVersion) private readonly versions: Repository<PlanVersion>,
    @InjectRepository(PlanMembership) private readonly memberships: Repository<PlanMembership>,
    @InjectRepository(MatrixNode) private readonly nodes: Repository<MatrixNode>,
    @InjectRepository(Epin) private readonly epins: Repository<Epin>,
    @InjectRepository(Sale) private readonly sales: Repository<Sale>,
    @InjectRepository(Commission) private readonly commissions: Repository<Commission>,
    @InjectRepository(WithdrawalRequest) private readonly withdrawals: Repository<WithdrawalRequest>,
    @InjectRepository(WalletTransaction) private readonly transactions: Repository<WalletTransaction>,
    @InjectRepository(EpinRedemption) private readonly redemptions: Repository<EpinRedemption>,
    private readonly settings: SettingsService,
  ) {}

  private async groupCounts<T extends { status?: string }>(
    rows: { status: string; count: string; sum?: string }[],
  ): Promise<Record<string, { count: number; totalPaise: string }>> {
    const out: Record<string, { count: number; totalPaise: string }> = {};
    for (const row of rows) out[row.status] = { count: Number(row.count), totalPaise: row.sum ?? '0' };
    void ({} as T);
    return out;
  }

  async admin() {
    const [memberRows, pinRows, saleRows, commissionRows, withdrawalRows, liabilityRow, planCount, publishedPlanCount, bankPending] =
      await Promise.all([
        this.users.query(`SELECT status, COUNT(*) AS count FROM users WHERE role = 'MEMBER' GROUP BY status`),
        this.epins.query(`SELECT status, COUNT(*) AS count FROM epins GROUP BY status`),
        this.sales.query(
          `SELECT status, COUNT(*) AS count, COALESCE(SUM(eligible_net_amount_paise),0) AS sum FROM sales GROUP BY status`,
        ),
        this.commissions.query(
          `SELECT status, COUNT(*) AS count, COALESCE(SUM(amount_paise),0) AS sum FROM commissions GROUP BY status`,
        ),
        this.withdrawals.query(
          `SELECT status, COUNT(*) AS count, COALESCE(SUM(amount_paise),0) AS sum FROM withdrawal_requests GROUP BY status`,
        ),
        this.wallets.query(
          `SELECT COALESCE(SUM(available_balance_paise + pending_balance_paise + held_balance_paise),0) AS total FROM wallets`,
        ),
        this.plans.count(),
        this.plans.count({ where: { status: PlanStatus.PUBLISHED } }),
        this.users.query(
          `SELECT COUNT(*) AS count FROM user_bank_accounts WHERE verification_status = 'PENDING'`,
        ),
      ]);

    const members = await this.groupCounts<{ status?: string }>(memberRows);
    const pins = await this.groupCounts<{ status?: string }>(pinRows);
    const sales = await this.groupCounts<{ status?: string }>(saleRows);
    const commissions = await this.groupCounts<{ status?: string }>(commissionRows);
    const withdrawals = await this.groupCounts<{ status?: string }>(withdrawalRows);

    const totalMembers =
      (members.ACTIVE?.count ?? 0) +
      (members.INACTIVE?.count ?? 0) +
      (members.SUSPENDED?.count ?? 0) +
      (members.BLOCKED?.count ?? 0);

    const [registrationTrend, commissionTrend, planPerformance] = await Promise.all([
      this.registrationTrend(30),
      this.commissionTrend(30),
      this.planPerformance(),
    ]);

    const [recentRegistrations, recentActivations, pendingWithdrawals, recentTransactions] =
      await Promise.all([
        this.users.find({
          where: { role: UserRole.MEMBER },
          order: { createdAt: 'DESC' },
          take: 6,
        }),
        this.redemptions.find({ order: { redeemedAt: 'DESC' }, take: 6 }),
        this.withdrawals.find({
          where: { status: WithdrawalStatus.PENDING },
          order: { requestedAt: 'ASC' },
          take: 5,
        }),
        this.transactions.find({ order: { createdAt: 'DESC' }, take: 8 }),
      ]);

    const activationUserIds = [...new Set(recentActivations.map((a) => a.userId))];
    const activationUsers = activationUserIds.length ? await this.users.findByIds(activationUserIds) : [];
    const withdrawalUserIds = [...new Set(pendingWithdrawals.map((w) => w.userId))];
    const withdrawalUsers = withdrawalUserIds.length ? await this.users.findByIds(withdrawalUserIds) : [];
    const transactionUserIds = [...new Set(recentTransactions.map((t) => t.userId))];
    const transactionUsers = transactionUserIds.length ? await this.users.findByIds(transactionUserIds) : [];

    return {
      stats: {
        totalMembers,
        activeMembers: members.ACTIVE?.count ?? 0,
        inactiveMembers: members.INACTIVE?.count ?? 0,
        suspendedMembers: members.SUSPENDED?.count ?? 0,
        totalPlans: planCount,
        publishedPlans: publishedPlanCount,
        availablePins: (pins.UNUSED?.count ?? 0) + (pins.ASSIGNED?.count ?? 0),
        usedPins: pins.USED?.count ?? 0,
        verifiedSalesCount: sales.VERIFIED?.count ?? 0,
        verifiedSalesAmountPaise: sales.VERIFIED?.totalPaise ?? '0',
        pendingSalesCount: sales.PENDING?.count ?? 0,
        totalCommissionsPaise: (
          toPaise(commissions.PENDING?.totalPaise ?? '0') +
          toPaise(commissions.AVAILABLE?.totalPaise ?? '0') +
          toPaise(commissions.REVERSED?.totalPaise ?? '0')
        ).toString(),
        pendingCommissionsPaise: commissions.PENDING?.totalPaise ?? '0',
        reversedCommissionsPaise: commissions.REVERSED?.totalPaise ?? '0',
        pendingWithdrawals: withdrawals.PENDING?.count ?? 0,
        approvedWithdrawals: (withdrawals.APPROVED?.count ?? 0) + (withdrawals.PROCESSING?.count ?? 0),
        completedWithdrawals: withdrawals.PAID?.count ?? 0,
        completedWithdrawalsAmountPaise: withdrawals.PAID?.totalPaise ?? '0',
        outstandingWalletLiabilityPaise: String((liabilityRow as { total: string }[])[0]?.total ?? '0'),
        pendingBankVerifications: Number((bankPending as { count: string }[])[0]?.count ?? 0),
      },
      registrationTrend,
      commissionTrend,
      planPerformance,
      recentRegistrations: recentRegistrations.map((user) => ({
        id: user.id,
        memberCode: user.memberCode,
        fullName: user.fullName,
        status: user.status,
        createdAt: user.createdAt,
      })),
      recentActivations: recentActivations.map((activation) => ({
        id: activation.id,
        redeemedAt: activation.redeemedAt,
        memberCode:
          activationUsers.find((u) => u.id === activation.userId)?.memberCode ?? null,
        memberName: activationUsers.find((u) => u.id === activation.userId)?.fullName ?? null,
        planVersionId: activation.planVersionId,
      })),
      pendingWithdrawals: pendingWithdrawals.map((request) => ({
        id: request.id,
        reference: request.requestReference,
        memberCode: withdrawalUsers.find((u) => u.id === request.userId)?.memberCode ?? null,
        memberName: withdrawalUsers.find((u) => u.id === request.userId)?.fullName ?? null,
        amountPaise: request.amountPaise,
        requestedAt: request.requestedAt,
      })),
      recentTransactions: recentTransactions.map((txn) => ({
        id: txn.id,
        reference: txn.transactionReference,
        type: txn.type,
        direction: txn.direction,
        amountPaise: txn.amountPaise,
        bucket: txn.balanceBucket,
        memberCode: transactionUsers.find((u) => u.id === txn.userId)?.memberCode ?? null,
        description: txn.description,
        createdAt: txn.createdAt,
      })),
    };
  }

  private async registrationTrend(days: number) {
    const from = new Date();
    from.setUTCHours(0, 0, 0, 0);
    from.setUTCDate(from.getUTCDate() - (days - 1));
    const rows = await this.users.query(
      `SELECT DATE(created_at) AS day, COUNT(*) AS count FROM users
       WHERE role = 'MEMBER' AND created_at >= ? GROUP BY DATE(created_at) ORDER BY day ASC`,
      [from],
    );
    const map = new Map<string, number>(
      (rows as { day: string | Date; count: string }[]).map((row) => [
        String(row.day).slice(0, 10),
        Number(row.count),
      ]),
    );
    const series: { date: string; count: number }[] = [];
    for (let i = 0; i < days; i++) {
      const date = new Date(from);
      date.setUTCDate(from.getUTCDate() + i);
      series.push({ date: dayKey(date), count: map.get(dayKey(date)) ?? 0 });
    }
    return series;
  }

  private async commissionTrend(days: number) {
    const from = new Date();
    from.setUTCHours(0, 0, 0, 0);
    from.setUTCDate(from.getUTCDate() - (days - 1));
    const rows = await this.commissions.query(
      `SELECT DATE(created_at) AS day, COALESCE(SUM(amount_paise),0) AS total
       FROM commissions WHERE status != 'SKIPPED' AND created_at >= ?
       GROUP BY DATE(created_at) ORDER BY day ASC`,
      [from],
    );
    const map = new Map<string, string>(
      (rows as { day: string | Date; total: string }[]).map((row) => [
        String(row.day).slice(0, 10),
        row.total,
      ]),
    );
    const series: { date: string; amountPaise: string }[] = [];
    for (let i = 0; i < days; i++) {
      const date = new Date(from);
      date.setUTCDate(from.getUTCDate() + i);
      series.push({ date: dayKey(date), amountPaise: map.get(dayKey(date)) ?? '0' });
    }
    return series;
  }

  private async planPerformance() {
    const plans = await this.plans.find({ order: { createdAt: 'ASC' } });
    if (plans.length === 0) return [];
    const rows = await this.plans.query(
      `SELECT p.id AS planId, p.name AS planName, p.code AS planCode, p.status,
              (SELECT COUNT(*) FROM plan_memberships m WHERE m.plan_id = p.id) AS members,
              (SELECT COUNT(*) FROM plan_memberships m WHERE m.plan_id = p.id AND m.status = 'ACTIVE') AS activeMembers,
              (SELECT COUNT(*) FROM sales s WHERE s.plan_id = p.id AND s.status = 'VERIFIED') AS verifiedSales,
              (SELECT COALESCE(SUM(c.amount_paise),0) FROM commissions c WHERE c.plan_version_id IN
                 (SELECT v.id FROM plan_versions v WHERE v.plan_id = p.id) AND c.status != 'SKIPPED') AS commissions
       FROM plans p ORDER BY p.created_at ASC`,
    );
    return rows as {
      planId: string;
      planName: string;
      planCode: string;
      status: string;
      members: number;
      activeMembers: number;
      verifiedSales: number;
      commissions: string;
    }[];
  }

  async member(userId: string) {
    const user = await this.users.findOne({ where: { id: userId } });
    if (!user) throw notFound('USER_NOT_FOUND', 'Member does not exist');
    const [wallet, sponsor, memberships, directReferrals, recentCommissions, recentTransactions, settings] =
      await Promise.all([
        this.wallets.findOne({ where: { userId } }),
        user.sponsorId ? this.users.findOne({ where: { id: user.sponsorId } }) : Promise.resolve(null),
        this.memberships.find({ where: { userId }, order: { createdAt: 'DESC' } }),
        this.users.count({ where: { sponsorId: userId } }),
        this.commissions.find({ where: { beneficiaryUserId: userId }, order: { createdAt: 'DESC' }, take: 5 }),
        this.transactions.find({ where: { userId }, order: { createdAt: 'DESC' }, take: 6 }),
        this.settings.getSystemSettings(),
      ]);

    const nodes = memberships.length
      ? await this.nodes.find({ where: memberships.map((m) => ({ membershipId: m.id })) })
      : [];
    let matrixTeam = 0;
    for (const node of nodes) {
      const rows = await this.nodes.query(
        `WITH RECURSIVE d AS (
           SELECT id, depth FROM matrix_nodes WHERE parent_id = ?
           UNION ALL
           SELECT c.id, c.depth FROM matrix_nodes c INNER JOIN d ON c.parent_id = d.id WHERE d.depth < 25
         ) SELECT COUNT(*) AS count FROM d`,
        [node.id],
      );
      matrixTeam += Number((rows as { count: string }[])[0]?.count ?? 0);
    }

    const versionIds = memberships.map((m) => m.planVersionId);
    const versions = versionIds.length ? await this.versions.findByIds(versionIds) : [];
    const planIds = memberships.map((m) => m.planId);
    const plans = planIds.length ? await this.plans.findByIds(planIds) : [];

    const commissionSummary = await this.commissions.query(
      `SELECT status, COALESCE(SUM(amount_paise),0) AS total, COUNT(*) AS count
       FROM commissions WHERE beneficiary_user_id = ? AND status != 'SKIPPED' GROUP BY status`,
      [userId],
    );
    const commissionByStatus: Record<string, string> = {};
    for (const row of commissionSummary as { status: string; total: string }[]) {
      commissionByStatus[row.status] = row.total;
    }

    const withdrawals = await this.withdrawals.query(
      `SELECT status, COUNT(*) AS count, COALESCE(SUM(net_amount_paise),0) AS net
       FROM withdrawal_requests WHERE user_id = ? GROUP BY status`,
      [userId],
    );
    let totalWithdrawn = toPaise(wallet?.totalWithdrawnPaise ?? '0');
    for (const row of withdrawals as { status: string; net: string }[]) {
      if (row.status === 'PAID') totalWithdrawn += 0n;
    }

    return {
      member: {
        id: user.id,
        memberCode: user.memberCode,
        fullName: user.fullName,
        email: user.email,
        mobile: user.mobile,
        status: user.status,
        referralCode: user.referralCode,
        referralLink: `${env.publicAppUrl}/register?ref=${user.referralCode}`,
        sponsor: sponsor
          ? { id: sponsor.id, memberCode: sponsor.memberCode, fullName: sponsor.fullName, status: sponsor.status }
          : null,
        createdAt: user.createdAt,
        activatedAt: user.activatedAt,
      },
      wallet: {
        pendingBalancePaise: wallet?.pendingBalancePaise ?? '0',
        availableBalancePaise: wallet?.availableBalancePaise ?? '0',
        heldBalancePaise: wallet?.heldBalancePaise ?? '0',
        totalCreditedPaise: wallet?.totalCreditedPaise ?? '0',
        totalWithdrawnPaise: totalWithdrawn.toString(),
        totalReversedPaise: wallet?.totalReversedPaise ?? '0',
      },
      earnings: {
        pendingPaise: commissionByStatus.PENDING ?? '0',
        availablePaise: commissionByStatus.AVAILABLE ?? '0',
        reversedPaise: commissionByStatus.REVERSED ?? '0',
        lifetimePaise: (
          toPaise(commissionByStatus.PENDING ?? '0') +
          toPaise(commissionByStatus.AVAILABLE ?? '0') +
          toPaise(commissionByStatus.REVERSED ?? '0')
        ).toString(),
      },
      plans: memberships.map((membership) => ({
        membershipId: membership.id,
        planId: membership.planId,
        planName: plans.find((p) => p.id === membership.planId)?.name ?? null,
        planVersion: versions.find((v) => v.id === membership.planVersionId)?.version ?? null,
        planVersionId: membership.planVersionId,
        status: membership.status,
        activatedAt: membership.activatedAt,
        node: nodes.find((n) => n.membershipId === membership.id)
          ? {
              nodeId: nodes.find((n) => n.membershipId === membership.id)!.id,
              position: nodes.find((n) => n.membershipId === membership.id)!.position,
              depth: nodes.find((n) => n.membershipId === membership.id)!.depth,
            }
          : null,
      })),
      directReferrals,
      matrixTeam,
      activePlans: memberships.filter((m) => m.status === 'ACTIVE').length,
      recentCommissions: recentCommissions.map((c) => ({
        id: c.id,
        level: c.level,
        amountPaise: c.amountPaise,
        status: c.status,
        saleId: c.saleId,
        createdAt: c.createdAt,
      })),
      recentTransactions: recentTransactions.map((t) => ({
        id: t.id,
        reference: t.transactionReference,
        type: t.type,
        direction: t.direction,
        amountPaise: t.amountPaise,
        bucket: t.balanceBucket,
        description: t.description,
        createdAt: t.createdAt,
      })),
      referralLink: `${env.publicAppUrl}/register?ref=${user.referralCode}`,
      settlementPeriodDays: settings.settlementPeriodDays,
      needsActivation: user.status === UserStatus.INACTIVE,
      isSeedData: Boolean(user.isSeedData),
    };
  }
}
