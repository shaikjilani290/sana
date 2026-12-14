import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PlanMembership, User, Wallet } from '../common/entities';
import { UserStatus } from '../common/enums';
import { notFound } from '../common/api-error';
import { paginate, skipTake } from '../common/pagination';
import { env } from '../config/env';
import { PageQueryDto } from '../common/dto/pagination.dto';

@Injectable()
export class ReferralsService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Wallet) private readonly wallets: Repository<Wallet>,
    @InjectRepository(PlanMembership) private readonly memberships: Repository<PlanMembership>,
  ) {}

  async direct(userId: string, query: PageQueryDto) {
    const { skip, take } = skipTake(query.page, query.limit);
    const qb = this.users
      .createQueryBuilder('u')
      .where('u.sponsorId = :userId', { userId })
      .orderBy('u.createdAt', 'DESC');
    if (query.search) {
      qb.andWhere('(u.memberCode LIKE :s OR u.fullName LIKE :s OR u.email LIKE :s)', {
        s: `%${query.search}%`,
      });
    }
    if ((query as PageQueryDto & { status?: string }).status) {
      qb.andWhere('u.status = :status', { status: (query as PageQueryDto & { status?: string }).status });
    }
    const [rows, total] = await qb.skip(skip).take(take).getManyAndCount();
    const ids = rows.map((r) => r.id);
    const planCounts = ids.length
      ? await this.memberships
          .createQueryBuilder('m')
          .select('m.userId', 'userId')
          .addSelect('COUNT(*)', 'count')
          .where('m.userId IN (:...ids)', { ids })
          .andWhere('m.status = :status', { status: 'ACTIVE' })
          .groupBy('m.userId')
          .getRawMany<{ userId: string; count: string }>()
      : [];
    const data = rows.map((user) => ({
      id: user.id,
      memberCode: user.memberCode,
      fullName: user.fullName,
      email: user.email,
      mobile: user.mobile,
      status: user.status,
      referralCode: user.referralCode,
      registeredAt: user.createdAt,
      activatedAt: user.activatedAt,
      activePlans: Number(planCounts.find((c) => c.userId === user.id)?.count ?? 0),
    }));
    return paginate(data, total, query.page, query.limit);
  }

  async summary(userId: string) {
    const user = await this.users.findOne({ where: { id: userId } });
    if (!user) throw notFound('USER_NOT_FOUND', 'Member does not exist');

    const [total, active, inactive, wallet] = await Promise.all([
      this.users.count({ where: { sponsorId: userId } }),
      this.users.count({ where: { sponsorId: userId, status: UserStatus.ACTIVE } }),
      this.users.count({ where: { sponsorId: userId, status: UserStatus.INACTIVE } }),
      this.wallets.findOne({ where: { userId } }),
    ]);

    const teamRows = await this.users.query(
      `WITH RECURSIVE team AS (
         SELECT id, 1 AS level FROM users WHERE sponsor_id = ?
         UNION ALL
         SELECT u.id, t.level + 1 FROM users u INNER JOIN team t ON u.sponsor_id = t.id WHERE t.level < 20
       ) SELECT COUNT(*) AS total, COALESCE(MAX(level), 0) AS maxLevel FROM team`,
      [userId],
    );
    const teamTotal = Number((teamRows as { total: string }[])[0]?.total ?? 0);

    return {
      referralCode: user.referralCode,
      referralLink: `${env.publicAppUrl}/register?ref=${user.referralCode}`,
      directReferrals: total,
      activeReferrals: active,
      inactiveReferrals: inactive,
      teamSize: teamTotal,
      availableBalancePaise: wallet?.availableBalancePaise ?? '0',
    };
  }

  /** Full sponsor-derived team, paginated. */
  async team(userId: string, query: PageQueryDto) {
    const { skip, take } = skipTake(query.page, query.limit);
    const search = query.search ? `%${query.search}%` : null;
    const searchClause = search
      ? 'AND (u.member_code LIKE ? OR u.full_name LIKE ? OR u.email LIKE ?)'
      : '';
    const baseParams: unknown[] = [userId];
    if (search) baseParams.push(search, search, search);

    const countRows = await this.users.query(
      `WITH RECURSIVE team AS (
         SELECT id, 1 AS level FROM users WHERE sponsor_id = ?
         UNION ALL
         SELECT u.id, t.level + 1 FROM users u INNER JOIN team t ON u.sponsor_id = t.id WHERE t.level < 20
       )
       SELECT COUNT(*) AS total FROM team t INNER JOIN users u ON u.id = t.id WHERE 1=1 ${searchClause}`,
      baseParams,
    );
    const total = Number((countRows as { total: string }[])[0]?.total ?? 0);

    const rows = await this.users.query(
      `WITH RECURSIVE team AS (
         SELECT id, 1 AS level FROM users WHERE sponsor_id = ?
         UNION ALL
         SELECT u.id, t.level + 1 FROM users u INNER JOIN team t ON u.sponsor_id = t.id WHERE t.level < 20
       )
       SELECT u.id, u.member_code AS memberCode, u.full_name AS fullName, u.email, u.mobile,
              u.status, u.created_at AS registeredAt, t.level AS level
       FROM team t INNER JOIN users u ON u.id = t.id
       WHERE 1=1 ${searchClause}
       ORDER BY t.level ASC, u.created_at DESC
       LIMIT ? OFFSET ?`,
      [...baseParams, take, skip],
    );

    return paginate(rows as Record<string, unknown>[], total, query.page, query.limit);
  }
}
