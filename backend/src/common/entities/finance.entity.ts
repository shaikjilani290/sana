import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
  VersionColumn,
} from 'typeorm';
import {
  ChargeType,
  CommissionStatus,
  SaleStatus,
  WalletBucket,
  WalletDirection,
  WalletTransactionType,
  WithdrawalStatus,
} from '../enums';
import { bigIntTransformer } from '../money';

@Entity('sales')
@Index(['planVersionId', 'status'])
@Index(['sellerUserId', 'status'])
export class Sale {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id!: string;

  @Column({ name: 'invoice_reference', type: 'varchar', length: 64, unique: true })
  invoiceReference!: string;

  @Column({ name: 'plan_id', type: 'bigint', unsigned: true })
  planId!: string;

  @Column({ name: 'plan_version_id', type: 'bigint', unsigned: true })
  planVersionId!: string;

  @Column({ name: 'seller_user_id', type: 'bigint', unsigned: true })
  sellerUserId!: string;

  @Column({ name: 'product_description', type: 'varchar', length: 255 })
  productDescription!: string;

  @Column({
    name: 'gross_amount_paise',
    type: 'bigint',
    unsigned: true,
    transformer: bigIntTransformer,
  })
  grossAmountPaise!: string;

  @Column({
    name: 'eligible_net_amount_paise',
    type: 'bigint',
    unsigned: true,
    transformer: bigIntTransformer,
  })
  eligibleNetAmountPaise!: string;

  @Column({
    name: 'max_commission_pool_paise',
    type: 'bigint',
    unsigned: true,
    transformer: bigIntTransformer,
  })
  maxCommissionPoolPaise!: string;

  @Column({ type: 'enum', enum: SaleStatus, default: SaleStatus.PENDING })
  status!: SaleStatus;

  @Column({ name: 'sale_date', type: 'date' })
  saleDate!: string;

  @Column({ name: 'verified_by_user_id', type: 'bigint', unsigned: true, nullable: true })
  verifiedByUserId!: string | null;

  @Column({ name: 'verified_at', type: 'datetime', nullable: true })
  verifiedAt!: Date | null;

  @Column({ name: 'refunded_at', type: 'datetime', nullable: true })
  refundedAt!: Date | null;

  @Column({ name: 'refund_reason', type: 'varchar', length: 255, nullable: true })
  refundReason!: string | null;

  @Column({ name: 'created_by_user_id', type: 'bigint', unsigned: true, nullable: true })
  createdByUserId!: string | null;

  @Column({ name: 'is_seed_data', type: 'tinyint', width: 1, default: 0 })
  isSeedData!: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  updatedAt!: Date;
}

@Entity('commissions')
@Index(['saleId', 'planVersionId', 'beneficiaryUserId', 'level'], { unique: true })
@Index(['beneficiaryUserId', 'status'])
@Index(['status', 'availableAt'])
export class Commission {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id!: string;

  @Column({ name: 'sale_id', type: 'bigint', unsigned: true })
  saleId!: string;

  @Column({ name: 'plan_version_id', type: 'bigint', unsigned: true })
  planVersionId!: string;

  @Column({ name: 'beneficiary_user_id', type: 'bigint', unsigned: true })
  beneficiaryUserId!: string;

  @Column({ name: 'matrix_node_id', type: 'bigint', unsigned: true })
  matrixNodeId!: string;

  @Column({ name: 'source_matrix_node_id', type: 'bigint', unsigned: true })
  sourceMatrixNodeId!: string;

  @Column({ type: 'int' })
  level!: number;

  @Column({ name: 'rate_basis', type: 'enum', enum: ['FIXED', 'PERCENTAGE'] })
  rateBasis!: 'FIXED' | 'PERCENTAGE';

  @Column({ name: 'rate_value', type: 'decimal', precision: 12, scale: 4, default: 0 })
  rateValue: string = '0';

  @Column({ name: 'amount_paise', type: 'bigint', unsigned: true, transformer: bigIntTransformer })
  amountPaise!: string;

  @Column({ type: 'enum', enum: CommissionStatus, default: CommissionStatus.PENDING })
  status!: CommissionStatus;

  @Column({ name: 'skipped_reason', type: 'varchar', length: 255, nullable: true })
  skippedReason!: string | null;

  @Column({ name: 'available_at', type: 'datetime', nullable: true })
  availableAt!: Date | null;

  @Column({ name: 'settled_at', type: 'datetime', nullable: true })
  settledAt!: Date | null;

  @Column({ name: 'reversed_at', type: 'datetime', nullable: true })
  reversedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  updatedAt!: Date;
}

@Entity('commission_reversals')
@Index(['commissionId'], { unique: true })
@Index(['saleId'])
export class CommissionReversal {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id!: string;

