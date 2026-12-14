import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import {
  Plan,
  PlanLevelCommission,
  PlanMembership,
  PlanVersion,
} from '../common/entities';
import {
  CommissionMode,
  MATRIX_CAPACITY_LIMIT,
  MATRIX_HEIGHT_MAX,
  MATRIX_HEIGHT_MIN,
  MATRIX_WIDTH_MAX,
  MATRIX_WIDTH_MIN,
  PlanStatus,
  PlanVersionStatus,
} from '../common/enums';
import { applyBasisPoints, matrixCapacity, percentToBasisPoints, toPaise } from '../common/money';
import { badRequest, conflict, notFound } from '../common/api-error';
import { paginate, skipTake } from '../common/pagination';
import { AuditService } from '../audit/audit.service';
import {
  CreatePlanDto,
  CreateVersionDto,
  LevelCommissionInputDto,
  PlanQueryDto,
  UpdatePlanDto,
} from './plans.dto';
import { MatrixService } from '../matrix/matrix.service';

export interface LevelConfig {
  level: number;
  amountPaise: string;
  percentage: string;
}

export interface ValidatedStructure {
  width: number;
  height: number;
  commissionMode: CommissionMode;
  eligibleSaleAmountPaise: string;
  maxCommissionPoolPaise: string;
  levelConfigs: LevelConfig[];
  totalFixedPaise: string;
  totalPercentage: string;
  capacity: string;
  positionsByLevel: string[];
}

@Injectable()
export class PlansService {
  constructor(
    @InjectRepository(Plan) private readonly plans: Repository<Plan>,
    @InjectRepository(PlanVersion) private readonly versions: Repository<PlanVersion>,
    @InjectRepository(PlanLevelCommission) private readonly levels: Repository<PlanLevelCommission>,
    @InjectRepository(PlanMembership) private readonly memberships: Repository<PlanMembership>,
    private readonly dataSource: DataSource,
    private readonly audit: AuditService,
    private readonly matrix: MatrixService,
  ) {}

