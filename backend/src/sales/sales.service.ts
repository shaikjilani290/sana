import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import {
  Plan,
  PlanMembership,
  PlanVersion,
  Sale,
  User,
} from '../common/entities';
import { MembershipStatus, SaleStatus } from '../common/enums';
import { badRequest, conflict, notFound } from '../common/api-error';
import { paginate, skipTake } from '../common/pagination';
import { toPaise } from '../common/money';
import { AuditService } from '../audit/audit.service';
import { CommissionEngineService } from '../commissions/commission-engine.service';
import { CreateSaleDto, SaleQueryDto, VerifySaleDto } from './sales.dto';

@Injectable()
export class SalesService {
  constructor(
    @InjectRepository(Sale) private readonly sales: Repository<Sale>,
    @InjectRepository(PlanVersion) private readonly versions: Repository<PlanVersion>,
    @InjectRepository(Plan) private readonly plans: Repository<Plan>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(PlanMembership) private readonly memberships: Repository<PlanMembership>,
    private readonly dataSource: DataSource,
    private readonly audit: AuditService,
    private readonly engine: CommissionEngineService,
  ) {}

  private async decorate(rows: Sale[]) {
    const sellerIds = [...new Set(rows.map((r) => r.sellerUserId))];
    const users = sellerIds.length ? await this.users.find({ where: { id: In(sellerIds) } }) : [];
    const planIds = [...new Set(rows.map((r) => r.planId))];
    const plans = planIds.length ? await this.plans.find({ where: { id: In(planIds) } }) : [];
    const versionIds = [...new Set(rows.map((r) => r.planVersionId))];
    const versions = versionIds.length ? await this.versions.find({ where: { id: In(versionIds) } }) : [];
    return rows.map((sale) => {
      const seller = users.find((u) => u.id === sale.sellerUserId);
      return {
        id: sale.id,
        invoiceReference: sale.invoiceReference,
        planId: sale.planId,
        planName: plans.find((p) => p.id === sale.planId)?.name ?? null,
        planVersionId: sale.planVersionId,
        planVersion: versions.find((v) => v.id === sale.planVersionId)?.version ?? null,
        sellerUserId: sale.sellerUserId,
        sellerMemberCode: seller?.memberCode ?? null,
        sellerName: seller?.fullName ?? null,
        productDescription: sale.productDescription,
        grossAmountPaise: sale.grossAmountPaise,
        eligibleNetAmountPaise: sale.eligibleNetAmountPaise,
        maxCommissionPoolPaise: sale.maxCommissionPoolPaise,
        status: sale.status,
        saleDate: sale.saleDate,
        verifiedAt: sale.verifiedAt,
        refundedAt: sale.refundedAt,
        refundReason: sale.refundReason,
        isSeedData: Boolean(sale.isSeedData),
        createdAt: sale.createdAt,
      };
    });
  }

  async list(query: SaleQueryDto) {
    const { skip, take } = skipTake(query.page, query.limit);
    const qb = this.sales.createQueryBuilder('s').orderBy('s.createdAt', 'DESC');
    if (query.status) qb.andWhere('s.status = :status', { status: query.status });
    if (query.planVersionId) qb.andWhere('s.planVersionId = :v', { v: query.planVersionId });
    if (query.sellerUserId) qb.andWhere('s.sellerUserId = :u', { u: query.sellerUserId });
    if (query.from) qb.andWhere('s.saleDate >= :from', { from: query.from });
    if (query.to) qb.andWhere('s.saleDate <= :to', { to: query.to });
    if (query.search) {
      qb.andWhere('(s.invoiceReference LIKE :s OR s.productDescription LIKE :s)', {
        s: `%${query.search}%`,
      });
    }
    const [rows, total] = await qb.skip(skip).take(take).getManyAndCount();
    return paginate(await this.decorate(rows), total, query.page, query.limit);
  }

