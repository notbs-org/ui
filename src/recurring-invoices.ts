import {
  Component,
  computed,
  effect,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import { FilterBar, type ActiveFilter } from './filter-bar';
import type { OwnerRead } from './owner-client';
import { forgetClearedSearch, PageSearch } from './page-search';
import { PageStepper } from './page-stepper';
import { Preferences } from './preferences';
import { recordScopeQuery } from './record-links';
import { RecordCell, RecordList, type RecordColumn } from './record-list';
import { invoiceGrants, salesInvoicesRoute } from './sales-invoice-api';
import {
  canBillServices,
  listRecurringInvoices,
  recurringInvoicesRoute,
  recurringPageSize,
  type RecurringInvoice,
  type RecurringPage,
} from './service-invoice-api';
import { periodText } from './tax-text';
import { Feedback, ListPanel, PageHeading, StatusLabel } from './ui';
import { status, Values } from './values';

/** Every agreement that is billed month by month, quarter by quarter or year
 * by year. */
@Component({
  imports: [
    ActionIcon,
    Feedback,
    FilterBar,
    HlmButtonImports,
    ListPanel,
    PageHeading,
    PageStepper,
    RecordCell,
    RecordList,
    RouterLink,
    StatusLabel,
  ],
  template: `
    <nabs-page-heading [title]="t()('recurringInvoices')">
      @if (canBill()) {
        <a hlmBtn [routerLink]="newRoute" [queryParams]="scopeQuery()">
          <nabs-action-icon action="create" />
          {{ t()('recurringNew') }}
        </a>
      }
    </nabs-page-heading>
    @if (!canRead()) {
      <nabs-feedback
        [message]="
          t()(api.freshCredential() ? 'recurringReadRequired' : 'invoiceSignIn')
        "
      />
      <a routerLink="/local-access">{{ t()('access') }}</a>
    } @else {
      <section
        nabsListPanel
        headingId="recurring-invoice-results"
        [showTitle]="false"
        [title]="t()('recurringInvoices')"
      >
        <nabs-filter-bar
          [chipsOnly]="true"
          [facets]="facets()"
          [active]="filters()"
          (chosen)="show($event.value === 'due')"
          (cleared)="clear()"
          (removed)="$event === 'due' ? show(false) : query.set('')"
        />
        @switch (loaded().kind) {
          @case ('loading') {
            <nabs-feedback [message]="t()('busy')" />
          }
          @case ('denied') {
            <nabs-feedback
              tone="error"
              [message]="t()('recurringReadRequired')"
            />
          }
          @case ('ok') {
            @if (rows().length) {
              <nabs-record-list
                listId="recurring-invoices"
                [caption]="t()('recurringInvoices')"
                [hideCaption]="true"
                [columns]="columns()"
                [rows]="rows()"
                [pageOnly]="!!next() || cursors().length > 0"
                [key]="keyOf"
              >
                <ng-template [nabsCellOf]="rows()" nabsCell="status" let-item>
                  @let state = stateOf(item);
                  <nabs-status-label [tone]="state.tone" [icon]="state.icon">{{
                    item.duePeriods > 1
                      ? t()('recurringDueMany').replace(
                          '{count}',
                          item.duePeriods.toString()
                        )
                      : t()(state.label)
                  }}</nabs-status-label>
                </ng-template>
              </nabs-record-list>
            } @else {
              <nabs-feedback
                [message]="
                  t()(
                    due() || query() ? 'recurringNoMatches' : 'recurringEmpty'
                  )
                "
              />
            }
            @if (next() || cursors().length) {
              <nabs-page-stepper
                [page]="cursors().length + 1"
                [pageSize]="pageSize"
                [resizable]="false"
                [complete]="!next()"
                [hasNext]="!!next()"
                (previous)="cursors.set(cursors().slice(0, -1))"
                (next)="forward()"
              />
            }
          }
          @default {
            <nabs-feedback tone="error" [message]="t()('recurringLoad')" />
            <button
              hlmBtn
              variant="outline"
              type="button"
              (click)="reloads.set(reloads() + 1)"
            >
              <nabs-action-icon action="retry" />
              {{ t()('recurringRetry') }}
            </button>
          }
        }
      </section>
    }
  `,
})
export class RecurringInvoices {
  protected readonly api = inject(ArticleApi);
  private readonly router = inject(Router);
  protected readonly t = inject(Preferences).t;
  private readonly format = inject(Values).format;
  protected readonly newRoute = [recurringInvoicesRoute, 'new'];
  protected readonly pageSize = recurringPageSize;
  private readonly permissions = computed(
    () => (this.api.freshCredential() && this.api.grant()?.permissions) || [],
  );
  protected readonly canRead = computed(() =>
    this.permissions().includes(invoiceGrants.read),
  );
  protected readonly canBill = computed(() =>
    canBillServices(this.permissions()),
  );
  protected readonly scopeQuery = computed(() =>
    recordScopeQuery(this.api.grant()),
  );
  private readonly link = toSignal(inject(ActivatedRoute).queryParamMap, {
    requireSync: true,
  });
  protected readonly due = computed(() => this.link().get('due') === 'true');
  protected readonly query = linkedSignal(() => this.link().get('q') ?? '');
  protected readonly reloads = signal(0);
  protected readonly loaded = signal<
    OwnerRead<RecurringPage> | { kind: 'loading' }
  >({ kind: 'loading' });
  /** Where the pages before this one ended. */
  protected readonly cursors = linkedSignal<unknown, readonly string[]>({
    source: computed(() => [this.due(), this.api.scopedContext()]),
    computation: () => [],
  });
  protected readonly next = computed(() => {
    const loaded = this.loaded();
    return loaded.kind === 'ok' ? loaded.value.next : null;
  });
  protected readonly rows = computed(() => {
    const loaded = this.loaded();
    const term = this.query().toLocaleLowerCase();
    return loaded.kind === 'ok'
      ? loaded.value.items.filter(({ title, customer }) =>
          [title, customer.name, customer.code].some((value) =>
            value.toLocaleLowerCase().includes(term),
          ),
        )
      : [];
  });
  protected readonly facets = computed(() => [
    {
      key: 'due',
      label: this.t()('invoiceShow'),
      options: [
        { value: 'all', label: this.t()('invoiceViewAll') },
        { value: 'due', label: this.t()('recurringDue') },
      ],
    },
  ]);
  protected readonly filters = computed<ActiveFilter[]>(() => [
    ...(this.due()
      ? [
          {
            key: 'due',
            label: `${this.t()('invoiceShow')}: ${this.t()('recurringDue')}`,
          },
        ]
      : []),
    ...(this.query() ? [{ key: 'search', label: `“${this.query()}”` }] : []),
  ]);
  protected readonly keyOf = (item: RecurringInvoice) => item.id;
  protected readonly stateOf = (item: RecurringInvoice) =>
    status('recurringInvoice', item.state);
  protected readonly columns = computed(
    (): RecordColumn<RecurringInvoice>[] => {
      const t = this.t();
      const format = this.format();
      const queryParams = this.scopeQuery();
      const amount = (item: RecurringInvoice) =>
        `${format.money(item.total)}${item.pricesIncludeVat ? ` ${t('inclVat')}` : ''}`;
      return [
        {
          key: 'title',
          summary: 'reference',
          header: true,
          wrap: true,
          label: t('recurringTitle'),
          value: (item) => item.title,
          sort: (item) => item.title,
          link: (item) => ({
            route: [recurringInvoicesRoute, item.id],
            queryParams,
          }),
        },
        {
          key: 'customer',
          summary: 'title',
          label: t('customer'),
          value: (item) => item.customer.name,
          sort: (item) => item.customer.name,
        },
        {
          key: 'interval',
          label: t('recurringInterval'),
          value: (item) => t(`recurringEvery_${item.interval}`),
          sort: (item) => t(`recurringEvery_${item.interval}`),
        },
        {
          key: 'next',
          label: t('recurringNext'),
          value: ({ nextPeriod }) =>
            nextPeriod ? periodText(t, format, nextPeriod) : '–',
          sort: (item) => item.nextPeriod?.from ?? '',
        },
        {
          key: 'amount',
          summary: 'figure',
          numeric: true,
          label: t(
            this.rows().some((item) => item.pricesIncludeVat)
              ? 'recurringAmountPer'
              : 'recurringAmount',
          ),
          value: amount,
          sort: (item) => Number(item.total),
        },
        {
          key: 'status',
          summary: 'status',
          label: t('salesOrderStatus'),
          sort: (item) => t(this.stateOf(item).label),
        },
        {
          key: 'last',
          label: t('recurringLast'),
          value: (item) => item.lastInvoice?.number ?? '–',
          sort: (item) => item.lastInvoice?.number ?? '',
          link: ({ lastInvoice }) =>
            lastInvoice && {
              route: [salesInvoicesRoute, lastInvoice.id],
              queryParams,
            },
        },
      ];
    },
  );

  constructor() {
    inject(PageSearch).register({
      label: 'recurringInvoices',
      placeholder: 'searchPlaceholderRecurring',
      url: 'shared',
      available: this.canRead,
      query: this.query.asReadonly(),
      search: (text) => this.query.set(text.trim().slice(0, 100)),
      clear: () => this.query.set(''),
    });
    forgetClearedSearch(this.query);
    effect((onCleanup) => {
      this.api.scopedContext();
      this.reloads();
      const due = this.due();
      const after = this.cursors().at(-1);
      if (!this.canRead() || !this.api.credentialStillCurrent()) return;
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      this.loaded.set({ kind: 'loading' });
      void listRecurringInvoices(
        due,
        this.api.requestHeaders(),
        controller.signal,
        after,
      ).then((page) => {
        if (!controller.signal.aborted) this.loaded.set(page);
      });
    });
  }

  protected forward() {
    const next = this.next();
    if (next) this.cursors.set([...this.cursors(), next]);
  }

  protected show(due: boolean) {
    void this.router.navigate([], {
      queryParams: { due: due ? 'true' : null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected clear() {
    this.query.set('');
    this.show(false);
  }
}
