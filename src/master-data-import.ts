import { HlmCardImports } from '@spartan-ng/helm/card';
import { ActionIcon } from './action-icon';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  LucideDatabase,
  LucideFileUp,
  LucideListChecks,
  LucidePackageCheck,
  LucideUpload,
} from '@lucide/angular';
import { HlmBadge } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { RecordList, RecordCell } from './record-list';
import { map } from 'rxjs';
import { ArticleApi } from './article-api';
import { DocumentDropZone } from './document-drop-zone';
import {
  applyImport,
  checkImport,
  importAccept,
  importGrants,
  importRoute,
  templateColumns,
  readImport,
  stockCorrectionGrants,
  stockImportRoute,
  templateHref,
  withoutStock,
  attributeChangeText,
  type ChangeField,
  type ImportKind,
  type ImportRow,
  type ImportSource,
  type ImportUpload,
  type RowStatus,
  type SpreadsheetImport,
} from './master-data-import-api';
import type { Message } from './messages';
import { shownValue } from './shown-value';
import type { ProposalFact } from './workspace-proposal-api';
import { Preferences } from './preferences';
import { recordScopeQuery } from './record-links';
import { fileError, rowError } from './import-row-errors';
import { RecordTabs } from './page-tabs';
import { RecordLayout } from './record-layout';
import { salesOrdersRoute } from './sales-api';
import { readOrderLabels } from './sales-order-labels';
import { HlmStepperImports } from '@spartan-ng/helm/stepper';
import { Feedback, PageHeading } from './ui';
import { formatInstant, Values } from './values';
import { unitRolesWrite } from './article-new-units';
import { UnitPipe } from './unit-pipe';

type Loaded =
  | { kind: 'upload' }
  | { kind: 'loading' }
  | { kind: 'denied' | 'missing' | 'unavailable' }
  | { kind: 'ok'; value: SpreadsheetImport };
type Filter = RowStatus | 'all';

const statusText: Record<RowStatus, Message> = {
  new: 'importStatusNew',
  changed: 'importStatusChanged',
  unchanged: 'importStatusUnchanged',
  error: 'importStatusError',
  created: 'importStatusCreated',
  updated: 'importStatusUpdated',
  booked: 'importStatusBooked',
};
const changeText: Record<ChangeField, Message> = {
  roles: 'importChangeRoles',
  address: 'importChangeAddress',
  name: 'importChangeName',
  contact: 'importChangeContact',
  payment_days: 'importChangePaymentDays',
  currency: 'importChangeCurrency',
  language: 'importChangeLanguage',
  kind: 'importChangeKind',
  sales_price: 'importChangeSalesPrice',
  purchase_price: 'importChangePurchasePrice',
  preferred_supplier: 'importChangeSupplier',
  supplier_article_number: 'importChangeSupplierNumber',
  minimum_stock: 'importChangeMinimumStock',
  vat_percent: 'importChangeVat',
  tariff_number: 'importChangeTariff',
  origin_country: 'importChangeOrigin',
  net_weight_kg: 'importChangeWeight',
  class: 'importChangeClass',
  attributes: 'importChangeAttributes',
  tags: 'importChangeTags',
};
/** The lead time and the supplier's number are part of the supplier in the owner's list. */
const valueFields: Partial<Record<ProposalFact, ChangeField>> = {
  salesPrice: 'sales_price',
  purchasePrice: 'purchase_price',
  supplier: 'preferred_supplier',
  leadTime: 'preferred_supplier',
  supplierNumber: 'supplier_article_number',
};
const valueText: Partial<Record<ProposalFact, Message>> = {
  salesPrice: 'importChangeSalesPrice',
  purchasePrice: 'importChangePurchasePrice',
  supplier: 'importChangeSupplier',
  leadTime: 'importChangeLeadTime',
  supplierNumber: 'importChangeSupplierNumber',
};
const kindText: Record<ImportKind, Message> = {
  partners: 'importKindPartners',
  articles: 'importKindArticles',
  stock: 'stockImportKind',
};
const templateText: Record<ImportKind, Message> = {
  partners: 'importTemplatePartners',
  articles: 'importTemplateArticles',
  stock: 'stockImportTemplate',
};
// Master Data partners and Articles, or Inventory stock: the same page with
// the owner's words, grants and template.
const sources = {
  master: {
    title: 'importTitle',
    intro: 'importIntro',
    hint: 'importTemplateHint',
    apply: 'importStepApply',
    applyLabel: 'importApply',
    applyOneLabel: 'importApplyOne',
    appliedOn: 'importAppliedOn',
    dropHint: 'importDropHint',
    tooLarge: 'importTooLarge',
    nothing: 'importNothing',
    kinds: ['partners', 'articles'],
    grants: importGrants,
    results: ['created', 'updated', 'unchanged', 'error'],
  },
  stock: {
    title: 'importTitle',
    intro: 'stockImportIntro',
    hint: 'stockImportHint',
    apply: 'stockBook',
    applyLabel: 'stockImportApply',
    applyOneLabel: 'stockImportApplyOne',
    appliedOn: 'stockBookedOn',
    dropHint: 'stockImportDropHint',
    tooLarge: 'stockImportTooLarge',
    nothing: 'stockImportNothing',
    kinds: ['stock'],
    grants: {
      check: stockCorrectionGrants.write,
      apply: stockCorrectionGrants.write,
    },
    results: ['booked', 'unchanged', 'error'],
  },
} as const satisfies Record<
  ImportSource,
  {
    title: Message;
    intro: Message;
    hint: Message;
    apply: Message;
    applyLabel: Message;
    applyOneLabel: Message;
    appliedOn: Message;
    dropHint: Message;
    tooLarge: Message;
    nothing: Message;
    kinds: readonly ImportKind[];
    grants: { check: string; apply: string };
    results: readonly RowStatus[];
  }
