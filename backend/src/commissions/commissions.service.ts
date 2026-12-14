import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { Commission, Plan, PlanVersion, Sale, User } from '../common/entities';
import { CommissionStatus } from '../common/enums';
import { paginate, skipTake } from '../common/pagination';
import { toPaise } from '../common/money';
import { CommissionEngineService } from './commission-engine.service';
import { AuditService } from '../audit/audit.service';
import { badRequest } from '../common/api-error';

export interface CommissionQuery {
  page: number;
  limit: number;
  status?: string;
  level?: string;
  planVersionId?: string;
  saleId?: string;
  beneficiaryUserId?: string;
  search?: string;
  from?: string;
  to?: string;
}

@Injectable()
export class CommissionsService {
  constructor(
    @InjectRepository(Commission) private readonly commissions: Repository<Commission>,
    @InjectRepository(Sale) private readonly sales: Repository<Sale>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(PlanVersion) private readonly versions: Repository<PlanVersion>,
    @InjectRepository(Plan) private readonly plans: Repository<Plan>,
    private readonly engine: CommissionEngineService,
    private readonly dataSource: DataSource,
    private readonly audit: AuditService,
  ) {}

  private async decorate(rows: Commission[]) {
    const saleIds = [...new Set(rows.map((r) => r.saleId))];
    const sales = saleIds.length ? await this.sales.find({ where: { id: In(saleIds) } }) : [];
    const userIds = [...new Set(rows.map((r) => r.beneficiaryUserId))];
    const users = userIds.length ? await this.users.find({ where: { id: In(userIds) } }) : [];
    const versionIds = [...new Set(rows.map((r) => r.planVersionId))];
    const versions = versionIds.length ? await this.versions.find({ where: { id: In(versionIds) } }) : [];
    const planIds = [...new Set(versions.map((v) => v.planId))];
    const plans = planIds.length ? await this.plans.find({ where: { id: In(planIds) } }) : [];

    return rows.map((row) => {
      const sale = sales.find((s) => s.id === row.saleId);
      const beneficiary = users.find((u) => u.id === row.beneficiaryUserId);
      const version = versions.find((v) => v.id === row.planVersionId);
      const plan = version ? plans.find((p) => p.id === version.planId) : null;
      return {
        id: row.id,
        saleId: row.saleId,
        invoiceReference: sale?.invoiceReference ?? null,
        planId: version?.planId ?? null,
        planName: plan?.name ?? null,
        planVersion: version?.version ?? null,
        planVersionId: row.planVersionId,
        level: row.level,
        beneficiaryUserId: row.beneficiaryUserId,
        beneficiaryMemberCode: beneficiary?.memberCode ?? null,
        beneficiaryName: beneficiary?.fullName ?? null,
        rateBasis: row.rateBasis,
        rateValue: row.rateValue,
        amountPaise: row.amountPaise,
        status: row.status,
        skippedReason: row.skippedReason,
        availableAt: row.availableAt,
        settledAt: row.settledAt,
        reversedAt: row.reversedAt,
        createdAt: row.createdAt,
      };
    });
  }

  async list(query: CommissionQuery) {
    const { skip, take } = skipTake(query.page, query.limit);
    const qb = this.commissions.createQueryBuilder('c').orderBy('c.createdAt', 'DESC');
    if (query.status) qb.andWhere('c.status = :status', { status: query.status });
    if (query.level) qb.andWhere('c.level = :level', { level: Number(query.level) });
    if (query.planVersionId) qb.andWhere('c.planVersionId = :v', { v: query.planVersionId });
    if (query.saleId) qb.andWhere('c.saleId = :s', { s: query.saleId });
    if (query.beneficiaryUserId) qb.andWhere('c.beneficiaryUserId = :b', { b: query.beneficiaryUserId });
    if (query.from) qb.andWhere('c.createdAt >= :from', { from: query.from });
    if (query.to) qb.andWhere('c.createdAt <= :to', { to: query.to });
    if (query.search) {
      const term = `%${query.search}%`;
      qb.andWhere(
        `(EXISTS (SELECT 1 FROM sales s WHERE s.id = c.sale_id AND s.invoice_reference LIKE :term)
          OR EXISTS (SELECT 1 FROM users u WHERE u.id = c.beneficiary_user_id AND (u.member_code LIKE :term OR u.full_name LIKE :term)))`,
        { term },
      );
    }
    const [rows, total] = await qb.skip(skip).take(take).getManyAndCount();
    return paginate(await this.decorate(rows), total, query.page, query.limit);
  }

  async myIncome(userId: string, query: CommissionQuery) {
    const result = await this.list({ ...query, beneficiaryUserId: userId });
    const summary = await this.summary(userId);
    return { ...result, summary };
  }

  async summary(userId: string) {
    const rows = await this.commissions
      .createQueryBuilder('c')
      .select('c.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .addSelect('COALESCE(SUM(c.amountPaise), 0)', 'total')
      .where('c.beneficiaryUserId = :userId', { userId })
      .groupBy('c.status')
      .getRawMany<{ status: string; count: string; total: string }>();

    const byStatus: Record<string, { count: number; totalPaise: string }> = {};
    for (const row of rows) {
      byStatus[row.status] = { count: Number(row.count), totalPaise: row.total };
    }

    const levelRows = await this.commissions
      .createQueryBuilder('c')
      .select('c.level', 'level')
      .addSelect('COALESCE(SUM(c.amountPaise), 0)', 'total')
      .where('c.beneficiaryUserId = :userId', { userId })
      .andWhere('c.status != :skipped', { skipped: CommissionStatus.SKIPPED })
      .groupBy('c.level')
      .orderBy('c.level', 'ASC')
      .getRawMany<{ level: number; total: string }>();

    const pending = byStatus[CommissionStatus.PENDING]?.totalPaise ?? '0';
    const available = byStatus[CommissionStatus.AVAILABLE]?.totalPaise ?? '0';
    const reversed = byStatus[CommissionStatus.REVERSED]?.totalPaise ?? '0';

    return {
      pendingPaise: pending,
      availablePaise: available,
      reversedPaise: reversed,
      lifetimeEarnedPaise: (toPaise(pending) + toPaise(available) + toPaise(reversed)).toString(),
      byLevel: levelRows.map((row) => ({ level: Number(row.level), totalPaise: row.total })),
      counts: byStatus,
    };
  }

  async settle(actorId: string) {
    if (!actorId) throw badRequest('ACTOR_REQUIRED', 'Actor is required');
    const result = await this.dataSource.transaction((manager) => this.engine.settleEligible(actorId, manager));
    await this.audit.record({
      actorUserId: actorId,
      action: 'COMMISSIONS_SETTLED',
      entityType: 'COMMISSION',
      metadata: { settled: result.settled, totalPaise: result.totalPaise },
    });
    return result;
  }
}
