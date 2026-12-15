import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { Network, Search, Users } from 'lucide-react';
import { api } from '../../lib/api';
import type { MemberRow, Paginated, PublishedVersion } from '../../types';
import { MatrixTree } from '../../components/MatrixTree';
import {
  Button,
  Card,
  CardHeader,
  DataTable,
  EmptyState,
  FormField,
  LoadingSkeleton,
  PageHeader,
  Pagination,
  SearchInput,
  SelectField,
  StatusBadge,
} from '../../components/ui';
import { useDebounced } from '../../hooks/useDebounced';
import { dateTime } from '../../lib/format';

export function AdminMatrixPage() {
  const [params, setParams] = useSearchParams();
  const [versionId, setVersionId] = useState(params.get('versionId') ?? '');
  const [memberSearch, setMemberSearch] = useState('');
  const [rootNodeId, setRootNodeId] = useState<string | null>(null);
  const [jumpMember, setJumpMember] = useState<MemberRow | null>(null);
  const [jumpError, setJumpError] = useState<string | null>(null);
  const debounced = useDebounced(memberSearch);

  const versionsQuery = useQuery({
    queryKey: ['published-versions'],
    queryFn: async () => (await api.get<{ data: PublishedVersion[] }>('/plans/published-versions')).data,
  });

  const membersQuery = useQuery({
    queryKey: ['matrix-member-search', debounced],
    queryFn: async () =>
      (
        await api.get<Paginated<MemberRow>>('/members', {
          params: { page: 1, limit: 6, search: debounced || undefined },
        })
      ).data,
    enabled: debounced.length >= 2,
  });

  const jump = async (member: MemberRow) => {
    setJumpError(null);
    if (!versionId) {
      setJumpError('Select a plan version first');
      return;
    }
    try {
      const detail = await api.get(`/members/${member.id}`);
      const membership = (detail.data.memberships as { planVersionId: string; position: { nodeId: string } | null }[]).find(
        (item) => item.planVersionId === versionId,
      );
      if (!membership || !membership.position) {
        setJumpError(`${member.fullName} has no position in this plan version`);
        return;
      }
      setRootNodeId(membership.position.nodeId);
      setJumpMember(member);
      setMemberSearch('');
    } catch {
      setJumpError('Could not load the member position');
    }
  };

  const activeVersion = versionsQuery.data?.data.find((version) => version.id === versionId);

  return (
    <div>
      <PageHeader
        title="Matrix tree"
        description="Placement hierarchy per plan version. Branches load on demand."
        breadcrumbs={[{ label: 'Network' }, { label: 'Matrix tree' }]}
      />

      <Card className="mb-3">
        <div className="grid gap-3 p-3 md:grid-cols-3">
          <FormField label="Plan version">
            <SelectField
              value={versionId}
              onChange={(event) => {
                setVersionId(event.target.value);
                setRootNodeId(null);
                setJumpMember(null);
                setParams(event.target.value ? { versionId: event.target.value } : {});
              }}
            >
              <option value="">Select plan version…</option>
              {(versionsQuery.data?.data ?? []).map((version) => (
                <option key={version.id} value={version.id}>
                  {version.planName} · v{version.version} ({version.width}×{version.height})
                </option>
              ))}
            </SelectField>
          </FormField>
          <FormField label="Find member position" hint="Search a member, then jump to their node">
            <SearchInput value={memberSearch} onChange={setMemberSearch} placeholder="Member name, code or email" />
          </FormField>
          <div className="flex items-end gap-2">
            {rootNodeId ? (
              <Button onClick={() => { setRootNodeId(null); setJumpMember(null); }}>
                <Network className="h-3.5 w-3.5" /> Back to system root
              </Button>
            ) : null}
            {activeVersion ? (
              <span className="text-[11px] text-slate-500">
                {activeVersion.planName} v{activeVersion.version}
              </span>
            ) : null}
          </div>
        </div>
        {debounced.length >= 2 ? (
          <div className="border-t border-slate-200">
            {membersQuery.isLoading ? (
              <LoadingSkeleton rows={2} />
            ) : (membersQuery.data?.data.length ?? 0) === 0 ? (
              <p className="px-3 py-2 text-[12px] text-slate-500">No members match</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {membersQuery.data?.data.map((member) => (
                  <li key={member.id} className="flex items-center justify-between px-3 py-1.5">
                    <div>
                      <p className="text-[12px] font-medium text-slate-800">{member.fullName}</p>
                      <p className="text-[11px] text-slate-500">
                        {member.memberCode} · {member.activePlans} active plan(s)
                      </p>
                    </div>
                    <Button size="sm" onClick={() => void jump(member)}>
                      <Search className="h-3.5 w-3.5" /> Jump
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}
        {jumpError ? <p className="border-t border-red-200 bg-red-50 px-3 py-1.5 text-[11px] text-red-700">{jumpError}</p> : null}
        {jumpMember ? (
          <p className="border-t border-slate-200 px-3 py-1.5 text-[11px] text-slate-500">
            Showing subtree of {jumpMember.fullName} ({jumpMember.memberCode})
          </p>
        ) : null}
      </Card>

      {versionId ? (
        <MatrixTree versionId={versionId} mode="admin" levels={3} rootNodeId={rootNodeId ?? undefined} />
      ) : (
        <Card>
          <EmptyState message="Select a published plan version to view its matrix" />
        </Card>
      )}
    </div>
  );
}

export function AdminReferralsPage() {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const debounced = useDebounced(search);

  const { data, isLoading } = useQuery({
    queryKey: ['admin-members-referrals', page, debounced],
    queryFn: async () =>
      (
        await api.get<Paginated<MemberRow>>('/members', {
          params: { page, limit: 20, search: debounced || undefined },
        })
      ).data,
  });

  return (
    <div>
      <PageHeader
        title="Referral network"
        description="Sponsor hierarchy is independent from matrix placement"
        breadcrumbs={[{ label: 'Network' }, { label: 'Referrals' }]}
      />
      <Card>
        <CardHeader title="Members and sponsors" subtitle="Open a member to see their referral link and team" />
        <div className="border-b border-slate-200 px-3 py-2">
          <div className="w-72">
            <SearchInput value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder="Search members" />
          </div>
        </div>
        {isLoading ? (
          <LoadingSkeleton rows={8} />
        ) : (
          <>
            <DataTable
              columns={[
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
                  key: 'sponsor',
                  header: 'Sponsor',
                  render: (row: MemberRow) => (
                    <div>
                      <p className="text-slate-700">{row.sponsorName ?? '—'}</p>
                      <p className="text-[11px] text-slate-500">{row.sponsorCode ?? ''}</p>
                    </div>
                  ),
                },
                { key: 'status', header: 'Status', render: (row: MemberRow) => <StatusBadge status={row.status} /> },
                { key: 'plans', header: 'Active plans', align: 'right' as const, render: (row: MemberRow) => row.activePlans },
                {
                  key: 'joined',
                  header: 'Registered',
                  render: (row: MemberRow) => <span className="text-[11px] text-slate-500">{dateTime(row.createdAt)}</span>,
                },
              ]}
              rows={data?.data ?? []}
              rowKey={(row) => row.id}
              emptyMessage="No members found"
            />
            {data ? <Pagination meta={data.meta} onPage={setPage} /> : null}
          </>
        )}
      </Card>
      <p className="mt-2 flex items-center gap-1 text-[11px] text-slate-400">
        <Users className="h-3 w-3" /> Registration alone does not generate income. Income comes from verified sales and from plan activations.
      </p>
    </div>
  );
}
