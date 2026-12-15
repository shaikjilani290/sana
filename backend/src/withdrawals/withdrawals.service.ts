import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import {
  User,
  UserBankAccount,
  WithdrawalRequest,
  WithdrawalStatusHistory,
} from '../common/entities';
import {
  BankVerificationStatus,
  ChargeType,
  WalletBucket,
  WalletDirection,
  WalletTransactionType,
  WithdrawalStatus,
} from '../common/enums';
import { applyBasisPoints, decimalToInteger, percentToBasisPoints, toPaise } from '../common/money';
import { badRequest, forbidden, notFound } from '../common/api-error';
import { paginate, skipTake } from '../common/pagination';
import { randomCode } from '../common/crypto';
import { SettingsService } from '../settings/settings.service';
import { WalletService } from '../wallet/wallet.service';
import { AuditService } from '../audit/audit.service';
import {
  CreateWithdrawalDto,
  MarkPaidDto,
  UpdateWithdrawalSettingsDto,
  WithdrawalQueryDto,
} from './withdrawals.dto';
import type { RequestMeta } from '../common/auth-context';

export interface ChargeBreakdown {
  grossPaise: string;
  feePaise: string;
  deductionPaise: string;
  netAmountPaise: string;
}

/** A member needs this many direct referrals before withdrawals are eligible. */
export const MIN_DIRECT_REFERRALS = 3;

@Injectable()
export class WithdrawalsService {
  constructor(
    @InjectRepository(WithdrawalRequest) private readonly requests: Repository<WithdrawalRequest>,
    @InjectRepository(WithdrawalStatusHistory) private readonly history: Repository<WithdrawalStatusHistory>,
    @InjectRepository(UserBankAccount) private readonly bankAccounts: Repository<UserBankAccount>,
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly settings: SettingsService,
    private readonly wallet: WalletService,
    private readonly dataSource: DataSource,
    private readonly audit: AuditService,
  ) {}

  private computeCharge(amount: bigint, type: ChargeType, value: string): bigint {
    // FIXED charges are stored as whole paise, PERCENTAGE charges as a percent value.
    if (type === ChargeType.FIXED) return decimalToInteger(value);
    return applyBasisPoints(amount, percentToBasisPoints(value));
  }

  async computeBreakdown(grossPaise: number | string): Promise<ChargeBreakdown> {
    const settings = await this.settings.ensureWithdrawalSettings();
    const gross = toPaise(grossPaise);
    const fee = this.computeCharge(gross, settings.feeType, settings.feeValue);
    const deduction = this.computeCharge(gross, settings.deductionType, settings.deductionValue);
    const net = gross - fee - deduction;
    return {
      grossPaise: gross.toString(),
      feePaise: fee.toString(),
      deductionPaise: deduction.toString(),
      netAmountPaise: (net > 0n ? net : 0n).toString(),
    };
  }

  async getSettings() {
    const settings = await this.settings.ensureWithdrawalSettings();
    const system = await this.settings.getSystemSettings();
    return {
      withdrawalsEnabled: Boolean(settings.withdrawalsEnabled),
      minAmountPaise: settings.minAmountPaise,
      maxAmountPaise: settings.maxAmountPaise,
      dailyLimitPaise: settings.dailyLimitPaise,
      feeType: settings.feeType,
      feeValue: settings.feeValue,
      deductionType: settings.deductionType,
      deductionValue: settings.deductionValue,
      allowedDays: settings.allowedDays,
      requireVerifiedBank: Boolean(settings.requireVerifiedBank),
      processingInstructions: settings.processingInstructions,
      realMoneyPayoutsEnabled: system.realMoneyPayoutsEnabled,
      updatedAt: settings.updatedAt,
    };
  }

