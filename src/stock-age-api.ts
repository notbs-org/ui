import type { Preferences } from './preferences';
import { ownerRead, type OwnerRead } from './owner-client';
import { partFigure } from './part-quantity';
import { warehouseGrants } from './warehouse-api';
import { stockDirectoryRead } from './article-insights-api';

export const stockAgeRoute = '/stock-ages';
export const stockAgeGrants = [
  stockDirectoryRead,
  warehouseGrants.journal,
] as const;
export const stockAgeSorts = ['slowest', 'oldest'] as const;
export type StockAgeSort = (typeof stockAgeSorts)[number];

/** How long an article's stock has been there and when it last moved. */
export interface StockAge {
  sku: string;
  /** What the article is counted in. */
  unit: string;
  onHand: number;
  since: string | null;
  days: number | null;
  lastIssue: string | null;
  idle: number | null;
  issuedLastYear: number;
  /** The article's first booking; null when there is none or not all are read. */
  recordedSince: string | null;
  /** The recorded receipts do not cover all stock: it is older still. */
  atLeast: boolean;
}
export interface StockAges {
  rows: StockAge[];
  total: number;
}

const record = (value: unknown) =>
  value && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : null;
const day = (value: unknown): value is string | null =>
  value === null ||
  (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value));
const days = (value: unknown): value is number | null =>
  value === null || (Number.isSafeInteger(value) && (value as number) >= 0);

function decodeAge(value: unknown): StockAge | null {
  const row = record(value);
  if (!row || typeof row['sku'] !== 'string') return null;
  const onHand = partFigure(row['on_hand']);
  const issued = partFigure(row['issued_last_year']);
  const {
    in_stock_since: since,
    days_in_stock: inStock,
    last_issue: lastIssue,
    days_without_issue: idle,
    at_least: atLeast,
    recorded_since: recordedSince,
  } = row;
  return onHand &&
    issued?.unit === onHand.unit &&
    day(since) &&
    days(inStock) &&
    day(lastIssue) &&
    days(idle) &&
    day(recordedSince) &&
    typeof atLeast === 'boolean'
    ? {
        sku: row['sku'],
        unit: onHand.unit,
        onHand: onHand.value,
        since,
        days: inStock,
        lastIssue,
        idle,
        issuedLastYear: issued.value,
        recordedSince,
        atLeast,
      }
    : null;
}

export function readStockAges(
  asked: { sku?: string; sort?: StockAgeSort; minDays?: number },
  headers: Record<string, string>,
  signal: AbortSignal,
): Promise<OwnerRead<StockAges>> {
  const query = new URLSearchParams({ limit: '100' });
  if (asked.sku) query.set('sku', asked.sku);
  if (asked.sort) query.set('sort', asked.sort);
  if (asked.minDays) query.set('min_days', String(asked.minDays));
  return ownerRead(
    `/v1/inventory/stock/ages?${query}`,
    { headers, signal },
    (value) => {
      const page = record(value);
      if (!page || !Array.isArray(page['rows'])) return null;
      const rows = page['rows'].map(decodeAge);
      return Number.isSafeInteger(page['total']) &&
        rows.every((row) => row !== null)
        ? { rows, total: page['total'] as number }
        : null;
    },
  );
}

/** The day of the first booking when it is less than a year ago: the use of the
 * last 12 months then covers only the time since. */
export const youngRecord = ({ recordedSince }: StockAge) =>
  recordedSince && Date.now() - Date.parse(recordedSince) < 365 * 86_400_000
    ? recordedSince
    : null;

/** For how many months the stock lasts at the use of the last 12 months. */
export const monthsLeft = ({ onHand, issuedLastYear }: StockAge) =>
  issuedLastYear ? (onHand * 12) / issuedLastYear : null;

export function rangeText(
  t: ReturnType<Preferences['t']>,
  locale: string,
  row: StockAge,
) {
  const months = monthsLeft(row);
  if (months === null) return '—';
  return t(
    months < 1
      ? 'stockAgesBelowMonth'
      : months < 1.5
        ? 'stockAgesMonth'
        : 'stockAgesMonths',
  ).replace('{months}', Math.round(months).toLocaleString(locale));
}
