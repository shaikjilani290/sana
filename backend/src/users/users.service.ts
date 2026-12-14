import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Not, Repository } from 'typeorm';
import {
  MatrixNode,
  Plan,
  PlanMembership,
  PlanVersion,
  RefreshToken,
  User,
  UserBankAccount,
  Wallet,
} from '../common/entities';
import { MembershipStatus, UserRole, UserStatus } from '../common/enums';
import { badRequest, conflict, forbidden, notFound } from '../common/api-error';
import { paginate, skipTake } from '../common/pagination';
import { maskAccountNumber } from '../common/crypto';
import { AuditService } from '../audit/audit.service';
import { MemberQueryDto, UpdateMemberStatusDto, UpdateProfileDto } from './users.dto';
import { env } from '../config/env';
import { toPaise } from '../common/money';

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Wallet) private readonly wallets: Repository<Wallet>,
    @InjectRepository(PlanMembership) private readonly memberships: Repository<PlanMembership>,
    @InjectRepository(PlanVersion) private readonly versions: Repository<PlanVersion>,
    @InjectRepository(Plan) private readonly plans: Repository<Plan>,
    @InjectRepository(MatrixNode) private readonly nodes: Repository<MatrixNode>,
    @InjectRepository(UserBankAccount) private readonly bankAccounts: Repository<UserBankAccount>,
    @InjectRepository(RefreshToken) private readonly refreshTokens: Repository<RefreshToken>,
    private readonly audit: AuditService,
  ) {}

  async list(query: MemberQueryDto) {
    const { skip, take } = skipTake(query.page, query.limit);
    const qb = this.users
      .createQueryBuilder('u')
      .leftJoin('users', 'sponsor', 'sponsor.id = u.sponsorId')
      .where('u.role = :role', { role: UserRole.MEMBER });

    if (query.status) qb.andWhere('u.status = :status', { status: query.status });
    if (query.sponsorId) qb.andWhere('u.sponsorId = :sponsorId', { sponsorId: query.sponsorId });
    if (query.search) {
      qb.andWhere(
        '(u.memberCode LIKE :s OR u.fullName LIKE :s OR u.email LIKE :s OR u.mobile LIKE :s)',
        { s: `%${query.search}%` },
      );
    }
    if (query.planId) {
      qb.andWhere(
        'EXISTS (SELECT 1 FROM plan_memberships pm WHERE pm.user_id = u.id AND pm.plan_id = :planId)',
        { planId: query.planId },
      );
    }

    const total = await qb.getCount();
    const { entities: memberRows, raw } = await qb
      .addSelect('sponsor.full_name', 'sponsorName')
      .addSelect('sponsor.member_code', 'sponsorCode')
      .orderBy('u.createdAt', 'DESC')
      .offset(skip)
      .limit(take)
      .getRawAndEntities();

    const ids = memberRows.map((r) => r.id);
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
    const walletRows = ids.length
      ? await this.wallets.find({ where: { userId: In(ids) } })
      : [];

    const data = memberRows.map((user: User, index: number) => {
      const wallet = walletRows.find((w) => w.userId === user.id);
      const count = Number(planCounts.find((c) => c.userId === user.id)?.count ?? 0);
      return {
        id: user.id,
        memberCode: user.memberCode,
        fullName: user.fullName,
        email: user.email,
        mobile: user.mobile,
        status: user.status,
        role: user.role,
        sponsorId: user.sponsorId,
        sponsorName: raw[index]?.sponsorName ?? null,
        sponsorCode: raw[index]?.sponsorCode ?? null,
        referralCode: user.referralCode,
        activePlans: count,
        availableBalancePaise: wallet?.availableBalancePaise ?? '0',
        pendingBalancePaise: wallet?.pendingBalancePaise ?? '0',
        createdAt: user.createdAt,
        lastLoginAt: user.lastLoginAt,
        isSeedData: Boolean(user.isSeedData),
      };
    });

    return paginate(data, total, query.page, query.limit);
  }

  async findByIdOrFail(id: string): Promise<User> {
    const user = await this.users.findOne({ where: { id } });
    if (!user) throw notFound('USER_NOT_FOUND', 'Member does not exist');
    return user;
  }

  async detail(id: string) {
    const user = await this.findByIdOrFail(id);
    const sponsor = user.sponsorId
      ? await this.users.findOne({ where: { id: user.sponsorId } })
      : null;
    const [wallet, memberships, bank, directReferrals] = await Promise.all([
      this.wallets.findOne({ where: { userId: id } }),
      this.memberships.find({ where: { userId: id }, order: { createdAt: 'DESC' } }),
      this.bankAccounts.findOne({ where: { userId: id } }),
      this.users.count({ where: { sponsorId: id, role: UserRole.MEMBER } }),
    ]);

    const versionIds = memberships.map((m) => m.planVersionId);
    const versions = versionIds.length
      ? await this.versions.find({ where: { id: In(versionIds) } })
      : [];
    const planIds = memberships.map((m) => m.planId);
    const plans = planIds.length ? await this.plans.find({ where: { id: In(planIds) } }) : [];
    const nodes = versionIds.length
      ? await this.nodes.find({ where: { userId: id, planVersionId: In(versionIds) } })
      : [];

    return {
      id: user.id,
      memberCode: user.memberCode,
      fullName: user.fullName,
      email: user.email,
      mobile: user.mobile,
      role: user.role,
      status: user.status,
      referralCode: user.referralCode,
      referralLink: `${env.publicAppUrl}/register?ref=${user.referralCode}`,
      sponsor: sponsor
        ? { id: sponsor.id, memberCode: sponsor.memberCode, fullName: sponsor.fullName, status: sponsor.status }
        : null,
      directReferrals,
      wallet: wallet
        ? {
            pendingBalancePaise: wallet.pendingBalancePaise,
            availableBalancePaise: wallet.availableBalancePaise,
            heldBalancePaise: wallet.heldBalancePaise,
            totalCreditedPaise: wallet.totalCreditedPaise,
            totalWithdrawnPaise: wallet.totalWithdrawnPaise,
            totalReversedPaise: wallet.totalReversedPaise,
          }
        : null,
      bank: bank
        ? {
            accountHolderName: bank.accountHolderName,
            bankName: bank.bankName,
            maskedAccountNumber: maskAccountNumber(bank.accountNumberLast4),
            ifscCode: bank.ifscCode,
            branchName: bank.branchName,
            verificationStatus: bank.verificationStatus,
          }
        : null,
      memberships: memberships.map((membership) => {
        const version = versions.find((v) => v.id === membership.planVersionId);
        const plan = plans.find((p) => p.id === membership.planId);
        const node = nodes.find((n) => n.membershipId === membership.id);
        return {
          id: membership.id,
          planId: membership.planId,
          planName: plan?.name ?? null,
          planCode: plan?.code ?? null,
          planVersionId: membership.planVersionId,
          planVersion: version?.version ?? null,
          width: version?.width ?? null,
          height: version?.height ?? null,
          status: membership.status,
          activatedAt: membership.activatedAt,
          position: node ? { nodeId: node.id, position: node.position, depth: node.depth } : null,
        };
      }),
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
      lastLoginAt: user.lastLoginAt,
      activatedAt: user.activatedAt,
    };
  }

  async updateStatus(id: string, dto: UpdateMemberStatusDto, actorId: string) {
    const user = await this.findByIdOrFail(id);
    if (user.role === UserRole.SUPER_ADMIN) {
      throw forbidden('CANNOT_MODIFY_ADMIN', 'Administrator accounts cannot be modified through this endpoint');
    }
    if (user.status === dto.status) {
      return this.detail(id);
    }
    await this.users.update({ id }, { status: dto.status });
    if (dto.status === UserStatus.SUSPENDED || dto.status === UserStatus.BLOCKED) {
      await this.refreshTokens.update({ userId: id, revokedAt: IsNull() }, { revokedAt: new Date() });
    }
    await this.audit.record({
      actorUserId: actorId,
      action: 'MEMBER_STATUS_CHANGED',
      entityType: 'USER',
      entityId: id,
      metadata: { from: user.status, to: dto.status, reason: dto.reason ?? null },
    });
    return this.detail(id);
  }

  async profile(userId: string) {
    const user = await this.findByIdOrFail(userId);
    const sponsor = user.sponsorId ? await this.users.findOne({ where: { id: user.sponsorId } }) : null;
    const wallet = await this.wallets.findOne({ where: { userId } });
    const bank = await this.bankAccounts.findOne({ where: { userId } });
    const directReferrals = await this.users.count({ where: { sponsorId: userId } });
    const memberships = await this.memberships.count({
      where: { userId, status: MembershipStatus.ACTIVE },
    });
    return {
      id: user.id,
      memberCode: user.memberCode,
      fullName: user.fullName,
      email: user.email,
      mobile: user.mobile,
      status: user.status,
      role: user.role,
      referralCode: user.referralCode,
      referralLink: `${env.publicAppUrl}/register?ref=${user.referralCode}`,
      sponsor: sponsor
        ? { id: sponsor.id, memberCode: sponsor.memberCode, fullName: sponsor.fullName, status: sponsor.status }
        : null,
      directReferrals,
      activePlans: memberships,
      availableBalancePaise: wallet?.availableBalancePaise ?? '0',
      pendingBalancePaise: wallet?.pendingBalancePaise ?? '0',
      heldBalancePaise: wallet?.heldBalancePaise ?? '0',
      bank: bank
        ? {
            accountHolderName: bank.accountHolderName,
            bankName: bank.bankName,
            maskedAccountNumber: maskAccountNumber(bank.accountNumberLast4),
            ifscCode: bank.ifscCode,
            branchName: bank.branchName,
            verificationStatus: bank.verificationStatus,
          }
        : null,
      createdAt: user.createdAt,
      activatedAt: user.activatedAt,
    };
  }

  async updateProfile(userId: string, dto: UpdateProfileDto) {
    const user = await this.findByIdOrFail(userId);
    if (dto.email && dto.email.toLowerCase() !== user.email) {
      const existing = await this.users.findOne({ where: { email: dto.email.toLowerCase(), id: Not(userId) } });
      if (existing) throw conflict('EMAIL_IN_USE', 'This email is already registered');
    }
    if (dto.mobile && dto.mobile !== user.mobile) {
      const existing = await this.users.findOne({ where: { mobile: dto.mobile, id: Not(userId) } });
      if (existing) throw conflict('MOBILE_IN_USE', 'This mobile number is already registered');
    }
    await this.users.update(
      { id: userId },
      {
        fullName: dto.fullName ?? user.fullName,
        email: dto.email ? dto.email.toLowerCase() : user.email,
        mobile: dto.mobile ?? user.mobile,
      },
    );
    await this.audit.record({
      actorUserId: userId,
      action: 'PROFILE_UPDATED',
      entityType: 'USER',
      entityId: userId,
      metadata: { ...dto },
    });
    return this.profile(userId);
  }

  /** Plans the member belongs to, with their matrix position and income to date. */
  async myPlans(userId: string) {
    const memberships = await this.memberships.find({ where: { userId }, order: { createdAt: 'DESC' } });
    if (memberships.length === 0) return { data: [] };
    const versionIds = memberships.map((m) => m.planVersionId);
    const [versions, plans, nodes] = await Promise.all([
      this.versions.find({ where: { id: In(versionIds) } }),
      this.plans.find({ where: { id: In(memberships.map((m) => m.planId)) } }),
      this.nodes.find({ where: { userId, planVersionId: In(versionIds) } }),
    ]);

    const data = memberships.map((membership) => {
      const version = versions.find((v) => v.id === membership.planVersionId);
      const plan = plans.find((p) => p.id === membership.planId);
      const node = nodes.find((n) => n.membershipId === membership.id);
      return {
        membershipId: membership.id,
        planId: membership.planId,
        planName: plan?.name ?? null,
        planCode: plan?.code ?? null,
        planVersionId: membership.planVersionId,
        planVersion: version?.version ?? null,
        width: version?.width ?? null,
        height: version?.height ?? null,
        commissionMode: version?.commissionMode ?? null,
        eligibleSaleAmountPaise: version?.eligibleSaleAmountPaise ?? '0',
        status: membership.status,
        activatedAt: membership.activatedAt,
        node: node ? { nodeId: node.id, position: node.position, depth: node.depth } : null,
      };
    });
    return { data };
  }

  async listAllForExport(query: MemberQueryDto) {
    const result = await this.list({ ...query, page: 1, limit: 100 });
    return result.data;
  }

  async assertMemberExists(id: string): Promise<User> {
    const user = await this.findByIdOrFail(id);
    if (user.role !== UserRole.MEMBER) {
      throw badRequest('NOT_A_MEMBER', 'Target account is not a member account');
    }
    return user;
  }

  async counts() {
    const [total, active, inactive, suspended] = await Promise.all([
      this.users.count({ where: { role: UserRole.MEMBER } }),
      this.users.count({ where: { role: UserRole.MEMBER, status: UserStatus.ACTIVE } }),
      this.users.count({ where: { role: UserRole.MEMBER, status: UserStatus.INACTIVE } }),
      this.users.count({ where: { role: UserRole.MEMBER, status: UserStatus.SUSPENDED } }),
    ]);
    return { total, active, inactive, suspended };
  }

  walletTotal(wallet: Wallet | null): string {
    if (!wallet) return '0';
    return (
      toPaise(wallet.availableBalancePaise) +
      toPaise(wallet.pendingBalancePaise) +
      toPaise(wallet.heldBalancePaise)
    ).toString();
  }
}
