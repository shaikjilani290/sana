import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import {
  Epin,
  EpinAssignment,
  EpinRedemption,
  Plan,
  PlanMembership,
  PlanVersion,
  User,
} from '../common/entities';
import {
  EpinStatus,
  MembershipStatus,
  PlanVersionStatus,
  UserStatus,
} from '../common/enums';
import { badRequest, conflict, forbidden, notFound } from '../common/api-error';
import { generateSecurePin, hashPin, randomCode } from '../common/crypto';
import { paginate, skipTake } from '../common/pagination';
import { AuditService } from '../audit/audit.service';
import { MatrixService } from '../matrix/matrix.service';
import { SettingsService } from '../settings/settings.service';
import { WalletService } from '../wallet/wallet.service';
import { AssignPinDto, GeneratePinsDto, PinQueryDto, RedeemPinDto, RevokePinDto } from './pins.dto';
import type { RequestMeta } from '../common/auth-context';

interface EpinView {
  id: string;
  reference: string;
  pinLast4: string;
  planId: string;
  planName?: string | null;
  planVersionId: string;
  planVersion?: number | null;
  status: EpinStatus;
  batchReference: string | null;
  assignedToUserId: string | null;
  assignedToName?: string | null;
  assignedToCode?: string | null;
  assignedAt: Date | null;
  usedByUserId: string | null;
  usedByName?: string | null;
  usedAt: Date | null;
  expiresAt: Date | null;
  createdAt: Date;
}

@Injectable()
export class PinsService {
  constructor(
    @InjectRepository(Epin) private readonly epins: Repository<Epin>,
    @InjectRepository(EpinAssignment) private readonly assignments: Repository<EpinAssignment>,
    @InjectRepository(EpinRedemption) private readonly redemptions: Repository<EpinRedemption>,
    @InjectRepository(PlanVersion) private readonly versions: Repository<PlanVersion>,
    @InjectRepository(Plan) private readonly plans: Repository<Plan>,
    @InjectRepository(PlanMembership) private readonly memberships: Repository<PlanMembership>,
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly dataSource: DataSource,
    private readonly audit: AuditService,
    private readonly matrix: MatrixService,
    private readonly settings: SettingsService,
    private readonly wallet: WalletService,
  ) {}

  private async decorate(rows: Epin[]): Promise<EpinView[]> {
    const versionIds = [...new Set(rows.map((r) => r.planVersionId))];
    const planIds = [...new Set(rows.map((r) => r.planId))];
    const userIds = [
      ...new Set(
        rows.flatMap((r) => [r.assignedToUserId, r.usedByUserId]).filter((id): id is string => Boolean(id)),
      ),
    ];
    const [versions, plans, users] = await Promise.all([
      versionIds.length ? this.versions.find({ where: { id: In(versionIds) } }) : Promise.resolve([]),
      planIds.length ? this.plans.find({ where: { id: In(planIds) } }) : Promise.resolve([]),
      userIds.length ? this.users.find({ where: { id: In(userIds) } }) : Promise.resolve([]),
    ]);
    return rows.map((row) => {
      const version = versions.find((v) => v.id === row.planVersionId);
      const plan = plans.find((p) => p.id === row.planId);
      const assigned = row.assignedToUserId ? users.find((u) => u.id === row.assignedToUserId) : null;
      const used = row.usedByUserId ? users.find((u) => u.id === row.usedByUserId) : null;
      return {
        id: row.id,
        reference: row.reference,
        pinLast4: row.pinLast4,
        planId: row.planId,
        planName: plan?.name ?? null,
        planVersionId: row.planVersionId,
        planVersion: version?.version ?? null,
        status: row.status,
        batchReference: row.batchReference,
        assignedToUserId: row.assignedToUserId,
        assignedToName: assigned?.fullName ?? null,
        assignedToCode: assigned?.memberCode ?? null,
        assignedAt: row.assignedAt,
        usedByUserId: row.usedByUserId,
        usedByName: used?.fullName ?? null,
        usedAt: row.usedAt,
        expiresAt: row.expiresAt,
        createdAt: row.createdAt,
      };
    });
  }