>;
const badge: Record<RowStatus, string> = {
  new: 'border-primary/40 bg-primary/10 text-primary',
  changed: 'border-warning/50 bg-warning/10',
  unchanged: 'bg-muted text-muted-foreground',
  error: 'border-destructive/40 bg-destructive/10 text-destructive',
  created: 'border-primary/40 bg-primary/10 text-primary',
  updated: 'border-warning/50 bg-warning/10',
  booked: 'border-primary/40 bg-primary/10 text-primary',
};
// What Inventory answers when an article file says nothing about stock.
const noStock = [
  'The header row must name the columns sku and quantity',
  'The file has no rows below the header',
  'No row has a quantity',
];
// Large files show this many rows until the person asks for all.
const shownRows = 200;

// Master Data → Import (ui#402) and Stock → Import (ui#408):
// upload a spreadsheet, review the owner's dry run row by row, then import
// or book it. The import is kept in the URL so a reload or a link from the
// assistant opens the same check.
@Component({
  selector: 'nabs-master-data-import',
  host: { class: 'block' },
  imports: [
    UnitPipe,
    ActionIcon,
    DocumentDropZone,
    Feedback,
    HlmBadge,
    HlmButtonImports,
    HlmCardImports,
    RecordList,
    RecordCell,
    NgTemplateOutlet,
    PageHeading,
    RecordLayout,
    RecordTabs,
    RouterLink,
    HlmStepperImports,
  ],
  template: `
    <nabs-page-heading
      [title]="t()(config.title)"
      [description]="t()(config.intro)"
    />
    @if (tabs().length > 1) {
      <nabs-record-tabs
        [label]="t()('importSources')"
        [tabs]="tabs()"
        [current]="source"
      />
    }
    @let state = loaded();
    <nabs-record-layout>
      <hlm-stepper [label]="t()('importSteps')" [step]="step()">
        <hlm-step
          [label]="t()('importStepUpload')"
          [icon]="icons.file"
          [completed]="state.kind === 'ok'"
          [editable]="state.kind !== 'ok'"
        >
          @switch (state.kind) {
            @case ('loading') {
              <nabs-feedback [message]="t()('importReading')" />
            }
            @case ('denied') {
              <nabs-feedback
                tone="error"
                [message]="
                  t()(source === 'stock' ? 'stockImportDenied' : 'importDenied')
                "
              />
            }
            @case ('missing') {
              <nabs-feedback tone="error" [message]="t()('importMissing')" />
              <div>
                <button
                  hlmBtn
                  variant="outline"
                  type="button"
                  (click)="restart()"
                >
                  <nabs-action-icon action="create" />
                  {{ t()('importAnother') }}
                </button>
              </div>
            }
            @case ('unavailable') {
              <nabs-feedback
                tone="error"
                [message]="t()('importUnavailable')"
              />
              <div>
                <button
                  hlmBtn
                  variant="outline"
                  type="button"
                  (click)="reload()"
                >
                  <nabs-action-icon action="retry" />
                  {{ t()('importRetry') }}
                </button>
              </div>
            }
            @case ('upload') {
              <section hlmCard aria-labelledby="import-upload">
                <div hlmCardHeader>
                  <h2 hlmCardTitle id="import-upload">
                    {{ t()('importUploadHeading') }}
                  </h2>
                </div>
                <div hlmCardContent class="@container [overflow-wrap:anywhere]">
                  <nabs-document-drop-zone
                    fieldId="import-file"
                    [hint]="config.dropHint"
                    action="importChooseFile"
                    [accept]="accept"
                    [multiple]="false"
                    [disabled]="busy()"
                    (files)="upload($event[0])"
                  />
                  <nabs-feedback
                    [tone]="uploadError() ? 'error' : 'neutral'"
                    [message]="uploadNote()"
                  />
                </div>
              </section>
              <section hlmCard aria-labelledby="import-templates">
                <div hlmCardHeader>
                  <h2 hlmCardTitle id="import-templates">
                    {{ t()('importTemplates') }}
                  </h2>
                </div>
                <div hlmCardContent class="@container [overflow-wrap:anywhere]">
                  <ul class="m-0 grid list-none gap-3 p-0 @2xl:grid-cols-2">
                    @for (kind of config.kinds; track kind) {
                      <li class="grid min-w-0 content-start gap-1">
                        <a
                          hlmBtn
                          variant="outline"
                          class="justify-self-start no-underline"
                          [href]="template(kind)"
                          [attr.download]="kind + '.csv'"
                          ><nabs-action-icon action="download" />
                          {{ t()(templateText[kind]) }}
                        </a>
                        <code class="text-xs text-muted-foreground">{{
                          columns(kind)
                        }}</code>
                      </li>
                    }
                  </ul>
                  <p class="mt-3 mb-0 text-sm text-muted-foreground">
                    {{ t()(config.hint) }}
                  </p>
                  @if (canImportStock()) {
                    <p class="mt-3 mb-0 text-sm">
                      {{ t()('importStockHint') }}
                    </p>
                  }
                </div>
              </section>
            }
          }
        </hlm-step>
        <hlm-step
          [label]="t()('importStepCheck')"
          [icon]="icons.check"
          [completed]="!!result()"
          [editable]="!result()"
        >
          @if (!result()) {
            <ng-container *ngTemplateOutlet="report" />
          }
        </hlm-step>
        <hlm-step
          [label]="t()('importStepResult')"
          [icon]="icons.result"
          [completed]="false"
        >
          @if (result()) {
            <ng-container *ngTemplateOutlet="report" />
          }
        </hlm-step>
      </hlm-stepper>
      <ng-template #report>
        @if (state.kind === 'ok') {
          @let item = state.value;
          <section hlmCard aria-labelledby="import-report">
            <div hlmCardHeader>
              <h2
                hlmCardTitle
                id="import-report"
                class="focus:outline-none"
                tabindex="-1"
                #reportHeading
              >
                {{ t()(kindText[item.kind]) }}
              </h2>
            </div>
            <div hlmCardContent class="@container [overflow-wrap:anywhere]">
              <p class="mt-0 mb-3 text-sm text-muted-foreground">
                {{ stamp(item) }}
              </p>
              @if (unread(item); as columns) {
                <p class="mt-0 mb-3 font-medium">{{ columns }}</p>
              }
              @if (item.uncounted) {
                <p class="mt-0 mb-3 text-sm">{{ uncounted(item) }}</p>
              }
              @if (replacesStock()) {
                <nabs-feedback
                  class="mb-3 block"
                  [message]="t()('stockImportReplaces')"
                />
              }
              <div
                class="mb-3 flex flex-wrap gap-2"
                role="group"
                [attr.aria-label]="t()('importFilter')"
              >
                @for (option of filters(); track option.id) {
                  <button
                    hlmBtn
                    size="sm"
                    type="button"
                    [variant]="filter() === option.id ? 'default' : 'outline'"
                    [attr.aria-pressed]="filter() === option.id"
                    (click)="choose(option.id)"
                  >
                    {{ option.label }}
                    <span class="tabular-nums">{{ option.count }}</span>
                  </button>
                }
              </div>
              @if (rows().length) {
                <nabs-record-list
                  key="row"
                  [caption]="t()(kindText[item.kind])"
                  [hideCaption]="true"
                  [rows]="shown()"
                >
                  <ng-template
                    [nabsCellOf]="shown()"
                    [sortValue]="(row) => row.row"
                    nabsCell="importRow"
                    [label]="t()('importRow')"
                    let-row
                  >
                    {{ row.row }}
                  </ng-template>
                  <ng-template
                    [nabsCellOf]="shown()"
                    [sortValue]="(row) => row.key"
                    nabsCell="code"
                    [label]="
                      t()(item.kind === 'partners' ? 'importCode' : 'sku')
                    "
                    let-row
                  >
                    <span class="sm:whitespace-nowrap">{{ row.key }}</span>
                    @if (row.revision) {
                      <div class="text-sm font-normal text-muted-foreground">
                        {{ row.revision }}
                      </div>
                    }
                  </ng-template>
                  @if (item.kind === 'stock') {
                    <ng-template
                      [nabsCellOf]="shown()"
                      [sortValue]="
                        (row) => (row.counted ? +row.counted.value : null)
                      "
                      nabsCell="stockChange"
                      [label]="t()('stockChange')"
                      let-row
                      numeric
                    >
                      @if (row.counted; as counted) {
                        {{ format().plain(row.expected?.value ?? '0') }} →
                        {{ format().plain(counted.value) }}
                        {{ counted.unit | nabsUnit }}
                      }
                    </ng-template>
                    @if (placed()) {
                      <ng-template
                        [nabsCellOf]="shown()"
                        [sortValue]="(row) => row.location?.code"
                        nabsCell="stockLocation"
                        [label]="t()('shelfColumn')"
                        let-row
                      >
                        @if (row.location; as place) {
                          {{ place.name }}
                          @if (place.new && !item.result) {
                            <span hlmBadge variant="outline">{{
                              t()('stockLocationNew')
                            }}</span>
                          }
                        }
                      </ng-template>
                    }
                  }
                  <ng-template
                    [nabsCellOf]="shown()"
                    [sortValue]="(row) => statusLabel(row.status)"
                    nabsCell="importStatus"
                    [label]="t()('importStatus')"
                    let-row
                  >
                    <span
                      hlmBadge
                      variant="outline"
                      [class]="badge[row.status]"
                    >
                      {{ statusLabel(row.status) }}
                    </span>
                  </ng-template>
                  <ng-template
                    [nabsCellOf]="shown()"
                    [sortValue]="(row) => row.errors.length"
                    nabsCell="importDetails"
                    [label]="t()('importDetails')"
                    let-row
                  >
                    <ng-container
                      *ngTemplateOutlet="details; context: { $implicit: row }"
                    />
                  </ng-template>
                </nabs-record-list>
                @if (rows().length > shown().length) {
                  <button
                    hlmBtn
                    variant="ghost"
                    size="sm"
                    type="button"
                    class="mt-2"
                    (click)="all.set(true)"
                  >
                    <nabs-action-icon action="expand" />
                    {{ more() }}
                  </button>
                }
              } @else {
                <p class="m-0 text-sm text-muted-foreground">
                  {{ t()('importNoRows') }}
                </p>
              }
            </div>
          </section>
          @if (!item.result && item.withdrawals.length) {
            <section hlmCard aria-labelledby="import-withdrawals">
              <div hlmCardHeader>
                <h2 hlmCardTitle id="import-withdrawals">
                  {{ t()('stockWithdrawals') }}
                </h2>
              </div>
              <div hlmCardContent class="@container [overflow-wrap:anywhere]">
                <ul class="m-0 grid list-none gap-1 p-0 text-sm">
                  @for (entry of item.withdrawals; track entry.orderId) {
                    <li>
                      @if (orderLabels().get(entry.orderId); as label) {
                        <a
                          [routerLink]="[salesOrdersRoute, entry.orderId]"
                          [queryParams]="scopeQuery()"
                          >{{ label }}</a
                        >
                      } @else {
                        {{ t()('stockOrderHidden') }}
                      }
                      · {{ format().plain(entry.quantity.value) }}
                      {{ entry.quantity.unit | nabsUnit }}
                    </li>
                  }
                </ul>
              </div>
            </section>
          }
          @if (stock(); as next) {
            <section hlmCard aria-labelledby="import-stock">
              <div hlmCardHeader>
                <h2 hlmCardTitle id="import-stock">
                  {{ t()('importStockHeading') }}
                </h2>
              </div>
              <div hlmCardContent class="@container [overflow-wrap:anywhere]">
                @if (next.kind === 'ok') {
                  <p class="mt-0 mb-3 text-sm">{{ stockFound(next.value) }}</p>
                  <a
                    hlmBtn
                    class="no-underline"
                    [routerLink]="stockImportRoute"
                    [queryParams]="{ import: next.value.id }"
                    queryParamsHandling="merge"
                  >
                    <nabs-action-icon action="next" />
                    {{ t()('importStockOpen') }}
                  </a>
                } @else {
                  <nabs-feedback
                    [tone]="next.kind === 'checking' ? 'neutral' : 'error'"
                    [message]="stockNote(next)"
                  />
                  @if (next.kind !== 'checking') {
                    <button
                      hlmBtn
                      variant="outline"
                      type="button"
                      (click)="checkStock()"
                    >
                      <nabs-action-icon action="retry" />
                      {{ t()('importRetry') }}
                    </button>
                  }
                }
              </div>
            </section>
          }
          @if (!item.result) {
            <section hlmCard aria-labelledby="import-apply">
              <div hlmCardContent class="@container [overflow-wrap:anywhere]">
                <h2 id="import-apply" class="sr-only">
                  {{ t()(config.apply) }}
                </h2>
                @if (applyNote(); as note) {
                  <p class="mt-0 mb-3 text-sm">{{ t()(note) }}</p>
                }
                <nabs-feedback
                  [tone]="applyError() ? 'error' : 'neutral'"
                  [message]="
                    applyError()
                      ? t()(applyError()!)
                      : busy()
                        ? t()('importApplying')
                        : ''
                  "
                />
                <div class="flex flex-wrap gap-2">
                  @if (canApply() && writable(item) > 0) {
                    <button
                      hlmBtn
                      type="button"
                      [disabled]="busy()"
                      (click)="apply(item)"
                    >
                      <nabs-action-icon action="confirm" />
                      {{ applyLabel(item) }}
                    </button>
                  }
                  @if (applyError() === 'importBusy') {
                    <button
                      hlmBtn
                      variant="outline"
                      type="button"
                      (click)="reload()"
                    >
                      <nabs-action-icon action="retry" />
                      {{ t()('importRetry') }}
                    </button>
                  }
                  <button
                    hlmBtn
                    variant="outline"
                    type="button"
                    [disabled]="busy()"
                    (click)="restart()"
                  >
                    <nabs-action-icon action="create" />
                    {{ t()('importAnother') }}
                  </button>
                </div>
              </div>
            </section>
          } @else {
            <div>
              <button
                hlmBtn
                variant="outline"
                type="button"
                (click)="restart()"
              >
                <nabs-action-icon action="create" />
                {{ t()('importAnother') }}
              </button>
            </div>
          }
        }
      </ng-template>
    </nabs-record-layout>
    <ng-template #details let-row>
      @if (row.errors.length) {
        <ul class="m-0 list-none p-0 text-destructive">
          @for (error of row.errors; track $index) {
            <li>{{ errorText(error, row) }}</li>
          }
        </ul>
      } @else if (row.changes.length) {
        {{ changes(row) }}
      }
    </ng-template>
  `,
})
export class MasterDataImportPage {
  protected readonly icons = {
    file: LucideFileUp,
    check: LucideListChecks,
    result: LucidePackageCheck,
  };
  private readonly api = inject(ArticleApi);
  private readonly preferences = inject(Preferences);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  protected readonly format = inject(Values).format;
  protected readonly t = this.preferences.t;
  protected readonly source: ImportSource =
    this.route.snapshot.data['source'] === 'stock' ? 'stock' : 'master';
  protected readonly config = sources[this.source];
  protected readonly salesOrdersRoute = salesOrdersRoute;
  protected readonly accept = importAccept;
  protected template(kind: ImportKind) {
    return templateHref(kind, this.rights());
  }
  protected columns(kind: ImportKind) {
    return templateColumns(kind, this.rights()).join(', ');
  }
  protected readonly templateText = templateText;
  protected readonly kindText = kindText;
  protected readonly badge = badge;

