import { LucideChevronRight } from '@lucide/angular';
import { HlmCollapsibleImports } from '@spartan-ng/helm/collapsible';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  type ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { RequiredFields } from './required-fields';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { HlmRadioGroupImports } from '@spartan-ng/helm/radio-group';
import { Router, RouterLink } from '@angular/router';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCheckbox } from '@spartan-ng/helm/checkbox';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import type { CashDiscount } from './cash-discount';
import { focusField } from './entry-problem';
import {
  InvoicePreviewView,
  livePreview,
  previewBlocks,
  previewedTotal,
  totalChanged,
} from './invoice-preview';
import {
  InvoiceTerms,
  InvoiceTermsFields,
  termsProblems,
} from './invoice-terms';
import type { Message } from './messages';
import { refusalText, type Refusal } from './refusal';
import type { OwnerFailure, OwnerWrite } from './owner-client';
import { Preferences } from './preferences';
import { recordScopeQuery } from './record-links';
import {
  invoiceIssueGrants,
  paymentAmount,
  issueInvoice,
  previewInvoice,
  salesInvoicesRoute,
  type Invoice,
  type IssueInput,
} from './sales-invoice-api';
import type { Fulfillment } from './order-shipping-api';
import { salesOrdersRoute } from './sales-api';
import { salesOrderFileSegment } from './sales-order-flow';
import { typedDecimal } from './typed-number';
import { Feedback } from './ui';
import { Values } from './values';

export type InvoicingOrder = {
  id: string;
  revision?: number;
  customer?: {
    id?: string;
    paymentDays?: number;
    cashDiscount?: CashDiscount | null;
  };
  lines: readonly { id?: string; sku: string; name: string | null }[];
  pricesIncludeVat?: boolean;
  fulfillment: Fulfillment | null;
  billedShipmentIds?: readonly string[];
  billedServiceIds?: readonly string[];
};

const failures = {
  denied: 'invoiceIssueDenied',
  missing: 'salesOrderMissing',
  conflict: 'invoiceIssueConflict',
  invalid: 'invoiceIssueRefused',
  unknown: 'invoiceIssueUnknown',
} as const satisfies Record<OwnerFailure<OwnerWrite<Invoice>>, Message>;
export function canIssueInvoices(permissions: readonly string[]) {
  return invoiceIssueGrants.every((grant) => permissions.includes(grant));
}

