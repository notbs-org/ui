import {
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { RouterLink } from '@angular/router';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmCollapsibleImports } from '@spartan-ng/helm/collapsible';
import { HlmCheckbox } from '@spartan-ng/helm/checkbox';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmInputGroupImports } from '@spartan-ng/helm/input-group';
import { HlmLabel } from '@spartan-ng/helm/label';
import { debounceTime } from 'rxjs';
import { RecordIcon } from './record-icon';
import { ActionIcon } from './action-icon';
import { ArticleApi, isLoopback } from './article-api';
import type { Message } from './messages';
import {
  partnerRegister,
  partnersRoute,
  registerPartner,
  searchPartners,
  wrongPartnerTerm,
  plainVatId,
  type NewPartnerProfile,
  type PartnerRecord,
  type PartnerReference,
  type PartnerRole,
} from './partner-api';
import { typedCashDiscount } from './cash-discount';
import { CashDiscountFields, cashDiscountGroup } from './cash-discount-fields';
import { Preferences } from './preferences';
import { partnerCatalogQuery, recordScopeQuery } from './record-links';
import { NewRecordActions } from './record-new-actions';
import { blank, onlyMissing, RequiredFields } from './required-fields';
import { Feedback } from './ui';
import type { ProposalDraft } from './workspace-proposal-api';

/** A partner number from the name: "Müller Antriebe GmbH" gives
 * "MUELLER-ANTRIEBE". The person changes it freely. */
export function suggestedPartnerCode(name: string): string {
  const words = name
    .toUpperCase()
    .replace(/Ä/g, 'AE')
    .replace(/Ö/g, 'OE')
    .replace(/Ü/g, 'UE')
    .replace(/ß/g, 'SS')
    .normalize('NFD')
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(
      (word) => word && !['GMBH', 'AG', 'KG', 'UG', 'CO', 'LTD'].includes(word),
    )
    .slice(0, 2)
    .map((word) => word.slice(0, 15));
  return words.join('-').slice(0, 32);
}

const text = () => new FormControl('', { nonNullable: true });
const address = () =>
  new FormGroup({
    street: text(),
    postalCode: text(),
    city: text(),
    country: new FormControl('DE', { nonNullable: true }),
  });

/** Creating a business partner: only name, number and role are needed; address
 * and terms go into the same save. The page and the dialog of a partner field
 * share it. */
