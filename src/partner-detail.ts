import { HlmLabel } from '@spartan-ng/helm/label';
import { HlmInput } from '@spartan-ng/helm/input';
import { HlmCheckbox } from '@spartan-ng/helm/checkbox';
import { AssistantPanel } from './assistant-panel';
import { ActionIcon } from './action-icon';
import { blank, onlyMissing, RequiredFields } from './required-fields';
import { ActionGroup } from './action-group';
import { WorkspaceRecords } from './workspace-records';
import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { HlmButton } from '@spartan-ng/helm/button';
import {
  LucideBuilding2,
  LucideFiles,
  LucideHandshake,
  LucideMapPin,
  LucideShoppingCart,
} from '@lucide/angular';
import { ArticleApi, isArticleId } from './article-api';
import { BusinessDocuments } from './business-documents';
import { documentReadGrant } from './documents-api';
import type { Message } from './messages';
import {
  assignPartnerRole,
  partnerAddressesWrite,
  partnerDetailsWrite,
  partnerRead,
  partnerRolesAssign,
  partnersRoute,
  readPartner,
  setPartnerAddresses,
  updatePartnerDetails,
  validAddress,
  plainVatId,
  wrongPartnerTerm,
  type Address,
  type Addresses,
  type PartnerDetailResult,
  type PartnerWriteFailure,
  type PartnerProfile,
  type PartnerTermsEdit,
  type PartnerRecord,
  type PartnerRole,
} from './partner-api';
import { PartnerMerged } from './partner-merged';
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
import { Preferences } from './preferences';
import {
  partnerCatalogQuery,
  partnerRoleParam,
  recordLinkScope,
  recordScopeStatus,
} from './record-links';
import { PartnerTabs, partnerFileTitle } from './partner-tabs';
import { PartnerRelated } from './partner-related';
import { FactGrid, RecordLayout } from './record-layout';
import { TaskNavigator, type WorkTask } from './task-navigator';
import { Feedback, PageHeading, StatusLabel, type Crumb } from './ui';
import { mailAddress } from './mail-api';
import { PartnerContacts } from './partner-contacts';
import { PartnerMail } from './partner-mail';
import { Values } from './values';
import { DocumentTitle } from './document-title';
import { RecordTags } from './record-tags';

const roles: readonly PartnerRole[] = ['customer', 'supplier'];

const normalAddress = (address: Address): Address => ({
  street: address.street.trim(),
  postalCode: address.postalCode.trim(),
  city: address.city.trim(),
  country: address.country.trim().toUpperCase(),
});

function sameAddress(left: Address, right: Address): boolean {
  const a = normalAddress(left);
  const b = normalAddress(right);
  return (
    a.street === b.street &&
    a.postalCode === b.postalCode &&
    a.city === b.city &&
    a.country === b.country
  );
}

const addressGroup = () =>
  new FormGroup({
    street: new FormControl('', { nonNullable: true }),
    postalCode: new FormControl('', { nonNullable: true }),
    city: new FormControl('', { nonNullable: true }),
    country: new FormControl('', { nonNullable: true }),
  });

function sameProfile(
  actual: PartnerProfile | null | undefined,
  expected: PartnerTermsEdit,
): boolean {
  return (
    actual?.contact === expected.contact &&
    actual.currency === expected.currency &&
    actual.language === expected.language &&
    actual.paymentDays === expected.paymentDays &&
    actual.vatId === expected.vatId &&
    sameCashDiscount(actual.cashDiscount, expected.cashDiscount)
  );
}

/** What was left empty has the company default, whatever that is. */
function savedProfile(
  actual: PartnerProfile | null | undefined,
  expected: PartnerTermsEdit,
): boolean {
  return (
    !!actual &&
    sameProfile(actual, {
      contact: expected.contact,
      currency: expected.currency ?? actual.currency,
      language: expected.language ?? actual.language,
      paymentDays: expected.paymentDays ?? actual.paymentDays,
      vatId: expected.vatId,
      cashDiscount: expected.cashDiscount,
    })
  );
}

