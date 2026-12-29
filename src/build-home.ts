import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  linkedSignal,
  resource,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmLabel } from '@spartan-ng/helm/label';
import { debounceTime } from 'rxjs';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import { readBomDirectory, bomReadGrant } from './bom-explorer-api';
import { Lookup, type LookupHit, type LookupSearch } from './lookup';
import { BuildReadiness, materialNeedsReader } from './material-needs';
import { buildPieces } from './bom-pin';
import {
  createNeededDrafts,
  type Build,
  type BuildQuestion,
  type MaterialNeed,
} from './material-needs-api';
import {
  measuredMaterialsRoute,
  measuredReadGrant,
} from './measured-definition-api';
import type { Message } from './messages';
import {
  orderPurchasingGrants,
  type OrderPurchaseOrder,
} from './order-purchasing-api';
import { Preferences } from './preferences';
import { exact } from './part-quantity';
import { ProposedOrders } from './proposed-orders';
import { RecordCell, RecordList, type RecordColumn } from './record-list';
import { articleLink, RecordLink } from './record-link';
import { recordScopeQuery } from './record-links';
import { offerExport } from './table-export';
import { StockPurchaseOrders } from './stock-purchase-orders';
import {
  recentStockRuns,
  stockRunGrants,
  stockRunsRoute,
  type StockRunCompletion,
} from './stock-run-api';
import { Feedback, ListPanel, PageHeading, StatusLabel } from './ui';
import { UnresolvedParts } from './unresolved-parts';
import { Values } from './values';
import { newestFirst } from './version-order';
import { warehouseGrants } from './warehouse-api';

type Pin = Pick<BuildQuestion, 'sku' | 'revision'>;

