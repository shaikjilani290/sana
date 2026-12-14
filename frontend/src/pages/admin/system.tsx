import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, FileText, ShieldCheck } from 'lucide-react';
import { api, errorMessage } from '../../lib/api';
import type { Paginated } from '../../types';
import {
  Button,
  Card,
  CardHeader,
  CurrencyDisplay,
  DataTable,
  FormField,
  KeyValue,
  LoadingSkeleton,
  PageHeader,
  Pagination,
  SearchInput,
  SelectField,
  StatCard,
  StatusBadge,
  TextInput,
} from '../../components/ui';
import { AdminWalletSummaryCards } from './finance';
import { useToast } from '../../hooks/useToast';
import { useDebounced } from '../../hooks/useDebounced';
import { dateTime, money } from '../../lib/format';

/* ---------------------------------------------------------------- Reports */

interface Overview {
  members: Record<string, { status: string; count: string }>;
  wallets: { available: string; pending: string; held: string; withdrawn: string };
  plans: { id: string; name: string; code: string; status: string; members: string }[];
  commissions: Record<string, { status: string; count: string; total: string }>;
  withdrawals: Record<string, { status: string; count: string; total: string }>;
  sales: Record<string, { status: string; count: string; gross: string; eligible: string }>;
}

export function AdminReportsPage() {
  const [type, setType] = useState<'members' | 'commissions' | 'withdrawals' | 'pins' | 'sales'>('members');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['reports-overview'],
    queryFn: async () => (await api.get<Overview>('/reports/overview')).data,
  });

  const download = async (format: 'csv' | 'json') => {
    const params = new URLSearchParams({ type, format });
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    const response = await api.get(`/reports/export?${params.toString()}`, { responseType: 'blob' });
    const blob = new Blob([response.data as BlobPart], {
      type: format === 'csv' ? 'text/csv' : 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${type}-report.${format}`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div>
      <PageHeader title="Reports" description="Operational and financial exports from live data" />
      <div className="mb-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Members" value={Object.values(data?.members ?? {}).reduce((sum, row) => sum + Number(row.count), 0)} />
        <StatCard label="Verified sales" value={data?.sales.VERIFIED?.count ?? 0} hint={money(data?.sales.VERIFIED?.eligible)} />
        <StatCard label="Commissions" value={Object.values(data?.commissions ?? {}).reduce((sum, row) => sum + Number(row.count), 0)} hint={money(data?.commissions.AVAILABLE?.total)} />
        <StatCard label="Withdrawals paid" value={data?.withdrawals.PAID?.count ?? 0} hint={money(data?.withdrawals.PAID?.total)} />
      </div>

      <div className="mb-3">
        <AdminWalletSummaryCards />
      </div>

      <Card>
        <CardHeader title="Export report" subtitle="CSV and JSON exports respect the selected date range" />
        <div className="card-body grid gap-3 md:grid-cols-4">
          <FormField label="Report">
            <SelectField value={type} onChange={(event) => setType(event.target.value as typeof type)}>
              <option value="members">Members</option>
              <option value="commissions">Commissions</option>
              <option value="withdrawals">Withdrawals</option>
              <option value="pins">PINs</option>
              <option value="sales">Sales</option>
            </SelectField>
          </FormField>
          <FormField label="From">
            <TextInput type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
          </FormField>
          <FormField label="To">
            <TextInput type="date" value={to} onChange={(event) => setTo(event.target.value)} />
          </FormField>
          <div className="flex items-end gap-2">
            <Button onClick={() => void download('csv')}>
              <Download className="h-3.5 w-3.5" /> CSV
            </Button>
            <Button onClick={() => void download('json')}>
              <FileText className="h-3.5 w-3.5" /> JSON
            </Button>
          </div>
        </div>
      </Card>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Card>
          <CardHeader title="Commission status" />
          <div className="card-body">
            {isLoading ? (
              <LoadingSkeleton rows={4} />
            ) : (
              <KeyValue
                items={Object.values(data?.commissions ?? {}).map((row) => ({
                  label: row.status,
                  value: `${row.count} · ${money(row.total)}`,
                }))}
              />
            )}
          </div>
        </Card>
        <Card>
          <CardHeader title="Withdrawal status" />
          <div className="card-body">
            {isLoading ? (
              <LoadingSkeleton rows={4} />
            ) : (
              <KeyValue
                items={Object.values(data?.withdrawals ?? {}).map((row) => ({
                  label: row.status,
                  value: `${row.count} · ${money(row.total)}`,
                }))}
              />
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Audit */

interface AuditRow {
  id: string;
  action: string;
  actorUserId: string | null;
  actorRole: string | null;
  entityType: string | null;
  entityId: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export function AdminAuditPage() {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const debounced = useDebounced(search);

  const { data, isLoading } = useQuery({
    queryKey: ['audit', page, debounced],
    queryFn: async () =>
      (await api.get<Paginated<AuditRow>>('/audit-logs', { params: { page, limit: 25, search: debounced || undefined } })).data,
  });

  return (
    <div>
      <PageHeader title="Audit logs" description="Immutable record of administrative and financial actions" />
      <Card>
        <div className="border-b border-slate-200 px-3 py-2">
          <div className="w-72">
            <SearchInput value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder="Action, entity or ID" />
          </div>
        </div>
        {isLoading ? (
          <LoadingSkeleton rows={8} />
        ) : (
          <>
            <DataTable
              columns={[
                { key: 'action', header: 'Action', render: (row: AuditRow) => <span className="font-mono text-[11px] text-slate-800">{row.action}</span> },
                {
                  key: 'entity',
                  header: 'Entity',
                  render: (row: AuditRow) => (
                    <span className="text-[11px] text-slate-600">
                      {row.entityType ?? '—'} {row.entityId ? `#${row.entityId}` : ''}
                    </span>
                  ),
                },
                {
                  key: 'actor',
                  header: 'Actor',
                  render: (row: AuditRow) => (
                    <span className="text-[11px] text-slate-600">
                      {row.actorRole ?? 'system'} {row.actorUserId ? `#${row.actorUserId}` : ''}
                    </span>
                  ),
                },
                {
                  key: 'metadata',
                  header: 'Metadata',
                  render: (row: AuditRow) => (
                    <span className="line-clamp-2 max-w-md font-mono text-[10px] text-slate-500">
                      {row.metadata ? JSON.stringify(row.metadata) : '—'}
                    </span>
                  ),
                },
                { key: 'created', header: 'When', render: (row: AuditRow) => <span className="text-[11px] text-slate-500">{dateTime(row.createdAt)}</span> },
              ]}
              rows={data?.data ?? []}
              rowKey={(row) => row.id}
              emptyMessage="No audit entries"
            />
            {data ? <Pagination meta={data.meta} onPage={setPage} /> : null}
          </>
        )}
      </Card>
    </div>
  );
}

