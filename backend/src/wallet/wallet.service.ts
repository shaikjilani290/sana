import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { Wallet, WalletTransaction } from '../common/entities';
import {
  WalletBucket,
  WalletDirection,
  WalletTransactionType,
} from '../common/enums';
import { toPaise } from '../common/money';
import { badRequest, notFound } from '../common/api-error';
import { randomCode } from '../common/crypto';
import { paginate, skipTake } from '../common/pagination';

export interface LedgerEntry {
  userId: string;
  bucket: WalletBucket;
  direction: WalletDirection;
  amount: bigint;
  type: WalletTransactionType;
  description: string;
  relatedEntityType?: string | null;
  relatedEntityId?: string | null;
  actorUserId?: string | null;
  idempotencyKey?: string | null;
  transactionReference?: string;
  stats?: { credited?: boolean; reversed?: boolean; withdrawn?: boolean };
}

export interface WalletView {
  userId: string;
  pendingBalancePaise: string;
  availableBalancePaise: string;
  heldBalancePaise: string;
  totalCreditedPaise: string;
  totalWithdrawnPaise: string;
  totalReversedPaise: string;
  totalBalancePaise: string;
  updatedAt: Date;
}

@Injectable()
export class WalletService {
  constructor(
    @InjectRepository(Wallet) private readonly wallets: Repository<Wallet>,
    @InjectRepository(WalletTransaction) private readonly transactions: Repository<WalletTransaction>,
  ) {}

  toView(wallet: Wallet): WalletView {
    const total =
      toPaise(wallet.pendingBalancePaise) +
      toPaise(wallet.availableBalancePaise) +
      toPaise(wallet.heldBalancePaise);
    return {
      userId: wallet.userId,
      pendingBalancePaise: wallet.pendingBalancePaise,
      availableBalancePaise: wallet.availableBalancePaise,
      heldBalancePaise: wallet.heldBalancePaise,
      totalCreditedPaise: wallet.totalCreditedPaise,
      totalWithdrawnPaise: wallet.totalWithdrawnPaise,
      totalReversedPaise: wallet.totalReversedPaise,
      totalBalancePaise: total.toString(),
      updatedAt: wallet.updatedAt,
    };
  }

  async ensureWallet(manager: EntityManager, userId: string): Promise<Wallet> {
    const existing = await manager.findOne(Wallet, { where: { userId } });
    if (existing) return existing;
    const wallet = manager.create(Wallet, { userId });
    await manager.save(wallet);
    return wallet;
  }

  async getWallet(userId: string): Promise<WalletView> {
    const wallet = await this.wallets.findOne({ where: { userId } });
    if (!wallet) throw notFound('WALLET_NOT_FOUND', 'Wallet does not exist for this member');
    return this.toView(wallet);
  }

  async lockWallet(manager: EntityManager, userId: string): Promise<Wallet> {
    await this.ensureWallet(manager, userId);
    const rows = await manager.query<Wallet[]>(
      'SELECT * FROM wallets WHERE user_id = ? FOR UPDATE',
      [userId],
    );
    if (!rows || rows.length === 0) throw notFound('WALLET_NOT_FOUND', 'Wallet does not exist');
    const raw = rows[0] as unknown as Record<string, string | number>;
    const wallet = await manager.findOne(Wallet, { where: { userId } });
    if (!wallet) throw notFound('WALLET_NOT_FOUND', 'Wallet does not exist');
    void raw;
    return wallet;
  }