  private readonly id = toSignal(
    this.route.queryParamMap.pipe(map((params) => params.get('import'))),
    { initialValue: null },
  );
  protected readonly loaded = signal<Loaded>({ kind: 'upload' });
  protected readonly busy = signal(false);
  private readonly uploading = signal<string | null>(null);
  protected readonly uploadError = signal<Message | null>(null);
  private readonly unreadable = signal('');
  protected readonly applyError = signal<Message | null>(null);
  protected readonly filter = signal<Filter>('all');
  protected readonly all = signal(false);
  private readonly reloads = signal(0);
  private readonly reportHeading =
    viewChild<ElementRef<HTMLElement>>('reportHeading');
  private controller?: AbortController;
  private fresh: string | null = null;

  protected readonly stockImportRoute = stockImportRoute;
  /** Master data bring no stock; who may count it finds the way here. */
  protected readonly canImportStock = computed(
    () =>
      this.source === 'master' &&
      this.permissions().includes(stockCorrectionGrants.write),
  );
  /** One menu entry, two kinds of lists; each is offered to who may bring it. */
  protected readonly tabs = computed(() => {
    const t = this.t();
    const granted = this.permissions();
    return [
      {
        id: 'master',
        label: t('importSourceMaster'),
        route: [importRoute],
        grant: importGrants.check,
      },
      {
        id: 'stock',
        label: t('stockImportKind'),
        route: [stockImportRoute],
        grant: stockCorrectionGrants.write,
      },
    ].filter(({ grant }) => granted.includes(grant));
  });
  private readonly rights = computed(() => ({
    purchasePrices: this.api.canSeePurchasePrices(),
    units: this.permissions().includes(unitRolesWrite),
    stock: this.canImportStock(),
  }));
  /** The uploaded articles, kept until their stock is checked too. */
  private file: { id: string; file: File } | null = null;
  protected readonly stock = signal<ImportUpload | { kind: 'checking' } | null>(
    null,
  );
  private readonly permissions = computed(
    () => this.api.grant()?.permissions ?? [],
  );
  protected readonly canApply = computed(() =>
    this.permissions().includes(this.config.grants.apply),
  );
  protected readonly scopeQuery = computed(() =>
    recordScopeQuery(this.api.grant()),
  );
  protected readonly orderLabels = signal<ReadonlyMap<string, string>>(
    new Map(),
  );
  private readonly current = computed(() => {
    const state = this.loaded();
    return state.kind === 'ok' ? state.value : null;
  });

