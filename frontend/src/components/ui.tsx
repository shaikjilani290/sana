import {
  ButtonHTMLAttributes,
  forwardRef,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AlertCircle, Check, ChevronLeft, ChevronRight, Copy, Eye, EyeOff, Loader2, Search, X } from 'lucide-react';
import { money, titleCase } from '../lib/format';

/* ------------------------------------------------------------------ Button */

type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';

export function Button({
  variant = 'secondary',
  size,
  loading,
  children,
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: 'sm';
  loading?: boolean;
}) {
  const variantClass =
    variant === 'primary'
      ? 'btn-primary'
      : variant === 'danger'
        ? 'btn-danger'
        : variant === 'ghost'
          ? 'btn-ghost'
          : 'btn-secondary';
  return (
    <button
      type="button"
      className={`${variantClass} ${size === 'sm' ? 'btn-sm' : ''} ${className}`}
      disabled={rest.disabled || loading}
      {...rest}
    >
      {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
      {children}
    </button>
  );
}

/* -------------------------------------------------------------- PageHeader */

export function PageHeader({
  title,
  description,
  actions,
  breadcrumbs,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  breadcrumbs?: { label: string; to?: string }[];
}) {
  return (
    <div className="mb-4">
      {breadcrumbs && breadcrumbs.length > 0 ? (
        <nav className="mb-1 flex items-center gap-1 text-[11px] text-slate-500">
          {breadcrumbs.map((crumb, index) => (
            <span key={`${crumb.label}-${index}`} className="flex items-center gap-1">
              {index > 0 ? <ChevronRight className="h-3 w-3" /> : null}
              <span className={index === breadcrumbs.length - 1 ? 'text-slate-700' : ''}>{crumb.label}</span>
            </span>
          ))}
        </nav>
      ) : null}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[22px] font-semibold leading-tight tracking-tight text-slate-900">{title}</h1>
          {description ? <p className="mt-1 text-[12px] text-slate-500">{description}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------- Card */

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`card ${className}`}>{children}</div>;
}

export function CardHeader({ title, actions, subtitle }: { title: string; actions?: ReactNode; subtitle?: string }) {
  return (
    <div className="card-header">
      <div>
        <h2 className="card-title">{title}</h2>
        {subtitle ? <p className="mt-0.5 text-[11px] text-slate-500">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
    </div>
  );
}

/* ---------------------------------------------------------------- StatCard */

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = 'default',
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  icon?: ReactNode;
  tone?: 'default' | 'success' | 'warning' | 'danger' | 'brand';
}) {
  const toneClass =
    tone === 'success'
      ? 'text-emerald-600 bg-emerald-50 ring-emerald-100'
      : tone === 'warning'
        ? 'text-amber-600 bg-amber-50 ring-amber-100'
        : tone === 'danger'
          ? 'text-red-600 bg-red-50 ring-red-100'
          : tone === 'brand'
            ? 'text-brand-600 bg-brand-50 ring-brand-100'
            : 'text-slate-500 bg-slate-100 ring-slate-100';
  return (
    <div className="stat-card">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase leading-tight tracking-wider text-slate-400">{label}</p>
          <p className="mt-1.5 truncate text-[22px] font-semibold tabular-nums leading-tight text-slate-900">{value}</p>
          {hint ? <p className="mt-1 truncate text-[11px] text-slate-500">{hint}</p> : null}
        </div>
        {icon ? <span className={`shrink-0 rounded-lg p-2 ring-1 ${toneClass}`}>{icon}</span> : null}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------- StatusBadge */

const STATUS_TONES: Record<string, string> = {
  ACTIVE: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  VERIFIED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  AVAILABLE: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  PAID: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  PUBLISHED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  INACTIVE: 'bg-slate-100 text-slate-600 border-slate-200',
  DRAFT: 'bg-slate-100 text-slate-600 border-slate-200',
  UNUSED: 'bg-slate-100 text-slate-600 border-slate-200',
  CANCELLED: 'bg-slate-100 text-slate-600 border-slate-200',
  PENDING: 'bg-amber-50 text-amber-700 border-amber-200',
  ASSIGNED: 'bg-sky-50 text-sky-700 border-sky-200',
  PROCESSING: 'bg-sky-50 text-sky-700 border-sky-200',
  APPROVED: 'bg-sky-50 text-sky-700 border-sky-200',
  SUSPENDED: 'bg-amber-50 text-amber-700 border-amber-200',
  REVOKED: 'bg-red-50 text-red-700 border-red-200',
  BLOCKED: 'bg-red-50 text-red-700 border-red-200',
  REJECTED: 'bg-red-50 text-red-700 border-red-200',
  FAILED: 'bg-red-50 text-red-700 border-red-200',
  REVERSED: 'bg-red-50 text-red-700 border-red-200',
  REFUNDED: 'bg-red-50 text-red-700 border-red-200',
  EXPIRED: 'bg-red-50 text-red-700 border-red-200',
  USED: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  SKIPPED: 'bg-slate-100 text-slate-500 border-slate-200',
  ARCHIVED: 'bg-slate-100 text-slate-600 border-slate-200',
  UNVERIFIED: 'bg-slate-100 text-slate-600 border-slate-200',
};

export function StatusBadge({ status, className = '' }: { status: string; className?: string }) {
  const tone = STATUS_TONES[status] ?? 'bg-slate-100 text-slate-600 border-slate-200';
  return (
    <span
      className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] font-medium ${tone} ${className}`}
    >
      {titleCase(status)}
    </span>
  );
}

/* --------------------------------------------------------------- DataTable */

export interface Column<T> {
  key: string;
  header: string;
  align?: 'left' | 'right' | 'center';
  className?: string;
  render: (row: T) => ReactNode;
}

export function DataTable<T>({
  columns,
  rows,
  loading,
  emptyMessage = 'No records found',
  rowKey,
  onRowClick,
  footer,
}: {
  columns: Column<T>[];
  rows: T[];
  loading?: boolean;
  emptyMessage?: string;
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  footer?: ReactNode;
}) {
  if (loading) return <LoadingSkeleton rows={6} />;
  if (rows.length === 0) return <EmptyState message={emptyMessage} />;
  return (
    <div className="overflow-x-auto">
      <table className="table">
        <thead>
          <tr>
            {columns.map((column) => (
              <th
                key={column.key}
                className={`${column.align === 'right' ? 'text-right' : column.align === 'center' ? 'text-center' : ''} ${column.className ?? ''}`}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={rowKey(row)}
              className={onRowClick ? 'cursor-pointer' : ''}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
            >
              {columns.map((column) => (
                <td
                  key={column.key}
                  className={`${column.align === 'right' ? 'num' : column.align === 'center' ? 'text-center' : ''} ${column.className ?? ''}`}
                >
                  {column.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {footer ? <tfoot>{footer}</tfoot> : null}
      </table>
    </div>
  );
}

/* -------------------------------------------------------------- Pagination */

export function Pagination({
  meta,
  onPage,
}: {
  meta: { page: number; limit: number; total: number; totalPages: number };
  onPage: (page: number) => void;
}) {
  if (meta.total === 0) return null;
  const from = (meta.page - 1) * meta.limit + 1;
  const to = Math.min(meta.page * meta.limit, meta.total);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-3 py-2 text-[12px] text-slate-600">
      <span>
        Showing <span className="font-medium text-slate-800">{from}</span>–
        <span className="font-medium text-slate-800">{to}</span> of{' '}
        <span className="font-medium text-slate-800">{meta.total}</span>
      </span>
      <div className="flex items-center gap-1">
        <Button size="sm" onClick={() => onPage(meta.page - 1)} disabled={meta.page <= 1}>
          <ChevronLeft className="h-3.5 w-3.5" /> Prev
        </Button>
        <span className="px-2">
          Page {meta.page} / {Math.max(meta.totalPages, 1)}
        </span>
        <Button size="sm" onClick={() => onPage(meta.page + 1)} disabled={meta.page >= meta.totalPages}>
          Next <ChevronRight className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------- SearchInput */

export function SearchInput({
  value,
  onChange,
  placeholder = 'Search…',
  className = '',
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}) {
  return (
    <div className={`relative ${className}`}>
      <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
      <input
        className="input pl-8"
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

export function FilterBar({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap items-end gap-2 border-b border-slate-200 px-3 py-2">{children}</div>;
}

/* ------------------------------------------------------------------ Modal */

export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  size = 'md',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
}) {
  useEffect(() => {
    if (!open) return;
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, onClose]);

  if (!open) return null;
  const width = size === 'sm' ? 'max-w-md' : size === 'lg' ? 'max-w-3xl' : 'max-w-xl';
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 pt-16">
      <div className={`w-full ${width} rounded-2xl border border-slate-200 bg-white shadow-pop`}>
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="max-h-[70vh] overflow-y-auto px-4 py-3">{children}</div>
        {footer ? <div className="flex justify-end gap-2 border-t border-slate-200 px-4 py-3">{footer}</div> : null}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  destructive,
  loading,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <Button onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button variant={destructive ? 'danger' : 'primary'} onClick={onConfirm} loading={loading}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="text-[13px] text-slate-600">{message}</div>
    </Modal>
  );
}

/* -------------------------------------------------------------- FormField */

export function FormField({
  label,
  error,
  hint,
  required,
  children,
  className = '',
}: {
  label: string;
  error?: string;
  hint?: string;
  required?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <label className="label">
        {label} {required ? <span className="text-red-500">*</span> : null}
      </label>
      {children}
      {error ? <p className="error-text">{error}</p> : hint ? <p className="help">{hint}</p> : null}
    </div>
  );
}

export const TextInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { error?: boolean }>(
  function TextInput({ error, className = '', ...rest }, ref) {
    return <input ref={ref} className={`input ${error ? 'input-error' : ''} ${className}`} {...rest} />;
  },
);

/**
 * Password input with a show/hide (eye) toggle. Drop-in replacement for
 * TextInput on any `type="password"` field.
 */
export const PasswordInput = forwardRef<
  HTMLInputElement,
  Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { error?: boolean }
>(function PasswordInput({ error, className = '', ...rest }, ref) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <input
        ref={ref}
        type={visible ? 'text' : 'password'}
        className={`input pr-9 ${error ? 'input-error' : ''} ${className}`}
        {...rest}
      />
      <button
        type="button"
        onClick={() => setVisible((value) => !value)}
        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
        aria-label={visible ? 'Hide password' : 'Show password'}
        tabIndex={-1}
      >
        {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
});

export const SelectField = forwardRef<
  HTMLSelectElement,
  SelectHTMLAttributes<HTMLSelectElement> & { error?: boolean }
>(function SelectField({ error, children, className = '', ...rest }, ref) {
  return (
    <select ref={ref} className={`input ${error ? 'input-error' : ''} ${className}`} {...rest}>
      {children}
    </select>
  );
});

/* ------------------------------------------------------------ Empty/Loading */

export function EmptyState({ message, action }: { message: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4 py-10 text-center">
      <p className="text-[13px] text-slate-500">{message}</p>
      {action}
    </div>
  );
}

export function LoadingSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-2 p-3">
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="h-8 animate-pulse rounded bg-slate-100" />
      ))}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
      <AlertCircle className="h-5 w-5 text-red-500" />
      <p className="text-[13px] text-slate-600">{message}</p>
      {onRetry ? (
        <Button size="sm" onClick={onRetry}>
          Retry
        </Button>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------ CurrencyDisplay */

export function CurrencyDisplay({
  value,
  tone = 'default',
  className = '',
}: {
  value: string | number | null | undefined;
  tone?: 'default' | 'positive' | 'negative' | 'muted';
  className?: string;
}) {
  const toneClass =
    tone === 'positive'
      ? 'text-emerald-700'
      : tone === 'negative'
        ? 'text-red-600'
        : tone === 'muted'
          ? 'text-slate-500'
          : 'text-slate-900';
  return <span className={`tabular-nums ${toneClass} ${className}`}>{money(value)}</span>;
}

/* ------------------------------------------------------------ DateRangeFilter */

export function DateRangeFilter({
  from,
  to,
  onChange,
}: {
  from: string;
  to: string;
  onChange: (range: { from: string; to: string }) => void;
}) {
  return (
    <>
      <div>
        <label className="label">From</label>
        <input
          type="date"
          className="input"
          value={from}
          onChange={(event) => onChange({ from: event.target.value, to })}
        />
      </div>
      <div>
        <label className="label">To</label>
        <input
          type="date"
          className="input"
          value={to}
          onChange={(event) => onChange({ from, to: event.target.value })}
        />
      </div>
    </>
  );
}

/* -------------------------------------------------------------------- Tabs */

export function Tabs({
  tabs,
  active,
  onChange,
}: {
  tabs: { key: string; label: string; count?: number }[];
  active: string;
  onChange: (key: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1 border-b border-slate-200 px-3">
      {tabs.map((tab) => (
        <button
          key={tab.key}
          type="button"
          onClick={() => onChange(tab.key)}
          className={`-mb-px border-b-2 px-2.5 py-2 text-[12px] font-medium ${
            active === tab.key
              ? 'border-brand-600 text-brand-700'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          {tab.label}
          {tab.count !== undefined ? (
            <span className="ml-1 rounded bg-slate-100 px-1 text-[10px] text-slate-600">{tab.count}</span>
          ) : null}
        </button>
      ))}
    </div>
  );
}

