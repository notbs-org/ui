import { ownerRead, type OwnerCall, type OwnerRead } from './owner-client';
import {
  decodeRecordRef,
  decodeTimeline,
  type OwnerText,
  type RecordRef,
  type TimelineEntry,
} from './record-file-api';

// The customer and supplier file (Kundenakte, Lieferantenakte, core#866):
// what is going on with one business partner, put together by the
// workspace from the owners' APIs with the reader's own token.
export const partnerFilePath = (id: string) =>
  `/v1/workspace/partners/${encodeURIComponent(id)}/file`;

export type FigureKey =
  | 'revenue'
  | 'open_items'
  | 'open_orders'
  | 'open_quotations'
  | 'open_purchase_orders'
  | 'delivery_reliability'
  | 'open_supplier_invoices';
const figureKeys: readonly FigureKey[] = [
  'revenue',
  'open_items',
  'open_orders',
  'open_quotations',
  'open_purchase_orders',
  'delivery_reliability',
  'open_supplier_invoices',
];

export interface Money {
  readonly amount: string;
  readonly currency: string;
}

export interface Figure {
  readonly key: FigureKey;
  readonly year?: number;
  readonly count?: number;
  readonly amounts: readonly Money[];
  /** Open purchase orders: what is still to come, per currency. */
  readonly outstanding: readonly Money[];
  readonly overdue?: number;
  readonly of?: number;
  readonly percent?: number;
  /** What came in each month, oldest first; empty where unknown. */
  readonly history: readonly FigureMonthRead[];
}

export interface FigureMonthRead {
  readonly month: string;
  readonly count: number;
  readonly amounts: readonly Money[];
  readonly of?: number;
}

export interface PartnerException {
  readonly severity: 'info' | 'warning' | 'problem';
  readonly record: RecordRef;
  readonly title: OwnerText;
  readonly next?: OwnerText;
  readonly due?: string;
}

export type FileSection =
  | 'quotations'
  | 'orders'
  | 'invoices'
  | 'purchase_orders'
  | 'goods_receipts'
  | 'supplier_invoices'
  | 'service_cases'
  | 'notes'
  | 'mail';
const sections: readonly FileSection[] = [
  'quotations',
  'orders',
  'invoices',
  'purchase_orders',
  'goods_receipts',
  'supplier_invoices',
  'service_cases',
  'notes',
  'mail',
];

export interface Omitted {
  readonly section: FileSection;
  readonly reason: 'denied' | 'unavailable';
}

export interface PartnerFile {
  readonly partner: {
    readonly id: string;
    readonly code: string;
    readonly name: string;
    readonly roles: readonly string[];
  };
  readonly figures: readonly Figure[];
  readonly exceptions: readonly PartnerException[];
  readonly entries: readonly TimelineEntry[];
  readonly nextBefore: string | null;
  readonly omitted: readonly Omitted[];
}

const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown, max = 500): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= max;
const count = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 0;
const day = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
const decimal = (value: unknown): value is string =>
  typeof value === 'string' && /^-?\d{1,18}(?:\.\d{1,6})?$/.test(value);

function list<T>(value: unknown, decode: (item: unknown) => T | null) {
  if (!Array.isArray(value) || value.length > 1000) return null;
  const items: T[] = [];
  for (const item of value) {
    const decoded = decode(item);
    // A figure, exception or note this UI does not know yet is left out.
    if (decoded !== null) items.push(decoded);
  }
  return items;
}

function ownerText(value: unknown): OwnerText | null {
  if (!object(value) || !text(value['key'], 100) || !text(value['text']))
    return null;
  const params: Record<string, string> = {};
  if (object(value['params']))
    for (const [name, param] of Object.entries(value['params']))
      if (typeof param === 'string' && param.length <= 500)
        params[name] = param;
  return { key: value['key'], params, text: value['text'] };
}

function figure(value: unknown): Figure | null {
  if (!object(value)) return null;
  const key = figureKeys.find((known) => known === value['key']);
  if (!key) return null;
  const money = (item: unknown) =>
    object(item) && decimal(item['amount']) && text(item['currency'], 3)
      ? { amount: item['amount'], currency: item['currency'] }
      : null;
  const amounts = list(value['amounts'] ?? [], money);
  const outstanding = list(value['outstanding'] ?? [], money);
  const history = list(
    value['history'] ?? [],
    (item): FigureMonthRead | null =>
      object(item) &&
      typeof item['month'] === 'string' &&
      /^\d{4}-(0[1-9]|1[0-2])$/.test(item['month']) &&
      count(item['count'])
        ? {
            month: item['month'],
            count: item['count'],
            amounts: list(item['amounts'] ?? [], money) ?? [],
            ...(count(item['of']) ? { of: item['of'] } : {}),
          }
        : null,
  );
  return {
    key,
    amounts: amounts ?? [],
    outstanding: outstanding ?? [],
    history: history ?? [],
    ...(count(value['year']) ? { year: value['year'] } : {}),
    ...(count(value['count']) ? { count: value['count'] } : {}),
    ...(count(value['overdue']) ? { overdue: value['overdue'] } : {}),
    ...(count(value['of']) ? { of: value['of'] } : {}),
    ...(count(value['percent']) && value['percent'] <= 100
      ? { percent: value['percent'] }
      : {}),
  };
}

function exception(value: unknown): PartnerException | null {
  if (!object(value)) return null;
  const record = decodeRecordRef(value['record']);
  const title = ownerText(value['title']);
  const severity = (['info', 'warning', 'problem'] as const).find(
    (known) => known === value['severity'],
  );
  if (!record || !title || !severity) return null;
  const next = ownerText(value['next']);
  return {
    severity,
    record,
    title,
    ...(next ? { next } : {}),
    ...(day(value['due']) ? { due: value['due'] } : {}),
  };
}

export function decodePartnerFile(value: unknown): PartnerFile | null {
  if (!object(value) || !object(value['partner'])) return null;
  const partner = value['partner'];
  const id = decodeRecordRef({ kind: 'partner', id: partner['id'] })?.id;
  const roles = list(partner['roles'], (role) =>
    text(role, 32) ? role : null,
  );
  // The entries share the record timeline's shape and checks.
  const timeline = decodeTimeline({
    record: { kind: 'partner', id: partner['id'] },
    entries: value['entries'],
  });
  const figures = list(value['figures'], figure);
  const exceptions = list(value['exceptions'], exception);
  const omitted = list(value['omitted'], (item) => {
    if (!object(item)) return null;
    const section = sections.find((known) => known === item['section']);
    const reason = (['denied', 'unavailable'] as const).find(
      (known) => known === item['reason'],
    );
    return section && reason ? { section, reason } : null;
  });
  const next = value['next_before'];
  if (
    !id ||
    !text(partner['code'], 64) ||
    !text(partner['name'], 300) ||
    !roles ||
    !timeline ||
    !figures ||
    !exceptions ||
    !omitted ||
    (next !== null && !text(next, 200))
  )
    return null;
  return {
    partner: {
      id,
      code: partner['code'],
      name: partner['name'],
      roles,
    },
    figures,
    exceptions,
    entries: timeline.entries,
    nextBefore: next,
    omitted,
  };
}

/** One page of the partner file; `before` reads the entries after it. */
export const readPartnerFile = (
  id: string,
  before: string | null,
  call: OwnerCall,
): Promise<OwnerRead<PartnerFile>> =>
  ownerRead(
    `${partnerFilePath(id)}?limit=30${
      before ? `&before=${encodeURIComponent(before)}` : ''
    }`,
    call,
    decodePartnerFile,
  );
