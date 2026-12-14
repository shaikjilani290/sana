/**
 * Money helpers.
 *
 * All monetary values are stored as integer paise in MySQL BIGINT columns.
 * TypeORM returns BIGINT values as strings, so every computation in this
 * codebase is done with BigInt. Floating point arithmetic is never used for
 * financial values.
 */

export type Paise = string;

export function toPaise(value: string | number | bigint | null | undefined): bigint {
  if (value === null || value === undefined || value === '') return 0n;
  return BigInt(typeof value === 'number' ? Math.round(value) : value);
}

export function paise(value: bigint): string {
  return value.toString();
}

/** Truncate a DECIMAL string ("1000.0000") to whole units without floating point. */
export function decimalToInteger(value: string | number | null | undefined): bigint {
  if (value === null || value === undefined || value === '') return 0n;
  const raw = String(value).trim();
  const whole = raw.split('.')[0];
  return BigInt(whole === '' || whole === '-' ? '0' : whole);
}

/** Parse a decimal percentage ("7.5") into basis points (750 = 7.50%). */
export function percentToBasisPoints(percent: string | number): bigint {
  const raw = typeof percent === 'number' ? percent.toString() : percent.trim();
  if (raw === '') return 0n;
  if (!/^\d+(\.\d{1,4})?$/.test(raw)) {
    throw new Error(`Invalid percentage value: ${raw}`);
  }
  const [whole, fraction = ''] = raw.split('.');
  const padded = (fraction + '0000').slice(0, 4);
  return BigInt(whole) * 10000n + BigInt(padded);
}

/**
 * Percentage units: 1,000,000 units = 100%, so 5% = 50,000 units and 0.5% = 5,000 units.
 * This keeps four decimal places of percentage precision with integer maths only.
 */
export const PERCENT_UNIT = 1000000n;

/** Percentage of an amount, rounded down to the nearest paise. */
export function applyBasisPoints(amount: bigint, basisPoints: bigint): bigint {
  if (amount <= 0n || basisPoints <= 0n) return 0n;
  return (amount * basisPoints) / PERCENT_UNIT;
}

/** Format integer paise as an INR display string with Indian digit grouping. */
export function formatPaise(value: string | number | bigint | null | undefined): string {
  const amount = toPaise(value as any);
  const negative = amount < 0n;
  const abs = negative ? -amount : amount;
  const rupees = abs / 100n;
  const fraction = (abs % 100n).toString().padStart(2, '0');
  const grouped = rupees
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ',')
    .replace(/^(\d+?)(,\d{3})*$/, (match) => {
      // Indian grouping: last three digits, then groups of two.
      const digits = match.replace(/,/g, '');
      if (digits.length <= 3) return digits;
      const last3 = digits.slice(-3);
      const rest = digits.slice(0, -3);
      return rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + last3;
    });
  return `${negative ? '-' : ''}₹${grouped}.${fraction}`;
}

/** BigInt transformer for BIGINT columns so JSON serialisation stays lossless. */
export const bigIntTransformer = {
  to(value: string | number | bigint | null | undefined): string | null {
    if (value === null || value === undefined) return null;
    return value.toString();
  },
  from(value: string | number | bigint | null | undefined): string | null {
    if (value === null || value === undefined) return null;
    return value.toString();
  },
};

/** Safe capacity calculation: sum(width^level) for level 1..height. */
export function matrixCapacity(width: number, height: number): bigint {
  let total = 0n;
  let levelSize = 1n;
  const w = BigInt(width);
  for (let level = 1; level <= height; level++) {
    levelSize *= w;
    total += levelSize;
  }
  return total;
}
