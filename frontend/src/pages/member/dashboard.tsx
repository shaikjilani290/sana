import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowUpRight, CreditCard, Network, Users, Wallet } from 'lucide-react';
import { api } from '../../lib/api';
import type { MemberDashboard } from '../../types';
import {
  Button,
  Card,
  CardHeader,
  CopyButton,
  CurrencyDisplay,
  ErrorState,
  KeyValue,
  LoadingSkeleton,
  PageHeader,
  StatCard,
  StatusBadge,
} from '../../components/ui';
import { dateTime, money } from '../../lib/format';

export function MemberDashboardPage() {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['member-dashboard'],
    queryFn: async () => (await api.get<MemberDashboard>('/dashboard/member')).data,
  });

  if (isLoading) {
    return (
      <div>
        <PageHeader title="Dashboard" description="Your account overview" />
        <LoadingSkeleton rows={8} />
      </div>
    );
  }
  if (isError || !data) return <ErrorState message="Could not load your dashboard" onRetry={() => void refetch()} />;

  return (
    <div>
      <PageHeader
        title={`Welcome, ${data.member.fullName.split(' ')[0]}`}
        description={`${data.member.memberCode} · ${data.member.status === 'ACTIVE' ? 'Active member' : 'Activation required'}`}
        actions={
          <>
            <Link to="/app/activate" className="btn-primary">
              <CreditCard className="h-3.5 w-3.5" /> Activate plan
            </Link>
            <Link to="/app/withdraw" className="btn-secondary">
              <Wallet className="h-3.5 w-3.5" /> Withdraw funds
            </Link>
          </>
        }
      />

      {data.needsActivation ? (
        <div className="mb-3 flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2.5 text-[12px] text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-medium">Your account is inactive.</p>
            <p className="mt-0.5">
              Registration alone does not place you in a matrix and does not create income. Redeem an activation PIN assigned to
              your account to join a plan. Ask your sponsor or the administrator for a PIN.
            </p>
            <Link to="/app/activate" className="mt-1 inline-flex items-center gap-1 font-medium text-amber-900 underline">
              Go to plan activation <ArrowUpRight className="h-3 w-3" />
            </Link>
          </div>
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Available balance" value={money(data.wallet.availableBalancePaise)} tone="success" icon={<Wallet className="h-4 w-4" />} />
        <StatCard label="Pending earnings" value={money(data.earnings.pendingPaise)} hint={`${data.settlementPeriodDays} day settlement`} tone="warning" />
        <StatCard label="Total earnings" value={money(data.earnings.lifetimePaise)} hint="Commission credited" />
        <StatCard label="Total withdrawals" value={money(data.wallet.totalWithdrawnPaise)} />
        <StatCard label="Direct referrals" value={data.directReferrals} icon={<Users className="h-4 w-4" />} />
        <StatCard label="Matrix team" value={data.matrixTeam} icon={<Network className="h-4 w-4" />} />
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Active plans" subtitle="Your matrix positions" actions={<Link to="/app/plans" className="text-[11px] text-brand-700 hover:underline">All plans</Link>} />
          {data.plans.length === 0 ? (
            <div className="px-4 py-6 text-center text-[12px] text-slate-500">
              You have no plan membership yet.{' '}
              <Link to="/app/activate" className="font-medium text-brand-700 hover:underline">
                Activate a plan
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.plans.map((plan) => (
                <div key={plan.membershipId} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div>
                    <p className="text-[13px] font-medium text-slate-800">{plan.planName}</p>
                    <p className="text-[11px] text-slate-500">
                      Version {plan.planVersion} · position L{plan.node?.depth ?? '—'} · P{plan.node?.position ?? '—'} · activated {dateTime(plan.activatedAt)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={plan.status} />
                    <Link to={`/app/network/matrix?versionId=${plan.planVersionId}`} className="btn-secondary btn-sm">
                      View tree
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <CardHeader title="Referral link" />
          <div className="card-body space-y-2">
            <p className="break-all rounded border border-slate-200 bg-slate-50 px-2 py-1.5 font-mono text-[11px] text-slate-700">
              {data.referralLink}
            </p>
            <div className="flex gap-2">
              <CopyButton value={data.referralLink} label="Copy link" />
              <span className="text-[11px] text-slate-500">Code: {data.member.referralCode}</span>
            </div>
            <KeyValue
              items={[
                { label: 'Sponsor', value: data.member.sponsor ? `${data.member.sponsor.fullName}` : '—' },
                { label: 'Sponsor ID', value: data.member.sponsor?.memberCode ?? '—' },
                { label: 'Account status', value: <StatusBadge status={data.member.status} /> },
                { label: 'Joined', value: dateTime(data.member.createdAt) },
              ]}
            />
          </div>
        </Card>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Card>
          <CardHeader title="Recent commissions" actions={<Link to="/app/income" className="text-[11px] text-brand-700 hover:underline">View all</Link>} />
          {data.recentCommissions.length === 0 ? (
            <p className="px-4 py-6 text-center text-[12px] text-slate-500">No commission yet. Income requires a verified sale.</p>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Level</th>
                  <th>Date</th>
                  <th>Status</th>
                  <th className="text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {data.recentCommissions.map((commission) => (
                  <tr key={commission.id}>
                    <td>Level {commission.level}</td>
                    <td className="text-[11px] text-slate-500">{dateTime(commission.createdAt)}</td>
                    <td><StatusBadge status={commission.status} /></td>
                    <td className="num"><CurrencyDisplay value={commission.amountPaise} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>

        <Card>
          <CardHeader title="Recent transactions" actions={<Link to="/app/wallet" className="text-[11px] text-brand-700 hover:underline">Wallet</Link>} />
          {data.recentTransactions.length === 0 ? (
            <p className="px-4 py-6 text-center text-[12px] text-slate-500">No wallet activity yet</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.recentTransactions.map((txn) => (
                <div key={txn.id} className="flex items-center justify-between gap-2 px-4 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-[12px] text-slate-700">{txn.description}</p>
                    <p className="text-[10px] text-slate-400">
                      {txn.type.replace(/_/g, ' ')} · {txn.bucket} · {dateTime(txn.createdAt)}
                    </p>
                  </div>
                  <span className={txn.direction === 'CREDIT' ? 'text-emerald-700' : 'text-red-600'}>
                    {txn.direction === 'CREDIT' ? '+' : '−'}
                    {money(txn.amountPaise)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <div className="mt-3">
        <Card>
          <CardHeader title="Income rules" />
          <div className="card-body space-y-1 text-[12px] text-slate-600">
            <p>• Level income comes only from verified genuine product or service sales in your plan version.</p>
            <p>• Registration, referrals and PIN purchase never create income.</p>
            <p>• Commissions become withdrawable after the {data.settlementPeriodDays}-day settlement period.</p>
            <Button size="sm" className="mt-2" onClick={() => void refetch()}>
              Refresh data
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}
