import {
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideChevronRight } from '@lucide/angular';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmCollapsibleImports } from '@spartan-ng/helm/collapsible';
import { HlmLabel } from '@spartan-ng/helm/label';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { HlmToggleGroupImports } from '@spartan-ng/helm/toggle-group';
import { ArticleVersionBadge } from './article-version';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import { Preferences } from './preferences';
import {
  pricePeriods,
  readPriceHistory,
  type PricedPurchase,
  type PriceHistory,
  type PricePeriod,
} from './price-history-api';
import { purchaseDirectoryRoute } from './purchase-directory-api';
import { recordScopeQuery } from './record-links';
import { StatusLabel } from './ui';
import {
  formatDate,
  formatInstantDay,
  formatPercent,
  formatUnitPrice,
} from './values';

const day = 86_400_000;
const levels = {
  low: { label: 'priceLow', tone: 'success' },
  normal: { label: 'priceNormal', tone: 'neutral' },
  high: { label: 'priceHigh', tone: 'warning' },
} as const;

const major = (version: string | null) => version?.match(/^v?(\d+)/)?.[1];

/**
 * Whether the purchase price of an article is good and how it developed, as
 * a key figure in the side panel. Procurement decides what counts and when a
 * price is low; this only draws its answer. The list below the chart holds
 * every figure of the chart as text.
 */