  protected readonly result = computed(() => this.current()?.result ?? null);
  /** The file, what it changes, what was written. */
  protected readonly step = computed(() =>
    this.result() ? 2 : this.current() ? 1 : 0,
  );

  protected readonly filters = computed(() => {
    const item = this.current();
    if (!item) return [];
    const t = this.t();
    const report = item.result ?? item.check;
    const statuses: readonly RowStatus[] = item.result
      ? this.config.results
      : ['new', 'changed', 'unchanged', 'error'];
    const count = (status: RowStatus) => report.counts[status] ?? 0;
    return [
      {
        id: 'all' as Filter,
        label: t('importAll'),
        count: statuses.reduce((sum, status) => sum + count(status), 0),
      },
      ...statuses
        .filter((status) => count(status) > 0)
        .map((status) => ({
          id: status as Filter,
          label: this.statusLabel(status),
          count: count(status),
        })),
    ];
  });
  /** The file says where the goods lie. */
  protected readonly placed = computed(() => {
    const item = this.current();
    return !!(item?.result ?? item?.check)?.rows.some((row) => row.location);
  });
  /** Before booking: the file sets another figure for existing stock. */
  protected readonly replacesStock = computed(() => {
    const item = this.current();
    return (
      !!item &&
      !item.result &&
      item.check.rows.some(
        (row) =>
          row.status === 'changed' &&
          !!row.expected &&
          row.expected.value !== '0' &&
          !!row.counted,
      )
    );
  });
  protected readonly rows = computed((): ImportRow[] => {
    const item = this.current();
    if (!item) return [];
    const rows = (item.result ?? item.check).rows;
    const filter = this.filter();
    return filter === 'all'
      ? rows
      : rows.filter((row) => row.status === filter);
  });
  protected readonly shown = computed(() =>
    this.all() ? this.rows() : this.rows().slice(0, shownRows),
  );
  protected readonly more = computed(() =>
    this.t()('importMore').replace('{count}', `${this.rows().length}`),
  );
  protected readonly uploadNote = computed(() => {
    const t = this.t();
    const error = this.uploadError();
    if (error === 'importUnreadable')
      return t(error).replace(
        '{detail}',
        fileError(this.unreadable(), t).replace(/\.$/, ''),
      );
    if (error) return t(error);
    const name = this.uploading();
    return name ? t('importChecking').replace('{name}', name) : '';
  });
  protected readonly applyNote = computed((): Message | null => {
    const item = this.current();
    if (!item) return null;
    if (this.writable(item) === 0) return this.config.nothing;
    if (!this.canApply()) return 'importNoApply';
    return item.check.counts.error ? 'importErrorsSkipped' : null;
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.controller?.abort());
    // The body aborts what it replaces; a skipped run keeps the upload's call.
    effect(() => {
      this.api.scopedContext();
      this.reloads();
      const id = this.id();
      const canCheck = this.permissions().includes(this.config.grants.check);
      untracked(() => {
        this.applyError.set(null);
        this.uploadError.set(null);
        this.filter.set('all');
        this.all.set(false);
        this.stock.set(null);
        if (this.file?.id !== id) this.file = null;
        this.orderLabels.set(new Map());
        if (!canCheck || !this.api.credentialStillCurrent()) {
          this.controller?.abort();
          this.loaded.set({ kind: 'denied' });
          // The menu has one entry; who only counts stock starts there.
          if (!id && this.canImportStock())
            void this.router.navigate([stockImportRoute], {
              queryParamsHandling: 'preserve',
              replaceUrl: true,
            });
          return;
        }
        if (!id) {
          this.controller?.abort();
          this.controller = new AbortController();
          this.loaded.set({ kind: 'upload' });
          return;
        }
        // Just uploaded: the owner's answer is already shown.
        if (id === this.fresh) {
          this.fresh = null;
          return;
        }
        this.controller?.abort();
        const controller = new AbortController();
        this.controller = controller;
        this.loaded.set({ kind: 'loading' });
        void readImport(
          id,
          this.api.requestHeaders(),
          controller.signal,
          this.source,
        ).then((read) => {
          if (controller.signal.aborted) return;
          this.loaded.set(read);
          if (read.kind === 'ok') this.label(read.value, controller);
        });
      });
    });
  }