@Component({
  imports: [
    CashDiscountFields,
    HlmLabel,
    HlmInput,
    HlmCheckbox,
    RecordTags,
    RequiredFields,
    ActionIcon,
    ActionGroup,
    PartnerContacts,
    PartnerMail,
    BusinessDocuments,
    FactGrid,
    Feedback,
    PageHeading,
    PartnerRelated,
    RecordLayout,
    PartnerMerged,
    PartnerTabs,
    StatusLabel,
    TaskNavigator,
    ReactiveFormsModule,
    HlmButton,
  ],
  template: `
    <nabs-page-heading
      [forceTitle]="true"
      [title]="partner()?.name ?? t()('partnerDetail')"
      [subtitle]="subtitle()"
      [crumbs]="crumbs()"
    >
    </nabs-page-heading>
    @if (partner(); as row) {
      <nabs-partner-tabs
        [partner]="row.id"
        current="master-data"
        [queryParams]="tabQuery()"
      />
    }
    @if (message(); as status) {
      <nabs-feedback [message]="t()(status)" />
      @if (status === 'recordScopeSelect' && scopeLabel(); as label) {
        <p>{{ label }}</p>
      }
      @if (status === 'partnerUnavailable') {
        <button
          hlmBtn
          variant="outline"
          type="button"
          (click)="reload.update((value) => value + 1)"
        >
          <nabs-action-icon action="retry" />
          {{ t()('partnerReload') }}
        </button>
      }
    }
    @let writeStatus = writeMessage();
    @if (partner() || writeStatus) {
      <nabs-feedback [message]="writeStatus ? t()(writeStatus) : ''" />
    }
    @if (partner()?.mergedInto; as into) {
      <nabs-partner-merged [into]="into" />
    }
    @if (partner(); as row) {
      <nabs-record-layout>
        <nabs-task-navigator
          aside
          id="partner-tasks"
          [label]="t()('recordTasks')"
          [tasks]="tasks()"
        />
        <nabs-fact-grid>
          <section
            class="card"
            id="partner-facts"
            aria-labelledby="partner-facts-heading"
          >
            <h2 id="partner-facts-heading">{{ t()('partnerFacts') }}</h2>
            <dl class="entity-details">
              <dt>{{ t()('partnerCode') }}</dt>
              <dd>
                <bdi class="reference">{{ row.code }}</bdi>
              </dd>
              <dt>{{ t()('partnerRole') }}</dt>
              <dd class="roles">
                @for (role of row.roles; track role) {
                  <nabs-status-label tone="success">{{
                    t()(role)
                  }}</nabs-status-label>
                } @empty {
                  {{ t()('partnerNoRole') }}
                }
              </dd>
              <dt>{{ t()('tags') }}</dt>
              <dd>
                <nabs-record-tags
                  kind="partner"
                  [id]="row.id"
                  [tags]="row.tags ?? []"
                />
              </dd>
            </dl>
            @if (confirmRole(); as role) {
              <div class="confirm" role="group" aria-labelledby="role-confirm">
                <p id="role-confirm">
                  {{
                    t()(
                      role === 'customer'
                        ? 'partnerAssignCustomerConfirm'
                        : 'partnerAssignSupplierConfirm'
                    )
                  }}
                </p>
                <div class="actions">
                  <button
                    hlmBtn
                    #confirmButton
                    type="button"
                    [disabled]="saving()"
                    (click)="assign(row, role)"
                  >
                    <nabs-action-icon action="confirm" />
                    {{ t()('partnerAssignConfirm') }}
                  </button>
                  <button
                    hlmBtn
                    variant="outline"
                    type="button"
                    [disabled]="saving()"
                    (click)="confirmRole.set(null)"
                  >
                    <nabs-action-icon action="cancel" />
                    {{ t()('cancel') }}
                  </button>
                </div>
              </div>
            } @else if (!editing()) {
              <nabs-action-group>
                @if (canEdit()) {
                  <button hlmBtn #editButton type="button" (click)="edit(row)">
                    <nabs-action-icon action="edit" />
                    {{ t()('partnerEdit') }}
                  </button>
                }
                @if (missingRoles().length) {
                  <ng-template #more>
                    @for (role of missingRoles(); track role) {
                      <button
                        hlmBtn
                        variant="outline"
                        type="button"
                        [disabled]="saving()"
                        (click)="openConfirm(role)"
                      >
                        <nabs-action-icon action="create" />
                        {{
                          t()(
                            role === 'customer'
                              ? 'partnerAssignCustomer'
                              : 'partnerAssignSupplier'
                          )
                        }}
                      </button>
                    }
                  </ng-template>
                }
              </nabs-action-group>
            }
            @if (editing()) {
              <form [formGroup]="form" (ngSubmit)="save(row)">
                <div class="fields">
                  <div class="field wide">
                    <label hlmLabel for="edit-partner-name">{{
                      t()('name')
                    }}</label>
                    <input
                      hlmInput
                      #editName
                      id="edit-partner-name"
                      formControlName="name"
                      required
                    />
                  </div>
                  @if (row.profile || row.addresses) {
                    <div class="field">
                      <label hlmLabel for="edit-partner-currency">{{
                        t()('partnerCurrency')
                      }}</label>
                      <input
                        hlmInput
                        id="edit-partner-currency"
                        formControlName="currency"
                        maxlength="3"
                        placeholder="EUR"
                      />
                    </div>
                    <div class="field">
                      <label hlmLabel for="edit-partner-language">{{
                        t()('language')
                      }}</label>
                      <input
                        hlmInput
                        id="edit-partner-language"
                        formControlName="language"
                        maxlength="2"
                      />
                    </div>
                    <div class="field">
                      <label hlmLabel for="edit-partner-payment">{{
                        t()('paymentDays')
                      }}</label>
                      <input
                        hlmInput
                        id="edit-partner-payment"
                        type="number"
                        formControlName="paymentDays"
                        min="0"
                        max="365"
                        step="1"
                        placeholder="30"
                      />
                    </div>
                    @if (forCustomers(row)) {
                      <nabs-cash-discount-fields
                        class="wide"
                        prefix="edit-partner-discount"
                        [group]="form.controls.cashDiscount"
                        [wrong]="cashDiscount() === undefined"
                      />
                    }
                    <div class="field">
                      <label hlmLabel for="edit-partner-vat-id">{{
                        t()('partnerVatId')
                      }}</label>
                      <input
                        hlmInput
                        id="edit-partner-vat-id"
                        formControlName="vatId"
                        maxlength="20"
                        spellcheck="false"
                        autocomplete="off"
                        aria-describedby="edit-partner-vat-id-hint"
                      />
                      <small id="edit-partner-vat-id-hint">{{
                        t()('partnerVatIdHint')
                      }}</small>
                    </div>
                    <small class="wide">{{
                      t()('partnerTermsDefaults')
                    }}</small>
                  }
                </div>
                <div class="actions">
                  <button hlmBtn type="submit" [disabled]="saving()">
                    <nabs-action-icon action="save" />
                    {{ t()('partnerSave') }}
                  </button>
                  <button
                    hlmBtn
                    variant="outline"
                    type="button"
                    [disabled]="saving()"
                    (click)="closeEditor()"
                  >
                    <nabs-action-icon action="cancel" />
                    {{ t()('cancel') }}
                  </button>
                </div>
              </form>
            }
          </section>
          <section
            class="card"
            id="partner-terms"
            aria-labelledby="partner-terms-heading"
          >
            <h2 id="partner-terms-heading">{{ t()('partnerTerms') }}</h2>
            @if (row.profile; as profile) {
              <dl class="entity-details">
                <dt>{{ t()('partnerCurrency') }}</dt>
                <dd>{{ profile.currency }}</dd>
                <dt>{{ t()('language') }}</dt>
                <dd>{{ languageName(profile.language) }}</dd>
                <dt>{{ t()('paymentDays') }}</dt>
                <dd>{{ profile.paymentDays }} {{ t()('partnerDays') }}</dd>
                @if (forCustomers(row)) {
                  <dt>{{ t()('cashDiscount') }}</dt>
                  <dd>{{ cashDiscountTerms(profile.cashDiscount) }}</dd>
                }
                <dt>{{ t()('partnerVatId') }}</dt>
                <dd>{{ profile.vatId ?? t()('partnerVatIdNone') }}</dd>
              </dl>
            } @else {
              <p>{{ t()('partnerProfileMissing') }}</p>
            }
          </section>
          <nabs-partner-contacts [partner]="row" (saved)="refreshed($event)" />
        </nabs-fact-grid>
        @if (row.profile && mailAddress(row.profile.contact); as address) {
          <nabs-partner-mail [address]="address" />
        }
        <section
          class="card"
          id="partner-addresses"
          aria-labelledby="partner-addresses-heading"
        >
          <h2 id="partner-addresses-heading">
            {{ t()('partnerAddresses') }}
          </h2>
          @if (editingAddresses()) {
            <form [formGroup]="addressForm" (ngSubmit)="saveAddresses(row)">
              @for (kind of addressKinds; track kind) {
                @if (kind === 'billing' || !addressForm.value.same) {
                  <fieldset class="fields" [formGroupName]="kind">
                    <legend>
                      {{
                        t()(
                          kind === 'billing'
                            ? 'partnerBilling'
                            : 'deliveryAddress'
                        )
                      }}
                    </legend>
                    <div class="field wide">
                      <label hlmLabel [for]="kind + '-street'">{{
                        t()('partnerStreet')
                      }}</label>
                      <input
                        hlmInput
                        [id]="kind + '-street'"
                        formControlName="street"
                        autocomplete="off"
                        required
                      />
                    </div>
                    <div class="field">
                      <label hlmLabel [for]="kind + '-postal'">{{
                        t()('partnerPostalCode')
                      }}</label>
                      <input
                        hlmInput
                        [id]="kind + '-postal'"
                        formControlName="postalCode"
                        autocomplete="off"
                        required
                      />
                    </div>
                    <div class="field">
                      <label hlmLabel [for]="kind + '-city'">{{
                        t()('partnerCity')
                      }}</label>
                      <input
                        hlmInput
                        [id]="kind + '-city'"
                        formControlName="city"
                        autocomplete="off"
                        required
                      />
                    </div>
                    <div class="field">
                      <label hlmLabel [for]="kind + '-country'">{{
                        t()('partnerCountry')
                      }}</label>
                      <input
                        hlmInput
                        [id]="kind + '-country'"
                        class="country"
                        formControlName="country"
                        maxlength="2"
                        autocomplete="off"
                        required
                      />
                    </div>
                  </fieldset>
                }
                @if (kind === 'billing') {
                  <label hlmLabel class="check leading-normal">
                    <hlm-checkbox formControlName="same" />
                    {{ t()('partnerDeliverySame') }}
                  </label>
                }
              }
              <div class="actions">
                <button hlmBtn type="submit" [disabled]="saving()">
                  <nabs-action-icon action="save" />
                  {{ t()('partnerAddressesSave') }}
                </button>
                <button
                  hlmBtn
                  variant="outline"
                  type="button"
                  [disabled]="saving()"
                  (click)="closeAddresses()"
                >
                  <nabs-action-icon action="cancel" />
                  {{ t()('cancel') }}
                </button>
              </div>
            </form>
          } @else {
            @if (row.addresses; as addresses) {
              <div class="addresses">
                <div>
                  <h3>{{ t()('partnerBilling') }}</h3>
                  <address>
                    {{ addresses.billing.street }}<br />{{
                      addresses.billing.postalCode
                    }}
                    {{ addresses.billing.city }}<br />{{
                      countryName(addresses.billing.country)
                    }}
                  </address>
                </div>
                <div>
                  <h3>{{ t()('deliveryAddress') }}</h3>
                  @if (sameAddress(addresses.billing, addresses.delivery)) {
                    <p>{{ t()('partnerDeliverySame') }}</p>
                  } @else {
                    <address>
                      {{ addresses.delivery.street }}<br />{{
                        addresses.delivery.postalCode
                      }}
                      {{ addresses.delivery.city }}<br />{{
                        countryName(addresses.delivery.country)
                      }}
                    </address>
                  }
                </div>
              </div>
            } @else {
              <p>{{ t()('partnerAddressesMissing') }}</p>
            }
            @if (canEditAddresses() && !editing() && !confirmRole()) {
              <button
                hlmBtn
                variant="outline"
                #addressButton
                type="button"
                [disabled]="saving()"
                (click)="editAddresses(row)"
              >
                <nabs-action-icon action="edit" />
                {{
                  t()(
                    row.addresses
                      ? 'partnerAddressesEdit'
                      : 'partnerAddressesAdd'
                  )
                }}
              </button>
            }
          }
        </section>
        <nabs-partner-related id="partner-related" [partner]="row" />
        @if (canReadDocuments()) {
          <nabs-business-documents
            id="partner-documents"
            kind="partner"
            [entityId]="row.id"
            [scope]="documentScope()"
          />
        }
      </nabs-record-layout>
    }
  `,
  styleUrl: './record-new.css',
  styles: `
    dd {
      overflow-wrap: anywhere;
    }
    .roles {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
    }
    .reference {
      white-space: nowrap;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
      margin-block-start: var(--space-3);
    }
    .confirm {
      margin-block-start: var(--space-3);
      padding: var(--space-3);
      border: var(--border-width) solid var(--edge);
      border-radius: var(--radius-sm);
    }
    .confirm p {
      margin: 0;
    }
    .addresses {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
      gap: var(--space-4);
    }
    h3 {
      margin: 0 0 var(--space-1);
      font-size: 1rem;
    }
    address {
      font-style: normal;
      overflow-wrap: anywhere;
    }
    .addresses p {
      margin: 0;
      color: var(--muted);
    }
    form {
      margin-block-start: var(--space-3);
    }
    fieldset {
      margin-block: var(--space-3);
    }
    legend {
      margin-block-end: var(--space-2);
      font-size: 0.875rem;
    }
    input.country {
      text-transform: uppercase;
    }
    .check {
      display: flex;
      align-items: center;
      gap: var(--space-2);
    }
  `,
})
export class PartnerDetail {
  private readonly api = inject(ArticleApi);
  protected readonly mailAddress = mailAddress;
  // Documents check the owner read again; the grant only hides the section.
  protected readonly documentScope = computed(() => this.api.grant());
  protected readonly canReadDocuments = computed(
    () => this.api.grant()?.permissions.includes(documentReadGrant) ?? false,
  );
  private readonly route = inject(ActivatedRoute);
  private readonly injector = inject(Injector);
  private readonly editName =
    viewChild<ElementRef<HTMLInputElement>>('editName');
  private readonly editButton =
    viewChild<ElementRef<HTMLButtonElement>>('editButton');
  private readonly addressButton =
    viewChild<ElementRef<HTMLButtonElement>>('addressButton');
  private readonly confirmButton =
    viewChild<ElementRef<HTMLButtonElement>>('confirmButton');
  private readonly preferences = inject(Preferences);
  protected readonly t = this.preferences.t;
  private readonly format = inject(Values).format;
  protected readonly addressKinds = ['billing', 'delivery'] as const;
  protected readonly sameAddress = sameAddress;
  private readonly params = toSignal(this.route.paramMap, {
    requireSync: true,
  });
  private readonly query = toSignal(this.route.queryParamMap, {
    requireSync: true,
  });
  private readonly id = computed(() => this.params().get('id') ?? '');
  private readonly scope = computed(() => recordLinkScope(this.query()));
  protected readonly reload = signal(0);
  protected readonly crumbs = computed<readonly Crumb[]>(() => {
    const scope = this.scope();
    return [
      {
        label: 'partners',
        route: partnersRoute,
        queryParams:
          scope && scope !== 'invalid'
            ? partnerCatalogQuery(scope, partnerRoleParam(this.query()))
            : undefined,
      },
    ];
  });
  protected readonly subtitle = computed(() => {
    const partner = this.partner();
    return partner
      ? this.t()(partnerFileTitle(partner.roles)).replace(
          '{code}',
          partner.code,
        )
      : undefined;
  });
  protected readonly tabQuery = computed(() =>
    partnerCatalogQuery(
      this.api.grant() ?? undefined,
      partnerRoleParam(this.query()),
    ),
  );
  protected readonly scopeLabel = computed(() => {
    const scope = this.scope();
    return scope && scope !== 'invalid' ? this.api.scopeLabel(scope) : null;
  });
  private readonly accessError = computed<Message | null>(() => {
    if (!isArticleId(this.id())) return 'invalidId';
    if (!this.api.freshCredential()) return 'partnerSignInRequired';
    return (
      recordScopeStatus(
        this.scope(),
        this.api.grant(),
        this.api.grants(),
        partnerRead,
      ) ?? (this.api.canReadPartners() ? null : 'partnerGrantRequired')
    );
  });
  private readonly request = computed(() =>
    this.accessError()
      ? null
      : {
          id: this.id(),
          context: this.api.scopedContext(),
          attempt: this.reload(),
        },
  );
  private readonly loaded = signal<{
    request: ReturnType<PartnerDetail['request']>;
    result: PartnerDetailResult;
  } | null>(null);
  private readonly result = computed(() => {
    const loaded = this.loaded();
    return loaded && loaded.request === this.request() ? loaded.result : null;
  });
  protected readonly partner = computed(() => {
    const result = this.result();
    return result?.kind === 'ready' ? result.partner : null;
  });
  protected readonly canEdit = computed(
    () => this.api.grant()?.permissions.includes(partnerDetailsWrite) ?? false,
  );
  protected readonly canEditAddresses = computed(
    () =>
      this.api.grant()?.permissions.includes(partnerAddressesWrite) ?? false,
  );
  protected readonly missingRoles = computed(() => {
    const partner = this.partner();
    const granted =
      this.api.grant()?.permissions.includes(partnerRolesAssign) ?? false;
    return partner && granted
      ? roles.filter((role) => !partner.roles.includes(role))
      : [];
  });
  protected readonly editing = linkedSignal(() => {
    this.request();
    return false;
  });
  protected readonly editingAddresses = linkedSignal(() => {
    this.request();
    return false;
  });
  protected readonly confirmRole = linkedSignal((): PartnerRole | null => {
    this.request();
    return null;
  });
  protected readonly addressForm = new FormGroup({
    billing: addressGroup(),
    delivery: addressGroup(),
    same: new FormControl(true, { nonNullable: true }),
  });
  protected readonly tasks = computed(() => {
    const t = this.t();
    const partner = this.partner();
    if (!partner) return [];
    const tasks: WorkTask[] = [
      {
        id: 'partner',
        label: t('taskPartner'),
        icon: LucideBuilding2,
        fragment: 'partner-facts',
        state: 'done',
      },
      {
        id: 'terms',
        label: t('taskTerms'),
        icon: LucideHandshake,
        fragment: 'partner-terms',
        state: partner.profile ? 'done' : 'optional',
      },
      {
        id: 'addresses',
        label: t('taskAddresses'),
        icon: LucideMapPin,
        fragment: 'partner-addresses',
        state: partner.addresses
          ? 'done'
          : this.canEditAddresses()
            ? 'open'
            : 'optional',
      },
      {
        id: 'related',
        label: t('taskRelated'),
        icon: LucideShoppingCart,
        fragment: 'partner-related',
        state: 'optional',
      },
    ];
    if (this.canReadDocuments())
      tasks.push({
        id: 'documents',
        label: t('taskDocuments'),
        icon: LucideFiles,
        fragment: 'partner-documents',
        state: 'optional',
      });
    return tasks;
  });
  private readonly displayNames = computed(() => {
    const locale = this.preferences.locale();
    const make = (type: 'language' | 'region') => {
      try {
        return new Intl.DisplayNames([locale], { type, fallback: 'code' });
      } catch {
        return null;
      }
    };
    return { language: make('language'), region: make('region') };
  });
  protected readonly saving = linkedSignal(() => {
    this.request();
    return false;
  });
  protected readonly writeMessage = linkedSignal((): Message | null => {
    this.request();
    return null;
  });
  protected readonly form = new FormGroup({
    name: new FormControl('', { nonNullable: true }),
    currency: new FormControl('', { nonNullable: true }),
    language: new FormControl('', { nonNullable: true }),
    paymentDays: new FormControl<number | null>(null),
    vatId: new FormControl('', { nonNullable: true }),
    cashDiscount: cashDiscountGroup(),
  });
  private readonly formChanges = toSignal(this.form.valueChanges);
  /** Undefined while it cannot be one; Master Data's term is 30 days. */
  protected readonly cashDiscount = computed(() => {
    this.formChanges();
    const { cashDiscount, paymentDays } = this.form.getRawValue();
    return typedCashDiscount(
      cashDiscount,
      paymentDays ?? 30,
      this.preferences.german(),
    );
  });
  protected forCustomers({ roles, profile }: PartnerRecord) {
    return roles.includes('customer') || !!profile?.cashDiscount;
  }
  protected cashDiscountTerms(discount: CashDiscount | null) {
    return discount
      ? this.t()('cashDiscountTerms')
          .replace('{percent}', this.format().percent(discount.percent))
          .replace('{days}', String(discount.days))
      : this.t()('cashDiscountNone');
  }
  private readonly lifetime = new AbortController();
  protected readonly message = computed<Message | null>(() => {
    const error = this.accessError();
    if (error) return error;
    switch (this.result()?.kind) {
      case 'ready':
        return null;
      case 'denied':
        return 'partnerGrantRequired';
      case 'missing':
        return 'partnerNotFound';
      case 'failed':
        return 'partnerUnavailable';
      default:
        return 'busy';
    }
  });

