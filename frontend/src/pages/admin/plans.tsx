import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, CheckCircle2, Layers, Plus, Rocket } from 'lucide-react';
import { api, errorMessage } from '../../lib/api';
import type { Paginated, PlanDetail, PlanSummary, PlanVersionDetail } from '../../types';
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
  Modal,
  PageHeader,
  Pagination,
  SearchInput,
  SelectField,
  StatusBadge,
  TextInput,
} from '../../components/ui';
import { useToast } from '../../hooks/useToast';
import { useDebounced } from '../../hooks/useDebounced';
import { dateOnly, money, paiseToRupees, rupeesToPaise } from '../../lib/format';

interface LevelRow {
  amount: string;
  percentage: string;
}

const MAX_CAPACITY = 1000000n;

function capacityOf(width: number, height: number): bigint {
  let total = 0n;
  let size = 1n;
  const w = BigInt(width);
  for (let level = 1; level <= height; level++) {
    size *= w;
    total += size;
  }
  return total;
}

function positionsByLevel(width: number, height: number): string[] {
  const out: string[] = [];
  let size = 1n;
  const w = BigInt(width);
  for (let level = 1; level <= height; level++) {
    size *= w;
    out.push(size.toString());
  }
  return out;
}

/* ------------------------------------------------------------- Plans list */

