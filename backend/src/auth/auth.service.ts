import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { DataSource, IsNull, MoreThan, Repository } from 'typeorm';
import { PasswordResetToken, RefreshToken, User, Wallet } from '../common/entities';
import { UserRole, UserStatus } from '../common/enums';
import { badRequest, conflict, forbidden, notFound, tooManyRequests, unauthorized } from '../common/api-error';
import {
  generateSecurePin,
  hashPassword,
  randomCode,
  randomMemberCode,
  randomToken,
  sha256,
  verifyPassword,
} from '../common/crypto';
import { env } from '../config/env';
import { AuditService } from '../audit/audit.service';
import { MailService } from '../mail/mail.service';
import { ChangePasswordDto, ForgotPasswordDto, LoginDto, RegisterDto, ResetPasswordDto } from './auth.dto';
import type { RequestMeta } from '../common/auth-context';

/** Upper bound while walking a sponsor chain; a cycle always terminates earlier. */
const MAX_SPONSOR_CHAIN_HOPS = 1000;

export interface PublicUser {
  id: string;
  memberCode: string;
  fullName: string;
  email: string;
  mobile: string;
  role: UserRole;
  status: UserStatus;
  referralCode: string;
  sponsorId: string | null;
  sponsorName?: string | null;
  referralLink: string;
  createdAt: Date;
  activatedAt: Date | null;
  lastLoginAt: Date | null;
}