  async create(dto: CreateSaleDto, actorId: string) {
    const version = await this.versions.findOne({ where: { id: dto.planVersionId } });
    if (!version) throw notFound('PLAN_VERSION_NOT_FOUND', 'Plan version does not exist');
    const seller = await this.users.findOne({ where: { id: dto.sellerUserId } });
    if (!seller) throw notFound('USER_NOT_FOUND', 'Seller does not exist');
    const membership = await this.memberships.findOne({
      where: { userId: dto.sellerUserId, planVersionId: version.id, status: MembershipStatus.ACTIVE },
    });
    if (!membership) {
      throw badRequest('SELLER_NOT_ENROLLED', 'The seller must hold an active membership in this plan version');
    }
    const duplicate = await this.sales.findOne({ where: { invoiceReference: dto.invoiceReference.trim() } });
    if (duplicate) throw conflict('INVOICE_EXISTS', 'A sale with this invoice reference already exists');

    const gross = toPaise(dto.grossAmountPaise);
    const eligible = toPaise(dto.eligibleNetAmountPaise);
    if (eligible > gross) {
      throw badRequest('INVALID_ELIGIBLE_AMOUNT', 'Eligible net amount cannot exceed the gross sale amount');
    }
    const versionPool = toPaise(version.maxCommissionPoolPaise);
    const requestedPool =
      dto.maxCommissionPoolPaise !== undefined ? toPaise(dto.maxCommissionPoolPaise) : eligible;
    const pool = requestedPool < versionPool ? requestedPool : versionPool;
    if (pool <= 0n) throw badRequest('INVALID_POOL', 'Commission pool must be positive');
    if (pool > eligible) throw badRequest('POOL_EXCEEDS_SALE', 'Commission pool cannot exceed the eligible amount');

    const sale = this.sales.create({
      invoiceReference: dto.invoiceReference.trim(),
      planId: version.planId,
      planVersionId: version.id,
      sellerUserId: dto.sellerUserId,
      productDescription: dto.productDescription,
      grossAmountPaise: gross.toString(),
      eligibleNetAmountPaise: eligible.toString(),
      maxCommissionPoolPaise: pool.toString(),
      status: SaleStatus.PENDING,
      saleDate: new Date(dto.saleDate).toISOString().slice(0, 10),
      createdByUserId: actorId,
    });
    await this.sales.save(sale);
    await this.audit.record({
      actorUserId: actorId,
      action: 'SALE_CREATED',
      entityType: 'SALE',
      entityId: sale.id,
      metadata: {
        invoiceReference: sale.invoiceReference,
        grossAmountPaise: sale.grossAmountPaise,
        eligibleNetAmountPaise: sale.eligibleNetAmountPaise,
        sellerUserId: sale.sellerUserId,
      },
    });
    const [view] = await this.decorate([sale]);
    return view;
  }

  async verify(id: string, dto: VerifySaleDto, actorId: string) {
    const result = await this.dataSource.transaction(async (manager) => {
      const locked = await manager.query<{ id: string; status: string }[]>(
        'SELECT id, status FROM sales WHERE id = ? FOR UPDATE',
        [id],
      );
      if (!locked.length) throw notFound('SALE_NOT_FOUND', 'Sale does not exist');
      const sale = await manager.findOne(Sale, { where: { id } });
      if (!sale) throw notFound('SALE_NOT_FOUND', 'Sale does not exist');
      if (sale.status === SaleStatus.VERIFIED) {
        throw conflict('SALE_ALREADY_VERIFIED', 'This sale has already been verified');
      }
      if (sale.status !== SaleStatus.PENDING) {
        throw badRequest('SALE_NOT_PENDING', `A ${sale.status.toLowerCase()} sale cannot be verified`);
      }

      sale.status = SaleStatus.VERIFIED;
      sale.verifiedAt = new Date();
      sale.verifiedByUserId = actorId;
      await manager.save(sale);

      const distribution = await this.engine.distributeForSale(manager, sale, actorId);
      return { sale, distribution };
    });

    await this.audit.record({
      actorUserId: actorId,
      action: 'SALE_VERIFIED',
      entityType: 'SALE',
      entityId: id,
      metadata: {
        note: dto.note ?? null,
        credited: result.distribution.credited,
        skipped: result.distribution.skipped,
        totalPaise: result.distribution.totalPaise,
      },
    });

    const [view] = await this.decorate([result.sale]);
    return { sale: view, distribution: result.distribution };
  }

  async refund(id: string, reason: string, actorId: string) {
    const result = await this.dataSource.transaction(async (manager) => {
      await manager.query('SELECT id FROM sales WHERE id = ? FOR UPDATE', [id]);
      const sale = await manager.findOne(Sale, { where: { id } });
      if (!sale) throw notFound('SALE_NOT_FOUND', 'Sale does not exist');
      if (sale.status === SaleStatus.REFUNDED) {
        throw conflict('SALE_ALREADY_REFUNDED', 'This sale has already been refunded');
      }
      if (sale.status !== SaleStatus.VERIFIED) {
        throw badRequest('SALE_NOT_REFUNDABLE', 'Only verified sales can be refunded');
      }
      const reversal = await this.engine.reverseSale(manager, sale, reason, actorId);
      sale.status = SaleStatus.REFUNDED;
      sale.refundedAt = new Date();
      sale.refundReason = reason;
      await manager.save(sale);
      return { sale, reversal };
    });

    await this.audit.record({
      actorUserId: actorId,
      action: 'SALE_REFUNDED',
      entityType: 'SALE',
      entityId: id,
      metadata: { reason, reversed: result.reversal.reversed, totalPaise: result.reversal.totalPaise },
    });

    const [view] = await this.decorate([result.sale]);
    return { sale: view, reversal: result.reversal };
  }

  async cancel(id: string, actorId: string) {
    const sale = await this.sales.findOne({ where: { id } });
    if (!sale) throw notFound('SALE_NOT_FOUND', 'Sale does not exist');
    if (sale.status !== SaleStatus.PENDING) {
      throw badRequest('SALE_NOT_CANCELLABLE', 'Only pending sales can be cancelled');
    }
    sale.status = SaleStatus.CANCELLED;
    await this.sales.save(sale);
    await this.audit.record({
      actorUserId: actorId,
      action: 'SALE_CANCELLED',
      entityType: 'SALE',
      entityId: id,
    });
    const [view] = await this.decorate([sale]);
    return view;
  }
}
