import type { PartQuantity } from './part-quantity';
import { ArticleVersionBadge } from './article-version';
import { ActionIcon } from './action-icon';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { ArticleApi } from './article-api';
import {
  proposeDeliveryDate,
  readOrderDeliveryDate,
  type DeliveryLine,
  type DeliveryMissingPart,
  type DeliveryProposal,
  type DeliverySource,
} from './delivery-date-api';
import type { Message } from './messages';
import { Preferences } from './preferences';
import { RecordLink } from './record-link';
import { Feedback, StatusLabel } from './ui';
import { dayCount, Values } from './values';

const unknownText: Record<NonNullable<DeliveryLine['unknown']>, Message> = {
  unknown_article: 'deliveryUnknownArticle',
  no_lead_time: 'deliveryNoLeadTime',
  supplier_unavailable: 'deliverySupplierUnavailable',
  component_undated: 'deliveryComponentUndated',
  parts_undated: 'deliveryPartsUndated',
};

export type DeliveryQuestion =
  | { kind: 'order'; orderId: string; revision?: number }
  | {
      kind: 'lines';
      lines: {
        sku: string;
        name?: string | null;
        revision: string | null;
        quantity: string;
      }[];
    };

/** The earliest delivery date per line and for the whole order, with the
 * reasons (core#714). Asking reserves and orders nothing. For an order the
 * person can take the date over with "Use this date"; the page saves it. */