  /** Structural validation shared by create, new-version and preview. */
  validateStructure(input: {
    width: number;
    height: number;
    commissionMode: CommissionMode;
    eligibleSaleAmountPaise: number | string;
    maxCommissionPoolPaise?: number | string;
    levels: LevelCommissionInputDto[];
  }): ValidatedStructure {
    const { width, height, commissionMode } = input;
    if (width < MATRIX_WIDTH_MIN || width > MATRIX_WIDTH_MAX) {
      throw badRequest('INVALID_MATRIX_WIDTH', `Width must be between ${MATRIX_WIDTH_MIN} and ${MATRIX_WIDTH_MAX}`);
    }
    if (height < MATRIX_HEIGHT_MIN || height > MATRIX_HEIGHT_MAX) {
      throw badRequest('INVALID_MATRIX_HEIGHT', `Height must be between ${MATRIX_HEIGHT_MIN} and ${MATRIX_HEIGHT_MAX}`);
    }

    const capacity = matrixCapacity(width, height);
    if (capacity > MATRIX_CAPACITY_LIMIT) {
      throw badRequest(
        'MATRIX_CAPACITY_EXCEEDED',
        `Theoretical capacity ${capacity.toString()} exceeds the operational limit of ${MATRIX_CAPACITY_LIMIT.toString()}`,
      );
    }

    const eligible = toPaise(input.eligibleSaleAmountPaise);
    if (eligible <= 0n) {
      throw badRequest('INVALID_ELIGIBLE_AMOUNT', 'Eligible sale amount must be greater than zero');
    }
    const pool = input.maxCommissionPoolPaise === undefined || input.maxCommissionPoolPaise === null
      ? eligible
      : toPaise(input.maxCommissionPoolPaise);
    if (pool <= 0n) throw badRequest('INVALID_POOL', 'Maximum commission pool must be greater than zero');
    if (pool > eligible) {
      throw badRequest('POOL_EXCEEDS_SALE', 'Maximum commission pool cannot exceed the eligible sale amount');
    }

    const byLevel = new Map<number, LevelCommissionInputDto>();
    for (const level of input.levels) {
      if (level.level < 1 || level.level > height) {
        throw badRequest('INVALID_LEVEL', `Level ${level.level} is outside the configured height of ${height}`);
      }
      if (byLevel.has(level.level)) {
        throw badRequest('DUPLICATE_LEVEL', `Level ${level.level} is configured more than once`);
      }
      byLevel.set(level.level, level);
    }
    if (byLevel.size !== height) {
      throw badRequest(
        'LEVEL_COUNT_MISMATCH',
        `Matrix height ${height} requires ${height} level income rows, received ${byLevel.size}`,
      );
    }

    const levelConfigs: LevelConfig[] = [];
    let totalFixed = 0n;
    let totalBasisPoints = 0n;

    for (let level = 1; level <= height; level++) {
      const config = byLevel.get(level)!;
      if (commissionMode === CommissionMode.FIXED) {
        const amount = toPaise(config.amountPaise ?? 0);
        if (amount < 0n) throw badRequest('INVALID_LEVEL_AMOUNT', `Level ${level} amount cannot be negative`);
        totalFixed += amount;
        levelConfigs.push({ level, amountPaise: amount.toString(), percentage: '0' });
      } else {
        const raw = config.percentage ?? '0';
        let basisPoints: bigint;
        try {
          basisPoints = percentToBasisPoints(raw);
        } catch {
          throw badRequest('INVALID_LEVEL_PERCENTAGE', `Level ${level} percentage is not a valid decimal`);
        }
        if (basisPoints > 1000000n) {
          throw badRequest('INVALID_LEVEL_PERCENTAGE', `Level ${level} percentage cannot exceed 100%`);
        }
        totalBasisPoints += basisPoints;
        levelConfigs.push({
          level,
          amountPaise: '0',
          percentage: (Number(basisPoints) / 10000).toFixed(4),
        });
      }
    }

    const totalPercentage = (Number(totalBasisPoints) / 10000).toFixed(4);

    const distribution = commissionMode === CommissionMode.FIXED
      ? totalFixed
      : applyBasisPoints(eligible, totalBasisPoints);

    if (commissionMode === CommissionMode.PERCENTAGE && totalBasisPoints > 1000000n) {
      throw badRequest('PERCENTAGE_EXCEEDS_100', 'Total configured percentage cannot exceed 100%');
    }
    if (distribution > pool) {
      throw badRequest(
        'DISTRIBUTION_EXCEEDS_POOL',
        `Total configured distribution (${distribution.toString()} paise) exceeds the commission pool (${pool.toString()} paise)`,
      );
    }
    if (distribution > eligible) {
      throw badRequest(
        'DISTRIBUTION_EXCEEDS_SALE',
        'Total configured distribution cannot exceed the eligible sale amount',
      );
    }

    const positionsByLevel: string[] = [];
    let levelSize = 1n;
    const w = BigInt(width);
    for (let level = 1; level <= height; level++) {
      levelSize *= w;
      positionsByLevel.push(levelSize.toString());
    }

    return {
      width,
      height,
      commissionMode,
      eligibleSaleAmountPaise: eligible.toString(),
      maxCommissionPoolPaise: pool.toString(),
      levelConfigs,
      totalFixedPaise: totalFixed.toString(),
      totalPercentage,
      capacity: capacity.toString(),
      positionsByLevel,
    };
  }

  previewStructure(dto: {
    width: number;
    height: number;
    commissionMode: CommissionMode;
    eligibleSaleAmountPaise: number;
    maxCommissionPoolPaise?: number;
    levels: LevelCommissionInputDto[];
  }): ValidatedStructure {
    return this.validateStructure(dto);
  }