export function AdminPlansPage() {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const debounced = useDebounced(search);

  const { data, isLoading } = useQuery({
    queryKey: ['plans', page, debounced],
    queryFn: async () =>
      (await api.get<Paginated<PlanSummary>>('/plans', { params: { page, limit: 20, search: debounced || undefined } })).data,
  });

  return (
    <div>
      <PageHeader
        title="Plan management"
        description="Dynamic matrix plans with immutable published versions"
        actions={
          <Link to="/admin/plans/new" className="btn-primary">
            <Plus className="h-3.5 w-3.5" /> Create plan
          </Link>
        }
      />
      <Card>
        <div className="border-b border-slate-200 px-3 py-2">
          <div className="w-72">
            <SearchInput value={search} onChange={(value) => { setSearch(value); setPage(1); }} placeholder="Plan name, code or product" />
          </div>
        </div>
        {isLoading ? (
          <LoadingSkeleton rows={6} />
        ) : (
          <>
            <DataTable
              columns={[
                {
                  key: 'plan',
                  header: 'Plan',
                  render: (row: PlanSummary) => (
                    <div>
                      <Link to={`/admin/plans/${row.id}`} className="font-medium text-slate-800 hover:text-brand-700">
                        {row.name}
                      </Link>
                      <p className="text-[11px] text-slate-500">
                        {row.code} · {row.productName}
                      </p>
                    </div>
                  ),
                },
                {
                  key: 'matrix',
                  header: 'Matrix',
                  render: (row: PlanSummary) =>
                    row.currentVersion ? (
                      <div>
                        <p className="font-medium text-slate-700">
                          {row.currentVersion.width} × {row.currentVersion.height}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          v{row.currentVersion.version} · {row.currentVersion.commissionMode.toLowerCase()}
                        </p>
                      </div>
                    ) : (
                      '—'
                    ),
                },
                {
                  key: 'price',
                  header: 'Product price',
                  align: 'right' as const,
                  render: (row: PlanSummary) => <CurrencyDisplay value={row.productPricePaise} />,
                },
                {
                  key: 'eligible',
                  header: 'Eligible sale',
                  align: 'right' as const,
                  render: (row: PlanSummary) => <CurrencyDisplay value={row.currentVersion?.eligibleSaleAmountPaise} />,
                },
                { key: 'members', header: 'Members', align: 'right' as const, render: (row: PlanSummary) => row.totalMembers },
                { key: 'versions', header: 'Versions', align: 'right' as const, render: (row: PlanSummary) => row.versionCount },
                { key: 'status', header: 'Status', render: (row: PlanSummary) => <StatusBadge status={row.status} /> },
                {
                  key: 'actions',
                  header: '',
                  align: 'right' as const,
                  render: (row: PlanSummary) => (
                    <Link to={`/admin/plans/${row.id}`} className="btn-secondary btn-sm">
                      Open
                    </Link>
                  ),
                },
              ]}
              rows={data?.data ?? []}
              rowKey={(row) => row.id}
              emptyMessage="No plans yet. Create your first dynamic matrix plan."
            />
            {data ? <Pagination meta={data.meta} onPage={setPage} /> : null}
          </>
        )}
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------ Plan builder */

interface StructureState {
  width: number;
  height: number;
  commissionMode: 'FIXED' | 'PERCENTAGE';
  eligibleSale: string;
  pool: string;
  levels: LevelRow[];
}

function resizeLevels(levels: LevelRow[], height: number): LevelRow[] {
  const next = [...levels];
  while (next.length < height) next.push({ amount: '', percentage: '' });
  return next.slice(0, height);
}

function StructureEditor({
  value,
  onChange,
  disabled,
}: {
  value: StructureState;
  onChange: (next: StructureState) => void;
  disabled?: boolean;
}) {
  const positions = positionsByLevel(value.width, value.height);
  const capacity = capacityOf(value.width, value.height);
  const eligiblePaise = rupeesToPaise(value.eligibleSale);
  const poolPaise = value.pool ? rupeesToPaise(value.pool) : eligiblePaise;

  const distribution = useMemo(() => {
    if (value.commissionMode === 'FIXED') {
      return value.levels.reduce((sum, level) => sum + rupeesToPaise(level.amount), 0);
    }
    const totalPercent = value.levels.reduce((sum, level) => sum + Number(level.percentage || 0), 0);
    return Math.floor((eligiblePaise * totalPercent) / 100);
  }, [value.levels, value.commissionMode, eligiblePaise]);

  const totalPercent = value.levels.reduce((sum, level) => sum + Number(level.percentage || 0), 0);
  const overPool = distribution > poolPaise || (value.commissionMode === 'PERCENTAGE' && totalPercent > 100);
  const overCapacity = capacity > MAX_CAPACITY;

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <div className="space-y-3 lg:col-span-2">
        <div className="grid grid-cols-2 gap-3">
          <FormField label="Matrix width" hint="2 to 10 positions per level" required>
            <TextInput
              type="number"
              min={2}
              max={10}
              value={value.width}
              disabled={disabled}
              onChange={(event) => {
                const width = Math.max(2, Math.min(10, Number(event.target.value) || 2));
                onChange({ ...value, width });
              }}
            />
          </FormField>
          <FormField label="Matrix height" hint="1 to 20 levels" required>
            <TextInput
              type="number"
              min={1}
              max={20}
              value={value.height}
              disabled={disabled}
              onChange={(event) => {
                const height = Math.max(1, Math.min(20, Number(event.target.value) || 1));
                onChange({ ...value, height, levels: resizeLevels(value.levels, height) });
              }}
            />
          </FormField>
          <FormField label="Commission mode" required>
            <SelectField
              value={value.commissionMode}
              disabled={disabled}
              onChange={(event) =>
                onChange({ ...value, commissionMode: event.target.value as 'FIXED' | 'PERCENTAGE' })
              }
            >
              <option value="FIXED">Fixed amount per level</option>
              <option value="PERCENTAGE">Percentage of eligible sale</option>
            </SelectField>
          </FormField>
          <FormField label="Eligible sale amount (₹)" hint="Net amount eligible for distribution" required>
            <TextInput
              type="number"
              min={1}
              step="0.01"
              value={value.eligibleSale}
              disabled={disabled}
              onChange={(event) => onChange({ ...value, eligibleSale: event.target.value })}
            />
          </FormField>
          <FormField label="Maximum commission pool (₹)" hint="Defaults to the eligible sale amount">
            <TextInput
              type="number"
              min={0}
              step="0.01"
              value={value.pool}
              disabled={disabled}
              onChange={(event) => onChange({ ...value, pool: event.target.value })}
            />
          </FormField>
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between">
            <p className="text-[12px] font-semibold text-slate-700">Level income configuration</p>
            <span className="text-[11px] text-slate-500">{value.height} level rows generated from matrix height</span>
          </div>
          <div className="overflow-hidden rounded-md border border-slate-200">
            <table className="table">
              <thead>
                <tr>
                  <th>Level</th>
                  <th className="text-right">Positions</th>
                  <th className="text-right">
                    {value.commissionMode === 'FIXED' ? 'Amount (₹)' : 'Percentage (%)'}
                  </th>
                  <th className="text-right">Per sale</th>
                </tr>
              </thead>
              <tbody>
                {value.levels.map((level, index) => {
                  const perSale =
                    value.commissionMode === 'FIXED'
                      ? rupeesToPaise(level.amount)
                      : Math.floor((eligiblePaise * Number(level.percentage || 0)) / 100);
                  return (
                    <tr key={index}>
                      <td className="font-medium text-slate-700">Level {index + 1}</td>
                      <td className="num">{positions[index]}</td>
                      <td className="text-right">
                        <input
                          className="input w-28 text-right"
                          type="number"
                          min={0}
                          step={value.commissionMode === 'FIXED' ? '0.01' : '0.01'}
                          disabled={disabled}
                          value={value.commissionMode === 'FIXED' ? level.amount : level.percentage}
                          onChange={(event) => {
                            const levels = [...value.levels];
                            levels[index] =
                              value.commissionMode === 'FIXED'
                                ? { ...levels[index], amount: event.target.value }
                                : { ...levels[index], percentage: event.target.value };
                            onChange({ ...value, levels });
                          }}
                        />
                      </td>
                      <td className="num text-slate-600">{money(perSale)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="space-y-3">
        <Card>
          <CardHeader title="Live preview" />
          <div className="card-body">
            <KeyValue
              items={[
                { label: 'Matrix', value: `${value.width} × ${value.height}` },
                { label: 'Positions per level', value: positions.join(' · ') },
                { label: 'Total capacity', value: capacity.toString() },
                { label: 'Eligible sale', value: money(eligiblePaise) },
                { label: 'Commission pool', value: money(poolPaise) },
                {
                  label: value.commissionMode === 'FIXED' ? 'Configured total' : 'Configured total %',
                  value:
                    value.commissionMode === 'FIXED'
                      ? money(distribution)
                      : `${totalPercent.toFixed(2)}% (${money(distribution)})`,
                },
                { label: 'Pool utilisation', value: `${poolPaise > 0 ? ((distribution / poolPaise) * 100).toFixed(1) : '0'}%` },
              ]}
            />
            {overCapacity ? (
              <p className="mt-2 flex items-start gap-1 rounded border border-red-200 bg-red-50 px-2 py-1.5 text-[11px] text-red-700">
                <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" /> Capacity exceeds the operational limit of 1,000,000 positions.
              </p>
            ) : null}
            {overPool ? (
              <p className="mt-2 flex items-start gap-1 rounded border border-red-200 bg-red-50 px-2 py-1.5 text-[11px] text-red-700">
                <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" /> Configured distribution exceeds the commission pool.
              </p>
            ) : (
              <p className="mt-2 flex items-start gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-1.5 text-[11px] text-emerald-700">
                <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0" /> Distribution fits inside the commission pool.
              </p>
            )}
            <p className="mt-2 text-[10px] text-slate-400">
              Positions at level L = width ^ L. Total capacity = sum of width ^ L for L = 1..height. Theoretical positions are never stored.
            </p>
          </div>
        </Card>
      </div>
    </div>
  );
}

export function AdminPlanCreatePage() {
  const navigate = useNavigate();
  const toast = useToast();
  const [meta, setMeta] = useState({
    name: '',
    code: '',
    description: '',
    productName: '',
    productDescription: '',
    productPrice: '',
    pinEligible: true,
  });
  const [structure, setStructure] = useState<StructureState>({
    width: 3,
    height: 4,
    commissionMode: 'FIXED',
    eligibleSale: '1000',
    pool: '1000',
    levels: resizeLevels([], 4),
  });
  const [error, setError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: async () => {
      const payload = {
        name: meta.name,
        code: meta.code,
        description: meta.description,
        productName: meta.productName,
        productDescription: meta.productDescription,
        productPricePaise: rupeesToPaise(meta.productPrice),
        width: structure.width,
        height: structure.height,
        commissionMode: structure.commissionMode,
        eligibleSaleAmountPaise: rupeesToPaise(structure.eligibleSale),
        maxCommissionPoolPaise: structure.pool ? rupeesToPaise(structure.pool) : undefined,
        pinEligible: meta.pinEligible,
        levels: structure.levels.map((level, index) =>
          structure.commissionMode === 'FIXED'
            ? { level: index + 1, amountPaise: rupeesToPaise(level.amount) }
            : { level: index + 1, percentage: level.percentage || '0' },
        ),
      };
      return (await api.post<PlanDetail>('/plans', payload)).data;
    },
    onSuccess: (plan) => {
      toast.success('Plan created as draft. Publish it to accept members.');
      navigate(`/admin/plans/${plan.id}`);
    },
    onError: (err) => setError(errorMessage(err)),
  });

  const submit = () => {
    setError(null);
    if (!meta.name || !meta.code || !meta.productName || !meta.productPrice) {
      setError('Plan name, code, product name and product price are required');
      return;
    }
    mutation.mutate();
  };

  return (
    <div>
      <PageHeader
        title="Create plan"
        description="Matrix width, height and level income are fully configurable"
        breadcrumbs={[{ label: 'Plans' }, { label: 'Create' }]}
        actions={
          <Link to="/admin/plans" className="btn-secondary">
            <ArrowLeft className="h-3.5 w-3.5" /> Back
          </Link>
        }
      />

      <div className="space-y-3">
        <Card>
          <CardHeader title="Plan details" />
          <div className="card-body grid gap-3 md:grid-cols-2">
            <FormField label="Plan name" required>
              <TextInput value={meta.name} onChange={(event) => setMeta({ ...meta, name: event.target.value })} placeholder="Growth Matrix Plan" />
            </FormField>
            <FormField label="Plan code" required hint="Letters, digits, dash or underscore">
              <TextInput
                value={meta.code}
                onChange={(event) => setMeta({ ...meta, code: event.target.value.toUpperCase() })}
                placeholder="GROWTH-3X5"
              />
            </FormField>
            <FormField label="Description" className="md:col-span-2">
              <TextInput value={meta.description} onChange={(event) => setMeta({ ...meta, description: event.target.value })} placeholder="Short description" />
            </FormField>
            <FormField label="Linked product or service" required>
              <TextInput value={meta.productName} onChange={(event) => setMeta({ ...meta, productName: event.target.value })} placeholder="Product name" />
            </FormField>
            <FormField label="Product price (₹)" required>
              <TextInput
                type="number"
                min={1}
                step="0.01"
                value={meta.productPrice}
                onChange={(event) => setMeta({ ...meta, productPrice: event.target.value })}
                placeholder="1000"
              />
            </FormField>
            <FormField label="Product description" className="md:col-span-2">
              <TextInput
                value={meta.productDescription}
                onChange={(event) => setMeta({ ...meta, productDescription: event.target.value })}
                placeholder="What the member receives"
              />
            </FormField>
            <label className="flex items-center gap-2 text-[12px] text-slate-700">
              <input
                type="checkbox"
                checked={meta.pinEligible}
                onChange={(event) => setMeta({ ...meta, pinEligible: event.target.checked })}
              />
              Activation PIN eligible
            </label>
          </div>
        </Card>

        <Card>
          <CardHeader title="Matrix structure and level income" subtitle="Changes create a new immutable version once published" />
          <div className="card-body">
            <StructureEditor value={structure} onChange={setStructure} />
          </div>
        </Card>

        {error ? (
          <div className="flex items-start gap-1.5 rounded border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-700">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" /> {error}
          </div>
        ) : null}

        <div className="flex justify-end gap-2">
          <Link to="/admin/plans" className="btn-secondary">
            Cancel
          </Link>
          <Button variant="primary" loading={mutation.isPending} onClick={submit}>
            <Layers className="h-3.5 w-3.5" /> Create draft plan
          </Button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ Plan detail */

function VersionCard({
  version,
  planId,
  onPublish,
  publishing,
}: {
  version: PlanVersionDetail;
  planId: string;
  onPublish: () => void;
  publishing: boolean;
}) {
  return (
    <div className="rounded-md border border-slate-200">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2">
        <div className="flex items-center gap-2">
          <span className="text-[12px] font-semibold text-slate-800">Version {version.version}</span>
          <StatusBadge status={version.status} />
          {version.isImmutable ? <span className="text-[10px] text-slate-500">Immutable</span> : null}
        </div>
        <div className="flex items-center gap-2 text-[11px] text-slate-500">
          <span>
            {version.width} × {version.height}
          </span>
          <span>·</span>
          <span>{version.commissionMode.toLowerCase()}</span>
          <span>·</span>
          <span>{version.activatedMemberCount} members</span>
          {version.status === 'DRAFT' ? (
            <Button size="sm" variant="primary" loading={publishing} onClick={onPublish}>
              <Rocket className="h-3.5 w-3.5" /> Publish
            </Button>
          ) : null}
        </div>
      </div>
      <div className="grid gap-3 p-3 md:grid-cols-3">
        <KeyValue
          items={[
            { label: 'Eligible sale', value: money(version.eligibleSaleAmountPaise) },
            { label: 'Commission pool', value: money(version.maxCommissionPoolPaise) },
            { label: 'Capacity', value: version.capacity },
            { label: 'PIN eligible', value: version.pinEligible ? 'Yes' : 'No' },
            { label: 'Published', value: version.publishedAt ? dateOnly(version.publishedAt) : '—' },
          ]}
        />
        <div className="md:col-span-2">
          <table className="table">
            <thead>
              <tr>
                <th>Level</th>
                <th className="text-right">Fixed amount</th>
                <th className="text-right">Percentage</th>
              </tr>
            </thead>
            <tbody>
              {version.levels.map((level) => (
                <tr key={level.level}>
                  <td>Level {level.level}</td>
                  <td className="num">{Number(level.amountPaise) > 0 ? money(level.amountPaise) : '—'}</td>
                  <td className="num">{Number(level.percentage) > 0 ? `${Number(level.percentage).toFixed(2)}%` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {version.status === 'PUBLISHED' ? (
        <div className="border-t border-slate-100 px-3 py-2">
          <Link to={`/admin/network/matrix?versionId=${version.id}`} className="text-[11px] text-brand-700 hover:underline">
            Open matrix tree for version {version.version}
          </Link>
        </div>
      ) : null}
      <input type="hidden" value={planId} />
    </div>
  );
}

export function AdminPlanDetailPage() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [newVersionOpen, setNewVersionOpen] = useState(false);
  const [publishTarget, setPublishTarget] = useState<string | null>(null);
  const [structure, setStructure] = useState<StructureState | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['plan', id],
    queryFn: async () => (await api.get<PlanDetail>(`/plans/${id}`)).data,
    enabled: Boolean(id),
  });

  useEffect(() => {
    if (!data) return;
    const latest = data.versions[0];
    if (latest && !structure) {
      setStructure({
        width: latest.width,
        height: latest.height,
        commissionMode: latest.commissionMode,
        eligibleSale: paiseToRupees(latest.eligibleSaleAmountPaise),
        pool: paiseToRupees(latest.maxCommissionPoolPaise),
        levels: latest.levels.map((level) => ({
          amount: Number(level.amountPaise) > 0 ? paiseToRupees(level.amountPaise) : '',
          percentage: Number(level.percentage) > 0 ? String(Number(level.percentage)) : '',
        })),
      });
    }
  }, [data, structure]);

  const publishMutation = useMutation({
    mutationFn: async (planId: string) => (await api.post(`/plans/${planId}/publish`)).data,
    onSuccess: () => {
      toast.success('Plan version published. Matrix root created.');
      setPublishTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['plan', id] });
      void queryClient.invalidateQueries({ queryKey: ['plans'] });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const versionMutation = useMutation({
    mutationFn: async () => {
      if (!structure) throw new Error('Structure not loaded');
      return (
        await api.post(`/plans/${id}/versions`, {
          width: structure.width,
          height: structure.height,
          commissionMode: structure.commissionMode,
          eligibleSaleAmountPaise: rupeesToPaise(structure.eligibleSale),
          maxCommissionPoolPaise: structure.pool ? rupeesToPaise(structure.pool) : undefined,
          levels: structure.levels.map((level, index) =>
            structure.commissionMode === 'FIXED'
              ? { level: index + 1, amountPaise: rupeesToPaise(level.amount) }
              : { level: index + 1, percentage: level.percentage || '0' },
          ),
        })
      ).data;
    },
    onSuccess: () => {
      toast.success('New draft version created');
      setNewVersionOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['plan', id] });
    },
    onError: (err) => setError(errorMessage(err)),
  });

  if (isLoading || !data) return <LoadingSkeleton rows={8} />;

  const hasDraft = data.versions.some((version) => version.status === 'DRAFT');

  return (
    <div>
      <PageHeader
        title={data.name}
        description={`${data.code} · ${data.productName} · ${money(data.productPricePaise)}`}
        breadcrumbs={[{ label: 'Plans' }, { label: data.name }]}
        actions={
          <>
            <Link to="/admin/plans" className="btn-secondary">
              <ArrowLeft className="h-3.5 w-3.5" /> All plans
            </Link>
            <Button
              variant="primary"
              disabled={hasDraft}
              onClick={() => {
                setError(null);
                setNewVersionOpen(true);
              }}
              title={hasDraft ? 'Publish the existing draft first' : 'Create a new immutable version'}
            >
              <Plus className="h-3.5 w-3.5" /> New version
            </Button>
          </>
        }
      />

      <div className="grid gap-3 lg:grid-cols-4">
        <Card className="lg:col-span-1">
          <CardHeader title="Plan summary" />
          <div className="card-body">
            <KeyValue
              items={[
                { label: 'Status', value: <StatusBadge status={data.status} /> },
                { label: 'Latest version', value: `v${data.latestVersion}` },
                { label: 'Product', value: data.productName },
                { label: 'Product price', value: money(data.productPricePaise) },
                { label: 'Created', value: dateOnly(data.createdAt) },
              ]}
            />
            {data.description ? <p className="mt-2 text-[12px] text-slate-600">{data.description}</p> : null}
          </div>
        </Card>

        <div className="space-y-3 lg:col-span-3">
          {data.versions.map((version) => (
            <VersionCard
              key={version.id}
              version={version}
              planId={data.id}
              publishing={publishMutation.isPending && publishTarget === data.id}
              onPublish={() => setPublishTarget(data.id)}
            />
          ))}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(publishTarget)}
        title="Publish plan version"
        message={
          <div className="space-y-1">
            <p>Publishing makes this version immutable and opens it for PIN enrollment.</p>
            <p className="text-[12px] text-slate-500">
              A non-earning virtual root is created and any previously published version is archived for new enrollment.
            </p>
          </div>
        }
        confirmLabel="Publish version"
        loading={publishMutation.isPending}
        onClose={() => setPublishTarget(null)}
        onConfirm={() => publishTarget && publishMutation.mutate(publishTarget)}
      />

      <Modal
        open={newVersionOpen}
        onClose={() => setNewVersionOpen(false)}
        title="Create new plan version"
        size="lg"
        footer={
          <>
            <Button onClick={() => setNewVersionOpen(false)}>Cancel</Button>
            <Button variant="primary" loading={versionMutation.isPending} onClick={() => versionMutation.mutate()}>
              Create draft version
            </Button>
          </>
        }
      >
        <p className="mb-3 text-[12px] text-slate-600">
          Existing memberships and commissions stay on their original version. The new version gets its own independent matrix.
        </p>
        {structure ? <StructureEditor value={structure} onChange={setStructure} /> : <LoadingSkeleton rows={4} />}
        {error ? <p className="mt-2 text-[12px] text-red-600">{error}</p> : null}
      </Modal>
    </div>
  );
}
