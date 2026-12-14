import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Banknote,
  CreditCard,
  Layers,
  ShieldCheck,
  TrendingUp,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import { api } from '../../lib/api';
import type { AdminDashboard } from '../../types';
import { Card, CardHeader, CurrencyDisplay, ErrorState, LoadingSkeleton, PageHeader, StatCard, StatusBadge } from '../../components/ui';
import { dateTime, money } from '../../lib/format';

export function AdminDashboardPage() {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['admin-dashboard'],
    queryFn: async () => (await api.get<AdminDashboard>('/dashboard/admin')).data,
  });

  if (isLoading) {
    return (
      <div>
        <PageHeader title="Dashboard" description="Live platform metrics from MySQL" />
        <LoadingSkeleton rows={10} />
      </div>
    );
  }
  if (isError || !data) {
    return <ErrorState message="Could not load dashboard metrics" onRetry={() => void refetch()} />;
  }

  const { stats } = data;
  const registrationData = data.registrationTrend.map((row) => ({
    date: row.date.slice(5),
    registrations: row.count,
  }));
  const commissionData = data.commissionTrend.map((row) => ({
    date: row.date.slice(5),
    amount: Number(row.amountPaise) / 100,
  }));

  return (
    <div>
      <PageHeader
        title="Dashboard"
        description="Live platform metrics calculated from the database"
        actions={
          <>
            <Link to="/admin/pins" className="btn-secondary">
              <CreditCard className="h-3.5 w-3.5" /> Generate PIN
            </Link>
            <Link to="/admin/plans/new" className="btn-primary">
              <Layers className="h-3.5 w-3.5" /> Create plan
            </Link>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Total members" value={stats.totalMembers} icon={<Users className="h-4 w-4" />} />
        <StatCard
          label="Active members"
          value={stats.activeMembers}
          hint={`${stats.inactiveMembers} inactive`}
          tone="success"
          icon={<UserCheck className="h-4 w-4" />}
        />
        <StatCard label="Plans" value={stats.totalPlans} hint={`${stats.publishedPlans} published`} icon={<Layers className="h-4 w-4" />} />
        <StatCard
          label="Available PINs"
          value={stats.availablePins}
          hint={`${stats.usedPins} used`}
          icon={<CreditCard className="h-4 w-4" />}
        />
        <StatCard
          label="Verified sales"
          value={stats.verifiedSalesCount}
          hint={money(stats.verifiedSalesAmountPaise, { compact: true })}
          tone="brand"
          icon={<TrendingUp className="h-4 w-4" />}
        />
        <StatCard
          label="Wallet liability"
          value={money(stats.outstandingWalletLiabilityPaise, { compact: true })}
          hint="Pending + available + held"
          tone="warning"
          icon={<Wallet className="h-4 w-4" />}
        />
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Total commissions" value={money(stats.totalCommissionsPaise, { compact: true })} icon={<Banknote className="h-4 w-4" />} />
        <StatCard label="Pending withdrawals" value={stats.pendingWithdrawals} tone={stats.pendingWithdrawals > 0 ? 'warning' : 'default'} icon={<Wallet className="h-4 w-4" />} />
        <StatCard label="Approved / processing" value={stats.approvedWithdrawals} icon={<ShieldCheck className="h-4 w-4" />} />
        <StatCard
          label="Paid out"
          value={money(stats.completedWithdrawalsAmountPaise, { compact: true })}
          hint={`${stats.completedWithdrawals} payouts`}
          tone="success"
          icon={<Banknote className="h-4 w-4" />}
        />
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Card>
          <CardHeader title="Member registration trend" subtitle="Last 30 days" />
          <div className="h-56 px-2 py-3">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={registrationData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#64748b' }} interval={4} />
                <YAxis tick={{ fontSize: 10, fill: '#64748b' }} allowDecimals={false} width={28} />
                <Tooltip contentStyle={{ fontSize: 12, borderRadius: 6 }} />
                <Area type="monotone" dataKey="registrations" stroke="#4f46e5" fill="#e0e7ff" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <CardHeader title="Commission distribution" subtitle="Last 30 days, INR" />
          <div className="h-56 px-2 py-3">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={commissionData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#64748b' }} interval={4} />
                <YAxis tick={{ fontSize: 10, fill: '#64748b' }} width={40} />
                <Tooltip contentStyle={{ fontSize: 12, borderRadius: 6 }} formatter={(value: number) => money(value * 100)} />
                <Bar dataKey="amount" fill="#6366f1" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <div className="mt-3 grid gap-3 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Plan performance" subtitle="Members, verified sales and commission per plan" />
          <div className="overflow-x-auto">
            <table className="table">
              <thead>
                <tr>
                  <th>Plan</th>
                  <th className="text-right">Members</th>
                  <th className="text-right">Active</th>
                  <th className="text-right">Verified sales</th>
                  <th className="text-right">Commission</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {data.planPerformance.map((plan) => (
                  <tr key={plan.planId}>
                    <td>
                      <Link to={`/admin/plans/${plan.planId}`} className="font-medium text-slate-800 hover:text-brand-700">
                        {plan.planName}
                      </Link>
                      <p className="text-[11px] text-slate-400">{plan.planCode}</p>
                    </td>
                    <td className="num">{plan.members}</td>
                    <td className="num">{plan.activeMembers}</td>
                    <td className="num">{plan.verifiedSales}</td>
                    <td className="num">{money(plan.commissions)}</td>
                    <td>
                      <StatusBadge status={plan.status} />
                    </td>
                  </tr>
                ))}
                {data.planPerformance.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-slate-500">
                      No plans yet
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </Card>

        <Card>
          <CardHeader title="Pending withdrawals" actions={<Link to="/admin/withdrawals" className="text-[11px] text-brand-700 hover:underline">View all</Link>} />
          <div className="divide-y divide-slate-100">
            {data.pendingWithdrawals.length === 0 ? (
              <p className="px-4 py-6 text-center text-[12px] text-slate-500">No pending requests</p>
            ) : (
              data.pendingWithdrawals.map((request) => (
                <div key={request.id} className="flex items-center justify-between gap-2 px-4 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-[12px] font-medium text-slate-800">{request.memberName}</p>
                    <p className="text-[11px] text-slate-500">
                      {request.memberCode} · {dateTime(request.requestedAt)}
                    </p>
                  </div>
                  <CurrencyDisplay value={request.amountPaise} />
                </div>
              ))
            )}
          </div>
        </Card>
      </div>

      <div className="mt-3 grid gap-3 xl:grid-cols-3">
        <Card>
          <CardHeader title="Recent registrations" />
          <div className="divide-y divide-slate-100">
            {data.recentRegistrations.map((member) => (
              <div key={member.id} className="flex items-center justify-between px-4 py-2">
                <div>
                  <p className="text-[12px] font-medium text-slate-800">{member.fullName}</p>
                  <p className="text-[11px] text-slate-500">{member.memberCode}</p>
                </div>
                <div className="text-right">
                  <StatusBadge status={member.status} />
                  <p className="mt-0.5 text-[10px] text-slate-400">{dateTime(member.createdAt)}</p>
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader title="Recent activations" />
          <div className="divide-y divide-slate-100">
            {data.recentActivations.length === 0 ? (
              <p className="px-4 py-6 text-center text-[12px] text-slate-500">No activations yet</p>
            ) : (
              data.recentActivations.map((activation) => (
                <div key={activation.id} className="flex items-center justify-between px-4 py-2">
                  <div>
                    <p className="text-[12px] font-medium text-slate-800">{activation.memberName}</p>
                    <p className="text-[11px] text-slate-500">{activation.memberCode}</p>
                  </div>
                  <p className="text-[10px] text-slate-400">{dateTime(activation.redeemedAt)}</p>
                </div>
              ))
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="Recent wallet activity" />
          <div className="divide-y divide-slate-100">
            {data.recentTransactions.map((txn) => (
              <div key={txn.id} className="px-4 py-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-[11px] font-medium text-slate-700">{txn.type.replace(/_/g, ' ')}</p>
                  <span className={txn.direction === 'CREDIT' ? 'text-emerald-700' : 'text-red-600'}>
                    {txn.direction === 'CREDIT' ? '+' : '−'}
                    {money(txn.amountPaise)}
                  </span>
                </div>
                <p className="truncate text-[10px] text-slate-400">
                  {txn.memberCode} · {txn.bucket} · {dateTime(txn.createdAt)}
                </p>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <p className="mt-3 flex items-center gap-1 text-[11px] text-slate-400">
        <UserPlus className="h-3 w-3" /> All figures are computed from live database rows; no mock statistics are used.
      </p>
    </div>
  );
}