@Component({
  selector: 'nabs-delivery-date-proposal',
  imports: [
    ArticleVersionBadge,
    RecordLink,
    ActionIcon,
    Feedback,
    HlmButtonImports,
    StatusLabel,
  ],
  template: `
    <section
      class="mt-3 grid min-w-0 justify-items-start gap-3 rounded-md border p-3"
      [attr.aria-labelledby]="headingId"
    >
      <h3 [id]="headingId" class="m-0 text-base font-semibold">
        {{ t()(title()) }}
      </h3>
      <p class="m-0 text-sm text-muted-foreground">
        {{ t()('deliveryReadOnly') }}
      </p>
      @switch (state().kind) {
        @case ('loading') {
          <nabs-feedback tone="neutral" [message]="t()('deliveryLoading')" />
        }
        @case ('failed') {
          <nabs-feedback tone="error" [message]="t()(failure())" />
          <button hlmBtn variant="outline" type="button" (click)="load()">
            <nabs-action-icon action="retry" />
            {{ t()('deliveryRetry') }}
          </button>
        }
        @case ('ok') {
          @if (proposal(); as result) {
            <p class="m-0">
              {{ t()(unordered() ? 'deliveryIfOrdered' : 'deliveryEarliest') }}:
              @if (result.date; as date) {
                <strong>{{ format().date(date) }}</strong>
              } @else {
                <strong>{{ t()('deliveryUnknown') }}</strong>
                · {{ t()('deliveryUnknownHelp') }}
              }
            </p>
            @if (overdue()) {
              <nabs-feedback
                tone="neutral"
                [message]="t()('deliveryOverdue')"
              />
            }
            @if (result.blocked) {
              <nabs-feedback
                tone="neutral"
                [message]="t()('deliveryBlocked')"
              />
            }
            <ul
              class="m-0 grid w-full list-none gap-2 p-0"
              [attr.aria-label]="t()('deliveryLines')"
            >
              @for (line of result.lines; track $index) {
                <li class="rounded-md border p-2">
                  <div
                    class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1"
                  >
                    <span class="min-w-0"
                      >{{ lineName(line) }}
                      <span
                        class="block font-mono text-xs text-muted-foreground"
                        ><nabs-record-link kind="article" [ref]="line.sku">{{
                          line.sku
                        }}</nabs-record-link
                        ><nabs-article-version [label]="line.revision" /></span
                    ></span>
                    <span class="tabular-nums"
                      >{{ amount(line.quantity) }} ·
                      <strong>{{
                        line.date
                          ? format().date(line.date)
                          : t()('deliveryUnknown')
                      }}</strong></span
                    >
                  </div>
                  <ul
                    class="m-0 mt-1 list-none p-0 text-sm text-muted-foreground"
                  >
                    @if (line.unknown; as why) {
                      <li>{{ t()(unknownText[why]) }}</li>
                    } @else {
                      @for (source of line.sources; track $index) {
                        <li>{{ reason(source) }}</li>
                      }
                    }
                    @for (part of line.missingParts; track $index) {
                      <li class="ps-4">{{ missing(part) }}</li>
                    }
                  </ul>
                  @if (unplanned(line)) {
                    <div
                      class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1"
                    >
                      <nabs-status-label tone="warning">{{
                        t()('deliveryPlanAssembly')
                      }}</nabs-status-label>
                      @if (assemblable().includes(line.sku)) {
                        <button
                          hlmBtn
                          variant="outline"
                          size="sm"
                          type="button"
                          aria-haspopup="dialog"
                          (click)="assemble.emit(line.sku)"
                        >
                          <nabs-action-icon action="assemble" />
                          {{ t()('assemblyCreate') }}
                        </button>
                      }
                    </div>
                  }
                </li>
              }
            </ul>
            @if (usable(); as date) {
              <button
                hlmBtn
                type="button"
                [disabled]="saving()"
                (click)="use.emit(date)"
              >
                <nabs-action-icon action="choose" />
                {{ t()('deliveryUse') }}
              </button>
            }
          }
        }
      }
    </section>
  `,
})
export class DeliveryDateProposal {
  private static next = 0;
  private readonly api = inject(ArticleApi);
  protected readonly t = inject(Preferences).t;
  private readonly locale = inject(Preferences).locale;
  protected readonly format = inject(Values).format;
  readonly question = input.required<DeliveryQuestion>();
  // Shown only when the person may change the order's delivery date.
  readonly canUse = input(false);
  readonly saving = input(false);
  readonly use = output<string>();
  /** Articles of the order the person can create an assembly order for. */
  readonly assemblable = input<readonly string[]>([]);
  readonly assemble = output<string>();
  protected readonly headingId = `delivery-date-${DeliveryDateProposal.next++}`;
  protected readonly unknownText = unknownText;
  // The article name as the line title, as in the order lines; the owner
  // may answer with the SKU only.
  private readonly askedNames = computed(() => {
    const question = this.question();
    return new Map(
      question.kind === 'lines'
        ? question.lines.flatMap((line) =>
            line.name ? [[line.sku, line.name] as const] : [],
          )
        : [],
    );
  });
  protected lineName(line: { sku: string; name: string | null }) {
    const name = line.name && line.name !== line.sku ? line.name : null;
    return name ?? this.askedNames().get(line.sku) ?? line.sku;
  }
  protected readonly state = signal<
    | { kind: 'loading' }
    | { kind: 'failed'; reason: 'denied' | 'missing' | 'unavailable' }
    | { kind: 'ok'; proposal: DeliveryProposal }
  >({ kind: 'loading' });
  protected readonly title = computed<Message>(() =>
    this.question().kind === 'order' ? 'deliveryPropose' : 'deliveryAsk',
  );
  protected readonly proposal = computed(() => {
    const state = this.state();
    return state.kind === 'ok' ? state.proposal : null;
  });
  /** The date counts on goods nobody has ordered yet. */
  protected readonly unordered = computed(() => {
    const proposal = this.proposal();
    return (
      !!proposal?.date &&
      proposal.lines.some(
        (line) =>
          line.missingParts.length > 0 ||
          line.sources.some(
            (source) =>
              source.source === 'new_purchase' ||
              // Only an issued purchase order has a number.
              (source.source === 'purchase_order' && !source.number),
          ),
      )
    );
  });
  protected readonly overdue = computed(() =>
    this.proposal()?.lines.some((line) =>
      line.sources.some((source) => 'wasDue' in source && source.wasDue),
    ),
  );
  protected readonly failure = computed<Message>(() => {
    const state = this.state();
    return state.kind === 'failed' && state.reason === 'denied'
      ? 'deliveryDenied'
      : state.kind === 'failed' && state.reason === 'missing'
        ? 'deliveryMissing'
        : 'deliveryFailed';
  });
  // Only a known date Inventory computed for this order revision.
  protected readonly usable = computed(() => {
    const question = this.question();
    const proposal = this.proposal();
    return this.canUse() &&
      question.kind === 'order' &&
      proposal?.date &&
      !proposal.blocked &&
      (proposal.revision === null || proposal.revision === question.revision)
      ? proposal.date
      : null;
  });
  private controller = new AbortController();