/* --------------------------------------------------------------- Settings */

interface SystemSettings {
  platformName: string;
  settlementPeriodDays: number;
  realMoneyPayoutsEnabled: boolean;
  pinDefaultValidityDays: number;
  supportEmail: string;
}

export function AdminSettingsPage() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<SystemSettings | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['system-settings'],
    queryFn: async () => {
      const response = await api.get<SystemSettings>('/settings');
      setForm((current) => current ?? response.data);
      return response.data;
    },
  });

  const mutation = useMutation({
    mutationFn: async () => (await api.patch('/settings', form)).data,
    onSuccess: () => {
      toast.success('Settings saved');
      void queryClient.invalidateQueries({ queryKey: ['system-settings'] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  return (
    <div>
      <PageHeader title="Settings" description="Platform policy and feature flags" />
      <div className="grid gap-3 lg:grid-cols-2">
        <Card>
          <CardHeader title="Platform settings" />
          <div className="card-body space-y-3">
            {isLoading || !form ? (
              <LoadingSkeleton rows={5} />
            ) : (
              <>
                <FormField label="Platform name">
                  <TextInput value={form.platformName} onChange={(event) => setForm({ ...form, platformName: event.target.value })} />
                </FormField>
                <FormField label="Support email">
                  <TextInput value={form.supportEmail} onChange={(event) => setForm({ ...form, supportEmail: event.target.value })} />
                </FormField>
                <div className="grid grid-cols-2 gap-3">
                  <FormField label="Settlement period (days)" hint="Pending commission becomes withdrawable after this period">
                    <TextInput
                      type="number"
                      min={0}
                      max={90}
                      value={form.settlementPeriodDays}
                      onChange={(event) => setForm({ ...form, settlementPeriodDays: Number(event.target.value) })}
                    />
                  </FormField>
                  <FormField label="PIN validity (days)">
                    <TextInput
                      type="number"
                      min={1}
                      max={3650}
                      value={form.pinDefaultValidityDays}
                      onChange={(event) => setForm({ ...form, pinDefaultValidityDays: Number(event.target.value) })}
                    />
                  </FormField>
                </div>
                <label className="flex items-start gap-2 rounded border border-amber-200 bg-amber-50 px-2 py-1.5 text-[12px] text-amber-800">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={form.realMoneyPayoutsEnabled}
                    onChange={(event) => setForm({ ...form, realMoneyPayoutsEnabled: event.target.checked })}
                  />
                  <span>
                    Enable real-money payouts. Keep this off until legal, accounting and security reviews are complete.
                  </span>
                </label>
                <Button variant="primary" loading={mutation.isPending} onClick={() => mutation.mutate()}>
                  Save settings
                </Button>
              </>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader title="Notes" />
          <div className="card-body space-y-2 text-[12px] text-slate-600">
            <p className="flex items-start gap-1.5">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
              Withdrawal charges and statutory deductions are configured in Withdrawal management, never hardcoded.
            </p>
            <p>
              Plan structure is immutable once published. Use "New version" on a plan to change width, height or level income.
            </p>
            <p>Financial values are stored as integer paise in MySQL BIGINT columns.</p>
            <p>
              Current data source: <span className="font-mono text-[11px]">{data ? 'MySQL' : '—'}</span>
            </p>
          </div>
        </Card>
      </div>
      <div className="mt-3">
        <Card>
          <CardHeader title="Diagnostics" />
          <div className="card-body">
            <KeyValue
              items={[
                { label: 'API base URL', value: import.meta.env.VITE_API_BASE_URL || '/api/v1 (proxied)' },
                { label: 'Health endpoint', value: '/health' },
                { label: 'Swagger docs', value: '/api/docs' },
                { label: 'Status', value: <StatusBadge status="ACTIVE" /> },
              ]}
            />
          </div>
        </Card>
      </div>
    </div>
  );
}