  async generate(dto: GeneratePinsDto, actorId: string) {
    const version = await this.versions.findOne({ where: { id: dto.planVersionId } });
    if (!version) throw notFound('PLAN_VERSION_NOT_FOUND', 'Plan version does not exist');
    if (version.status !== PlanVersionStatus.PUBLISHED) {
      throw badRequest('PLAN_VERSION_NOT_PUBLISHED', 'PINs can only be generated for published plan versions');
    }
    if (!version.pinEligible) {
      throw badRequest('PLAN_NOT_PIN_ELIGIBLE', 'This plan version does not accept activation PINs');
    }

    let assignTo: User | null = null;
    if (dto.assignToUserId) {
      assignTo = await this.users.findOne({ where: { id: dto.assignToUserId } });
      if (!assignTo) throw notFound('USER_NOT_FOUND', 'Member to assign does not exist');
      if (assignTo.role !== 'MEMBER') throw badRequest('NOT_A_MEMBER', 'PINs can only be assigned to members');
    }

    const settings = await this.settings.getSystemSettings();
    const expiresAt = dto.expiresAt
      ? new Date(dto.expiresAt)
      : new Date(Date.now() + settings.pinDefaultValidityDays * 86400 * 1000);

    const batchReference = `BATCH-${Date.now().toString(36).toUpperCase()}-${randomCode(4)}`;

    const issued = await this.dataSource.transaction(async (manager) => {
      const results: { reference: string; pin: string; id: string }[] = [];
      for (let i = 0; i < dto.quantity; i++) {
        const { pin, pinHash } = generateSecurePin();
        const epin = manager.create(Epin, {
          reference: `EPN-${randomCode(4)}-${randomCode(4)}`,
          pin,
          pinHash,
          pinLast4: pin.slice(-4),
          planId: version.planId,
          planVersionId: version.id,
          batchReference,
          status: assignTo ? EpinStatus.ASSIGNED : EpinStatus.UNUSED,
          assignedToUserId: assignTo ? assignTo.id : null,
          assignedAt: assignTo ? new Date() : null,
          expiresAt,
          createdByUserId: actorId,
        });
        await manager.save(epin);
        if (assignTo) {
          await manager.save(
            manager.create(EpinAssignment, {
              epinId: epin.id,
              fromUserId: null,
              toUserId: assignTo.id,
              assignedByUserId: actorId,
              note: dto.note ?? 'Assigned at generation',
            }),
          );
        }
        results.push({ id: epin.id, reference: epin.reference, pin });
      }
      return results;
    });

    await this.audit.record({
      actorUserId: actorId,
      action: 'EPINS_GENERATED',
      entityType: 'EPIN_BATCH',
      entityId: batchReference,
      metadata: {
        planVersionId: version.id,
        quantity: dto.quantity,
        assignedTo: assignTo?.id ?? null,
        references: issued.map((i) => i.reference),
      },
    });

    return {
      batchReference,
      planId: version.planId,
      planVersionId: version.id,
      expiresAt,
      count: issued.length,
      pins: issued,
      warning: 'Copy these PINs now, or reveal them later from the list with Show PIN.',
    };
  }

  /**
   * Return the raw PIN of a single E-PIN so the admin can copy it.
   * Recorded in the audit log because it exposes a credential.
   */
  async reveal(epinId: string, actorId: string) {
    if (!/^\d+$/.test(epinId)) throw notFound('PIN_NOT_FOUND', 'PIN does not exist');
    // `pin` is select:false, so ask for it explicitly.
    const epin = await this.epins
      .createQueryBuilder('e')
      .addSelect('e.pin')
      .where('e.id = :id', { id: epinId })
      .getOne();
    if (!epin) throw notFound('PIN_NOT_FOUND', 'PIN does not exist');
    if (!epin.pin) {
      throw notFound(
        'PIN_NOT_STORED',
        'The full PIN is not stored for this E-PIN (it was issued before raw PINs were kept)',
      );
    }

    await this.audit.record({
      actorUserId: actorId,
      action: 'EPIN_REVEALED',
      entityType: 'EPIN',
      entityId: epin.id,
      metadata: { reference: epin.reference, status: epin.status },
    });

    return { id: epin.id, reference: epin.reference, pin: epin.pin };
  }

