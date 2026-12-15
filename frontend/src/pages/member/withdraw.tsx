import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { AlertTriangle, Banknote } from 'lucide-react';
import { api, errorMessage } from '../../lib/api';
import type { Paginated, WalletView, WithdrawalRow, WithdrawalSettings } from '../../types';
import {
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  CurrencyDisplay,
  DataTable,
  EmptyState,
  FormField,
  KeyValue,
  LoadingSkeleton,
  PageHeader,
  Pagination,
  StatCard,
  StatusBadge,
  TextInput,
} from '../../components/ui';
import { useToast } from '../../hooks/useToast';
import { useDebounced } from '../../hooks/useDebounced';
import { dateTime, money, rupeesToPaise } from '../../lib/format';

interface Preview {
  grossPaise: string;
  feePaise: string;
  deductionPaise: string;
  netAmountPaise: string;
}

export function MemberWithdrawPage() {
  const [amount, setAmount] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [result, setResult] = useState<{ requestReference: string; netAmountPaise: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const debouncedAmount = useDebounced(amount, 350);
  const toast = useToast();
  const queryClient = useQueryClient();

  const walletQuery = useQuery({
    queryKey: ['wallet-balance'],
    queryFn: async () => (await api.get<WalletView>('/wallet/balance')).data,
  });

  const settingsQuery = useQuery({
    queryKey: ['withdrawal-settings'],
    queryFn: async () => (await api.get<WithdrawalSettings>('/withdrawals/settings')).data,
  });

  const summaryQuery = useQuery({
    queryKey: ['my-withdrawal-summary'],
    queryFn: async () =>
      (
        await api.get<{
          directReferrals: number;
          minDirectReferrals: number;
          withdrawalEligible: boolean;
        }>('/withdrawals/my-summary')
      ).data,
  });

  const bankQuery = useQuery({
    queryKey: ['bank-account'],
    queryFn: async () =>
      (await api.get<{ data: { verificationStatus: string; maskedAccountNumber: string; bankName: string } | null }>('/banking/me')).data,
  });

  const previewQuery = useQuery({
    queryKey: ['withdraw-preview', debouncedAmount],
    queryFn: async () =>
      (
        await api.get<Preview>('/withdrawals/preview', {
          params: { amountPaise: rupeesToPaise(debouncedAmount) },
        })
      ).data,
    enabled: Boolean(debouncedAmount && rupeesToPaise(debouncedAmount) > 0),
  });

  useEffect(() => {
    if (result) {
      const timer = window.setTimeout(() => setResult(null), 15000);
      return () => window.clearTimeout(timer);
    }
  }, [result]);

  const mutation = useMutation({
    mutationFn: async () =>
      (
        await api.post('/withdrawals', {
          amountPaise: rupeesToPaise(amount),
          idempotencyKey: `withdraw-${Date.now()}-${rupeesToPaise(amount)}`,
        })
      ).data,
    onSuccess: (data) => {
      setResult({ requestReference: data.request.requestReference, netAmountPaise: data.request.netAmountPaise });
      setConfirmOpen(false);
      setAmount('');
      toast.success('Withdrawal request submitted');
      void queryClient.invalidateQueries({ queryKey: ['wallet-balance'] });
      void queryClient.invalidateQueries({ queryKey: ['my-withdrawals'] });
      void queryClient.invalidateQueries({ queryKey: ['member-dashboard'] });
    },
    onError: (err) => {
      setConfirmOpen(false);
      setError(errorMessage(err));
    },
  });

  const settings = settingsQuery.data;
  const available = walletQuery.data?.availableBalancePaise ?? '0';
  const amountPaise = rupeesToPaise(amount);
  const bank = bankQuery.data?.data;
  const minDirectReferrals = summaryQuery.data?.minDirectReferrals ?? 3;
  const directReferrals = summaryQuery.data?.directReferrals ?? 0;
  const referralEligible = summaryQuery.data?.withdrawalEligible ?? true;

  return (
    <div>
      <PageHeader
        title="Withdraw funds"
        description="Request a payout from your available balance"
        actions={
          <Link to="/app/withdrawals" className="btn-secondary">
            Withdrawal history
          </Link>
        }
      />

      <div className="mb-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Available" value={money(available)} tone="success" />
        <StatCard label="Held" value={money(walletQuery.data?.heldBalancePaise)} />
        <StatCard label="Minimum" value={money(settings?.minAmountPaise)} />
        <StatCard label="Maximum" value={money(settings?.maxAmountPaise)} />
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Withdrawal request" />
          <div className="card-body space-y-3">
            {settings && !settings.withdrawalsEnabled ? (
              <div className="flex items-start gap-1.5 rounded border border-amber-200 bg-amber-50 px-2 py-1.5 text-[12px] text-amber-800">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> Withdrawals are currently disabled by the administrator.
              </div>
            ) : null}

            {!referralEligible ? (
              <div className="flex items-start gap-1.5 rounded border border-amber-200 bg-amber-50 px-2 py-1.5 text-[12px] text-amber-800">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  Withdrawals unlock after {minDirectReferrals} direct referrals. You have {directReferrals} of{' '}
                  {minDirectReferrals}.
                </span>
              </div>
            ) : null}

            <FormField label="Amount (₹)" required hint={`Available ${money(available)}`}>
              <TextInput
                value={amount}
                onChange={(event) => {
                  setError(null);
                  setAmount(event.target.value);
                }}
                placeholder="1000.00"
                inputMode="decimal"
              />
            </FormField>

            {amountPaise > 0 ? (
              <div className="rounded border border-slate-200 bg-slate-50 p-3">
                <KeyValue
                  items={[
                    { label: 'Gross amount', value: money(previewQuery.data?.grossPaise ?? amountPaise) },
                    { label: 'Processing fee', value: money(previewQuery.data?.feePaise ?? 0) },
                    { label: 'Statutory deduction', value: money(previewQuery.data?.deductionPaise ?? 0) },
                    { label: 'Net payout', value: <strong>{money(previewQuery.data?.netAmountPaise ?? 0)}</strong> },
                  ]}
                />
              </div>
            ) : null}

            {error ? <p className="text-[12px] text-red-600">{error}</p> : null}

            <div className="flex items-center gap-2">
              <Button
                variant="primary"
                disabled={!settings?.withdrawalsEnabled || !referralEligible || amountPaise <= 0}
                onClick={() => { setError(null); setConfirmOpen(true); }}
              >
                <Banknote className="h-3.5 w-3.5" /> Request withdrawal
              </Button>
              <Link to="/app/bank" className="btn-secondary">
                Bank details
              </Link>
            </div>

            {result ? (
              <div className="rounded border border-emerald-200 bg-emerald-50 px-3 py-2 text-[12px] text-emerald-800">
                <p className="font-medium">Request submitted: {result.requestReference}</p>
                <p className="mt-0.5">Net payout {money(result.netAmountPaise)}. Funds are held until approval and payment.</p>
              </div>
            ) : null}
          </div>
        </Card>

        <Card>
          <CardHeader title="Payout policy" />
          <div className="card-body space-y-2 text-[12px] text-slate-600">
            <KeyValue
              items={[
                { label: 'Fee', value: settings?.feeType === 'PERCENTAGE' ? `${Number(settings?.feeValue).toFixed(2)}%` : money(settings?.feeValue) },
                { label: 'Deduction', value: settings?.deductionType === 'PERCENTAGE' ? `${Number(settings?.deductionValue).toFixed(2)}%` : money(settings?.deductionValue) },
                { label: 'Daily limit', value: money(settings?.dailyLimitPaise) },
                { label: 'Allowed days', value: settings?.allowedDays },
                { label: 'Bank verification', value: settings?.requireVerifiedBank ? 'Required' : 'Optional' },
              ]}
            />
            <div className="rounded border border-slate-200 bg-slate-50 px-2 py-1.5">
              <p className="text-[11px] font-medium text-slate-600">Your bank account</p>
              {bank ? (
                <>
                  <p className="text-[11px] text-slate-600">
                    {bank.bankName} · {bank.maskedAccountNumber}
                  </p>
                  <StatusBadge status={bank.verificationStatus} />
                </>
              ) : (
                <p className="text-[11px] text-slate-500">
                  No bank account.{' '}
                  <Link to="/app/bank" className="text-brand-700 underline">
                    Add details
                  </Link>
                </p>
              )}
            </div>
            <p className="text-[11px] text-slate-500">{settings?.processingInstructions}</p>
            {settings && !settings.realMoneyPayoutsEnabled ? (
              <p className="rounded border border-amber-200 bg-amber-50 px-2 py-1.5 text-[11px] text-amber-800">
                Real payouts are disabled in this environment. The administrator records payouts as simulated.
              </p>
            ) : null}
          </div>
        </Card>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="Confirm withdrawal request"
        message={
          <div className="space-y-1">
            <p>Request {money(amountPaise)} from your available balance?</p>
            <p className="text-[12px] text-slate-500">
              The amount moves to your held balance immediately. Net payout {money(previewQuery.data?.netAmountPaise)} after charges.
            </p>
          </div>
        }
        confirmLabel="Submit request"
        loading={mutation.isPending}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => mutation.mutate()}
      />
    </div>
  );
}

