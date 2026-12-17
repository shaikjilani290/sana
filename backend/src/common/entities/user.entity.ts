import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { UserRole, UserStatus } from '../enums';

@Entity('users')
@Index(['role', 'status'])
export class User {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id!: string;

  @Column({ name: 'member_code', type: 'varchar', length: 20, unique: true })
  memberCode!: string;

  @Column({ name: 'full_name', type: 'varchar', length: 150 })
  fullName!: string;

  @Column({ type: 'varchar', length: 190, unique: true })
  email!: string;

  @Column({ type: 'varchar', length: 20, unique: true })
  mobile!: string;

  @Column({ name: 'password_hash', type: 'varchar', length: 255, select: false })
  passwordHash!: string;

  @Column({ type: 'enum', enum: UserRole, default: UserRole.MEMBER })
  role!: UserRole;

  @Column({ type: 'enum', enum: UserStatus, default: UserStatus.INACTIVE })
  status!: UserStatus;

  /**
   * Optional sponsor (member code / referral code owner).
   * NULL when the member registered without a sponsor; matrix placement for
   * such members starts from the plan version's virtual system root.
   */
  @Column({ name: 'sponsor_id', type: 'bigint', unsigned: true, nullable: true })
  sponsorId!: string | null;

  @Column({ name: 'referral_code', type: 'varchar', length: 20, unique: true })
  referralCode!: string;

  @Column({ name: 'failed_login_attempts', type: 'int', default: 0 })
  failedLoginAttempts!: number;

  @Column({ name: 'locked_until', type: 'datetime', nullable: true })
  lockedUntil!: Date | null;

  @Column({ name: 'last_login_at', type: 'datetime', nullable: true })
  lastLoginAt!: Date | null;

  @Column({ name: 'activated_at', type: 'datetime', nullable: true })
  activatedAt!: Date | null;

  @Column({ name: 'is_seed_data', type: 'tinyint', width: 1, default: 0 })
  isSeedData!: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  updatedAt!: Date;
}

@Entity('user_bank_accounts')
@Index(['userId'], { unique: true })
export class UserBankAccount {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id!: string;

  @Column({ name: 'user_id', type: 'bigint', unsigned: true })
  userId!: string;

  @Column({ name: 'account_holder_name', type: 'varchar', length: 150 })
  accountHolderName!: string;

  @Column({ name: 'bank_name', type: 'varchar', length: 120 })
  bankName!: string;

  /** AES-256-GCM ciphertext. Never returned by any list endpoint. */
  @Column({ name: 'account_number_encrypted', type: 'varchar', length: 512, select: false })
  accountNumberEncrypted!: string;

  @Column({ name: 'account_number_last4', type: 'varchar', length: 4 })
  accountNumberLast4!: string;

  @Column({ name: 'ifsc_code', type: 'varchar', length: 11 })
  ifscCode!: string;

  @Column({ name: 'branch_name', type: 'varchar', length: 120, default: '' })
  branchName!: string;

  @Column({ name: 'upi_id', type: 'varchar', length: 200, nullable: true })
  upiId!: string | null;

  @Column({
    name: 'verification_status',
    type: 'enum',
    enum: ['UNVERIFIED', 'PENDING', 'VERIFIED', 'REJECTED'],
    default: 'UNVERIFIED',
  })
  verificationStatus!: 'UNVERIFIED' | 'PENDING' | 'VERIFIED' | 'REJECTED';

  @Column({ name: 'verified_by_user_id', type: 'bigint', unsigned: true, nullable: true })
  verifiedByUserId!: string | null;

  @Column({ name: 'verified_at', type: 'datetime', nullable: true })
  verifiedAt!: Date | null;

  @Column({ name: 'rejection_reason', type: 'varchar', length: 255, nullable: true })
  rejectionReason!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  updatedAt!: Date;
}

@Entity('refresh_tokens')
@Index(['userId', 'revokedAt'])
export class RefreshToken {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id!: string;

  @Column({ name: 'user_id', type: 'bigint', unsigned: true })
  userId!: string;

  @Column({ name: 'token_hash', type: 'char', length: 64, unique: true })
  tokenHash!: string;

  @Column({ name: 'expires_at', type: 'datetime' })
  expiresAt!: Date;

  @Column({ name: 'revoked_at', type: 'datetime', nullable: true })
  revokedAt!: Date | null;

  @Column({ name: 'user_agent', type: 'varchar', length: 255, nullable: true })
  userAgent!: string | null;

  @Column({ name: 'ip_address', type: 'varchar', length: 64, nullable: true })
  ipAddress!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt!: Date;
}

/**
 * Single-use, hashed password-reset tokens. Only the SHA-256 hash is stored;
 * the raw token is emailed to the member and can be redeemed once.
 */
@Entity('password_reset_tokens')
@Index(['userId'])
export class PasswordResetToken {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id!: string;

  @Column({ name: 'user_id', type: 'bigint', unsigned: true })
  userId!: string;

  @Column({ name: 'token_hash', type: 'char', length: 64, unique: true })
  tokenHash!: string;

  @Column({ name: 'expires_at', type: 'datetime' })
  expiresAt!: Date;

  @Column({ name: 'used_at', type: 'datetime', nullable: true })
  usedAt!: Date | null;

  @Column({ name: 'requested_ip', type: 'varchar', length: 64, nullable: true })
  requestedIp!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt!: Date;
}