@Component({
  selector: 'nabs-partner-form',
  imports: [
    RecordIcon,
    CashDiscountFields,
    ActionIcon,
    Feedback,
    HlmButtonImports,
    HlmCardImports,
    HlmCheckbox,
    HlmCollapsibleImports,
    HlmInput,
    HlmInputGroupImports,
    HlmLabel,
    NewRecordActions,
    NgTemplateOutlet,
    ReactiveFormsModule,
    RequiredFields,
    RouterLink,
  ],
  template: `
    <form
      id="partner-new"
      [class]="compact() ? 'grid gap-4' : 'new-record'"
      [formGroup]="form"
      novalidate
      [attr.aria-busy]="busy()"
      (ngSubmit)="save()"
    >
      <ng-template #basicsPart>
        <div class="field wide">
          <label hlmLabel for="partner-new-name">{{ t()('name') }}</label>
          <input
            hlmInput
            #name
            id="partner-new-name"
            formControlName="name"
            maxlength="120"
            required
            autocomplete="off"
            [aria-describedby]="
              similar().length
                ? 'partner-new-name-hint partner-new-similar'
                : 'partner-new-name-hint'
            "
          />
          <small id="partner-new-name-hint">{{
            t()('partnerNewNameHint')
          }}</small>
          @if (similar().length) {
            <p id="partner-new-similar" class="similar" role="status">
              {{ t()('articleNewSimilar') }}
              @for (match of similar(); track match.id; let last = $last) {
                @if (compact()) {
                  @if (match.roles.includes(role() || 'customer')) {
                    <button
                      hlmBtn
                      type="button"
                      variant="link"
                      class="h-auto p-0 font-semibold whitespace-normal"
                      (click)="existing.emit(match)"
                    >
                      <nabs-action-icon action="choose" />
                      <bdi>{{ match.code }} · {{ match.name }}</bdi>
                    </button>
                  } @else {
                    <bdi>{{ match.code }} · {{ match.name }}</bdi>
                  }
                } @else {
                  <a
                    [routerLink]="[partnersRoute, match.id]"
                    [queryParams]="scopeQuery()"
                    ><nabs-record-icon
                      class="me-1.5 align-[-0.15em]"
                      kind="partner"
                    /><bdi>{{ match.code }} · {{ match.name }}</bdi></a
                  >
                }
                {{ last ? '' : ',' }}
              }
              –
              {{
                t()(
                  compact() ? 'partnerNewSimilarTake' : 'articleNewSimilarHint'
                )
              }}
            </p>
          }
        </div>
        <div class="field">
          <label hlmLabel for="partner-new-code">{{
            t()('partnerCode')
          }}</label>
          <input
            hlmInput
            #code
            id="partner-new-code"
            formControlName="code"
            maxlength="32"
            required
            spellcheck="false"
            autocomplete="off"
            aria-describedby="partner-new-code-hint"
            (input)="codeTyped = true"
          />
          <small id="partner-new-code-hint">
            @if (!codeTyped) {
              {{ t()('articleNewSkuSuggested') }}
            }
            {{ t()('partnerNewCodeHint') }}
          </small>
        </div>
      </ng-template>
      <ng-template #deliveryPart>
        <label hlmLabel class="choice wide leading-normal"
          ><hlm-checkbox formControlName="deliverySame" />
          {{ t()('partnerDeliverySame') }}</label
        >
        @if (!values().deliverySame) {
          <ng-container
            *ngTemplateOutlet="addressFields; context: { prefix: 'delivery' }"
          />
        }
      </ng-template>
      <ng-template #termsPart>
        <div class="stack" [formGroup]="form.controls.terms">
          <div class="field">
            <label hlmLabel for="partner-new-contact">{{
              t()('partnerContactName')
            }}</label>
            <input
              hlmInput
              id="partner-new-contact"
              formControlName="contact"
              maxlength="120"
              autocomplete="off"
            />
          </div>
          <div class="field">
            <label hlmLabel for="partner-new-vat-id">{{
              t()('partnerVatId')
            }}</label>
            <input
              hlmInput
              id="partner-new-vat-id"
              formControlName="vatId"
              maxlength="20"
              spellcheck="false"
              autocomplete="off"
              aria-describedby="partner-new-vat-id-hint"
            />
            <small id="partner-new-vat-id-hint">{{
              t()('partnerVatIdHint')
            }}</small>
          </div>
          <div class="field">
            <label hlmLabel for="partner-new-payment-days">{{
              t()('paymentDays')
            }}</label>
            <hlm-input-group>
              <input
                hlmInputGroupInput
                id="partner-new-payment-days"
                formControlName="paymentDays"
                inputmode="numeric"
                autocomplete="off"
                placeholder="30"
              />
              <hlm-input-group-addon align="inline-end">
                <span hlmInputGroupText>{{ t()('partnerDays') }}</span>
              </hlm-input-group-addon>
            </hlm-input-group>
          </div>
          @if (values().customer) {
            <nabs-cash-discount-fields
              prefix="partner-new-discount"
              [group]="form.controls.terms.controls.cashDiscount"
              [wrong]="cashDiscount() === undefined"
            />
          }
          <div class="pair">
            <div class="field">
              <label hlmLabel for="partner-new-currency">{{
                t()('partnerCurrency')
              }}</label>
              <input
                hlmInput
                id="partner-new-currency"
                formControlName="currency"
                maxlength="3"
                autocomplete="off"
                placeholder="EUR"
              />
            </div>
            <div class="field">
              <label hlmLabel for="partner-new-language">{{
                t()('language')
              }}</label>
              <input
                hlmInput
                id="partner-new-language"
                formControlName="language"
                maxlength="2"
                autocomplete="off"
                placeholder="de"
              />
            </div>
          </div>
          <small>{{ t()('partnerTermsDefaults') }}</small>
        </div>
      </ng-template>
      <ng-template #addressFields let-prefix="prefix">
        <div class="field wide" [formGroup]="addressGroup(prefix)">
          <label hlmLabel [for]="'partner-new-' + prefix + '-street'">{{
            t()('partnerStreet')
          }}</label>
          <input
            hlmInput
            [id]="'partner-new-' + prefix + '-street'"
            formControlName="street"
            maxlength="120"
            autocomplete="off"
          />
        </div>
        <div class="address-line wide" [formGroup]="addressGroup(prefix)">
          <div class="field">
            <label hlmLabel [for]="'partner-new-' + prefix + '-postal'">{{
              t()('partnerPostalCode')
            }}</label>
            <input
              hlmInput
              [id]="'partner-new-' + prefix + '-postal'"
              formControlName="postalCode"
              maxlength="120"
              autocomplete="off"
            />
          </div>
          <div class="field">
            <label hlmLabel [for]="'partner-new-' + prefix + '-city'">{{
              t()('partnerCity')
            }}</label>
            <input
              hlmInput
              [id]="'partner-new-' + prefix + '-city'"
              formControlName="city"
              maxlength="120"
              autocomplete="off"
            />
          </div>
          <div class="field">
            <label hlmLabel [for]="'partner-new-' + prefix + '-country'">{{
              t()('partnerCountry')
            }}</label>
            <input
              hlmInput
              [id]="'partner-new-' + prefix + '-country'"
              formControlName="country"
              maxlength="2"
              autocomplete="off"
            />
          </div>
        </div>
      </ng-template>

      @if (compact()) {
        <div class="fields">
          <ng-container [ngTemplateOutlet]="basicsPart" />
        </div>
        <div hlmCollapsible [(expanded)]="more">
          <button
            hlmBtn
            hlmCollapsibleTrigger
            type="button"
            variant="ghost"
            size="sm"
            class="min-h-(--control)"
          >
            <nabs-action-icon [action]="more() ? 'collapse' : 'expand'" />
            {{ t()('partnerNewMore') }}
          </button>
          <hlm-collapsible-content>
            <div class="stack pt-3">
              <small>{{ t()('partnerNewMoreHint') }}</small>
              <div class="fields">
                <ng-container
                  *ngTemplateOutlet="
                    addressFields;
                    context: { prefix: 'billing' }
                  "
                />
                <ng-container [ngTemplateOutlet]="deliveryPart" />
              </div>
              <ng-container [ngTemplateOutlet]="termsPart" />
            </div>
          </hlm-collapsible-content>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <button hlmBtn type="submit" [disabled]="busy()">
            <nabs-action-icon action="save" />
            {{
              t()(
                role() === 'supplier'
                  ? 'partnerNewSupplierCreate'
                  : 'partnerNewCustomerCreate'
              )
            }}
          </button>
          <button
            hlmBtn
            type="button"
            variant="outline"
            [disabled]="busy()"
            (click)="cancelled.emit()"
          >
            <nabs-action-icon action="cancel" />
            {{ t()('cancel') }}
          </button>
          <nabs-feedback
            [tone]="busy() ? 'neutral' : 'error'"
            [message]="status() ? t()(status()!) : ''"
          />
        </div>
      } @else {
        <div class="main-column">
          <section hlmCard aria-labelledby="partner-new-basics">
            <div hlmCardHeader>
              <h2 hlmCardTitle id="partner-new-basics">
                {{ t()('partnerNewBasics') }}
              </h2>
            </div>
            <div hlmCardContent class="fields">
              <ng-container [ngTemplateOutlet]="basicsPart" />
              <div
                class="field"
                role="group"
                aria-labelledby="partner-new-role"
                [attr.aria-describedby]="
                  noRole() ? 'partner-new-role-missing' : null
                "
              >
                <span hlmLabel id="partner-new-role">{{
                  t()('partnerRole')
                }}</span>
                <div class="choices">
                  <label hlmLabel class="choice leading-normal"
                    ><hlm-checkbox formControlName="customer" />
                    {{ t()('customer') }}</label
                  >
                  <label hlmLabel class="choice leading-normal"
                    ><hlm-checkbox formControlName="supplier" />
                    {{ t()('supplier') }}</label
                  >
                </div>
                @if (noRole()) {
                  <small id="partner-new-role-missing" class="error">{{
                    t()('partnerNewRoleMissing')
                  }}</small>
                } @else {
                  <small>{{ t()('partnerRoleMeaning') }}</small>
                }
              </div>
            </div>
          </section>
          <section hlmCard aria-labelledby="partner-new-address">
            <div hlmCardHeader class="card-head">
              <h2 hlmCardTitle id="partner-new-address">
                {{ t()('partnerBilling') }}
              </h2>
              <small>{{ t()('partnerNewAddressHint') }}</small>
            </div>
            <div hlmCardContent class="fields">
              <ng-container
                *ngTemplateOutlet="
                  addressFields;
                  context: { prefix: 'billing' }
                "
              />
            </div>
          </section>
          <section hlmCard aria-labelledby="partner-new-delivery">
            <div hlmCardHeader>
              <h2 hlmCardTitle id="partner-new-delivery">
                {{ t()('deliveryAddress') }}
              </h2>
            </div>
            <div hlmCardContent class="fields">
              <ng-container [ngTemplateOutlet]="deliveryPart" />
            </div>
          </section>
        </div>
        <div class="side-column">
          <section hlmCard aria-labelledby="partner-new-terms">
            <div hlmCardHeader>
              <h2 hlmCardTitle id="partner-new-terms">
                {{ t()('partnerTerms') }}
              </h2>
            </div>
            <div hlmCardContent>
              <ng-container [ngTemplateOutlet]="termsPart" />
            </div>
          </section>
        </div>
        <nabs-new-actions
          class="action-bar"
          icon="save"
          [label]="t()('partnerNewCreate')"
          [busy]="busy()"
          [message]="status() ? t()(status()!) : ''"
          [withNext]="true"
          [(andNext)]="andNext"
          [cancelRoute]="partnersRoute"
          [cancelQuery]="catalogQuery()"
        >
          @if (loopback && status() === 'partnerWriteDenied') {
            <a routerLink="/local-access">{{ t()('access') }}</a>
          }
        </nabs-new-actions>
      }
    </form>
  `,
  styleUrl: './record-new.css',
})
export class PartnerForm {
  /** In a dialog beside other work: name and number, the rest on demand. */
  readonly compact = input(false);
  /** The role the partner is created for. */
  readonly role = input<PartnerRole | ''>('');
  readonly name = input('');
  readonly draft = input<Extract<ProposalDraft, { kind: 'partner' }> | null>(
    null,
  );
  readonly created = output<{ partner: PartnerRecord; next: boolean }>();
  /** A similar partner is the one that was meant. */
  readonly existing = output<PartnerReference>();
  readonly cancelled = output<void>();
  readonly loopback = isLoopback();
  private readonly preferences = inject(Preferences);
  readonly t = this.preferences.t;
  protected readonly partnersRoute = partnersRoute;
  readonly status = signal<Message | null>(null);
  readonly busy = signal(false);
  protected readonly more = signal(false);
  protected codeTyped = false;
  protected readonly andNext = signal(false);
  private readonly api = inject(ArticleApi);
  private readonly controller = new AbortController();
  private readonly nameField = viewChild<ElementRef<HTMLInputElement>>('name');
  private readonly codeField = viewChild<ElementRef<HTMLInputElement>>('code');