  constructor() {
    inject(AssistantPanel).about(() => {
      const partner = this.partner();
      return partner
        ? { kind: 'partner', code: partner.code, name: partner.name }
        : null;
    });
    inject(DocumentTitle).record(() => this.partner()?.name);
    inject(WorkspaceRecords).watch(() => {
      const partner = this.partner();
      return partner
        ? {
            area: 'partners',
            route: [partnersRoute, partner.id],
            label: partner.name,
          }
        : null;
    });
    inject(DestroyRef).onDestroy(() => this.lifetime.abort());
    effect((onCleanup) => {
      const request = this.request();
      this.loaded.set(null);
      if (!request || !this.api.credentialStillCurrent()) return;
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      void readPartner(
        this.api.requestHeaders(),
        controller.signal,
        request.id,
      ).then((result) => {
        if (
          !controller.signal.aborted &&
          this.request() === request &&
          this.api.credentialStillCurrent()
        )
          this.loaded.set({ request, result });
      });
    });
  }

  protected edit(partner: PartnerRecord) {
    this.form.reset({
      name: partner.name,
      ...partner.profile,
      vatId: partner.profile?.vatId ?? '',
      cashDiscount: shownCashDiscount(
        partner.profile?.cashDiscount,
        this.preferences.german(),
      ),
    });
    this.writeMessage.set(null);
    this.editing.set(true);
    afterNextRender(() => this.editName()?.nativeElement.focus(), {
      injector: this.injector,
    });
  }

