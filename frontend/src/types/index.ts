export type Role = 'SUPER_ADMIN' | 'MEMBER';
export type UserStatus = 'INACTIVE' | 'ACTIVE' | 'SUSPENDED' | 'BLOCKED';

export interface AuthUser {
  id: string;
  memberCode: string;
  fullName: string;
  email: string;
  mobile: string;
  role: Role;
  status: UserStatus;
  referralCode: string;
  sponsorId: string | null;
  sponsorName?: string | null;
  referralLink: string;
  createdAt: string;
  activatedAt: string | null;
  lastLoginAt: string | null;
}

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: AuthUser;
}

export interface Paginated<T> {
  data: T[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

export interface WalletView {
  userId: string;
  pendingBalancePaise: string;
  availableBalancePaise: string;
  heldBalancePaise: string;
  totalCreditedPaise: string;
  totalWithdrawnPaise: string;
  totalReversedPaise: string;
  totalBalancePaise: string;
  updatedAt: string;
}

export interface PlanVersionSummary {
  id: string;
  version: number;
  width: number;
  height: number;
  commissionMode: 'FIXED' | 'PERCENTAGE';
  status: string;
  eligibleSaleAmountPaise: string;
  maxCommissionPoolPaise: string;
  activatedMemberCount: number;
}

export interface PlanSummary {
  id: string;
  name: string;
  code: string;
  description: string;
  productName: string;
  productPricePaise: string;
  status: string;
  latestVersion: number;
  totalMembers: number;
  versionCount: number;
  currentVersion: PlanVersionSummary | null;
  createdAt: string;
}

export interface LevelConfig {
  level: number;
  amountPaise: string;
  percentage: string;
}

export interface PlanVersionDetail {
  id: string;
  version: number;
  width: number;
  height: number;
  commissionMode: 'FIXED' | 'PERCENTAGE';
  eligibleSaleAmountPaise: string;
  maxCommissionPoolPaise: string;
  status: string;
  pinEligible: boolean;
  isImmutable: boolean;
  publishedAt: string | null;
  activatedMemberCount: number;
  capacity: string;
  levels: LevelConfig[];
}

export interface PlanDetail extends Omit<PlanSummary, 'currentVersion' | 'versionCount' | 'totalMembers'> {
  productDescription: string;
  versions: PlanVersionDetail[];
}

export interface PublishedVersion {
  id: string;
  planId: string;
  version: number;
  width: number;
  height: number;
  commissionMode: 'FIXED' | 'PERCENTAGE';
  eligibleSaleAmountPaise: string;
  maxCommissionPoolPaise: string;
  pinEligible: number | boolean;
  planName: string;
  planCode: string;
  productName: string;
  productPricePaise: string;
}

export interface MatrixNode {
  id: string;
  parentId: string | null;
  position: number;
  depth: number;
  isSystemRoot: boolean;
  member: {
    id: string;
    memberCode: string;
    fullName: string;
    status: UserStatus;
    isDirectReferral: boolean;
  } | null;
  childCount: number;
  descendantCount: number;
  filledPositions: number[];
  freePositions: number[];
}

export interface MatrixTreeResponse {
  version: { id: string; width: number; height: number; version: number; planId: string };
  nodes: MatrixNode[];
  rootNodeId: string;
  truncated: boolean;
  myNodeId?: string;
}

export interface MemberRow {
  id: string;
  memberCode: string;
  fullName: string;
  email: string;
  mobile: string;
  status: UserStatus;
  sponsorName: string | null;
  sponsorCode: string | null;
  activePlans: number;
  availableBalancePaise: string;
  pendingBalancePaise: string;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface EpinRow {
  id: string;
  reference: string;
  pinLast4: string;
  planName: string | null;
  planVersion: number | null;
  status: 'UNUSED' | 'ASSIGNED' | 'USED' | 'REVOKED' | 'EXPIRED';
  assignedToUserId: string | null;
  assignedToName: string | null;
  assignedToCode: string | null;
  assignedAt: string | null;
  usedByName: string | null;
  usedAt: string | null;
  expiresAt: string | null;
  createdAt: string;
}

export interface CommissionRow {
  id: string;
  invoiceReference: string | null;
  planName: string | null;
  planVersion: number | null;
  level: number;
  beneficiaryMemberCode: string | null;
  beneficiaryName: string | null;
  rateBasis: 'FIXED' | 'PERCENTAGE';
  rateValue: string;
  amountPaise: string;
  status: 'PENDING' | 'AVAILABLE' | 'REVERSED' | 'SKIPPED';
  skippedReason: string | null;
  availableAt: string | null;
  createdAt: string;
}

export interface SaleRow {
  id: string;
  invoiceReference: string;
  planName: string | null;
  planVersion: number | null;
  sellerMemberCode: string | null;
  sellerName: string | null;
  productDescription: string;
  grossAmountPaise: string;
  eligibleNetAmountPaise: string;
  maxCommissionPoolPaise: string;
  status: 'PENDING' | 'VERIFIED' | 'REFUNDED' | 'CANCELLED';
  saleDate: string;
  verifiedAt: string | null;
  isSeedData: boolean;
  createdAt: string;
}

export interface WithdrawalRow {
  id: string;
  requestReference: string;
  memberCode: string | null;
  memberName: string | null;
  amountPaise: string;
  feePaise: string;
  deductionPaise: string;
  netAmountPaise: string;
  status: 'PENDING' | 'APPROVED' | 'PROCESSING' | 'PAID' | 'REJECTED' | 'CANCELLED' | 'FAILED';
  bankSnapshot: Record<string, string> | null;
  utrReference: string | null;
  isSimulated: boolean;
  statusReason: string | null;
  requestedAt: string;
  approvedAt: string | null;
  paidAt: string | null;
}

export interface WithdrawalSettings {
  withdrawalsEnabled: boolean;
  minAmountPaise: string;
  maxAmountPaise: string;
  dailyLimitPaise: string;
  feeType: 'FIXED' | 'PERCENTAGE';
  feeValue: string;
  deductionType: 'FIXED' | 'PERCENTAGE';
  deductionValue: string;
  allowedDays: string;
  requireVerifiedBank: boolean;
  processingInstructions: string;
  realMoneyPayoutsEnabled: boolean;
}

export interface BankAccount {
  id: string;
  accountHolderName: string;
  bankName: string;
  maskedAccountNumber: string;
  accountNumberLast4: string;
  ifscCode: string;
  branchName: string;
  verificationStatus: 'UNVERIFIED' | 'PENDING' | 'VERIFIED' | 'REJECTED';
  verifiedAt: string | null;
  rejectionReason: string | null;
  updatedAt: string;
}

export interface AdminDashboard {
  stats: {
    totalMembers: number;
    activeMembers: number;
    inactiveMembers: number;
    suspendedMembers: number;
    totalPlans: number;
    publishedPlans: number;
    availablePins: number;
    usedPins: number;
    verifiedSalesCount: number;
    verifiedSalesAmountPaise: string;
    pendingSalesCount: number;
    totalCommissionsPaise: string;
    pendingCommissionsPaise: string;
    reversedCommissionsPaise: string;
    pendingWithdrawals: number;
    approvedWithdrawals: number;
    completedWithdrawals: number;
    completedWithdrawalsAmountPaise: string;
    outstandingWalletLiabilityPaise: string;
    pendingBankVerifications: number;
  };
  registrationTrend: { date: string; count: number }[];
  commissionTrend: { date: string; amountPaise: string }[];
  planPerformance: {
    planId: string;
    planName: string;
    planCode: string;
    status: string;
    members: number;
    activeMembers: number;
    verifiedSales: number;
    commissions: string;
  }[];
  recentRegistrations: { id: string; memberCode: string; fullName: string; status: string; createdAt: string }[];
  recentActivations: {
    id: string;
    redeemedAt: string;
    memberCode: string | null;
    memberName: string | null;
    planVersionId: string;
  }[];
  pendingWithdrawals: {
    id: string;
    reference: string;
    memberCode: string | null;
    memberName: string | null;
    amountPaise: string;
    requestedAt: string;
  }[];
  recentTransactions: {
    id: string;
    reference: string;
    type: string;
    direction: string;
    amountPaise: string;
    bucket: string;
    memberCode: string | null;
    description: string;
    createdAt: string;
  }[];
}

export interface MemberDashboard {
  member: {
    id: string;
    memberCode: string;
    fullName: string;
    email: string;
    mobile: string;
    status: UserStatus;
    referralCode: string;
    referralLink: string;
    sponsor: { id: string; memberCode: string; fullName: string; status: string } | null;
    createdAt: string;
    activatedAt: string | null;
  };
  wallet: {
    pendingBalancePaise: string;
    availableBalancePaise: string;
    heldBalancePaise: string;
    totalCreditedPaise: string;
    totalWithdrawnPaise: string;
    totalReversedPaise: string;
  };
  earnings: {
    pendingPaise: string;
    availablePaise: string;
    reversedPaise: string;
    lifetimePaise: string;
  };
  plans: {
    membershipId: string;
    planId: string;
    planName: string | null;
    planVersion: number | null;
    planVersionId: string;
    status: string;
    activatedAt: string | null;
    node: { nodeId: string; position: number; depth: number } | null;
  }[];
  directReferrals: number;
  matrixTeam: number;
  activePlans: number;
  recentCommissions: {
    id: string;
    level: number;
    amountPaise: string;
    status: string;
    saleId: string;
    createdAt: string;
  }[];
  recentTransactions: {
    id: string;
    reference: string;
    type: string;
    direction: string;
    amountPaise: string;
    bucket: string;
    description: string;
    createdAt: string;
  }[];
  referralLink: string;
  settlementPeriodDays: number;
  needsActivation: boolean;
  isSeedData: boolean;
}