// Issue an invoice for an order (core#768). Sales bills every delivery note
// and every service done that is not billed yet (core#855), or those the
// person chose for a partial invoice, prices the quantities, takes each
// article's VAT rate unless one is chosen and decides whether the invoice is
// final.
@Component({
  selector: 'nabs-order-invoicing',
  imports: [
    LucideChevronRight,
    HlmCollapsibleImports,
    RequiredFields,
    ActionIcon,
    InvoicePreviewView,
    InvoiceTermsFields,
    Feedback,
    HlmButtonImports,
    HlmCheckbox,
    HlmInputImports,
    HlmLabelImports,
    HlmRadioGroupImports,
    ReactiveFormsModule,
    RouterLink,
  ],
  template: `
    <section
      class="min-w-0 rounded-lg border bg-card p-4 text-card-foreground [overflow-wrap:anywhere]"
      aria-labelledby="order-invoicing-title"
    >
      <h2
        #heading
        tabindex="-1"
        class="mt-0 mb-3 text-base font-semibold"
        id="order-invoicing-title"
      >
        {{ t()(deliverable() ? 'stageInvoice' : 'invoiceProgress') }}
      </h2>
      @if (!open()) {
        <button
          hlmBtn
          variant="outline"
          type="button"
          aria-controls="order-invoicing-form"
          aria-expanded="false"
          (click)="show()"
        >
          <nabs-action-icon action="invoice" />
          {{ t()('invoiceCreate') }}
        </button>
      } @else {
        <form
          id="order-invoicing-form"
          class="grid max-w-2xl gap-4"
          (submit)="$event.preventDefault(); issue()"
        >
          @if (deliverable()) {
            <fieldset class="m-0 grid gap-2 border-0 p-0">
              <legend class="mb-2 text-sm font-medium">
                {{ t()('invoiceWhat') }}
              </legend>
              <hlm-radio-group class="grid gap-2" [formControl]="kind">
                @for (option of kinds; track option.value) {
                  <label hlmLabel class="flex items-start gap-2 font-normal">
                    <hlm-radio [value]="option.value">
                      <hlm-radio-indicator indicator />
                    </hlm-radio>
                    {{ t()(option.label) }}
                  </label>
                }
              </hlm-radio-group>
            </fieldset>
          }
          <p class="m-0" id="order-invoicing-help">
            {{ t()(inAdvance() ? 'invoiceProgressHelp' : 'invoiceCreateHelp') }}
          </p>
          @if (inAdvance()) {
            <div class="grid max-w-md grid-cols-2 items-end gap-3">
              <div class="grid gap-1.5">
                <label hlmLabel for="order-invoicing-percent">{{
                  t()('invoiceProgressPercent')
                }}</label>
                <input
                  hlmInput
                  id="order-invoicing-percent"
                  inputmode="decimal"
                  autocomplete="off"
                  maxlength="6"
                  [formControl]="percent"
                />
              </div>
              <div class="grid gap-1.5">
                <label hlmLabel for="order-invoicing-amount">{{
                  t()(
                    order().pricesIncludeVat
                      ? 'invoiceProgressAmountGross'
                      : 'invoiceProgressAmount'
                  )
                }}</label>
                <input
                  hlmInput
                  id="order-invoicing-amount"
                  inputmode="decimal"
                  autocomplete="off"
                  maxlength="20"
                  [formControl]="amount"
                />
              </div>
            </div>
          }
          <nabs-invoice-terms prefix="order-invoicing" [terms]="terms">
            @if (!inAdvance() && shipments().length + services().length > 1) {
              <!-- Sales bills everything not billed yet (core#855); choosing
                   is only for a partial invoice. -->
              <div hlmCollapsible class="grid gap-2">
                <button
                  hlmCollapsibleTrigger
                  type="button"
                  class="fold-trigger w-fit cursor-pointer"
                >
                  <svg lucideChevronRight aria-hidden="true"></svg>
                  {{ t()('invoiceChooseNotes') }}
                </button>
                <hlm-collapsible-content>
                  <fieldset class="mt-2 grid gap-2">
                    <legend class="sr-only">
                      {{ t()('invoiceChooseNotes') }}
                    </legend>
                    @for (shipment of shipments(); track shipment.id) {
                      <label hlmLabel class="font-normal">
                        <hlm-checkbox
                          [checked]="chosen().includes(shipment.id)"
                          [disabled]="busy()"
                          (checkedChange)="choose(shipment.id, $event)"
                        />
                        <span
                          ><strong>{{ shipment.note }}</strong> ·
                          {{
                            t()('invoiceShippedOn').replace(
                              '{date}',
                              format().instant(shipment.shippedAt)
                            )
                          }}</span
                        >
                      </label>
                    }
                    @for (service of services(); track service.id) {
                      <label hlmLabel class="font-normal">
                        <hlm-checkbox
                          [checked]="chosen().includes(service.id)"
                          [disabled]="busy()"
                          (checkedChange)="choose(service.id, $event)"
                        />
                        <span
                          ><strong>{{ service.name }}</strong> ·
                          {{
                            t()('invoicePerformedOn').replace(
                              '{date}',
                              format().instant(service.at)
                            )
                          }}</span
                        >
                      </label>
                    }
                  </fieldset>
                </hlm-collapsible-content>
              </div>
            }
          </nabs-invoice-terms>
          <!-- Sales computes it as it will issue the invoice. -->
          <nabs-invoice-preview
            id="order-invoicing-total"
            [state]="preview()"
            [terms]="terms"
            [customerId]="order().customer?.id"
            [failure]="failure()"
            [busy]="busy()"
          >
            <a [routerLink]="orderFile()" [queryParams]="scopeQuery()">{{
              t()('invoiceProgressLeftOpen')
            }}</a>
          </nabs-invoice-preview>
          <div class="flex flex-wrap gap-2">
            <button
              hlmBtn
              type="submit"
              aria-describedby="order-invoicing-help order-invoicing-total"
              [disabled]="busy() || blocked()"
            >
              <nabs-action-icon action="confirm" />
              {{ t()('invoiceIssueConfirm') }}
            </button>
            <button
              hlmBtn
              variant="outline"
              type="button"
              [disabled]="busy()"
              (click)="hide()"
            >
              <nabs-action-icon action="cancel" />
              {{ t()('cancel') }}
            </button>
          </div>
        </form>
      }
      <nabs-feedback
        [tone]="message() === 'busy' ? 'neutral' : 'error'"
        [message]="notice()"
      />
    </section>
  `,
})
export class OrderInvoicing {
  private readonly api = inject(ArticleApi);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly preferences = inject(Preferences);
  protected readonly t = this.preferences.t;
  protected readonly format = inject(Values).format;
  readonly order = input.required<InvoicingOrder>();
  /** The person left the form without an invoice. */
  readonly closed = output();
  private readonly heading =
    viewChild<ElementRef<HTMLHeadingElement>>('heading');
  protected readonly open = signal(false);
  protected readonly busy = signal(false);
  protected readonly message = signal<Message | null>(null);
  // Why the owner refused the last command; a new message clears it.
  private readonly refusal = linkedSignal<Message | null, Refusal | null>({
    source: this.message,
    computation: () => null,
  });
  protected readonly notice = computed(() => {
    const message = this.message();
    return message ? (this.reason(this.refusal()) ?? this.t()(message)) : '';
  });
  // Only delivery notes not on an invoice yet can be chosen (core#858).
  protected readonly shipments = computed(() => {
    const order = this.order();
    const billed = new Set(order.billedShipmentIds);
    return (order.fulfillment?.shipments ?? []).filter(
      (shipment) => !billed.has(shipment.id.toLowerCase()),
    );
  });
  // Services done and not on an invoice yet, by their order line.
  protected readonly services = computed(() => {
    const order = this.order();
    const billed = new Set(order.billedServiceIds);
    return (order.fulfillment?.services ?? []).flatMap((service) => {
      const line = order.lines.find((item) => item.id === service.lineId);
      return service.done && !billed.has(service.lineId.toLowerCase())
        ? [
            {
              id: service.lineId,
              name: line?.name ?? line?.sku ?? '',
              at: service.done.at,
            },
          ]
        : [];
    });
  });
  /** There is something delivered or done to bill. */
  protected readonly deliverable = computed(
    () => this.shipments().length + this.services().length > 0,
  );
  protected readonly kinds = [
    { value: 'delivered', label: 'invoiceWhatDelivered' },
    { value: 'progress', label: 'invoiceWhatProgress' },
  ] as const satisfies readonly { value: string; label: Message }[];
  protected readonly kind = new FormControl<'delivered' | 'progress'>(
    'delivered',
    { nonNullable: true },
  );
  private readonly chosenKind = toSignal(this.kind.valueChanges, {
    initialValue: this.kind.value,
  });
  /** A progress invoice: a part of the order before the delivery. */
  protected readonly inAdvance = computed(
    () => !this.deliverable() || this.chosenKind() === 'progress',
  );
  protected readonly percent = new FormControl('', { nonNullable: true });
  protected readonly amount = new FormControl('', { nonNullable: true });
  private readonly percentText = toSignal(this.percent.valueChanges, {
    initialValue: '',
  });
  private readonly amountText = toSignal(this.amount.valueChanges, {
    initialValue: '',
  });
  private readonly progress = computed((): IssueInput['progress'] | null => {
    const german = this.preferences.german();
    if (this.percentText().trim()) {
      const percent = typedDecimal(this.percentText(), german, 2);
      return percent && Number(percent) > 0 && Number(percent) <= 100
        ? { percent }
        : null;
    }
    const amount = paymentAmount(this.amountText(), german);
    return amount ? { amount } : null;
  });
  /** Order lines with something left to bill, for a progress invoice. */
  private readonly unbilled = computed(() => {
    const { lines, fulfillment, billedServiceIds } = this.order();
    const open = new Set([
      ...(fulfillment?.lines ?? [])
        .filter((line) => line.open !== '0')
        .map((line) => line.lineId),
      ...this.shipments().flatMap((own) => own.lines.map((l) => l.lineId)),
    ]);
    const goods = new Set(fulfillment?.lines.map((line) => line.lineId));
    return lines.filter(
      ({ id }) =>
        id &&
        (goods.has(id)
          ? open.has(id)
          : !billedServiceIds?.includes(id.toLowerCase())),
    );
  });
  protected readonly scopeQuery = computed(() =>
    recordScopeQuery(this.api.grant()),
  );
  protected readonly orderFile = computed(() => [
    salesOrdersRoute,
    this.order().id,
    salesOrderFileSegment,
  ]);
  // The chosen delivery notes and services, by shipment or line ID.
  protected readonly chosen = signal<string[]>([]);
  // The order lines on this invoice: what was chosen, else everything
  // delivered or done and not billed yet.
  private readonly billedLines = computed(() => {
    if (this.inAdvance())
      return this.unbilled().flatMap(({ id, sku, name }) =>
        id ? [{ key: id, id, sku, name: name ?? sku }] : [],
      );
    const chosen = this.chosen();
    const taken = (id: string) => !chosen.length || chosen.includes(id);
    const ids = new Set([
      ...this.shipments()
        .filter((shipment) => taken(shipment.id))
        .flatMap((shipment) => shipment.lines.map((line) => line.lineId)),
      ...this.services()
        .map((service) => service.id)
        .filter(taken),
    ]);
    return this.order().lines.flatMap((line) =>
      line.id && ids.has(line.id)
        ? [
            {
              key: line.id,
              id: line.id,
              sku: line.sku,
              name: line.name ?? line.sku,
            },
          ]
        : [],
    );
  });
  private readonly destroyed = inject(DestroyRef);
  protected readonly terms = new InvoiceTerms(
    computed(() => this.order().customer),
    this.billedLines,
  );
  /** What the person chose, or null while it cannot be sent. */
  private readonly choice = computed((): IssueInput | null => {
    const { revision } = this.order();
    const terms = this.terms.input();
    if (revision === undefined || !terms) return null;
    const progress = this.inAdvance() ? this.progress() : undefined;
    if (progress === null) return null;
    const chosen = progress ? [] : this.chosen();
    return {
      ...terms,
      revision,
      ...(progress ? { progress } : {}),
      shipmentIds: this.shipments()
        .map((shipment) => shipment.id)
        .filter((id) => chosen.includes(id)),
      serviceLineIds: this.services()
        .map((service) => service.id)
        .filter((id) => chosen.includes(id)),
    };
  });
  protected readonly preview = livePreview(() => {
    const input = this.open() ? this.choice() : null;
    const { id } = this.order();
    this.api.scopedContext();
    return (
      input &&
      ((signal) => previewInvoice(id, input, this.api.requestHeaders(), signal))
    );
  });
  protected readonly blocked = computed(() => previewBlocks(this.preview()));
  private command: { key: string; id: string } | null = null;
  private lifetime = new AbortController();