  /** The contacts were changed, or somebody else changed the partner. */
  protected refreshed(partner: PartnerRecord) {
    const request = this.request();
    if (request)
      this.loaded.set({ request, result: { kind: 'ready', partner } });
  }

  protected closeEditor() {
    this.editing.set(false);
    afterNextRender(() => this.editButton()?.nativeElement.focus(), {
      injector: this.injector,
    });
  }

  protected async save(partner: PartnerRecord) {
    const request = this.request();
    if (
      !request ||
      this.partner() !== partner ||
      !this.editing() ||
      this.saving() ||
      !this.canEdit() ||
      !this.api.credentialStillCurrent()
    )
      return;
    const { name, currency, language, paymentDays, vatId } =
      this.form.getRawValue();
    if (this.form.invalid) {
      // Empty required fields are marked and counted by the form.
      this.writeMessage.set(
        onlyMissing(this.form) ? null : 'partnerPaymentDaysInvalid',
      );
      return;
    }
    const wrong = wrongPartnerTerm({
      paymentDays: `${paymentDays ?? ''}`,
      currency,
      language,
      vatId,
    });
    const cashDiscount = this.cashDiscount();
    if (wrong || cashDiscount === undefined) {
      this.writeMessage.set(wrong ?? 'cashDiscountInvalid');
      return;
    }
    // Empty terms are left out; Master Data then applies the company default.
    const filled = (value: string) => value.trim() || null;
    const terms: PartnerTermsEdit = {
      // The contacts have their own form; left out, theirs would go.
      contact: partner.profile?.contact ?? null,
      currency: filled(currency)?.toUpperCase() ?? null,
      language: filled(language)?.toLowerCase() ?? null,
      paymentDays: typeof paymentDays === 'number' ? paymentDays : null,
      vatId: plainVatId(vatId),
      cashDiscount,
    };
    const changed = partner.profile
      ? !sameProfile(partner.profile, terms)
      : Object.values(terms).some((value) => value !== null);
    const changes = { name, profile: changed ? terms : null };
    const headers = this.api.requestHeaders();
    const signal = this.lifetime.signal;
    const current = () =>
      !signal.aborted &&
      this.request() === request &&
      this.canEdit() &&
      this.api.credentialStillCurrent();
    this.saving.set(true);
    this.writeMessage.set('busy');
    const outcome = await updatePartnerDetails(
      partner,
      changes,
      headers,
      signal,
    );
    if (!current()) return;
    if (
      outcome.kind === 'denied' ||
      outcome.kind === 'invalid' ||
      outcome.kind === 'unsupported'
    ) {
      this.saving.set(false);
      this.writeMessage.set(
        outcome.kind === 'denied'
          ? 'partnerWriteDenied'
          : outcome.kind === 'invalid'
            ? 'partnerEditInvalid'
            : 'partnerWriteUnsupported',
      );
      return;
    }
    const result = await readPartner(headers, signal, request.id);
    if (!current()) return;
    this.loaded.set({ request, result });
    this.closeEditor();
    this.saving.set(false);
    const saved = result.kind === 'ready' ? result.partner : null;
    const verified =
      outcome.kind === 'acknowledged' &&
      saved?.revision === partner.revision + 1 &&
      saved.code === partner.code &&
      saved.name === changes.name &&
      (!changes.profile || savedProfile(saved.profile, changes.profile));
    this.writeMessage.set(
      verified
        ? 'partnerEditSaved'
        : outcome.kind === 'conflict'
          ? 'partnerEditStale'
          : 'partnerEditUnverified',
    );
  }

