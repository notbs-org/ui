import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
  type Signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { LucideChevronRight } from '@lucide/angular';
import { HlmCollapsibleImports } from '@spartan-ng/helm/collapsible';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { ArticleApi } from './article-api';
import {
  sameCashDiscount,
  typedCashDiscount,
  type CashDiscount,
} from './cash-discount';
import {
  CashDiscountFields,
  cashDiscountGroup,
  shownCashDiscount,
} from './cash-discount-fields';
import { focusField } from './entry-problem';
import { typedDecimal } from './typed-number';
import type { PreviewState } from './invoice-preview';
import type { Message } from './messages';
import { readPartner } from './partner-api';
import { Preferences } from './preferences';
import type { IssueTerms } from './sales-invoice-api';
import { CompanyPrices } from './company-prices';
import { taxCaseLabels, taxFreeCases, type TaxFreeCase } from './tax-case';
import { Values } from './values';

/** What the customer's profile says, as far as it is known. */
type CustomerTerms = {
  paymentDays?: number;
  cashDiscount?: CashDiscount | null;
};
/** A line the invoice bills. The key keeps its VAT choice, also while Sales
 * has not named the line yet. */
export type BilledLine = {
  key: unknown;
  id: string;
  sku: string;
  name: string;
};

// The common German rates; Sales takes one rate per line. Without a choice a
// line has the VAT of its article.
const vatRates = ['19', '7', '0'] as const;
export const asArticle = '';
const isCase = (value: string): value is TaxFreeCase =>
  taxFreeCases.includes(value as TaxFreeCase);

/** The payment days, cash discount and VAT a person chooses for an invoice. */
export const termsProblems: readonly Message[] = [
  'invoiceIssueInvalid',
  'cashDiscountInvalid',
];

export class InvoiceTerms {
  private readonly german = inject(Preferences).german;
  private readonly destroyed = inject(DestroyRef);
  readonly days = new FormControl('', { nonNullable: true });
  private readonly daysText = toSignal(this.days.valueChanges, {
    initialValue: '',
  });
  readonly discount = cashDiscountGroup();
  private readonly discountChanges = toSignal(this.discount.valueChanges);
  private readonly rates = new Map<unknown, FormControl<string>>();
  private readonly rateChanges = signal(0);

  constructor(
    readonly customer: Signal<CustomerTerms | undefined>,
    readonly lines: Signal<readonly BilledLine[]>,
  ) {}

  /** Undefined while it cannot be one. */
  readonly typedDiscount = computed(() => {
    this.discountChanges();
    const days = this.daysText().trim();
    return typedCashDiscount(
      this.discount.getRawValue(),
      days ? Number(days) : (this.customer()?.paymentDays ?? 365),
      this.german(),
    );
  });

  readonly wrongDays = computed(() => {
    const days = this.daysText().trim();
    return !!days && (!/^\d{1,3}$/.test(days) || Number(days) > 365);
  });

  /** Names the entry that stops the invoice and puts the cursor into it. */
  correct(prefix: string): Message {
    if (this.typedDiscount() !== undefined) {
      focusField(`${prefix}-days`);
      return 'invoiceIssueInvalid';
    }
    const typed = this.discount.getRawValue().percent;
    const percent = Number(typedDecimal(typed, this.german(), 2));
    focusField(
      `${prefix}-discount-${percent > 0 && percent < 100 ? 'days' : 'percent'}`,
    );
    return 'cashDiscountInvalid';
  }

  vat(key: unknown) {
    let control = this.rates.get(key);
    if (!control) {
      control = new FormControl<string>(asArticle, { nonNullable: true });
      control.valueChanges
        .pipe(takeUntilDestroyed(this.destroyed))
        .subscribe(() => this.rateChanges.update((count) => count + 1));
      this.rates.set(key, control);
    }
    return control;
  }

  /** Starts with the cash discount of the customer. */
  reset() {
    this.discount.setValue(
      shownCashDiscount(this.customer()?.cashDiscount, this.german()),
    );
  }

  /** What Sales takes, or null while it cannot be sent. */
  readonly input = computed(() => this.read(), {
    equal: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  });

  private read(): IssueTerms | null {
    this.rateChanges();
    const days = this.daysText().trim();
    const discount = this.typedDiscount();
    if (discount === undefined || this.wrongDays()) return null;
    return {
      vatRates: this.lines().flatMap(
        ({ key, id: lineId }): IssueTerms['vatRates'] => {
          const { value } = this.vat(key);
          if (value === asArticle || !lineId) return [];
          return isCase(value)
            ? [{ lineId, percent: '0', taxCase: value }]
            : [{ lineId, percent: value, taxCase: 'domestic' }];
        },
      ),
      ...(days ? { paymentDays: Number(days) } : {}),
      // Left out Sales takes the customer's.
      ...(sameCashDiscount(discount, this.customer()?.cashDiscount)
        ? {}
        : { cashDiscount: discount }),
    };
  }
}

/** The payment terms of the customer with this ID, for an invoice that has no
 * order to name them. */