  readonly form = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(120)],
    }),
    code: new FormControl('', {
      nonNullable: true,
      validators: [
        Validators.required,
        Validators.pattern(/^[A-Za-z0-9-]{1,32}$/),
      ],
    }),
    customer: new FormControl(true, { nonNullable: true }),
    supplier: new FormControl(false, { nonNullable: true }),
    billing: address(),
    deliverySame: new FormControl(true, { nonNullable: true }),
    delivery: address(),
    terms: new FormGroup({
      contact: text(),
      paymentDays: text(),
      currency: text(),
      language: text(),
      vatId: text(),
      cashDiscount: cashDiscountGroup(),
    }),
  });
  private readonly changes = toSignal(this.form.valueChanges);
  protected readonly values = computed(() => {
    this.changes();
    return this.form.getRawValue();
  });
  /** Undefined while it cannot be one; Master Data's term is 30 days. */
  protected readonly cashDiscount = computed(() => {
    const { customer, terms } = this.values();
    const days = terms.paymentDays.trim();
    return customer
      ? typedCashDiscount(
          terms.cashDiscount,
          days ? Number(days) : 30,
          this.preferences.german(),
        )
      : null;
  });
  private readonly tried = signal(false);
  protected readonly noRole = computed(() => {
    const { customer, supplier } = this.values();
    return this.tried() && !customer && !supplier;
  });
  protected readonly scopeQuery = computed(() =>
    recordScopeQuery(this.api.grant()),
  );
  protected readonly catalogQuery = computed(() =>
    partnerCatalogQuery(this.api.grant(), this.role() || null),
  );

  /** Partners with a similar name, read while typing. */
  protected readonly similar = signal<PartnerReference[]>([]);
  private readonly typedName = toSignal(
    this.form.controls.name.valueChanges.pipe(debounceTime(350)),
    { initialValue: '' },
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => this.controller.abort());
    // The number follows the name until the person types one.
    this.form.controls.name.valueChanges.subscribe((name) => {
      if (!this.codeTyped)
        this.form.controls.code.setValue(suggestedPartnerCode(name));
    });
    effect((onCleanup) => {
      const name = this.typedName().trim();
      const grant = this.api.grant();
      if (
        name.length < 3 ||
        !grant?.permissions.includes('master-data.partner.read')
      ) {
        this.similar.set([]);
        return;
      }
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      const headers = untracked(() => this.api.requestHeaders());
      void Promise.all(
        (['customer', 'supplier'] as const).map((role) =>
          searchPartners(headers, controller.signal, role, name),
        ),
      ).then((results) => {
        if (controller.signal.aborted) return;
        const found = new Map<string, PartnerReference>();
        for (const result of results)
          if (result.kind === 'ready')
            for (const item of result.items) found.set(item.id, item);
        this.similar.set([...found.values()].slice(0, 3));
      });
    });
    // What is known before: the role, a typed name or the assistant's draft.
    effect(() => {
      const draft = this.draft();
      const role = this.role();
      const name = this.name();
      untracked(() => {
        if (draft) {
          this.codeTyped = true;
          this.form.patchValue({
            name: draft.name,
            code: draft.code,
            customer: draft.roles.includes('customer'),
            supplier: draft.roles.includes('supplier'),
          });
          return;
        }
        this.form.patchValue({
          customer: role !== 'supplier',
          supplier: role === 'supplier',
          ...(name ? { name } : {}),
        });
      });
    });
  }

  protected addressGroup(prefix: 'billing' | 'delivery') {
    return this.form.controls[prefix];
  }

  dirty() {
    return this.form.dirty;
  }

  /** Address and terms to save with the partner; null for none, or why
   * they cannot be saved. */
  private profile(): NewPartnerProfile | null | Message {
    const value = this.form.getRawValue();
    const filled = (text: string) => text.trim() || null;
    const toAddress = (group: typeof value.billing) => ({
      street: group.street.trim(),
      postal_code: group.postalCode.trim(),
      city: group.city.trim(),
      country: group.country.trim().toUpperCase(),
    });
    const complete = (group: ReturnType<typeof toAddress>) =>
      Object.values(group).every((text) => text);
    const billing = toAddress(value.billing);
    const delivery = value.deliverySame ? billing : toAddress(value.delivery);
    const { contact, paymentDays, currency, language, vatId } = value.terms;
    const anyAddress =
      !!(billing.street || billing.postal_code || billing.city) ||
      (!value.deliverySame &&
        !!(delivery.street || delivery.postal_code || delivery.city));
    const cashDiscount = this.cashDiscount();
    const anyTerm =
      cashDiscount !== null ||
      [contact, paymentDays, currency, language, vatId].some(filled);
    if (!anyAddress && !anyTerm) return null;
    // Master Data keeps terms only with both addresses.
    if (!complete(billing)) return 'partnerBillingIncomplete';
    if (!complete(delivery)) return 'partnerDeliveryIncomplete';
    if (![billing, delivery].every(({ country }) => /^[A-Z]{2}$/.test(country)))
      return 'partnerCountryInvalid';
    const wrong = wrongPartnerTerm(value.terms);
    if (wrong) return wrong;
    if (cashDiscount === undefined) return 'cashDiscountInvalid';
    const days = filled(paymentDays);
    const code = filled(currency)?.toUpperCase() ?? null;
    const lang = filled(language)?.toLowerCase() ?? null;
    const taxId = plainVatId(vatId);
    return {
      address: billing,
      delivery_address: delivery,
      ...(filled(contact) ? { contact: contact.trim() } : {}),
      ...(days !== null ? { payment_days: Number(days) } : {}),
      ...(code ? { currency: code } : {}),
      ...(lang ? { language: lang } : {}),
      ...(taxId ? { vat_id: taxId } : {}),
      ...(cashDiscount ? { cash_discount: cashDiscount } : {}),
    };
  }

  async save() {
    if (this.busy()) return;
    this.tried.set(true);
    const { name, code, customer, supplier } = this.form.getRawValue();
    const roles: PartnerRole[] = [];
    if (customer) roles.push('customer');
    if (supplier) roles.push('supplier');
    if (this.form.invalid || blank(name) || !roles.length) {
      this.status.set(
        !roles.length
          ? 'partnerNewRoleMissing'
          : onlyMissing(this.form, ...(blank(name) ? [name] : []))
            ? null
            : 'partnerCreateInvalid',
      );
      (blank(name) || this.form.controls.name.invalid
        ? this.nameField()
        : this.codeField()
      )?.nativeElement.focus();
      return;
    }
    const profile = this.profile();
    if (typeof profile === 'string') {
      this.status.set(profile);
      return;
    }
    const grant = this.api.grant();
    if (
      !grant?.permissions.includes(partnerRegister) ||
      !this.api.credentialStillCurrent()
    ) {
      this.status.set('partnerWriteDenied');
      return;
    }
    const context = this.api.scopedContext();
    this.status.set('busy');
    this.busy.set(true);
    const result = await registerPartner(
      {
        code: code.trim().toUpperCase(),
        name: name.trim(),
        roles,
        ...(profile ? { profile } : {}),
      },
      this.api.requestHeaders(),
      this.controller.signal,
    );
    this.busy.set(false);
    if (context !== this.api.scopedContext()) return;
    if (result.kind !== 'created') {
      const failure: Record<typeof result.kind, Message> = {
        conflict: 'partnerCodeConflict',
        invalid: 'partnerEditInvalid',
        denied: 'partnerWriteDenied',
        unsupported: 'partnerWriteUnsupported',
        uncertain: 'partnerCreateUncertain',
      };
      this.status.set(failure[result.kind]);
      if (result.kind === 'conflict')
        requestAnimationFrame(() => this.codeField()?.nativeElement.focus());
      return;
    }
    this.status.set(null);
    this.form.markAsPristine();
    this.created.emit({ partner: result.partner, next: this.andNext() });
  }

  focusName() {
    this.nameField()?.nativeElement.focus();
  }
}