  constructor() {
    effect(() => {
      this.question();
      untracked(() => void this.load());
    });
    inject(DestroyRef).onDestroy(() => this.controller.abort());
  }

  protected async load() {
    this.controller.abort();
    const controller = new AbortController();
    this.controller = controller;
    this.state.set({ kind: 'loading' });
    const question = this.question();
    const headers = this.api.requestHeaders();
    const result =
      question.kind === 'order'
        ? await readOrderDeliveryDate(
            question.orderId,
            headers,
            controller.signal,
          )
        : await proposeDeliveryDate(question.lines, headers, controller.signal);
    if (controller.signal.aborted) return;
    this.state.set(
      result.kind === 'ok'
        ? { kind: 'ok', proposal: result.value }
        : { kind: 'failed', reason: result.kind },
    );
  }

  protected amount({ value, unit }: PartQuantity) {
    return this.format().quantity(value, unit);
  }

  /** An order line the company builds itself, without an assembly order. */
  protected unplanned(line: DeliveryLine) {
    return (
      this.question().kind === 'order' &&
      !line.component &&
      (line.unknown === 'parts_undated' ||
        line.sources.some((source) => source.source === 'build'))
    );
  }

  /** A part the company's own assembly waits for, and what its date needs. */
  protected missing(part: DeliveryMissingPart): string {
    const text = this.t()('deliveryMissingPart')
      .replace('{quantity}', this.amount(part.missing))
      .replace('{part}', part.name ? `${part.name} (${part.sku})` : part.sku);
    return part.unknown
      ? `${text}: ${this.t()(unknownText[part.unknown])}`
      : text;
  }

  protected reason(source: DeliverySource): string {
    const t = this.t();
    const format = this.format();
    const pieces = this.amount(source.quantity);
    const days = (count: number) => dayCount(count, this.locale(), t);
    switch (source.source) {
      case 'reserved':
        return t('deliveryFromReserved').replace('{quantity}', pieces);
      case 'stock':
        return t('deliveryFromStock').replace('{quantity}', pieces);
      case 'purchase_order':
        return t(
          source.wasDue
            ? 'deliveryFromPoOverdue'
            : source.basis === 'confirmed'
              ? 'deliveryFromPoConfirmed'
              : 'deliveryFromPoExpected',
        )
          .replace('{quantity}', pieces)
          .replace('{order}', source.number ?? t('deliveryPoDraft'))
          .replace('{date}', format.date(source.wasDue ?? source.date));
      case 'new_purchase':
        return t('deliveryFromNewPurchase')
          .replace('{quantity}', pieces)
          .replace('{supplier}', source.supplier)
          .replace('{days}', days(source.leadTimeDays))
          .replace('{date}', format.date(source.date));
      case 'build':
        return t(
          source.supply === 'own_build'
            ? 'deliveryFromBuildOwnPart'
            : 'deliveryFromBuild',
        )
          .replace('{quantity}', pieces)
          .replace('{date}', format.date(source.date))
          .replace('{part}', source.part)
          .replace('{parts}', format.date(source.partsDate))
          .replace('{days}', days(source.leadTimeDays));
      case 'assembly':
        return t(
          source.number
            ? source.wasDue
              ? 'deliveryFromAssemblyOverdue'
              : source.basis === 'confirmed'
                ? 'deliveryFromAssemblyConfirmed'
                : 'deliveryFromAssemblyExpected'
            : source.supply === 'own_build'
              ? 'deliveryFromAssemblyOwnPart'
              : 'deliveryFromAssembly',
        )
          .replace('{quantity}', pieces)
          .replace('{date}', format.date(source.date))
          .replace('{part}', source.part)
          .replace('{order}', source.number ?? '')
          .replace('{parts}', format.date(source.wasDue ?? source.partsDate))
          .replace('{days}', days(source.leadTimeDays));
    }
  }
}
