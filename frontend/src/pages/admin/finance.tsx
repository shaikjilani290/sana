import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Banknote, CheckCircle2, Eye, Plus, RefreshCw, Settings2, ShieldCheck, Wallet } from 'lucide-react';
import { api, errorMessage } from '../../lib/api';
import type { BankAccount, CommissionRow, Paginated, SaleRow, WithdrawalRow, WithdrawalSettings } from '../../types';
import {
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  CurrencyDisplay,
  DataTable,
  EmptyState,
  FilterBar,
  FormField,
  KeyValue,
  LoadingSkeleton,
  Modal,
  PageHeader,
  Pagination,
  SearchInput,
  SelectField,
  StatCard,
  StatusBadge,
  Tabs,
  TextInput,
} from '../../components/ui';
import { MemberPicker, PlanVersionPicker } from '../../components/pickers';
import { useDebounced } from '../../hooks/useDebounced';
import { useToast } from '../../hooks/useToast';
import { dateTime, money, paiseToRupees, rupeesToPaise } from '../../lib/format';

/* ------------------------------------------------------------------ Sales */

export function AdminSalesPage() {
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [createOpen, setCreateOpen] = useState(false);
  const [verifyTarget, setVerifyTarget] = useState<SaleRow | null>(null);
  const [refundTarget, setRefundTarget] = useState<SaleRow | null>(null);
  const [refundReason, setRefundReason] = useState('');
  const [form, setForm] = useState({
    invoiceReference: '',
    planVersionId: '',
    sellerUserId: '',
    productDescription: '',
    gross: '',
    eligible: '',
    saleDate: new Date().toISOString().slice(0, 10),
  });
  const [error, setError] = useState<string | null>(null);
  const debounced = useDebounced(search);
  const toast = useToast();
  const queryClient = useQueryClient();

  const listQuery = useQuery({
    queryKey: ['sales', status, page, debounced],
    queryFn: async () =>
      (
        await api.get<Paginated<SaleRow>>('/sales', {
          params: { page, limit: 20, status: status || undefined, search: debounced || undefined },
        })
      ).data,
  });

  const createMutation = useMutation({
    mutationFn: async () =>
      (
        await api.post('/sales', {
          invoiceReference: form.invoiceReference,
          planVersionId: form.planVersionId,
          sellerUserId: form.sellerUserId,
          productDescription: form.productDescription,
          grossAmountPaise: rupeesToPaise(form.gross),
          eligibleNetAmountPaise: rupeesToPaise(form.eligible || form.gross),
          saleDate: form.saleDate,
        })
      ).data,
    onSuccess: () => {
      toast.success('Sale recorded as pending verification');
      setCreateOpen(false);
      setForm({ ...form, invoiceReference: '', productDescription: '', gross: '', eligible: '' });
      void queryClient.invalidateQueries({ queryKey: ['sales'] });
    },
    onError: (err) => setError(errorMessage(err)),
  });

  const verifyMutation = useMutation({
    mutationFn: async (id: string) => (await api.post(`/sales/${id}/verify`, {})).data,
    onSuccess: (result: { distribution: { credited: number; totalPaise: string } }) => {
      toast.success(`Sale verified. ${result.distribution.credited} commission(s) credited (${money(result.distribution.totalPaise)}).`);
      setVerifyTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['sales'] });
      void queryClient.invalidateQueries({ queryKey: ['commissions'] });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const refundMutation = useMutation({
    mutationFn: async () => (await api.post(`/sales/${refundTarget?.id}/refund`, { reason: refundReason })).data,
    onSuccess: () => {
      toast.success('Sale refunded and commissions reversed');
      setRefundTarget(null);
      setRefundReason('');
      void queryClient.invalidateQueries({ queryKey: ['sales'] });
      void queryClient.invalidateQueries({ queryKey: ['commissions'] });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  return (
    <div>
      <PageHeader
        title="Sales management"
        description="Level income is calculated from verified sales and from plan activations"
        actions={
          <Button variant="primary" onClick={() => { setError(null); setCreateOpen(true); }}>
            <Plus className="h-3.5 w-3.5" /> Record sale
          </Button>
        }
      />
      <Card>
        <FilterBar>
          <div className="w-64">
            <SearchInput value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder="Invoice or product" />
          </div>
          <div>
            <label className="label">Status</label>
            <SelectField value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
              <option value="">All statuses</option>
              <option value="PENDING">Pending</option>
              <option value="VERIFIED">Verified</option>
              <option value="REFUNDED">Refunded</option>
              <option value="CANCELLED">Cancelled</option>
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
                  key: 'invoice',
                  header: 'Invoice',
                  render: (row: SaleRow) => (
                    <div>
                      <p className="font-mono text-[12px] font-medium text-slate-800">{row.invoiceReference}</p>
                      <p className="text-[11px] text-slate-500">{row.productDescription}</p>
                    </div>
                  ),
                },
                {
                  key: 'seller',
                  header: 'Seller',
                  render: (row: SaleRow) => (
                    <div>
                      <p className="text-slate-700">{row.sellerName}</p>
                      <p className="text-[11px] text-slate-500">{row.sellerMemberCode}</p>
                    </div>
                  ),
                },
                {
                  key: 'plan',
                  header: 'Plan',
                  render: (row: SaleRow) => (
                    <span className="text-[12px]">
                      {row.planName} <span className="text-slate-400">v{row.planVersion}</span>
                    </span>
                  ),
                },
                { key: 'gross', header: 'Gross', align: 'right' as const, render: (row: SaleRow) => <CurrencyDisplay value={row.grossAmountPaise} /> },
                { key: 'eligible', header: 'Eligible', align: 'right' as const, render: (row: SaleRow) => <CurrencyDisplay value={row.eligibleNetAmountPaise} /> },
                { key: 'status', header: 'Status', render: (row: SaleRow) => <StatusBadge status={row.status} /> },
                {
                  key: 'date',
                  header: 'Sale date',
                  render: (row: SaleRow) => <span className="text-[11px] text-slate-500">{row.saleDate}</span>,
                },
                {
                  key: 'actions',
                  header: '',
                  align: 'right' as const,
                  render: (row: SaleRow) => (
                    <div className="flex justify-end gap-1">
                      {row.status === 'PENDING' ? (
                        <Button size="sm" variant="primary" onClick={() => setVerifyTarget(row)}>
                          <CheckCircle2 className="h-3.5 w-3.5" /> Verify
                        </Button>
                      ) : null}
                      {row.status === 'VERIFIED' ? (
                        <Button size="sm" variant="danger" onClick={() => setRefundTarget(row)}>
                          Refund
                        </Button>
                      ) : null}
                    </div>
                  ),
                },
              ]}
              rows={listQuery.data?.data ?? []}
              rowKey={(row) => row.id}
              emptyMessage="No sales recorded yet"
            />
            {listQuery.data ? <Pagination meta={listQuery.data.meta} onPage={setPage} /> : null}
          </>
        )}
      </Card>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Record genuine sale"
        size="lg"
        footer={
          <>
            <Button onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button
              variant="primary"
              loading={createMutation.isPending}
              onClick={() => {
                setError(null);
                if (!form.invoiceReference || !form.planVersionId || !form.sellerUserId || !form.gross) {
                  setError('Invoice, plan version, seller and gross amount are required');
                  return;
                }
                createMutation.mutate();
              }}
            >
              Save sale
            </Button>
          </>
        }
      >
        <div className="grid gap-3 md:grid-cols-2">
          <FormField label="Invoice reference" required>
            <TextInput value={form.invoiceReference} onChange={(event) => setForm({ ...form, invoiceReference: event.target.value })} placeholder="INV-2026-0001" />
          </FormField>
          <FormField label="Sale date" required>
            <TextInput type="date" value={form.saleDate} onChange={(event) => setForm({ ...form, saleDate: event.target.value })} />
          </FormField>
          <FormField label="Plan version" required>
            <PlanVersionPicker value={form.planVersionId} onChange={(value) => setForm({ ...form, planVersionId: value })} />
          </FormField>
          <FormField label="Seller member" required>
            <MemberPicker value={form.sellerUserId} onChange={(value) => setForm({ ...form, sellerUserId: value })} />
          </FormField>
          <FormField label="Product or service" required className="md:col-span-2">
            <TextInput value={form.productDescription} onChange={(event) => setForm({ ...form, productDescription: event.target.value })} placeholder="What was sold" />
          </FormField>
          <FormField label="Gross amount (₹)" required>
            <TextInput type="number" min={1} step="0.01" value={form.gross} onChange={(event) => setForm({ ...form, gross: event.target.value })} />
          </FormField>
          <FormField label="Eligible net amount (₹)" hint="Defaults to gross">
            <TextInput type="number" min={1} step="0.01" value={form.eligible} onChange={(event) => setForm({ ...form, eligible: event.target.value })} />
          </FormField>
        </div>
        {error ? <p className="mt-2 text-[12px] text-red-600">{error}</p> : null}
      </Modal>

      <ConfirmDialog
        open={Boolean(verifyTarget)}
        title="Verify sale and distribute income"
        message={
          <div className="space-y-1">
            <p>
              Verify <strong>{verifyTarget?.invoiceReference}</strong> for {money(verifyTarget?.eligibleNetAmountPaise)}?
            </p>
            <p className="text-[12px] text-slate-500">
              Level income will be calculated from the seller's placement ancestry and credited to the member's available balance immediately.
            </p>
          </div>
        }
        confirmLabel="Verify sale"
        loading={verifyMutation.isPending}
        onClose={() => setVerifyTarget(null)}
        onConfirm={() => verifyTarget && verifyMutation.mutate(verifyTarget.id)}
      />

      <ConfirmDialog
        open={Boolean(refundTarget)}
        title="Refund sale"
        message={
          <div className="space-y-2">
            <p>Refunding reverses every commission from this sale with compensating ledger entries.</p>
            <FormField label="Reason" required>
              <TextInput value={refundReason} onChange={(event) => setRefundReason(event.target.value)} placeholder="Customer refund" />
            </FormField>
          </div>
        }
        confirmLabel="Refund and reverse"
        destructive
        loading={refundMutation.isPending}
        onClose={() => setRefundTarget(null)}
        onConfirm={() => {
          if (refundReason.trim().length < 5) {
            toast.error('Enter a reason of at least 5 characters');
            return;
          }
          refundMutation.mutate();
        }}
      />
    </div>
  );
}

