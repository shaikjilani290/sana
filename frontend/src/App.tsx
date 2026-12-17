import { ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import {
  Activity,
  BadgeIndianRupee,
  Banknote,
  Building2,
  CreditCard,
  FileBarChart,
  Fingerprint,
  Gauge,
  History,
  KeyRound,
  Layers,
  Network,
  ReceiptText,
  Settings,
  ShieldCheck,
  UserCircle,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import { AppShell, NavGroup } from './layouts/AppShell';
import { useAuth } from './hooks/useAuth';
import { LoginPage, RegisterPage } from './pages/auth';
import { ForgotPasswordPage, ResetPasswordPage } from './pages/password-reset';
import { AdminDashboardPage } from './pages/admin/dashboard';
import { AdminMembersPage } from './pages/admin/members';
import { AdminPlanCreatePage, AdminPlanDetailPage, AdminPlansPage } from './pages/admin/plans';
import { AdminPinsPage } from './pages/admin/pins';
import { AdminMatrixPage, AdminReferralsPage } from './pages/admin/network';
import {
  AdminBankingPage,
  AdminCommissionsPage,
  AdminSalesPage,
  AdminWalletsPage,
  AdminWithdrawalsPage,
} from './pages/admin/finance';
import { AdminAuditPage, AdminReportsPage, AdminSettingsPage } from './pages/admin/system';
import { MemberDashboardPage } from './pages/member/dashboard';
import { MemberActivatePlanPage, MemberPinsPage, MemberPlansPage } from './pages/member/plans';
import { MemberMatrixPage, MemberReferralsPage, MemberTeamPage } from './pages/member/network';
import { MemberIncomePage, MemberWalletPage } from './pages/member/income';
import { MemberWithdrawPage, MemberWithdrawalHistoryPage } from './pages/member/withdraw';
import { MemberBankPage, MemberPasswordPage, MemberProfilePage } from './pages/member/account';
import { LoadingSkeleton } from './components/ui';
import { InstallAppPrompt } from './components/InstallAppPrompt';

const iconClass = 'h-3.5 w-3.5';

const adminNav: NavGroup[] = [
  {
    items: [{ label: 'Dashboard', to: '/admin', icon: <Gauge className={iconClass} />, end: true }],
  },
  {
    title: 'Members',
    items: [
      { label: 'All members', to: '/admin/members', icon: <Users className={iconClass} /> },
      { label: 'Add member', to: '/register', icon: <UserPlus className={iconClass} /> },
    ],
  },
  {
    title: 'Plans',
    items: [
      { label: 'All plans', to: '/admin/plans', icon: <Layers className={iconClass} /> },
      { label: 'Create plan', to: '/admin/plans/new', icon: <Fingerprint className={iconClass} /> },
    ],
  },
  {
    title: 'Activation',
    items: [{ label: 'E-PIN inventory', to: '/admin/pins', icon: <CreditCard className={iconClass} /> }],
  },
  {
    title: 'Network',
    items: [
      { label: 'Matrix tree', to: '/admin/network/matrix', icon: <Network className={iconClass} /> },
      { label: 'Referrals', to: '/admin/network/referrals', icon: <Users className={iconClass} /> },
    ],
  },
  {
    title: 'Income',
    items: [
      { label: 'Sales verification', to: '/admin/sales', icon: <ReceiptText className={iconClass} /> },
      { label: 'Level income', to: '/admin/commissions', icon: <BadgeIndianRupee className={iconClass} /> },
    ],
  },
  {
    title: 'Finance',
    items: [
      { label: 'Wallets', to: '/admin/wallets', icon: <Wallet className={iconClass} /> },
      { label: 'Withdrawals', to: '/admin/withdrawals', icon: <Banknote className={iconClass} /> },
      { label: 'Bank verification', to: '/admin/banking', icon: <Building2 className={iconClass} /> },
    ],
  },
  {
    title: 'System',
    items: [
      { label: 'Reports', to: '/admin/reports', icon: <FileBarChart className={iconClass} /> },
      { label: 'Audit logs', to: '/admin/audit', icon: <Activity className={iconClass} /> },
      { label: 'Settings', to: '/admin/settings', icon: <Settings className={iconClass} /> },
    ],
  },
];

const memberNav: NavGroup[] = [
  {
    items: [{ label: 'Dashboard', to: '/app', icon: <Gauge className={iconClass} />, end: true }],
  },
  {
    title: 'Account',
    items: [
      { label: 'My profile', to: '/app/profile', icon: <UserCircle className={iconClass} /> },
      { label: 'Bank details', to: '/app/bank', icon: <Building2 className={iconClass} /> },
      { label: 'Change password', to: '/app/password', icon: <KeyRound className={iconClass} /> },
    ],
  },
  {
    title: 'Plans',
    items: [
      { label: 'My plans', to: '/app/plans', icon: <Layers className={iconClass} /> },
      { label: 'Activate plan', to: '/app/activate', icon: <ShieldCheck className={iconClass} /> },
      { label: 'My E-PINs', to: '/app/pins', icon: <CreditCard className={iconClass} /> },
    ],
  },
  {
    title: 'My network',
    items: [
      { label: 'Matrix tree', to: '/app/network/matrix', icon: <Network className={iconClass} /> },
      { label: 'Direct referrals', to: '/app/network/referrals', icon: <Users className={iconClass} /> },
      { label: 'Team members', to: '/app/network/team', icon: <UserCircle className={iconClass} /> },
    ],
  },
  {
    title: 'Money',
    items: [
      { label: 'My income', to: '/app/income', icon: <BadgeIndianRupee className={iconClass} /> },
      { label: 'My wallet', to: '/app/wallet', icon: <Wallet className={iconClass} /> },
      { label: 'Withdraw funds', to: '/app/withdraw', icon: <Banknote className={iconClass} /> },
      { label: 'Withdrawal history', to: '/app/withdrawals', icon: <History className={iconClass} /> },
    ],
  },
];

function RequireAuth({ children, role }: { children: ReactNode; role: 'SUPER_ADMIN' | 'MEMBER' }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="p-8">
        <LoadingSkeleton rows={8} />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== role) return <Navigate to={user.role === 'SUPER_ADMIN' ? '/admin' : '/app'} replace />;
  return <>{children}</>;
}

function AdminLayout() {
  return (
    <AppShell variant="admin" groups={adminNav}>
      <Routes>
        <Route index element={<AdminDashboardPage />} />
        <Route path="members" element={<AdminMembersPage />} />
        <Route path="plans" element={<AdminPlansPage />} />
        <Route path="plans/new" element={<AdminPlanCreatePage />} />
        <Route path="plans/:id" element={<AdminPlanDetailPage />} />
        <Route path="pins" element={<AdminPinsPage />} />
        <Route path="network/matrix" element={<AdminMatrixPage />} />
        <Route path="network/referrals" element={<AdminReferralsPage />} />
        <Route path="sales" element={<AdminSalesPage />} />
        <Route path="commissions" element={<AdminCommissionsPage />} />
        <Route path="wallets" element={<AdminWalletsPage />} />
        <Route path="withdrawals" element={<AdminWithdrawalsPage />} />
        <Route path="banking" element={<AdminBankingPage />} />
        <Route path="reports" element={<AdminReportsPage />} />
        <Route path="audit" element={<AdminAuditPage />} />
        <Route path="settings" element={<AdminSettingsPage />} />
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Routes>
    </AppShell>
  );
}

function MemberLayout() {
  return (
    <AppShell variant="member" groups={memberNav}>
      <Routes>
        <Route index element={<MemberDashboardPage />} />
        <Route path="profile" element={<MemberProfilePage />} />
        <Route path="plans" element={<MemberPlansPage />} />
        <Route path="activate" element={<MemberActivatePlanPage />} />
        <Route path="pins" element={<MemberPinsPage />} />
        <Route path="network/matrix" element={<MemberMatrixPage />} />
        <Route path="network/referrals" element={<MemberReferralsPage />} />
        <Route path="network/team" element={<MemberTeamPage />} />
        <Route path="income" element={<MemberIncomePage />} />
        <Route path="wallet" element={<MemberWalletPage />} />
        <Route path="withdraw" element={<MemberWithdrawPage />} />
        <Route path="withdrawals" element={<MemberWithdrawalHistoryPage />} />
        <Route path="bank" element={<MemberBankPage />} />
        <Route path="password" element={<MemberPasswordPage />} />
        <Route path="*" element={<Navigate to="/app" replace />} />
      </Routes>
    </AppShell>
  );
}

function HomeRedirect() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="p-8">
        <LoadingSkeleton rows={6} />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={user.role === 'SUPER_ADMIN' ? '/admin' : '/app'} replace />;
}

export default function App() {
  return (
    <>
      <InstallAppPrompt />
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route
          path="/admin/*"
          element={
            <RequireAuth role="SUPER_ADMIN">
              <AdminLayout />
            </RequireAuth>
          }
        />
        <Route
          path="/app/*"
          element={
            <RequireAuth role="MEMBER">
              <MemberLayout />
            </RequireAuth>
          }
        />
        <Route path="/" element={<HomeRedirect />} />
        <Route path="*" element={<HomeRedirect />} />
      </Routes>
    </>
  );
}
