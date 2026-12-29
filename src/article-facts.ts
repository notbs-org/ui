import { LucideChartLine } from '@lucide/angular';
import { HlmBadge } from '@spartan-ng/helm/badge';
import { HlmButton } from '@spartan-ng/helm/button';
import {
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { ArticleApi } from './article-api';
import { PageCrumbs } from './breadcrumb-bar';
import {
  type OrderFigure,
  type Part,
  purchaseOrderRead,
  type DeliveryTimes,
  readDeliveryTimes,
  readOrders,
  readStock,
  type StockFigure,
  stockDirectoryRead,
} from './article-insights-api';
import { readArticleManagement } from './article-management-api';
import { lifecycleLabels, standardLabels } from './article-pim';
import { Preferences } from './preferences';
import { purchaseDirectoryRoute } from './purchase-directory-api';
import { recordScopeQuery } from './record-links';
import {
  readStockAges,
  stockAgeGrants,
  type StockAge,
  rangeText,
  youngRecord,
} from './stock-age-api';
import { StatusLabel } from './ui';
import { UnitPipe } from './unit-pipe';
import { dayCount, formatQuantity, Values } from './values';

type ManagementFacts = {
  lifecycle: keyof typeof lifecycleLabels;
  preferred: boolean;
  standardKind: keyof typeof standardLabels;
};

// Key facts of one Article from their owners; each tile needs its own grant.
@Component({
  selector: 'nabs-article-facts',
  imports: [
    HlmBadge,
    HlmButton,
    LucideChartLine,
    UnitPipe,
    RouterLink,
    StatusLabel,
  ],
  template: `
    <ul class="facts" role="list" [attr.aria-label]="t()('articleFacts')">
      @if (management(); as facts) {
        <li>
          <span class="label">{{ t()('pimLifecycle') }}</span>
          <span class="value">
            <nabs-status-label [tone]="tone(facts.lifecycle)">{{
              t()(lifecycleLabels[facts.lifecycle])
            }}</nabs-status-label>
            @if (facts.preferred) {
              <span hlmBadge variant="outline">{{ t()('pimPreferred') }}</span>
            }
            @if (facts.standardKind !== 'regular') {
              <span hlmBadge variant="outline">{{
                t()(standardLabels[facts.standardKind])
              }}</span>
            }
          </span>
        </li>
      }
      @if (salesPrice(); as price) {
        <li>
          <span class="label">{{ t()('articleSalesPrice') }}</span>
          <span class="value">{{ price }}</span>
        </li>
      }
      @if (showStock()) {
        <li>
          <span class="label">{{ t()('insightAvailable') }}</span>
          <span class="value">
            @switch (stock().state) {
              @case ('known') {
                {{ stockText() }}
              }
              @case ('loading') {
                …
              }
              @default {
                <span class="muted">{{ t()('svcUnknown') }}</span>
              }
            }
          </span>
        </li>
      }
      @if (age(); as facts) {
        <li>
          <span class="label">{{ t()('stockAgesUsed') }}</span>
          <span class="value">
            {{ format().quantity('' + facts.issuedLastYear, facts.unit) }}
            @if (young(facts); as day) {
              <small class="muted">{{
                t()('stockAgesRecorded').replace('{date}', format().date(day))
              }}</small>
            }
            @if (facts.issuedLastYear) {
              <small class="muted"
                >{{ t()('stockAgesRange') }} {{ range(facts) }}</small
              >
            }
            <small class="muted">
              @if (facts.lastIssue; as day) {
                {{ t()('stockAgesLastIssue') }} {{ format().date(day) }}
              } @else if (!facts.since) {
                {{ t()('stockAgesUnknown') }}
              } @else if (!facts.issuedLastYear) {
                {{ t()('stockAgesNever') }}
              }
            </small>
          </span>
        </li>
      }
      @if (usedIn(); as usage) {
        <li>
          <span class="label">{{ t()('articleUsedIn') }}</span>
          <span class="value">
            @if (usage.count) {
              <a
                [routerLink]="[]"
                queryParamsHandling="preserve"
                fragment="bom"
                >{{
                  usage.count === 1
                    ? t()('articleUsedInOne')
                    : t()('articleUsedInMany').replace(
                        '{count}',
                        usage.count + (usage.more ? '+' : '')
                      )
                }}</a
              >
            } @else {
              <span class="muted">{{ t()('articleUsedInNone') }}</span>
            }
          </span>
        </li>
      }
      @if (showOrders()) {
        @let figure = orderFigure();
        <li>
          <span class="label">{{ t()('insightOrdered') }}</span>
          <span class="value">
            @if (figure) {
              @if (figure.ordered || figure.orders) {
                <a
                  [routerLink]="purchaseRoute"
                  [queryParams]="{
                    tenant: scope()?.tenant,
                    organization: scope()?.organization,
                    sku: sku(),
                  }"
                  >{{ count(figure.pieces) }}{{ figure.more ? '+' : '' }}
                  {{ figure.unit | nabsUnit }}
                  @if (figure.orders) {
                    · {{ figure.orders }}
                    {{
                      t()(
                        figure.orders === 1 ? 'insightOrder' : 'insightOrders'
                      )
                    }}
                  }
                </a>
              } @else {
                <span class="muted">0</span>
              }
            } @else {
              <span class="muted">{{
                orders().state === 'loading' ? '…' : t()('svcUnknown')
              }}</span>
            }
          </span>
        </li>
      }
      @if (delivery(); as times) {
        <li>
          <span class="label">{{ t()('articleDeliveryTime') }}</span>
          <span class="value">
            {{ dayCount(times.usual) }}
            @if (times.shortest !== times.longest) {
              <small class="muted">{{
                t()('articleDeliveryRange')
                  .replace('{from}', '' + times.shortest)
                  .replace('{to}', dayCount(times.longest))
              }}</small>
            }
          </span>
        </li>
      }
      @if (api.canSeePurchasePrices() && orderFigure()?.lastPrice; as price) {
        <li>
          <span class="label">{{ t()('insightLastPrice') }}</span>
          <span class="value">
            <!-- How the price developed opens next to the article. -->
            <button
              hlmBtn
              variant="link"
              type="button"
              class="h-auto justify-start p-0 text-start"
              (click)="page.showFigures()"
            >
              {{
                format().unitPrice(
                  price.amount,
                  price.per,
                  price.unit,
                  price.currency
                )
              }}
              <svg lucideChartLine aria-hidden="true"></svg>
            </button>
            @if (price.number) {
              <small class="muted">{{ price.number }}</small>
            }
          </span>
        </li>
      }
    </ul>
  `,
  styles: `
    .facts {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr));
      gap: var(--space-3);
      margin: 0 0 var(--content-gap);
      padding: 0;
      list-style: none;
    }
    li {
      display: grid;
      gap: var(--space-1);
      align-content: start;
      padding: var(--space-3) var(--space-4);
      border: var(--border-width) solid var(--edge);
      border-radius: var(--radius);
      background: var(--surface);
    }
    /* Two in a row on a phone, so that what follows stays in sight. */
    @media (max-width: 640px) {
      .facts {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: var(--space-2);
      }
      li {
        padding: var(--space-2) var(--space-3);
        overflow-wrap: anywhere;
      }
    }
    .label {
      color: var(--muted);
      font-size: 0.8rem;
    }
    .value {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-1) var(--space-2);
      font-weight: 600;
    }
    .muted {
      color: var(--muted);
      font-weight: 400;
    }
  `,
})
export class ArticleFacts {
  protected readonly page = inject(PageCrumbs);
  readonly articleId = input.required<string>();
  readonly sku = input.required<string>();
  // A new Article revision (rename, lifecycle or policy change) reloads the facts.
  readonly revision = input<number>(0);
  readonly salesPrice = input<string | null>(null);
  protected readonly t = inject(Preferences).t;
  private readonly locale = inject(Preferences).locale;
  protected readonly api = inject(ArticleApi);
  protected readonly lifecycleLabels = lifecycleLabels;
  protected readonly standardLabels = standardLabels;
  protected readonly purchaseRoute = purchaseDirectoryRoute;
  protected readonly scope = computed(() => recordScopeQuery(this.api.grant()));
  protected readonly showStock = computed(
    () => this.api.grant()?.permissions.includes(stockDirectoryRead) ?? false,
  );
  protected readonly showOrders = computed(
    () => this.api.grant()?.permissions.includes(purchaseOrderRead) ?? false,
  );
  private readonly showAge = computed(() => {
    const permissions = this.api.grant()?.permissions ?? [];
    return stockAgeGrants.every((grant) => permissions.includes(grant));
  });
  /** Only once something arrived in full. */
  protected readonly delivery = signal<DeliveryTimes | null>(null);
  /** Only while there is stock. */
  protected readonly age = signal<StockAge | null>(null);
  /** Assemblies that use the article directly; `more` beyond those read. */
  readonly usedIn = input<{ count: number; more: boolean } | null>(null);
  protected readonly format = inject(Values).format;
  protected readonly management = signal<ManagementFacts | null>(null);
  protected readonly stock = signal<Part<StockFigure>>({ state: 'loading' });
  protected readonly orders = signal<Part<OrderFigure>>({ state: 'loading' });
  protected readonly orderFigure = computed(() => {
    const part = this.orders();
    return part.state === 'known' ? part.value : null;
  });
  protected readonly stockText = computed(() => {
    const part = this.stock();
    if (part.state !== 'known') return '';
    const { available, unit, warehouses } = part.value;
    return `${formatQuantity(this.locale(), String(available), unit)}${warehouses > 1 ? ` · ${warehouses} ${this.t()('insightWarehousesShort')}` : ''}`;
  });

  constructor() {
    effect((onCleanup) => {
      const id = this.articleId();
      const sku = this.sku();
      this.revision();
      const stockAllowed = this.showStock();
      const ordersAllowed = this.showOrders();
      const ageAllowed = this.showAge();
      const context = this.api.scopedContext();
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      const current = () =>
        !controller.signal.aborted &&
        context === this.api.scopedContext() &&
        this.api.credentialStillCurrent();
      const headers = this.api.requestHeaders();
      this.management.set(null);
      this.stock.set({ state: 'loading' });
      this.orders.set({ state: 'loading' });
      this.age.set(null);
      this.delivery.set(null);
      if (ordersAllowed)
        void readDeliveryTimes(sku, headers, controller.signal).then((read) => {
          if (current() && read.kind === 'ok' && read.value !== 'none')
            this.delivery.set(read.value);
        });
      if (ageAllowed)
        void readStockAges({ sku }, headers, controller.signal).then((read) => {
          if (current() && read.kind === 'ok')
            this.age.set(read.value.rows.at(0) ?? null);
        });
      if (this.api.canSearchArticles())
        void readArticleManagement(id, headers, controller.signal).then(
          (read) => {
            if (current() && read.kind === 'ready')
              this.management.set({
                lifecycle: read.value.lifecycle,
                preferred: read.value.preferred,
                standardKind: read.value.standardKind,
              });
          },
        );
      if (stockAllowed)
        void readStock([sku], headers, controller.signal).then((map) => {
          if (current())
            this.stock.set(map.get(sku) ?? { state: 'unavailable' });
        });
      if (ordersAllowed)
        void readOrders(sku, headers, controller.signal)
          .catch(() => ({ state: 'unavailable' }) as const)
          .then((part) => {
            if (current()) this.orders.set(part);
          });
    });
  }

  protected tone(lifecycle: ManagementFacts['lifecycle']) {
    return lifecycle === 'active'
      ? ('success' as const)
      : lifecycle === 'blocked' || lifecycle === 'obsolete'
        ? ('error' as const)
        : lifecycle === 'phase_out'
          ? ('warning' as const)
          : ('neutral' as const);
  }

  protected count(value: number) {
    return new Intl.NumberFormat(this.locale()).format(value);
  }

  protected dayCount(days: number) {
    return dayCount(days, this.locale(), this.t());
  }

  protected readonly young = youngRecord;

  protected range(age: StockAge) {
    return rangeText(this.t(), this.locale(), age);
  }
}