export function MemberWithdrawalHistoryPage() {
  const [page, setPage] = useState(1);
  const [cancelTarget, setCancelTarget] = useState<WithdrawalRow | null>(null);
  const toast = useToast();
  const queryClient = useQueryClient();

  const listQuery = useQuery({
    queryKey: ['my-withdrawals', page],
    queryFn: async () =>
      (await api.get<Paginated<WithdrawalRow>>('/withdrawals/my-requests', { params: { page, limit: 20 } })).data,
  });

  const summaryQuery = useQuery({
    queryKey: ['my-withdrawal-summary'],
    queryFn: async () =>
      (
        await api.get<{
          byStatus: Record<string, { count: number; netPaise: string }>;
          settings: WithdrawalSettings;
          directReferrals: number;
          minDirectReferrals: number;
          withdrawalEligible: boolean;
        }>('/withdrawals/my-summary')
      ).data,
  });

  const cancelMutation = useMutation({
    mutationFn: async (id: string) => (await api.post(`/withdrawals/${id}/cancel`)).data,
    onSuccess: () => {
      toast.success('Request cancelled and funds returned to available balance');
      setCancelTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['my-withdrawals'] });
      void queryClient.invalidateQueries({ queryKey: ['wallet-balance'] });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  return (
    <div>
      <PageHeader
        title="Withdrawal history"
        description="Track request status and payout references"
        actions={
          <Link to="/app/withdraw" className="btn-primary">
            <Banknote className="h-3.5 w-3.5" /> New request
          </Link>
        }
      />

      <div className="mb-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Pending" value={summaryQuery.data?.byStatus.PENDING?.count ?? 0} tone="warning" />
        <StatCard label="Approved / processing" value={(summaryQuery.data?.byStatus.APPROVED?.count ?? 0) + (summaryQuery.data?.byStatus.PROCESSING?.count ?? 0)} />
        <StatCard label="Paid" value={summaryQuery.data?.byStatus.PAID?.count ?? 0} tone="success" />
        <StatCard label="Rejected" value={summaryQuery.data?.byStatus.REJECTED?.count ?? 0} tone="danger" />
      </div>

      <Card>
        {listQuery.isLoading ? (
          <LoadingSkeleton rows={6} />
        ) : (listQuery.data?.data.length ?? 0) === 0 ? (
          <EmptyState message="You have not requested a withdrawal yet" />
        ) : (
          <>
            <DataTable
              columns={[
                {
                  key: 'reference',
                  header: 'Request',
                  render: (row: WithdrawalRow) => (
                    <div>
                      <p className="font-mono text-[11px] text-slate-800">{row.requestReference}</p>
                      <p className="text-[11px] text-slate-500">{dateTime(row.requestedAt)}</p>
                    </div>
                  ),
                },
                { key: 'amount', header: 'Amount', align: 'right' as const, render: (row: WithdrawalRow) => <CurrencyDisplay value={row.amountPaise} /> },
                {
                  key: 'charges',
                  header: 'Charges',
                  align: 'right' as const,
                  render: (row: WithdrawalRow) => (
                    <span className="text-[11px] text-slate-500">{money(row.feePaise)} + {money(row.deductionPaise)}</span>
                  ),
                },
                { key: 'net', header: 'Net payout', align: 'right' as const, render: (row: WithdrawalRow) => <CurrencyDisplay value={row.netAmountPaise} /> },
                {
                  key: 'status',
                  header: 'Status',
                  render: (row: WithdrawalRow) => (
                    <div>
                      <StatusBadge status={row.status} />
                      {row.statusReason ? <p className="mt-0.5 text-[10px] text-slate-400">{row.statusReason}</p> : null}
                    </div>
                  ),
                },
                {
                  key: 'utr',
                  header: 'UTR',
                  render: (row: WithdrawalRow) => <span className="font-mono text-[11px] text-slate-600">{row.utrReference ?? '—'}</span>,
                },
                { key: 'paid', header: 'Paid', render: (row: WithdrawalRow) => <span className="text-[11px] text-slate-500">{dateTime(row.paidAt)}</span> },
                {
                  key: 'actions',
                  header: '',
                  align: 'right' as const,
                  render: (row: WithdrawalRow) =>
                    row.status === 'PENDING' ? (
                      <Button size="sm" variant="danger" onClick={() => setCancelTarget(row)}>
                        Cancel
                      </Button>
                    ) : null,
                },
              ]}
              rows={listQuery.data?.data ?? []}
              rowKey={(row) => row.id}
            />
            {listQuery.data ? <Pagination meta={listQuery.data.meta} onPage={setPage} /> : null}
          </>
        )}
      </Card>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Cancel withdrawal request"
        message="The held amount returns to your available balance. This cannot be undone."
        confirmLabel="Cancel request"
        destructive
        loading={cancelMutation.isPending}
        onClose={() => setCancelTarget(null)}
        onConfirm={() => cancelTarget && cancelMutation.mutate(cancelTarget.id)}
      />
    </div>
  );
}
