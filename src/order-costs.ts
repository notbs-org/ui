import { NgComponentOutlet } from '@angular/common';
import {
  Component,
  computed,
  inject,
  input,
  output,
  type Type,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  LucideCalculator,
  LucideClock,
  LucideInfo,
  LucidePackage,
  LucideReceiptText,
  LucideShapes,
  LucideTrendingUp,
} from '@lucide/angular';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmTableImports } from '@spartan-ng/helm/table';
import { RecordIcon } from './record-icon';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import type { FigureTile } from './figure-tiles';
import type { Message } from './messages';
import {
  overPlan,
  type BoughtPart,
  type CostFigures,
  type CostGap,
  type OrderCosts,
} from './order-costs-api';
import { Preferences } from './preferences';
import { RecordLink } from './record-link';
import { RecordCell, RecordList, type RecordColumn } from './record-list';
import { recordScopeQuery } from './record-links';
import { salesQuotationsRoute } from './sales-quotation-api';
import { Feedback, StatusLabel } from './ui';
import { Values } from './values';

const gapTexts = {
  part_price: 'orderCostsGapPartPrice',
  material: 'orderCostsGapMaterial',
  working_time: 'orderCostsGapWorkingTime',
  hourly_cost: 'orderCostsGapHourlyCost',
  planned_cost: 'orderCostsGapPlannedCost',
  nothing_used: 'orderCostsGapNothingUsed',
  no_hours: 'orderCostsGapNoHours',
} as const satisfies Record<CostGap, Message>;

const partStates = {
  used: { label: 'orderCostsUsed', tone: 'success', icon: 'done' },
  ordered: { label: 'orderCostsOrdered', tone: 'neutral', icon: 'pending' },
  service: { label: 'orderCostsService', tone: 'neutral', icon: 'done' },
} as const;

type Texts = ReturnType<Preferences['t']>;
type Format = ReturnType<Values['format']>;

function marginText(format: Format, amount: string, percent: string | null) {
  return percent === null
    ? format.money(amount)
    : `${format.money(amount)} (${format.percent(percent)})`;
}

/** Each kind of cost and their sum: planned, so far and the difference. */
function costRows(costs: OrderCosts, format: Format, t: Texts) {
  const { planned, soFar, complete } = costs;
  const { money, quantity } = format;
  const hours = (figures: CostFigures | null) =>
    figures?.hours && Number(figures.hours.value)
      ? quantity(figures.hours.value, figures.hours.unit)
      : null;
  return (
    [
      ['orderCostsMaterial', 'material'],
      ['orderCostsLabour', 'labour'],
      ['orderCostsOther', 'other'],
      ['orderCostsSum', 'cost'],
    ] as const
  ).map(([label, field]) => {
    const difference = overPlan(planned?.[field] ?? null, soFar[field]);
    const text =
      difference?.sign === 0
        ? 'orderCostsAsPlanned'
        : difference?.sign === 1
          ? 'orderCostsMore'
          : complete
            ? 'orderCostsLess'
            : 'orderCostsLeft';
    const plan = planned?.[field];
    const spent = soFar[field];
    return {
      label,
      sum: field === 'cost',
      planned: plan ? money(plan) : '–',
      soFar: spent ? money(spent) : null,
      plannedHours: field === 'labour' ? hours(planned) : null,
      soFarHours: field === 'labour' ? hours(soFar) : null,
      over: difference?.sign === 1,
      /** How much of the plan is used, for the bar. */
      share:
        Number(plan) > 0 && spent
          ? Math.min(100, (Number(spent) / Number(plan)) * 100)
          : null,
      difference: difference
        ? t(text).replace('{amount}', money(difference.amount))
        : '–',
    };
  });
}

const tileIcons = {
  orderCostsMaterial: LucidePackage,
  orderCostsLabour: LucideClock,
  orderCostsOther: LucideShapes,
  orderCostsSum: LucideCalculator,
} as const;

