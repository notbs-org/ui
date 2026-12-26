import {
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  type Signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideGlobe, LucideTriangleAlert } from '@lucide/angular';
import { HlmAlertImports } from '@spartan-ng/helm/alert';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import {
  companyProfileRoute,
  companyProfileWrite,
} from './company-profile-api';
import { asArticle, type BilledLine, type InvoiceTerms } from './invoice-terms';
import type { Message } from './messages';
import type { OwnerWrite } from './owner-client';
import { Preferences } from './preferences';
import { RecordLink } from './record-link';
import type { Refusal } from './refusal';
import {
  sumOf,
  type Deduction,
  type EInvoiceEntry,
  type InvoiceDiscount,
  type InvoicePreview,
  type SellerEntry,
} from './sales-invoice-api';
import { isTaxFree, taxCaseLabels } from './tax-case';
import { cashDiscountText, deductionText, taxText } from './tax-text';
import { Values } from './values';

export type PreviewState =
  | { kind: 'none' | 'loading' }
  | { kind: 'ok'; value: InvoicePreview }
  | { kind: 'failed'; refusal: Refusal | null };

/** Asks Sales what the invoice would be, shortly after each change. `ask`
 * reads what is chosen; null while there is nothing to ask. */
export function livePreview(
  ask: () =>
    ((signal: AbortSignal) => Promise<OwnerWrite<InvoicePreview>>) | null,
): Signal<PreviewState> & { reload: () => void } {
  const state = signal<PreviewState>({ kind: 'none' });
  const reloads = signal(0);
  effect((onCleanup) => {
    reloads();
    const read = ask();
    if (!read) {
      state.set({ kind: 'none' });
      return;
    }
    state.set({ kind: 'loading' });
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      const result = await read(controller.signal);
      if (controller.signal.aborted) return;
      state.set(
        result.kind === 'ok'
          ? result
          : { kind: 'failed', refusal: result.refusal ?? null },
      );
    }, 200);
    onCleanup(() => {
      clearTimeout(timer);
      controller.abort();
    });
  });
  return Object.assign(state.asReadonly(), {
    reload: () => reloads.update((count) => count + 1),
  });
}

/** What the person saw, as the condition for issuing. */
export const previewedTotal = (state: PreviewState) =>
  state.kind === 'ok' ? { expectedTotal: state.value.total } : {};
export const totalChanged = 'sales-invoice-total-changed';

/** Without VAT to a business abroad, but its VAT ID is missing. */
const vatIdMissing = (state: PreviewState) =>
  state.kind === 'ok' && state.value.missing.includes('customer_vat_id');
/** Something the invoice must name is missing. */
const incomplete = (state: PreviewState) =>
  vatIdMissing(state) ||
  (state.kind === 'ok' && state.value.sellerMissing.length > 0);
/** Sales would refuse this invoice, or its total is not known yet. */
export const previewBlocks = (state: PreviewState) =>
  state.kind === 'loading' ||
  incomplete(state) ||
  (state.kind === 'ok' && state.value.progressLeft !== null);

/** What the invoice would come to and what Sales finds unusual or missing.
 * Its content is the way to the progress invoices of the order. */