// The workshop's page: what do we build, what does it still need, what is
// ready to be finished, and what was built lately. The question is part of
// the address; every figure is Procurement's net answer.
@Component({
  selector: 'nabs-build-home',
  imports: [
    ActionIcon,
    BuildReadiness,
    Feedback,
    HlmButtonImports,
    HlmCardImports,
    HlmInput,
    HlmLabel,
    ListPanel,
    Lookup,
    PageHeading,
    ProposedOrders,
    ReactiveFormsModule,
    RecordCell,
    RecordLink,
    RecordList,
    RouterLink,
    StatusLabel,
    StockPurchaseOrders,
    UnresolvedParts,
  ],
  template: `
    <nabs-page-heading
      [title]="t()('stockRuns')"
      [description]="t()('stockRunIntro')"
    >
      @if (canWeigh()) {
        <a
          hlmBtn
          variant="outline"
          [routerLink]="measuredMaterialsRoute"
          [queryParams]="scope()"
          ><nabs-action-icon action="open" />{{ t()('measured') }}</a
        >
      }
    </nabs-page-heading>
    <div class="grid min-w-0 gap-(--section-gap)">
      @if (canAsk()) {
        <section hlmCard aria-labelledby="build-question">
          <div hlmCardHeader>
            <h2 hlmCardTitle id="build-question">{{ t()('buildWhat') }}</h2>
          </div>
          <div hlmCardContent class="grid gap-4">
            <div class="grid gap-3 sm:grid-cols-[minmax(0,1fr)_8rem]">
              <div class="grid content-start gap-1.5">
                <label hlmLabel for="build-article">{{
                  t()('buildArticle')
                }}</label>
                <nabs-lookup
                  inputId="build-article"
                  [placeholder]="t()('buildArticleHint')"
                  [search]="find"
                  [empty]="t()('buildArticleEmpty')"
                  [value]="chosen()"
                  (valueChange)="choose($event)"
                />
              </div>
              <div class="grid content-start gap-1.5">
                <label hlmLabel for="build-quantity">{{
                  t()('buildQuantity')
                }}</label>
                <input
                  hlmInput
                  id="build-quantity"
                  inputmode="numeric"
                  maxlength="7"
                  autocomplete="off"
                  [formControl]="quantity"
                  [attr.aria-invalid]="invalid()"
                  [attr.aria-describedby]="
                    invalid() ? 'build-quantity-error' : null
                  "
                />
              </div>
            </div>
            @if (invalid()) {
              <nabs-feedback
                id="build-quantity-error"
                tone="error"
                [message]="t()('articleBomPiecesInvalid')"
              />
            } @else {
              <nabs-build-readiness [reader]="reader" />
              @if (asked() && !reader.allowed()) {
                <nabs-feedback [message]="t()('needsDenied')" />
              }
            }
          </div>
        </section>
      }
      @if (!invalid() && asked(); as pin) {
        @if (needs(); as answer) {
          <section
            nabsListPanel
            headingId="build-builds"
            aria-labelledby="build-builds"
            [title]="t()('buildBuilds')"
          >
            <nabs-record-list
              listId="build-builds"
              [caption]="t()('buildBuilds')"
              [hideCaption]="true"
              [columns]="buildColumns()"
              [rows]="answer.builds"
              [key]="buildKey"
            >
              <ng-template
                [nabsCellOf]="answer.builds"
                nabsCell="state"
                let-build
              >
                <nabs-status-label
                  [tone]="build.ready ? 'success' : 'warning'"
                  >{{
                    t()(build.ready ? 'buildReady' : 'buildWaiting')
                  }}</nabs-status-label
                >
                @if (!build.ready) {
                  <span class="block text-sm text-muted-foreground">{{
                    waitsFor(build)
                  }}</span>
                }
              </ng-template>
              <ng-template
                [nabsCellOf]="answer.builds"
                nabsCell="action"
                let-build
              >
                @if (canFinish()) {
                  <a
                    hlmBtn
                    size="sm"
                    class="whitespace-nowrap no-underline"
                    [variant]="build.ready ? 'default' : 'outline'"
                    [routerLink]="[route, 'new', build.sku, build.revision]"
                    [queryParams]="finishQuery(build)"
                    [attr.aria-label]="
                      t()('stockRunRecord') + ': ' + build.name
                    "
                    ><nabs-action-icon action="finish" />{{
                      t()('stockRunRecord')
                    }}</a
                  >
                }
              </ng-template>
            </nabs-record-list>
          </section>
          <section
            nabsListPanel
            headingId="build-parts"
            aria-labelledby="build-parts"
            [title]="t()(everyPart() ? 'buildParts' : 'buildMissingParts')"
          >
            @if (!everyPart() && !parts().length) {
              <p class="m-0">{{ t()('buildNothingMissing') }}</p>
            } @else {
              <nabs-record-list
                listId="build-parts"
                [caption]="t()('buildParts')"
                [hideCaption]="true"
                [columns]="partColumns()"
                [rows]="parts()"
                [key]="partKey"
              />
            }
            @if (answer.purchases.length) {
              <div class="flex flex-wrap items-center gap-2">
                <button
                  hlmBtn
                  variant="outline"
                  size="sm"
                  type="button"
                  [attr.aria-pressed]="everyPart()"
                  (click)="everyPart.set(!everyPart())"
                >
                  <nabs-action-icon
                    [action]="everyPart() ? 'collapse' : 'expand'"
                  />{{
                    t()(everyPart() ? 'buildOnlyMissing' : 'buildAllParts')
                  }}
                </button>
                <a
                  hlmBtn
                  variant="outline"
                  size="sm"
                  class="no-underline"
                  [routerLink]="[
                    '/manufacturing/boms',
                    pin.sku,
                    pin.revision,
                    'structure',
                  ]"
                  [queryParams]="scope()"
                  ><nabs-action-icon action="open" />{{ t()('buildGross') }}</a
                >
              </div>
            }
          </section>
          @if (answer.purchaseOrders.length || answer.unresolved.length) {
            <section
              nabsListPanel
              headingId="build-orders"
              aria-labelledby="build-orders"
              [title]="t()('buildOrders')"
            >
              <nabs-proposed-orders [orders]="answer.purchaseOrders" />
              @if (answer.unresolved.length) {
                <h3 class="m-0 text-sm font-semibold">
                  {{ t()('orderPurchasingUnresolved') }}
                </h3>
                <nabs-unresolved-parts [parts]="answer.unresolved" />
              }
              @if (answer.purchaseOrders.length) {
                @if (canDraft()) {
                  <div>
                    <button
                      hlmBtn
                      type="button"
                      aria-describedby="build-orders-help"
                      [disabled]="busy()"
                      (click)="draft()"
                    >
                      <nabs-action-icon action="create" />{{
                        t()('reorderCreate')
                      }}
                    </button>
                  </div>
                }
                <p
                  id="build-orders-help"
                  class="m-0 text-sm text-muted-foreground"
                >
                  {{
                    t()(canDraft() ? 'reorderCreateHelp' : 'reorderCreateRole')
                  }}
                </p>
              }
            </section>
          }
        }
        <nabs-feedback
          [tone]="busy() ? 'neutral' : 'error'"
          [message]="notice() ? t()(notice()!) : ''"
        />
        @if (created().length) {
          <section
            nabsListPanel
            headingId="build-created"
            aria-labelledby="build-created"
            [title]="t()('stockOrdersCreated')"
          >
            <nabs-stock-purchase-orders
              [orders]="created()"
              (ordersChange)="changed($event)"
            />
          </section>
        }
        @if (drafts().length) {
          <section
            nabsListPanel
            headingId="build-drafts"
            aria-labelledby="build-drafts"
            [title]="t()('buildDrafts')"
          >
            <ul class="m-0 grid list-none gap-2 p-0">
              @for (draft of drafts(); track draft.id) {
                <li>
                  <nabs-record-link kind="purchase-order" [ref]="draft.id">{{
                    t()('buildDraftOpen').replace('{supplier}', draft.supplier)
                  }}</nabs-record-link>
                </li>
              }
            </ul>
          </section>
        }
      }
      @if (canReadRuns()) {
        <section
          nabsListPanel
          headingId="build-recent"
          aria-labelledby="build-recent"
          [title]="t()('buildRecent')"
        >
          @let recent = runs.value();
          @if (recent?.kind === 'ok' && !recentRows()?.length) {
            <p class="m-0">
              {{ t()(asked() ? 'buildRecentNoneOf' : 'buildRecentNone') }}
            </p>
          } @else if (recent && recent.kind !== 'ok') {
            <nabs-feedback tone="error" [message]="t()('stockRunReadFailed')" />
            <div>
              <button
                hlmBtn
                variant="outline"
                type="button"
                (click)="runs.reload()"
              >
                <nabs-action-icon action="retry" />{{
                  t()('stockRunReadAgain')
                }}
              </button>
            </div>
          } @else {
            <nabs-record-list
              listId="build-recent"
              [caption]="t()('buildRecent')"
              [hideCaption]="true"
              [columns]="runColumns()"
              [rows]="recentRows()"
              [key]="runKey"
            />
          }
        </section>
      }
    </div>
  `,
})
export class BuildHome {
  /** The question of the address. */
  readonly asked = input<BuildQuestion | null>(null);
  private readonly api = inject(ArticleApi);
  private readonly router = inject(Router);
  protected readonly t = inject(Preferences).t;
  protected readonly format = inject(Values).format;
  protected readonly route = stockRunsRoute;
  protected readonly scope = computed(() => recordScopeQuery(this.api.grant()));
  private readonly held = computed(() => this.api.grant()?.permissions ?? []);
  protected readonly measuredMaterialsRoute = measuredMaterialsRoute;
  // Few need amounts by weight, so the way is here and not in the menu.
  protected readonly canWeigh = computed(() =>
    this.held().includes(measuredReadGrant),
  );
  protected readonly canAsk = computed(() => this.holds(bomReadGrant));
  protected readonly canReadRuns = computed(() =>
    this.holds(stockRunGrants.read),
  );
  protected readonly canFinish = computed(() =>
    this.holds(
      stockRunGrants.read,
      stockRunGrants.complete,
      stockRunGrants.unitRoles,
      warehouseGrants.layout,
    ),
  );
  protected readonly canDraft = computed(() =>
    this.holds(orderPurchasingGrants.draft),
  );
  protected readonly quantity = new FormControl('1', { nonNullable: true });
  protected readonly invalid = signal(false);
  /** A quantity is typed that the address does not have yet. */
  private typing = false;
  protected readonly reader = materialNeedsReader(this.asked);
  protected readonly needs = this.reader.needs;
  /** Every bought part, or only those that are not all in stock. */
  protected readonly everyPart = linkedSignal({
    source: this.asked,
    computation: () => false,
  });
  protected readonly parts = computed(() =>
    (this.needs()?.purchases ?? []).filter(
      (part) => this.everyPart() || part.inStock < part.needed,
    ),
  );
  private readonly picked = signal<LookupHit<Pin> | null>(null);
  protected readonly chosen = computed((): LookupHit<Pin> | null => {
    const asked = this.asked();
    if (!asked) return null;
    const picked = this.picked();
    const key = `${asked.sku}/${asked.revision}`;
    return picked?.key === key ? picked : { key, label: key, value: asked };
  });
  protected readonly busy = signal(false);
  protected readonly notice = signal<Message | null>(null);
  protected readonly created = signal<OrderPurchaseOrder[]>([]);
  /** The drafts that bring parts of this build; those just made are shown in
   * full above. */
  protected readonly drafts = computed(() => {
    const shown = this.created().map((order) => order.id);
    return (this.needs()?.drafts ?? []).filter(({ id }) => !shown.includes(id));
  });
  // Reused only to repeat the same command after an unconfirmed answer.
  private commandId: string | null = null;
  private readonly lifetime = new AbortController();