  async assign(dto: AssignPinDto, actorId: string) {
    const epin = dto.epinId
      ? await this.epins.findOne({ where: { id: dto.epinId } })
      : dto.reference
        ? await this.epins.findOne({ where: { reference: dto.reference.toUpperCase() } })
        : null;
    if (!epin) throw notFound('PIN_NOT_FOUND', 'PIN does not exist');
    if (epin.status === EpinStatus.USED) throw conflict('PIN_ALREADY_USED', 'This PIN has already been redeemed');
    if (epin.status === EpinStatus.REVOKED) throw conflict('PIN_REVOKED', 'This PIN has been revoked');

    const target = await this.users.findOne({ where: { id: dto.toUserId } });
    if (!target) throw notFound('USER_NOT_FOUND', 'Member does not exist');
    if (target.role !== 'MEMBER') throw badRequest('NOT_A_MEMBER', 'PINs can only be assigned to members');

    const updated = await this.dataSource.transaction(async (manager) => {
      await manager.update(
        Epin,
        { id: epin.id },
        {
          status: EpinStatus.ASSIGNED,
          assignedToUserId: target.id,
          assignedAt: new Date(),
        },
      );
      await manager.save(
        manager.create(EpinAssignment, {
          epinId: epin.id,
          fromUserId: epin.assignedToUserId,
          toUserId: target.id,
          assignedByUserId: actorId,
          note: dto.note ?? '',
        }),
      );
      return manager.findOne(Epin, { where: { id: epin.id } });
    });

    await this.audit.record({
      actorUserId: actorId,
      action: 'EPIN_ASSIGNED',
      entityType: 'EPIN',
      entityId: epin.id,
      metadata: { reference: epin.reference, toUserId: target.id, toMemberCode: target.memberCode },
    });

    const [view] = await this.decorate([updated!]);
    return view;
  }

  async revoke(dto: RevokePinDto, actorId: string) {
    const epin = await this.epins.findOne({ where: { id: dto.epinId } });
    if (!epin) throw notFound('PIN_NOT_FOUND', 'PIN does not exist');
    if (epin.status === EpinStatus.USED) {
      throw conflict('PIN_ALREADY_USED', 'A consumed PIN cannot be revoked');
    }
    await this.epins.update(
      { id: epin.id },
      {
        status: EpinStatus.REVOKED,
        revokedAt: new Date(),
        revokedReason: dto.reason,
      },
    );
    await this.audit.record({
      actorUserId: actorId,
      action: 'EPIN_REVOKED',
      entityType: 'EPIN',
      entityId: epin.id,
      metadata: { reference: epin.reference, reason: dto.reason },
    });
    const updated = await this.epins.findOne({ where: { id: epin.id } });
    const [view] = await this.decorate([updated!]);
    return view;
  }

  async list(query: PinQueryDto) {
    const { skip, take } = skipTake(query.page, query.limit);
    const qb = this.epins.createQueryBuilder('e').orderBy('e.createdAt', 'DESC');
    if (query.status === EpinStatus.EXPIRED) {
      qb.andWhere('e.status IN (:...statuses) AND e.expiresAt IS NOT NULL AND e.expiresAt < NOW()', {
        statuses: [EpinStatus.UNUSED, EpinStatus.ASSIGNED],
      });
    } else if (query.status) {
      qb.andWhere('e.status = :status', { status: query.status });
    }
    if (query.planVersionId) qb.andWhere('e.planVersionId = :planVersionId', { planVersionId: query.planVersionId });
    if (query.planId) qb.andWhere('e.planId = :planId', { planId: query.planId });
    if (query.search) {
      const term = `%${query.search}%`;
      qb.andWhere(
        `(e.reference LIKE :term OR e.pinLast4 LIKE :term OR e.batchReference LIKE :term
          OR EXISTS (SELECT 1 FROM users ua WHERE ua.id = e.assigned_to_user_id AND (ua.member_code LIKE :term OR ua.full_name LIKE :term))
          OR EXISTS (SELECT 1 FROM users uu WHERE uu.id = e.used_by_user_id AND (uu.member_code LIKE :term OR uu.full_name LIKE :term)))`,
        { term },
      );
    }
    const [rows, total] = await qb.skip(skip).take(take).getManyAndCount();
    return paginate(await this.decorate(rows), total, query.page, query.limit);
  }