/** Planned against so far at a glance, on top of the order file. */
export function costTiles(
  costs: OrderCosts,
  format: Format,
  t: Texts,
): FigureTile[] {
  const plan = (text: string) => t('orderCostsOfPlan').replace('{plan}', text);
  const { planned, soFar, complete, net } = costs;
  const margin = soFar.margin ?? planned?.margin;
  return [
    ...costRows(costs, format, t)
      // The costs tab names the other costs.
      .flatMap((row) =>
        row.label === 'orderCostsOther'
          ? []
          : [
              {
                id: row.label,
                icon: tileIcons[row.label],
                label: t(row.label),
                value: row.soFar ?? row.soFarHours ?? t('orderCostsUnknown'),
                over: row.over,
                notes: [
                  ...(planned && row.planned !== '–'
                    ? [
                        plan(row.planned),
                        ...(row.difference === '–' ? [] : [row.difference]),
                      ]
                    : []),
                  ...(row.plannedHours
                    ? [
                        `${row.soFarHours ?? format.quantity('0', 'H')} / ${row.plannedHours}`,
                      ]
                    : row.soFar && row.soFarHours
                      ? [row.soFarHours]
                      : []),
                ],
              },
            ],
      ),
    // The company's own project earns nothing.
    ...(margin && Number(net)
      ? [
          {
            id: 'margin',
            icon: LucideTrendingUp,
            label: t('orderCostsMargin'),
            value: marginText(
              format,
              margin,
              (soFar.margin ? soFar : planned)?.marginPercent ?? null,
            ),
            over: margin.startsWith('-'),
            notes: soFar.margin
              ? planned?.margin
                ? [
                    plan(
                      marginText(format, planned.margin, planned.marginPercent),
                    ),
                  ]
                : []
              : [t(complete ? 'orderCostsPlanned' : 'orderCostsMarginPlanned')],
          },
        ]
      : []),
  ];
}

/** What an order was to cost and what it has cost so far, for who may see
 * calculations. Sales computes it; nothing is typed here. */
