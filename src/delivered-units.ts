import {
  Component,
  computed,
  effect,
  inject,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { HlmButton } from '@spartan-ng/helm/button';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import {
  numbersIn,
  deliveredUnitChange,
  deliveredUnitRead,
  deliveredUnitsPage,
  deliveredUnitsRoute,
  listDeliveredUnits,
  unitStages,
  type DeliveredUnit,
} from './delivered-unit-api';
import { readWorkMail } from './mail-work-api';
import { FilterBar, type ActiveFilter, type ListFacet } from './filter-bar';
import type { Message } from './messages';
import { PageSearch } from './page-search';
import { PageStepper } from './page-stepper';
import { Preferences } from './preferences';
import {
  recordLinkScope,
  recordScopeQuery,
  recordScopeStatus,
} from './record-links';
import { RecordCell, RecordList, type RecordColumn } from './record-list';
import { Feedback, ListPanel, PageHeading, StatusLabel } from './ui';
import { UnitNames } from './unit-names';
import { statuses, Values } from './values';
import { WarrantyForm } from './warranty-form';
import { bookmarkSearchTerm } from './workspace-search-state';

type Loaded =
  | { kind: 'busy' | 'denied' | 'failed' }
  | { kind: 'products'; items: DeliveredUnit[]; total: number };

/** Every serial-numbered product that was delivered, and whether it is being
 * commissioned or under warranty. */
@Component({
  selector: 'nabs-delivered-units',
  imports: [
    ActionIcon,
    Feedback,
    FilterBar,
    HlmButton,
    ListPanel,
    PageHeading,
    PageStepper,
    RecordCell,
    RecordList,
    StatusLabel,
    WarrantyForm,
  ],
  template: `
    <nabs-page-heading
      [title]="t()('deliveredUnits')"
      [description]="t()('unitGuideDelivery')"
    >
      @if (!access() && canChange()) {
        <button
          hlmBtn
          type="button"
          variant="outline"
          size="sm"
          (click)="warranty()?.open(null)"
        >
          <nabs-action-icon action="settings" />
          {{ t()('unitWarranty') }}
        </button>
      }
    </nabs-page-heading>
    <nabs-warranty-form (saved)="retry()" />
    @if (access(); as error) {
      <nabs-feedback [message]="t()(error)" />
    } @else {
      <section
        nabsListPanel
        headingId="delivered-units"
        aria-labelledby="delivered-units"
        [showTitle]="false"
        [title]="t()('deliveredUnits')"
      >
        @if (mailId()) {
          <nabs-feedback [message]="t()('serviceCaseChooseUnit')" />
        }
        <div class="flex flex-wrap items-center gap-2">
          <nabs-filter-bar
            [chipsOnly]="true"
            [facets]="facets()"
            [active]="activeFilters()"
            (chosen)="go({ stage: $event.value })"
            (cleared)="clear()"
            (removed)="remove($event)"
          />
        </div>
        @let state = loaded();
        @switch (state.kind) {
          @case ('busy') {
            <nabs-feedback [message]="t()('busy')" />
          }
          @case ('denied') {
            <nabs-feedback tone="error" [message]="t()('unitDenied')" />
          }
          @case ('failed') {
            <nabs-feedback
              tone="error"
              [message]="t()('deliveredUnitsFailed')"
            />
            <button
              hlmBtn
              variant="outline"
              type="button"
              class="justify-self-start"
              (click)="retry()"
            >
              <nabs-action-icon action="retry" />
              {{ t()('unitRetry') }}
            </button>
          }
        }
        @if (state.kind === 'products') {
          <nabs-record-list
            listId="delivered-units"
            [caption]="t()('deliveredUnits')"
            [hideCaption]="true"
            [columns]="unitColumns()"
            [rows]="state.items"
            [pageOnly]="state.total > state.items.length"
            [emptyText]="t()(filtered() ? 'unitNoMatch' : 'unitNone')"
            key="id"
          >
            <ng-template [nabsCellOf]="state.items" nabsCell="cases" let-item>
              @if (item.openCases) {
                <nabs-status-label tone="warning">{{
                  item.openCases
                }}</nabs-status-label>
              } @else {
                –
              }
            </ng-template>
            <ng-template [nabsCellOf]="state.items" nabsCell="stage" let-item>
              @if (item.stage; as stage) {
                @let shown = stages[stage];
                <nabs-status-label [tone]="shown.tone" [icon]="shown.icon">{{
                  t()(shown.label)
                }}</nabs-status-label>
              } @else {
                –
              }
            </ng-template>
          </nabs-record-list>
          @if (state.total > pageSize) {
            <nabs-page-stepper
              [page]="page()"
              [pageSize]="50"
              [resizable]="false"
              [complete]="true"
              [hasNext]="page() < pages()"
              [totalPages]="pages()"
              (previous)="page.set(page() - 1)"
              (next)="page.set(page() + 1)"
            />
          }
        }
      </section>
    }
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--section-gap);
    }
  `,
})
export class DeliveredUnits {
  private readonly api = inject(ArticleApi);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  protected readonly t = inject(Preferences).t;
  private readonly format = inject(Values).format;
  protected readonly stages = statuses.unitStage;
  protected readonly pageSize = deliveredUnitsPage;
  protected readonly warranty = viewChild(WarrantyForm);
  protected readonly canChange = computed(
    () => !!this.api.grant()?.permissions.includes(deliveredUnitChange),
  );
  private readonly link = toSignal(this.route.queryParamMap, {
    requireSync: true,
  });
  protected readonly access = computed<Message | null>(() => {
    if (!this.api.freshCredential()) return 'unitSignIn';
    return (
      recordScopeStatus(
        recordLinkScope(this.link()),
        this.api.grant(),
        this.api.grants(),
        deliveredUnitRead,
      ) ??
      (this.api.grant()?.permissions.includes(deliveredUnitRead)
        ? null
        : 'unitDenied')
    );
  });
  /** A service case is opened from this mail: only the product is missing. */
  protected readonly mailId = computed(() => this.link().get('mail'));
  private readonly stage = computed(
    () =>
      unitStages.find((known) => known === this.link().get('stage')) ?? null,
  );
  private readonly customer = computed(() => this.link().get('customer'));
  private readonly query = signal('');
  private readonly attempt = signal(0);
  protected readonly page = linkedSignal({
    source: () => [
      this.query(),
      this.customer(),
      this.stage(),
      this.api.scopedContext(),
    ],
    computation: () => 1,
  });
  protected readonly loaded = signal<Loaded>({ kind: 'busy' });
  protected readonly pages = computed(() => {
    const state = this.loaded();
    return state.kind === 'products'
      ? Math.max(1, Math.ceil(state.total / this.pageSize))
      : 1;
  });
  /** The search found some by a part inside or a detail. */
  private readonly found = computed(() => {
    const state = this.loaded();
    return (
      state.kind === 'products' && state.items.some(({ foundBy }) => foundBy)
    );
  });
  private readonly names = new UnitNames();
  protected readonly filtered = computed(
    () => !!this.query() || !!this.customer() || !!this.stage(),
  );
  protected readonly facets = computed<ListFacet[]>(() => {
    const t = this.t();
    return this.mailId() || this.stage()
      ? []
      : [
          {
            key: 'stage',
            label: t('unitStage'),
            options: unitStages.map((value) => ({
              value,
              label: t(this.stages[value].label),
            })),
          },
        ];
  });
  protected readonly activeFilters = computed<ActiveFilter[]>(() => {
    const customer = this.customer();
    const stage = this.stage();
    return [
      ...(stage
        ? [{ key: 'stage', label: this.t()(this.stages[stage].label) }]
        : []),
      ...(customer
        ? [
            {
              key: 'customer',
              label: `${this.t()('unitCustomer')}: ${this.names.customers().get(customer) ?? '…'}`,
            },
          ]
        : []),
      ...(this.query() ? [{ key: 'search', label: `“${this.query()}”` }] : []),
    ];
  });
  private readonly scopeQuery = computed(() =>
    recordScopeQuery(this.api.grant()),
  );
  private readonly fileOf = (serial: string, unit: string) => ({
    route: [deliveredUnitsRoute, serial],
    queryParams: {
      ...this.scopeQuery(),
      unit,
      ...(this.mailId() ? { mail: this.mailId() } : {}),
    },
  });
  private readonly customerColumn = computed(() => ({
    key: 'customer',
    label: this.t()('unitCustomer'),
    value: (row: { customerId: string | null }) =>
      (row.customerId && this.names.customers().get(row.customerId)) || '–',
    link: (row: { customerId: string | null }) =>
      row.customerId && this.names.customers().has(row.customerId)
        ? {
            route: ['/partners', row.customerId],
            queryParams: this.scopeQuery(),
          }
        : null,
  }));
  protected readonly unitColumns = computed<
    readonly RecordColumn<DeliveredUnit>[]
  >(() => {
    const t = this.t();
    return [
      {
        key: 'serial',
        label: t('unitServiceSerial'),
        header: true,
        summary: 'reference',
        value: (row) => row.serial,
        link: (row) => this.fileOf(row.serial, row.id),
      },
      ...(this.found()
        ? [
            {
              key: 'found',
              label: t('unitFoundBy'),
              value: (row: DeliveredUnit) => row.foundBy ?? '–',
            },
          ]
        : []),
      {
        key: 'article',
        label: t('unitArticle'),
        summary: 'title',
        value: (row) => this.names.articleText(row),
      },
      this.customerColumn(),
      {
        key: 'version',
        label: t('unitVersionLabel'),
        value: (row) => (row.version ? '' : '–'),
        version: (row) => row.version?.label,
        sort: (row) => row.version?.label ?? '',
      },
      {
        key: 'delivered',
        label: t('unitDeliveredOn'),
        summary: 'figure',
        value: (row) =>
          row.shippedAt ? this.format().instantDay(row.shippedAt) : '–',
        sort: (row) => row.shippedAt ?? '',
      },
      {
        key: 'stage',
        label: t('unitStage'),
        summary: 'status',
        sort: (row) => row.stage ?? '',
      },
      {
        key: 'warranty',
        label: t('unitWarrantyUntil'),
        value: (row) =>
          row.warranty ? this.format().date(row.warranty.until) : '–',
        sort: (row) => row.warranty?.until ?? '',
      },
      {
        key: 'cases',
        label: t('serviceCasesOpen'),
        sort: (row) => row.openCases,
      },
    ];
  });
  /** The serial number of the only delivered product a mail mentions. */
  private async namedIn(mailId: string, signal: AbortSignal) {
    const call = { headers: this.api.requestHeaders(), signal };
    const mail = await readWorkMail(mailId, call.headers, signal);
    if (mail.kind !== 'ok') return null;
    const numbers = numbersIn(
      `${mail.value.subject}\n${mail.value.text ?? ''}`,
    ).slice(0, 8);
    const found = await Promise.all(
      numbers.map((text) => listDeliveredUnits({ text }, call)),
    );
    const serials = new Set(
      found.flatMap((read, index) =>
        read.kind === 'ok'
          ? read.value.units
              .map(({ serial }) => serial)
              .filter(
                (serial) =>
                  serial.toLowerCase() === numbers[index].toLowerCase(),
              )
          : [],
      ),
    );
    return serials.size === 1 ? [...serials][0] : null;
  }
  constructor() {
    inject(PageSearch).register({
      label: 'deliveredUnits',
      placeholder: 'searchPlaceholderUnits',
      url: 'shared',
      available: computed(() => !this.access()),
      query: this.query.asReadonly(),
      search: (text) => this.query.set(text.trim().slice(0, 64)),
      clear: () => this.clear(),
    });
    effect(() => {
      const q = this.link().get('q');
      if (q && bookmarkSearchTerm(q)) this.query.set(q.trim().slice(0, 64));
    });
    // A mail that names one product finds it; the filter can be removed.
    effect((cleanup) => {
      const mailId = this.mailId();
      this.api.scopedContext();
      if (!mailId || this.access() || !this.api.credentialStillCurrent())
        return;
      const controller = new AbortController();
      cleanup(() => controller.abort());
      void this.namedIn(mailId, controller.signal).then((serial) => {
        if (serial && !controller.signal.aborted) this.query.set(serial);
      });
    });
    effect((cleanup) => {
      this.attempt();
      const stage = this.stage();
      const customerId = this.customer();
      const text = this.query();
      const offset = (this.page() - 1) * this.pageSize;
      this.api.scopedContext();
      if (this.access() || !this.api.credentialStillCurrent()) return;
      const controller = new AbortController();
      cleanup(() => controller.abort());
      this.loaded.set({ kind: 'busy' });
      void this.readUnits(
        { text, customerId, stage, offset },
        controller.signal,
      ).then((loaded) => {
        if (controller.signal.aborted) return;
        this.loaded.set(loaded);
        if (loaded.kind === 'products')
          void this.names.read(
            [...loaded.items, { customerId, articleId: null }],
            controller.signal,
          );
      });
    });
  }

  private async readUnits(
    filter: Parameters<typeof listDeliveredUnits>[0],
    signal: AbortSignal,
  ): Promise<Loaded> {
    const read = await listDeliveredUnits(filter, {
      headers: this.api.requestHeaders(),
      signal,
    });
    return read.kind === 'ok'
      ? { kind: 'products', items: read.value.units, total: read.value.total }
      : { kind: read.kind === 'denied' ? 'denied' : 'failed' };
  }

  protected go(queryParams: Record<string, string | null>) {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams,
      queryParamsHandling: 'merge',
    });
  }

  protected remove(key: string) {
    if (key !== 'search') this.go({ [key]: null });
    else {
      this.query.set('');
      this.go({ q: null });
    }
  }

  protected clear() {
    this.query.set('');
    this.go({ q: null, customer: null, stage: null });
  }

  protected retry() {
    this.attempt.update((value) => value + 1);
  }
}