  async myPins(userId: string) {
    const rows = await this.epins.find({
      where: [{ assignedToUserId: userId }, { usedByUserId: userId }],
      order: { createdAt: 'DESC' },
      take: 200,
    });
    const data = await this.decorate(rows);
    const counts = {
      available: data.filter((d) => d.status === EpinStatus.ASSIGNED).length,
      used: data.filter((d) => d.status === EpinStatus.USED).length,
      revoked: data.filter((d) => d.status === EpinStatus.REVOKED).length,
    };
    const redemptionRows = await this.redemptions.find({ where: { userId }, order: { redeemedAt: 'DESC' } });
    const planIds = [...new Set(redemptionRows.map((r) => r.planId))];
    const plans = planIds.length ? await this.plans.find({ where: { id: In(planIds) } }) : [];
    const versionIds = [...new Set(redemptionRows.map((r) => r.planVersionId))];
    const versions = versionIds.length ? await this.versions.find({ where: { id: In(versionIds) } }) : [];
    return {
      data,
      counts,
      activations: redemptionRows.map((r) => ({
        id: r.id,
        redeemedAt: r.redeemedAt,
        planId: r.planId,
        planName: plans.find((p) => p.id === r.planId)?.name ?? null,
        planVersion: versions.find((v) => v.id === r.planVersionId)?.version ?? null,
        membershipId: r.membershipId,
      })),
    };
  }

  async history(query: PinQueryDto) {
    const [pinResult, redemptionRows] = await Promise.all([
      this.list({ ...query, status: EpinStatus.USED }),
      this.redemptions.find({ order: { redeemedAt: 'DESC' }, take: 100 }),
    ]);
    const userIds = [...new Set(redemptionRows.map((r) => r.userId))];
    const users = userIds.length ? await this.users.find({ where: { id: In(userIds) } }) : [];
    const planIds = [...new Set(redemptionRows.map((r) => r.planId))];
    const plans = planIds.length ? await this.plans.find({ where: { id: In(planIds) } }) : [];
    return {
      usedPins: pinResult,
      activations: redemptionRows.map((r) => {
        const user = users.find((u) => u.id === r.userId);
        return {
          id: r.id,
          redeemedAt: r.redeemedAt,
          memberId: user?.memberCode ?? null,
          memberName: user?.fullName ?? null,
          planName: plans.find((p) => p.id === r.planId)?.name ?? null,
          planId: r.planId,
          planVersionId: r.planVersionId,
          membershipId: r.membershipId,
        };
      }),
    };
  }

  async assignmentHistory(query: PinQueryDto) {
    const { skip, take } = skipTake(query.page, query.limit);
    const [rows, total] = await this.assignments.findAndCount({
      order: { createdAt: 'DESC' },
      skip,
      take,
    });
    const epins = rows.length ? await this.epins.find({ where: { id: In(rows.map((r) => r.epinId)) } }) : [];
    const userIds = [...new Set(rows.map((r) => r.toUserId))];
    const users = userIds.length ? await this.users.find({ where: { id: In(userIds) } }) : [];
    const data = rows.map((row) => ({
      id: row.id,
      createdAt: row.createdAt,
      note: row.note,
      pinReference: epins.find((e) => e.id === row.epinId)?.reference ?? null,
      toMemberCode: users.find((u) => u.id === row.toUserId)?.memberCode ?? null,
      toMemberName: users.find((u) => u.id === row.toUserId)?.fullName ?? null,
    }));
    return paginate(data, total, query.page, query.limit);
  }

