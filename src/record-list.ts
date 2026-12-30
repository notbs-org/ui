import { HlmButton } from '@spartan-ng/helm/button';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { NgTemplateOutlet } from '@angular/common';
import {
  booleanAttribute,
  Component,
  computed,
  contentChildren,
  Directive,
  effect,
  inject,
  input,
  TemplateRef,
  viewChild,
} from '@angular/core';
import { RouterLink, type Params } from '@angular/router';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { HlmSkeleton } from '@spartan-ng/helm/skeleton';
import { ArticleVersionBadge, PartIcon } from './article-version';
import { Preferences } from './preferences';
import { RecordIcon, recordKind } from './record-icon';
import { TableScroll } from './table-scroll';
import { TableSort, type SortValue } from './table-sort';
import { Feedback } from './ui';
import { ColumnChooser } from './column-chooser';
import { DirectoryColumns, listColumns } from './list-columns';
import { offerExport, type ExportSource } from './table-export';
import {
  LucideArrowDown,
  LucideArrowUp,
  LucideArrowUpDown,
} from '@lucide/angular';

export interface RecordLink {
  readonly route: readonly string[];
  readonly queryParams?: Params;
  readonly fragment?: string;
}

/** One column of a record list. Text comes from `value`; a column with an
 * `nabsCell` template of the same key renders that template instead. */
export interface RecordColumn<T> {
  readonly key: string;
  readonly label: string;
  readonly value?: (row: T) => string;
  /** The article version beside the value. */
  readonly version?: (row: T) => string | null | undefined;
  /** Shows whether the row is an assembly or a single part. */
  readonly part?: (row: T) => 'assembly' | 'part';
  /** The cell opens this record. */
  readonly link?: (row: T) => RecordLink | null;
  /** Sort by this column; strings compare in reading order, numbers by size. */
  readonly sort?: (row: T, index: number) => SortValue;
  /** The cell names the row (a row header). */
  readonly header?: boolean;
  /** A header with a name or title may take several lines; numbers such as
   * SO-00000015 stay on one. */
  readonly wrap?: boolean;
  /** Figures align at the end. */
  readonly numeric?: boolean;
  /** Position in a phone summary. Other cells with controls follow below. */
  readonly summary?: 'select' | 'reference' | 'title' | 'status' | 'figure';
  /** Only shown to screen readers in the header (e.g. an actions column). */
  readonly hiddenLabel?: boolean;
}

/** A page's own cell, e.g. a status label or an action:
 * `<ng-template nabsCell="status" let-row>…</ng-template>` */
@Directive({ selector: 'ng-template[nabsCell]' })
export class RecordCell<T> {
  readonly key = input.required<string>({ alias: 'nabsCell' });
  readonly nabsCellOf = input<readonly T[] | null>();
  static ngTemplateContextGuard<T>(
    _cell: RecordCell<T>,
    _context: unknown,
  ): _context is { $implicit: T; index: number } {
    return true;
  }
  /** Template-only lists can declare columns next to their cell content. */
  readonly label = input<string>();
  readonly sortValue = input<(row: T, index: number) => SortValue>();
  readonly numeric = input(false, { transform: booleanAttribute });
  readonly summary = input<RecordColumn<T>['summary']>();
  readonly hiddenLabel = input(false, { transform: booleanAttribute });
  readonly template = inject(TemplateRef);
}

@Directive({ selector: 'ng-template[nabsColumnHeading]' })
export class RecordHeading {
  readonly key = input.required<string>({ alias: 'nabsColumnHeading' });
  readonly template = inject(TemplateRef);
}

/** Records as a table on wide screens and as cards on a phone, with
 * loading, empty and error states, sortable columns, a filter slot and
 * arrow-key movement between rows. */