  @Column({ name: 'commission_id', type: 'bigint', unsigned: true })
  commissionId!: string;

  @Column({ name: 'sale_id', type: 'bigint', unsigned: true })
  saleId!: string;

  @Column({ name: 'amount_paise', type: 'bigint', unsigned: true, transformer: bigIntTransformer })
  amountPaise!: string;

  @Column({ name: 'reason', type: 'varchar', length: 255 })
  reason!: string;

  @Column({ name: 'created_by_user_id', type: 'bigint', unsigned: true, nullable: true })
  createdByUserId!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt!: Date;
}

@Entity('wallets')
@Index(['userId'], { unique: true })
export class Wallet {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id!: string;

  @Column({ name: 'user_id', type: 'bigint', unsigned: true })
  userId!: string;

  @Column({
    name: 'pending_balance_paise',
    type: 'bigint',
    default: 0,
    transformer: bigIntTransformer,
  })
  pendingBalancePaise: string = '0';

  @Column({
    name: 'available_balance_paise',
    type: 'bigint',
    unsigned: true,
    default: 0,
    transformer: bigIntTransformer,
  })
  availableBalancePaise: string = '0';

  @Column({ name: 'held_balance_paise', type: 'bigint', unsigned: true, default: 0, transformer: bigIntTransformer })
  heldBalancePaise: string = '0';

  @Column({
    name: 'total_credited_paise',
    type: 'bigint',
    unsigned: true,
    default: 0,
    transformer: bigIntTransformer,
  })
  totalCreditedPaise: string = '0';

  @Column({
    name: 'total_withdrawn_paise',
    type: 'bigint',
    unsigned: true,
    default: 0,
    transformer: bigIntTransformer,
  })
  totalWithdrawnPaise: string = '0';

  @Column({
    name: 'total_reversed_paise',
    type: 'bigint',
    unsigned: true,
    default: 0,
    transformer: bigIntTransformer,
  })
  totalReversedPaise: string = '0';

  @VersionColumn()
  version!: number;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  updatedAt!: Date;
}

@Entity('wallet_transactions')
@Index(['userId', 'createdAt'])
@Index(['transactionReference'], { unique: true })
@Index(['idempotencyKey'], { unique: true })
@Index(['relatedEntityType', 'relatedEntityId'])
export class WalletTransaction {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id!: string;

  @Column({ name: 'transaction_reference', type: 'varchar', length: 48 })
  transactionReference!: string;

  @Column({ name: 'user_id', type: 'bigint', unsigned: true })
  userId!: string;

  @Column({ type: 'enum', enum: WalletTransactionType })
  type!: WalletTransactionType;

  @Column({ type: 'enum', enum: WalletDirection })
  direction!: WalletDirection;

  @Column({ name: 'amount_paise', type: 'bigint', transformer: bigIntTransformer })
  amountPaise!: string;

  @Column({ name: 'balance_bucket', type: 'enum', enum: WalletBucket })
  balanceBucket!: WalletBucket;

  @Column({ name: 'balance_before_paise', type: 'bigint', transformer: bigIntTransformer })
  balanceBeforePaise!: string;

  @Column({ name: 'balance_after_paise', type: 'bigint', transformer: bigIntTransformer })
  balanceAfterPaise!: string;

  @Column({ name: 'related_entity_type', type: 'varchar', length: 40, nullable: true })
  relatedEntityType!: string | null;

  @Column({ name: 'related_entity_id', type: 'varchar', length: 40, nullable: true })
  relatedEntityId!: string | null;

  @Column({ type: 'varchar', length: 255, default: '' })
  description!: string;

  @Column({ name: 'actor_user_id', type: 'bigint', unsigned: true, nullable: true })
  actorUserId!: string | null;

  @Column({ name: 'idempotency_key', type: 'varchar', length: 80, nullable: true })
  idempotencyKey!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt!: Date;
}

@Entity('withdrawal_settings')
export class WithdrawalSetting {
  @PrimaryGeneratedColumn({ type: 'int' })
  id!: number;

  @Column({ name: 'withdrawals_enabled', type: 'tinyint', width: 1, default: 0 })
  withdrawalsEnabled!: boolean;

  @Column({ name: 'min_amount_paise', type: 'bigint', unsigned: true, default: 0, transformer: bigIntTransformer })
  minAmountPaise: string = '0';

  @Column({ name: 'max_amount_paise', type: 'bigint', unsigned: true, default: 0, transformer: bigIntTransformer })
  maxAmountPaise: string = '0';

  @Column({ name: 'daily_limit_paise', type: 'bigint', unsigned: true, default: 0, transformer: bigIntTransformer })
  dailyLimitPaise: string = '0';