  protected readonly runs = resource({
    params: () => {
      this.api.scopedContext();
      return this.canReadRuns()
        ? { sku: this.asked()?.sku, headers: this.api.requestHeaders() }
        : undefined;
    },
    loader: ({ params, abortSignal }) =>
      recentStockRuns(params.headers, abortSignal, params.sku),
  });
  protected readonly recentRows = computed(() => {
    const read = this.runs.value();
    return read?.kind === 'ok' ? read.value : null;
  });

  protected readonly buildKey = (build: Build) =>
    `${build.sku}/${build.revision}`;
  protected readonly partKey = (part: MaterialNeed) =>
    `${part.sku}/${part.revision ?? ''}`;
  protected readonly runKey = (run: StockRunCompletion) => run.run_id;
  protected readonly buildColumns = computed((): RecordColumn<Build>[] => {
    const t = this.t();
    return [
      {
        key: 'article',
        label: t('goodsReceiptArticle'),
        header: true,
        wrap: true,
        summary: 'title',
        value: (build) => `${build.name} · ${build.sku}`,
        version: (build) => build.revision,
        link: (build) => articleLink(this.api.grant(), build.sku),
      },
      {
        key: 'quantity',
        label: t('buildQuantity'),
        numeric: true,
        summary: 'figure',
        value: (build) => this.pieces(build.quantity),
      },
      { key: 'state', label: t('buildState'), summary: 'status' },
      {
        key: 'action',
        label: t('stockRunRecord'),
        hiddenLabel: true,
      },
    ];
  });
  protected readonly partColumns = computed(
    (): RecordColumn<MaterialNeed>[] => {
      const t = this.t();
      const figure = (
        key: 'needed' | 'inStock' | 'onOrder' | 'drafted' | 'missing',
        label: Message,
      ): RecordColumn<MaterialNeed> => ({
        key,
        label: t(label),
        numeric: true,
        sort: (part) => part[key],
        value: (part) => this.pieces(part[key], part.unit),
      });
      return [
        {
          key: 'article',
          label: t('goodsReceiptArticle'),
          header: true,
          wrap: true,
          summary: 'title',
          sort: (part) => part.name,
          value: (part) => `${part.name} · ${part.sku}`,
          version: (part) => part.revision,
          part: (part) => (part.revision ? 'assembly' : 'part'),
          link: (part) => articleLink(this.api.grant(), part.sku),
        },
        figure('needed', 'buildNeeded'),
        figure('inStock', 'bomTreeInStock'),
        figure('onOrder', 'bomTreeOnOrder'),
        figure('drafted', 'bomTreeDrafted'),
        { ...figure('missing', 'buildMissing'), summary: 'figure' },
      ];
    },
  );
  protected readonly runColumns = computed(
    (): RecordColumn<StockRunCompletion>[] => {
      const t = this.t();
      return [
        {
          key: 'article',
          label: t('goodsReceiptArticle'),
          header: true,
          wrap: true,
          summary: 'reference',
          value: (run) => run.sku,
          version: (run) => run.revision,
          link: (run) => ({
            route: [stockRunsRoute, run.run_id],
            queryParams: this.scope(),
          }),
        },
        {
          key: 'date',
          label: t('stockRunReported'),
          summary: 'title',
          value: (run) =>
            run.recorded_at ? this.format().instant(run.recorded_at) : '–',
        },
        {
          key: 'good',
          label: t('stockRunGood'),
          numeric: true,
          summary: 'figure',
          value: (run) => this.pieces(Number(run.good_output)),
        },
      ];
    },
  );

