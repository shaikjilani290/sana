import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { Eye, UserCog } from 'lucide-react';
import { api, errorMessage } from '../../lib/api';
import type { MemberRow, Paginated, UserStatus } from '../../types';
import {
  Button,
  Card,
  ConfirmDialog,
  CurrencyDisplay,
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
  KeyValue,
} from '../../components/ui';
import { useDebounced } from '../../hooks/useDebounced';
import { useToast } from '../../hooks/useToast';
import { dateTime, money } from '../../lib/format';

interface MemberDetail {
  id: string;
  memberCode: string;
  fullName: string;
  email: string;
  mobile: string;
  status: UserStatus;
  referralCode: string;
  referralLink: string;
  sponsor: { id: string; memberCode: string; fullName: string; status: string } | null;
  directReferrals: number;
  wallet: {
    pendingBalancePaise: string;
    availableBalancePaise: string;
    heldBalancePaise: string;
    totalCreditedPaise: string;
    totalWithdrawnPaise: string;
    totalReversedPaise: string;
  } | null;
  bank: { bankName: string; maskedAccountNumber: string; ifscCode: string; verificationStatus: string } | null;
  memberships: {
    id: string;
    planName: string | null;
    planVersion: number | null;
    status: string;
    activatedAt: string | null;
    position: { nodeId: string; position: number; depth: number } | null;
  }[];
  createdAt: string;
  activatedAt: string | null;
  lastLoginAt: string | null;
}

