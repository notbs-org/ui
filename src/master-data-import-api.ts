import { purchase, type ProposalLine } from './workspace-proposal-api';
import { partQuantity, type PartQuantity } from './part-quantity';
import { isArticleId } from './article-api';
import { readBoundedJson } from './bounded-json';
import {
  ownerRead,
  ownerWrite,
  type OwnerRead,
  type OwnerWrite,
} from './owner-client';

// Spreadsheet imports: Master Data partners and Articles (core#682) and
// Inventory opening or counted stock (core#683). A file is checked first;
// nothing is written before the import is applied.
export const importRoute = '/master-data/import';
export const stockImportRoute = '/stock/import';
export const importGrants = {
  check: 'master-data.import.check',
  apply: 'master-data.import.apply',
} as const;
export const stockCorrectionGrants = {
  read: 'inventory.reservation.read',
  write: 'inventory.stock-correction.write',
} as const;
export const importLimit = 1024 * 1024;

export const xlsxType =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const importAccept = `.csv,text/csv,.xlsx,${xlsxType}`;

// The column templates the owners read (master-data-v1.yaml checkImport,
// inventory-v1.yaml checkStockImport).
export const importTemplates = {
  partners: [
    'code',
    'name',
    'roles',
    'contact',
    'street',
    'postal_code',
    'city',
    'country',
    'payment_days',
    'currency',
    'language',
  ],
  articles: [
    'sku',
    'name',
    'kind',
    'unit',
    'stock_unit',
    'currency',
    'sales_price',
    'purchase_price',
    'price_per',
    'supplier_code',
    'lead_time_days',
    'supplier_article_number',
    'minimum_stock',
    'vat_percent',
    'class',
    'attributes',
    'tags',
  ],
  stock: ['sku', 'quantity', 'product_revision', 'location', 'reason'],
} as const;

export type ImportKind = keyof typeof importTemplates;
export type ImportSource = 'master' | 'stock';
export const rowStatuses = [
  'new',
  'changed',
  'unchanged',
  'error',
  'created',
  'updated',
  'booked',
] as const;
export type RowStatus = (typeof rowStatuses)[number];
export const changeFields = [
  'roles',
  'address',
  'name',
  'contact',
  'payment_days',
  'currency',
  'language',
  'kind',
  'sales_price',
  'purchase_price',
  'preferred_supplier',
  'supplier_article_number',
  'minimum_stock',
  'vat_percent',
  'tariff_number',
  'origin_country',
  'net_weight_kg',
  'class',
  'attributes',
  'tags',
] as const;
export type ChangeField = (typeof changeFields)[number];
/** A changed field, or one the row clears (`sales_price: cleared`). */
export interface ImportChange {
  field: ChangeField;
  cleared: boolean;
}

/** An attribute's value before and after; nothing before for a new one, nothing
 * after for one that is taken away. */
export interface AttributeChange {
  name: string;
  before?: string;
  after?: string;
}

/** A Sales order that gives reserved pieces back, with how much. */
export interface Withdrawal {
  orderId: string;
  quantity: PartQuantity;
}
export interface ImportRow {
  row: number;
  key: string;
  status: RowStatus;
  changes: ImportChange[];
  /** Each attribute the row sets, before and after. */
  attributes: AttributeChange[];
  /** How the article is bought, before and after. */
  purchase: ProposalLine;
  errors: string[];
  // Stock rows: the revision, and what was expected and counted.
  revision?: string;
  expected?: PartQuantity;
  counted?: PartQuantity;
  /** The shelf the pieces go to; `new` when it is still to be created. */
  location?: { code: string; name: string; new: boolean };
}
export type ImportCounts = Partial<Record<RowStatus, number>>;
export interface ImportReport {
  counts: ImportCounts;
  rows: ImportRow[];
}
export interface SpreadsheetImport {
  id: string;
  kind: ImportKind;
  created_at: string;
  ignored_columns: string[];
  // Stock: rows without a quantity, which count nothing.
  uncounted: number;
  check: ImportReport;
  // Stock: the orders that give reserved pieces back when it is applied.
  withdrawals: Withdrawal[];
  result: (ImportReport & { applied_at: string }) | null;
}

/** An upload the owner could not read: too large, not CSV/XLSX, or a file
 * whose header or rows it rejects (`detail` is the owner's reason). */
export type ImportUpload =
  | { kind: 'ok'; value: SpreadsheetImport }
  | { kind: 'too-large' | 'type' | 'denied' | 'unavailable' | 'conflict' }
  | { kind: 'unreadable'; detail: string };

const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const count = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
/** Pieces come as a plain number, anything else with its unit. */
const stockAmount = (value: unknown): PartQuantity | null =>
  count(value) ? { value: `${value}`, unit: 'EA' } : partQuantity(value);
const instant = (value: unknown): value is string =>
  typeof value === 'string' && !Number.isNaN(Date.parse(value));
const strings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((entry) => typeof entry === 'string');