@Component({
  selector: 'nabs-record-list',
  host: { '[class.with-summary]': 'compactRows()' },
  styleUrl: './record-list-compact.css',
  imports: [
    ArticleVersionBadge,
    PartIcon,
    HlmButton,
    HlmNativeSelectImports,
    ColumnChooser,
    LucideArrowDown,
    LucideArrowUp,
    LucideArrowUpDown,
    Feedback,
    HlmTableImports,
    HlmSkeleton,
    NgTemplateOutlet,
    RecordIcon,
    RouterLink,
    TableScroll,
  ],
  template: `
    <ng-template #settings>
      @if (rail.settings().length > 1) {
        <h3>{{ caption() }}</h3>
      }
      <nabs-column-chooser
        [choices]="choices()"
        [loading]="selection.loading()"
        [notice]="selection.notice()"
        [visible]="selection.visible()"
        (changed)="selection.toggle($event.id, $event.visible)"
        (reset)="selection.reset()"
      />
    </ng-template>
    <ng-content select="[recordFilters]" />
    @if (error()) {
      <nabs-feedback [message]="error()" tone="error" />
    } @else if (rows() === null) {
      <div class="loading" role="status">
        <span class="sr-only">{{ loadingText() || t()('busy') }}</span>
        @for (row of placeholders; track row) {
          <div
            class="placeholder"
            aria-hidden="true"
            [style.--columns]="columns().length"
          >
            @for (column of columns(); track column.key) {
              <span hlmSkeleton [class.numeric]="column.numeric"></span>
            }
          </div>
        }
      </div>
    } @else if (!rows()!.length) {
      <p class="state">{{ emptyText() }}</p>
    } @else {
      @if (sortable().length && phoneSort()) {
        <div class="sort-control" [class.sorted]="!!activeSort()">
          <svg lucideArrowUpDown aria-hidden="true"></svg>
          <hlm-native-select
            class="mobile-sort"
            [selectClass]="
              activeSort()
                ? 'min-h-11 text-[0.85rem] [field-sizing:content]'
                : 'min-h-11 w-11 ps-0 pe-0 indent-[-100vw]'
            "
            [selectIconClass]="activeSort() ? '' : 'hidden'"
            [aria-label]="t()('columnSort') + ': ' + caption()"
            [title]="t()('columnSort')"
            (change)="chooseSort($any($event.target).value)"
          >
            <option hlmNativeSelectOption value="" [selected]="!activeSort()">
              {{ t()('columnSort') }}
            </option>
            @for (column of sortable(); track column.key) {
              @for (direction of directions; track direction) {
                <option
                  hlmNativeSelectOption
                  [value]="direction + ':' + column.key"
                  [selected]="
                    activeSort()?.key === column.key &&
                    activeSort()?.direction === direction
                  "
                >
                  {{ column.label }} ·
                  {{
                    t()(
                      direction === 'ascending'
                        ? 'sortAscending'
                        : 'sortDescending'
                    )
                  }}
                </option>
              }
            }
          </hlm-native-select>
        </div>
      }
      @if (activeSort() && pageOnly()) {
        <small role="status" class="state">{{ t()('sortPageOnly') }}</small>
      }
      <nabs-table-scroll [labelledBy]="captionId">
        <table
          hlmTable
          [class.compact-rows]="compactRows()"
          [class.directory]="!!listId()"
          (keydown)="move($event)"
        >
          <caption
            class="mb-2 caption-top text-start text-sm font-medium"
            [id]="captionId"
            [class.sr-only]="hideCaption()"
          >
            {{
              caption()
            }}
          </caption>
          <thead hlmTHead class="bg-muted">
            <tr hlmTr>
              @for (column of columns(); track column.key) {
                <th
                  hlmTh
                  scope="col"
                  [class.numeric]="column.numeric"
                  [attr.aria-sort]="ariaSort(column)"
                >
                  @if (sortable().includes(column)) {
                    @let heading = headings().get(column.key);
                    @if (heading) {
                      <ng-container [ngTemplateOutlet]="heading" />
                    } @else {
                      <span class="card-heading">{{ column.label }}</span>
                    }
                    <button
                      hlmBtn
                      variant="ghost"
                      size="xs"
                      type="button"
                      class="sort"
                      [attr.aria-label]="heading ? column.label : null"
                      [attr.title]="pageOnly() ? t()('sortPageOnly') : null"
                      (click)="order.toggle(column.key)"
                    >
                      @if (!heading) {
                        {{ column.label }}
                      }
                      @if (activeSort()?.key === column.key) {
                        @if (activeSort()?.direction === 'ascending') {
                          <svg lucideArrowUp aria-hidden="true"></svg>
                        } @else {
                          <svg lucideArrowDown aria-hidden="true"></svg>
                        }
                      } @else {
                        <svg lucideArrowUpDown aria-hidden="true"></svg>
                      }
                    </button>
                  } @else if (headings().get(column.key); as heading) {
                    <ng-container [ngTemplateOutlet]="heading" />
                  } @else if (column.hiddenLabel) {
                    <span class="sr-only">{{ column.label }}</span>
                  } @else {
                    {{ column.label }}
                  }
                </th>
              }
            </tr>
          </thead>
          <tbody hlmTBody>
            @for (entry of sorted(); track rowKey(entry.row)) {
              @let row = entry.row;
              @let rowIndex = entry.index;
              <tr hlmTr>
                @for (column of columns(); track column.key) {
                  @if (column.header) {
                    <th
                      hlmTh
                      scope="row"
                      [attr.data-summary]="column.summary"
                      [attr.data-label]="column.label"
                      [class.numeric]="column.numeric"
                      [class.wrap]="column.wrap"
                    >
                      <ng-container
                        [ngTemplateOutlet]="cell"
                        [ngTemplateOutletContext]="{
                          row,
                          column,
                          index: rowIndex,
                        }"
                      />
                    </th>
                  } @else {
                    <td
                      hlmTd
                      [attr.data-summary]="column.summary"
                      [attr.data-label]="
                        column.hiddenLabel ? null : column.label
                      "
                      [class.numeric]="column.numeric"
                    >
                      <ng-container
                        [ngTemplateOutlet]="cell"
                        [ngTemplateOutletContext]="{
                          row,
                          column,
                          index: rowIndex,
                        }"
                      />
                    </td>
                  }
                }
              </tr>
              @if (expandedKey() != null && rowKey(row) === expandedKey()) {
                <tr hlmTr>
                  <td hlmTd [attr.colspan]="columns().length">
                    <ng-container
                      [ngTemplateOutlet]="templates().get('detail') ?? null"
                      [ngTemplateOutletContext]="{
                        $implicit: row,
                        index: rowIndex,
                      }"
                    />
                  </td>
                </tr>
              }
            }
          </tbody>
          @if (templates().get('footer'); as footer) {
            <tfoot>
              <tr>
                <td [attr.colspan]="columns().length">
                  <ng-container [ngTemplateOutlet]="footer" />
                </td>
              </tr>
            </tfoot>
          }
        </table>
      </nabs-table-scroll>
    }
    <ng-template #cell let-row="row" let-column="column" let-index="index">
      <span class="value">
        <ng-container
          [ngTemplateOutlet]="content"
          [ngTemplateOutletContext]="{ row, column, index }"
        />
      </span>
    </ng-template>
    <ng-template #text let-row="row" let-column="column"
      >{{ column.value?.(row) }}
      @if (column.version) {
        <nabs-article-version [label]="column.version(row)" />
      }
    </ng-template>
    <ng-template #content let-row="row" let-column="column" let-index="index">
      @let custom = templates().get(column.key);
      @if (custom) {
        <ng-container
          [ngTemplateOutlet]="custom"
          [ngTemplateOutletContext]="{ $implicit: row, index }"
        />
      } @else {
        @if (column.part) {
          <nabs-part-icon [assembly]="column.part(row) === 'assembly'" />
        }
        @if (column.link?.(row); as target) {
          @if (!column.part && kindOf(target.route[0]); as kind) {
            <nabs-record-icon
              class="me-1.5 align-[-0.15em] text-muted-foreground"
              [kind]="kind"
            />
          }
          <a
            [routerLink]="target.route"
            [queryParams]="target.queryParams"
            [fragment]="target.fragment"
            ><ng-container
              [ngTemplateOutlet]="text"
              [ngTemplateOutletContext]="{ row, column }"
          /></a>
        } @else {
          <ng-container
            [ngTemplateOutlet]="text"
            [ngTemplateOutletContext]="{ row, column }"
          />
        }
      }
    </ng-template>
  `,
  styles: `
    :host {
      display: block;
      min-inline-size: 0;
      container-type: inline-size;
      /* Words wrap whole; a page's overflow-wrap: anywhere must not squeeze
         columns down to single letters. */
      overflow-wrap: break-word;
    }
    :host(:not(.with-summary)) {
      container-name: record-cards;
    }
    @media (min-width: 641px) {
      @container (width > 34rem) {
        thead th:first-child {
          border-start-start-radius: var(--radius-lg);
        }
        thead th:last-child {
          border-start-end-radius: var(--radius-lg);
        }
        thead th {
          background: var(--nav);
          position: var(--list-heading-position, static);
          inset-block-start: 0;
        }
        :is(.compact-rows, .directory) :is(th, td) {
          block-size: auto;
          padding: var(--table-cell-block) var(--space-2);
        }
        :is(.compact-rows, .directory) th[scope='row'] {
          font-weight: 600;
        }
      }
      @container (34rem < width <= 46rem) {
        .compact-rows:has(thead th:nth-child(7)) :is(th, td) {
          padding-inline: var(--space-1);
          font-size: 0.8rem;
        }
      }
    }
    .state {
      color: var(--muted);
    }
    /* Loading keeps the list's shape: three quiet rows, cards on a phone. */
    .placeholder {
      display: grid;
      grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
      gap: var(--space-3);
      padding: var(--space-3) var(--space-2);
      border-block-end: var(--border-width) solid var(--edge);
    }
    .placeholder > span {
      block-size: 0.8rem;
      inline-size: 70%;
      border-radius: var(--radius);
      background: var(--edge);
    }
    .placeholder > .numeric {
      justify-self: end;
      inline-size: 45%;
    }
    /* Text wraps whole words; numbers and the row header stay on one line. */
    td,
    th.wrap {
      white-space: normal;
    }
    .numeric {
      text-align: end;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    /* Record numbers and amounts stay on one line; the table scrolls. A
       page's own cell template renders outside this component's styles. */
    th[scope='row']:not(.wrap) > .value > ::ng-deep a {
      white-space: nowrap;
    }
    th > .sort {
      display: inline-flex;
      align-items: center;
      gap: var(--space-1);
      padding: 0;
      border: 0;
      background: none;
      font: inherit;
      font-weight: 600;
      color: inherit;
      min-block-size: 1.5rem;
      vertical-align: middle;
      white-space: normal;
      text-align: inherit;
      hyphens: none;
    }
    th[scope='col']:has(.sort) {
      position: var(--list-heading-position, relative);
    }
    th > .sort::after {
      content: '';
      position: absolute;
      inset: 0;
    }
    th ::ng-deep nabs-term button {
      position: relative;
      z-index: 1;
    }
    th:not([aria-sort]) .sort svg {
      color: var(--muted);
      opacity: 0.65;
    }
    th:hover .sort,
    th[aria-sort] .sort {
      color: var(--accent);
    }
    .card-heading,
    .sort-control,
    .sort-control svg {
      display: none;
    }
    .sort svg {
      flex: none;
      inline-size: 0.9rem;
      block-size: 0.9rem;
    }
    /* A phone shows each record as a card: the row header first, then one
       labelled line per value. */
    @container record-cards (max-width: 34rem) {
      .placeholder {
        grid-template-columns: minmax(0, 1fr);
        gap: var(--space-2);
        margin-block-end: var(--space-2);
        border: var(--border-width) solid var(--edge);
        border-radius: var(--radius);
      }
      .placeholder > span:nth-child(n + 4) {
        display: none;
      }
      .placeholder > .numeric {
        justify-self: start;
      }
      table,
      caption,
      tbody,
      tr,
      :is(td, th) {
        display: block;
      }
      tr {
        padding: var(--space-3);
        margin-block-end: var(--space-2);
        border: var(--border-width) solid var(--edge);
        border-radius: var(--radius);
        background: var(--surface);
      }
      tr:focus-within {
        border-color: var(--accent);
      }
      :is(td, th) {
        display: grid;
        grid-template-columns: 40% minmax(0, 1fr);
        block-size: auto;
        overflow-wrap: anywhere;
        gap: var(--space-2);
        padding: var(--space-1) 0;
        border: 0;
        text-align: start;
        white-space: normal;
      }
      /* A link keeps its tap height; its label sits beside it. */
      td:has(> .value a) {
        align-items: center;
      }
      /* A card leaves out a line with nothing in it (e.g. no follow-up). */
      td:has(> .value:empty) {
        display: none;
      }
      th[scope='row'],
      th[scope='row'] > .value > ::ng-deep a {
        white-space: normal;
      }
      th[scope='row'] {
        display: block;
        font-size: 1.05rem;
        font-weight: 600;
      }
      td:not([data-label]) {
        grid-template-columns: minmax(0, 1fr);
      }
      .value {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-1);
        min-inline-size: 0;
      }
      td[data-label]::before {
        content: attr(data-label);
        color: var(--muted);
        white-space: normal;
        overflow-wrap: anywhere;
      }
      .numeric {
        text-align: start;
      }
    }
  `,
})
export class RecordList<T> {
  protected readonly kindOf = recordKind;
  readonly caption = input.required<string>();
  readonly hideCaption = input(false);
  /** Short lists can drop the phone sort selector; headers still sort. */
  readonly phoneSort = input(true);
  readonly listId = input<string>();
  readonly pageOnly = input(false);
  /** The owner's list behind these rows, with the search and filters as they
   * are now: the export icon in the rail then offers it. */
  readonly exportFrom = input<ExportSource | null>(null);
  readonly expandedKey = input<string | null>(null);
  readonly explicitColumns = input<readonly RecordColumn<T>[] | undefined>(
    undefined,
    { alias: 'columns' },
  );
  private readonly definitions = computed<readonly RecordColumn<T>[]>(
    () =>
      this.explicitColumns() ??
      this.cells()
        .filter((cell) => cell.label() !== undefined)
        .map((cell, index) => ({
          key: cell.key(),
          label: cell.label() ?? '',
          header: index === 0,
          numeric: cell.numeric(),
          summary: cell.summary(),
          sort: cell.sortValue(),
          hiddenLabel: cell.hiddenLabel(),
        })),
  );
  protected readonly rail = inject(DirectoryColumns);
  private readonly settings =
    viewChild.required<TemplateRef<unknown>>('settings');
  protected readonly choices = computed(() =>
    this.definitions()
      .filter(
        (column, index) =>
          index > 0 && !column.header && !column.hiddenLabel && !column.link,
      )
      .map((column) => ({ id: column.key, label: column.label })),
  );
  protected readonly selection = listColumns(() => {
    const available = this.choices().map((choice) => choice.id);
    return { list: this.listId() ?? null, available, defaults: available };
  });
  protected readonly columns = computed(() => {
    const definitions = this.definitions();
    if (!this.listId()) return definitions;
    const hidden = this.choices().filter(
      (choice) => !this.selection.visible().includes(choice.id),
    );
    return definitions.filter(
      (column) => !hidden.some((choice) => choice.id === column.key),
    );
  });