  constructor() {
    // Either a percentage or an amount.
    for (const [one, other] of [
      [this.percent, this.amount],
      [this.amount, this.percent],
    ])
      one.valueChanges
        .pipe(takeUntilDestroyed(this.destroyed))
        .subscribe((value) =>
          value.trim()
            ? other.disable({ emitEvent: false })
            : other.enable({ emitEvent: false }),
        );
    // Corrected terms need no hint any more.
    effect(() => {
      if (this.terms.input())
        this.message.update((message) =>
          message && termsProblems.includes(message) ? null : message,
        );
    });
    // A new order revision or scope starts a fresh choice.
    effect(() => {
      this.order();
      this.api.scopedContext();
      untracked(() => {
        this.lifetime.abort();
        this.lifetime = new AbortController();
        this.busy.set(false);
        this.message.set(null);
        // Without a choice Sales bills everything not billed yet.
        this.chosen.set([]);
        this.kind.setValue('delivered');
        this.percent.setValue('');
        this.amount.setValue('');
        this.terms.reset();
      });
    });
    this.destroyed.onDestroy(() => this.lifetime.abort());
  }

  /** Opens the form and moves focus to it, e.g. from the order's action. */
  show() {
    this.open.set(true);
    afterNextRender(
      () => {
        const heading = this.heading()?.nativeElement;
        heading?.scrollIntoView({ block: 'start' });
        heading?.focus({ preventScroll: true });
      },
      { injector: this.injector },
    );
  }