  protected languageName(code: string) {
    try {
      return this.displayNames().language?.of(code) ?? code;
    } catch {
      return code;
    }
  }

  protected countryName(code: string) {
    try {
      return this.displayNames().region?.of(code) ?? code;
    } catch {
      return code;
    }
  }

  protected editAddresses(partner: PartnerRecord) {
    const empty = { street: '', postalCode: '', city: '', country: '' };
    const addresses = partner.addresses;
    this.addressForm.reset({
      billing: addresses?.billing ?? empty,
      delivery: addresses?.delivery ?? empty,
      same: addresses
        ? sameAddress(addresses.billing, addresses.delivery)
        : true,
    });
    this.writeMessage.set(null);
    this.editingAddresses.set(true);
    afterNextRender(() => document.getElementById('billing-street')?.focus(), {
      injector: this.injector,
    });
  }

  protected closeAddresses() {
    this.editingAddresses.set(false);
    afterNextRender(() => this.addressButton()?.nativeElement.focus(), {
      injector: this.injector,
    });
  }

  protected async saveAddresses(partner: PartnerRecord) {
    const { billing, delivery, same } = this.addressForm.getRawValue();
    // Empty required fields are marked and counted by the form.
    if (
      [billing, ...(same ? [] : [delivery])].some((address) =>
        Object.values(address).some(blank),
      )
    ) {
      this.writeMessage.set(null);
      return;
    }
    const addresses: Addresses = {
      billing: normalAddress(billing),
      delivery: normalAddress(same ? billing : delivery),
    };
    if (!validAddress(addresses.billing) || !validAddress(addresses.delivery)) {
      this.writeMessage.set('partnerCountryInvalid');
      return;
    }
    await this.write(
      partner,
      () => this.canEditAddresses(),
      (headers, signal) =>
        setPartnerAddresses(partner, addresses, headers, signal),
      (saved) =>
        !!saved.addresses &&
        sameAddress(saved.addresses.billing, addresses.billing) &&
        sameAddress(saved.addresses.delivery, addresses.delivery),
      'partnerAddressesSaved',
      'partnerEditInvalid',
      () => this.closeAddresses(),
    );
  }