function decodeWithdrawals(value: unknown): Withdrawal[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 500) return null;
  const decoded = value.map((entry) => {
    if (!record(entry)) return null;
    const { sales_order_id: order } = entry;
    const quantity = stockAmount(entry['quantity']);
    return typeof order === 'string' &&
      isArticleId(order) &&
      quantity &&
      quantity.value !== '0'
      ? { orderId: order.toLowerCase(), quantity }
      : null;
  });
  return decoded.every(Boolean) ? (decoded as Withdrawal[]) : null;
}

function decodeChange(value: string): ImportChange | null {
  const [name, suffix, ...rest] = value.split(': ');
  const field = changeFields.find((known) => known === name);
  return field && (suffix === undefined || suffix === 'cleared') && !rest.length
    ? { field, cleared: suffix === 'cleared' }
    : null;
}

const optionalText = (value: unknown): value is string | undefined =>
  value === undefined || typeof value === 'string';
export function decodeAttributeChanges(
  value: unknown,
): AttributeChange[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return null;
  const decoded: AttributeChange[] = [];
  for (const entry of value) {
    if (!record(entry) || typeof entry['name'] !== 'string') return null;
    const { name, before, after } = entry;
    if (!optionalText(before) || !optionalText(after)) return null;
    decoded.push({
      name: name as string,
      ...(before === undefined ? {} : { before }),
      ...(after === undefined ? {} : { after }),
    });
  }
  return decoded;
}
/** `Rated power 1.5 KW → 2 KW`; a value that is taken away becomes `–`. */
export const attributeChangeText = ({
  name,
  before,
  after,
}: AttributeChange) =>
  before === undefined
    ? `${name} ${after ?? '–'}`
    : `${name} ${before} → ${after ?? '–'}`;

const isPlace = (
  value: unknown,
): value is { code: string; name: string; new: boolean } =>
  record(value) &&
  typeof value['code'] === 'string' &&
  typeof value['name'] === 'string' &&
  typeof value['new'] === 'boolean';

function decodeRow(
  value: unknown,
  statuses: readonly RowStatus[],
): ImportRow | null {
  if (!record(value)) return null;
  const { row, key, status, changes = [], errors = [] } = value;
  const { product_revision: revision, location } = value;
  const expected = stockAmount(value['expected']);
  const counted = stockAmount(value['counted']);
  const attributes = decodeAttributeChanges(value['attributes']);
  const changed = strings(changes) ? changes.map(decodeChange) : [null];
  if (
    !count(row) ||
    typeof key !== 'string' ||
    !statuses.includes(status as RowStatus) ||
    !attributes ||
    !changed.every((change) => change !== null) ||
    !strings(errors) ||
    (revision !== undefined &&
      revision !== null &&
      typeof revision !== 'string') ||
    (value['expected'] !== undefined && !expected) ||
    (value['counted'] !== undefined && !counted) ||
    (location !== undefined && !isPlace(location))
  )
    return null;
  return {
    row,
    key,
    status: status as RowStatus,
    changes: changed,
    attributes,
    purchase: purchase(value['purchase']),
    errors,
    ...(typeof revision === 'string' && revision ? { revision } : {}),
    ...(expected ? { expected } : {}),
    ...(counted ? { counted } : {}),
    ...(isPlace(location) ? { location } : {}),
  };
}

function decodeReport(
  value: unknown,
  statuses: readonly RowStatus[],
): ImportReport | null {
  if (!record(value) || !record(value['counts'])) return null;
  const counts = value['counts'];
  if (!statuses.every((status) => count(counts[status]))) return null;
  const rows = value['rows'];
  if (!Array.isArray(rows)) return null;
  const decoded = rows.map((row) => decodeRow(row, statuses));
  if (decoded.some((row) => row === null)) return null;
  return {
    counts: Object.fromEntries(
      statuses.map((status) => [status, counts[status]]),
    ) as ImportCounts,
    rows: decoded as ImportRow[],
  };
}

const checkStatuses: Record<ImportSource, readonly RowStatus[]> = {
  master: ['new', 'changed', 'unchanged', 'error', 'created', 'updated'],
  stock: ['new', 'changed', 'unchanged', 'error'],
};
const resultStatuses: Record<ImportSource, readonly RowStatus[]> = {
  master: checkStatuses.master,
  stock: ['booked', 'unchanged', 'error'],
};

export function decodeImport(
  value: unknown,
  source: ImportSource,
): SpreadsheetImport | null {
  if (!record(value)) return null;
  const { id, kind, created_at, ignored_columns, result } = value;
  const { uncounted_rows: uncounted = 0 } = value;
  const check = decodeReport(value['check'], checkStatuses[source]);
  const withdrawals =
    source === 'stock' && record(value['check'])
      ? decodeWithdrawals(value['check']['withdrawals'])
      : [];
  if (
    typeof id !== 'string' ||
    !isArticleId(id) ||
    (source === 'master'
      ? kind !== 'partners' && kind !== 'articles'
      : kind !== 'stock') ||
    !instant(created_at) ||
    !strings(ignored_columns) ||
    !count(uncounted) ||
    !check ||
    !withdrawals
  )
    return null;
  let applied: SpreadsheetImport['result'] = null;
  if (result !== null) {
    const report = decodeReport(result, resultStatuses[source]);
    if (!report || !record(result) || !instant(result['applied_at']))
      return null;
    applied = { ...report, applied_at: result['applied_at'] };
  }
  return {
    id: id.toLowerCase(),
    kind: kind as ImportKind,
    created_at,
    ignored_columns,
    uncounted,
    check,
    withdrawals,
    result: applied,
  };
}

