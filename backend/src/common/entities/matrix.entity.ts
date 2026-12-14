import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { EpinStatus, PlacementStrategy } from '../enums';

@Entity('epins')
@Index(['planVersionId', 'status'])
@Index(['assignedToUserId'])
export class Epin {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id!: string;

  /** Public identifier, safe to display (e.g. EPN-4F8K-2M9Q). */
  @Column({ type: 'varchar', length: 24, unique: true })
  reference!: string;

  /** HMAC-SHA256 digest of the raw PIN. Redemption always verifies against this. */
  @Column({ name: 'pin_hash', type: 'char', length: 64, unique: true })
  pinHash!: string;

  /**
   * Raw PIN, kept so a SUPER_ADMIN can reveal and copy it after issuance.
   * NULL for PINs generated before this column existed — those can no longer
   * be displayed.
   *
   * `select: false`: ordinary reads (list, redeem, assign) never load it; only
   * the reveal endpoint asks for it explicitly, so the plaintext value cannot
   * leak into an unrelated query result.
   */
  @Column({ type: 'varchar', length: 32, nullable: true, select: false })
  pin!: string | null;

  @Column({ name: 'pin_last4', type: 'char', length: 4 })
  pinLast4!: string;

  @Column({ name: 'plan_id', type: 'bigint', unsigned: true })
  planId!: string;

  @Column({ name: 'plan_version_id', type: 'bigint', unsigned: true })
  planVersionId!: string;

  @Column({ name: 'batch_reference', type: 'varchar', length: 40, nullable: true })
  batchReference!: string | null;

  @Column({ type: 'enum', enum: EpinStatus, default: EpinStatus.UNUSED })
  status!: EpinStatus;

  @Column({ name: 'assigned_to_user_id', type: 'bigint', unsigned: true, nullable: true })
  assignedToUserId!: string | null;

  @Column({ name: 'assigned_at', type: 'datetime', nullable: true })
  assignedAt!: Date | null;

  @Column({ name: 'used_by_user_id', type: 'bigint', unsigned: true, nullable: true })
  usedByUserId!: string | null;

  @Column({ name: 'used_at', type: 'datetime', nullable: true })
  usedAt!: Date | null;

  @Column({ name: 'expires_at', type: 'datetime', nullable: true })
  expiresAt!: Date | null;

  @Column({ name: 'revoked_at', type: 'datetime', nullable: true })
  revokedAt!: Date | null;

  @Column({ name: 'revoked_reason', type: 'varchar', length: 255, nullable: true })
  revokedReason!: string | null;

  @Column({ name: 'created_by_user_id', type: 'bigint', unsigned: true, nullable: true })
  createdByUserId!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  updatedAt!: Date;
}

@Entity('epin_assignments')
@Index(['epinId'])
@Index(['toUserId'])
export class EpinAssignment {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id!: string;

  @Column({ name: 'epin_id', type: 'bigint', unsigned: true })
  epinId!: string;

  @Column({ name: 'from_user_id', type: 'bigint', unsigned: true, nullable: true })
  fromUserId!: string | null;

  @Column({ name: 'to_user_id', type: 'bigint', unsigned: true })
  toUserId!: string;

  @Column({ name: 'assigned_by_user_id', type: 'bigint', unsigned: true, nullable: true })
  assignedByUserId!: string | null;

  @Column({ type: 'varchar', length: 255, default: '' })
  note!: string;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt!: Date;
}

@Entity('epin_redemptions')
@Index(['epinId'], { unique: true })
@Index(['userId'])
export class EpinRedemption {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id!: string;

  @Column({ name: 'epin_id', type: 'bigint', unsigned: true })
  epinId!: string;

  @Column({ name: 'user_id', type: 'bigint', unsigned: true })
  userId!: string;

  @Column({ name: 'plan_id', type: 'bigint', unsigned: true })
  planId!: string;

  @Column({ name: 'plan_version_id', type: 'bigint', unsigned: true })
  planVersionId!: string;

  @Column({ name: 'membership_id', type: 'bigint', unsigned: true })
  membershipId!: string;

  @Column({ name: 'idempotency_key', type: 'varchar', length: 80, nullable: true, unique: true })
  idempotencyKey!: string | null;

  @Column({ name: 'ip_address', type: 'varchar', length: 64, nullable: true })
  ipAddress!: string | null;

  @CreateDateColumn({ name: 'redeemed_at', type: 'datetime', precision: 3 })
  redeemedAt!: Date;
}

@Entity('matrix_nodes')
@Index(['planVersionId', 'parentId', 'position'], { unique: true })
@Index(['planVersionId', 'userId'])
@Index(['membershipId'], { unique: true })
@Index(['planVersionId', 'depth'])
export class MatrixNode {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id!: string;

  @Column({ name: 'plan_version_id', type: 'bigint', unsigned: true })
  planVersionId!: string;

  @Column({ name: 'membership_id', type: 'bigint', unsigned: true, nullable: true })
  membershipId!: string | null;

  @Column({ name: 'user_id', type: 'bigint', unsigned: true, nullable: true })
  userId!: string | null;

  @Column({ name: 'parent_id', type: 'bigint', unsigned: true, nullable: true })
  parentId!: string | null;

  @Column({ type: 'tinyint', unsigned: true, default: 0 })
  position!: number;

  @Column({ type: 'int', unsigned: true, default: 0 })
  depth!: number;

  @Column({ name: 'is_system_root', type: 'tinyint', width: 1, default: 0 })
  isSystemRoot!: boolean;

  @Column({ name: 'placed_at', type: 'datetime', nullable: true })
  placedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt!: Date;
}

@Entity('matrix_placement_logs')
@Index(['planVersionId', 'createdAt'])
@Index(['nodeId'])
export class MatrixPlacementLog {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id!: string;

  @Column({ name: 'plan_version_id', type: 'bigint', unsigned: true })
  planVersionId!: string;

  @Column({ name: 'membership_id', type: 'bigint', unsigned: true })
  membershipId!: string;

  @Column({ name: 'node_id', type: 'bigint', unsigned: true })
  nodeId!: string;

  @Column({ name: 'parent_node_id', type: 'bigint', unsigned: true, nullable: true })
  parentNodeId!: string | null;

  @Column({ type: 'tinyint', unsigned: true })
  position!: number;

  @Column({ type: 'int', unsigned: true })
  depth!: number;

  @Column({ type: 'enum', enum: PlacementStrategy })
  strategy!: PlacementStrategy;

  @Column({ name: 'sponsor_membership_id', type: 'bigint', unsigned: true, nullable: true })
  sponsorMembershipId!: string | null;

  @Column({ name: 'performed_by_user_id', type: 'bigint', unsigned: true, nullable: true })
  performedByUserId!: string | null;

  @Column({ type: 'varchar', length: 255, default: '' })
  note!: string;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt!: Date;
}