  // Released bills of materials by article number or name.
  protected readonly find: LookupSearch<Pin> = async (text, signal) => {
    const context = this.api.scopedContext();
    const result = await readBomDirectory(
      {
        headers: this.api.requestHeaders(),
        signal,
        current: () =>
          !signal.aborted &&
          context === this.api.scopedContext() &&
          this.api.credentialStillCurrent(),
      },
      {
        q: text.trim().slice(0, 64),
        status: 'released',
        asOf: '',
        sort: 'sku',
      },
      null,
    );
    if (!('value' in result)) return { note: this.t()(result.message) };
    return newestFirst(result.value.items).map(
      ({ sku, revision, name }, index, all) => ({
        key: `${sku}/${revision}`,
        label: `${sku}/${revision}`,
        detail:
          all[index - 1]?.sku === sku
            ? `${name} · ${this.t()('bomOlderVersion')}`
            : name,
        value: { sku, revision },
      }),
    );
  };

  constructor() {
    inject(DestroyRef).onDestroy(() => this.lifetime.abort());
    offerExport(() => (this.needs() ? this.reader.exportFrom() : null));
    effect(() => {
      const asked = this.asked();
      untracked(() => {
        const picked = this.picked()?.value;
        if (picked?.sku !== asked?.sku || picked?.revision !== asked?.revision)
          this.picked.set(null);
        // The address of an earlier choice never replaces what is being typed.
        if (asked && !this.typing) {
          this.quantity.reset(asked.quantity, { emitEvent: false });
          this.invalid.set(false);
        }
        this.created.set([]);
        this.notice.set(null);
        this.commandId = null;
      });
    });
    this.quantity.valueChanges.pipe(takeUntilDestroyed()).subscribe((value) => {
      this.typing = true;
      this.invalid.set(!buildPieces.test(value.trim()));
    });
    this.quantity.valueChanges
      .pipe(debounceTime(300), takeUntilDestroyed())
      .subscribe(() => {
        const pin = this.picked()?.value ?? this.asked();
        if (pin) this.ask(pin);
      });
  }

