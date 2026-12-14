import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { CommissionMode, MembershipStatus, PlanStatus, PlanVersionStatus } from '../enums';
import { bigIntTransformer } from '../money';

@Entity('plans')
@Index(['status'])
export class Plan {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id!: string;

  @Column({ type: 'varchar', length: 120 })
  name!: string;

  @Column({ type: 'varchar', length: 40, unique: true })
  code!: string;

  @Column({ type: 'varchar', length: 500, default: '' })
  description!: string;

  @Column({ name: 'product_name', type: 'varchar', length: 160 })
  productName!: string;

  @Column({ name: 'product_description', type: 'varchar', length: 500, default: '' })
  productDescription!: string;

  @Column({
    name: 'product_price_paise',
    type: 'bigint',
    unsigned: true,
    transformer: bigIntTransformer,
  })
  productPricePaise!: string;

  @Column({ type: 'enum', enum: PlanStatus, default: PlanStatus.DRAFT })
  status!: PlanStatus;

  @Column({ name: 'latest_version', type: 'int', default: 1 })
  latestVersion!: number;

  @Column({ name: 'is_seed_data', type: 'tinyint', width: 1, default: 0 })
  isSeedData!: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  updatedAt!: Date;
}

@Entity('plan_versions')
@Index(['planId', 'version'], { unique: true })
@Index(['status'])
export class PlanVersion {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id!: string;

  @Column({ name: 'plan_id', type: 'bigint', unsigned: true })
  planId!: string;

  @Column({ type: 'int' })
  version!: number;

  @Column({ type: 'tinyint', unsigned: true })
  width!: number;

  @Column({ type: 'tinyint', unsigned: true })
  height!: number;

  @Column({ name: 'commission_mode', type: 'enum', enum: CommissionMode })
  commissionMode!: CommissionMode;

  @Column({
    name: 'eligible_sale_amount_paise',
    type: 'bigint',
    unsigned: true,
    transformer: bigIntTransformer,
  })
  eligibleSaleAmountPaise!: string;

  @Column({
    name: 'max_commission_pool_paise',
    type: 'bigint',
    unsigned: true,
    transformer: bigIntTransformer,
  })
  maxCommissionPoolPaise!: string;

  @Column({ type: 'enum', enum: PlanVersionStatus, default: PlanVersionStatus.DRAFT })
  status!: PlanVersionStatus;

  @Column({ name: 'pin_eligible', type: 'tinyint', width: 1, default: 1 })
  pinEligible!: boolean;

  @Column({ name: 'is_immutable', type: 'tinyint', width: 1, default: 0 })
  isImmutable!: boolean;

  @Column({ name: 'published_at', type: 'datetime', nullable: true })
  publishedAt!: Date | null;

  @Column({ name: 'activated_member_count', type: 'int', default: 0 })
  activatedMemberCount!: number;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  updatedAt!: Date;
}

@Entity('plan_level_commissions')
@Index(['planVersionId', 'level'], { unique: true })
export class PlanLevelCommission {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id!: string;

  @Column({ name: 'plan_version_id', type: 'bigint', unsigned: true })
  planVersionId!: string;

  @Column({ type: 'int' })
  level!: number;

  /** Fixed mode amount in paise (0 in percentage mode). */
  @Column({
    name: 'amount_paise',
    type: 'bigint',
    unsigned: true,
    default: 0,
    transformer: bigIntTransformer,
  })
  amountPaise: string = '0';

  /** Percentage mode value, e.g. 7.5000. Stored as DECIMAL for exactness. */
  @Column({ name: 'percentage', type: 'decimal', precision: 7, scale: 4, default: 0 })
  percentage: string = '0';

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt!: Date;
}

@Entity('plan_memberships')
@Index(['userId', 'planVersionId'], { unique: true })
@Index(['planId', 'status'])
export class PlanMembership {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id!: string;

  @Column({ name: 'user_id', type: 'bigint', unsigned: true })
  userId!: string;

  @Column({ name: 'plan_id', type: 'bigint', unsigned: true })
  planId!: string;

  @Column({ name: 'plan_version_id', type: 'bigint', unsigned: true })
  planVersionId!: string;

  @Column({ type: 'enum', enum: MembershipStatus, default: MembershipStatus.ACTIVE })
  status!: MembershipStatus;

  @Column({ name: 'activated_at', type: 'datetime', nullable: true })
  activatedAt!: Date | null;

  @Column({ name: 'epin_redemption_id', type: 'bigint', unsigned: true, nullable: true })
  epinRedemptionId!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  updatedAt!: Date;
}
