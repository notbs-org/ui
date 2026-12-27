import { Component, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  LucideBanknoteArrowDown,
  LucideBanknoteArrowUp,
} from '@lucide/angular';
import { HlmBadge } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmToggleGroupImports } from '@spartan-ng/helm/toggle-group';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import { FilterBar, type ActiveFilter, type ListFacet } from './filter-bar';
import type { Message } from './messages';
import {
  aging,
  agingBucket,
  agingBuckets,
  canExport,
  directions,
  invoiceRoute,
  listOpenItems,
  openItemGrants,
  taxAdvisorExportRoute,
  type AgingBucket,
  type Amount,
  type Direction,
  type OpenItem,
  type OpenItems as OpenItemList,
} from './open-items-api';
import type { OwnerRead } from './owner-client';
import { Preferences } from './preferences';
import { recordScopeQuery } from './record-links';
import { RecordIcon } from './record-icon';
import { RecordCell, RecordList, type RecordColumn } from './record-list';
import { Feedback, ListPanel, PageHeading, StatusLabel } from './ui';
import { Values } from './values';

type Loaded = OwnerRead<OpenItemList> | { kind: 'loading' };
// `due` narrows the list: every overdue item, or one aging bucket.
const dueFilters = ['overdue', ...agingBuckets] as const;
type DueFilter = (typeof dueFilters)[number];

const sideLabels = {
  receivable: 'openItemsReceivables',
  payable: 'openItemsPayables',
} as const satisfies Record<Direction, Message>;
const bucketLabels = {
  current: 'agingCurrent',
  today: 'agingToday',
  days30: 'agingDays30',
  days60: 'agingDays60',
  older: 'agingOlder',
} as const satisfies Record<AgingBucket, Message>;
const dueLabels = {
  overdue: 'openItemsDueOverdue',
  ...bucketLabels,
} as const satisfies Record<DueFilter, Message>;

const one = (params: { getAll(name: string): string[] }, name: string) => {
  const [value, ...rest] = params.getAll(name);
  return rest.length ? null : (value ?? null);
};