/* ------------------------------------------------------------ Commissions */

export function AdminCommissionsPage() {
  const [status, setStatus] = useState('');
  const [level, setLevel] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [settleOpen, setSettleOpen] = useState(false);
  const debounced = useDebounced(search);
  const toast = useToast();
  const queryClient = useQueryClient();

  const listQuery = useQuery({
    queryKey: ['commissions', status, level, page, debounced],
    queryFn: async () =>
      (
        await api.get<Paginated<CommissionRow>>('/commissions', {
          params: { page, limit: 20, status: status || undefined, level: level || undefined, search: debounced || undefined },
        })
      ).data,
  });

  const settleMutation = useMutation({
    mutationFn: async () => (await api.post('/commissions/settle')).data as { settled: number; totalPaise: string },
    onSuccess: (result) => {
      toast.success(`${result.settled} commission(s) released (${money(result.totalPaise)})`);
      setSettleOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['commissions'] });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  return (
    <div>
      <PageHeader
        title="Level income"
        description="Commission history by sale, level and beneficiary"
        actions={
          <Button variant="primary" onClick={() => setSettleOpen(true)}>
            <RefreshCw className="h-3.5 w-3.5" /> Settle pending
          </Button>
        }
      />
      <Card>
        <FilterBar>
          <div className="w-60">
            <SearchInput value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder="Invoice or beneficiary" />
          </div>
          <div>
            <label className="label">Status</label>
            <SelectField value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
              <option value="">All</option>
              <option value="PENDING">Pending</option>
              <option value="AVAILABLE">Available</option>
              <option value="REVERSED">Reversed</option>
              <option value="SKIPPED">Skipped</option>
            </SelectField>
          </div>
          <div>
            <label className="label">Level</label>
            <SelectField value={level} onChange={(event) => { setLevel(event.target.value); setPage(1); }}>
              <option value="">All levels</option>
              {Array.from({ length: 20 }).map((_, index) => (
                <option key={index + 1} value={index + 1}>
                  Level {index + 1}
                </option>
              ))}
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
                  key: 'invoice',
                  header: 'Source sale',
                  render: (row: CommissionRow) => (
                    <div>
                      <p className="font-mono text-[12px] text-slate-800">{row.invoiceReference ?? '—'}</p>
                      <p className="text-[11px] text-slate-500">{row.planName} v{row.planVersion}</p>
                    </div>
                  ),
                },
                {
                  key: 'beneficiary',
                  header: 'Beneficiary',
                  render: (row: CommissionRow) => (
                    <div>
                      <p className="text-slate-700">{row.beneficiaryName}</p>
                      <p className="text-[11px] text-slate-500">{row.beneficiaryMemberCode}</p>
                    </div>
                  ),
                },
                { key: 'level', header: 'Level', align: 'right' as const, render: (row: CommissionRow) => row.level },
                {
                  key: 'rate',
                  header: 'Rate',
                  align: 'right' as const,
                  render: (row: CommissionRow) =>
                    row.rateBasis === 'PERCENTAGE' ? `${Number(row.rateValue).toFixed(2)}%` : money(row.amountPaise),
                },
                { key: 'amount', header: 'Amount', align: 'right' as const, render: (row: CommissionRow) => <CurrencyDisplay value={row.amountPaise} /> },
                {
                  key: 'status',
                  header: 'Status',
                  render: (row: CommissionRow) => (
                    <div>
                      <StatusBadge status={row.status} />
                      {row.skippedReason ? <p className="mt-0.5 text-[10px] text-slate-400">{row.skippedReason}</p> : null}
                    </div>
                  ),
                },
                {
                  key: 'created',
                  header: 'Created',
                  render: (row: CommissionRow) => <span className="text-[11px] text-slate-500">{dateTime(row.createdAt)}</span>,
                },
              ]}
              rows={listQuery.data?.data ?? []}
              rowKey={(row) => row.id}
              emptyMessage="No commissions recorded"
            />
            {listQuery.data ? <Pagination meta={listQuery.data.meta} onPage={setPage} /> : null}
          </>
        )}
      </Card>

      <ConfirmDialog
        open={settleOpen}
        title="Settle pending commissions"
        message="Only commissions still in the pending state (created before income started paying immediately) move to the available balance. New income is already available."
        confirmLabel="Settle now"
        loading={settleMutation.isPending}
        onClose={() => setSettleOpen(false)}
        onConfirm={() => settleMutation.mutate()}
      />
    </div>
  );
}