  protected reload() {
    this.reloads.update((value) => value + 1);
  }

  protected restart() {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { import: null },
      queryParamsHandling: 'merge',
    });
    if (!this.id()) this.reload();
  }

  protected choose(filter: Filter) {
    this.filter.set(filter);
    this.all.set(false);
  }

  protected async upload(file: File | undefined) {
    const controller = this.controller;
    if (!file || !controller || this.busy()) return;
    this.busy.set(true);
    this.uploadError.set(null);
    this.uploading.set(file.name);
    const result = await checkImport(
      file,
      this.api.requestHeaders(),
      controller.signal,
      this.source,
    );
    if (controller.signal.aborted) return;
    this.uploading.set(null);
    if (result.kind !== 'ok') {
      this.busy.set(false);
      if (result.kind === 'unreadable') this.unreadable.set(result.detail);
      this.uploadError.set(
        (
          {
            'too-large': this.config.tooLarge,
            type: 'importWrongType',
            denied:
              this.source === 'stock' ? 'stockImportDenied' : 'importDenied',
            unavailable: 'importUploadFailed',
            unreadable: 'importUnreadable',
            conflict: 'stockNoWarehouse',
          } as const
        )[result.kind],
      );
      return;
    }
    this.loaded.set(result);
    this.label(result.value, controller);
    this.fresh = result.value.id;
    this.file = { id: result.value.id, file };
    await this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { import: result.value.id },
      queryParamsHandling: 'merge',
    });
    this.busy.set(false);
    this.focusReport();
    // Nothing to import first: the articles exist already.
    if (!this.writable(result.value)) void this.checkStock();
  }

  protected async apply(item: SpreadsheetImport) {
    const controller = this.controller;
    if (!controller || this.busy() || !this.canApply()) return;
    this.busy.set(true);
    this.applyError.set(null);
    const result = await applyImport(
      item.id,
      this.api.requestHeaders(),
      controller.signal,
      this.source,
    );
    if (controller.signal.aborted) return;
    this.busy.set(false);
    if (result.kind === 'ok') {
      this.filter.set('all');
      this.all.set(false);
      this.loaded.set(result);
      this.focusReport();
      void this.checkStock();
      return;
    }
    this.applyError.set(
      result.kind === 'denied'
        ? 'importNoApply'
        : result.kind === 'conflict'
          ? this.source === 'stock'
            ? 'stockNoWarehouse'
            : 'importBusy'
          : result.kind === 'missing'
            ? 'importMissing'
            : 'importApplyFailed',
    );
  }

  /** Articles may bring their stock: now that they exist, the same file is
   * checked for it. Booking it stays a step of its own. */
  protected async checkStock() {
    const controller = this.controller;
    const file = this.file?.file;
    if (!controller || !file || !this.canImportStock()) return;
    if (this.current()?.kind !== 'articles') return;
    this.stock.set({ kind: 'checking' });
    const result = await checkImport(
      file,
      this.api.requestHeaders(),
      controller.signal,
      'stock',
    );
    if (controller.signal.aborted) return;
    const nothing =
      result.kind === 'ok'
        ? !this.writable(result.value) && !result.value.check.counts.error
        : result.kind === 'unreadable' && noStock.includes(result.detail);
    this.stock.set(nothing ? null : result);
  }

  protected stockFound(item: SpreadsheetImport) {
    const t = this.t();
    const rows = this.writable(item);
    const errors = item.check.counts.error ?? 0;
    return [
      rows === 1
        ? t('importStockFoundOne')
        : t('importStockFound').replace('{count}', `${rows}`),
      ...(errors
        ? [t('importStockErrors').replace('{count}', `${errors}`)]
        : []),
    ].join(' ');
  }

  protected stockNote(
    state: Exclude<ImportUpload, { kind: 'ok' }> | { kind: 'checking' },
  ) {
    const t = this.t();
    return state.kind === 'checking'
      ? t('importStockChecking')
      : state.kind === 'unreadable'
        ? t('importUnreadable').replace(
            '{detail}',
            fileError(state.detail, t).replace(/\.$/, ''),
          )
        : t(
            state.kind === 'conflict'
              ? 'stockNoWarehouse'
              : 'importUploadFailed',
          );
  }

  protected writable(item: SpreadsheetImport) {
    return (item.check.counts.new ?? 0) + (item.check.counts.changed ?? 0);
  }

  protected applyLabel(item: SpreadsheetImport) {
    const rows = this.writable(item);
    return this.t()(
      rows === 1 ? this.config.applyOneLabel : this.config.applyLabel,
    ).replace('{count}', `${rows}`);
  }

  // New stock rows set the opening stock.
  protected statusLabel(status: RowStatus) {
    return this.t()(
      this.source === 'stock' && status === 'new'
        ? 'stockStatusOpening'
        : statusText[status],
    );
  }

  // Order numbers and customers for the orders that give pieces back.
  private label(item: SpreadsheetImport, controller: AbortController) {
    if (!item.withdrawals.length) return;
    void readOrderLabels(
      item.withdrawals.map((entry) => entry.orderId),
      this.permissions(),
      this.api.requestHeaders(),
      controller.signal,
    ).then((labels) => {
      if (!controller.signal.aborted) this.orderLabels.set(labels);
    });
  }

  protected stamp(item: SpreadsheetImport) {
    const locale = this.preferences.locale();
    return item.result
      ? this.t()(this.config.appliedOn).replace(
          '{date}',
          formatInstant(locale, item.result.applied_at),
        )
      : this.t()('importCheckedOn').replace(
          '{date}',
          formatInstant(locale, item.created_at),
        );
  }

  protected unread(item: SpreadsheetImport) {
    const columns =
      item.kind === 'articles' && this.canImportStock()
        ? withoutStock(item.ignored_columns)
        : item.ignored_columns;
    return columns.length
      ? this.t()(
          item.kind === 'stock' ? 'stockImportIgnored' : 'importIgnored',
        ).replace('{columns}', columns.join(', '))
      : '';
  }

  protected uncounted({ uncounted }: SpreadsheetImport) {
    return uncounted === 1
      ? this.t()('stockImportUncountedOne')
      : this.t()('stockImportUncounted').replace('{count}', `${uncounted}`);
  }

  protected errorText(error: string, row: ImportRow) {
    return rowError(
      error,
      row.key,
      this.current()?.kind ?? this.config.kinds[0],
      this.t(),
    );
  }

  protected changes(row: ImportRow) {
    const t = this.t();
    // With their values below; without the right to see prices only the word is left.
    const told = (field: ChangeField) =>
      row.values.some(({ fact }) => valueFields[fact] === field);
    const shown = (value: string) => shownValue(this.format(), value);
    return row.changes
      .filter(({ field }) => !told(field))
      .map(({ field, cleared }) => {
        const name = t(changeText[field]);
        if (field === 'attributes')
          return `${name} (${row.attributes.map(attributeChangeText).join(', ')})`;
        return cleared
          ? t('importChangeCleared').replace('{field}', name)
          : name;
      })
      .concat(
        row.values.map(({ fact, value, before }) => {
          const name = t(valueText[fact] ?? 'importChangeSupplier');
          return before
            ? `${name} ${shown(before)} → ${shown(value)}`
            : `${name} ${shown(value)}`;
        }),
      )
      .join(', ');
  }

  private focusReport() {
    setTimeout(() => this.reportHeading()?.nativeElement.focus());
  }
}