// Receivables (Sales) and payables (Procurement) side by side: totals, an
// aging summary and the open invoices, each linked to its invoice. There is
// no ledger; Sales and Procurement report every figure.
@Component({
  imports: [
    ActionIcon,
    Feedback,
    FilterBar,
    HlmBadge,
    HlmButtonImports,
    HlmToggleGroupImports,
    ListPanel,
    LucideBanknoteArrowDown,
    LucideBanknoteArrowUp,
    PageHeading,
    RecordCell,
    RecordIcon,
    RecordList,
    RouterLink,
    StatusLabel,
  ],
  template: `
    <nabs-page-heading [title]="t()('openItemsTitle')" />
    @if (!sides().length) {
      <nabs-feedback
        [message]="
          t()(
            api.freshCredential() ? 'openItemsReadRequired' : 'openItemsSignIn'
          )
        "
      />
      <a routerLink="/local-access">{{ t()('access') }}</a>
    } @else {
      <div class="mb-(--section-gap) flex flex-wrap items-center gap-3">
        @if (sides().length > 1) {
          <div
            hlmToggleGroup
            type="single"
            variant="outline"
            [value]="side()"
            [attr.aria-label]="t()('openItemsSides')"
            (valueChange)="choose($event)"
          >
            @for (option of sides(); track option) {
              <button
                hlmToggleGroupItem
                type="button"
                class="data-[state=on]:bg-(--accent-soft) data-[state=on]:font-semibold data-[state=on]:text-(--accent)"
                [value]="option"
              >
                @if (option === 'receivable') {
                  <svg lucideBanknoteArrowDown aria-hidden="true"></svg>
                } @else {
                  <svg lucideBanknoteArrowUp aria-hidden="true"></svg>
                }
                {{ t()(sideLabels[option]) }}
              </button>
            }
          </div>
        } @else {
          <h2 class="m-0 text-base font-semibold">
            {{ t()(sideLabels[side()]) }}
          </h2>
        }
        @if (list(); as value) {
          <span class="text-sm text-muted-foreground">{{
            t()('openItemsAsOf').replace('{date}', format().date(value.asOf))
          }}</span>
        }
        @if (exportAllowed()) {
          <a
            hlmBtn
            variant="outline"
            class="ms-auto no-underline"
            [routerLink]="exportRoute"
            [queryParams]="scopeQuery()"
          >
            <nabs-action-icon action="download" />
            {{ t()('taxExportTitle') }}
          </a>
        }
      </div>
      <section
        nabsListPanel
        headingId="open-item-results"
        [showTitle]="false"
        [title]="t()(sideLabels[side()])"
      >
        @switch (loaded().kind) {
          @case ('loading') {
            <nabs-feedback [message]="t()('busy')" />
          }
          @case ('denied') {
            <nabs-feedback
              tone="error"
              [message]="t()('openItemsReadRequired')"
            />
          }
          @case ('missing') {
            <nabs-feedback
              tone="error"
              [message]="t()('openItemsUnavailable')"
            />
          }
          @case ('unavailable') {
            <nabs-feedback
              tone="error"
              [message]="t()('openItemsUnavailable')"
            />
            <button
              hlmBtn
              variant="outline"
              type="button"
              class="justify-self-start"
              (click)="reload()"
            >
              <nabs-action-icon action="retry" />
              {{ t()('openItemsRetry') }}
            </button>
          }
        }
        @if (list(); as value) {
          <div
            role="group"
            class="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-stretch"
            [attr.aria-label]="t()('openItemsSummary')"
          >
            <button
              hlmBtn
              variant="outline"
              type="button"
              class="chip"
              [attr.aria-pressed]="!due()"
              (click)="show('due', 'all')"
            >
              <span class="chip-label">{{ t()('openItemsOpen') }}</span>
              <span class="chip-figure">{{ sums(totalOpen()) }}</span>
              <span class="chip-count">{{ invoices(totalCount()) }}</span>
            </button>
            <button
              hlmBtn
              variant="outline"
              type="button"
              class="chip"
              [class.alert]="overdueCount() > 0"
              [attr.aria-pressed]="due() === 'overdue'"
              (click)="show('due', 'overdue')"
            >
              <span class="chip-label">{{ t()('openItemsOverdue') }}</span>
              <span class="chip-figure">{{ sums(totalOverdue()) }}</span>
              <span class="chip-count">{{ invoices(overdueCount()) }}</span>
            </button>
            <span
              class="mx-1 hidden w-px self-stretch bg-border sm:block"
              aria-hidden="true"
            ></span>
            @for (entry of buckets(); track entry.bucket) {
              <button
                hlmBtn
                variant="outline"
                type="button"
                class="chip"
                [class.alert]="
                  entry.bucket !== 'current' &&
                  entry.bucket !== 'today' &&
                  entry.count > 0
                "
                [attr.aria-pressed]="due() === entry.bucket"
                (click)="show('due', entry.bucket)"
              >
                <span class="chip-label">{{
                  t()(bucketLabels[entry.bucket])
                }}</span>
                <span class="chip-figure">{{ sums(entry.sums) }}</span>
                <span class="chip-count">{{ invoices(entry.count) }}</span>
              </button>
            }
          </div>
          @if (value.truncated) {
            <nabs-feedback [message]="t()('openItemsTruncated')" />
          }
          @if (value.items.length) {
            <nabs-filter-bar
              [chipsOnly]="true"
              [facets]="facets()"
              [active]="activeFilters()"
              (chosen)="show($event.key, $event.value)"
              (cleared)="clear()"
              (removed)="show($event, 'all')"
            />
          }
          @if (rows().length) {
            <nabs-record-list
              [caption]="t()(sideLabels[side()])"
              [hideCaption]="true"
              [columns]="columns()"
              [rows]="rows()"
              [key]="itemKey"
            >
              <ng-template [nabsCellOf]="rows()" nabsCell="number" let-item>
                <a
                  class="whitespace-nowrap"
                  [routerLink]="route(item)"
                  [queryParams]="scopeQuery()"
                  ><nabs-record-icon
                    class="me-1.5 align-[-0.15em]"
                    kind="invoice"
                  />{{ item.number }}</a
                >
                @if (item.creditNote) {
                  <span hlmBadge variant="outline" class="ms-2">{{
                    t()('openItemsCreditNote')
                  }}</span>
                }
              </ng-template>
              <ng-template [nabsCellOf]="rows()" nabsCell="due" let-item>
                {{
                  item.dueDate
                    ? format().date(item.dueDate)
                    : t()('openItemsNoDue')
                }}
                @if (item.discountUntil && item.discountUntil >= value.asOf) {
                  <div class="text-sm text-muted-foreground">
                    {{
                      t()('openItemsDiscount').replace(
                        '{date}',
                        format().date(item.discountUntil)
                      )
                    }}
                  </div>
                }
              </ng-template>
              <ng-template [nabsCellOf]="rows()" nabsCell="overdue" let-item>
                @if (item.overdueDays > 0) {
                  <nabs-status-label
                    [tone]="item.overdueDays > 30 ? 'error' : 'warning'"
                    >{{ days(item.overdueDays) }}</nabs-status-label
                  >
                } @else {
                  <span class="text-muted-foreground">{{
                    t()(
                      item.dueDate === value.asOf
                        ? 'openItemsDueToday'
                        : 'openItemsNotDue'
                    )
                  }}</span>
                }
              </ng-template>
            </nabs-record-list>
          } @else {
            <nabs-feedback
              [message]="
                t()(
                  value.items.length
                    ? 'openItemsNoMatches'
                    : side() === 'receivable'
                      ? 'openItemsEmptyReceivable'
                      : 'openItemsEmptyPayable'
                )
              "
            />
          }
        }
      </section>
    }
  `,
  styles: `
    .chip {
      display: grid;
      block-size: auto;
      justify-content: start;
      gap: 0.125rem;
      min-inline-size: 8.5rem;
      padding: var(--space-2) var(--space-3);
      font-weight: 400;
      text-align: start;
    }
    .chip[aria-pressed='true'] {
      border-color: var(--accent);
      box-shadow: inset 0 0 0 1px var(--accent);
    }
    .chip-label,
    .chip-count {
      font-size: 0.75rem;
      color: var(--muted);
    }
    .chip-figure {
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .chip.alert .chip-figure {
      color: var(--error);
    }
  `,
})
export class OpenItems {
  protected readonly api = inject(ArticleApi);
  private readonly router = inject(Router);
  protected readonly t = inject(Preferences).t;
  protected readonly format = inject(Values).format;
  protected readonly sideLabels = sideLabels;
  protected readonly bucketLabels = bucketLabels;
  protected readonly exportRoute = taxAdvisorExportRoute;
  private readonly permissions = computed(() =>
    this.api.freshCredential() ? (this.api.grant()?.permissions ?? []) : [],
  );
  /** The sides this person may read, receivables first. */
  protected readonly sides = computed(() =>
    directions.filter((side) =>
      this.permissions().includes(openItemGrants[side]),
    ),
  );
  protected readonly exportAllowed = computed(() =>
    directions.some((side) => canExport(this.permissions(), side)),
  );
  protected readonly scopeQuery = computed(() =>
    recordScopeQuery(this.api.grant()),
  );
  private readonly link = toSignal(inject(ActivatedRoute).queryParamMap, {
    requireSync: true,
  });
  protected readonly side = computed<Direction>(() => {
    const asked = one(this.link(), 'side');
    const sides = this.sides();
    return sides.find((side) => side === asked) ?? sides[0] ?? 'receivable';
  });
  protected readonly due = computed(() => {
    const asked = one(this.link(), 'due');
    return dueFilters.find((value) => value === asked) ?? null;
  });
  protected readonly partner = computed(() =>
    one(this.link(), 'partner')?.slice(0, 300),
  );
  private readonly reloads = signal(0);
  protected readonly loaded = signal<Loaded>({ kind: 'loading' });
  protected readonly list = computed(() => {
    const loaded = this.loaded();
    return loaded.kind === 'ok' ? loaded.value : null;
  });
  private readonly items = computed(() => this.list()?.items ?? []);
  protected readonly rows = computed(() => {
    const due = this.due();
    const partner = this.partner();
    return this.items().filter(
      (item) =>
        (!partner || item.partner === partner) &&
        (!due ||
          (due === 'overdue'
            ? item.overdueDays > 0
            : agingBucket(item, this.list()?.asOf ?? '') === due)),
    );
  });
  protected readonly totalOpen = computed<Amount[]>(
    () =>
      this.list()?.totals.map((total) => ({
        amount: total.open,
        currency: total.currency,
      })) ?? [],
  );
  protected readonly totalOverdue = computed<Amount[]>(
    () =>
      this.list()
        ?.totals.filter((total) => total.overdueCount > 0)
        .map((total) => ({
          amount: total.overdue,
          currency: total.currency,
        })) ?? [],
  );
  protected readonly totalCount = computed(
    () => this.list()?.totals.reduce((sum, total) => sum + total.count, 0) ?? 0,
  );
  protected readonly overdueCount = computed(
    () =>
      this.list()?.totals.reduce((sum, total) => sum + total.overdueCount, 0) ??
      0,
  );
  protected readonly buckets = computed(() =>
    aging(this.items(), this.list()?.asOf ?? ''),
  );
  protected readonly partnerLabel = computed(() =>
    this.t()(
      this.side() === 'receivable' ? 'openItemsCustomer' : 'openItemsSupplier',
    ),
  );
  protected readonly facets = computed((): ListFacet[] => {
    const t = this.t();
    const counts = new Map<string, number>();
    for (const item of this.items())
      counts.set(item.partner, (counts.get(item.partner) ?? 0) + 1);
    return [
      {
        key: 'partner',
        label: this.partnerLabel(),
        options: [...counts]
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([value, count]) => ({ value, label: value, count })),
      },
      {
        key: 'due',
        label: t('openItemsDueFilter'),
        options: [
          { value: 'all', label: t('openItemsDueAll') },
          ...dueFilters.map((value) => ({
            value,
            label: t(dueLabels[value]),
          })),
        ],
      },
    ];
  });
  protected readonly activeFilters = computed<ActiveFilter[]>(() => {
    const t = this.t();
    const due = this.due();
    const partner = this.partner();
    return [
      ...(partner
        ? [{ key: 'partner', label: `${this.partnerLabel()}: ${partner}` }]
        : []),
      ...(due
        ? [
            {
              key: 'due',
              label: `${t('openItemsDueFilter')}: ${t(dueLabels[due])}`,
            },
          ]
        : []),
    ];
  });
  protected readonly itemKey = (item: OpenItem) => item.invoiceId;
  protected readonly route = (item: OpenItem) =>
    invoiceRoute(item.side, item.invoiceId);
  protected readonly columns = computed((): RecordColumn<OpenItem>[] => {
    const t = this.t();
    const format = this.format();
    return [
      {
        key: 'partner',
        summary: 'title',
        label: this.partnerLabel(),
        value: (item) => item.partner,
        sort: (item) => item.partner,
      },
      {
        key: 'number',
        summary: 'reference',
        header: true,
        label: t('openItemsNumber'),
        sort: (item) => item.number,
      },
      {
        key: 'invoiceDate',
        label: t('openItemsInvoiceDate'),
        value: (item) => format.date(item.invoiceDate),
        sort: (item) => item.invoiceDate,
      },
      {
        key: 'due',
        label: t('openItemsDue'),
        sort: (item) => item.dueDate ?? '9999-12-31',
      },
      {
        key: 'amount',
        summary: 'figure',
        numeric: true,
        label: t('openItemsAmount'),
        value: (item) => format.money(item.open.amount, item.open.currency),
        sort: (item) => Number(item.open.amount),
      },
      {
        key: 'overdue',
        summary: 'status',
        numeric: true,
        label: t('openItemsDaysOverdue'),
        sort: (item) => item.overdueDays,
      },
    ];
  });

  constructor() {
    effect((onCleanup) => {
      this.api.scopedContext();
      this.reloads();
      const side = this.side();
      if (!this.sides().includes(side) || !this.api.credentialStillCurrent())
        return;
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      this.loaded.set({ kind: 'loading' });
      void listOpenItems(
        side,
        {},
        this.api.requestHeaders(),
        controller.signal,
      ).then((result) => {
        if (!controller.signal.aborted) this.loaded.set(result);
      });
    });
  }

  protected sums(amounts: readonly Amount[]) {
    const format = this.format();
    return amounts.length
      ? amounts
          .map(({ amount, currency }) => format.money(amount, currency))
          .join(' · ')
      : format.money('0.00');
  }

  protected invoices(count: number) {
    return count === 1
      ? this.t()('openItemsOne')
      : this.t()('openItemsMany').replace('{count}', String(count));
  }

  protected days(count: number) {
    return count === 1
      ? this.t()('openItemsDay')
      : this.t()('openItemsDays').replace('{count}', String(count));
  }

  protected reload() {
    this.reloads.update((value) => value + 1);
  }

  protected choose(value: unknown) {
    const side = directions.find((option) => option === value);
    if (!side || side === this.side()) return;
    // Partners differ between the sides; the due filter carries over.
    void this.router.navigate([], {
      queryParams: { side, partner: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected show(key: string, value: string) {
    if (key !== 'due' && key !== 'partner') return;
    const next =
      value === 'all'
        ? null
        : key === 'due'
          ? (dueFilters.find((option) => option === value) ?? null)
          : value;
    void this.router.navigate([], {
      queryParams: { [key]: next },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected clear() {
    void this.router.navigate([], {
      queryParams: { due: null, partner: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }
}

@Component({
  selector: 'nabs-open-items-guide',
  template: `
    <p>{{ t()('openItemsGuideIntro') }}</p>
    <p>{{ t()('openItemsGuideNoLedger') }}</p>
    <p>{{ t()('openItemsGuideAging') }}</p>
  `,
})
export class OpenItemsGuide {
  protected readonly t = inject(Preferences).t;
}