  /**
   * The single place where wallet balances change. Every change writes an
   * immutable ledger row with the balance before and after.
   */
  async applyEntry(manager: EntityManager, entry: LedgerEntry): Promise<WalletTransaction | null> {
    if (entry.amount <= 0n) {
      throw badRequest('INVALID_LEDGER_AMOUNT', 'Ledger amount must be greater than zero');
    }
    if (entry.idempotencyKey) {
      const existing = await manager.findOne(WalletTransaction, {
        where: { idempotencyKey: entry.idempotencyKey },
      });
      if (existing) return existing;
    }

    const wallet = await this.lockWallet(manager, entry.userId);

    const field: 'pendingBalancePaise' | 'availableBalancePaise' | 'heldBalancePaise' =
      entry.bucket === WalletBucket.PENDING
        ? 'pendingBalancePaise'
        : entry.bucket === WalletBucket.AVAILABLE
          ? 'availableBalancePaise'
          : 'heldBalancePaise';

    const before = toPaise(wallet[field]);
    const signed = entry.direction === WalletDirection.CREDIT ? entry.amount : -entry.amount;
    const after = before + signed;

    if (after < 0n && entry.bucket !== WalletBucket.PENDING) {
      throw badRequest(
        'INSUFFICIENT_BALANCE',
        `Insufficient ${entry.bucket.toLowerCase()} balance for this operation`,
      );
    }

    wallet[field] = after.toString();
    if (entry.stats?.credited) {
      wallet.totalCreditedPaise = (toPaise(wallet.totalCreditedPaise) + entry.amount).toString();
    }
    if (entry.stats?.reversed) {
      wallet.totalReversedPaise = (toPaise(wallet.totalReversedPaise) + entry.amount).toString();
    }
    if (entry.stats?.withdrawn) {
      wallet.totalWithdrawnPaise = (toPaise(wallet.totalWithdrawnPaise) + entry.amount).toString();
    }
    await manager.save(wallet);

    const transaction = manager.create(WalletTransaction, {
      transactionReference:
        entry.transactionReference ?? `TXN-${Date.now().toString(36).toUpperCase()}-${randomCode(6)}`,
      userId: entry.userId,
      type: entry.type,
      direction: entry.direction,
      amountPaise: entry.amount.toString(),
      balanceBucket: entry.bucket,
      balanceBeforePaise: before.toString(),
      balanceAfterPaise: after.toString(),
      relatedEntityType: entry.relatedEntityType ?? null,
      relatedEntityId: entry.relatedEntityId ?? null,
      description: entry.description,
      actorUserId: entry.actorUserId ?? null,
      idempotencyKey: entry.idempotencyKey ?? null,
    });
    await manager.save(transaction);
    return transaction;
  }

  async listTransactions(userId: string, query: { page: number; limit: number; type?: string }) {
    const { skip, take } = skipTake(query.page, query.limit);
    const qb = this.transactions
      .createQueryBuilder('t')
      .where('t.userId = :userId', { userId })
      .orderBy('t.createdAt', 'DESC')
      .addOrderBy('t.id', 'DESC');
    if (query.type) qb.andWhere('t.type = :type', { type: query.type });
    const [rows, total] = await qb.skip(skip).take(take).getManyAndCount();
    return paginate(rows, total, query.page, query.limit);
  }

  async adminMemberBalances(query: { page: number; limit: number; search?: string }) {
    const { skip, take } = skipTake(query.page, query.limit);
    const qb = this.wallets
      .createQueryBuilder('w')
      .innerJoin('users', 'u', 'u.id = w.userId')
      .select([
        'w.userId AS userId',
        'w.pendingBalancePaise AS pendingBalancePaise',
        'w.availableBalancePaise AS availableBalancePaise',
        'w.heldBalancePaise AS heldBalancePaise',
        'w.totalCreditedPaise AS totalCreditedPaise',
        'w.totalWithdrawnPaise AS totalWithdrawnPaise',
        'w.totalReversedPaise AS totalReversedPaise',
        'u.member_code AS memberCode',
        'u.full_name AS fullName',
        'u.status AS status',
      ]);
    if (query.search) {
      qb.andWhere('(u.member_code LIKE :s OR u.full_name LIKE :s OR u.email LIKE :s)', {
        s: `%${query.search}%`,
      });
    }
    const total = await qb.getCount();
    const rows = await qb.orderBy('w.availableBalancePaise', 'DESC').offset(skip).limit(take).getRawMany();
    return paginate(rows, total, query.page, query.limit);
  }
}
