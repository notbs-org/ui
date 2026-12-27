import {
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { RecordIcon } from './record-icon';
import { ActionIcon } from './action-icon';
import { ArticleApi } from './article-api';
import {
  partnerRead,
  partnersRoute,
  type PartnerReference,
} from './partner-api';
import { Preferences } from './preferences';
import { recordScopeQuery } from './record-links';
import { refusalText } from './refusal';
import { SalesCustomerSearch } from './sales-customer-search';
import {
  quotationGrants,
  setQuotationHeading,
  type Quotation,
} from './sales-quotation-api';
import { Feedback } from './ui';

/** Who a quotation is for. While it is a draft the customer is chosen or
 * changed right here; Sales leaves everything else as it is. */
@Component({
  selector: 'nabs-quotation-customer',
  imports: [
    RecordIcon,
    ActionIcon,
    Feedback,
    HlmButtonImports,
    RouterLink,
    SalesCustomerSearch,
  ],
  template: `
    @if (changeable() && !locked() && picking()) {
      <div class="flex max-w-md flex-wrap items-end gap-2">
        <nabs-sales-customer-search
          class="min-w-0 flex-1"
          [fieldId]="fieldId()"
          [label]="
            t()(
              quotation().offer.customer
                ? 'quotationCustomerNew'
                : 'quotationCustomerOpen'
            )
          "
          [creatable]="true"
          [disabled]="saving()"
          (selected)="save($event)"
        />
        @if (quotation().offer.customer) {
          <button
            hlmBtn
            type="button"
            variant="ghost"
            [disabled]="saving()"
            (click)="keep()"
          >
            <nabs-action-icon action="cancel" />
            {{ t()('cancel') }}
          </button>
        }
      </div>
      <nabs-feedback
        [tone]="saving() ? 'neutral' : 'error'"
        [message]="saving() ? t()('busy') : (notice() ?? '')"
      />
    } @else {
      <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span class="min-w-0 [overflow-wrap:anywhere]">
          @if (quotation().offer.customer; as customer) {
            @if (partnerScope(); as scope) {
              <a
                [routerLink]="[partnersRoute, customer.id, 'file']"
                [queryParams]="scope"
                ><nabs-record-icon
                  class="me-1.5 align-[-0.15em]"
                  kind="partner"
                /><bdi>{{ customer.name }}</bdi></a
              >
            } @else {
              <bdi>{{ customer.name }}</bdi>
            }
            ·
            <bdi class="font-mono text-muted-foreground">{{
              customer.code
            }}</bdi>
          } @else {
            {{ t()('quotationCustomerOpen') }}
          }
        </span>
        @if (changeable() && !locked()) {
          <button
            hlmBtn
            type="button"
            size="sm"
            variant="ghost"
            data-change
            class="min-h-(--control)"
            (click)="focusField()"
          >
            <nabs-action-icon action="edit" />
            {{ t()('quotationCustomerChange') }}
          </button>
        }
      </div>
    }
  `,
})
export class QuotationCustomer {
  readonly quotation = input.required<Quotation>();
  /** The page can show the customer in two views. */
  readonly fieldId = input('quotation-customer');
  /** Something typed elsewhere on the page would be lost by a change here. */
  readonly locked = input(false);
  readonly changed = output<Quotation>();

  private readonly api = inject(ArticleApi);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly t = inject(Preferences).t;
  protected readonly partnersRoute = partnersRoute;
  private readonly lifetime = new AbortController();
  private readonly has = (grant: string) =>
    this.api.grant()?.permissions.includes(grant) ?? false;
  protected readonly partnerScope = computed(() =>
    this.has(partnerRead) ? recordScopeQuery(this.api.grant()) : undefined,
  );
  /** Once issued, every later version keeps its customer. */
  protected readonly changeable = computed(
    () =>
      this.quotation().status === 'draft' &&
      this.has(quotationGrants.draft) &&
      this.api.freshCredential() &&
      this.api.canReadPartners(),
  );
  /** Without a customer the field is simply there. */
  protected readonly picking = linkedSignal(
    () => !this.quotation().offer.customer,
  );
  protected readonly saving = signal(false);
  protected readonly notice = signal<string | null>(null);

  constructor() {
    inject(DestroyRef).onDestroy(() => this.lifetime.abort());
  }

  /** Opens the field and puts the cursor into it. */
  focusField() {
    this.picking.set(true);
    this.notice.set(null);
    this.focus('input');
  }

  protected keep() {
    this.picking.set(false);
    this.focus('[data-change]');
  }

  private focus(selector: string) {
    setTimeout(() => {
      const field =
        this.host.nativeElement.querySelector<HTMLElement>(selector);
      field?.scrollIntoView({ block: 'center' });
      field?.focus();
    });
  }

  protected async save(customer: PartnerReference) {
    if (this.saving()) return;
    this.saving.set(true);
    this.notice.set(null);
    const { signal } = this.lifetime;
    const result = await setQuotationHeading(
      this.quotation(),
      { customer_id: customer.id },
      this.api.requestHeaders(),
      signal,
    );
    if (signal.aborted) return;
    this.saving.set(false);
    if (result.kind === 'saved') {
      this.picking.set(false);
      this.changed.emit(result.quotation);
      this.focus('[data-change]');
      return;
    }
    this.notice.set(
      refusalText(this.t(), result.refusal) ??
        this.t()(
          (
            {
              conflict: 'quotationStale',
              invalid: 'quotationInvalid',
              denied: 'quotationWriteDenied',
              missing: 'quotationMissing',
              unavailable: 'unavailable',
            } as const
          )[result.kind],
        ),
    );
  }
}