@Component({
  selector: 'nabs-price-development',
  imports: [
    ArticleVersionBadge,
    ActionIcon,
    HlmButton,
    HlmCollapsibleImports,
    HlmLabel,
    HlmNativeSelectImports,
    HlmTableImports,
    HlmToggleGroupImports,
    LucideChevronRight,
    RouterLink,
    StatusLabel,
  ],
  template: `
    <section
      class="grid grid-cols-[minmax(0,1fr)] gap-(--section-gap)"
      aria-labelledby="price-development"
      [attr.aria-busy]="loading()"
    >
      <h3 id="price-development" class="m-0 text-sm font-semibold">
        {{ t()('priceDevelopment') }}
      </h3>
      @if (failed()) {
        <p class="m-0" role="alert">{{ t()('priceUnavailable') }}</p>
        <button
          hlmBtn
          variant="outline"
          type="button"
          class="justify-self-start"
          (click)="attempt.set(attempt() + 1)"
        >
          <nabs-action-icon action="retry" />{{ t()('priceRetry') }}
        </button>
      } @else if (history(); as found) {
        @if (found.current; as current) {
          <div class="grid gap-1">
            <p
              class="m-0 text-2xl font-semibold text-foreground"
              data-testid="current-price"
            >
              {{ money(current) }}
            </p>
            <p class="m-0 text-sm text-muted-foreground">
              {{
                t()('priceCurrent').replace('{supplier}', current.supplier.name)
              }}
            </p>
          </div>
        }
        @if (found.suppliers.length > 1) {
          <div class="grid gap-1.5">
            <label hlmLabel for="price-supplier">{{
              t()('priceSupplier')
            }}</label>
            <hlm-native-select
              selectId="price-supplier"
              [value]="supplier()"
              (valueChange)="supplier.set($any($event) ?? '')"
            >
              <option hlmNativeSelectOption value="">
                {{ t()('priceAllSuppliers') }}
              </option>
              @for (item of found.suppliers; track item.id) {
                <option hlmNativeSelectOption [value]="item.id">
                  {{ item.name }}
                </option>
              }
            </hlm-native-select>
          </div>
        }
        @if (found.periods.length) {
          <div
            hlmToggleGroup
            type="single"
            variant="outline"
            role="group"
            [attr.aria-label]="t()('pricePeriod')"
            [value]="found.period"
            (valueChange)="choose($event)"
          >
            @for (item of found.periods; track item) {
              <button
                hlmToggleGroupItem
                type="button"
                [value]="item"
                [aria-label]="periodName(item)"
                class="data-[state=on]:border-primary data-[state=on]:bg-primary/10 data-[state=on]:text-primary"
              >
                {{ t()(periodLabel(item)) }}
              </button>
            }
          </div>
        }
        @if (found.trend; as trend) {
          @let level = levels[trend.level];
          <p class="m-0 flex flex-wrap items-center gap-2 text-sm">
            <nabs-status-label [tone]="level.tone" [icon]="null">{{
              t()(level.label)
            }}</nabs-status-label>
            {{ deviation() }}
          </p>
          <div class="range">
            <div class="bar">
              <span
                class="marker"
                [style.inset-inline-start.%]="position()"
              ></span>
            </div>
            <span>{{ t()('priceLowest') }}</span>
            <span>{{ t()('priceHighest') }}</span>
            <strong>{{ amount(trend.low) }}</strong>
            <strong>{{ amount(trend.high) }}</strong>
          </div>
          <figure class="m-0 grid gap-1">
            <div
              class="plot"
              role="img"
              [attr.aria-label]="chartLabel()"
              (pointermove)="pick($event)"
              (pointerdown)="pick($event)"
            >
              <svg
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <path class="step" [attr.d]="line()" />
              </svg>
              @for (mark of versions(); track mark.x) {
                <span
                  class="version"
                  [class.before]="mark.x > 75"
                  [style.inset-inline-start.%]="mark.x"
                  >{{ mark.label }}</span
                >
              }
              @if (dots()[selected()]; as dot) {
                <span
                  class="dot"
                  [style.inset-inline-start.%]="dot.x"
                  [style.inset-block-start.%]="dot.y"
                ></span>
              }
            </div>
            <div class="axis">
              <span>{{ date(found.from) }}</span>
              <span>{{ date(found.today) }}</span>
            </div>
            @if (found.points[selected()]; as point) {
              <figcaption class="readout" data-testid="price-point">
                <strong>{{ money(point) }}</strong>
                <span>{{ day(point.issuedAt) }}</span>
                <span>{{ point.supplier.name }}</span>
                <a
                  [routerLink]="[orderRoute, point.orderId]"
                  [queryParams]="scope()"
                  >{{ point.orderNumber }}</a
                >
                @if (point.version) {
                  <nabs-article-version [label]="point.version" />
                }
              </figcaption>
            }
          </figure>
          <div hlmCollapsible>
            <button hlmCollapsibleTrigger type="button" class="fold-trigger">
              <svg lucideChevronRight aria-hidden="true"></svg>
              {{ t()('pricePurchases') }} ({{ found.points.length }})
            </button>
            <hlm-collapsible-content>
              <div hlmTableContainer>
                <table
                  hlmTable
                  class="text-xs [&_td]:px-1 [&_th]:px-1"
                  [attr.aria-label]="t()('pricePurchases')"
                >
                  <thead hlmTHead>
                    <tr hlmTr>
                      <th hlmTh scope="col">{{ t()('priceDate') }}</th>
                      <th hlmTh scope="col" class="text-end">
                        {{ t()('pricePerPiece') }}
                      </th>
                      <th hlmTh scope="col" class="whitespace-normal">
                        {{ t()('priceOrder') }}
                      </th>
                    </tr>
                  </thead>
                  <tbody hlmTBody>
                    @for (point of newest(); track $index) {
                      <tr hlmTr>
                        <td hlmTd>{{ day(point.issuedAt) }}</td>
                        <td hlmTd class="text-end tabular-nums">
                          {{ money(point) }}
                        </td>
                        <td hlmTd class="whitespace-normal">
                          <a
                            [routerLink]="[orderRoute, point.orderId]"
                            [queryParams]="scope()"
                            >{{ point.orderNumber }}</a
                          >
                          <span class="block text-muted-foreground">{{
                            point.supplier.name
                          }}</span>
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            </hlm-collapsible-content>
          </div>
        } @else {
          <p class="m-0 text-sm text-muted-foreground">
            {{ t()('priceTooFew') }}
          </p>
        }
        @if (found.otherCurrencies.length) {
          <p class="m-0 text-sm text-muted-foreground">
            {{
              t()('priceOtherCurrencies').replace(
                '{currencies}',
                found.otherCurrencies.join(', ')
              )
            }}
          </p>
        }
        @if (found.truncated) {
          <p class="m-0 text-sm text-muted-foreground">
            {{ t()('priceTruncated') }}
          </p>
        }
      } @else {
        <p class="m-0" role="status">{{ t()('busy') }}</p>
      }
    </section>
  `,
  styles: `
    .range {
      display: grid;
      grid-template-columns: 1fr auto;
      gap: var(--space-1) var(--space-3);
      font-size: 0.8rem;
      font-variant-numeric: tabular-nums;
    }
    .range > :nth-child(odd):not(.bar) {
      text-align: end;
    }
    .range > span {
      color: var(--muted);
    }
    .bar {
      position: relative;
      grid-column: 1 / -1;
      block-size: 0.5rem;
      margin-block: var(--space-2);
      border-radius: 999px;
      background: linear-gradient(
        in oklch to right,
        var(--success),
        var(--warning),
        var(--error)
      );
    }
    .marker {
      position: absolute;
      inset-block: -0.3rem;
      inline-size: 0.5rem;
      translate: -50%;
      border: 2px solid var(--surface);
      border-radius: 999px;
      background: var(--ink);
    }
    .plot {
      position: relative;
      block-size: 9rem;
      /* The dot stays whole at both ends. */
      margin-inline: 0.4rem;
      border-block-end: 1px solid var(--edge);
      cursor: crosshair;
      touch-action: pan-y;
    }
    .plot svg {
      position: absolute;
      inset: 0;
      inline-size: 100%;
      block-size: 100%;
      overflow: visible;
    }
    .step {
      fill: none;
      vector-effect: non-scaling-stroke;
      stroke: var(--accent);
      stroke-width: 2px;
      stroke-linejoin: round;
      stroke-linecap: round;
    }
    .dot {
      position: absolute;
      inline-size: 0.75rem;
      block-size: 0.75rem;
      translate: -50% -50%;
      border: 2px solid var(--surface);
      border-radius: 999px;
      background: var(--accent);
      pointer-events: none;
    }
    .version {
      position: absolute;
      inset-block: 0;
      padding-inline: var(--space-1);
      border-inline-start: 1px solid var(--edge-strong);
      color: var(--muted);
      font-size: 0.75rem;
      pointer-events: none;
    }
    .version.before {
      translate: -100%;
      border-inline: 0 solid var(--edge-strong);
      border-inline-end-width: 1px;
    }
    .axis {
      display: flex;
      justify-content: space-between;
      gap: var(--space-2);
      color: var(--muted);
      font-size: 0.75rem;
      font-variant-numeric: tabular-nums;
    }
    .readout {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-1) var(--space-3);
      margin-block-start: var(--space-2);
      font-size: 0.85rem;
    }
  `,
})
export class PriceDevelopment {
  readonly sku = input.required<string>();
  protected readonly t = inject(Preferences).t;
  private readonly locale = inject(Preferences).locale;
  private readonly api = inject(ArticleApi);
  protected readonly levels = levels;
  protected readonly orderRoute = purchaseDirectoryRoute;
  protected readonly scope = computed(() => recordScopeQuery(this.api.grant()));
  private readonly period = signal<PricePeriod>('6m');
  protected readonly supplier = signal('');
  protected readonly attempt = signal(0);
  protected readonly loading = signal(true);
  protected readonly failed = signal(false);
  /** The last answer stays in view while another period is read. */
  protected readonly history = signal<PriceHistory | null>(null);
  /** The purchase described below the chart: the latest until one is picked. */
  protected readonly selected = linkedSignal(
    () => (this.history()?.points.length ?? 0) - 1,
  );