export interface AuthResult {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: PublicUser;
}

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(RefreshToken) private readonly refreshTokens: Repository<RefreshToken>,
    @InjectRepository(PasswordResetToken) private readonly resetTokens: Repository<PasswordResetToken>,
    @InjectRepository(Wallet) private readonly wallets: Repository<Wallet>,
    private readonly jwt: JwtService,
    private readonly dataSource: DataSource,
    private readonly audit: AuditService,
    private readonly mail: MailService,
  ) {}

  private accessTtlSeconds(): number {
    const raw = env.jwtAccessTtl.trim();
    const match = /^(\d+)([smhd])?$/.exec(raw);
    if (!match) return 1800;
    const value = Number(match[1]);
    const unit = match[2] ?? 's';
    const multipliers: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86400 };
    return value * (multipliers[unit] ?? 1);
  }

  async toPublicUser(user: User, sponsorName?: string | null): Promise<PublicUser> {
    let resolvedSponsorName = sponsorName ?? null;
    if (resolvedSponsorName === undefined && user.sponsorId) {
      const sponsor = await this.users.findOne({ where: { id: user.sponsorId } });
      resolvedSponsorName = sponsor?.fullName ?? null;
    }
    return {
      id: user.id,
      memberCode: user.memberCode,
      fullName: user.fullName,
      email: user.email,
      mobile: user.mobile,
      role: user.role,
      status: user.status,
      referralCode: user.referralCode,
      sponsorId: user.sponsorId,
      sponsorName: resolvedSponsorName,
      referralLink: `${env.publicAppUrl}/register?ref=${user.referralCode}`,
      createdAt: user.createdAt,
      activatedAt: user.activatedAt,
      lastLoginAt: user.lastLoginAt,
    };
  }

  private async issueTokens(user: User, meta?: RequestMeta): Promise<AuthResult> {
    const accessToken = await this.jwt.signAsync(
      { sub: user.id, role: user.role, type: 'access' },
      { expiresIn: this.accessTtlSeconds() },
    );
    const rawRefresh = randomCode(48);
    const expiresAt = new Date(Date.now() + env.jwtRefreshTtlDays * 86400 * 1000);
    await this.refreshTokens.save(
      this.refreshTokens.create({
        userId: user.id,
        tokenHash: sha256(rawRefresh),
        expiresAt,
        userAgent: meta?.userAgent ?? null,
        ipAddress: meta?.ip ?? null,
      }),
    );
    return {
      accessToken,
      refreshToken: rawRefresh,
      expiresIn: this.accessTtlSeconds(),
      user: await this.toPublicUser(user),
    };
  }

  async sponsorLookup(code: string) {
    const normalized = code.trim();
    const sponsor = await this.users
      .createQueryBuilder('u')
      .where('u.memberCode = :code OR u.referralCode = :code', { code: normalized.toUpperCase() })
      .getOne();
    if (!sponsor) throw notFound('SPONSOR_NOT_FOUND', 'No member exists with this sponsor code');
    if (sponsor.role !== UserRole.MEMBER) {
      throw badRequest('INVALID_SPONSOR', 'Administrator accounts cannot sponsor members');
    }
    if (sponsor.status === UserStatus.BLOCKED || sponsor.status === UserStatus.SUSPENDED) {
      throw badRequest('INVALID_SPONSOR', 'This sponsor account is not active');
    }
    return {
      memberCode: sponsor.memberCode,
      fullName: sponsor.fullName,
      status: sponsor.status,
      referralCode: sponsor.referralCode,
    };
  }

  async register(dto: RegisterDto, meta?: RequestMeta): Promise<AuthResult> {
    if (dto.password !== dto.confirmPassword) {
      throw badRequest('PASSWORD_MISMATCH', 'Password confirmation does not match');
    }

    // Sponsor is optional: no code (or only whitespace) means no sponsor at all.
    const sponsor = await this.resolveSponsor(dto.sponsorCode);

    const email = dto.email.trim().toLowerCase();
    const duplicate = await this.users.findOne({
      where: [{ email }, { mobile: dto.mobile.trim() }],
    });
    if (duplicate) {
      throw conflict(
        'MEMBER_EXISTS',
        duplicate.email === email ? 'This email is already registered' : 'This mobile number is already registered',
      );
    }

    const passwordHash = await hashPassword(dto.password);

    // Member IDs are `SIEC` + six random digits (never sequential). A code
    // that collides — either with an existing member or with a concurrent
    // registration — is simply retried with a fresh one; the unique index on
    // `users.member_code` is the final guard.
    let created: User | null = null;
    for (let attempt = 0; attempt < 5 && !created; attempt++) {
      const memberCode = randomMemberCode();
      try {
        created = await this.dataSource.transaction(async (manager) => {
          const clash = await manager.findOne(User, { where: { memberCode } });
          if (clash) return null;

          const user = manager.create(User, {
            memberCode,
            fullName: dto.fullName.trim(),
            email,
            mobile: dto.mobile.trim(),
            passwordHash,
            role: UserRole.MEMBER,
            status: UserStatus.INACTIVE,
            // No sponsor by default; assigned below only when a code was supplied.
            sponsorId: null,
            referralCode: randomCode(8),
          });
          await manager.save(user);
          if (sponsor) {
            // A member can never sponsor themselves.
            if (sponsor.id === user.id) {
              throw badRequest('SELF_SPONSORSHIP', 'A member cannot sponsor themselves');
            }
            user.sponsorId = sponsor.id;
            await manager.save(user);
          }
          await manager.save(manager.create(Wallet, { userId: user.id }));
          return user;
        });
      } catch (error) {
        // Only a duplicate-key race on `member_code` is worth retrying; any
        // other failure (validation, self-sponsorship) must surface now.
        const message = error instanceof Error ? error.message : '';
        const duplicate = message.includes('Duplicate entry') || message.includes('ER_DUP_ENTRY');
        if (!duplicate || attempt === 4) throw error;
      }
    }
    if (!created) {
      throw conflict('MEMBER_CODE_UNAVAILABLE', 'Could not allocate a member ID, please try again');
    }

    await this.audit.record({
      actorUserId: created.id,
      actorRole: created.role,
      action: 'MEMBER_REGISTERED',
      entityType: 'USER',
      entityId: created.id,
      metadata: { memberCode: created.memberCode, sponsorId: created.sponsorId },
      ip: meta?.ip,
      userAgent: meta?.userAgent,
    });

    return this.issueTokens(created, meta);
  }

  /**
   * Resolves an optional sponsor code (member code or referral code).
   *
   * Returns `null` when no code was supplied, so members can register without
   * a sponsor. A code that was explicitly supplied is fully validated: unknown
   * codes, administrator sponsors, suspended/blocked sponsors and referral
   * chains that are already circular are rejected.
   */
  private async resolveSponsor(rawCode: string | null | undefined): Promise<User | null> {
    const code = rawCode?.trim().toUpperCase();
    if (!code) return null;

    const sponsor = await this.users
      .createQueryBuilder('u')
      .where('u.memberCode = :code OR u.referralCode = :code', { code })
      .getOne();
    if (!sponsor) throw badRequest('INVALID_SPONSOR', 'Sponsor ID is invalid');
    if (sponsor.role !== UserRole.MEMBER) {
      throw badRequest('INVALID_SPONSOR', 'Administrator accounts cannot sponsor members');
    }
    if (sponsor.status === UserStatus.BLOCKED || sponsor.status === UserStatus.SUSPENDED) {
      throw badRequest('INVALID_SPONSOR', 'This sponsor account cannot refer new members');
    }
    await this.assertNoReferralCycle(sponsor);
    return sponsor;
  }

  /**
   * Walks the sponsor chain upwards so linking to this sponsor can never
   * produce a circular referral relationship (A → B → … → A).
   */
  private async assertNoReferralCycle(sponsor: User): Promise<void> {
    const visited = new Set<string>([sponsor.id]);
    let cursorId = sponsor.sponsorId;
    let hops = 0;
    while (cursorId) {
      if (visited.has(cursorId)) {
        throw badRequest('CIRCULAR_SPONSOR', 'This sponsor code would create a circular referral relationship');
      }
      visited.add(cursorId);
      const parent = await this.users.findOne({ where: { id: cursorId } });
      if (!parent) break;
      cursorId = parent.sponsorId;
      if (++hops >= MAX_SPONSOR_CHAIN_HOPS) {
        throw badRequest('CIRCULAR_SPONSOR', 'This sponsor code would create a circular referral relationship');
      }
    }
  }

  async login(dto: LoginDto, meta?: RequestMeta): Promise<AuthResult> {
    const identifier = dto.identifier.trim();
    const user = await this.users
      .createQueryBuilder('u')
      .addSelect('u.passwordHash')
      .where('u.email = :identifier OR u.mobile = :identifier OR u.memberCode = :code', {
        identifier: identifier.toLowerCase(),
        code: identifier.toUpperCase(),
      })
      .getOne();

    if (!user) throw unauthorized('INVALID_CREDENTIALS', 'Invalid email/mobile or password');

    if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
      const minutes = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000);
      throw tooManyRequests(
        'ACCOUNT_TEMPORARILY_LOCKED',
        `Too many failed attempts. Try again in ${minutes} minute(s).`,
      );
    }

    if (user.status === UserStatus.BLOCKED) {
      throw forbidden('ACCOUNT_BLOCKED', 'This account is blocked. Contact support.');
    }

    const valid = await verifyPassword(dto.password, user.passwordHash);
    if (!valid) {
      const attempts = user.failedLoginAttempts + 1;
      const lock = attempts >= env.loginMaxAttempts ? new Date(Date.now() + env.loginLockMinutes * 60000) : null;
      await this.users.update(
        { id: user.id },
        { failedLoginAttempts: attempts, lockedUntil: lock },
      );
      await this.audit.record({
        actorUserId: user.id,
        action: 'LOGIN_FAILED',
        entityType: 'USER',
        entityId: user.id,
        metadata: { attempts, locked: Boolean(lock) },
        ip: meta?.ip,
        userAgent: meta?.userAgent,
      });
      if (lock) {
        throw tooManyRequests(
          'ACCOUNT_TEMPORARILY_LOCKED',
          `Too many failed attempts. Try again in ${env.loginLockMinutes} minute(s).`,
        );
      }
      throw unauthorized('INVALID_CREDENTIALS', 'Invalid email/mobile or password');
    }

    await this.users.update(
      { id: user.id },
      { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date() },
    );
    user.failedLoginAttempts = 0;
    user.lockedUntil = null;
    user.lastLoginAt = new Date();

    await this.audit.record({
      actorUserId: user.id,
      actorRole: user.role,
      action: 'LOGIN_SUCCESS',
      entityType: 'USER',
      entityId: user.id,
      ip: meta?.ip,
      userAgent: meta?.userAgent,
    });

    return this.issueTokens(user, meta);
  }

  async refresh(rawToken: string, meta?: RequestMeta): Promise<AuthResult> {
    const hash = sha256(rawToken);
    const record = await this.refreshTokens.findOne({
      where: { tokenHash: hash, revokedAt: IsNull(), expiresAt: MoreThan(new Date()) },
    });
    if (!record) throw unauthorized('INVALID_REFRESH_TOKEN', 'Refresh token is invalid or expired');
    const user = await this.users.findOne({ where: { id: record.userId } });
    if (!user) throw unauthorized('INVALID_REFRESH_TOKEN', 'Account no longer exists');
    if (user.status === UserStatus.BLOCKED || user.status === UserStatus.SUSPENDED) {
      throw forbidden('ACCOUNT_RESTRICTED', 'Account is not allowed to sign in');
    }
    record.revokedAt = new Date();
    await this.refreshTokens.save(record);
    return this.issueTokens(user, meta);
  }

  async logout(userId: string, rawToken?: string): Promise<{ success: boolean }> {
    if (rawToken) {
      await this.refreshTokens.update(
        { userId, tokenHash: sha256(rawToken), revokedAt: IsNull() },
        { revokedAt: new Date() },
      );
    } else {
      await this.refreshTokens.update({ userId, revokedAt: IsNull() }, { revokedAt: new Date() });
    }
    await this.audit.record({
      actorUserId: userId,
      action: 'LOGOUT',
      entityType: 'USER',
      entityId: userId,
    });
    return { success: true };
  }

  async me(userId: string): Promise<PublicUser> {
    const user = await this.users.findOne({ where: { id: userId } });
    if (!user) throw notFound('USER_NOT_FOUND', 'Account does not exist');
    return this.toPublicUser(user);
  }

  async changePassword(userId: string, dto: ChangePasswordDto): Promise<{ success: boolean }> {
    if (dto.newPassword !== dto.confirmPassword) {
      throw badRequest('PASSWORD_MISMATCH', 'Password confirmation does not match');
    }
    const user = await this.users
      .createQueryBuilder('u')
      .addSelect('u.passwordHash')
      .where('u.id = :id', { id: userId })
      .getOne();
    if (!user) throw notFound('USER_NOT_FOUND', 'Account does not exist');
    const valid = await verifyPassword(dto.currentPassword, user.passwordHash);
    if (!valid) throw badRequest('INVALID_CURRENT_PASSWORD', 'Current password is incorrect');
    if (await verifyPassword(dto.newPassword, user.passwordHash)) {
      throw badRequest('PASSWORD_UNCHANGED', 'New password must be different from the current password');
    }
    await this.users.update({ id: userId }, { passwordHash: await hashPassword(dto.newPassword) });
    await this.refreshTokens.update({ userId, revokedAt: IsNull() }, { revokedAt: new Date() });
    await this.audit.record({
      actorUserId: userId,
      action: 'PASSWORD_CHANGED',
      entityType: 'USER',
      entityId: userId,
    });
    return { success: true };
  }

  /** Used by the seeder to build consistent secure PIN fixtures. */
  newPin(): { pin: string; pinHash: string } {
    return generateSecurePin();
  }

  /**
   * Starts a password reset. Always returns the same response so the endpoint
   * cannot be used to discover which emails/members exist. If the identifier
   * matches an account, a single-use token is created and emailed.
   */
  async requestPasswordReset(dto: ForgotPasswordDto, meta?: RequestMeta): Promise<{ success: boolean }> {
    const identifier = dto.identifier.trim();
    const user = await this.users
      .createQueryBuilder('u')
      .where('u.email = :identifier OR u.mobile = :identifier OR u.memberCode = :code', {
        identifier: identifier.toLowerCase(),
        code: identifier.toUpperCase(),
      })
      .getOne();

    if (user && user.status !== UserStatus.BLOCKED) {
      // Invalidate any outstanding tokens, then issue exactly one new one.
      await this.resetTokens.update({ userId: user.id, usedAt: IsNull() }, { usedAt: new Date() });

      const rawToken = randomToken(32);
      const expiresAt = new Date(Date.now() + env.passwordResetTtlMinutes * 60_000);
      await this.resetTokens.save(
        this.resetTokens.create({
          userId: user.id,
          tokenHash: sha256(rawToken),
          expiresAt,
          requestedIp: meta?.ip ?? null,
        }),
      );

      const resetUrl = `${env.publicAppUrl.replace(/\/$/, '')}/reset-password?token=${rawToken}`;
      await this.mail.send(
        this.mail.passwordReset(user.email, user.fullName, resetUrl, env.passwordResetTtlMinutes),
      );

      await this.audit.record({
        actorUserId: user.id,
        action: 'PASSWORD_RESET_REQUESTED',
        entityType: 'USER',
        entityId: user.id,
        ip: meta?.ip,
        userAgent: meta?.userAgent,
      });
    }

    return { success: true };
  }

  /** Completes a password reset with a single-use, unexpired token. */
  async resetPassword(dto: ResetPasswordDto, meta?: RequestMeta): Promise<{ success: boolean }> {
    if (dto.newPassword !== dto.confirmPassword) {
      throw badRequest('PASSWORD_MISMATCH', 'Password confirmation does not match');
    }

    const record = await this.resetTokens.findOne({
      where: { tokenHash: sha256(dto.token), usedAt: IsNull(), expiresAt: MoreThan(new Date()) },
    });
    if (!record) {
      throw badRequest('INVALID_RESET_TOKEN', 'This password reset link is invalid or has expired');
    }

    const user = await this.users.findOne({ where: { id: record.userId } });
    if (!user) throw badRequest('INVALID_RESET_TOKEN', 'This password reset link is invalid or has expired');

    await this.users.update({ id: user.id }, { passwordHash: await hashPassword(dto.newPassword) });
    record.usedAt = new Date();
    await this.resetTokens.save(record);
    // A reset is a security event: sign the member out everywhere.
    await this.refreshTokens.update({ userId: user.id, revokedAt: IsNull() }, { revokedAt: new Date() });

    await this.audit.record({
      actorUserId: user.id,
      action: 'PASSWORD_RESET_COMPLETED',
      entityType: 'USER',
      entityId: user.id,
      ip: meta?.ip,
      userAgent: meta?.userAgent,
    });

    return { success: true };
  }
}