  async updateSettings(dto: UpdateWithdrawalSettingsDto, actorId: string) {
    const settings = await this.settings.ensureWithdrawalSettings();
    Object.assign(settings, {
      withdrawalsEnabled: dto.withdrawalsEnabled ?? settings.withdrawalsEnabled,
      minAmountPaise: dto.minAmountPaise !== undefined ? String(dto.minAmountPaise) : settings.minAmountPaise,
      maxAmountPaise: dto.maxAmountPaise !== undefined ? String(dto.maxAmountPaise) : settings.maxAmountPaise,
      dailyLimitPaise: dto.dailyLimitPaise !== undefined ? String(dto.dailyLimitPaise) : settings.dailyLimitPaise,
      feeType: dto.feeType ?? settings.feeType,
      feeValue: dto.feeValue !== undefined ? String(dto.feeValue) : settings.feeValue,
      deductionType: dto.deductionType ?? settings.deductionType,
      deductionValue:
        dto.deductionValue !== undefined ? String(dto.deductionValue) : settings.deductionValue,
      allowedDays: dto.allowedDays ?? settings.allowedDays,
      requireVerifiedBank: dto.requireVerifiedBank ?? settings.requireVerifiedBank,
      processingInstructions: dto.processingInstructions ?? settings.processingInstructions,
    });
    if (toPaise(settings.minAmountPaise) > toPaise(settings.maxAmountPaise)) {
      throw badRequest('INVALID_LIMITS', 'Minimum withdrawal amount cannot exceed the maximum');
    }
    await this.settings.saveWithdrawalSettings(settings);
    await this.audit.record({
      actorUserId: actorId,
      action: 'WITHDRAWAL_SETTINGS_UPDATED',
      entityType: 'WITHDRAWAL_SETTINGS',
      metadata: { ...dto },
    });
    return this.getSettings();
  }

  private decorateRequest(row: WithdrawalRequest, user?: User | null) {
    return {
      id: row.id,
      requestReference: row.requestReference,
      userId: row.userId,
      memberCode: user?.memberCode ?? null,
      memberName: user?.fullName ?? null,
      amountPaise: row.amountPaise,
      feePaise: row.feePaise,
      deductionPaise: row.deductionPaise,
      netAmountPaise: row.netAmountPaise,
      status: row.status,
      bankSnapshot: row.bankSnapshot,
      utrReference: row.utrReference,
      payoutMode: row.payoutMode,
      isSimulated: Boolean(row.isSimulated),
      statusReason: row.statusReason,
      requestedAt: row.requestedAt,
      approvedAt: row.approvedAt,
      paidAt: row.paidAt,
      closedAt: row.closedAt,
      createdAt: row.createdAt,
    };
  }