  protected readonly newest = computed(() =>
    [...(this.history()?.points ?? [])].reverse(),
  );
  protected readonly deviation = computed(() => {
    const trend = this.history()?.trend;
    if (!trend) return '';
    if (Number(trend.deviation) === 0) return this.t()('priceAtMedian');
    const below = trend.deviation.startsWith('-');
    return this.t()(below ? 'priceBelowMedian' : 'priceAboveMedian')
      .replace(
        '{percent}',
        formatPercent(this.locale(), trend.deviation.replace('-', '')),
      )
      .replace('{median}', this.amount(trend.median));
  });
  /** Where the current price stands between low and high, in percent. */
  protected readonly position = computed(() => {
    const found = this.history();
    if (!found?.trend || !found.current) return 0;
    const low = Number(found.trend.low);
    const span = Number(found.trend.high) - low;
    return span ? ((Number(found.current.price) - low) / span) * 100 : 50;
  });
  protected readonly chartLabel = computed(() => {
    const found = this.history();
    return found
      ? this.t()('priceChart')
          .replace('{from}', this.date(found.from))
          .replace('{to}', this.date(found.today))
      : '';
  });

  // The plot is 100 by 100: days across, prices up with a little air.
  private readonly height = computed(() => {
    const trend = this.history()?.trend;
    const low = Number(trend?.low ?? 0);
    const span = Number(trend?.high ?? 0) - low;
    return (price: string) =>
      span ? 90 - ((Number(price) - low) / span) * 75 : 50;
  });
  protected readonly dots = computed(() => {
    const found = this.history();
    if (!found) return [];
    const from = Date.parse(found.from);
    const span = Date.parse(found.today) + day - from;
    return found.points.map((point) => ({
      x: ((Date.parse(point.issuedAt) - from) / span) * 100,
      y: this.height()(point.price),
    }));
  });
  /** A price holds until the next purchase, and the last one until today. */
  protected readonly line = computed(() => {
    const [first, ...rest] = this.dots();
    return first
      ? `M${first.x} ${first.y}${rest.map(({ x, y }) => `H${x}V${y}`).join('')}H100`
      : '';
  });
  /** Where a new main version of the article was bought for the first time. */
  protected readonly versions = computed(() => {
    const marks: { x: number; label: string }[] = [];
    let last: string | undefined;
    this.history()?.points.forEach((point, index) => {
      const version = major(point.version);
      if (last && version && version !== last)
        marks.push({ x: this.dots()[index].x, label: point.version ?? '' });
      last = version ?? last;
    });
    return marks;
  });