export function AdminMembersPage() {
  const [params] = useSearchParams();
  const [status, setStatus] = useState<string>(params.get('status') ?? '');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string | null>(null);
  const [statusTarget, setStatusTarget] = useState<{ member: MemberRow; next: UserStatus } | null>(null);
  const [reason, setReason] = useState('');
  const debouncedSearch = useDebounced(search);
  const toast = useToast();
  const queryClient = useQueryClient();

  const listQuery = useQuery({
    queryKey: ['members', page, status, debouncedSearch],
    queryFn: async () =>
      (
        await api.get<Paginated<MemberRow>>('/members', {
          params: { page, limit: 20, status: status || undefined, search: debouncedSearch || undefined },
        })
      ).data,
  });

  const detailQuery = useQuery({
    queryKey: ['member', selected],
    queryFn: async () => (await api.get<MemberDetail>(`/members/${selected}`)).data,
    enabled: Boolean(selected),
  });

  const statusMutation = useMutation({
    mutationFn: async (payload: { id: string; status: UserStatus; reason?: string }) =>
      (await api.patch(`/members/${payload.id}/status`, { status: payload.status, reason: payload.reason })).data,
    onSuccess: () => {
      toast.success('Member status updated');
      setStatusTarget(null);
      setReason('');
      void queryClient.invalidateQueries({ queryKey: ['members'] });
      void queryClient.invalidateQueries({ queryKey: ['member'] });
    },
    onError: (error) => toast.error(errorMessage(error)),
  });

  const columns = [
    {
      key: 'member',
      header: 'Member',
      render: (row: MemberRow) => (
        <div>
          <p className="font-medium text-slate-800">{row.fullName}</p>
          <p className="text-[11px] text-slate-500">{row.memberCode}</p>
        </div>
      ),
    },
    {
      key: 'contact',
      header: 'Contact',
      render: (row: MemberRow) => (
        <div>
          <p className="text-slate-700">{row.email}</p>
          <p className="text-[11px] text-slate-500">{row.mobile}</p>
        </div>
      ),
    },
    {
      key: 'sponsor',
      header: 'Sponsor',
      render: (row: MemberRow) => (
        <div>
          <p className="text-slate-700">{row.sponsorName ?? '—'}</p>
          <p className="text-[11px] text-slate-500">{row.sponsorCode ?? ''}</p>
        </div>
      ),
    },
    { key: 'plans', header: 'Active plans', align: 'right' as const, render: (row: MemberRow) => row.activePlans },
    {
      key: 'balance',
      header: 'Available',
      align: 'right' as const,
      render: (row: MemberRow) => <CurrencyDisplay value={row.availableBalancePaise} />,
    },
    { key: 'status', header: 'Status', render: (row: MemberRow) => <StatusBadge status={row.status} /> },
    {
      key: 'created',
      header: 'Registered',
      render: (row: MemberRow) => <span className="text-[11px] text-slate-500">{dateTime(row.createdAt)}</span>,
    },
    {
      key: 'actions',
      header: '',
      align: 'right' as const,
      render: (row: MemberRow) => (
        <div className="flex justify-end gap-1">
          <Button size="sm" onClick={() => setSelected(row.id)}>
            <Eye className="h-3.5 w-3.5" /> View
          </Button>
          <Button
            size="sm"
            onClick={() =>
              setStatusTarget({ member: row, next: row.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE' })
            }
          >
            <UserCog className="h-3.5 w-3.5" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Members"
        description="Registered members, sponsors and account status"
        actions={
          <Link to="/register" className="btn-secondary" target="_blank">
            Open registration form
          </Link>
        }
      />

      <Card>
        <FilterBar>
          <div className="w-64">
            <SearchInput value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder="Name, code, email, mobile" />
          </div>
          <div>
            <label className="label">Status</label>
            <SelectField
              value={status}
              onChange={(event) => {
                setStatus(event.target.value);
                setPage(1);
              }}
            >
              <option value="">All statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
              <option value="SUSPENDED">Suspended</option>
              <option value="BLOCKED">Blocked</option>
            </SelectField>
          </div>
        </FilterBar>

        {listQuery.isLoading ? (
          <LoadingSkeleton rows={8} />
        ) : listQuery.isError ? (
          <EmptyState message="Could not load members" />
        ) : (
          <>
            <DataTable
              columns={columns}
              rows={listQuery.data?.data ?? []}
              rowKey={(row) => row.id}
              emptyMessage="No members match these filters"
            />
            {listQuery.data ? (
              <Pagination meta={listQuery.data.meta} onPage={setPage} />
            ) : null}
          </>
        )}
      </Card>

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={detailQuery.data ? `${detailQuery.data.fullName} · ${detailQuery.data.memberCode}` : 'Member detail'}
        size="lg"
        footer={<Button onClick={() => setSelected(null)}>Close</Button>}
      >
        {detailQuery.isLoading ? (
          <LoadingSkeleton rows={6} />
        ) : detailQuery.data ? (
          <div className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Profile</p>
                <KeyValue
                  items={[
                    { label: 'Status', value: <StatusBadge status={detailQuery.data.status} /> },
                    { label: 'Email', value: detailQuery.data.email },
                    { label: 'Mobile', value: detailQuery.data.mobile },
                    { label: 'Sponsor', value: detailQuery.data.sponsor ? `${detailQuery.data.sponsor.fullName} (${detailQuery.data.sponsor.memberCode})` : '—' },
                    { label: 'Direct referrals', value: detailQuery.data.directReferrals },
                    { label: 'Registered', value: dateTime(detailQuery.data.createdAt) },
                    { label: 'Activated', value: dateTime(detailQuery.data.activatedAt) },
                    { label: 'Last login', value: dateTime(detailQuery.data.lastLoginAt) },
                  ]}
                />
              </div>
              <div>
                <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Wallet</p>
                <KeyValue
                  items={[
                    { label: 'Available', value: money(detailQuery.data.wallet?.availableBalancePaise) },
                    { label: 'Pending', value: money(detailQuery.data.wallet?.pendingBalancePaise) },
                    { label: 'Held', value: money(detailQuery.data.wallet?.heldBalancePaise) },
                    { label: 'Total credited', value: money(detailQuery.data.wallet?.totalCreditedPaise) },
                    { label: 'Total withdrawn', value: money(detailQuery.data.wallet?.totalWithdrawnPaise) },
                    { label: 'Reversed', value: money(detailQuery.data.wallet?.totalReversedPaise) },
                  ]}
                />
                <p className="mb-1 mt-3 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Bank</p>
                {detailQuery.data.bank ? (
                  <KeyValue
                    items={[
                      { label: 'Bank', value: detailQuery.data.bank.bankName },
                      { label: 'Account', value: detailQuery.data.bank.maskedAccountNumber },
                      { label: 'IFSC', value: detailQuery.data.bank.ifscCode },
                      { label: 'Verification', value: <StatusBadge status={detailQuery.data.bank.verificationStatus} /> },
                    ]}
                  />
                ) : (
                  <p className="text-[12px] text-slate-500">No bank account on file</p>
                )}
              </div>
            </div>

            <div>
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Plan memberships</p>
              {detailQuery.data.memberships.length === 0 ? (
                <p className="text-[12px] text-slate-500">No plan memberships</p>
              ) : (
                <table className="table">
                  <thead>
                    <tr>
                      <th>Plan</th>
                      <th>Version</th>
                      <th>Position</th>
                      <th>Status</th>
                      <th>Activated</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detailQuery.data.memberships.map((membership) => (
                      <tr key={membership.id}>
                        <td>{membership.planName}</td>
                        <td>v{membership.planVersion}</td>
                        <td>{membership.position ? `L${membership.position.depth} · P${membership.position.position}` : '—'}</td>
                        <td><StatusBadge status={membership.status} /></td>
                        <td className="text-[11px] text-slate-500">{dateTime(membership.activatedAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
              {(['ACTIVE', 'INACTIVE', 'SUSPENDED', 'BLOCKED'] as UserStatus[])
                .filter((next) => next !== detailQuery.data!.status)
                .map((next) => (
                  <Button
                    key={next}
                    size="sm"
                    variant={next === 'BLOCKED' || next === 'SUSPENDED' ? 'danger' : 'secondary'}
                    onClick={() => {
                      const member = listQuery.data?.data.find((row) => row.id === detailQuery.data!.id);
                      if (member) setStatusTarget({ member, next });
                    }}
                  >
                    Set {next.toLowerCase()}
                  </Button>
                ))}
            </div>
          </div>
        ) : (
          <EmptyState message="Member not found" />
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(statusTarget)}
        title="Change member status"
        message={
          <div className="space-y-2">
            <p>
              Set <strong>{statusTarget?.member.fullName}</strong> ({statusTarget?.member.memberCode}) to{' '}
              <strong>{statusTarget?.next}</strong>?
            </p>
            <FormField label="Reason (recorded in the audit log)">
              <TextInput value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Optional reason" />
            </FormField>
          </div>
        }
        confirmLabel="Update status"
        destructive={statusTarget?.next === 'BLOCKED' || statusTarget?.next === 'SUSPENDED'}
        loading={statusMutation.isPending}
        onClose={() => setStatusTarget(null)}
        onConfirm={() => {
          if (!statusTarget) return;
          statusMutation.mutate({ id: statusTarget.member.id, status: statusTarget.next, reason: reason || undefined });
        }}
      />
    </div>
  );
}