  constructor() {
    effect((onCleanup) => {
      if (this.listId() && this.choices().length)
        onCleanup(this.rail.show(this.settings()));
    });
    offerExport(() => {
      const source = this.exportFrom();
      return source && this.rows()?.length
        ? { ...source, columns: this.columns().map(({ key }) => key) }
        : null;
    });
  }
  protected readonly compactRows = computed(() =>
    this.columns().some((column) => column.summary === 'reference'),
  );
  /** `null` while loading. */
  readonly rows = input.required<readonly T[] | null>();
  /** Immutable snapshots without a record identifier are tracked by identity. */
  readonly key = input<((row: T) => string) | (keyof T & string)>();
  protected rowKey(row: T) {
    const key = this.key();
    return typeof key === 'function' ? key(row) : key ? row[key] : row;
  }
  readonly loadingText = input('');
  readonly emptyText = input('');
  readonly error = input('');

  protected readonly t = inject(Preferences).t;
  protected readonly placeholders = [1, 2, 3];
  private static lists = 0;
  protected readonly captionId = `record-list-${++RecordList.lists}`;
  protected readonly directions = ['ascending', 'descending'] as const;
  protected readonly order = new TableSort();
  private readonly cells = contentChildren<RecordCell<T>>(RecordCell);
  private readonly headingSlots = contentChildren(RecordHeading);
  protected readonly headings = computed(
    () =>
      new Map(this.headingSlots().map((slot) => [slot.key(), slot.template])),
  );
  protected readonly templates = computed(
    () => new Map(this.cells().map((cell) => [cell.key(), cell.template])),
  );

