/** How much of a part: whole pieces, or an exact measure such as 2.35 M. */
export interface PartQuantity {
  value: string;
  unit: string;
}

const measure = /^(?:0|[1-9]\d{0,39})(?:\.\d{0,2}[1-9])?$/;
const code = /^[A-Z][A-Z0-9_-]{0,15}$/;

export const isMeasure = (value: unknown, unit: unknown): value is string =>
  typeof value === 'string' &&
  measure.test(value) &&
  (unit !== 'EA' || !value.includes('.'));

export const isUnit = (value: unknown): value is string =>
  typeof value === 'string' && code.test(value);

export function partQuantity(value: unknown): PartQuantity | null {
  if (value === null || typeof value !== 'object') return null;
  const { value: amount, unit } = value as Record<string, unknown>;
  return isUnit(unit) && isMeasure(amount, unit)
    ? { value: amount, unit }
    : null;
}

/** The same with a sign: what a count found more or less. */
export const isDifference = (value: unknown, unit: unknown): value is string =>
  typeof value === 'string' &&
  value !== '-0' &&
  isMeasure(value.replace(/^-/, ''), unit);

/** The figure of a quantity that has to be in this unit. */
export function amountIn(value: unknown, unit: string): string | null {
  const read = partQuantity(value);
  return read?.unit === unit ? read.value : null;
}

/** Above zero, as the parts of an assembly are. */
export function usedQuantity(value: unknown): PartQuantity | null {
  const used = partQuantity(value);
  return used && used.value !== '0' ? used : null;
}

/** A figure that is calculated with, in the unit beside it. */
export interface PartFigure {
  value: number;
  unit: string;
}

export function partFigure(value: unknown): PartFigure | null {
  const read = partQuantity(value);
  return read ? { value: Number(read.value), unit: read.unit } : null;
}

/** Sums and differences stay exact: nothing is finer than a thousandth. */
export const exact = (value: number) => Math.round(value * 1000) / 1000;

/** What a person typed: whole numbers for pieces, at most three decimals for
 * anything else, up to 1,000,000; null when it is not that. "1.000" of a
 * German and "1,000" of an English reader may mean a thousand: refused
 * rather than guessed. */
export function typedQuantity(
  text: string,
  unit: string,
  locale: string,
): string | null {
  const typed = text.trim();
  const grouped = locale.startsWith('de') ? /\.\d{3}$/ : /,\d{3}$/;
  if (
    !(unit === 'EA' ? /^\d{1,7}$/ : /^\d{1,7}(?:[.,]\d{1,3})?$/).test(typed) ||
    grouped.test(typed)
  )
    return null;
  const amount = Number(typed.replace(',', '.'));
  return amount > 0 && amount <= 1_000_000 ? String(amount) : null;
}

/** The same for a count, which may find nothing. */
export const typedCount = (text: string, unit: string, locale: string) =>
  /^0+$/.test(text.trim()) ? '0' : typedQuantity(text, unit, locale);

/** The figure as the reader types it: a comma in German, never grouped. */
export const quantityInput = (value: string, locale: string) =>
  locale.startsWith('de') ? value.replace('.', ',') : value;
