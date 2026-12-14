/** Format integer paise as INR. Values arrive as strings to avoid precision loss. */
export function money(value: string | number | null | undefined, options?: { compact?: boolean }): string {
  if (value === null || value === undefined || value === '') return '₹0.00';
  const raw = typeof value === 'number' ? Math.round(value) : value;
  let amount: bigint;
  try {
    amount = BigInt(raw);
  } catch {
    return '₹0.00';
  }
  const negative = amount < 0n;
  const abs = negative ? -amount : amount;
  const rupees = abs / 100n;
  const paise = (abs % 100n).toString().padStart(2, '0');
  const digits = rupees.toString();
  let grouped = digits;
  if (digits.length > 3) {
    const last3 = digits.slice(-3);
    const rest = digits.slice(0, -3);
    grouped = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + last3;
  }
  if (options?.compact && rupees >= 10000000n) {
    return `${negative ? '-' : ''}₹${(Number(rupees) / 10000000).toFixed(2)} Cr`;
  }
  if (options?.compact && rupees >= 100000n) {
    return `${negative ? '-' : ''}₹${(Number(rupees) / 100000).toFixed(2)} L`;
  }
  return `${negative ? '-' : ''}₹${grouped}.${paise}`;
}

export function rupeesToPaise(value: string | number): number {
  const raw = String(value).trim();
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) return 0;
  const [whole, fraction = ''] = raw.split('.');
  return Number(whole) * 100 + Number((fraction + '00').slice(0, 2));
}

export function paiseToRupees(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '';
  const amount = BigInt(typeof value === 'number' ? Math.round(value) : value);
  const whole = amount / 100n;
  const fraction = (amount % 100n).toString().padStart(2, '0');
  return `${whole.toString()}.${fraction}`;
}

export function dateTime(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function dateOnly(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function titleCase(value: string): string {
  return value
    .toLowerCase()
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export function shortRef(value: string | null | undefined): string {
  if (!value) return '—';
  return value.length > 18 ? `${value.slice(0, 18)}…` : value;
}
