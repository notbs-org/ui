import { HlmTooltip } from '@spartan-ng/helm/tooltip';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialog, HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { HlmToggleGroupImports } from '@spartan-ng/helm/toggle-group';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import { calculationGrants } from './calculation-api';
import { CalculationCopyDialog } from './calculation-copy-dialog';
import {
  calculationSorts,
  calculationsRoute,
  calculationStatuses,
  discardCalculation,
  listCalculations,
  startCalculation,
  type CalculationSort,
  type CalculationStatus,
  type ListedCalculation,
} from './calculation-list-api';
import { FilterBar, type ActiveFilter } from './filter-bar';
import type { Message } from './messages';
import { MasterDataGlossary } from './master-data-glossary';
import { forgetClearedSearch, PageSearch } from './page-search';
import { PageStepper, type PageSize } from './page-stepper';
import { Preferences } from './preferences';
import { RecordCell, RecordList, type RecordColumn } from './record-list';
import { recordScopeQuery } from './record-links';
import { refusalText } from './refusal';
import { quotationGrants } from './sales-quotation-api';
import { Feedback, ListPanel, PageHeading, StatusLabel } from './ui';
import { statuses, Values } from './values';
import { bookmarkSearchTerm } from './workspace-search-state';

type Loaded =
  | { kind: 'ready'; items: ListedCalculation[]; total: number }
  | { kind: 'loading' | 'denied' | 'unavailable' };

const openCustomer = 'open';

/** The internal calculations of the company, for who may read them: also
 * those no offer was written from yet. */