  /**
   * Activation: validate the PIN, create the membership, place the member in
   * the matrix and consume the PIN in one atomic transaction.
   */
  async redeem(userId: string, dto: RedeemPinDto, meta?: RequestMeta) {
    const pinHash = hashPin(dto.pin);

    if (dto.idempotencyKey) {
      const existing = await this.redemptions.findOne({ where: { idempotencyKey: dto.idempotencyKey } });
      if (existing) {
        const membership = await this.memberships.findOne({ where: { id: existing.membershipId } });
        return {
          success: true,
          idempotent: true,
          membershipId: existing.membershipId,
          planVersionId: existing.planVersionId,
          membershipStatus: membership?.status ?? null,
        };
      }
    }

    const result = await this.dataSource.transaction(async (manager) => {
      const locked = await manager.query<{ id: string }[]>(
        'SELECT id FROM epins WHERE pin_hash = ? FOR UPDATE',
        [pinHash],
      );
      if (!locked || locked.length === 0) {
        throw badRequest('INVALID_PIN', 'Activation PIN is not valid');
      }
      const epin = await manager.findOne(Epin, { where: { pinHash } });
      if (!epin) throw badRequest('INVALID_PIN', 'Activation PIN is not valid');

      if (epin.status === EpinStatus.USED) {
        throw conflict('PIN_ALREADY_USED', 'This PIN has already been redeemed');
      }
      if (epin.status === EpinStatus.REVOKED) {
        throw conflict('PIN_REVOKED', 'This PIN has been revoked by the administrator');
      }
      if (epin.assignedToUserId !== userId) {
        throw forbidden('PIN_NOT_ASSIGNED', 'This PIN is not assigned to your account');
      }
      if (epin.expiresAt && epin.expiresAt.getTime() < Date.now()) {
        throw badRequest('PIN_EXPIRED', 'This PIN has expired');
      }
      if (epin.planVersionId !== dto.planVersionId) {
        throw badRequest('PIN_PLAN_MISMATCH', 'This PIN belongs to a different plan version');
      }

      const version = await manager.findOne(PlanVersion, { where: { id: epin.planVersionId } });
      if (!version) throw notFound('PLAN_VERSION_NOT_FOUND', 'Plan version does not exist');
      if (version.status !== PlanVersionStatus.PUBLISHED) {
        throw badRequest('PLAN_VERSION_NOT_PUBLISHED', 'This plan version is not open for enrollment');
      }
      if (!version.pinEligible) {
        throw badRequest('PLAN_NOT_PIN_ELIGIBLE', 'This plan version does not accept activation PINs');
      }

      const existingMembership = await manager.findOne(PlanMembership, {
        where: { userId, planVersionId: version.id },
      });
      if (existingMembership) {
        throw conflict('ALREADY_ENROLLED', 'You already hold a position in this plan version');
      }

      const member = await manager.findOne(User, { where: { id: userId } });
      if (!member) throw notFound('USER_NOT_FOUND', 'Member does not exist');
      if (member.status === UserStatus.BLOCKED || member.status === UserStatus.SUSPENDED) {
        throw forbidden('ACCOUNT_RESTRICTED', 'Your account is not allowed to activate a plan');
      }

      await this.wallet.ensureWallet(manager, userId);

      const membership = manager.create(PlanMembership, {
        userId,
        planId: epin.planId,
        planVersionId: version.id,
        status: MembershipStatus.ACTIVE,
        activatedAt: new Date(),
      });
      await manager.save(membership);

      // `member.sponsorId` is null for members who registered without a
      // sponsor: placement then starts from the plan version's virtual
      // system root instead of a sponsor subtree.
      const placed = await this.matrix.placeMembership(manager, {
        planVersionId: version.id,
        membershipId: membership.id,
        userId,
        sponsorUserId: member.sponsorId,
        actorUserId: userId,
      });

      epin.status = EpinStatus.USED;
      epin.usedByUserId = userId;
      epin.usedAt = new Date();
      await manager.save(epin);

      const redemption = manager.create(EpinRedemption, {
        epinId: epin.id,
        userId,
        planId: epin.planId,
        planVersionId: version.id,
        membershipId: membership.id,
        idempotencyKey: dto.idempotencyKey ?? null,
        ipAddress: meta?.ip ?? null,
      });
      await manager.save(redemption);

      await manager.update(PlanMembership, { id: membership.id }, { epinRedemptionId: redemption.id });

      if (member.status === UserStatus.INACTIVE) {
        await manager.update(
          User,
          { id: userId },
          { status: UserStatus.ACTIVE, activatedAt: new Date() },
        );
      }

      await this.audit.record({
        actorUserId: userId,
        action: 'EPIN_REDEEMED',
        entityType: 'EPIN',
        entityId: epin.id,
        metadata: {
          reference: epin.reference,
          planVersionId: version.id,
          membershipId: membership.id,
          nodeId: placed.node.id,
          strategy: placed.strategy,
        },
        ip: meta?.ip,
        userAgent: meta?.userAgent,
      });

      return {
        success: true,
        idempotent: false,
        membershipId: membership.id,
        planId: epin.planId,
        planVersionId: version.id,
        membershipStatus: MembershipStatus.ACTIVE,
        node: {
          id: placed.node.id,
          position: placed.node.position,
          depth: placed.node.depth,
          parentId: placed.node.parentId,
          strategy: placed.strategy,
        },
      };
    });

    return result;
  }

