import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UserBankAccount } from '../common/entities';
import { BankVerificationStatus } from '../common/enums';
import { badRequest, notFound } from '../common/api-error';
import { decryptSecret, encryptSecret, maskAccountNumber } from '../common/crypto';
import { paginate, skipTake } from '../common/pagination';
import { AuditService } from '../audit/audit.service';
import { SaveBankAccountDto } from './banking.dto';
import { User } from '../common/entities';

@Injectable()
export class BankingService {
  constructor(
    @InjectRepository(UserBankAccount) private readonly accounts: Repository<UserBankAccount>,
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly audit: AuditService,
  ) {}

  private view(row: UserBankAccount) {
    return {
      id: row.id,
      accountHolderName: row.accountHolderName,
      bankName: row.bankName,
      maskedAccountNumber: maskAccountNumber(row.accountNumberLast4),
      accountNumberLast4: row.accountNumberLast4,
      ifscCode: row.ifscCode,
      branchName: row.branchName,
      upiId: row.upiId,
      verificationStatus: row.verificationStatus,
      verifiedAt: row.verifiedAt,
      rejectionReason: row.rejectionReason,
      updatedAt: row.updatedAt,
    };
  }

  async mine(userId: string) {
    const row = await this.accounts.findOne({ where: { userId } });
    return { data: row ? this.view(row) : null };
  }

  async save(userId: string, dto: SaveBankAccountDto) {
    const hasUpiId = Boolean(dto.upiId?.trim());

    if (!hasUpiId) {
      if (!dto.accountNumber || !dto.confirmAccountNumber) {
        throw badRequest('ACCOUNT_REQUIRED', 'Account number and confirmation are required when no UPI ID is provided');
      }
      if (dto.accountNumber !== dto.confirmAccountNumber) {
        throw badRequest('ACCOUNT_MISMATCH', 'Account number confirmation does not match');
      }
      if (!dto.ifscCode || !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(dto.ifscCode.toUpperCase())) {
        throw badRequest('INVALID_IFSC', 'IFSC code must be 11 characters (e.g. HDFC0001234)');
      }
      const digits = dto.accountNumber.replace(/\s/g, '');
      if (!/^\d{6,20}$/.test(digits)) {
        throw badRequest('INVALID_ACCOUNT_NUMBER', 'Account number must be 6-20 digits');
      }
    }

    const existing = await this.accounts.findOne({ where: { userId } });
    const payload: Record<string, unknown> = {
      accountHolderName: dto.accountHolderName.trim(),
      upiId: dto.upiId?.trim() ?? null,
      verificationStatus: BankVerificationStatus.PENDING,
      verifiedAt: null,
      verifiedByUserId: null,
      rejectionReason: null,
    };

    if (!hasUpiId) {
      const digits = dto.accountNumber!.replace(/\s/g, '');
      Object.assign(payload, {
        bankName: dto.bankName.trim(),
        accountNumberEncrypted: encryptSecret(digits),
        accountNumberLast4: digits.slice(-4),
        ifscCode: dto.ifscCode!.toUpperCase(),
        branchName: dto.branchName?.trim() ?? '',
      });
    }

    let saved: UserBankAccount;
    if (existing) {
      Object.assign(existing, payload);
      saved = await this.accounts.save(existing);
    } else {
      saved = await this.accounts.save(this.accounts.create({ userId, ...payload } as UserBankAccount));
    }

    await this.audit.record({
      actorUserId: userId,
      action: 'BANK_ACCOUNT_SAVED',
      entityType: 'BANK_ACCOUNT',
      entityId: saved.id,
      metadata: { upiId: saved.upiId, bankName: saved.bankName },
    });

    return this.view(saved);
  }

  async list(query: { page: number; limit: number; status?: string; search?: string }) {
    const { skip, take } = skipTake(query.page, query.limit);
    const qb = this.accounts
      .createQueryBuilder('b')
      .innerJoin(User, 'u', 'u.id = b.userId')
      .orderBy('b.updatedAt', 'DESC');
    if (query.status) qb.andWhere('b.verificationStatus = :status', { status: query.status });
    if (query.search) {
      qb.andWhere('(u.memberCode LIKE :s OR u.fullName LIKE :s)', { s: `%${query.search}%` });
    }
    const [rows, total] = await qb.skip(skip).take(take).getManyAndCount();
    const userIds = rows.map((r) => r.userId);
    const users = userIds.length ? await this.users.findByIds(userIds) : [];
    return paginate(
      rows.map((row) => {
        const user = users.find((u) => u.id === row.userId);
        return {
          ...this.view(row),
          userId: row.userId,
          memberCode: user?.memberCode ?? null,
          memberName: user?.fullName ?? null,
        };
      }),
      total,
      query.page,
      query.limit,
    );
  }

  async verify(id: string, actorId: string) {
    const row = await this.accounts.findOne({ where: { id } });
    if (!row) throw notFound('BANK_ACCOUNT_NOT_FOUND', 'Bank account does not exist');
    row.verificationStatus = BankVerificationStatus.VERIFIED;
    row.verifiedAt = new Date();
    row.verifiedByUserId = actorId;
    row.rejectionReason = null;
    await this.accounts.save(row);
    await this.audit.record({
      actorUserId: actorId,
      action: 'BANK_ACCOUNT_VERIFIED',
      entityType: 'BANK_ACCOUNT',
      entityId: id,
      metadata: { userId: row.userId, last4: row.accountNumberLast4 },
    });
    return this.view(row);
  }

  async reject(id: string, reason: string, actorId: string) {
    const row = await this.accounts.findOne({ where: { id } });
    if (!row) throw notFound('BANK_ACCOUNT_NOT_FOUND', 'Bank account does not exist');
    row.verificationStatus = BankVerificationStatus.REJECTED;
    row.rejectionReason = reason;
    row.verifiedAt = null;
    row.verifiedByUserId = actorId;
    await this.accounts.save(row);
    await this.audit.record({
      actorUserId: actorId,
      action: 'BANK_ACCOUNT_REJECTED',
      entityType: 'BANK_ACCOUNT',
      entityId: id,
      metadata: { userId: row.userId, reason },
    });
    return this.view(row);
  }

  /** Authorised payment administrators can reveal the full account number. */
  async reveal(id: string, actorId: string) {
    const row = await this.accounts
      .createQueryBuilder('b')
      .addSelect('b.accountNumberEncrypted')
      .where('b.id = :id', { id })
      .getOne();
    if (!row) throw notFound('BANK_ACCOUNT_NOT_FOUND', 'Bank account does not exist');
    const accountNumber = decryptSecret(row.accountNumberEncrypted);
    await this.audit.record({
      actorUserId: actorId,
      action: 'BANK_ACCOUNT_REVEALED',
      entityType: 'BANK_ACCOUNT',
      entityId: id,
      metadata: { userId: row.userId },
    });
    return {
      id: row.id,
      accountNumber,
      accountHolderName: row.accountHolderName,
      bankName: row.bankName,
      ifscCode: row.ifscCode,
    };
  }

  async pendingCount(): Promise<number> {
    return this.accounts.count({ where: { verificationStatus: BankVerificationStatus.PENDING } });
  }
}
