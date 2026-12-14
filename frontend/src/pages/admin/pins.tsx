import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Ban, Download, KeyRound, Plus, Send } from 'lucide-react';
import { api, errorMessage } from '../../lib/api';
import type { EpinRow, Paginated } from '../../types';
import {
  Button,
  Card,
  ConfirmDialog,
  CopyButton,
  DataTable,
  EmptyState,
  FilterBar,
  FormField,
  LoadingSkeleton,
  Modal,
  PageHeader,
  Pagination,
  SearchInput,
  SelectField,
  StatusBadge,
  Tabs,
  TextInput,
} from '../../components/ui';
import { MemberPicker, PlanVersionPicker } from '../../components/pickers';
import { useDebounced } from '../../hooks/useDebounced';
import { useToast } from '../../hooks/useToast';
import { dateTime } from '../../lib/format';

interface GeneratedPin {
  id: string;
  reference: string;
  pin: string;
}

const TABS = [
  { key: '', label: 'All PINs' },
  { key: 'UNUSED', label: 'Available' },
  { key: 'ASSIGNED', label: 'Assigned' },
  { key: 'USED', label: 'Used' },
  { key: 'REVOKED', label: 'Revoked' },
  { key: 'EXPIRED', label: 'Expired' },
];

export function AdminPinsPage() {
  const [tab, setTab] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [assignTarget, setAssignTarget] = useState<EpinRow | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<EpinRow | null>(null);
  const [revokeReason, setRevokeReason] = useState('');
  const [generated, setGenerated] = useState<{ pins: GeneratedPin[]; batch: string } | null>(null);
  const [revealedPins, setRevealedPins] = useState<Record<string, string>>({});
  const [revealingId, setRevealingId] = useState<string | null>(null);
  const [form, setForm] = useState({ planVersionId: '', quantity: '10', expiresAt: '', assignToUserId: '', note: '' });
  const [assignTo, setAssignTo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const debounced = useDebounced(search);
  const toast = useToast();
  const queryClient = useQueryClient();

  const listQuery = useQuery({
    queryKey: ['pins', tab, page, debounced],
    queryFn: async () =>
      (
        await api.get<Paginated<EpinRow>>('/pins', {
          params: { page, limit: 20, status: tab || undefined, search: debounced || undefined },
        })
      ).data,
  });

  const countsQuery = useQuery({
    queryKey: ['pin-counts'],
    queryFn: async () => (await api.get('/pins/counts')).data as { available: number; assigned: number; used: number; revoked: number; total: number },
  });

  const generateMutation = useMutation({
    mutationFn: async () =>
      (
        await api.post('/pins/generate', {
          planVersionId: form.planVersionId,
          quantity: Number(form.quantity),
          expiresAt: form.expiresAt ? new Date(form.expiresAt).toISOString() : undefined,
          assignToUserId: form.assignToUserId || undefined,
          note: form.note || undefined,
        })
      ).data as { pins: GeneratedPin[]; batchReference: string },
    onSuccess: (result) => {
      setGenerated({ pins: result.pins, batch: result.batchReference });
      setGenerateOpen(false);
      toast.success(`${result.pins.length} PIN(s) generated`);
      void queryClient.invalidateQueries({ queryKey: ['pins'] });
      void queryClient.invalidateQueries({ queryKey: ['pin-counts'] });
    },
    onError: (err) => setError(errorMessage(err)),
  });

  const assignMutation = useMutation({
    mutationFn: async () => (await api.post('/pins/assign', { epinId: assignTarget?.id, toUserId: assignTo })).data,
    onSuccess: () => {
      toast.success('PIN assigned');
      setAssignTarget(null);
      setAssignTo('');
      void queryClient.invalidateQueries({ queryKey: ['pins'] });
      void queryClient.invalidateQueries({ queryKey: ['pin-counts'] });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  /** Fetch the raw PIN so it can be displayed and copied from the list. */
  const toggleReveal = async (row: EpinRow) => {
    if (revealedPins[row.id]) {
      setRevealedPins((prev) => {
        const next = { ...prev };
        delete next[row.id];
        return next;
      });
      return;
    }
    setRevealingId(row.id);
    try {
      const { data } = await api.get<{ id: string; reference: string; pin: string }>(`/pins/${row.id}/reveal`);
      setRevealedPins((prev) => ({ ...prev, [row.id]: data.pin }));
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setRevealingId(null);
    }
  };

  const revokeMutation = useMutation({
    mutationFn: async () => (await api.post('/pins/revoke', { epinId: revokeTarget?.id, reason: revokeReason })).data,
    onSuccess: () => {
      toast.success('PIN revoked');
      setRevokeTarget(null);
      setRevokeReason('');
      void queryClient.invalidateQueries({ queryKey: ['pins'] });
      void queryClient.invalidateQueries({ queryKey: ['pin-counts'] });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const columns = [
    {
      key: 'reference',
      header: 'PIN reference',
      render: (row: EpinRow) => {
        const pin = revealedPins[row.id];
        return (
          <div>
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="font-mono text-[12px] font-medium text-slate-800">{row.reference}</p>
              <Button
                size="sm"
                variant="ghost"
                disabled={revealingId === row.id}
                onClick={() => void toggleReveal(row)}
              >
                {revealingId === row.id ? '…' : pin ? 'Hide' : 'Show PIN'}
              </Button>
            </div>
            {pin ? (
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <p className="cursor-text select-all font-mono text-[12px] font-semibold text-slate-900">{pin}</p>
                <CopyButton value={pin} label="Copy" />
              </div>
            ) : (
              <p className="text-[11px] text-slate-500">•••• {row.pinLast4}</p>
            )}
          </div>
        );
      },
    },
    {
      key: 'plan',
      header: 'Plan version',
      render: (row: EpinRow) => (
        <div>
          <p className="text-slate-700">{row.planName}</p>
          <p className="text-[11px] text-slate-500">v{row.planVersion}</p>
        </div>
      ),
    },
    { key: 'status', header: 'Status', render: (row: EpinRow) => <StatusBadge status={row.status} /> },
    {
      key: 'assigned',
      header: 'Assigned to',
      render: (row: EpinRow) =>
        row.assignedToName ? (
          <div>
            <p className="text-slate-700">{row.assignedToName}</p>
            <p className="text-[11px] text-slate-500">{row.assignedToCode}</p>
          </div>
        ) : (
          <span className="text-slate-400">Unassigned</span>
        ),
    },
    {
      key: 'used',
      header: 'Used by',
      render: (row: EpinRow) =>
        row.usedByName ? (
          <div>
            <p className="text-slate-700">{row.usedByName}</p>
            <p className="text-[11px] text-slate-500">{dateTime(row.usedAt)}</p>
          </div>
        ) : (
          <span className="text-slate-400">—</span>
        ),
    },
    {
      key: 'expires',
      header: 'Expires',
      render: (row: EpinRow) => <span className="text-[11px] text-slate-500">{dateTime(row.expiresAt)}</span>,
    },
    {
      key: 'actions',
      header: '',
      align: 'right' as const,
      render: (row: EpinRow) => (
        <div className="flex justify-end gap-1">
          {row.status !== 'USED' && row.status !== 'REVOKED' ? (
            <>
              <Button size="sm" onClick={() => { setAssignTarget(row); setAssignTo(row.assignedToUserId ?? ''); }}>
                <Send className="h-3.5 w-3.5" /> Assign
              </Button>
              <Button size="sm" variant="danger" onClick={() => setRevokeTarget(row)}>
                <Ban className="h-3.5 w-3.5" />
              </Button>
            </>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="E-PIN management"
        description="Cryptographically secure activation PINs. Reveal and copy a PIN any time with Show PIN."
        actions={
          <>
            <a href="/api/v1/pins/export" className="btn-secondary" target="_blank" rel="noreferrer">
              <Download className="h-3.5 w-3.5" /> Export metadata
            </a>
            <Button variant="primary" onClick={() => { setError(null); setGenerateOpen(true); }}>
              <Plus className="h-3.5 w-3.5" /> Generate PINs
            </Button>
          </>
        }
      />

      <div className="mb-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Card className="px-4 py-3">
          <p className="text-[11px] uppercase tracking-wide text-slate-500">Available</p>
          <p className="text-xl font-semibold text-slate-900">{countsQuery.data?.available ?? 0}</p>
        </Card>
        <Card className="px-4 py-3">
          <p className="text-[11px] uppercase tracking-wide text-slate-500">Assigned</p>
          <p className="text-xl font-semibold text-slate-900">{countsQuery.data?.assigned ?? 0}</p>
        </Card>
        <Card className="px-4 py-3">
          <p className="text-[11px] uppercase tracking-wide text-slate-500">Used</p>
          <p className="text-xl font-semibold text-slate-900">{countsQuery.data?.used ?? 0}</p>
        </Card>
        <Card className="px-4 py-3">
          <p className="text-[11px] uppercase tracking-wide text-slate-500">Revoked</p>
          <p className="text-xl font-semibold text-slate-900">{countsQuery.data?.revoked ?? 0}</p>
        </Card>
      </div>

      <Card>
        <Tabs tabs={TABS} active={tab} onChange={(key) => { setTab(key); setPage(1); }} />
        <FilterBar>
          <div className="w-72">
            <SearchInput value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder="PIN reference, last 4, member" />
          </div>
        </FilterBar>
        {listQuery.isLoading ? (
          <LoadingSkeleton rows={8} />
        ) : (
          <>
            <DataTable columns={columns} rows={listQuery.data?.data ?? []} rowKey={(row) => row.id} emptyMessage="No PINs in this view" />
            {listQuery.data ? <Pagination meta={listQuery.data.meta} onPage={setPage} /> : null}
          </>
        )}
      </Card>

      <Modal
        open={generateOpen}
        onClose={() => setGenerateOpen(false)}
        title="Generate activation PINs"
        footer={
          <>
            <Button onClick={() => setGenerateOpen(false)}>Cancel</Button>
            <Button
              variant="primary"
              loading={generateMutation.isPending}
              onClick={() => {
                setError(null);
                if (!form.planVersionId) {
                  setError('Select a published plan version');
                  return;
                }
                generateMutation.mutate();
              }}
            >
              <KeyRound className="h-3.5 w-3.5" /> Generate
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <FormField label="Plan version" required>
            <PlanVersionPicker value={form.planVersionId} onChange={(value) => setForm({ ...form, planVersionId: value })} />
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Quantity" required hint="1 to 100 per batch">
              <TextInput
                type="number"
                min={1}
                max={100}
                value={form.quantity}
                onChange={(event) => setForm({ ...form, quantity: event.target.value })}
              />
            </FormField>
            <FormField label="Expiry date" hint="Defaults to platform validity">
              <TextInput type="date" value={form.expiresAt} onChange={(event) => setForm({ ...form, expiresAt: event.target.value })} />
            </FormField>
          </div>
          <FormField label="Assign to member (optional)">
            <MemberPicker value={form.assignToUserId} onChange={(value) => setForm({ ...form, assignToUserId: value })} />
          </FormField>
          <FormField label="Note">
            <TextInput value={form.note} onChange={(event) => setForm({ ...form, note: event.target.value })} placeholder="Batch note" />
          </FormField>
          {error ? <p className="text-[12px] text-red-600">{error}</p> : null}
        </div>
      </Modal>

      <Modal
        open={Boolean(generated)}
        onClose={() => setGenerated(null)}
        title="PINs issued"
        size="lg"
        footer={
          <>
            <CopyButton
              value={(generated?.pins ?? []).map((pin) => `${pin.reference}  ${pin.pin}`).join('\n')}
              label="Copy all"
            />
            <Button variant="primary" onClick={() => setGenerated(null)}>
              Done
            </Button>
          </>
        }
      >
        <div className="mb-2 flex items-start gap-1.5 rounded border border-amber-200 bg-amber-50 px-2 py-1.5 text-[12px] text-amber-800">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>Copy these PINs now, or reveal them later from the list with Show PIN.</span>
        </div>
        <p className="mb-2 text-[11px] text-slate-500">Batch {generated?.batch}</p>
        <div className="max-h-72 overflow-y-auto rounded border border-slate-200">
          <table className="table">
            <thead>
              <tr>
                <th>Reference</th>
                <th>PIN</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {(generated?.pins ?? []).map((pin) => (
                <tr key={pin.id}>
                  <td className="font-mono text-[11px]">{pin.reference}</td>
                  <td className="cursor-text select-all font-mono text-[12px] font-medium" title="Click to select this PIN">
                    {pin.pin}
                  </td>
                  <td className="text-right">
                    <CopyButton value={pin.pin} label="Copy" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Modal>

      <Modal
        open={Boolean(assignTarget)}
        onClose={() => setAssignTarget(null)}
        title={`Assign PIN ${assignTarget?.reference ?? ''}`}
        footer={
          <>
            <Button onClick={() => setAssignTarget(null)}>Cancel</Button>
            <Button
              variant="primary"
              loading={assignMutation.isPending}
              disabled={!assignTo}
              onClick={() => assignMutation.mutate()}
            >
              Assign PIN
            </Button>
          </>
        }
      >
        <FormField label="Member" required>
          <MemberPicker value={assignTo} onChange={setAssignTo} />
        </FormField>
        <p className="mt-2 text-[11px] text-slate-500">
          The member can redeem this PIN for {assignTarget?.planName} v{assignTarget?.planVersion}.
        </p>
      </Modal>

      <ConfirmDialog
        open={Boolean(revokeTarget)}
        title="Revoke PIN"
        message={
          <div className="space-y-2">
            <p>Revoke {revokeTarget?.reference}? The member will not be able to activate with it.</p>
            <FormField label="Reason" required>
              <TextInput value={revokeReason} onChange={(event) => setRevokeReason(event.target.value)} placeholder="Reason for revocation" />
            </FormField>
          </div>
        }
        confirmLabel="Revoke PIN"
        destructive
        loading={revokeMutation.isPending}
        onClose={() => setRevokeTarget(null)}
        onConfirm={() => {
          if (revokeReason.trim().length < 5) {
            toast.error('Enter a reason of at least 5 characters');
            return;
          }
          revokeMutation.mutate();
        }}
      />
    </div>
  );
}