@Component({
  selector: 'nabs-invoice-preview',
  imports: [
    ActionIcon,
    HlmAlertImports,
    HlmButtonImports,
    LucideGlobe,
    LucideTriangleAlert,
    RecordLink,
    RouterLink,
  ],
  host: { class: 'block min-w-0', 'aria-live': 'polite' },
  template: `
    @let known = state();
    @switch (known.kind) {
      @case ('ok') {
        @if (known.value.earlierFinal; as earlier) {
          <div hlmAlert role="note" class="mb-2">
            <svg lucideTriangleAlert aria-hidden="true"></svg>
            <p hlmAlertTitle class="m-0">
              {{ t()('invoiceEarlierFinal') }}
              <nabs-record-link kind="invoice" [ref]="earlier.id">{{
                earlier.number
              }}</nabs-record-link>
            </p>
            <p hlmAlertDescription class="m-0">
              {{
                t()('invoiceEarlierFinalHelp').replace(
                  '{date}',
                  format().instantDay(earlier.issuedAt)
                )
              }}
            </p>
          </div>
        }
        @for (hint of hints(); track hint.key) {
          <div hlmAlert role="note" class="mb-2">
            <svg lucideGlobe aria-hidden="true"></svg>
            <p hlmAlertTitle class="m-0">{{ hint.text }}</p>
            <div hlmAlertDescription class="grid gap-2">
              @if (hint.lines) {
                <p class="m-0">{{ hint.lines }}</p>
              }
              <button
                hlmBtn
                size="sm"
                variant="outline"
                type="button"
                class="w-fit"
                [disabled]="busy()"
                (click)="take(hint)"
              >
                <nabs-action-icon action="choose" />
                {{ hint.action }}
              </button>
            </div>
          </div>
        }
        <dl
          class="m-0 grid max-w-sm grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 rounded-md border p-3 [&_dd]:text-end [&_dd]:tabular-nums"
        >
          @if (known.value.deductions.length) {
            <dt class="text-sm text-muted-foreground">
              {{ t()('invoiceWork') }}
            </dt>
            <dd class="text-sm text-muted-foreground">
              {{ format().money(workOf(known.value)) }}
            </dd>
            @for (own of known.value.deductions; track own.invoiceId) {
              <dt class="text-sm text-muted-foreground">
                {{ deductionText(own) }}
              </dt>
              <dd class="text-sm text-muted-foreground">
                − {{ format().money(own.total) }}
              </dd>
            }
          }
          <dt class="font-semibold">
            {{ t()('invoiceCustomerPays') }}
          </dt>
          <dd class="font-semibold">
            {{ format().money(known.value.total) }}
          </dd>
          @for (tax of known.value.taxes; track tax.percent + tax.taxCase) {
            <dt class="text-sm text-muted-foreground">
              {{ taxLine(tax) }}
            </dt>
            <dd class="text-sm text-muted-foreground">
              {{ format().money(tax.amount) }}
            </dd>
          }
        </dl>
        @if (known.value.cashDiscount; as discount) {
          <p class="mt-2 mb-0">{{ discountText(discount) }}</p>
        }
        @if (known.value.progressLeft; as left) {
          <div hlmAlert variant="destructive" role="note" class="mt-2">
            <svg lucideTriangleAlert aria-hidden="true"></svg>
            <p hlmAlertTitle class="m-0">
              {{ t()('invoiceProgressLeft') }}
            </p>
            <div hlmAlertDescription class="grid gap-1">
              <p class="m-0">
                {{
                  t()('invoiceProgressLeftHelp').replace(
                    '{amount}',
                    format().money(left)
                  )
                }}
              </p>
              <ng-content />
            </div>
          </div>
        }
        @if (incomplete()) {
          <div hlmAlert variant="destructive" role="note" class="mt-2">
            <svg lucideTriangleAlert aria-hidden="true"></svg>
            <p hlmAlertTitle class="m-0">
              {{ t()('invoiceSellerMissing') }}
            </p>
            <div hlmAlertDescription class="grid gap-1">
              <ul class="m-0 ps-5">
                @for (entry of known.value.sellerMissing; track entry) {
                  <li>{{ t()(sellerEntries[entry]) }}</li>
                }
                @if (customerVatIdMissing()) {
                  <li>{{ t()('eInvoiceCustomerVatId') }}</li>
                }
              </ul>
              @if (known.value.sellerMissing.length) {
                @if (canEditCompany()) {
                  <a [routerLink]="companyProfileRoute">{{
                    t()('eInvoiceCompleteCompany')
                  }}</a>
                } @else {
                  <p class="m-0">{{ t()('invoiceSellerAdmin') }}</p>
                }
              }
              @if (customerVatIdMissing()) {
                <p class="m-0!">
                  {{ t()('invoiceCustomerVatIdHelp') }}
                </p>
                <nabs-record-link kind="partner" [ref]="customerId()">{{
                  t()('eInvoiceCompleteCustomer')
                }}</nabs-record-link>
              }
            </div>
          </div>
        } @else if (known.value.missing.length) {
          <div class="mt-2 grid max-w-2xl gap-1">
            <p class="m-0 font-medium">
              {{ t()('eInvoiceIncomplete') }}
            </p>
            <ul class="m-0 ps-5">
              @for (entry of known.value.missing; track entry) {
                <li>{{ t()(entries[entry]) }}</li>
              }
            </ul>
            @if (canEditCompany() && known.value.missing.some(isCompanyEntry)) {
              <a [routerLink]="companyProfileRoute">{{
                t()('eInvoiceCompleteCompany')
              }}</a>
            }
            @if (known.value.missing.some(isCustomerEntry)) {
              <nabs-record-link kind="partner" [ref]="customerId()">{{
                t()('eInvoiceCompleteCustomer')
              }}</nabs-record-link>
            }
          </div>
        }
      }
      @case ('loading') {
        <p class="m-0 text-muted-foreground">
          {{ t()('invoicePreviewing') }}
        </p>
      }
      @case ('failed') {
        <p class="m-0">
          {{ failure() }}
        </p>
      }
    }
  `,
})
export class InvoicePreviewView {
  private readonly api = inject(ArticleApi);
  protected readonly t = inject(Preferences).t;
  protected readonly format = inject(Values).format;
  readonly state = input.required<PreviewState>();
  readonly terms = input.required<InvoiceTerms>();
  readonly customerId = input<string>();
  /** Why the total could not be calculated. */
  readonly failure = input.required<string>();
  readonly busy = input(false);