/* -------------------------------------------------------------- CopyButton */

/**
 * Copy text to the clipboard.
 *
 * The async Clipboard API (`navigator.clipboard`) only exists in secure
 * contexts and needs the `clipboard-write` permission, so it can be missing or
 * rejected when the app is served over plain HTTP or embedded in an iframe
 * (preview panels). In that case we fall back to the legacy
 * `document.execCommand('copy')` path, which works from a user gesture.
 */
async function copyTextToClipboard(value: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Blocked or unavailable — try the legacy path below.
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = value;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '0';
    textarea.style.left = '0';
    textarea.style.width = '1px';
    textarea.style.height = '1px';
    textarea.style.padding = '0';
    textarea.style.border = '0';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);

    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, textarea.value.length);
    const copied = document.execCommand('copy');
    document.body.removeChild(textarea);
    previousFocus?.focus();

    return copied;
  } catch {
    return false;
  }
}

type CopyStatus = 'idle' | 'copied' | 'failed';

export function CopyButton({ value, label = 'Copy' }: { value: string; label?: string }) {
  const [status, setStatus] = useState<CopyStatus>('idle');
  const resetTimer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(resetTimer.current), []);

  const handleCopy = async () => {
    const copied = await copyTextToClipboard(value);
    window.clearTimeout(resetTimer.current);
    setStatus(copied ? 'copied' : 'failed');
    resetTimer.current = window.setTimeout(() => setStatus('idle'), copied ? 2000 : 4000);
  };

  if (status === 'failed') {
    return (
      <Button
        size="sm"
        variant="danger"
        onClick={handleCopy}
        title="The browser blocked clipboard access. Click to retry, or select the text and press Ctrl+C."
      >
        <AlertCircle className="h-3.5 w-3.5" /> Copy failed — retry
      </Button>
    );
  }

  return (
    <Button size="sm" onClick={handleCopy}>
      {status === 'copied' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
      {status === 'copied' ? 'Copied' : label}
    </Button>
  );
}

/* ------------------------------------------------------------ Simple table */

export function KeyValue({ items }: { items: { label: string; value: ReactNode }[] }) {
  const rows = useMemo(() => items, [items]);
  return (
    <dl className="divide-y divide-slate-100">
      {rows.map((item) => (
        <div key={item.label} className="flex items-start justify-between gap-4 py-1.5">
          <dt className="text-[12px] text-slate-500">{item.label}</dt>
          <dd className="text-right text-[12px] font-medium text-slate-800">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