/* ---------------------------------------------------------------- Wallets */

export function AdminWalletsPage() {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [form, setForm] = useState({ userId: '', amount: '', bucket: 'AVAILABLE', reason: '' });
  const [error, setError] = useState<string | null>(null);
  const debounced = useDebounced(search);
  const toast = useToast();
  const queryClient = useQueryClient();

  const listQuery = useQuery({
    queryKey: ['wallet-members', page, debounced],
    queryFn: async () =>
      (
        await api.get<Paginated<{ userId: string; memberCode: string; fullName: string; status: string; pendingBalancePaise: string; availableBalancePaise: string; heldBalancePaise: string; totalCreditedPaise: string; totalWithdrawnPaise: string }>>(
          '/wallet/admin/members',
          { params: { page, limit: 20, search: debounced || undefined } },
        )
      ).data,
  });

  const adjustMutation = useMutation({
    mutationFn: async () =>
      (
        await api.post('/wallet/admin/adjustments', {
          userId: form.userId,
          amountPaise: rupeesToPaise(form.amount),
          bucket: form.bucket,
          reason: form.reason,
        })
      ).data,
    onSuccess: () => {
      toast.success('Wallet adjusted');
      setAdjustOpen(false);
      setForm({ userId: '', amount: '', bucket: 'AVAILABLE', reason: '' });
      void queryClient.invalidateQueries({ queryKey: ['wallet-members'] });
    },
    onError: (err) => setError(errorMessage(err)),
  });

  return (
    <div>
      <PageHeader
        title="Wallet management"
        description="Internal commission ledger balances per member"
        actions={
          <Button variant="primary" onClick={() => { setError(null); setAdjustOpen(true); }}>
            <Wallet className="h-3.5 w-3.5" /> Adjust balance
          </Button>
        }
      />
      <Card>
        <div className="border-b border-slate-200 px-3 py-2">
          <div className="w-72">
            <SearchInput value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder="Member name or code" />
          </div>
        </div>
        {listQuery.isLoading ? (
          <LoadingSkeleton rows={8} />
        ) : (
          <>
            <DataTable
              columns={[
                {
                  key: 'member',
                  header: 'Member',
                  render: (row) => (
                    <div>
                      <p className="font-medium text-slate-800">{row.fullName}</p>
                      <p className="text-[11px] text-slate-500">{row.memberCode}</p>
                    </div>
                  ),
                },
                { key: 'pending', header: 'Pending', align: 'right' as const, render: (row) => <CurrencyDisplay value={row.pendingBalancePaise} tone="muted" /> },
                { key: 'available', header: 'Available', align: 'right' as const, render: (row) => <CurrencyDisplay value={row.availableBalancePaise} /> },
                { key: 'held', header: 'Held', align: 'right' as const, render: (row) => <CurrencyDisplay value={row.heldBalancePaise} tone="muted" /> },
                { key: 'credited', header: 'Credited', align: 'right' as const, render: (row) => <CurrencyDisplay value={row.totalCreditedPaise} tone="muted" /> },
                { key: 'withdrawn', header: 'Withdrawn', align: 'right' as const, render: (row) => <CurrencyDisplay value={row.totalWithdrawnPaise} tone="muted" /> },
                { key: 'status', header: 'Status', render: (row) => <StatusBadge status={row.status} /> },
              ]}
              rows={listQuery.data?.data ?? []}
              rowKey={(row) => row.userId}
              emptyMessage="No wallets found"
            />
            {listQuery.data ? <Pagination meta={listQuery.data.meta} onPage={setPage} /> : null}
          </>
        )}
      </Card>

      <Modal
        open={adjustOpen}
        onClose={() => setAdjustOpen(false)}
        title="Admin wallet adjustment"
        footer={
          <>
            <Button onClick={() => setAdjustOpen(false)}>Cancel</Button>
            <Button
              variant="primary"
              loading={adjustMutation.isPending}
              onClick={() => {
                setError(null);
                if (!form.userId || !form.amount || form.reason.trim().length < 5) {
                  setError('Member, amount and a reason of at least 5 characters are required');
                  return;
                }
                adjustMutation.mutate();
              }}
            >
              Apply adjustment
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <FormField label="Member" required>
            <MemberPicker value={form.userId} onChange={(value) => setForm({ ...form, userId: value })} />
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Amount (₹)" required hint="Negative values debit the balance">
              <TextInput value={form.amount} onChange={(event) => setForm({ ...form, amount: event.target.value })} placeholder="500.00" />
            </FormField>
            <FormField label="Bucket" required>
              <SelectField value={form.bucket} onChange={(event) => setForm({ ...form, bucket: event.target.value })}>
                <option value="AVAILABLE">Available</option>
                <option value="PENDING">Pending</option>
              </SelectField>
            </FormField>
          </div>
          <FormField label="Reason" required hint="Stored in the audit log">
            <TextInput value={form.reason} onChange={(event) => setForm({ ...form, reason: event.target.value })} placeholder="Manual correction" />
          </FormField>
          {error ? <p className="text-[12px] text-red-600">{error}</p> : null}
        </div>
      </Modal>
    </div>
  );
}

/* ------------------------------------------------------------ Withdrawals */

const WITHDRAWAL_TABS = [
  { key: '', label: 'All' },
  { key: 'PENDING', label: 'Pending' },
  { key: 'APPROVED', label: 'Approved' },
  { key: 'PROCESSING', label: 'Processing' },
  { key: 'PAID', label: 'Paid' },
  { key: 'REJECTED', label: 'Rejected' },
  { key: 'CANCELLED', label: 'Cancelled' },
];

export function AdminWithdrawalsPage() {
  const [tab, setTab] = useState('PENDING');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState<WithdrawalRow | null>(null);
  const [action, setAction] = useState<{ type: 'approve' | 'process' | 'reject' | 'paid'; row: WithdrawalRow } | null>(null);
  const [reason, setReason] = useState('');
  const [utr, setUtr] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsForm, setSettingsForm] = useState<Record<string, string | boolean>>({});
  const debounced = useDebounced(search);
  const toast = useToast();
  const queryClient = useQueryClient();

  const listQuery = useQuery({
    queryKey: ['withdrawals', tab, page, debounced],
    queryFn: async () =>
      (
        await api.get<Paginated<WithdrawalRow>>('/withdrawals/admin', {
          params: { page, limit: 20, status: tab || undefined, search: debounced || undefined },
        })
      ).data,
  });

  const settingsQuery = useQuery({
    queryKey: ['withdrawal-settings'],
    queryFn: async () => (await api.get<WithdrawalSettings>('/withdrawals/settings')).data,
  });

  const actionMutation = useMutation({
    mutationFn: async () => {
      if (!action) return null;
      const { type, row } = action;
      if (type === 'approve') return (await api.post(`/withdrawals/${row.id}/approve`, { note: reason || undefined })).data;
      if (type === 'process') return (await api.post(`/withdrawals/${row.id}/process`, { note: reason || undefined })).data;
      if (type === 'reject') return (await api.post(`/withdrawals/${row.id}/reject`, { reason })).data;
      return (await api.post(`/withdrawals/${row.id}/mark-paid`, { utrReference: utr || undefined, note: reason || undefined })).data;
    },
    onSuccess: () => {
      toast.success('Withdrawal updated');
      setAction(null);
      setReason('');
      setUtr('');
      void queryClient.invalidateQueries({ queryKey: ['withdrawals'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const settingsMutation = useMutation({
    mutationFn: async () =>
      (
        await api.patch('/withdrawals/settings', {
          withdrawalsEnabled: Boolean(settingsForm.withdrawalsEnabled),
          minAmountPaise: rupeesToPaise(String(settingsForm.minAmountPaise ?? '0')),
          maxAmountPaise: rupeesToPaise(String(settingsForm.maxAmountPaise ?? '0')),
          dailyLimitPaise: rupeesToPaise(String(settingsForm.dailyLimitPaise ?? '0')),
          feeType: settingsForm.feeType,
          feeValue: settingsForm.feeType === 'FIXED' ? String(rupeesToPaise(String(settingsForm.feeValue ?? '0'))) : String(settingsForm.feeValue ?? '0'),
          deductionType: settingsForm.deductionType,
          deductionValue:
            settingsForm.deductionType === 'FIXED'
              ? String(rupeesToPaise(String(settingsForm.deductionValue ?? '0')))
              : String(settingsForm.deductionValue ?? '0'),
          allowedDays: settingsForm.allowedDays,
          requireVerifiedBank: Boolean(settingsForm.requireVerifiedBank),
          processingInstructions: settingsForm.processingInstructions,
        })
      ).data,
    onSuccess: () => {
      toast.success('Withdrawal settings saved');
      setSettingsOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['withdrawal-settings'] });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const openSettings = () => {
    const settings = settingsQuery.data;
    if (!settings) return;
    setSettingsForm({
      withdrawalsEnabled: settings.withdrawalsEnabled,
      minAmountPaise: paiseToRupees(settings.minAmountPaise),
      maxAmountPaise: paiseToRupees(settings.maxAmountPaise),
      dailyLimitPaise: paiseToRupees(settings.dailyLimitPaise),
      feeType: settings.feeType,
      feeValue: settings.feeType === 'FIXED' ? paiseToRupees(settings.feeValue) : settings.feeValue,
      deductionType: settings.deductionType,
      deductionValue: settings.deductionType === 'FIXED' ? paiseToRupees(settings.deductionValue) : settings.deductionValue,
      allowedDays: settings.allowedDays,
      requireVerifiedBank: settings.requireVerifiedBank,
      processingInstructions: settings.processingInstructions,
    });
    setSettingsOpen(true);
  };

  return (
    <div>
      <PageHeader
        title="Withdrawal management"
        description="Manual bank transfer workflow with held funds and full status history"
        actions={
          <Button onClick={openSettings}>
            <Settings2 className="h-3.5 w-3.5" /> Withdrawal settings
          </Button>
        }
      />

      {settingsQuery.data && !settingsQuery.data.realMoneyPayoutsEnabled ? (
        <div className="mb-3 flex items-start gap-1.5 rounded border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-800">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            Real-money payouts are disabled. Marking a request as paid records a <strong>simulated</strong> payout for development.
          </span>
        </div>
      ) : null}

      <Card>
        <Tabs tabs={WITHDRAWAL_TABS} active={tab} onChange={(key) => { setTab(key); setPage(1); }} />
        <FilterBar>
          <div className="w-64">
            <SearchInput value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder="Reference or member" />
          </div>
        </FilterBar>
        {listQuery.isLoading ? (
          <LoadingSkeleton rows={8} />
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
                {
                  key: 'member',
                  header: 'Member',
                  render: (row: WithdrawalRow) => (
                    <div>
                      <p className="text-slate-700">{row.memberName}</p>
                      <p className="text-[11px] text-slate-500">{row.memberCode}</p>
                    </div>
                  ),
                },
                { key: 'amount', header: 'Amount', align: 'right' as const, render: (row: WithdrawalRow) => <CurrencyDisplay value={row.amountPaise} /> },
                {
                  key: 'charges',
                  header: 'Charges',
                  align: 'right' as const,
                  render: (row: WithdrawalRow) => (
                    <span className="text-[11px] text-slate-500">
                      {money(row.feePaise)} + {money(row.deductionPaise)}
                    </span>
                  ),
                },
                { key: 'net', header: 'Net payout', align: 'right' as const, render: (row: WithdrawalRow) => <CurrencyDisplay value={row.netAmountPaise} /> },
                {
                  key: 'status',
                  header: 'Status',
                  render: (row: WithdrawalRow) => (
                    <div>
                      <StatusBadge status={row.status} />
                      {row.isSimulated ? <p className="mt-0.5 text-[10px] text-amber-600">Simulated</p> : null}
                    </div>
                  ),
                },
                {
                  key: 'actions',
                  header: '',
                  align: 'right' as const,
                  render: (row: WithdrawalRow) => (
                    <div className="flex justify-end gap-1">
                      <Button size="sm" onClick={() => setDetail(row)}>
                        <Eye className="h-3.5 w-3.5" />
                      </Button>
                      {row.status === 'PENDING' ? (
                        <>
                          <Button size="sm" variant="primary" onClick={() => { setAction({ type: 'approve', row }); setReason(''); }}>
                            Approve
                          </Button>
                          <Button size="sm" variant="danger" onClick={() => { setAction({ type: 'reject', row }); setReason(''); }}>
                            Reject
                          </Button>
                        </>
                      ) : null}
                      {row.status === 'APPROVED' ? (
                        <Button size="sm" onClick={() => { setAction({ type: 'process', row }); setReason(''); }}>
                          Process
                        </Button>
                      ) : null}
                      {row.status === 'APPROVED' || row.status === 'PROCESSING' ? (
                        <Button size="sm" variant="primary" onClick={() => { setAction({ type: 'paid', row }); setUtr(''); setReason(''); }}>
                          <Banknote className="h-3.5 w-3.5" /> Mark paid
                        </Button>
                      ) : null}
                    </div>
                  ),
                },
              ]}
              rows={listQuery.data?.data ?? []}
              rowKey={(row) => row.id}
              emptyMessage="No withdrawal requests in this view"
            />
            {listQuery.data ? <Pagination meta={listQuery.data.meta} onPage={setPage} /> : null}
          </>
        )}
      </Card>

      <Modal
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={`Withdrawal ${detail?.requestReference ?? ''}`}
        footer={<Button onClick={() => setDetail(null)}>Close</Button>}
      >
        {detail ? (
          <div className="space-y-3">
            <KeyValue
              items={[
                { label: 'Member', value: `${detail.memberName} (${detail.memberCode})` },
                { label: 'Status', value: <StatusBadge status={detail.status} /> },
                { label: 'Gross amount', value: money(detail.amountPaise) },
                { label: 'Processing fee', value: money(detail.feePaise) },
                { label: 'Statutory deduction', value: money(detail.deductionPaise) },
                { label: 'Net payout', value: money(detail.netAmountPaise) },
                { label: 'Requested', value: dateTime(detail.requestedAt) },
                { label: 'Approved', value: dateTime(detail.approvedAt) },
                { label: 'Paid', value: dateTime(detail.paidAt) },
                { label: 'UTR', value: detail.utrReference ?? '—' },
                { label: 'Reason', value: detail.statusReason ?? '—' },
              ]}
            />
            {detail.bankSnapshot ? (
              <div>
                <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Bank snapshot</p>
                <KeyValue
                  items={Object.entries(detail.bankSnapshot).map(([key, value]) => ({
                    label: key.replace(/([A-Z])/g, ' $1'),
                    value: String(value),
                  }))}
                />
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(action)}
        onClose={() => setAction(null)}
        title={
          action?.type === 'approve'
            ? 'Approve withdrawal'
            : action?.type === 'process'
              ? 'Move to processing'
              : action?.type === 'reject'
                ? 'Reject withdrawal'
                : 'Record payout'
        }
        footer={
          <>
            <Button onClick={() => setAction(null)}>Cancel</Button>
            <Button
              variant={action?.type === 'reject' ? 'danger' : 'primary'}
              loading={actionMutation.isPending}
              onClick={() => {
                if (action?.type === 'reject' && reason.trim().length < 5) {
                  toast.error('A rejection reason of at least 5 characters is required');
                  return;
                }
                actionMutation.mutate();
              }}
            >
              Confirm
            </Button>
          </>
        }
      >
        {action ? (
          <div className="space-y-3">
            <p className="text-[12px] text-slate-600">
              {action.row.memberName} · {money(action.row.amountPaise)} gross · {money(action.row.netAmountPaise)} net payout
            </p>
            {action.type === 'paid' ? (
              <FormField label="Bank UTR / transaction reference" hint="Required when real-money payouts are enabled">
                <TextInput value={utr} onChange={(event) => setUtr(event.target.value)} placeholder="UTR123456789" />
              </FormField>
            ) : null}
            <FormField label={action.type === 'reject' ? 'Rejection reason' : 'Note'} required={action.type === 'reject'}>
              <TextInput value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Internal note" />
            </FormField>
            {action.type === 'reject' ? (
              <p className="text-[11px] text-slate-500">Held funds return to the member's available balance.</p>
            ) : null}
          </div>
        ) : null}
      </Modal>

      <Modal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        title="Withdrawal settings"
        size="lg"
        footer={
          <>
            <Button onClick={() => setSettingsOpen(false)}>Cancel</Button>
            <Button variant="primary" loading={settingsMutation.isPending} onClick={() => settingsMutation.mutate()}>
              Save settings
            </Button>
          </>
        }
      >
        <div className="grid gap-3 md:grid-cols-2">
          <label className="flex items-center gap-2 text-[12px] text-slate-700 md:col-span-2">
            <input
              type="checkbox"
              checked={Boolean(settingsForm.withdrawalsEnabled)}
              onChange={(event) => setSettingsForm({ ...settingsForm, withdrawalsEnabled: event.target.checked })}
            />
            Withdrawals enabled
          </label>
          <FormField label="Minimum amount (₹)">
            <TextInput value={String(settingsForm.minAmountPaise ?? '')} onChange={(event) => setSettingsForm({ ...settingsForm, minAmountPaise: event.target.value })} />
          </FormField>
          <FormField label="Maximum amount (₹)">
            <TextInput value={String(settingsForm.maxAmountPaise ?? '')} onChange={(event) => setSettingsForm({ ...settingsForm, maxAmountPaise: event.target.value })} />
          </FormField>
          <FormField label="Daily limit (₹)" hint="0 disables the daily cap">
            <TextInput value={String(settingsForm.dailyLimitPaise ?? '')} onChange={(event) => setSettingsForm({ ...settingsForm, dailyLimitPaise: event.target.value })} />
          </FormField>
          <FormField label="Allowed days" hint="ISO days 1=Mon … 7=Sun">
            <TextInput value={String(settingsForm.allowedDays ?? '')} onChange={(event) => setSettingsForm({ ...settingsForm, allowedDays: event.target.value })} />
          </FormField>
          <FormField label="Fee type">
            <SelectField value={String(settingsForm.feeType ?? 'FIXED')} onChange={(event) => setSettingsForm({ ...settingsForm, feeType: event.target.value })}>
              <option value="FIXED">Fixed (₹)</option>
              <option value="PERCENTAGE">Percentage (%)</option>
            </SelectField>
          </FormField>
          <FormField label="Fee value">
            <TextInput value={String(settingsForm.feeValue ?? '')} onChange={(event) => setSettingsForm({ ...settingsForm, feeValue: event.target.value })} />
          </FormField>
          <FormField label="Deduction type">
            <SelectField value={String(settingsForm.deductionType ?? 'FIXED')} onChange={(event) => setSettingsForm({ ...settingsForm, deductionType: event.target.value })}>
              <option value="FIXED">Fixed (₹)</option>
              <option value="PERCENTAGE">Percentage (%)</option>
            </SelectField>
          </FormField>
          <FormField label="Deduction value">
            <TextInput value={String(settingsForm.deductionValue ?? '')} onChange={(event) => setSettingsForm({ ...settingsForm, deductionValue: event.target.value })} />
          </FormField>
          <label className="flex items-center gap-2 text-[12px] text-slate-700 md:col-span-2">
            <input
              type="checkbox"
              checked={Boolean(settingsForm.requireVerifiedBank)}
              onChange={(event) => setSettingsForm({ ...settingsForm, requireVerifiedBank: event.target.checked })}
            />
            Require a verified bank account
          </label>
          <FormField label="Processing instructions" className="md:col-span-2">
            <TextInput
              value={String(settingsForm.processingInstructions ?? '')}
              onChange={(event) => setSettingsForm({ ...settingsForm, processingInstructions: event.target.value })}
            />
          </FormField>
        </div>
      </Modal>
    </div>
  );
}

/* --------------------------------------------------------------- Banking */

export function AdminBankingPage() {
  const [status, setStatus] = useState('PENDING');
  const [page, setPage] = useState(1);
  const [rejectTarget, setRejectTarget] = useState<BankAccount | null>(null);
  const [reason, setReason] = useState('');
  const [revealed, setRevealed] = useState<{ accountNumber: string; bankName: string } | null>(null);
  const toast = useToast();
  const queryClient = useQueryClient();

  const listQuery = useQuery({
    queryKey: ['bank-accounts', status, page],
    queryFn: async () =>
      (
        await api.get<Paginated<BankAccount & { memberCode: string; memberName: string }>>('/banking/admin', {
          params: { page, limit: 20, status: status || undefined },
        })
      ).data,
  });

  const verifyMutation = useMutation({
    mutationFn: async (id: string) => (await api.post(`/banking/admin/${id}/verify`)).data,
    onSuccess: () => {
      toast.success('Bank account verified');
      void queryClient.invalidateQueries({ queryKey: ['bank-accounts'] });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const rejectMutation = useMutation({
    mutationFn: async () => (await api.post(`/banking/admin/${rejectTarget?.id}/reject`, { reason })).data,
    onSuccess: () => {
      toast.success('Bank account rejected');
      setRejectTarget(null);
      setReason('');
      void queryClient.invalidateQueries({ queryKey: ['bank-accounts'] });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const reveal = async (id: string) => {
    try {
      const response = await api.post(`/banking/admin/${id}/reveal`);
      setRevealed(response.data);
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  return (
    <div>
      <PageHeader title="Bank verification" description="Verify member bank accounts before payouts" />
      <Card>
        <FilterBar>
          <div>
            <label className="label">Verification status</label>
            <SelectField value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
              <option value="">All</option>
              <option value="PENDING">Pending</option>
              <option value="VERIFIED">Verified</option>
              <option value="REJECTED">Rejected</option>
              <option value="UNVERIFIED">Unverified</option>
            </SelectField>
          </div>
        </FilterBar>
        {listQuery.isLoading ? (
          <LoadingSkeleton rows={6} />
        ) : (
          <>
            <DataTable
              columns={[
                {
                  key: 'member',
                  header: 'Member',
                  render: (row) => (
                    <div>
                      <p className="font-medium text-slate-800">{row.memberName}</p>
                      <p className="text-[11px] text-slate-500">{row.memberCode}</p>
                    </div>
                  ),
                },
                {
                  key: 'bank',
                  header: 'Bank',
                  render: (row) => (
                    <div>
                      <p className="text-slate-700">{row.bankName}</p>
                      <p className="text-[11px] text-slate-500">{row.maskedAccountNumber} · {row.ifscCode}</p>
                    </div>
                  ),
                },
                { key: 'holder', header: 'Account holder', render: (row) => row.accountHolderName },
                { key: 'status', header: 'Status', render: (row) => <StatusBadge status={row.verificationStatus} /> },
                {
                  key: 'actions',
                  header: '',
                  align: 'right' as const,
                  render: (row) => (
                    <div className="flex justify-end gap-1">
                      <Button size="sm" onClick={() => void reveal(row.id)}>
                        <Eye className="h-3.5 w-3.5" /> Reveal
                      </Button>
                      {row.verificationStatus !== 'VERIFIED' ? (
                        <Button size="sm" variant="primary" loading={verifyMutation.isPending} onClick={() => verifyMutation.mutate(row.id)}>
                          <ShieldCheck className="h-3.5 w-3.5" /> Verify
                        </Button>
                      ) : null}
                      {row.verificationStatus !== 'REJECTED' ? (
                        <Button size="sm" variant="danger" onClick={() => setRejectTarget(row)}>
                          Reject
                        </Button>
                      ) : null}
                    </div>
                  ),
                },
              ]}
              rows={listQuery.data?.data ?? []}
              rowKey={(row) => row.id}
              emptyMessage="No bank accounts in this view"
            />
            {listQuery.data ? <Pagination meta={listQuery.data.meta} onPage={setPage} /> : null}
          </>
        )}
      </Card>

      <Modal open={Boolean(revealed)} onClose={() => setRevealed(null)} title="Full account number" footer={<Button onClick={() => setRevealed(null)}>Close</Button>}>
        <p className="text-[12px] text-slate-600">This reveal is recorded in the audit log.</p>
        <p className="mt-2 font-mono text-lg font-semibold text-slate-900">{revealed?.accountNumber}</p>
        <p className="text-[12px] text-slate-500">{revealed?.bankName}</p>
      </Modal>

      <ConfirmDialog
        open={Boolean(rejectTarget)}
        title="Reject bank account"
        message={
          <div className="space-y-2">
            <p>The member must update their bank details before requesting a withdrawal.</p>
            <FormField label="Reason" required>
              <TextInput value={reason} onChange={(event) => setReason(event.target.value)} />
            </FormField>
          </div>
        }
        confirmLabel="Reject"
        destructive
        loading={rejectMutation.isPending}
        onClose={() => setRejectTarget(null)}
        onConfirm={() => {
          if (reason.trim().length < 5) {
            toast.error('Enter a reason of at least 5 characters');
            return;
          }
          rejectMutation.mutate();
        }}
      />
    </div>
  );
}

export function AdminWalletSummaryCards() {
  const { data } = useQuery({
    queryKey: ['reports-wallets'],
    queryFn: async () => (await api.get('/reports/wallets')).data as { totals: Record<string, string> },
  });
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <StatCard label="Available" value={money(data?.totals.availablePaise)} icon={<Wallet className="h-4 w-4" />} />
      <StatCard label="Pending" value={money(data?.totals.pendingPaise)} icon={<RefreshCw className="h-4 w-4" />} />
      <StatCard label="Held" value={money(data?.totals.heldPaise)} icon={<ShieldCheck className="h-4 w-4" />} />
      <StatCard label="Withdrawn" value={money(data?.totals.totalWithdrawnPaise)} icon={<Banknote className="h-4 w-4" />} />
    </div>
  );
}
