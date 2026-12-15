import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowDownRight, ArrowUpRight, Wallet } from 'lucide-react';
import { api } from '../../lib/api';
import type { CommissionRow, Paginated, WalletView } from '../../types';
import {
  Card,
  CardHeader,
  CurrencyDisplay,
  DataTable,
  EmptyState,
  FilterBar,
  LoadingSkeleton,
  PageHeader,
  Pagination,
  SelectField,
  StatCard,
  StatusBadge,
} from '../../components/ui';
import { dateTime, money } from '../../lib/format';

interface IncomeSummary {
  pendingPaise: string;
  availablePaise: string;
  reversedPaise: string;
  lifetimeEarnedPaise: string;
  byLevel: { level: number; totalPaise: string }[];
}

export function MemberIncomePage() {
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);

  const summaryQuery = useQuery({
    queryKey: ['my-income-summary'],
    queryFn: async () => (await api.get<IncomeSummary>('/commissions/my-summary')).data,
  });

  const listQuery = useQuery({
    queryKey: ['my-income', status, page],
    queryFn: async () =>
      (
        await api.get<Paginated<CommissionRow> & { summary: IncomeSummary }>('/commissions/my-income', {
          params: { page, limit: 20, status: status || undefined },
        })
      ).data,
  });

  return (
    <div>
      <PageHeader
        title="My income"
        description="Level income from verified sales and plan activations in your plan versions"
        actions={
          <Link to="/app/wallet" className="btn-secondary">
            <Wallet className="h-3.5 w-3.5" /> Wallet
          </Link>
        }
      />

      <div className="mb-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Pending" value={money(summaryQuery.data?.pendingPaise)} tone="warning" />
        <StatCard label="Available" value={money(summaryQuery.data?.availablePaise)} tone="success" />
        <StatCard label="Reversed" value={money(summaryQuery.data?.reversedPaise)} tone="danger" />
        <StatCard label="Lifetime earned" value={money(summaryQuery.data?.lifetimeEarnedPaise)} />
      </div>

      {summaryQuery.data && summaryQuery.data.byLevel.length > 0 ? (
        <Card className="mb-3">
          <CardHeader title="Income by level" />
          <div className="flex flex-wrap gap-2 p-3">
            {summaryQuery.data.byLevel.map((level) => (
              <div key={level.level} className="rounded border border-slate-200 px-3 py-1.5">
                <p className="text-[10px] uppercase tracking-wide text-slate-500">Level {level.level}</p>
                <p className="text-[12px] font-semibold text-slate-800">{money(level.totalPaise)}</p>
              </div>
            ))}
          </div>
        </Card>
      ) : null}

      <Card>
        <FilterBar>
          <div>
            <label className="label">Status</label>
            <SelectField value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
              <option value="">All</option>
              <option value="PENDING">Pending</option>
              <option value="AVAILABLE">Available</option>
              <option value="REVERSED">Reversed</option>
            </SelectField>
          </div>
        </FilterBar>
        {listQuery.isLoading ? (
          <LoadingSkeleton rows={8} />
        ) : (
          <>
            <DataTable
              columns={[
                {
                  key: 'sale',
                  header: 'Source sale',
                  render: (row: CommissionRow) => (
                    <div>
                      <p className="font-mono text-[11px] text-slate-800">{row.invoiceReference ?? '—'}</p>
                      <p className="text-[11px] text-slate-500">{row.planName} v{row.planVersion}</p>
                    </div>
                  ),
                },
                { key: 'level', header: 'Level', align: 'right' as const, render: (row: CommissionRow) => row.level },
                {
                  key: 'rate',
                  header: 'Rate',
                  align: 'right' as const,
                  render: (row: CommissionRow) => (row.rateBasis === 'PERCENTAGE' ? `${Number(row.rateValue).toFixed(2)}%` : 'Fixed'),
                },
                { key: 'amount', header: 'Commission', align: 'right' as const, render: (row: CommissionRow) => <CurrencyDisplay value={row.amountPaise} /> },
                { key: 'status', header: 'Status', render: (row: CommissionRow) => <StatusBadge status={row.status} /> },
                { key: 'available', header: 'Becomes available', render: (row: CommissionRow) => <span className="text-[11px] text-slate-500">{dateTime(row.availableAt)}</span> },
                { key: 'created', header: 'Created', render: (row: CommissionRow) => <span className="text-[11px] text-slate-500">{dateTime(row.createdAt)}</span> },
              ]}
              rows={listQuery.data?.data ?? []}
              rowKey={(row) => row.id}
              emptyMessage="No commission yet. Income requires a verified sale or a plan activation."
            />
            {listQuery.data ? <Pagination meta={listQuery.data.meta} onPage={setPage} /> : null}
          </>
        )}
      </Card>
    </div>
  );
}