@Component({
  selector: 'nabs-order-costs',
  imports: [
    RecordIcon,
    ActionIcon,
    Feedback,
    HlmButton,
    HlmTableImports,
    LucideInfo,
    LucideReceiptText,
    LucideTrendingUp,
    NgComponentOutlet,
    RecordCell,
    RecordLink,
    RecordList,
    RouterLink,
    StatusLabel,
  ],
  template: `
    @let known = costs();
    @if (known === 'busy') {
      <div
        class="h-48 animate-pulse rounded-md bg-muted"
        aria-busy="true"
      ></div>
    } @else if (known === 'failed') {
      <nabs-feedback tone="error" [message]="t()('orderCostsFailed')" />
      <button hlmBtn variant="outline" type="button" (click)="retry.emit()">
        <nabs-action-icon action="retry" />
        {{ t()('salesOrderFileRetry') }}
      </button>
    } @else {
      <div class="grid gap-4">
        <div
          hlmTableContainer
          class="rounded-lg border [&_td]:px-4 [&_td]:py-3 [&_th]:px-4 [&_tbody_th]:py-3 [&_tbody_svg]:size-4"
          [class.max-w-2xl]="!known.planned"
          role="group"
          tabindex="0"
          [attr.aria-label]="t()('orderCosts')"
        >
          <table hlmTable>
            <caption class="sr-only">
              {{
                t()('orderCosts')
              }}
            </caption>
            <thead
              hlmTHead
              class="bg-muted/50 text-xs [&_th]:text-muted-foreground"
            >
              <tr hlmTr>
                <th hlmTh scope="col">
                  <span class="sr-only">{{ t()('orderCostsKind') }}</span>
                </th>
                @if (known.planned) {
                  <th hlmTh scope="col" class="text-end">
                    {{ t()('orderCostsPlanned') }}
                  </th>
                }
                <th hlmTh scope="col" class="text-end">
                  {{ t()('orderCostsSoFar') }}
                </th>
                @if (known.planned) {
                  <th hlmTh scope="col" class="text-end max-sm:hidden">
                    {{ t()('orderCostsDifference') }}
                  </th>
                }
              </tr>
            </thead>
            <tbody hlmTBody>
              @for (row of rows(); track row.label) {
                <tr
                  hlmTr
                  [class.font-semibold]="row.sum"
                  [class.bg-muted/50]="row.sum"
                >
                  <th
                    hlmTd
                    scope="row"
                    class="text-left"
                    [class.font-normal]="!row.sum"
                  >
                    <span class="flex items-center gap-2.5">
                      <span class="inline-flex text-primary" aria-hidden="true"
                        ><ng-container *ngComponentOutlet="icons[row.label]"
                      /></span>
                      {{ t()(row.label) }}
                    </span>
                    @if (row.share !== null) {
                      <span
                        class="mt-2 block h-1.5 w-full max-w-56 overflow-hidden rounded-full bg-muted"
                        aria-hidden="true"
                        ><span
                          class="block h-full rounded-full"
                          [class.bg-primary]="!row.over"
                          [class.bg-destructive]="row.over"
                          [style.inline-size.%]="row.share"
                        ></span
                      ></span>
                    }
                  </th>
                  @if (known.planned) {
                    <td hlmTd class="text-end tabular-nums">
                      {{ row.planned }}
                      @if (row.plannedHours) {
                        <span class="block text-xs text-muted-foreground">{{
                          row.plannedHours
                        }}</span>
                      }
                    </td>
                  }
                  <td hlmTd class="text-end tabular-nums">
                    @if (row.soFar) {
                      {{ row.soFar }}
                    } @else {
                      <span class="font-normal text-muted-foreground">{{
                        t()('orderCostsUnknown')
                      }}</span>
                    }
                    @if (row.soFarHours) {
                      <span class="block text-xs text-muted-foreground">{{
                        row.soFarHours
                      }}</span>
                    }
                    @if (known.planned) {
                      <span
                        class="block text-xs font-normal sm:hidden"
                        [class.text-destructive]="row.over"
                        [class.text-muted-foreground]="!row.over"
                        >{{ row.difference }}</span
                      >
                    }
                  </td>
                  @if (known.planned) {
                    <td
                      hlmTd
                      class="text-end tabular-nums max-sm:hidden"
                      [class.text-destructive]="row.over"
                      [class.text-muted-foreground]="!row.over"
                    >
                      {{ row.difference }}
                    </td>
                  }
                </tr>
              }
              @if (sold()) {
                <tr hlmTr>
                  <th hlmTd scope="row" class="text-left font-normal">
                    <span class="flex items-center gap-2.5">
                      <svg
                        lucideReceiptText
                        class="text-primary"
                        aria-hidden="true"
                      ></svg>
                      {{ t()('orderCostsRevenue') }}
                    </span>
                  </th>
                  @if (known.planned) {
                    <td hlmTd class="text-end tabular-nums">
                      {{ format().money(known.net) }}
                    </td>
                  }
                  <td hlmTd class="text-end tabular-nums">
                    {{ format().money(known.net) }}
                  </td>
                  @if (known.planned) {
                    <td hlmTd class="max-sm:hidden"></td>
                  }
                </tr>
                <tr hlmTr class="bg-muted/50 font-semibold">
                  <th hlmTd scope="row" class="text-left">
                    <span class="flex items-center gap-2.5">
                      <svg
                        lucideTrendingUp
                        class="text-primary"
                        aria-hidden="true"
                      ></svg>
                      {{ t()('orderCostsMargin') }}
                    </span>
                  </th>
                  @if (known.planned; as planned) {
                    <td hlmTd class="text-end tabular-nums">
                      {{
                        planned.margin
                          ? marginText(planned.margin, planned.marginPercent)
                          : '–'
                      }}
                    </td>
                  }
                  <td
                    hlmTd
                    class="text-end whitespace-normal tabular-nums"
                    [attr.colspan]="
                      known.planned && !known.soFar.margin ? 2 : null
                    "
                    [class.text-destructive]="
                      known.soFar.margin?.startsWith('-')
                    "
                  >
                    @if (known.soFar.margin; as margin) {
                      {{ marginText(margin, known.soFar.marginPercent) }}
                    } @else {
                      <span class="text-sm font-normal text-muted-foreground">{{
                        t()(
                          known.complete
                            ? 'orderCostsUnknown'
                            : 'orderCostsMarginLater'
                        )
                      }}</span>
                    }
                  </td>
                  @if (known.planned && known.soFar.margin) {
                    <td hlmTd class="max-sm:hidden"></td>
                  }
                </tr>
              }
            </tbody>
          </table>
        </div>
        @if (known.missing.length || !known.planned || known.otherAsPlanned) {
          <div
            role="note"
            class="flex gap-2.5 rounded-lg bg-muted/50 px-4 py-3 text-sm"
          >
            <svg
              lucideInfo
              class="mt-0.5 size-4 shrink-0 text-primary"
              aria-hidden="true"
            ></svg>
            <div class="grid gap-1">
              @if (known.missing.length) {
                <p class="m-0 font-medium">{{ t()('orderCostsGaps') }}</p>
                @for (gap of known.missing; track gap) {
                  <p class="m-0">{{ t()(gapTexts[gap]) }}</p>
                }
              }
              @if (!known.quotation && !known.planned) {
                <p class="m-0 text-muted-foreground">
                  {{ t()('orderCostsNoPlan') }}
                </p>
              }
              @if (known.otherAsPlanned) {
                <p class="m-0 text-muted-foreground">
                  {{ t()('orderCostsOtherAsPlanned') }}
                </p>
              }
            </div>
          </div>
        }
        @if (known.quotation; as quotation) {
          <p class="m-0 text-sm text-muted-foreground">
            {{ t()('orderCostsPlanFrom') }}
            <a
              [routerLink]="[quotationsRoute, quotation.id]"
              [queryParams]="scopeQuery()"
              ><nabs-record-icon
                class="me-1.5 align-[-0.15em]"
                kind="quotation"
              />{{ quotation.number }}</a
            >.
          </p>
        }
        @if (known.bought.length) {
          <section aria-labelledby="order-costs-parts" class="min-w-0">
            <h2 id="order-costs-parts" class="mt-0 mb-2 text-sm font-semibold">
              {{ t()('orderCostsParts') }}
            </h2>
            <nabs-record-list
              [caption]="t()('orderCostsParts')"
              [hideCaption]="true"
              [columns]="columns()"
              [rows]="known.bought"
              [key]="partKey"
            >
              <ng-template [nabsCellOf]="known.bought" nabsCell="name" let-part>
                @if (part.sku) {
                  <nabs-record-link kind="article" [ref]="part.sku">{{
                    part.name
                  }}</nabs-record-link>
                  <span class="block font-mono text-xs text-muted-foreground">{{
                    part.sku
                  }}</span>
                } @else {
                  {{ part.name }}
                }
              </ng-template>
              <ng-template
                [nabsCellOf]="known.bought"
                nabsCell="order"
                let-part
              >
                @if (part.purchaseOrder; as order) {
                  <nabs-record-link
                    class="whitespace-nowrap"
                    kind="purchase-order"
                    [ref]="order.number"
                    >{{ order.number }}</nabs-record-link
                  >
                } @else {
                  –
                }
              </ng-template>
              <ng-template
                [nabsCellOf]="known.bought"
                nabsCell="state"
                let-part
              >
                @let state = partStates[part.state];
                <nabs-status-label [tone]="state.tone" [icon]="state.icon">{{
                  t()(state.label)
                }}</nabs-status-label>
                @if (part.invoiced) {
                  <span class="block text-xs text-muted-foreground">{{
                    t()('orderCostsInvoiced')
                  }}</span>
                }
              </ng-template>
            </nabs-record-list>
          </section>
        }
      </div>
    }
  `,
})
export class OrderCostsTable {
  readonly costs = input.required<OrderCosts | 'busy' | 'failed'>();
  readonly retry = output();
  private readonly api = inject(ArticleApi);
  protected readonly t = inject(Preferences).t;
  protected readonly format = inject(Values).format;
  protected readonly gapTexts = gapTexts;
  protected readonly icons: Record<keyof typeof tileIcons, Type<unknown>> =
    tileIcons;
  protected readonly partStates = partStates;
  protected readonly quotationsRoute = salesQuotationsRoute;
  protected readonly scopeQuery = computed(() =>
    recordScopeQuery(this.api.grant()),
  );