  async request(userId: string, dto: CreateWithdrawalDto, meta?: RequestMeta) {
    const settings = await this.settings.ensureWithdrawalSettings();
    const system = await this.settings.getSystemSettings();

    if (!settings.withdrawalsEnabled) {
      throw badRequest('WITHDRAWALS_DISABLED', 'Withdrawals are currently disabled by the administrator');
    }

    const allowedDays = settings.allowedDays
      .split(',')
      .map((d) => Number(d.trim()))
      .filter((d) => Number.isInteger(d) && d >= 1 && d <= 7);
    const isoDay = ((new Date().getUTCDay() + 6) % 7) + 1;
    if (allowedDays.length > 0 && !allowedDays.includes(isoDay)) {
      throw badRequest('WITHDRAWAL_DAY_NOT_ALLOWED', 'Withdrawal requests are not accepted today');
    }

    const amount = toPaise(dto.amountPaise);
    const min = toPaise(settings.minAmountPaise);
    const max = toPaise(settings.maxAmountPaise);
    if (amount < min) {
      throw badRequest('BELOW_MINIMUM', `Minimum withdrawal is ₹${(Number(min) / 100).toFixed(2)}`);
    }
    if (amount > max) {
      throw badRequest('ABOVE_MAXIMUM', `Maximum withdrawal is ₹${(Number(max) / 100).toFixed(2)}`);
    }

    const directReferrals = await this.users.count({ where: { sponsorId: userId } });
    if (directReferrals < MIN_DIRECT_REFERRALS) {
      throw badRequest(
        'MIN_DIRECT_REFERRALS',
        `At least ${MIN_DIRECT_REFERRALS} direct referrals are required to request a withdrawal. You currently have ${directReferrals}.`,
      );
    }

    const breakdown = await this.computeBreakdown(dto.amountPaise);
    if (toPaise(breakdown.netAmountPaise) <= 0n) {
      throw badRequest('NET_NOT_POSITIVE', 'Charges consume the whole amount. Increase the request amount.');
    }
    void system;

    const bank = await this.bankAccounts.findOne({ where: { userId } });
    if (!bank) throw badRequest('BANK_DETAILS_REQUIRED', 'Add your bank account before requesting a withdrawal');
    if (settings.requireVerifiedBank && bank.verificationStatus !== BankVerificationStatus.VERIFIED) {
      throw badRequest('BANK_NOT_VERIFIED', 'Your bank account must be verified before withdrawal');
    }

    if (dto.idempotencyKey) {
      const existing = await this.requests.findOne({ where: { idempotencyKey: dto.idempotencyKey } });
      if (existing) {
        const user = await this.users.findOne({ where: { id: existing.userId } });
        return {
          request: this.decorateRequest(existing, user),
          wallet: await this.wallet.getWallet(existing.userId),
          idempotent: true,
        };
      }
    }

    const created = await this.dataSource.transaction(async (manager) => {
      const wallet = await this.wallet.lockWallet(manager, userId);
      const available = toPaise(wallet.availableBalancePaise);
      if (available < amount) {
        throw badRequest('INSUFFICIENT_BALANCE', 'Available balance is not sufficient for this withdrawal');
      }

      const dailyLimit = toPaise(settings.dailyLimitPaise);
      if (dailyLimit > 0n) {
        const today = new Date();
        today.setUTCHours(0, 0, 0, 0);
        const rows = await manager
          .createQueryBuilder(WithdrawalRequest, 'w')
          .select('COALESCE(SUM(w.amountPaise), 0)', 'total')
          .where('w.userId = :userId', { userId })
          .andWhere('w.requestedAt >= :today', { today })
          .andWhere('w.status NOT IN (:...closed)', {
            closed: [WithdrawalStatus.REJECTED, WithdrawalStatus.CANCELLED, WithdrawalStatus.FAILED],
          })
          .getRawOne<{ total: string }>();
        const already = toPaise(rows?.total ?? '0');
        if (already + amount > dailyLimit) {
          throw badRequest('DAILY_LIMIT_EXCEEDED', 'This request exceeds your daily withdrawal limit');
        }
      }

      await this.wallet.applyEntry(manager, {
        userId,
        bucket: WalletBucket.AVAILABLE,
        direction: WalletDirection.DEBIT,
        amount,
        type: WalletTransactionType.WITHDRAWAL_HOLD,
        description: 'Withdrawal request held for review',
        relatedEntityType: 'WITHDRAWAL',
        idempotencyKey: dto.idempotencyKey ? `withdrawal:hold:${dto.idempotencyKey}` : null,
      });
      await this.wallet.applyEntry(manager, {
        userId,
        bucket: WalletBucket.HELD,
        direction: WalletDirection.CREDIT,
        amount,
        type: WalletTransactionType.WITHDRAWAL_HOLD,
        description: 'Funds reserved for payout',
        relatedEntityType: 'WITHDRAWAL',
        idempotencyKey: dto.idempotencyKey ? `withdrawal:hold-held:${dto.idempotencyKey}` : null,
      });

      const request = manager.create(WithdrawalRequest, {
        requestReference: `WDR-${Date.now().toString(36).toUpperCase()}-${randomCode(5)}`,
        userId,
        amountPaise: breakdown.grossPaise,
        feePaise: breakdown.feePaise,
        deductionPaise: breakdown.deductionPaise,
        netAmountPaise: breakdown.netAmountPaise,
        status: WithdrawalStatus.PENDING,
        bankAccountId: bank.id,
        bankSnapshot: {
          accountHolderName: bank.accountHolderName,
          bankName: bank.bankName,
          accountNumberLast4: bank.accountNumberLast4,
          ifscCode: bank.ifscCode,
          branchName: bank.branchName,
        },
        idempotencyKey: dto.idempotencyKey ?? null,
        requestedAt: new Date(),
      });
      await manager.save(request);
      await manager.save(
        manager.create(WithdrawalStatusHistory, {
          withdrawalRequestId: request.id,
          fromStatus: null,
          toStatus: WithdrawalStatus.PENDING,
          actorUserId: userId,
          reason: 'Request submitted',
        }),
      );
      return request;
    });

    await this.audit.record({
      actorUserId: userId,
      action: 'WITHDRAWAL_REQUESTED',
      entityType: 'WITHDRAWAL',
      entityId: created.id,
      metadata: {
        reference: created.requestReference,
        amountPaise: created.amountPaise,
        netAmountPaise: created.netAmountPaise,
      },
      ip: meta?.ip,
      userAgent: meta?.userAgent,
    });

    const user = await this.users.findOne({ where: { id: userId } });
    return {
      request: this.decorateRequest(created, user),
      wallet: await this.wallet.getWallet(userId),
      breakdown,
      idempotent: false,
    };
  }