  /** The other reasons Sales has for this refusal are checked here before. */
  private reason(refusal: Refusal | null) {
    return this.inAdvance() && refusal?.code === 'sales-invoice-invalid'
      ? this.t()('invoiceProgressTooMuch')
      : refusalText(this.t(), refusal);
  }

  protected readonly failure = computed(() => {
    const preview = this.preview();
    return preview.kind === 'failed'
      ? (this.reason(preview.refusal) ?? this.t()('invoicePreviewUnavailable'))
      : '';
  });

  protected hide() {
    this.open.set(false);
    this.closed.emit();
    this.message.set(null);
  }

  protected choose(id: string, checked: boolean) {
    this.chosen.update((list) =>
      checked
        ? [...list.filter((item) => item !== id), id]
        : list.filter((item) => item !== id),
    );
  }

  protected async issue() {
    const order = this.order();
    if (this.busy() || order.revision === undefined) return;
    const chosen = this.choice();
    if (this.blocked()) return;
    if (!chosen) {
      if (!this.terms.input()) {
        this.message.set(this.terms.correct('order-invoicing'));
        return;
      }
      this.message.set('invoiceProgressInvalid');
      const { percent, amount } = this;
      focusField(
        `order-invoicing-${amount.value && !percent.value ? 'amount' : 'percent'}`,
      );
      return;
    }
    const input = { ...chosen, ...previewedTotal(this.preview()) };
    // The same reviewed choice reuses its command, so a lost answer replays.
    const key = JSON.stringify([order.id, input]);
    if (this.command?.key !== key)
      this.command = { key, id: crypto.randomUUID() };
    const signal = this.lifetime.signal;
    this.busy.set(true);
    this.message.set('busy');
    const result = await issueInvoice(
      order.id,
      this.command.id,
      input,
      this.api.requestHeaders(),
      signal,
    );
    if (signal.aborted) return;
    this.busy.set(false);
    if (result.kind !== 'ok') {
      if (result.kind !== 'unknown') this.command = null;
      this.message.set(failures[result.kind]);
      this.refusal.set(result.refusal ?? null);
      if (result.refusal?.code === totalChanged) this.preview.reload();
      return;
    }
    this.command = null;
    this.message.set(null);
    void this.router.navigate([salesInvoicesRoute, result.value.id], {
      queryParams: recordScopeQuery(this.api.grant()),
    });
  }
}