@Component({
  imports: [
    HlmTooltip,
    ActionIcon,
    CalculationCopyDialog,
    Feedback,
    FilterBar,
    HlmButtonImports,
    HlmDialogImports,
    HlmLabelImports,
    HlmNativeSelectImports,
    HlmToggleGroupImports,
    ListPanel,
    PageHeading,
    PageStepper,
    RecordCell,
    RecordList,
    RouterLink,
    StatusLabel,
  ],
  template: `
    <nabs-page-heading
      [title]="t()('calculations')"
      [description]="
        t()(templates() ? 'calculationTemplatesIntro' : 'calculationsIntro')
      "
    />
    @if (!canRead()) {
      <nabs-feedback
        [message]="
          t()(api.freshCredential() ? 'calcDenied' : 'calculationsSignIn')
        "
      />
      <a routerLink="/local-access">{{ t()('access') }}</a>
    } @else {
      <section
        nabsListPanel
        headingId="calculation-results"
        [showTitle]="false"
        [title]="t()('calculations')"
      >
        <div class="flex flex-wrap items-center gap-2">
          <hlm-toggle-group
            type="single"
            variant="outline"
            size="sm"
            [nullable]="false"
            [value]="templates() ? 'templates' : 'calculations'"
            [attr.aria-label]="t()('calculations')"
            (valueChange)="look($event)"
          >
            <button hlmToggleGroupItem value="calculations">
              <nabs-action-icon action="calculate" />
              {{ t()('calculations') }}
            </button>
            <button hlmToggleGroupItem value="templates">
              <nabs-action-icon action="copy" />
              {{ t()('calculationTemplates') }}
            </button>
          </hlm-toggle-group>
          <nabs-filter-bar
            [facets]="templates() ? [] : facets()"
            [chipsOnly]="true"
            [active]="activeFilters()"
            (chosen)="choose($event.key, $event.value)"
            (cleared)="clear()"
            (removed)="remove($event)"
          />
          <div class="flex items-center gap-2">
            <label hlmLabel for="calculation-sort">{{
              t()('catalogSort')
            }}</label>
            <hlm-native-select
              selectId="calculation-sort"
              [value]="sort()"
              (valueChange)="changeSort($event)"
            >
              @for (option of sorts; track option) {
                <option hlmNativeSelectOption [value]="option">
                  {{ t()(sortLabels[option]) }}
                </option>
              }
            </hlm-native-select>
          </div>
          @if (canWrite()) {
            <button
              hlmBtn
              type="button"
              class="ms-auto"
              data-step="calculation"
              [disabled]="starting()"
              (click)="start()"
            >
              <nabs-action-icon
                [action]="templates() ? 'create' : 'calculate'"
              />
              {{
                t()(templates() ? 'calculationTemplateNew' : 'calculationNew')
              }}
            </button>
          }
        </div>
        <nabs-feedback tone="error" [message]="notice() ?? ''" />
        @switch (loaded().kind) {
          @case ('loading') {
            <nabs-feedback [message]="t()('busy')" />
          }
          @case ('denied') {
            <nabs-feedback tone="error" [message]="t()('calcDenied')" />
          }
          @case ('unavailable') {
            <nabs-feedback
              tone="error"
              [message]="t()('calculationsUnavailable')"
            />
            <button hlmBtn variant="outline" type="button" (click)="reload()">
              <nabs-action-icon action="retry" />
              {{ t()('calcRetry') }}
            </button>
          }
        }
        @if (rows(); as items) {
          @if (items.length) {
            <nabs-record-list
              listId="sales-calculations"
              [caption]="t()('calculations')"
              [hideCaption]="true"
              [columns]="columns()"
              [exportFrom]="exportFrom()"
              [rows]="items"
              [pageOnly]="total() > items.length"
              [phoneSort]="false"
              [key]="rowKey"
            >
              <ng-template [nabsCellOf]="items" nabsCell="status" let-item>
                @let state = states[item.status];
                <nabs-status-label [tone]="state.tone" [icon]="state.icon">{{
                  t()(state.label)
                }}</nabs-status-label>
                @if (item.number) {
                  <span class="block text-xs text-muted-foreground"
                    >{{ item.number }} ·
                    {{
                      t()('calcVersion').replace('{version}', '' + item.version)
                    }}</span
                  >
                }
              </ng-template>
              <ng-template [nabsCellOf]="items" nabsCell="margin" let-item>
                @if (item.margin; as margin) {
                  <span [class.text-destructive]="margin.startsWith('-')">{{
                    format().money(margin)
                  }}</span>
                  @if (item.marginPercent; as share) {
                    <span class="block text-xs text-muted-foreground">{{
                      format().percent(share)
                    }}</span>
                  }
                } @else {
                  –
                }
              </ng-template>
              <ng-template [nabsCellOf]="items" nabsCell="changed" let-item>
                <time [attr.datetime]="item.updatedAt">{{
                  format().instant(item.updatedAt)
                }}</time>
                @if (item.updatedByName; as name) {
                  <span class="block text-xs text-muted-foreground">{{
                    name
                  }}</span>
                }
              </ng-template>
              <ng-template [nabsCellOf]="items" nabsCell="actions" let-item>
                @if (canWrite()) {
                  <div class="flex justify-end gap-1">
                    @if (templates()) {
                      <button
                        hlmBtn
                        type="button"
                        variant="outline"
                        size="sm"
                        class="min-h-(--control)"
                        [attr.aria-label]="named('calculationStartNamed', item)"
                        (click)="
                          copyDialog()?.open({ ...item, template: true })
                        "
                      >
                        <nabs-action-icon action="calculate" />
                        {{ t()('calculationStart') }}
                      </button>
                    } @else {
                      <button
                        hlmBtn
                        type="button"
                        variant="ghost"
                        size="icon"
                        class="min-h-(--control)"
                        [attr.aria-label]="named('calculationCopyNamed', item)"
                        [hlmTooltip]="named('calculationCopyNamed', item)"
                        (click)="copyDialog()?.open(item)"
                      >
                        <nabs-action-icon action="copy" />
                      </button>
                    }
                    @if (item.discardable) {
                      <button
                        hlmBtn
                        type="button"
                        variant="ghost"
                        size="icon"
                        class="min-h-(--control)"
                        [attr.aria-label]="
                          named('calculationDeleteNamed', item)
                        "
                        [hlmTooltip]="named('calculationDeleteNamed', item)"
                        (click)="ask(item)"
                      >
                        <nabs-action-icon action="delete" />
                      </button>
                    }
                  </div>
                }
              </ng-template>
            </nabs-record-list>
          } @else {
            <nabs-feedback
              [message]="
                t()(
                  filtered()
                    ? 'calculationsNoMatch'
                    : templates()
                      ? 'calculationTemplatesEmpty'
                      : 'calculationsEmpty'
                )
              "
            />
          }
          @if (total() > 10 || page() > 1) {
            <nabs-page-stepper
              [page]="page()"
              [pageSize]="size()"
              (pageSizeChange)="size.set($event)"
              [complete]="true"
              [hasNext]="page() < pages()"
              [totalPages]="pages()"
              (previous)="page.set(page() - 1)"
              (next)="page.set(page() + 1)"
            />
          }
        }
      </section>
      <nabs-calculation-copy-dialog (copied)="open($event.id)" />
      <hlm-dialog #discardDialog>
        <hlm-dialog-content
          *hlmDialogPortal="let ctx"
          class="sm:max-w-md"
          [closeLabel]="t()('shellClose')"
        >
          <hlm-dialog-header>
            <h2 hlmDialogTitle>{{ t()('calculationDelete') }}</h2>
            <p hlmDialogDescription>
              {{
                discarding()
                  ? named('calculationDeleteHelp', discarding()!)
                  : ''
              }}
            </p>
          </hlm-dialog-header>
          <hlm-dialog-footer>
            <button
              hlmBtn
              type="button"
              variant="outline"
              (click)="ctx.close()"
            >
              <nabs-action-icon action="cancel" />
              {{ t()('cancel') }}
            </button>
            <button
              hlmBtn
              type="button"
              variant="destructive"
              (click)="ctx.close(); discard()"
            >
              <nabs-action-icon action="delete" />
              {{ t()('calculationDeleteConfirm') }}
            </button>
          </hlm-dialog-footer>
        </hlm-dialog-content>
      </hlm-dialog>
    }
  `,
})
export class Calculations {
  protected readonly api = inject(ArticleApi);
  private readonly router = inject(Router);
  protected readonly t = inject(Preferences).t;
  protected readonly format = inject(Values).format;
  protected readonly states = statuses.calculation;
  protected readonly sorts = calculationSorts;
  protected readonly sortLabels: Record<CalculationSort, Message> = {
    updated: 'calculationChanged',
    subject: 'quotationSubjectShort',
    customer: 'customer',
    price: 'calcPrice',
    margin: 'calcMargin',
    status: 'salesOrderStatus',
  };
  private readonly has = (grant: string) =>
    this.api.grant()?.permissions.includes(grant) ?? false;
  protected readonly canRead = computed(
    () => this.api.freshCredential() && this.has(calculationGrants.read),
  );
  protected readonly canWrite = computed(
    () =>
      this.has(calculationGrants.write) &&
      this.has(quotationGrants.read) &&
      this.has(quotationGrants.draft),
  );
  protected readonly copyDialog = viewChild(CalculationCopyDialog);
  private readonly discardDialog = viewChild<HlmDialog>('discardDialog');
  protected readonly discarding = signal<ListedCalculation | null>(null);
  protected readonly starting = signal(false);
  protected readonly notice = signal<string | null>(null);