  async myRequests(userId: string, query: WithdrawalQueryDto) {
    const { skip, take } = skipTake(query.page, query.limit);
    const qb = this.requests
      .createQueryBuilder('w')
      .where('w.userId = :userId', { userId })
      .orderBy('w.requestedAt', 'DESC');
    if (query.status) qb.andWhere('w.status = :status', { status: query.status });
    const [rows, total] = await qb.skip(skip).take(take).getManyAndCount();
    const user = await this.users.findOne({ where: { id: userId } });
    return paginate(rows.map((row) => this.decorateRequest(row, user)), total, query.page, query.limit);
  }

  async mySummary(userId: string) {
    const rows = await this.requests
      .createQueryBuilder('w')
      .select('w.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .addSelect('COALESCE(SUM(w.netAmountPaise), 0)', 'net')
      .where('w.userId = :userId', { userId })
      .groupBy('w.status')
      .getRawMany<{ status: string; count: string; net: string }>();
    const byStatus: Record<string, { count: number; netPaise: string }> = {};
    for (const row of rows) byStatus[row.status] = { count: Number(row.count), netPaise: row.net };
    const directReferrals = await this.users.count({ where: { sponsorId: userId } });
    return {
      byStatus,
      settings: await this.getSettings(),
      directReferrals,
      minDirectReferrals: MIN_DIRECT_REFERRALS,
      withdrawalEligible: directReferrals >= MIN_DIRECT_REFERRALS,
    };
  }

  async adminList(query: WithdrawalQueryDto) {
    const { skip, take } = skipTake(query.page, query.limit);
    const qb = this.requests.createQueryBuilder('w').orderBy('w.requestedAt', 'DESC');
    if (query.status) qb.andWhere('w.status = :status', { status: query.status });
    if (query.userId) qb.andWhere('w.userId = :userId', { userId: query.userId });
    if (query.from) qb.andWhere('w.requestedAt >= :from', { from: query.from });
    if (query.to) qb.andWhere('w.requestedAt <= :to', { to: query.to });
    if (query.search) {
      qb.andWhere(
        `(w.requestReference LIKE :s OR EXISTS (SELECT 1 FROM users u WHERE u.id = w.user_id AND (u.member_code LIKE :s OR u.full_name LIKE :s)))`,
        { s: `%${query.search}%` },
      );
    }
    const [rows, total] = await qb.skip(skip).take(take).getManyAndCount();
    const userIds = [...new Set(rows.map((r) => r.userId))];
    const users = userIds.length ? await this.users.find({ where: { id: In(userIds) } }) : [];
    return paginate(
      rows.map((row) => this.decorateRequest(row, users.find((u) => u.id === row.userId))),
      total,
      query.page,
      query.limit,
    );
  }

  async detail(id: string) {
    const row = await this.requests.findOne({ where: { id } });
    if (!row) throw notFound('WITHDRAWAL_NOT_FOUND', 'Withdrawal request does not exist');
    const user = await this.users.findOne({ where: { id: row.userId } });
    const history = await this.history.find({
      where: { withdrawalRequestId: id },
      order: { createdAt: 'ASC' },
    });
    return { ...this.decorateRequest(row, user), history };
  }

  private async transition(
    manager: EntityManager,
    request: WithdrawalRequest,
    toStatus: WithdrawalStatus,
    actorId: string,
    reason: string,
  ): Promise<void> {
    const from = request.status;
    request.status = toStatus;
    await manager.save(request);
    await manager.save(
      manager.create(WithdrawalStatusHistory, {
        withdrawalRequestId: request.id,
        fromStatus: from,
        toStatus,
        actorUserId: actorId,
        reason,
      }),
    );
  }

  private async loadLocked(manager: EntityManager, id: string): Promise<WithdrawalRequest> {
    const rows = await manager.query<{ id: string }[]>(
      'SELECT id FROM withdrawal_requests WHERE id = ? FOR UPDATE',
      [id],
    );
    if (!rows.length) throw notFound('WITHDRAWAL_NOT_FOUND', 'Withdrawal request does not exist');
    const request = await manager.findOne(WithdrawalRequest, { where: { id } });
    if (!request) throw notFound('WITHDRAWAL_NOT_FOUND', 'Withdrawal request does not exist');
    return request;
  }

  async approve(id: string, actorId: string, note?: string) {
    const result = await this.dataSource.transaction(async (manager) => {
      const request = await this.loadLocked(manager, id);
      if (request.status !== WithdrawalStatus.PENDING) {
        throw badRequest('INVALID_STATUS_TRANSITION', `Only pending requests can be approved (current: ${request.status})`);
      }
      await this.transition(manager, request, WithdrawalStatus.APPROVED, actorId, note ?? 'Approved');
      request.approvedAt = new Date();
      request.processedByUserId = actorId;
      request.statusReason = note ?? null;
      await manager.save(request);
      return request;
    });
    await this.audit.record({
      actorUserId: actorId,
      action: 'WITHDRAWAL_APPROVED',
      entityType: 'WITHDRAWAL',
      entityId: id,
      metadata: { reference: result.requestReference, note: note ?? null },
    });
    return this.detail(id);
  }

  async process(id: string, actorId: string, note?: string) {
    const result = await this.dataSource.transaction(async (manager) => {
      const request = await this.loadLocked(manager, id);
      if (request.status !== WithdrawalStatus.APPROVED) {
        throw badRequest('INVALID_STATUS_TRANSITION', 'Only approved requests can move to processing');
      }
      await this.transition(manager, request, WithdrawalStatus.PROCESSING, actorId, note ?? 'Processing payout');
      request.processedByUserId = actorId;
      await manager.save(request);
      return request;
    });
    await this.audit.record({
      actorUserId: actorId,
      action: 'WITHDRAWAL_PROCESSING',
      entityType: 'WITHDRAWAL',
      entityId: id,
      metadata: { reference: result.requestReference },
    });
    return this.detail(id);
  }

  async markPaid(id: string, dto: MarkPaidDto, actorId: string) {
    const system = await this.settings.getSystemSettings();

    const result = await this.dataSource.transaction(async (manager) => {
      const request = await this.loadLocked(manager, id);
      if (request.status === WithdrawalStatus.PAID) {
        return { request, alreadyPaid: true };
      }
      if (request.status !== WithdrawalStatus.APPROVED && request.status !== WithdrawalStatus.PROCESSING) {
        throw badRequest(
          'INVALID_STATUS_TRANSITION',
          `Only approved or processing requests can be paid (current: ${request.status})`,
        );
      }
      if (system.realMoneyPayoutsEnabled && !dto.utrReference) {
        throw badRequest('UTR_REQUIRED', 'A bank UTR reference is required to record a real payout');
      }

      const wallet = await this.wallet.lockWallet(manager, request.userId);
      const held = toPaise(wallet.heldBalancePaise);
      const gross = toPaise(request.amountPaise);
      if (held < gross) {
        throw badRequest('HELD_BALANCE_MISMATCH', 'Held balance is lower than the payout amount');
      }

      await this.wallet.applyEntry(manager, {
        userId: request.userId,
        bucket: WalletBucket.HELD,
        direction: WalletDirection.DEBIT,
        amount: gross,
        type: WalletTransactionType.WITHDRAWAL_PAID,
        description: `Payout completed for ${request.requestReference}`,
        relatedEntityType: 'WITHDRAWAL',
        relatedEntityId: request.id,
        actorUserId: actorId,
        idempotencyKey: `withdrawal:paid:${request.id}`,
        stats: { withdrawn: true },
      });

      request.utrReference = dto.utrReference ?? null;
      request.payoutMode = system.realMoneyPayoutsEnabled ? 'MANUAL_BANK_TRANSFER' : 'SIMULATED';
      request.isSimulated = !system.realMoneyPayoutsEnabled;
      request.paidAt = new Date();
      request.processedByUserId = actorId;
      if (dto.note) request.statusReason = dto.note;
      await this.transition(
        manager,
        request,
        WithdrawalStatus.PAID,
        actorId,
        dto.note ?? (system.realMoneyPayoutsEnabled ? 'Bank transfer confirmed' : 'Simulated payout recorded (development mode)'),
      );
      return { request, alreadyPaid: false };
    });

    await this.audit.record({
      actorUserId: actorId,
      action: 'WITHDRAWAL_PAID',
      entityType: 'WITHDRAWAL',
      entityId: id,
      metadata: {
        reference: result.request.requestReference,
        utr: dto.utrReference ?? null,
        simulated: result.request.isSimulated,
        alreadyPaid: result.alreadyPaid,
      },
    });
    return this.detail(id);
  }

  private async release(
    manager: EntityManager,
    request: WithdrawalRequest,
    toStatus: WithdrawalStatus,
    actorId: string,
    reason: string,
  ): Promise<void> {
    const gross = toPaise(request.amountPaise);
    await this.wallet.applyEntry(manager, {
      userId: request.userId,
      bucket: WalletBucket.HELD,
      direction: WalletDirection.DEBIT,
      amount: gross,
      type: WalletTransactionType.WITHDRAWAL_RELEASE,
      description: `Hold released for ${request.requestReference}`,
      relatedEntityType: 'WITHDRAWAL',
      relatedEntityId: request.id,
      actorUserId: actorId,
      idempotencyKey: `withdrawal:release-held:${request.id}:${toStatus}`,
    });
    await this.wallet.applyEntry(manager, {
      userId: request.userId,
      bucket: WalletBucket.AVAILABLE,
      direction: WalletDirection.CREDIT,
      amount: gross,
      type: WalletTransactionType.WITHDRAWAL_RELEASE,
      description: `Funds returned to available balance for ${request.requestReference}`,
      relatedEntityType: 'WITHDRAWAL',
      relatedEntityId: request.id,
      actorUserId: actorId,
      idempotencyKey: `withdrawal:release-available:${request.id}:${toStatus}`,
    });
    request.closedAt = new Date();
    request.processedByUserId = actorId;
    request.statusReason = reason;
    await this.transition(manager, request, toStatus, actorId, reason);
  }

  async reject(id: string, reason: string, actorId: string) {
    await this.dataSource.transaction(async (manager) => {
      const request = await this.loadLocked(manager, id);
      if (request.status !== WithdrawalStatus.PENDING && request.status !== WithdrawalStatus.APPROVED) {
        throw badRequest('INVALID_STATUS_TRANSITION', `A ${request.status.toLowerCase()} request cannot be rejected`);
      }
      await this.release(manager, request, WithdrawalStatus.REJECTED, actorId, reason);
    });
    await this.audit.record({
      actorUserId: actorId,
      action: 'WITHDRAWAL_REJECTED',
      entityType: 'WITHDRAWAL',
      entityId: id,
      metadata: { reason },
    });
    return this.detail(id);
  }

  async cancel(id: string, userId: string) {
    const result = await this.dataSource.transaction(async (manager) => {
      const request = await this.loadLocked(manager, id);
      if (request.userId !== userId) {
        throw forbidden('NOT_OWNER', 'You can only cancel your own withdrawal requests');
      }
      if (request.status !== WithdrawalStatus.PENDING) {
        throw badRequest('INVALID_STATUS_TRANSITION', 'Only pending requests can be cancelled');
      }
      await this.release(manager, request, WithdrawalStatus.CANCELLED, userId, 'Cancelled by member');
      return request;
    });
    await this.audit.record({
      actorUserId: userId,
      action: 'WITHDRAWAL_CANCELLED',
      entityType: 'WITHDRAWAL',
      entityId: id,
      metadata: { reference: result.requestReference },
    });
    return this.detail(id);
  }

  async pendingCount(): Promise<number> {
    return this.requests.count({ where: { status: WithdrawalStatus.PENDING } });
  }

  async stats() {
    const rows = await this.requests
      .createQueryBuilder('w')
      .select('w.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .addSelect('COALESCE(SUM(w.amountPaise), 0)', 'gross')
      .addSelect('COALESCE(SUM(w.netAmountPaise), 0)', 'net')
      .groupBy('w.status')
      .getRawMany<{ status: string; count: string; gross: string; net: string }>();
    const result: Record<string, { count: number; grossPaise: string; netPaise: string }> = {};
    for (const row of rows) {
      result[row.status] = { count: Number(row.count), grossPaise: row.gross, netPaise: row.net };
    }
    return result;
  }

}