  @Column({ name: 'fee_type', type: 'enum', enum: ChargeType, default: ChargeType.FIXED })
  feeType!: ChargeType;

  @Column({ name: 'fee_value', type: 'decimal', precision: 12, scale: 4, default: 0 })
  feeValue: string = '0';

  @Column({ name: 'deduction_type', type: 'enum', enum: ChargeType, default: ChargeType.FIXED })
  deductionType!: ChargeType;

  @Column({ name: 'deduction_value', type: 'decimal', precision: 12, scale: 4, default: 0 })
  deductionValue: string = '0';

  @Column({ name: 'allowed_days', type: 'varchar', length: 20, default: '1,2,3,4,5,6,7' })
  allowedDays!: string;

  @Column({ name: 'require_verified_bank', type: 'tinyint', width: 1, default: 1 })
  requireVerifiedBank!: boolean;

  @Column({ name: 'processing_instructions', type: 'varchar', length: 1000, default: '' })
  processingInstructions!: string;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  updatedAt!: Date;
}

@Entity('withdrawal_requests')
@Index(['userId', 'status'])
@Index(['status', 'requestedAt'])
@Index(['requestReference'], { unique: true })
export class WithdrawalRequest {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id!: string;

  @Column({ name: 'request_reference', type: 'varchar', length: 40 })
  requestReference!: string;

  @Column({ name: 'user_id', type: 'bigint', unsigned: true })
  userId!: string;

  @Column({ name: 'amount_paise', type: 'bigint', unsigned: true, transformer: bigIntTransformer })
  amountPaise!: string;

  @Column({ name: 'fee_paise', type: 'bigint', unsigned: true, transformer: bigIntTransformer })
  feePaise!: string;

  @Column({ name: 'deduction_paise', type: 'bigint', unsigned: true, transformer: bigIntTransformer })
  deductionPaise!: string;

  @Column({ name: 'net_amount_paise', type: 'bigint', unsigned: true, transformer: bigIntTransformer })
  netAmountPaise!: string;

  @Column({ type: 'enum', enum: WithdrawalStatus, default: WithdrawalStatus.PENDING })
  status!: WithdrawalStatus;

  @Column({ name: 'bank_account_id', type: 'bigint', unsigned: true, nullable: true })
  bankAccountId!: string | null;

  @Column({ name: 'bank_snapshot', type: 'json', nullable: true })
  bankSnapshot!: Record<string, unknown> | null;

  @Column({ name: 'utr_reference', type: 'varchar', length: 64, nullable: true })
  utrReference!: string | null;

  @Column({ name: 'payout_mode', type: 'enum', enum: ['MANUAL_BANK_TRANSFER', 'SIMULATED', 'UPI'], nullable: true })
  payoutMode!: 'MANUAL_BANK_TRANSFER' | 'SIMULATED' | 'UPI' | null;

  @Column({ name: 'is_simulated', type: 'tinyint', width: 1, default: 0 })
  isSimulated!: boolean;

  @Column({ name: 'status_reason', type: 'varchar', length: 255, nullable: true })
  statusReason!: string | null;

  @Column({ name: 'processed_by_user_id', type: 'bigint', unsigned: true, nullable: true })
  processedByUserId!: string | null;

  @Column({ name: 'idempotency_key', type: 'varchar', length: 80, nullable: true, unique: true })
  idempotencyKey!: string | null;

  @Column({ name: 'requested_at', type: 'datetime', precision: 3 })
  requestedAt!: Date;

  @Column({ name: 'approved_at', type: 'datetime', nullable: true })
  approvedAt!: Date | null;

  @Column({ name: 'paid_at', type: 'datetime', nullable: true })
  paidAt!: Date | null;

  @Column({ name: 'closed_at', type: 'datetime', nullable: true })
  closedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'datetime', precision: 3 })
  updatedAt!: Date;
}

@Entity('withdrawal_status_history')
@Index(['withdrawalRequestId', 'createdAt'])
export class WithdrawalStatusHistory {
  @PrimaryGeneratedColumn({ type: 'bigint', unsigned: true })
  id!: string;

  @Column({ name: 'withdrawal_request_id', type: 'bigint', unsigned: true })
  withdrawalRequestId!: string;

  @Column({ name: 'from_status', type: 'varchar', length: 20, nullable: true })
  fromStatus!: string | null;

  @Column({ name: 'to_status', type: 'varchar', length: 20 })
  toStatus!: string;

  @Column({ name: 'actor_user_id', type: 'bigint', unsigned: true, nullable: true })
  actorUserId!: string | null;

  @Column({ type: 'varchar', length: 255, default: '' })
  reason!: string;

  @CreateDateColumn({ name: 'created_at', type: 'datetime', precision: 3 })
  createdAt!: Date;
}

export type { WalletBucket as WalletBucketType };