  async list(query: PlanQueryDto) {
    const { skip, take } = skipTake(query.page, query.limit);
    const qb = this.plans.createQueryBuilder('plan').orderBy('plan.createdAt', 'DESC');
    if (query.status) qb.andWhere('plan.status = :status', { status: query.status });
    if (query.search) {
      qb.andWhere('(plan.name LIKE :s OR plan.code LIKE :s OR plan.productName LIKE :s)', {
        s: `%${query.search}%`,
      });
    }
    const [rows, total] = await qb.skip(skip).take(take).getManyAndCount();
    const planIds = rows.map((p) => p.id);
    const versions = planIds.length
      ? await this.versions.find({ where: { planId: In(planIds) }, order: { version: 'DESC' } })
      : [];
    const memberCounts = planIds.length
      ? await this.memberships
          .createQueryBuilder('m')
          .select('m.planId', 'planId')
          .addSelect('COUNT(*)', 'count')
          .where('m.planId IN (:...planIds)', { planIds })
          .groupBy('m.planId')
          .getRawMany<{ planId: string; count: string }>()
      : [];

    const data = rows.map((plan) => {
      const planVersions = versions.filter((v) => v.planId === plan.id);
      const current = planVersions.find((v) => v.status === PlanVersionStatus.PUBLISHED) ?? planVersions[0];
      return {
        id: plan.id,
        name: plan.name,
        code: plan.code,
        description: plan.description,
        productName: plan.productName,
        productDescription: plan.productDescription,
        productPricePaise: plan.productPricePaise,
        status: plan.status,
        latestVersion: plan.latestVersion,
        totalMembers: Number(memberCounts.find((c) => c.planId === plan.id)?.count ?? 0),
        versionCount: planVersions.length,
        currentVersion: current
          ? {
              id: current.id,
              version: current.version,
              width: current.width,
              height: current.height,
              commissionMode: current.commissionMode,
              status: current.status,
              eligibleSaleAmountPaise: current.eligibleSaleAmountPaise,
              maxCommissionPoolPaise: current.maxCommissionPoolPaise,
              activatedMemberCount: current.activatedMemberCount,
            }
          : null,
        createdAt: plan.createdAt,
        updatedAt: plan.updatedAt,
      };
    });
    return paginate(data, total, query.page, query.limit);
  }

  /** Lightweight list used by dropdowns (admin and member). */
  async publishedVersions() {
    const rows = await this.versions
      .createQueryBuilder('v')
      .innerJoin(Plan, 'p', 'p.id = v.planId')
      .where('v.status = :status', { status: PlanVersionStatus.PUBLISHED })
      .andWhere('p.status = :planStatus', { planStatus: PlanStatus.PUBLISHED })
      .orderBy('p.name', 'ASC')
      .addOrderBy('v.version', 'DESC')
      .select([
        'v.id AS id',
        'v.planId AS planId',
        'v.version AS version',
        'v.width AS width',
        'v.height AS height',
        'v.commissionMode AS commissionMode',
        'v.eligibleSaleAmountPaise AS eligibleSaleAmountPaise',
        'v.maxCommissionPoolPaise AS maxCommissionPoolPaise',
        'v.pinEligible AS pinEligible',
        'p.name AS planName',
        'p.code AS planCode',
        'p.productName AS productName',
        'p.productPricePaise AS productPricePaise',
      ])
      .getRawMany();
    return { data: rows };
  }

  async findOne(id: string) {
    const plan = await this.plans.findOne({ where: { id } });
    if (!plan) throw notFound('PLAN_NOT_FOUND', 'Plan does not exist');
    const versions = await this.versions.find({
      where: { planId: id },
      order: { version: 'DESC' },
    });
    const versionIds = versions.map((v) => v.id);
    const levelRows = versionIds.length
      ? await this.levels.find({ where: { planVersionId: In(versionIds) }, order: { level: 'ASC' } })
      : [];
    return {
      id: plan.id,
      name: plan.name,
      code: plan.code,
      description: plan.description,
      productName: plan.productName,
      productDescription: plan.productDescription,
      productPricePaise: plan.productPricePaise,
      status: plan.status,
      latestVersion: plan.latestVersion,
      createdAt: plan.createdAt,
      updatedAt: plan.updatedAt,
      versions: versions.map((version) => ({
        id: version.id,
        version: version.version,
        width: version.width,
        height: version.height,
        commissionMode: version.commissionMode,
        eligibleSaleAmountPaise: version.eligibleSaleAmountPaise,
        maxCommissionPoolPaise: version.maxCommissionPoolPaise,
        status: version.status,
        pinEligible: Boolean(version.pinEligible),
        isImmutable: Boolean(version.isImmutable),
        publishedAt: version.publishedAt,
        activatedMemberCount: version.activatedMemberCount,
        capacity: matrixCapacity(version.width, version.height).toString(),
        levels: levelRows
          .filter((l) => l.planVersionId === version.id)
          .map((l) => ({
            level: l.level,
            amountPaise: l.amountPaise,
            percentage: l.percentage,
          })),
        createdAt: version.createdAt,
      })),
    };
  }

