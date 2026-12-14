import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { CheckCircle2, CreditCard, Network } from 'lucide-react';
import { api, errorMessage } from '../../lib/api';
import type { EpinRow, PublishedVersion } from '../../types';
import {
  Button,
  Card,
  CardHeader,
  CurrencyDisplay,
  DataTable,
  EmptyState,
  FormField,
  KeyValue,
  LoadingSkeleton,
  PageHeader,
  SelectField,
  StatusBadge,
  TextInput,
} from '../../components/ui';
import { useToast } from '../../hooks/useToast';
import { dateTime, money } from '../../lib/format';

interface MyPlan {
  membershipId: string;
  planId: string;
  planName: string | null;
  planCode: string | null;
  planVersionId: string;
  planVersion: number | null;
  width: number | null;
  height: number | null;
  commissionMode: string | null;
  eligibleSaleAmountPaise: string;
  status: string;
  activatedAt: string | null;
  node: { nodeId: string; position: number; depth: number } | null;
}

export function MemberPlansPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['my-plans'],
    queryFn: async () => (await api.get<{ data: MyPlan[] }>('/members/me/plans')).data,
  });

  return (
    <div>
      <PageHeader
        title="My plans"
        description="Plan memberships and matrix positions"
        actions={
          <Link to="/app/activate" className="btn-primary">
            <CreditCard className="h-3.5 w-3.5" /> Activate plan
          </Link>
        }
      />
      {isLoading ? (
        <LoadingSkeleton rows={5} />
      ) : (data?.data.length ?? 0) === 0 ? (
        <Card>
          <EmptyState
            message="You are not enrolled in any plan yet. Redeem an activation PIN to join a matrix."
            action={
              <Link to="/app/activate" className="btn-primary btn-sm">
                Activate plan
              </Link>
            }
          />
        </Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {data?.data.map((plan) => (
            <Card key={plan.membershipId}>
              <CardHeader
                title={plan.planName ?? 'Plan'}
                subtitle={`${plan.planCode ?? ''} · version ${plan.planVersion}`}
                actions={<StatusBadge status={plan.status} />}
              />
              <div className="card-body">
                <KeyValue
                  items={[
                    { label: 'Matrix', value: `${plan.width} × ${plan.height}` },
                    { label: 'Commission mode', value: plan.commissionMode === 'PERCENTAGE' ? 'Percentage' : 'Fixed' },
                    { label: 'Eligible sale amount', value: money(plan.eligibleSaleAmountPaise) },
                    { label: 'Position', value: plan.node ? `Level ${plan.node.depth} · Position ${plan.node.position}` : 'Pending placement' },
                    { label: 'Activated', value: dateTime(plan.activatedAt) },
                  ]}
                />
                <div className="mt-3 flex gap-2">
                  <Link to={`/app/network/matrix?versionId=${plan.planVersionId}`} className="btn-secondary btn-sm">
                    <Network className="h-3.5 w-3.5" /> View matrix position
                  </Link>
                  <Link to="/app/income" className="btn-ghost btn-sm">
                    Income
                  </Link>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

export function MemberActivatePlanPage() {
  const [versionId, setVersionId] = useState('');
  const [pin, setPin] = useState('');
  const [result, setResult] = useState<{
    membershipId: string;
    node?: { position: number; depth: number };
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  const queryClient = useQueryClient();

  const versionsQuery = useQuery({
    queryKey: ['published-versions'],
    queryFn: async () => (await api.get<{ data: PublishedVersion[] }>('/plans/published-versions')).data,
  });

  const pinsQuery = useQuery({
    queryKey: ['my-pins'],
    queryFn: async () => (await api.get<{ data: EpinRow[]; counts: { available: number } }>('/pins/my-pins')).data,
  });

  const mutation = useMutation({
    mutationFn: async () =>
      (
        await api.post('/pins/redeem', {
          planVersionId: versionId,
          pin: pin.trim(),
          idempotencyKey: `activate-${versionId}-${pin.trim().slice(-6)}`,
        })
      ).data,
    onSuccess: (data) => {
      setResult(data);
      setPin('');
      toast.success('Plan activated and matrix position assigned');
      void queryClient.invalidateQueries({ queryKey: ['my-plans'] });
      void queryClient.invalidateQueries({ queryKey: ['my-pins'] });
      void queryClient.invalidateQueries({ queryKey: ['member-dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['published-versions'] });
    },
    onError: (err) => setError(errorMessage(err)),
  });

  return (
    <div>
      <PageHeader title="Activate plan" description="Redeem an activation PIN assigned to your account" />
      <div className="grid gap-3 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader title="Activation" />
          <div className="card-body space-y-3">
            <FormField label="Plan version" required hint="Only published versions accept new members">
              <SelectField value={versionId} onChange={(event) => setVersionId(event.target.value)}>
                <option value="">Select plan version…</option>
                {(versionsQuery.data?.data ?? []).map((version) => (
                  <option key={version.id} value={version.id}>
                    {version.planName} · v{version.version} ({version.width}×{version.height}) · {money(version.eligibleSaleAmountPaise)}
                  </option>
                ))}
              </SelectField>
            </FormField>
            <FormField label="Activation PIN" required hint="16 characters, for example K7QP-3M9X-T4RB-8WQ2">
              <TextInput
                value={pin}
                onChange={(event) => setPin(event.target.value.toUpperCase())}
                placeholder="XXXX-XXXX-XXXX-XXXX"
                className="font-mono"
              />
            </FormField>
            {error ? <p className="text-[12px] text-red-600">{error}</p> : null}
            <div className="flex items-center gap-2">
              <Button
                variant="primary"
                loading={mutation.isPending}
                onClick={() => {
                  setError(null);
                  setResult(null);
                  if (!versionId) {
                    setError('Select the plan version your PIN belongs to');
                    return;
                  }
                  if (pin.trim().length < 8) {
                    setError('Enter the full activation PIN');
                    return;
                  }
                  mutation.mutate();
                }}
              >
                <CreditCard className="h-3.5 w-3.5" /> Activate plan
              </Button>
              <Link to="/app/pins" className="btn-secondary">
                View my PINs
              </Link>
            </div>

            {result ? (
              <div className="rounded border border-emerald-200 bg-emerald-50 px-3 py-2 text-[12px] text-emerald-800">
                <p className="flex items-center gap-1 font-medium">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Plan activated
                </p>
                {result.node ? (
                  <p className="mt-0.5">
                    Matrix position: level {result.node.depth}, position {result.node.position}.
                  </p>
                ) : null}
                <Link to="/app/plans" className="mt-1 inline-block font-medium underline">
                  View my plans
                </Link>
              </div>
            ) : null}
          </div>
        </Card>

        <Card>
          <CardHeader title="Before you activate" />
          <div className="card-body space-y-2 text-[12px] text-slate-600">
            <p>• Your PIN must be assigned to your account by the administrator or your sponsor.</p>
            <p>• A PIN works only for the plan version it was generated for.</p>
            <p>• Each plan version allows one position per member.</p>
            <p>• Activation places you in the matrix but does not create income.</p>
            <p className="rounded border border-slate-200 bg-slate-50 px-2 py-1.5">
              Available PINs on your account: <strong>{pinsQuery.data?.counts.available ?? 0}</strong>
            </p>
          </div>
        </Card>
      </div>
    </div>
  );
}

export function MemberPinsPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['my-pins'],
    queryFn: async () =>
      (
        await api.get<{
          data: EpinRow[];
          counts: { available: number; used: number; revoked: number };
          activations: { id: string; redeemedAt: string; planName: string | null; planVersion: number | null }[];
        }>('/pins/my-pins')
      ).data,
  });

  return (
    <div>
      <PageHeader title="My E-PINs" description="Activation PIN metadata and activation history" />
      <div className="mb-3 grid grid-cols-3 gap-3">
        <Card className="px-4 py-3">
          <p className="text-[11px] uppercase tracking-wide text-slate-500">Available</p>
          <p className="text-xl font-semibold text-slate-900">{data?.counts.available ?? 0}</p>
        </Card>
        <Card className="px-4 py-3">
          <p className="text-[11px] uppercase tracking-wide text-slate-500">Used</p>
          <p className="text-xl font-semibold text-slate-900">{data?.counts.used ?? 0}</p>
        </Card>
        <Card className="px-4 py-3">
          <p className="text-[11px] uppercase tracking-wide text-slate-500">Revoked</p>
          <p className="text-xl font-semibold text-slate-900">{data?.counts.revoked ?? 0}</p>
        </Card>
      </div>

      <Card className="mb-3">
        <CardHeader title="Assigned PINs" subtitle="Raw PIN values are never shown again" />
        {isLoading ? (
          <LoadingSkeleton rows={4} />
        ) : (
          <DataTable
            columns={[
              {
                key: 'reference',
                header: 'Reference',
                render: (row: EpinRow) => (
                  <div>
                    <p className="font-mono text-[12px]">{row.reference}</p>
                    <p className="text-[11px] text-slate-500">•••• {row.pinLast4}</p>
                  </div>
                ),
              },
              {
                key: 'plan',
                header: 'Plan',
                render: (row: EpinRow) => (
                  <span>
                    {row.planName} <span className="text-slate-400">v{row.planVersion}</span>
                  </span>
                ),
              },
              { key: 'status', header: 'Status', render: (row: EpinRow) => <StatusBadge status={row.status} /> },
              { key: 'assigned', header: 'Assigned', render: (row: EpinRow) => <span className="text-[11px] text-slate-500">{dateTime(row.assignedAt)}</span> },
              { key: 'used', header: 'Used', render: (row: EpinRow) => <span className="text-[11px] text-slate-500">{dateTime(row.usedAt)}</span> },
              { key: 'expires', header: 'Expires', render: (row: EpinRow) => <span className="text-[11px] text-slate-500">{dateTime(row.expiresAt)}</span> },
            ]}
            rows={data?.data ?? []}
            rowKey={(row) => row.id}
            emptyMessage="No PINs assigned to your account yet"
          />
        )}
      </Card>

      <Card>
        <CardHeader title="Activation history" />
        {isLoading ? (
          <LoadingSkeleton rows={3} />
        ) : (data?.activations.length ?? 0) === 0 ? (
          <EmptyState message="No activations yet" />
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Plan</th>
                <th>Version</th>
                <th>Activated</th>
              </tr>
            </thead>
            <tbody>
              {data?.activations.map((activation) => (
                <tr key={activation.id}>
                  <td>{activation.planName}</td>
                  <td>v{activation.planVersion}</td>
                  <td className="text-[11px] text-slate-500">{dateTime(activation.redeemedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