  /** The company's own project earns nothing. */
  protected readonly sold = computed(() => {
    const costs = this.costs();
    return typeof costs === 'object' && Number(costs.net) !== 0;
  });

  protected marginText(amount: string, percent: string | null) {
    return marginText(this.format(), amount, percent);
  }

  protected readonly rows = computed(() => {
    const costs = this.costs();
    return typeof costs === 'object'
      ? costRows(costs, this.format(), this.t())
      : [];
  });

  protected readonly partKey = (part: BoughtPart) =>
    [part.purchaseOrder?.id, part.sku ?? part.name, part.state].join(':');
  protected readonly columns = computed((): RecordColumn<BoughtPart>[] => {
    const t = this.t();
    const format = this.format();
    return [
      {
        key: 'name',
        label: t('name'),
        header: true,
        wrap: true,
        summary: 'title',
        sort: (part) => part.name,
      },
      {
        key: 'quantity',
        label: t('salesOrderFileQuantity'),
        numeric: true,
        value: (part) =>
          format.quantity(part.quantity.value, part.quantity.unit),
      },
      {
        key: 'net',
        label: t('orderCostsNet'),
        numeric: true,
        summary: 'figure',
        sort: (part) => Number(part.net ?? 0),
        value: (part) =>
          part.net ? format.money(part.net) : t('orderCostsUnknown'),
      },
      {
        key: 'order',
        label: t('orderCostsPurchaseOrder'),
        summary: 'reference',
        sort: (part) => part.purchaseOrder?.number ?? '',
      },
      {
        key: 'state',
        label: t('orderCostsState'),
        summary: 'status',
        sort: (part) => part.state,
      },
    ];
  });
}