  private readonly query = signal('');
  private readonly status = signal<CalculationStatus | ''>('');
  private readonly withoutCustomer = signal(false);
  protected readonly templates = signal(false);
  protected readonly sort = signal<CalculationSort>('updated');
  protected readonly size = signal<PageSize>(25);
  private readonly reloads = signal(0);
  /** Another question starts at the first page. */
  protected readonly page = linkedSignal({
    source: () => [
      this.query(),
      this.status(),
      this.withoutCustomer(),
      this.templates(),
      this.sort(),
      this.size(),
      this.api.scopedContext(),
    ],
    computation: () => 1,
  });
  protected readonly loaded = signal<Loaded>({ kind: 'loading' });
  protected readonly rows = computed(() => {
    const loaded = this.loaded();
    return loaded.kind === 'ready' ? loaded.items : null;
  });
  protected readonly total = computed(() => {
    const loaded = this.loaded();
    return loaded.kind === 'ready' ? loaded.total : 0;
  });
  protected readonly pages = computed(() =>
    Math.max(1, Math.ceil(this.total() / this.size())),
  );
  protected readonly filtered = computed(
    () => !!this.query() || !!this.status() || this.withoutCustomer(),
  );
  protected readonly facets = computed(() => [
    {
      key: 'status',
      label: this.t()('salesOrderStatus'),
      options: calculationStatuses.map((value) => ({
        value,
        label: this.t()(this.states[value].label),
      })),
    },
    {
      key: 'customer',
      label: this.t()('customer'),
      options: [
        { value: openCustomer, label: this.t()('calculationWithoutCustomer') },
      ],
    },
  ]);
  protected readonly activeFilters = computed<ActiveFilter[]>(() => {
    const t = this.t();
    const status = this.status();
    return [
      ...(status
        ? [
            {
              key: 'status',
              label: `${t('salesOrderStatus')}: ${t(this.states[status].label)}`,
            },
          ]
        : []),
      ...(this.withoutCustomer()
        ? [{ key: 'customer', label: t('calculationWithoutCustomer') }]
        : []),
      ...(this.query() ? [{ key: 'search', label: `“${this.query()}”` }] : []),
    ];
  });
  protected readonly rowKey = (item: ListedCalculation) => item.quotationId;
  protected readonly exportFrom = computed(() => ({
    path: '/v1/sales/calculations',
    query: {
      text: this.query(),
      status: this.status(),
      without_customer: this.withoutCustomer() ? 'true' : null,
      templates: this.templates() ? 'true' : null,
    },
  }));
  protected readonly columns = computed(
    (): RecordColumn<ListedCalculation>[] => {
      const t = this.t();
      const queryParams = recordScopeQuery(this.api.grant());
      return [
        {
          key: 'subject',
          summary: 'reference',
          label: t('quotationSubjectShort'),
          header: true,
          wrap: true,
          value: (item) => this.name(item),
          link: (item) => ({
            route: [calculationsRoute, item.quotationId],
            queryParams,
          }),
        },
        ...(this.templates()
          ? []
          : [
              {
                key: 'customer',
                summary: 'title' as const,
                label: t('customer'),
                value: ({ customer }: ListedCalculation) =>
                  customer
                    ? `${customer.code} · ${customer.name}`
                    : t('calculationNoCustomer'),
              },
            ]),
        {
          key: 'price',
          summary: 'figure',
          label: t('calcPrice'),
          numeric: true,
          value: (item) => this.format().money(item.price),
        },
        { key: 'margin', label: t('calcMargin'), numeric: true },
        ...(this.templates()
          ? []
          : [
              {
                key: 'status',
                summary: 'status' as const,
                label: t('salesOrderStatus'),
              },
            ]),
        { key: 'changed', label: t('calculationChanged') },
        { key: 'actions', label: t('calculationActions'), hiddenLabel: true },
      ];
    },
  );

  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    inject(PageSearch).register({
      label: 'calculations',
      placeholder: 'searchPlaceholderCalculations',
      url: 'shared',
      available: this.canRead,
      query: this.query.asReadonly(),
      search: (text) => this.query.set(text.trim().slice(0, 80)),
      clear: () => this.clear(),
    });
    forgetClearedSearch(this.query);
    const link = toSignal(inject(ActivatedRoute).queryParamMap, {
      requireSync: true,
    });
    effect(() => {
      const q = link().get('q');
      if (q && bookmarkSearchTerm(q)) this.query.set(q.trim().slice(0, 80));
    });
    effect((onCleanup) => {
      this.reloads();
      const query = {
        offset: (this.page() - 1) * this.size(),
        limit: this.size(),
        text: this.query(),
        status: this.status(),
        withoutCustomer: this.withoutCustomer(),
        templates: this.templates(),
        sort: this.sort(),
      };
      if (!this.canRead() || !this.api.credentialStillCurrent()) return;
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      void listCalculations(
        query,
        this.api.requestHeaders(),
        controller.signal,
      ).then((read) => {
        if (controller.signal.aborted) return;
        if (read.kind === 'ok') {
          this.loaded.set({ kind: 'ready', ...read.value });
          // The last entry of a page was deleted.
          if (!read.value.items.length && this.page() > 1)
            this.page.set(this.pages());
        } else
          this.loaded.set({
            kind: read.kind === 'denied' ? 'denied' : 'unavailable',
          });
      });
    });
  }

  private name(item: ListedCalculation) {
    return (
      item.subject ?? item.customer?.name ?? this.t()('calcTabCalculation')
    );
  }

  protected named(message: Message, item: ListedCalculation) {
    return this.t()(message).replace('{name}', this.name(item));
  }

  protected reload() {
    this.reloads.update((value) => value + 1);
  }

  protected choose(key: string, value: string) {
    if (key === 'customer') this.withoutCustomer.set(value === openCustomer);
    const status = calculationStatuses.find((item) => item === value);
    if (key === 'status' && status) this.status.set(status);
  }

  protected look(value: unknown) {
    this.status.set('');
    this.withoutCustomer.set(false);
    this.loaded.set({ kind: 'loading' });
    this.templates.set(value === 'templates');
  }

  protected changeSort(value: string | null | undefined) {
    const sort = calculationSorts.find((item) => item === value);
    if (sort) this.sort.set(sort);
  }

  protected remove(key: string) {
    if (key === 'status') this.status.set('');
    if (key === 'customer') this.withoutCustomer.set(false);
    if (key === 'search') this.query.set('');
  }

  protected clear() {
    this.query.set('');
    this.status.set('');
    this.withoutCustomer.set(false);
  }

  protected open(id: string) {
    void this.router.navigate([calculationsRoute, id], {
      queryParams: recordScopeQuery(this.api.grant()),
    });
  }

  /** Opens an empty calculation at once; its subject can be changed there. */
  protected async start() {
    if (this.starting()) return;
    this.starting.set(true);
    this.notice.set(null);
    const context = this.api.scopedContext();
    const template = this.templates();
    const result = await startCalculation(
      {
        quotation_id: crypto.randomUUID(),
        ...(template ? { template } : {}),
        subject: template
          ? this.t()('calculationTemplateSubject')
          : this.t()('quotationDefaultSubject').replace(
              '{date}',
              this.format().date(new Date().toLocaleDateString('sv')),
            ),
      },
      this.api.requestHeaders(),
      new AbortController().signal,
    );
    this.starting.set(false);
    if (this.destroyRef.destroyed || context !== this.api.scopedContext())
      return;
    if (result.kind === 'ok') this.open(result.value.id);
    else
      this.notice.set(
        refusalText(this.t(), result.refusal) ??
          this.t()(
            result.kind === 'denied' ? 'calcWriteDenied' : 'calcWriteUnknown',
          ),
      );
  }

  protected ask(item: ListedCalculation) {
    this.discarding.set(item);
    this.discardDialog()?.open();
  }

  protected async discard() {
    const item = this.discarding();
    if (!item) return;
    this.notice.set(null);
    const result = await discardCalculation(
      item,
      this.api.requestHeaders(),
      new AbortController().signal,
    );
    if (result.kind === 'ok')
      toast.success(this.named('calculationDeleted', item));
    else
      this.notice.set(
        refusalText(this.t(), result.refusal) ??
          this.t()(
            result.kind === 'denied' ? 'calcWriteDenied' : 'calcWriteUnknown',
          ),
      );
    this.reload();
  }
}

@Component({
  selector: 'nabs-calculations-guide',
  imports: [MasterDataGlossary],
  template: `
    <p>{{ t()('scopeMeaning') }}</p>
    <p>{{ t()('calculationsIntro') }}</p>
    <p>{{ t()('calculationsGuideStart') }}</p>
    <p>{{ t()('calculationsGuideOffer') }}</p>
    <p>{{ t()('calcInternalNote') }}</p>
    <nabs-master-data-glossary [entries]="['bom', 'sku']" />
  `,
})
export class CalculationsGuide {
  protected readonly t = inject(Preferences).t;
}
