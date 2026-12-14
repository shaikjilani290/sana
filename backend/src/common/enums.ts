export enum UserRole {
  SUPER_ADMIN = 'SUPER_ADMIN',
  MEMBER = 'MEMBER',
}

export enum UserStatus {
  INACTIVE = 'INACTIVE',
  ACTIVE = 'ACTIVE',
  SUSPENDED = 'SUSPENDED',
  BLOCKED = 'BLOCKED',
}

export enum PlanStatus {
  DRAFT = 'DRAFT',
  PUBLISHED = 'PUBLISHED',
  ARCHIVED = 'ARCHIVED',
}

export enum PlanVersionStatus {
  DRAFT = 'DRAFT',
  PUBLISHED = 'PUBLISHED',
  ARCHIVED = 'ARCHIVED',
}

export enum CommissionMode {
  FIXED = 'FIXED',
  PERCENTAGE = 'PERCENTAGE',
}

export enum MembershipStatus {
  ACTIVE = 'ACTIVE',
  INACTIVE = 'INACTIVE',
  REMOVED = 'REMOVED',
}

export enum EpinStatus {
  UNUSED = 'UNUSED',
  ASSIGNED = 'ASSIGNED',
  USED = 'USED',
  REVOKED = 'REVOKED',
  EXPIRED = 'EXPIRED',
}

export enum PlacementStrategy {
  SPONSOR_SUBTREE = 'SPONSOR_SUBTREE',
  SYSTEM_ROOT = 'SYSTEM_ROOT',
}

export enum SaleStatus {
  PENDING = 'PENDING',
  VERIFIED = 'VERIFIED',
  REFUNDED = 'REFUNDED',
  CANCELLED = 'CANCELLED',
}

export enum CommissionStatus {
  PENDING = 'PENDING',
  AVAILABLE = 'AVAILABLE',
  REVERSED = 'REVERSED',
  SKIPPED = 'SKIPPED',
}

export enum WalletBucket {
  PENDING = 'PENDING',
  AVAILABLE = 'AVAILABLE',
  HELD = 'HELD',
}

export enum WalletTransactionType {
  COMMISSION_PENDING = 'COMMISSION_PENDING',
  COMMISSION_RELEASE = 'COMMISSION_RELEASE',
  COMMISSION_REVERSAL = 'COMMISSION_REVERSAL',
  WITHDRAWAL_HOLD = 'WITHDRAWAL_HOLD',
  WITHDRAWAL_RELEASE = 'WITHDRAWAL_RELEASE',
  WITHDRAWAL_PAID = 'WITHDRAWAL_PAID',
  ADMIN_ADJUSTMENT = 'ADMIN_ADJUSTMENT',
}

export enum WalletDirection {
  CREDIT = 'CREDIT',
  DEBIT = 'DEBIT',
}

export enum WithdrawalStatus {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  PROCESSING = 'PROCESSING',
  PAID = 'PAID',
  REJECTED = 'REJECTED',
  CANCELLED = 'CANCELLED',
  FAILED = 'FAILED',
}

export enum BankVerificationStatus {
  UNVERIFIED = 'UNVERIFIED',
  PENDING = 'PENDING',
  VERIFIED = 'VERIFIED',
  REJECTED = 'REJECTED',
}

export enum ChargeType {
  FIXED = 'FIXED',
  PERCENTAGE = 'PERCENTAGE',
}

export const MATRIX_WIDTH_MIN = 2;
export const MATRIX_WIDTH_MAX = 10;
export const MATRIX_HEIGHT_MIN = 1;
export const MATRIX_HEIGHT_MAX = 20;
/** Operational capacity ceiling: a plan version may not exceed this many theoretical positions. */
export const MATRIX_CAPACITY_LIMIT = 1000000n;