interface WalletTransactionRow {
  id: string;
  transactionReference: string;
  type: string;
  direction: 'CREDIT' | 'DEBIT';
  amountPaise: string;
  balanceBucket: string;
  balanceBeforePaise: string;
  balanceAfterPaise: string;
  description: string;
  createdAt: string;
}

export function MemberWalletPage() {
  const [page, setPage] = useState(1);
  const [type, setType] = useState('');

  const balanceQuery = useQuery({
    queryKey: ['wallet-balance'],
    queryFn: async () => (await api.get<WalletView>('/wallet/balance')).data,
  });

  const listQuery = useQuery({
    queryKey: ['wallet-transactions', page, type],
    queryFn: async () =>
      (
        await api.get<Paginated<WalletTransactionRow>>('/wallet/transactions', {
          params: { page, limit: 20, type: type || undefined },
        })
      ).data,
  });

  return (
    <div>
      <PageHeader
        title="My wallet"
        description="Commission ledger with pending, available and held balances"
        actions={
          <Link to="/app/withdraw" className="btn-primary">
            <ArrowUpRight className="h-3.5 w-3.5" /> Withdraw funds
          </Link>
        }
      />

      <div className="mb-3 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Available" value={money(balanceQuery.data?.availableBalancePaise)} tone="success" />
        <StatCard label="Pending" value={money(balanceQuery.data?.pendingBalancePaise)} tone="warning" />
        <StatCard label="Held" value={money(balanceQuery.data?.heldBalancePaise)} />
        <StatCard label="Total credited" value={money(balanceQuery.data?.totalCreditedPaise)} />
        <StatCard label="Total withdrawn" value={money(balanceQuery.data?.totalWithdrawnPaise)} />
        <StatCard label="Reversed" value={money(balanceQuery.data?.totalReversedPaise)} tone="danger" />
      </div>

      <Card>
        <CardHeader title="Transaction ledger" subtitle="Every balance change is immutable" />
        <FilterBar>
          <div>
            <label className="label">Type</label>
            <SelectField value={type} onChange={(event) => { setType(event.target.value); setPage(1); }}>
              <option value="">All types</option>
              <option value="COMMISSION_PENDING">Commission pending</option>
              <option value="COMMISSION_RELEASE">Commission release</option>
              <option value="COMMISSION_REVERSAL">Commission reversal</option>
              <option value="WITHDRAWAL_HOLD">Withdrawal hold</option>
              <option value="WITHDRAWAL_RELEASE">Withdrawal release</option>
              <option value="WITHDRAWAL_PAID">Withdrawal paid</option>
              <option value="ADMIN_ADJUSTMENT">Admin adjustment</option>
            </SelectField>
          </div>
        </FilterBar>
        {listQuery.isLoading ? (
          <LoadingSkeleton rows={8} />
        ) : (listQuery.data?.data.length ?? 0) === 0 ? (
          <EmptyState message="No wallet transactions yet" />
        ) : (
          <>
            <DataTable
              columns={[
                {
                  key: 'type',
                  header: 'Type',
                  render: (row: WalletTransactionRow) => (
                    <div>
                      <p className="flex items-center gap-1 text-[12px] font-medium text-slate-800">
                        {row.direction === 'CREDIT' ? (
                          <ArrowDownRight className="h-3 w-3 text-emerald-600" />
                        ) : (
                          <ArrowUpRight className="h-3 w-3 text-red-500" />
                        )}
                        {row.type.replace(/_/g, ' ')}
                      </p>
                      <p className="text-[10px] text-slate-400">{row.transactionReference}</p>
                    </div>
                  ),
                },
                { key: 'description', header: 'Description', render: (row: WalletTransactionRow) => <span className="text-[12px]">{row.description}</span> },
                { key: 'bucket', header: 'Bucket', render: (row: WalletTransactionRow) => <StatusBadge status={row.balanceBucket} /> },
                {
                  key: 'amount',
                  header: 'Amount',
                  align: 'right' as const,
                  render: (row: WalletTransactionRow) => (
                    <span className={row.direction === 'CREDIT' ? 'text-emerald-700' : 'text-red-600'}>
                      {row.direction === 'CREDIT' ? '+' : '−'}
                      {money(row.amountPaise)}
                    </span>
                  ),
                },
                {
                  key: 'balance',
                  header: 'Balance after',
                  align: 'right' as const,
                  render: (row: WalletTransactionRow) => <CurrencyDisplay value={row.balanceAfterPaise} tone="muted" />,
                },
                { key: 'date', header: 'When', render: (row: WalletTransactionRow) => <span className="text-[11px] text-slate-500">{dateTime(row.createdAt)}</span> },
              ]}
              rows={listQuery.data?.data ?? []}
              rowKey={(row) => row.id}
            />
            {listQuery.data ? <Pagination meta={listQuery.data.meta} onPage={setPage} /> : null}
          </>
        )}
      </Card>
    </div>
  );
}