export function customerTerms(id: () => string | undefined) {
  const api = inject(ArticleApi);
  const terms = signal<CustomerTerms | undefined>(undefined);
  const current = computed(id);
  effect((onCleanup) => {
    const customer = current();
    api.scopedContext();
    terms.set(undefined);
    if (!customer || !api.credentialStillCurrent()) return;
    const controller = new AbortController();
    onCleanup(() => controller.abort());
    void untracked(() =>
      readPartner(api.requestHeaders(), controller.signal, customer),
    ).then((read) => {
      if (!controller.signal.aborted && read.kind === 'ready')
        terms.set(read.partner.profile ?? undefined);
    });
  });
  return terms.asReadonly();
}

/** The lines of an invoice without an order. Sales names them only in its
 * preview, in the order they were entered. */
export function previewedLines(
  keys: () => readonly unknown[],
  state: () => PreviewState,
) {
  const named = signal<readonly Omit<BilledLine, 'key'>[]>([], {
    equal: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  });
  effect(() => {
    const preview = state();
    if (preview.kind === 'ok')
      named.set(
        preview.value.lines.map(({ lineId, sku, name }) => ({
          id: lineId,
          sku,
          name,
        })),
      );
  });
  return computed(() => {
    const lines = named();
    return keys().flatMap((key, index) => {
      const line = lines[index];
      return line ? [{ key, ...line }] : [];
    });
  });
}

/** Payment days, cash discount and, folded, another VAT per line. */
@Component({
  selector: 'nabs-invoice-terms',
  imports: [
    CashDiscountFields,
    HlmCollapsibleImports,
    HlmInputImports,
    HlmLabelImports,
    HlmNativeSelectImports,
    LucideChevronRight,
    ReactiveFormsModule,
  ],
  host: { class: '@container grid min-w-0 gap-4' },
  template: `
    <div class="grid items-start gap-4 @[640px]:grid-cols-2">
      <div class="grid gap-1.5">
        <label hlmLabel [for]="prefix() + '-days'">{{
          t()('invoicePaymentDaysInput')
        }}</label>
        <input
          hlmInput
          [id]="prefix() + '-days'"
          inputmode="numeric"
          autocomplete="off"
          maxlength="3"
          [attr.aria-invalid]="terms().wrongDays() || null"
          [aria-describedby]="prefix() + '-days-hint'"
          [formControl]="terms().days"
        />
        <small
          [id]="prefix() + '-days-hint'"
          [class]="
            terms().wrongDays() ? 'text-destructive' : 'text-muted-foreground'
          "
          >{{
            terms().wrongDays() ? t()('invoiceIssueInvalid') : daysHint()
          }}</small
        >
      </div>
      <nabs-cash-discount-fields
        [prefix]="prefix() + '-discount'"
        [group]="terms().discount"
        [wrong]="terms().typedDiscount() === undefined"
      />
    </div>
    <ng-content />
    @if (terms().lines().length && !prices.smallBusiness()) {
      <div hlmCollapsible class="grid gap-2">
        <button
          hlmCollapsibleTrigger
          type="button"
          class="fold-trigger w-fit cursor-pointer"
        >
          <svg lucideChevronRight aria-hidden="true"></svg>
          {{ t()('invoiceVatChange') }}
        </button>
        <hlm-collapsible-content>
          <fieldset class="mt-2 grid gap-2">
            <legend class="mb-1 text-sm text-muted-foreground">
              {{ t()('invoiceVatChangeHelp') }}
            </legend>
            @for (line of terms().lines(); track line.key) {
              <div
                class="grid items-center gap-1 @lg:grid-cols-[minmax(0,1fr)_15rem] @lg:gap-3"
              >
                <label hlmLabel class="font-normal" [for]="'vat-' + line.id"
                  >{{ line.name }}
                  <span class="font-mono text-muted-foreground">{{
                    line.sku
                  }}</span></label
                >
                <hlm-native-select
                  [selectId]="'vat-' + line.id"
                  [formControl]="terms().vat(line.key)"
                >
                  <option hlmNativeSelectOption value="">
                    {{ t()('taxCaseAsArticle') }}
                  </option>
                  @for (rate of rates; track rate) {
                    <option hlmNativeSelectOption [value]="rate">
                      {{ format().percent(rate) }}
                    </option>
                  }
                  @for (kind of cases; track kind) {
                    <option hlmNativeSelectOption [value]="kind">
                      {{
                        t()('taxCaseFree').replace(
                          '{case}',
                          t()(caseLabels[kind])
                        )
                      }}
                    </option>
                  }
                </hlm-native-select>
              </div>
            }
          </fieldset>
        </hlm-collapsible-content>
      </div>
    }
  `,
})
export class InvoiceTermsFields {
  protected readonly t = inject(Preferences).t;
  protected readonly format = inject(Values).format;
  protected readonly prices = inject(CompanyPrices);
  readonly terms = input.required<InvoiceTerms>();
  /** Begins the element IDs. */
  readonly prefix = input.required<string>();
  protected readonly rates = vatRates;
  protected readonly cases = taxFreeCases;
  protected readonly caseLabels = taxCaseLabels;
  protected readonly daysHint = computed(() => {
    const days = this.terms().customer()?.paymentDays;
    return days === undefined
      ? this.t()('invoicePaymentDaysHint')
      : this.t()('invoicePaymentDaysKnown').replace('{days}', String(days));
  });
}