  protected choose(hit: LookupHit<Pin> | null) {
    this.picked.set(hit);
    if (hit) this.ask(hit.value);
  }

  private ask({ sku, revision }: Pin) {
    const quantity = this.quantity.value.trim();
    if (!buildPieces.test(quantity)) return;
    this.typing = false;
    void this.router.navigate([stockRunsRoute], {
      queryParams: { ...this.scope(), sku, revision, quantity },
      replaceUrl: true,
    });
  }

  protected async draft() {
    const asked = this.asked();
    if (!asked || this.busy()) return;
    this.commandId ??= crypto.randomUUID();
    this.busy.set(true);
    this.notice.set('busy');
    const result = await createNeededDrafts(
      this.commandId,
      asked,
      this.api.requestHeaders(),
      this.lifetime.signal,
    );
    if (this.lifetime.signal.aborted) return;
    this.busy.set(false);
    if (this.asked() !== asked) return;
    if (result.kind === 'unknown') {
      this.notice.set('orderPurchasingUnknown');
      return;
    }
    this.commandId = null;
    if (result.kind === 'ok') {
      this.notice.set(null);
      this.created.set(result.value.purchaseOrders);
      this.reader.reload();
      return;
    }
    if (result.kind === 'conflict') this.reader.reload();
    this.notice.set(
      result.kind === 'conflict'
        ? 'reorderChanged'
        : result.kind === 'denied'
          ? 'orderPurchasingWriteDenied'
          : 'orderPurchasingInvalid',
    );
  }

  /** A draft was sent: its parts are ordered now. */
  protected changed(orders: OrderPurchaseOrder[]) {
    this.created.set(orders);
    this.reader.reload();
  }

  protected finishQuery(build: Build) {
    return { ...this.scope(), quantity: build.quantity };
  }

  /** The direct parts that are not all in stock, e.g. "2 × Greifer". */
  protected waitsFor(build: Build) {
    const open = build.parts.filter((part) => part.inStock < part.needed);
    const shown = open
      .slice(0, 3)
      .map((part) => {
        const short = exact(part.needed - part.inStock);
        return part.unit === 'EA'
          ? `${short} × ${part.name}`
          : `${this.pieces(short, part.unit)} ${part.name}`;
      })
      .join(', ');
    return open.length > 3
      ? `${shown} ${this.t()('buildMore').replace('{count}', `${open.length - 3}`)}`
      : shown;
  }

  private holds(...names: string[]) {
    return names.every((name) => this.held().includes(name));
  }

  private pieces(value: number, unit = 'EA') {
    return this.format().quantity(String(value), unit);
  }
}