  async create(dto: CreatePlanDto, actorId: string) {
    const existing = await this.plans.findOne({ where: { code: dto.code.toUpperCase() } });
    if (existing) throw conflict('PLAN_CODE_EXISTS', 'A plan with this code already exists');
    const structure = this.validateStructure(dto);

    const created = await this.dataSource.transaction(async (manager) => {
      const plan = manager.create(Plan, {
        name: dto.name,
        code: dto.code.toUpperCase(),
        description: dto.description ?? '',
        productName: dto.productName,
        productDescription: dto.productDescription ?? '',
        productPricePaise: toPaise(dto.productPricePaise).toString(),
        status: PlanStatus.DRAFT,
        latestVersion: 1,
      });
      await manager.save(plan);
      const version = await this.insertVersion(manager, plan, 1, structure, dto.pinEligible ?? true);
      return { planId: plan.id, code: plan.code, versionId: version.id };
    });

    await this.audit.record({
      actorUserId: actorId,
      action: 'PLAN_CREATED',
      entityType: 'PLAN',
      entityId: created.planId,
      metadata: {
        code: created.code,
        versionId: created.versionId,
        width: structure.width,
        height: structure.height,
      },
    });

    return this.findOne(created.planId);
  }

  private async insertVersion(
    manager: EntityManager,
    plan: Plan,
    versionNumber: number,
    structure: ValidatedStructure,
    pinEligible: boolean,
  ): Promise<PlanVersion> {
    const version = manager.create(PlanVersion, {
      planId: plan.id,
      version: versionNumber,
      width: structure.width,
      height: structure.height,
      commissionMode: structure.commissionMode,
      eligibleSaleAmountPaise: structure.eligibleSaleAmountPaise,
      maxCommissionPoolPaise: structure.maxCommissionPoolPaise,
      status: PlanVersionStatus.DRAFT,
      pinEligible,
      isImmutable: false,
    });
    await manager.save(version);
    for (const config of structure.levelConfigs) {
      await manager.save(
        manager.create(PlanLevelCommission, {
          planVersionId: version.id,
          level: config.level,
          amountPaise: config.amountPaise,
          percentage: config.percentage,
        }),
      );
    }
    return version;
  }

  async update(id: string, dto: UpdatePlanDto, actorId: string) {
    const plan = await this.plans.findOne({ where: { id } });
    if (!plan) throw notFound('PLAN_NOT_FOUND', 'Plan does not exist');
    const structuralKeys = ['width', 'height', 'commissionMode', 'levels', 'eligibleSaleAmountPaise'] as const;
    const raw = dto as unknown as Record<string, unknown>;
    for (const key of structuralKeys) {
      if (raw[key] !== undefined) {
        throw badRequest(
          'PLAN_VERSION_REQUIRED',
          'Matrix structure and commission rules are immutable. Create a new plan version instead.',
        );
      }
    }
    const published = await this.versions.count({
      where: { planId: id, status: PlanVersionStatus.PUBLISHED },
    });
    if (dto.status === PlanStatus.DRAFT && published > 0) {
      throw badRequest('INVALID_STATUS_CHANGE', 'A published plan cannot be moved back to draft');
    }
    Object.assign(plan, {
      name: dto.name ?? plan.name,
      description: dto.description ?? plan.description,
      productName: dto.productName ?? plan.productName,
      productDescription: dto.productDescription ?? plan.productDescription,
      productPricePaise:
        dto.productPricePaise !== undefined
          ? toPaise(dto.productPricePaise).toString()
          : plan.productPricePaise,
      status: dto.status ?? plan.status,
    });
    await this.plans.save(plan);
    await this.audit.record({
      actorUserId: actorId,
      action: 'PLAN_UPDATED',
      entityType: 'PLAN',
      entityId: plan.id,
      metadata: { ...dto },
    });
    return this.findOne(id);
  }