  async counts() {
    const rows = await this.epins
      .createQueryBuilder('e')
      .select('e.status', 'status')
      .addSelect('COUNT(*)', 'count')
      .groupBy('e.status')
      .getRawMany<{ status: string; count: string }>();
    const byStatus: Record<string, number> = {};
    for (const row of rows) byStatus[row.status] = Number(row.count);
    return {
      available: byStatus[EpinStatus.UNUSED] ?? 0,
      assigned: byStatus[EpinStatus.ASSIGNED] ?? 0,
      used: byStatus[EpinStatus.USED] ?? 0,
      revoked: byStatus[EpinStatus.REVOKED] ?? 0,
      total: Object.values(byStatus).reduce((a, b) => a + b, 0),
    };
  }

  /** Authorised PIN metadata export (never includes raw PIN values). */
  async exportCsv(query: PinQueryDto): Promise<string> {
    const result = await this.list({ ...query, page: 1, limit: 100 });
    const header = [
      'reference',
      'pin_last4',
      'plan',
      'plan_version',
      'status',
      'assigned_to',
      'assigned_at',
      'used_by',
      'used_at',
      'expires_at',
      'created_at',
    ].join(',');
    const lines = result.data.map((row) =>
      [
        row.reference,
        row.pinLast4,
        row.planName ?? '',
        row.planVersion ?? '',
        row.status,
        row.assignedToCode ?? '',
        row.assignedAt ? new Date(row.assignedAt).toISOString() : '',
        row.usedByName ? `${row.usedByName}` : '',
        row.usedAt ? new Date(row.usedAt).toISOString() : '',
        row.expiresAt ? new Date(row.expiresAt).toISOString() : '',
        new Date(row.createdAt).toISOString(),
      ]
        .map((value) => `"${String(value).replace(/"/g, '""')}"`)
        .join(','),
    );
    return [header, ...lines].join('\n');
  }

  async planVersionForMember(versionId: string): Promise<PlanVersion> {
    const version = await this.versions.findOne({ where: { id: versionId } });
    if (!version) throw notFound('PLAN_VERSION_NOT_FOUND', 'Plan version does not exist');
    return version;
  }

  async ensureManagerTx<T>(fn: (manager: EntityManager) => Promise<T>): Promise<T> {
    return this.dataSource.transaction(fn);
  }
}