  constructor() {
    effect((onCleanup) => {
      const asked = {
        sku: this.sku(),
        period: this.period(),
        supplier: this.supplier(),
      };
      this.attempt();
      const context = this.api.scopedContext();
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      this.loading.set(true);
      this.failed.set(false);
      void readPriceHistory(
        asked,
        this.api.requestHeaders(),
        controller.signal,
      ).then((read) => {
        if (
          controller.signal.aborted ||
          context !== this.api.scopedContext() ||
          !this.api.credentialStillCurrent()
        )
          return;
        this.loading.set(false);
        if (read.kind !== 'ok') return this.failed.set(true);
        // Too few purchases in this period: the longest one that has enough.
        const longer = read.value.periods.at(-1);
        if (longer && !read.value.periods.includes(asked.period))
          return this.period.set(longer);
        this.history.set(read.value);
      });
    });
  }

  protected choose(value: unknown) {
    const period = pricePeriods.find((item) => item === value);
    if (period) this.period.set(period);
  }

  /** The purchase next to the pointer, for a mouse as for a finger. */
  protected pick(event: PointerEvent) {
    const plot = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const x = ((event.clientX - plot.left) / plot.width) * 100;
    let nearest = 0;
    this.dots().forEach((dot, index, dots) => {
      if (Math.abs(dot.x - x) <= Math.abs(dots[nearest].x - x)) nearest = index;
    });
    this.selected.set(nearest);
  }

  protected periodLabel(period: PricePeriod) {
    return `pricePeriod${period}` as const;
  }

  /** The spoken name starts with the visible one, for voice control. */
  protected periodName(period: PricePeriod) {
    const t = this.t();
    return `${t(this.periodLabel(period))}, ${t(`pricePeriodName${period}`)}`;
  }

  protected money({ price, currency }: PricedPurchase) {
    return formatUnitPrice(this.locale(), price, '1', 'EA', currency);
  }

  /** A figure of the trend, in the currency of the current price. */
  protected amount(price: string) {
    const currency = this.history()?.current?.currency;
    return formatUnitPrice(this.locale(), price, '1', 'EA', currency);
  }

  protected date(value: string) {
    return formatDate(this.locale(), value);
  }

  protected day(instant: string) {
    return formatInstantDay(this.locale(), instant);
  }
}