const paths: Record<ImportSource, string> = {
  master: '/v1/imports',
  stock: '/v1/inventory/stock-imports',
};
const call = (headers: Record<string, string>, signal: AbortSignal) => ({
  headers,
  signal,
});

/** A heading Inventory reads as the stock or its shelf, as its stock import does. */
const stockHeading = (heading: string) =>
  [
    ...['quantity', 'counted', 'stock', 'menge', 'bestand', 'anzahl'],
    ...['location', 'shelf', 'bin', 'lagerplatz', 'lagerort', 'platz', 'regal'],
  ].includes(heading.trim().toLowerCase());
/** The columns nobody reads when stock is taken from the same file. */
export const withoutStock = (columns: readonly string[]) =>
  columns.filter((heading) => !stockHeading(heading));

/** The media type the owners read for this file, or null. */
export function importType(file: File) {
  const name = file.name.toLowerCase();
  if (name.endsWith('.xlsx') || file.type === xlsxType) return xlsxType;
  if (name.endsWith('.csv') || file.type === 'text/csv') return 'text/csv';
  return null;
}

/** Upload one file and get its check; nothing is written yet. */
export async function checkImport(
  file: File,
  headers: Record<string, string>,
  signal: AbortSignal,
  source: ImportSource = 'master',
): Promise<ImportUpload> {
  const type = importType(file);
  if (!type) return { kind: 'type' };
  if (file.size > importLimit) return { kind: 'too-large' };
  try {
    const response = await fetch(paths[source], {
      method: 'POST',
      headers: { ...headers, Accept: 'application/json', 'Content-Type': type },
      body: file,
      signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
      cache: 'no-store',
      redirect: 'error',
    });
    if (response.ok) {
      const value = decodeImport(await readBoundedJson(response), source);
      return value ? { kind: 'ok', value } : { kind: 'unavailable' };
    }
    if (response.status === 401 || response.status === 403)
      return { kind: 'denied' };
    if (response.status === 409) return { kind: 'conflict' };
    if (response.status === 413) return { kind: 'too-large' };
    if (response.status === 415) return { kind: 'type' };
    if (response.status === 422) {
      const problem = await readBoundedJson(response, 8192).catch(() => null);
      const detail = record(problem) ? problem['detail'] : undefined;
      return typeof detail === 'string' && detail.trim()
        ? { kind: 'unreadable', detail: detail.trim() }
        : { kind: 'type' };
    }
    void response.body?.cancel().catch(() => undefined);
    return { kind: 'unavailable' };
  } catch {
    return { kind: 'unavailable' };
  }
}

/** `missing` when the import is unknown in this scope. */
export function readImport(
  id: string,
  headers: Record<string, string>,
  signal: AbortSignal,
  source: ImportSource = 'master',
): Promise<OwnerRead<SpreadsheetImport>> {
  return ownerRead(
    `${paths[source]}/${encodeURIComponent(id)}`,
    call(headers, signal),
    (value) => decodeImport(value, source),
  );
}

/** Write the import; a repeat answers the recorded result. `conflict` while
 * another apply of it runs (Master Data) or without a warehouse (Inventory). */
export function applyImport(
  id: string,
  headers: Record<string, string>,
  signal: AbortSignal,
  source: ImportSource = 'master',
): Promise<OwnerWrite<SpreadsheetImport>> {
  return ownerWrite(
    `${paths[source]}/${encodeURIComponent(id)}/apply`,
    {},
    { ...call(headers, signal), timeout: 120000 },
    (value) => decodeImport(value, source),
  );
}

/** What the person may bring along with articles. */
export interface TemplateRights {
  purchasePrices: boolean;
  units: boolean;
  stock: boolean;
}

/** The columns of a template; without purchase prices and stock units for
 * someone who may not set them, as Master Data refuses a row that names one, and with the opening
 * stock for someone who may book it. */
export function templateColumns(
  kind: ImportKind,
  { purchasePrices, units, stock }: TemplateRights,
): string[] {
  return [
    ...importTemplates[kind].filter(
      (column) =>
        (purchasePrices || column !== 'purchase_price') &&
        (units || column !== 'stock_unit'),
    ),
    ...(kind === 'articles' && stock ? ['quantity', 'location'] : []),
  ];
}

/** A download link to the template: a CSV with its header row. */
export function templateHref(kind: ImportKind, rights: TemplateRights) {
  return `data:text/csv;charset=utf-8,${encodeURIComponent(
    `${templateColumns(kind, rights).join(',')}\r\n`,
  )}`;
}
