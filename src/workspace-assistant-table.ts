import {
  Component,
  DestroyRef,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import { columnLabel } from './assistant-columns';
import { bomExplorerRoute } from './bom-explorer-api';
import { validRevision, validSku, type RevisionPin } from './bom-pin';
import type { Message } from './messages';
import {
  downloadExport,
  exportFileOf,
  exportStartSide,
  openItemsRoute,
  taxAdvisorExportRoute,
  type Direction,
  type ExportFile,
  type ExportFileRun,
} from './open-items-api';
import { Preferences } from './preferences';
import { purchaseDirectoryRoute } from './purchase-directory-api';
import { articleBySkuRoute } from './record-link';
import { RecordList, RecordCell } from './record-list';
import { isDirectoryId, salesOrdersRoute } from './sales-api';
import { saveBlob, salesInvoicesRoute } from './sales-invoice-api';
import { salesQuotationsRoute } from './sales-quotation-api';
import { serviceCasesRoute } from './service-case-api';
import { deliveredUnitsRoute } from './delivered-unit-api';
import { recurringInvoicesRoute } from './service-invoice-api';
import { supplierInvoicesRoute } from './supplier-invoice-api';
import { exportPeriod, kindLabels } from './tax-advisor-export-dialog';
import { exportFileFrom, TableExport } from './table-export';
import { Feedback } from './ui';
import {
  Values,
  formatDate,
  formatDecimal,
  formatQuantity,
  formatUnitPrice,
  formatMoney,
} from './values';

// A typed result the assistant read with an owner's tool (core#725):
// columns with a type, rows keyed by column, and how many matched in all.
type ColumnType = 'text' | 'number' | 'money' | 'quantity' | 'date' | 'id';
export type AnswerColumn = { key: string; label: string; type: ColumnType };
type Cell =
  | null
  | { kind: 'text'; text: string }
  | { kind: 'number'; value: string }
  | { kind: 'money'; amount: string; currency: string; per: Quantity | null }
  | ({ kind: 'quantity' } & Quantity)
  | { kind: 'date'; date: string };
type Quantity = { value: string; unit: string };
export type AnswerTable = {
  columns: AnswerColumn[];
  rows: Cell[][];
  total: number;
  // The owner's record kind (`quotation`, `article`, …) and service.
  kind: string | null;
  service: string | null;
  // The version whose findings these are; they are listed on its own page.
  checked?: RevisionPin;
};

// Lists the whole result can be browsed in, by the table's record kind.
// Registry sends no route; a kind without a list here gets no link.
const listRoutes: Readonly<Record<string, string | undefined>> = {
  quotation: salesQuotationsRoute,
  sales_quotation: salesQuotationsRoute,
  order: salesOrdersRoute,
  sales_order: salesOrdersRoute,
  purchase_order: purchaseDirectoryRoute,
  purchase_line: purchaseDirectoryRoute,
  article: '/products',
  supplier_invoice: supplierInvoicesRoute,
  sales_invoice: salesInvoicesRoute,
  recurring_invoice: recurringInvoicesRoute,
  procurement_invoice: supplierInvoicesRoute,
  open_item: openItemsRoute,
  service_case: serviceCasesRoute,
};

// Codes in invoice results (core#847), by the table's record kind.
const codeLabels: Readonly<
  Record<string, Readonly<Record<string, Message>> | undefined>
> = {
  open_item: {
    customer_invoice: 'assistantCustomerInvoice',
    supplier_invoice: 'assistantSupplierInvoice',
    open: 'invoiceStatusOpen',
    partly_paid: 'invoiceStatusPartlyPaid',
    overdue: 'invoiceStatusOverdue',
  },
  recurring_invoice: {
    active: 'recurringActive',
    due: 'recurringDue',
    ended: 'recurringEnded',
  },
  service_case: {
    fault: 'serviceCaseFault',
    commissioning: 'unitKindCommissioning',
    open: 'serviceCaseOpen',
    'in work': 'serviceCaseInWork',
    done: 'serviceCaseDone',
  },
  invoice_export: {
    customer_invoices: 'taxExportReceivable',
    supplier_invoices: 'taxExportPayable',
    exported: 'assistantExported',
    not_exported: 'assistantNotExported',
    partly_exported: 'assistantPartlyExported',
  },
};

// An owner path in a cell becomes a button: a run's file downloads with
// the person's credentials, a start path opens the export form.
type Action =
  | { kind: 'file'; run: ExportFileRun; file: ExportFile }
  | { kind: 'start'; side: Direction; from: string; to: string };
const fileLabels = {
  'booking-batch': 'assistantBookingBatch',
  archive: 'assistantExportDocuments',
} as const satisfies Record<ExportFile, Message>;

/** "N more" for a result with more rows than shown, with the list that
 * holds them; null when nothing is left out or no list fits the kind. */
export function moreRows(
  table: AnswerTable,
  answer: string | null,
): { count: number; route: string; view?: 'analysis' } | null {
  // Sales and Procurement both call their records `invoice`.
  const kind =
    table.kind === 'invoice' && table.service
      ? `${table.service}_invoice`
      : table.kind;
  const route = table.checked
    ? `${bomExplorerRoute}/${table.checked.sku}/${table.checked.revision}`
    : kind && Object.hasOwn(listRoutes, kind)
      ? listRoutes[kind]
      : undefined;
  if (!route) return null;
  const hidden = table.total - table.rows.length;
  const named = /(?:^|[\s,;])(\d{1,7}) (?:weitere|more)\b/u.exec(answer ?? '');
  const count = hidden > 0 ? hidden : named ? Number(named[1]) : 0;
  if (count <= 0) return null;
  return table.checked ? { count, route, view: 'analysis' } : { count, route };
}

const numberRoutes = {
  SO: salesOrdersRoute,
  SQ: salesQuotationsRoute,
  PO: purchaseDirectoryRoute,
  SF: serviceCasesRoute,
};
const recordNumber = /^(SO|SQ|PO|SF)-[0-9]{8,19}$/u;

/** The page of a record named by its number, by the number itself. */
function numberRoute(text: string): string[] | null {
  const list = recordNumber.exec(text)?.[1];
  return list ? [numberRoutes[list as keyof typeof numberRoutes], text] : null;
}

/** The page a cell of a result opens. */
function cellRoute(
  columns: readonly AnswerColumn[],
  row: readonly Cell[],
  index: number,
): string[] | null {
  const cell = row[index];
  if (cell?.kind !== 'text') return null;
  const named = numberRoute(cell.text);
  if (named) return named;
  const key = columns[index].key;
  const id = (name: string) => {
    const other = row[columns.findIndex((column) => column.key === name)];
    return other?.kind === 'text' && isDirectoryId(other.text)
      ? other.text
      : null;
  };
  if (key === 'recurring_invoice') {
    const own = id('recurring_invoice_id');
    return own ? [recurringInvoicesRoute, own] : [recurringInvoicesRoute];
  }
  // Only a delivered product has a file; a part's number alone has none.
  if (key === 'serial_number') {
    const unit = id('instance_id');
    return unit ? [deliveredUnitsRoute, unit] : null;
  }
  return key === 'sku' && validSku(cell.text)
    ? [articleBySkuRoute, cell.text]
    : null;
}

/** An answer in pieces: the records it names open their own page. Articles
 * and products are those of its table; a number says what it is itself. */
export function linkedAnswer(
  answer: string,
  table: AnswerTable | null | undefined,
): { text: string; route: string[] | null }[] {
  const known = new Map<string, string[]>();
  for (const row of table?.rows ?? [])
    table?.columns.forEach((column, index) => {
      const cell = row[index];
      if (
        cell?.kind !== 'text' ||
        !['sku', 'serial_number'].includes(column.key)
      )
        return;
      const route = cellRoute(table.columns, row, index);
      if (route) known.set(cell.text, route);
    });
  // Split at whole codes, so that a part of a longer one is no link.
  return answer
    .split(/(?<![\p{L}\p{N}_-])([\p{L}\p{N}]+(?:[-_.][\p{L}\p{N}]+)+)/u)
    .map((text, index) => ({
      text,
      route: index % 2 ? (known.get(text) ?? numberRoute(text)) : null,
    }))
    .reduce<{ text: string; route: string[] | null }[]>((parts, part) => {
      const last = parts.at(-1);
      if (last && !last.route && !part.route) last.text += part.text;
      else if (part.text) parts.push({ ...part });
      return parts;
    }, []);
}

const types = new Set<string>([
  'text',
  'number',
  'money',
  'quantity',
  'date',
  'id',
]);
const decimal = /^-?(?:0|[1-9][0-9]{0,17})(?:\.[0-9]{1,6})?$/;

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function quantity(value: unknown): Quantity | null {
  return record(value) &&
    typeof value['value'] === 'string' &&
    decimal.test(value['value']) &&
    typeof value['unit'] === 'string' &&
    /^[A-Z][A-Z0-9_-]{0,15}$/.test(value['unit'])
    ? { value: value['value'], unit: value['unit'] }
    : null;
}

// undefined: the cell does not fit its column, so the table is not shown.
function cell(type: ColumnType, value: unknown): Cell | undefined {
  if (value === undefined || value === null) return null;
  switch (type) {
    case 'text':
    case 'id':
      return typeof value === 'string' && value.length <= 4000
        ? { kind: 'text', text: value }
        : typeof value === 'number' && Number.isFinite(value)
          ? { kind: 'text', text: String(value) }
          : undefined;
    case 'number':
      return typeof value === 'number' && Number.isFinite(value)
        ? { kind: 'number', value: String(value) }
        : typeof value === 'string' && decimal.test(value)
          ? { kind: 'number', value }
          : undefined;
    case 'money': {
      if (
        !record(value) ||
        typeof value['amount'] !== 'string' ||
        !decimal.test(value['amount']) ||
        typeof value['currency'] !== 'string' ||
        !/^[A-Z]{3}$/.test(value['currency'])
      )
        return undefined;
      const per = value['per'] === undefined ? null : quantity(value['per']);
      if (value['per'] !== undefined && !per) return undefined;
      return {
        kind: 'money',
        amount: value['amount'],
        currency: value['currency'],
        per,
      };
    }
    case 'quantity': {
      const parsed = quantity(value);
      return parsed ? { kind: 'quantity', ...parsed } : undefined;
    }
    case 'date':
      return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
        ? { kind: 'date', date: value }
        : undefined;
  }
}

/** The table, null when there is none, or 'invalid'. */
export function decodeAnswerTable(
  value: unknown,
): AnswerTable | null | 'invalid' {
  if (value === undefined || value === null) return null;
  if (
    !record(value) ||
    !Array.isArray(value['columns']) ||
    !Array.isArray(value['rows']) ||
    typeof value['total'] !== 'number' ||
    !Number.isInteger(value['total']) ||
    value['total'] < value['rows'].length ||
    value['columns'].length === 0 ||
    value['columns'].length > 16 ||
    value['rows'].length > 200
  )
    return 'invalid';
  const columns: AnswerColumn[] = [];
  for (const column of value['columns'] as unknown[]) {
    if (
      !record(column) ||
      typeof column['key'] !== 'string' ||
      typeof column['label'] !== 'string' ||
      !column['label'].trim() ||
      typeof column['type'] !== 'string' ||
      !types.has(column['type']) ||
      columns.some(({ key }) => key === column['key'])
    )
      return 'invalid';
    // A technical key (such as a partner's roles) is not for reading.
    if (column['key'] === 'key') continue;
    columns.push({
      key: column['key'],
      label: column['label'],
      type: column['type'] as ColumnType,
    });
  }
  if (!columns.length) return 'invalid';
  const rows: Cell[][] = [];
  for (const row of value['rows'] as unknown[]) {
    if (!record(row)) return 'invalid';
    const cells = columns.map(({ key, type }) => cell(type, row[key]));
    if (cells.includes(undefined)) return 'invalid';
    rows.push(cells as Cell[]);
  }
  // A column without a single value says nothing.
  const filled = columns.map(
    (_, index) => !rows.length || rows.some((row) => row[index]),
  );
  const kept = <T>(entries: T[]) => entries.filter((_, index) => filled[index]);
  const query = value['query'];
  const text = (entry: unknown) =>
    typeof entry === 'string' && /^[a-z][a-z_-]{0,63}$/.test(entry)
      ? entry
      : null;
  return {
    columns: kept(columns),
    rows: rows.map(kept),
    total: value['total'],
    kind: text(value['kind']),
    service: record(query) ? text(query['service']) : null,
    ...checkedVersion(query),
  };
}

function checkedVersion(query: unknown): { checked?: RevisionPin } {
  if (!record(query) || query['tool'] !== 'bom_plausibility') return {};
  const { sku, revision } = record(query['arguments'])
    ? query['arguments']
    : {};
  return validSku(sku) && validRevision(revision)
    ? { checked: { sku, revision } }
    : {};
}

@Component({
  selector: 'nabs-assistant-table',
  imports: [
    ActionIcon,
    Feedback,
    HlmButtonImports,
    RecordList,
    RecordCell,
    RouterLink,
  ],
  template: `
    @let data = table();
    @if (data.kind === 'table_export') {
      <div class="flex flex-wrap gap-2">
        @for (offered of files(); track $index) {
          <button
            hlmBtn
            type="button"
            size="sm"
            variant="outline"
            [disabled]="saving()"
            (click)="save(offered)"
          >
            <nabs-action-icon action="download" />
            {{
              (files().length > 1 && offered.content) ||
                t()('assistantDownloadFile')
            }}
            ({{ offered.format === 'csv' ? 'CSV' : 'Excel' }})
          </button>
        }
      </div>
    } @else {
      <nabs-record-list
        [caption]="caption()"
        [hideCaption]="true"
        [emptyText]="caption()"
        [rows]="data.rows"
        [columns]="columns()"
        [pageOnly]="data.total > data.rows.length"
      >
        @for (column of columns(); track column.key) {
          <ng-template [nabsCell]="column.key" [nabsCellOf]="data.rows" let-row>
            @if (column.index < 0) {
              <span class="inline-flex gap-1.5">
                @for (action of rowActions(row); track $index) {
                  @if (action.kind === 'file') {
                    <button
                      hlmBtn
                      type="button"
                      size="sm"
                      variant="outline"
                      class="whitespace-nowrap"
                      [disabled]="busy() === key(action)"
                      [attr.aria-label]="actionLabel(action)"
                      (click)="download(action)"
                    >
                      <nabs-action-icon action="download" />
                      {{ t()(fileLabels[action.file]) }}
                    </button>
                  } @else {
                    <a
                      hlmBtn
                      size="sm"
                      variant="outline"
                      class="whitespace-nowrap no-underline"
                      [routerLink]="exportRoute"
                      [queryParams]="startQuery(action)"
                      [attr.aria-label]="actionLabel(action)"
                      (click)="linkClick.emit($event)"
                    >
                      <nabs-action-icon action="create" />
                      {{ t()('assistantStartExport') }}
                    </a>
                  }
                }
              </span>
            } @else {
              @let shown = text(row[column.index], column.index);
              @if (route(row, column.index); as target) {
                <a
                  [routerLink]="target"
                  [queryParams]="linkQuery()"
                  (click)="linkClick.emit($event)"
                  ><bdi>{{ shown }}</bdi></a
                >
              } @else {
                <bdi>{{ shown }}</bdi>
              }
            }
          </ng-template>
        }
      </nabs-record-list>
    }
    @if (data.total > data.rows.length) {
      <p class="note">{{ shown() }}</p>
    }
    <nabs-feedback
      tone="error"
      [message]="failed() ? t()('taxExportDownloadFailed') : ''"
    />
  `,
  styles: `
    :host {
      display: block;
      margin-block: var(--space-3);
      --list-max-height: 60dvh;
      --list-heading-position: sticky;
    }

    .note {
      margin: var(--space-1) 0 0;
      color: var(--muted);
      font-size: 0.85rem;
    }
  `,
})
export class AssistantTable {
  private readonly preferences = inject(Preferences);
  private readonly api = inject(ArticleApi);
  private readonly format = inject(Values).format;
  protected readonly t = this.preferences.t;
  readonly table = input.required<AnswerTable>();
  /** The scope a link into the workspace keeps. */
  readonly linkQuery = input<Record<string, string>>();
  readonly linkClick = output<MouseEvent>();
  protected readonly exportRoute = taxAdvisorExportRoute;
  protected readonly fileLabels = fileLabels;
  private readonly exports = inject(TableExport);
  /** The exports the assistant prepared: only buttons, the answer says what
   * is in them. */
  protected readonly files = computed(() => {
    const { kind, columns, rows } = this.table();
    if (kind !== 'table_export') return [];
    const text = (cells: (typeof rows)[number], name: string) => {
      const cell = cells[columns.findIndex(({ key }) => key === name)];
      return cell?.kind === 'text' ? cell.text : '';
    };
    return rows.flatMap((cells) => {
      const file = exportFileFrom(text(cells, 'file'));
      return file ? [{ ...file, content: text(cells, 'content') }] : [];
    });
  });
  protected readonly saving = signal(false);
  protected readonly busy = signal<string | null>(null);
  protected readonly failed = signal(false);
  private readonly lifetime = new AbortController();
  /** The buttons of each row, by column; owner paths never show as text. */
  protected readonly actions = computed(() => {
    const { columns, rows } = this.table();
    const at = (key: string) =>
      columns.findIndex((column) => column.key === key);
    const [from, to] = [at('from'), at('to')];
    return new Map(
      rows.map((row) => {
        const period = row[from] ?? null;
        const end = row[to] ?? null;
        const dates =
          period?.kind === 'date' && end?.kind === 'date'
            ? { from: period.date, to: end.date }
            : null;
        return [
          row,
          row.map((cell): Action | null => {
            if (cell?.kind !== 'text' || !dates) return null;
            const file = exportFileOf(cell.text);
            if (file)
              return {
                kind: 'file',
                run: { side: file.side, id: file.id, ...dates },
                file: file.file,
              };
            const side = exportStartSide(cell.text);
            return side ? { kind: 'start', side, ...dates } : null;
          }),
        ] as const;
      }),
    );
  });

  protected readonly columns = computed(() => {
    const { columns, rows } = this.table();
    const actions = this.actions();
    const german = this.preferences.german();
    // Columns of buttons join in one column; each button names its file.
    const buttons = (index: number) =>
      rows.some((row) => actions.get(row)?.[index]) &&
      rows.every((row) => actions.get(row)?.[index] || !row[index]);
    const moved = columns.filter((_, index) => buttons(index));
    return [
      ...columns.flatMap((column, index) =>
        buttons(index)
          ? []
          : [
              {
                key: `result-${index}`,
                index,
                label: columnLabel(column.label, german),
                numeric: this.end(column),
                sort: (row: Cell[]) => this.sortValue(row[index], index),
              },
            ],
      ),
      ...(moved.length
        ? [
            {
              key: 'result-actions',
              index: -1,
              label: moved
                .map((column) => columnLabel(column.label, german))
                .join(', '),
              hiddenLabel: true,
            },
          ]
        : []),
    ];
  });
  constructor() {
    inject(DestroyRef).onDestroy(() => this.lifetime.abort());
  }

  protected async save({
    source,
    format,
  }: NonNullable<ReturnType<typeof exportFileFrom>>) {
    if (this.saving()) return;
    this.saving.set(true);
    await this.exports.save(source, format);
    this.saving.set(false);
  }

  /** The page of the record a number names; every list names it by number. */
  protected route(row: Cell[], index: number): string[] | null {
    return cellRoute(this.table().columns, row, index);
  }

  protected rowActions(row: Cell[]) {
    return (this.actions().get(row) ?? []).filter((action) => action !== null);
  }
  private sortValue(cell: Cell, column: number) {
    if (!cell) return null;
    switch (cell.kind) {
      case 'date':
        return cell.date;
      case 'money':
        return Number(cell.amount);
      case 'text':
        return this.text(cell, column);
      default:
        return Number(cell.value);
    }
  }
  protected readonly caption = computed(() =>
    this.preferences
      .t()(
        this.table().rows.length === 1
          ? 'assistantTableSingle'
          : 'assistantTableCaption',
      )
      .replace('{count}', String(this.table().rows.length)),
  );
  protected readonly shown = computed(() =>
    this.preferences
      .t()('assistantTableShown')
      .replace('{shown}', String(this.table().rows.length))
      .replace('{total}', String(this.table().total)),
  );

  protected end(column: AnswerColumn) {
    return (
      column.type === 'number' ||
      column.type === 'money' ||
      column.type === 'quantity'
    );
  }

  protected startQuery({ from, to }: { from: string; to: string }) {
    return { ...this.linkQuery(), from, to };
  }

  protected key(action: Action & { kind: 'file' }) {
    return `${action.run.side}:${action.run.id}:${action.file}`;
  }

  protected actionLabel(action: Action) {
    const t = this.t();
    const run = action.kind === 'file' ? action.run : action;
    const label =
      action.kind === 'file' ? fileLabels[action.file] : 'assistantStartExport';
    return `${t(label)}: ${t(kindLabels[run.side])}, ${exportPeriod(this.format(), run)}`;
  }

  protected async download(action: Action & { kind: 'file' }) {
    const key = this.key(action);
    if (this.busy() === key) return;
    this.busy.set(key);
    this.failed.set(false);
    const result = await downloadExport(
      action.run,
      action.file,
      this.api.requestHeaders(),
      this.lifetime.signal,
    );
    if (this.lifetime.signal.aborted) return;
    this.busy.set(null);
    if (result.kind === 'ready') saveBlob(result.file, result.name);
    else this.failed.set(true);
  }

  protected text(value: Cell, column: number): string {
    const locale = this.preferences.locale();
    if (!value) return '';
    switch (value.kind) {
      case 'text': {
        const { kind, columns } = this.table();
        const codes =
          kind && Object.hasOwn(codeLabels, kind)
            ? codeLabels[kind]
            : undefined;
        const code =
          columns[column]?.type === 'text' &&
          codes &&
          Object.hasOwn(codes, value.text)
            ? codes[value.text]
            : undefined;
        if (value.text === 'true' || value.text === 'false')
          return this.t()(
            value.text === 'true' ? 'assistantTableYes' : 'assistantTableNo',
          );
        // An owner path without a button is not for reading.
        return code
          ? this.t()(code)
          : value.text.startsWith('/v1/')
            ? ''
            : value.text;
      }
      case 'number':
        return formatDecimal(locale, value.value);
      case 'money':
        return value.per
          ? formatUnitPrice(
              locale,
              value.amount,
              value.per.value,
              value.per.unit,
              value.currency,
            )
          : formatMoney(locale, value.amount, value.currency);
      case 'quantity':
        return formatQuantity(locale, value.value, value.unit);
      case 'date':
        return formatDate(locale, value.date);
    }
  }
}
