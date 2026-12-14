import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { Copy, Users } from 'lucide-react';
import { api } from '../../lib/api';
import type { Paginated } from '../../types';
import { MatrixTree } from '../../components/MatrixTree';
import {
  Card,
  CardHeader,
  CopyButton,
  DataTable,
  EmptyState,
  FormField,
  LoadingSkeleton,
  PageHeader,
  Pagination,
  SearchInput,
  SelectField,
  StatCard,
  StatusBadge,
} from '../../components/ui';
import { useDebounced } from '../../hooks/useDebounced';
import { dateTime } from '../../lib/format';

interface MyPlanRow {
  membershipId: string;
  planName: string | null;
  planVersion: number | null;
  planVersionId: string;
  node: { nodeId: string; position: number; depth: number } | null;
}

export function MemberMatrixPage() {
  const [params, setParams] = useSearchParams();
  const [versionId, setVersionId] = useState(params.get('versionId') ?? '');

  const plansQuery = useQuery({
    queryKey: ['my-plans'],
    queryFn: async () => (await api.get<{ data: MyPlanRow[] }>('/members/me/plans')).data,
  });

  const plans = plansQuery.data?.data ?? [];
  const activeVersion = versionId || plans[0]?.planVersionId || '';

  return (
    <div>
      <PageHeader title="My matrix" description="Your authorized placement subtree. Deeper branches load on request." />
      <Card className="mb-3">
        <div className="p-3">
          <FormField label="My plan">
            <SelectField
              value={activeVersion}
              onChange={(event) => {
                setVersionId(event.target.value);
                setParams({ versionId: event.target.value });
              }}
            >
              {plans.length === 0 ? <option value="">No plan membership</option> : null}
              {plans.map((plan) => (
                <option key={plan.membershipId} value={plan.planVersionId}>
                  {plan.planName} · v{plan.planVersion}
                  {plan.node ? ` · L${plan.node.depth} P${plan.node.position}` : ''}
                </option>
              ))}
            </SelectField>
          </FormField>
        </div>
      </Card>

      {plansQuery.isLoading ? (
        <LoadingSkeleton rows={6} />
      ) : activeVersion ? (
        <MatrixTree versionId={activeVersion} mode="member" levels={3} />
      ) : (
        <Card>
          <EmptyState message="Activate a plan to see your matrix position" />
        </Card>
      )}
    </div>
  );
}

interface ReferralRow {
  id: string;
  memberCode: string;
  fullName: string;
  email: string;
  mobile: string;
  status: string;
  registeredAt: string;
  activatedAt: string | null;
  activePlans: number;
}