  async createVersion(planId: string, dto: CreateVersionDto, actorId: string) {
    const plan = await this.plans.findOne({ where: { id: planId } });
    if (!plan) throw notFound('PLAN_NOT_FOUND', 'Plan does not exist');

    const versions = await this.versions.find({ where: { planId }, order: { version: 'DESC' } });
    const latest = versions[0];
    if (!latest) throw notFound('PLAN_VERSION_NOT_FOUND', 'Plan has no version to base a new version on');
    const draft = versions.find((v) => v.status === PlanVersionStatus.DRAFT);
    if (draft) {
      throw conflict(
        'DRAFT_VERSION_EXISTS',
        `Version ${draft.version} is still a draft. Publish or discard it before creating a new version.`,
      );
    }

    const baseLevels = await this.levels.find({
      where: { planVersionId: latest.id },
      order: { level: 'ASC' },
    });

    const merged = {
      width: dto.width ?? latest.width,
      height: dto.height ?? latest.height,
      commissionMode: dto.commissionMode ?? latest.commissionMode,
      eligibleSaleAmountPaise:
        dto.eligibleSaleAmountPaise !== undefined
          ? dto.eligibleSaleAmountPaise
          : Number(latest.eligibleSaleAmountPaise),
      maxCommissionPoolPaise:
        dto.maxCommissionPoolPaise !== undefined
          ? dto.maxCommissionPoolPaise
          : Number(latest.maxCommissionPoolPaise),
      levels:
        dto.levels ??
        baseLevels.map((l) => ({
          level: l.level,
          amountPaise: Number(l.amountPaise),
          percentage: l.percentage,
        })),
    };

    const structure = this.validateStructure(merged);

    return this.dataSource.transaction(async (manager) => {
      const version = await this.insertVersion(
        manager,
        plan,
        latest.version + 1,
        structure,
        dto.pinEligible ?? Boolean(latest.pinEligible),
      );
      plan.latestVersion = version.version;
      await manager.save(plan);
      await this.audit.record({
        actorUserId: actorId,
        action: 'PLAN_VERSION_CREATED',
        entityType: 'PLAN_VERSION',
        entityId: version.id,
        metadata: { planId, version: version.version, width: structure.width, height: structure.height },
      });
      return { planId, versionId: version.id, version: version.version, status: version.status };
    });
  }

  async publish(planId: string, actorId: string) {
    const plan = await this.plans.findOne({ where: { id: planId } });
    if (!plan) throw notFound('PLAN_NOT_FOUND', 'Plan does not exist');
    const draft = await this.versions.findOne({
      where: { planId, status: PlanVersionStatus.DRAFT },
      order: { version: 'DESC' },
    });
    if (!draft) throw notFound('NO_DRAFT_VERSION', 'There is no draft version to publish');

    return this.dataSource.transaction(async (manager) => {
      await manager.update(
        PlanVersion,
        { planId, status: PlanVersionStatus.PUBLISHED },
        { status: PlanVersionStatus.ARCHIVED },
      );
      draft.status = PlanVersionStatus.PUBLISHED;
      draft.isImmutable = true;
      draft.publishedAt = new Date();
      await manager.save(draft);
      plan.status = PlanStatus.PUBLISHED;
      plan.latestVersion = draft.version;
      await manager.save(plan);
      await this.matrix.createRootForVersion(manager, draft);
      await this.audit.record({
        actorUserId: actorId,
        action: 'PLAN_PUBLISHED',
        entityType: 'PLAN',
        entityId: planId,
        metadata: { versionId: draft.id, version: draft.version },
      });
      return { planId, versionId: draft.id, version: draft.version, status: draft.status };
    });
  }

  async getVersions(planId: string) {
    const plan = await this.plans.findOne({ where: { id: planId } });
    if (!plan) throw notFound('PLAN_NOT_FOUND', 'Plan does not exist');
    const detail = await this.findOne(planId);
    return { data: detail.versions };
  }

  async resolveVersion(versionId: string, options: { requirePublished?: boolean } = {}) {
    const version = await this.versions.findOne({ where: { id: versionId } });
    if (!version) throw notFound('PLAN_VERSION_NOT_FOUND', 'Plan version does not exist');
    if (options.requirePublished && version.status !== PlanVersionStatus.PUBLISHED) {
      throw badRequest('PLAN_VERSION_NOT_PUBLISHED', 'Only published plan versions accept new members');
    }
    return version;
  }
}
