import {
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { ArticleApi } from './article-api';
import { DateField } from './date-field';
import {
  InvoicePreviewView,
  livePreview,
  previewBlocks,
  previewedTotal,
  totalChanged,
  type PreviewState,
} from './invoice-preview';
import {
  customerTerms,
  InvoiceTerms,
  InvoiceTermsFields,
  previewedLines,
} from './invoice-terms';
import type { Message } from './messages';
import type { OwnerFailure, OwnerWrite } from './owner-client';
import { Preferences } from './preferences';
import { QuotationOfferForm } from './quotation-offer-form';
import { recordScopeQuery } from './record-links';
import { refusalText, type Refusal } from './refusal';
import { salesInvoicesRoute, type ServicePeriod } from './sales-invoice-api';
import type { QuotationOfferInput } from './sales-quotation-api';
import {
  canBillServices,
  issueDirectInvoice,
  previewDirectInvoice,
  type DirectInvoice,
} from './service-invoice-api';
import { Feedback, PageHeading, type Crumb } from './ui';

const crumbs = [
  { label: 'salesInvoiceList', route: salesInvoicesRoute },
] as const satisfies readonly Crumb[];
const failures = {
  denied: 'recurringWriteDenied',
  missing: 'invoiceDirectRefused',
  conflict: 'invoiceDirectRefused',
  invalid: 'invoiceDirectRefused',
  unknown: 'invoiceIssueUnknown',
} as const satisfies Record<OwnerFailure<OwnerWrite<unknown>>, Message>;

/** An invoice for services without an order. Sales makes the order behind it
 * and computes every amount. */
@Component({
  imports: [
    DateField,
    Feedback,
    HlmCardImports,
    HlmLabelImports,
    InvoicePreviewView,
    InvoiceTermsFields,
    PageHeading,
    QuotationOfferForm,
    ReactiveFormsModule,
    RouterLink,
  ],
  template: `
    <nabs-page-heading
      [title]="t()('invoiceNew')"
      [description]="t()('invoiceNewIntro')"
      [crumbs]="crumbs"
    />
    @if (!canBill()) {
      <nabs-feedback
        [message]="
          t()(api.freshCredential() ? 'recurringWriteDenied' : 'invoiceSignIn')
        "
      />
      <a routerLink="/local-access">{{ t()('access') }}</a>
    } @else {
      <nabs-quotation-offer-form
        headingId="invoice-new"
        [page]="true"
        [services]="true"
        [title]="t()('invoiceNew')"
        [submitLabel]="t()('invoiceIssueConfirm')"
        submitAction="confirm"
        [blocked]="blocked()"
        [busy]="saving()"
        [status]="message()"
        [detail]="detail()"
        (submitted)="issue($event)"
        (cancelled)="close()"
      >
        <fieldset
          offerTerms
          class="m-0 grid min-w-0 gap-2 border-0 p-0"
          aria-describedby="invoice-new-period-help"
          [formGroup]="period"
        >
          <legend class="mb-2 p-0 text-sm font-medium">
            {{ t()('invoicePeriod') }}
          </legend>
          <div class="@container">
            <div class="grid items-start gap-3 @[330px]:grid-cols-2">
              <div class="grid gap-2">
                <label hlmLabel for="invoice-new-from">{{
                  t()('invoicePeriodFrom')
                }}</label>
                <nabs-date-field
                  inputId="invoice-new-from"
                  formControlName="from"
                />
              </div>
              <div class="grid gap-2">
                <label hlmLabel for="invoice-new-to">{{
                  t()('invoicePeriodTo')
                }}</label>
                <nabs-date-field
                  inputId="invoice-new-to"
                  formControlName="to"
                />
              </div>
            </div>
          </div>
          <small
            class="text-sm text-muted-foreground"
            id="invoice-new-period-help"
            >{{ t()('invoicePeriodHelp') }}</small
          >
        </fieldset>
        <nabs-invoice-terms offerTerms prefix="invoice-new" [terms]="terms" />
        <section
          offerPreview
          hlmCard
          id="invoice-new-total"
          aria-labelledby="invoice-new-total-title"
        >
          <div hlmCardHeader>
            <h2 hlmCardTitle id="invoice-new-total-title">
              {{ t()('invoiceNewTotal') }}
            </h2>
          </div>
          <div hlmCardContent>
            @if (preview().kind === 'none') {
              <p class="m-0 text-sm text-muted-foreground">
                {{ t()('invoiceNewWaiting') }}
              </p>
            }
            <nabs-invoice-preview
              [state]="preview()"
              [terms]="terms"
              [customerId]="editor()?.customer()?.id"
              [failure]="failure()"
              [busy]="saving()"
            />
          </div>
        </section>
      </nabs-quotation-offer-form>
    }
  `,
})
export class SalesInvoiceNew {
  protected readonly api = inject(ArticleApi);
  private readonly router = inject(Router);
  readonly t = inject(Preferences).t;
  protected readonly crumbs = crumbs;
  protected readonly canBill = computed(
    () =>
      this.api.freshCredential() &&
      canBillServices(this.api.grant()?.permissions ?? []),
  );
  protected readonly editor = viewChild(QuotationOfferForm);
  protected readonly period = new FormGroup({
    from: new FormControl('', { nonNullable: true }),
    to: new FormControl('', { nonNullable: true }),
  });
  private readonly periodChanges = toSignal(this.period.valueChanges);
  /** Undefined while it cannot be one. */
  private readonly servicePeriod = computed(
    (): ServicePeriod | null | undefined => {
      this.periodChanges();
      const { from, to } = this.period.getRawValue();
      if (this.period.invalid) return undefined;
      if (!from && !to) return null;
      return from && to && from <= to ? { from, to } : undefined;
    },
  );
  protected readonly terms: InvoiceTerms = new InvoiceTerms(
    customerTerms(() => this.editor()?.customer()?.id),
    previewedLines(
      () => this.editor()?.lineKeys() ?? [],
      (): PreviewState => this.preview(),
    ),
  );
  // One page issues one invoice: the same command replays a lost answer and
  // gives the lines the same IDs in the preview.
  private readonly command = crypto.randomUUID();
  private readonly draft = computed((): DirectInvoice | null => {
    const offer = this.editor()?.draft();
    return offer ? this.invoice(offer) : null;
  });
  protected readonly preview = livePreview(() => {
    const input = this.canBill() ? this.draft() : null;
    this.api.scopedContext();
    return (
      input &&
      ((signal) =>
        previewDirectInvoice(
          this.command,
          input,
          this.api.requestHeaders(),
          signal,
        ))
    );
  });
  protected readonly blocked = computed(() => previewBlocks(this.preview()));
  readonly saving = signal(false);
  protected readonly message = signal<Message | null>(null);
  private readonly refusal = signal<Refusal | null>(null);
  protected readonly detail = computed(() => this.reason(this.refusal()));
  protected readonly failure = computed(() => {
    const preview = this.preview();
    return preview.kind === 'failed'
      ? (this.reason(preview.refusal) ?? this.t()('invoicePreviewUnavailable'))
      : '';
  });
  private issued = false;
  private lifetime = new AbortController();

  constructor() {
    effect(() => {
      this.terms.customer();
      untracked(() => this.terms.reset());
    });
    effect(() => {
      this.draft();
      untracked(() => {
        if (!this.saving()) this.message.set(null);
      });
    });
    // A company change drops the pending command.
    effect((onCleanup) => {
      this.api.scopedContext();
      const controller = new AbortController();
      this.lifetime = controller;
      this.saving.set(false);
      onCleanup(() => controller.abort());
    });
  }

  dirty() {
    return !this.issued && (this.editor()?.dirty() || this.period.dirty);
  }

  /** The owner's own words for `invalid` speak of delivery notes. */
  private reason(refusal: Refusal | null) {
    return refusal?.code === 'sales-invoice-invalid'
      ? this.t()('invoiceDirectInvalid')
      : refusalText(this.t(), refusal);
  }

  private invoice(offer: QuotationOfferInput): DirectInvoice | null {
    const terms = this.terms.input();
    const period = this.servicePeriod();
    return terms && period !== undefined ? { ...terms, offer, period } : null;
  }

  protected close() {
    void this.router.navigate([salesInvoicesRoute], {
      queryParams: recordScopeQuery(this.api.grant()),
    });
  }

  protected async issue(offer: QuotationOfferInput) {
    if (
      this.saving() ||
      this.blocked() ||
      !this.canBill() ||
      !this.api.credentialStillCurrent()
    )
      return;
    this.refusal.set(null);
    const input = this.invoice(offer);
    if (!input) {
      this.message.set(
        this.servicePeriod() === undefined
          ? 'invoicePeriodInvalid'
          : this.terms.typedDiscount() === undefined
            ? 'cashDiscountInvalid'
            : 'invoiceIssueInvalid',
      );
      return;
    }
    const { signal } = this.lifetime;
    this.saving.set(true);
    this.message.set('busy');
    const result = await issueDirectInvoice(
      this.command,
      { ...input, ...previewedTotal(this.preview()) },
      this.api.requestHeaders(),
      signal,
    );
    if (signal.aborted) return;
    this.saving.set(false);
    if (result.kind !== 'ok') {
      this.message.set(failures[result.kind]);
      this.refusal.set(result.refusal ?? null);
      if (result.refusal?.code === totalChanged) this.preview.reload();
      return;
    }
    this.issued = true;
    void this.router.navigate([salesInvoicesRoute, result.value.id], {
      queryParams: recordScopeQuery(this.api.grant()),
    });
  }
}