  protected readonly entries = {
    company_vat_id: 'eInvoiceCompanyVatId',
    company_address: 'eInvoiceCompanyAddress',
    customer_address: 'eInvoiceCustomerAddress',
    customer_vat_id: 'eInvoiceCustomerVatId',
  } as const satisfies Record<EInvoiceEntry, Message>;
  protected readonly sellerEntries = {
    company_profile: 'invoiceSellerProfile',
    company_tax_id: 'invoiceSellerTaxId',
    company_vat_id: 'invoiceSellerVatId',
  } as const satisfies Record<SellerEntry, Message>;
  protected readonly companyProfileRoute = companyProfileRoute;
  protected readonly isCustomerEntry = (entry: EInvoiceEntry) =>
    entry === 'customer_address' || entry === 'customer_vat_id';
  protected readonly isCompanyEntry = (entry: EInvoiceEntry) =>
    !this.isCustomerEntry(entry);
  protected readonly canEditCompany = computed(
    () => !!this.api.grant()?.permissions.includes(companyProfileWrite),
  );
  protected readonly customerVatIdMissing = computed(() =>
    vatIdMissing(this.state()),
  );
  protected readonly incomplete = computed(() => incomplete(this.state()));

  protected deductionText(own: Deduction) {
    return deductionText(this.t(), this.format(), own);
  }
  protected workOf({ total, deductions }: InvoicePreview) {
    return sumOf(total, ...deductions.map((own) => own.total));
  }
  protected discountText(discount: InvoiceDiscount) {
    return cashDiscountText(this.t(), this.format(), discount);
  }
  protected taxLine(tax: InvoicePreview['taxes'][number]) {
    return taxText(this.t(), this.format(), tax, true);
  }
  /** What Sales finds unusual, one entry per suggestion with its lines. */
  protected readonly hints = computed(() => {
    const preview = this.state();
    if (preview.kind !== 'ok') return [];
    const t = this.t();
    const names = new Map(
      this.terms()
        .lines()
        .map((line) => [line.id.toLowerCase(), line]),
    );
    const found = new Map<
      string,
      { text: string; action: string; value: string; lines: BilledLine[] }
    >();
    for (const { lineId, usualPercent, suggested } of preview.value.hints) {
      const line = names.get(lineId);
      if (!line) continue;
      // A case that does not fit says more than the rate that follows from it.
      const [key, text, action, value] = suggested
        ? [
            suggested,
            isTaxFree(suggested)
              ? t('invoiceSuggestedCase').replace(
                  '{case}',
                  t(taxCaseLabels[suggested]),
                )
              : t('invoiceSuggestedDomestic'),
            t('invoiceSuggestedTake'),
            isTaxFree(suggested) ? suggested : asArticle,
          ]
        : [
            lineId,
            t('invoiceUnusualVat')
              .replace('{line}', line.name)
              .replace('{percent}', this.format().percent(usualPercent ?? '0')),
            t('invoiceUnusualTake'),
            asArticle,
          ];
      const entry = found.get(key) ?? { text, action, value, lines: [] };
      entry.lines.push(line);
      found.set(key, entry);
    }
    return [...found].map(([key, entry]) => ({
      key,
      text: entry.text,
      action: entry.action,
      value: entry.value,
      billed: entry.lines,
      // Which lines, unless it is about the whole invoice.
      lines:
        key in taxCaseLabels && entry.lines.length < names.size
          ? t('invoiceSuggestedLines').replace(
              '{lines}',
              entry.lines.map(({ name }) => name).join(', '),
            )
          : '',
    }));
  });
  protected take({ billed, value }: { billed: BilledLine[]; value: string }) {
    for (const { key } of billed) this.terms().vat(key).setValue(value);
  }
}