export function MemberReferralsPage() {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const debounced = useDebounced(search);

  const summaryQuery = useQuery({
    queryKey: ['referral-summary'],
    queryFn: async () =>
      (
        await api.get<{
          referralLink: string;
          referralCode: string;
          directReferrals: number;
          activeReferrals: number;
          inactiveReferrals: number;
          teamSize: number;
        }>('/referrals/summary')
      ).data,
  });

  const listQuery = useQuery({
    queryKey: ['direct-referrals', page, debounced],
    queryFn: async () =>
      (
        await api.get<Paginated<ReferralRow>>('/referrals/direct', {
          params: { page, limit: 20, search: debounced || undefined },
        })
      ).data,
  });

  return (
    <div>
      <PageHeader title="Direct referrals" description="Members who registered with your referral code" />
      <div className="mb-3 grid gap-3 md:grid-cols-4">
        <StatCard label="Direct referrals" value={summaryQuery.data?.directReferrals ?? 0} icon={<Users className="h-4 w-4" />} />
        <StatCard label="Active" value={summaryQuery.data?.activeReferrals ?? 0} tone="success" />
        <StatCard label="Inactive" value={summaryQuery.data?.inactiveReferrals ?? 0} />
        <StatCard label="Total team" value={summaryQuery.data?.teamSize ?? 0} />
      </div>

      <Card className="mb-3">
        <CardHeader title="Your referral link" />
        <div className="card-body flex flex-wrap items-center gap-2">
          <code className="min-w-0 flex-1 truncate rounded border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px]">
            {summaryQuery.data?.referralLink}
          </code>
          <CopyButton value={summaryQuery.data?.referralLink ?? ''} label="Copy link" />
          <span className="text-[11px] text-slate-500">Code {summaryQuery.data?.referralCode}</span>
        </div>
      </Card>

      <Card>
        <div className="border-b border-slate-200 px-3 py-2">
          <div className="w-72">
            <SearchInput value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder="Name, code or email" />
          </div>
        </div>
        {listQuery.isLoading ? (
          <LoadingSkeleton rows={6} />
        ) : (
          <>
            <DataTable
              columns={[
                {
                  key: 'member',
                  header: 'Member',
                  render: (row: ReferralRow) => (
                    <div>
                      <p className="font-medium text-slate-800">{row.fullName}</p>
                      <p className="text-[11px] text-slate-500">{row.memberCode}</p>
                    </div>
                  ),
                },
                { key: 'contact', header: 'Contact', render: (row: ReferralRow) => <span className="text-[12px]">{row.email}</span> },
                { key: 'status', header: 'Status', render: (row: ReferralRow) => <StatusBadge status={row.status} /> },
                { key: 'plans', header: 'Active plans', align: 'right' as const, render: (row: ReferralRow) => row.activePlans },
                { key: 'joined', header: 'Registered', render: (row: ReferralRow) => <span className="text-[11px] text-slate-500">{dateTime(row.registeredAt)}</span> },
              ]}
              rows={listQuery.data?.data ?? []}
              rowKey={(row) => row.id}
              emptyMessage="No direct referrals yet. Share your referral link."
            />
            {listQuery.data ? <Pagination meta={listQuery.data.meta} onPage={setPage} /> : null}
          </>
        )}
      </Card>
      <p className="mt-2 flex items-center gap-1 text-[11px] text-slate-400">
        <Copy className="h-3 w-3" /> Referral registration never creates commission. Income requires verified sales.
      </p>
    </div>
  );
}

interface TeamRow {
  id: string;
  memberCode: string;
  fullName: string;
  email: string;
  status: string;
  level: number;
  registeredAt: string;
}

export function MemberTeamPage() {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const debounced = useDebounced(search);

  const { data, isLoading } = useQuery({
    queryKey: ['team', page, debounced],
    queryFn: async () =>
      (
        await api.get<Paginated<TeamRow>>('/referrals/team', {
          params: { page, limit: 20, search: debounced || undefined },
        })
      ).data,
  });

  return (
    <div>
      <PageHeader title="Team members" description="Your full sponsor-derived team across all levels" />
      <Card>
        <div className="border-b border-slate-200 px-3 py-2">
          <div className="w-72">
            <SearchInput value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder="Search team" />
          </div>
        </div>
        {isLoading ? (
          <LoadingSkeleton rows={6} />
        ) : (
          <>
            <DataTable
              columns={[
                {
                  key: 'member',
                  header: 'Member',
                  render: (row: TeamRow) => (
                    <div>
                      <p className="font-medium text-slate-800">{row.fullName}</p>
                      <p className="text-[11px] text-slate-500">{row.memberCode}</p>
                    </div>
                  ),
                },
                { key: 'level', header: 'Referral level', align: 'right' as const, render: (row: TeamRow) => row.level },
                { key: 'status', header: 'Status', render: (row: TeamRow) => <StatusBadge status={row.status} /> },
                { key: 'joined', header: 'Registered', render: (row: TeamRow) => <span className="text-[11px] text-slate-500">{dateTime(row.registeredAt)}</span> },
              ]}
              rows={data?.data ?? []}
              rowKey={(row) => row.id}
              emptyMessage="Your team is empty"
            />
            {data ? <Pagination meta={data.meta} onPage={setPage} /> : null}
          </>
        )}
      </Card>
    </div>
  );
}