  protected openConfirm(role: PartnerRole) {
    this.writeMessage.set(null);
    this.confirmRole.set(role);
    afterNextRender(() => this.confirmButton()?.nativeElement.focus(), {
      injector: this.injector,
    });
  }

  protected async assign(partner: PartnerRecord, role: PartnerRole) {
    await this.write(
      partner,
      () => this.missingRoles().includes(role),
      (headers, signal) => assignPartnerRole(partner, role, headers, signal),
      (saved) => saved.roles.includes(role),
      'partnerRoleAssigned',
      'partnerWriteUnsupported',
      () => {
        this.confirmRole.set(null);
        afterNextRender(() => this.editButton()?.nativeElement.focus(), {
          injector: this.injector,
        });
      },
    );
  }

  // One owner command at the reviewed revision, then a readback that must
  // show exactly one new revision with the intended change.
  private async write(
    partner: PartnerRecord,
    allowed: () => boolean,
    command: (
      headers: Record<string, string>,
      signal: AbortSignal,
    ) => Promise<{ kind: 'acknowledged' } | PartnerWriteFailure>,
    applied: (saved: PartnerRecord) => boolean,
    saved: Message,
    invalid: Message,
    close: () => void,
  ) {
    const request = this.request();
    if (
      !request ||
      this.partner() !== partner ||
      this.saving() ||
      !allowed() ||
      !this.api.credentialStillCurrent()
    )
      return;
    const headers = this.api.requestHeaders();
    const signal = this.lifetime.signal;
    const current = () =>
      !signal.aborted &&
      this.request() === request &&
      this.api.credentialStillCurrent();
    this.saving.set(true);
    this.writeMessage.set('busy');
    const outcome = await command(headers, signal);
    if (!current()) return;
    if (
      outcome.kind === 'denied' ||
      outcome.kind === 'invalid' ||
      outcome.kind === 'unsupported'
    ) {
      this.saving.set(false);
      this.writeMessage.set(
        outcome.kind === 'denied'
          ? 'partnerWriteDenied'
          : outcome.kind === 'invalid'
            ? invalid
            : 'partnerWriteUnsupported',
      );
      return;
    }
    const result = await readPartner(headers, signal, request.id);
    if (!current()) return;
    this.loaded.set({ request, result });
    close();
    this.saving.set(false);
    const record = result.kind === 'ready' ? result.partner : null;
    const verified =
      outcome.kind === 'acknowledged' &&
      record?.revision === partner.revision + 1 &&
      record.code === partner.code &&
      applied(record);
    this.writeMessage.set(
      verified
        ? saved
        : outcome.kind === 'conflict'
          ? 'partnerEditStale'
          : 'partnerEditUnverified',
    );
  }
}