  protected canSort(column: RecordColumn<T>) {
    return !column.hiddenLabel && !!(column.sort ?? column.value);
  }
  // One row has no order.
  protected readonly sortable = computed(() =>
    this.rows()?.length === 1
      ? []
      : this.columns().filter((c) => this.canSort(c)),
  );
  protected readonly activeSort = computed(() => {
    const sort = this.order.selection();
    return sort && this.sortable().some((c) => c.key === sort.key)
      ? sort
      : null;
  });
  protected readonly sorted = computed(() => {
    const rows = this.rows() ?? [];
    const sort = this.activeSort();
    const column = this.sortable().find((c) => c.key === sort?.key);
    const by = column?.sort ?? column?.value;
    return this.order.entries(rows, by);
  });

  protected ariaSort(column: RecordColumn<T>) {
    const sort = this.activeSort();
    return sort?.key === column.key ? sort.direction : null;
  }

  protected chooseSort(value: string) {
    const direction = this.directions.find((d) => value.startsWith(d + ':'));
    this.order.selection.set(
      direction ? { direction, key: value.slice(direction.length + 1) } : null,
    );
  }

  /** Up and down move between rows to the same column's control. */
  protected move(event: KeyboardEvent) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const target = event.target as HTMLElement;
    if (!target.matches('a,button') || event.defaultPrevented) return;
    const cell = target.closest('td, th');
    const row = cell?.parentElement;
    if (!cell || !(row instanceof HTMLTableRowElement) || !row.parentElement)
      return;
    if (row.parentElement.tagName !== 'TBODY') return;
    const next =
      event.key === 'ArrowDown'
        ? row.nextElementSibling
        : row.previousElementSibling;
    const index = [...row.children].indexOf(cell);
    const control = next?.children[index]?.querySelector<HTMLElement>(
      'a[href], button:not(:disabled)',
    );
    if (!control) return;
    event.preventDefault();
    control.focus();
  }
}
