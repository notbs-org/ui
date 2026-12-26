import { ActionIcon } from './action-icon';
import { blank, onlyMissing, RequiredFields } from './required-fields';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmCheckbox } from '@spartan-ng/helm/checkbox';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmNativeSelectImports } from '@spartan-ng/helm/native-select';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { startWith } from 'rxjs';
import { ArticleApi } from './article-api';
import {
  accent,
  bic,
  companyProfileRead,
  companyProfileWrite,
  country,
  line,
  readCompanyLogo,
  readCompanyProfile,
  saveCompanyProfile,
  validIban,
  vatId,
  type CompanyDetails,
  type CompanyProfile,
  type ProfileRead,
} from './company-profile-api';
import {
  documentGrants,
  publishUpload,
  sha256,
  stageUpload,
  storeUpload,
  type UploadDeclaration,
} from './documents-api';
import { CompanyInvoiceNumbers } from './company-invoice-numbers';
import { CompanyPrices } from './company-prices';
import { countryChoices } from './countries';
import type { Message } from './messages';
import { Preferences } from './preferences';
import { SignInText } from './sign-in-text';
import { Feedback, PageHeading } from './ui';
import { formatInstant } from './values';

type Field =
  | 'legal_name'
  | 'street'
  | 'postal_code'
  | 'city'
  | 'country'
  | 'contact'
  | 'vat_id'
  | 'tax_number'
  | 'register_entry'
  | 'bank_name'
  | 'iban'
  | 'bic'
  | 'footer_text'
  | 'accent_color';

type Loaded = { kind: 'loading' } | ProfileRead;
type Logo =
  | { kind: 'keep' }
  | { kind: 'none' }
  | {
      kind: 'new';
      ref: { document_id: string; version: number };
      name: string;
      url: string;
    };

const logoTypes = ['image/png', 'image/jpeg', 'image/svg+xml'];
const logoLimit = 5 * 1024 * 1024;
const defaultAccent = '#1f6f6b';

const text = () => new FormControl('', { nonNullable: true });

const fieldClass = 'm-0 grid min-w-0 content-start gap-1.5';
const groupClass = 'grid min-w-0 gap-3 @md:grid-cols-2';

// Administration → Company: the letterhead every Sales document prints,
// with a live first-page preview. Master Data checks and stores it; the
// form only mirrors its rules so mistakes show before saving.
@Component({
  selector: 'nabs-company-profile',
  host: { class: 'block @container' },
  imports: [
    RequiredFields,
    ActionIcon,
    CompanyInvoiceNumbers,
    Feedback,
    HlmButtonImports,
    HlmCardImports,
    HlmCheckbox,
    HlmInputImports,
    HlmLabelImports,
    HlmNativeSelectImports,
    HlmTextareaImports,
    PageHeading,
    ReactiveFormsModule,
    SignInText,
  ],
  template: `
    <nabs-page-heading
      [title]="t()('adminLetterhead')"
      [description]="t()('companyProfileIntro')"
    />
    @let state = loaded();
    @switch (state.kind) {
      @case ('loading') {
        <nabs-feedback [message]="t()('companyProfileLoading')" />
      }
      @case ('denied') {
        <nabs-feedback tone="error" [message]="t()('companyProfileDenied')" />
      }
      @case ('unavailable') {
        <nabs-feedback
          tone="error"
          [message]="t()('companyProfileUnavailable')"
        />
        <button hlmBtn variant="outline" type="button" (click)="reload()">
          <nabs-action-icon action="retry" />
          {{ t()('companyProfileRetry') }}
        </button>
      }
    }
    @if (state.kind === 'ok' || state.kind === 'missing') {
      @if (profile(); as current) {
        <p class="mb-4 text-sm text-muted-foreground">
          {{ updated(current.updated_at) }}
        </p>
      } @else {
        <p class="text-muted-foreground">{{ t()('companyProfileNone') }}</p>
      }
      @if (!canWrite()) {
        <p class="text-sm text-muted-foreground">
          {{ t()('companyProfileReadOnly') }}
        </p>
      }
      <div
        class="grid items-start gap-(--section-gap) @2xl:grid-cols-[minmax(0,1fr)_minmax(14rem,24rem)]"
      >
        <form
          class="grid min-w-0 gap-(--section-gap)"
          [formGroup]="form"
          novalidate
          (ngSubmit)="save()"
        >
          <section
            hlmCard
            class="@container"
            role="group"
            aria-labelledby="company-group-1"
          >
            <div hlmCardHeader>
              <h2 hlmCardTitle id="company-group-1">
                {{ t()('companyProfileCompany') }}
              </h2>
            </div>
            <fieldset
              hlmCardContent
              class="${groupClass}"
              [disabled]="!canWrite() || busy()"
            >
              <p class="${fieldClass} @md:col-span-2">
                <label hlmLabel for="company-legal-name">{{
                  t()('companyProfileLegalName')
                }}</label>
                <input
                  hlmInput
                  id="company-legal-name"
                  formControlName="legal_name"
                  autocomplete="organization"
                  maxlength="120"
                  required
                  [attr.aria-invalid]="invalid('legal_name') || null"
                  [aria-describedby]="hint('legal_name')"
                />
                @if (invalid('legal_name')) {
                  <small
                    id="company-legal_name-error"
                    class="text-destructive"
                    >{{ t()('companyProfileFix') }}</small
                  >
                }
              </p>
              <p class="${fieldClass} @md:col-span-2">
                <label hlmLabel for="company-street">{{
                  t()('companyProfileStreet')
                }}</label>
                <input
                  hlmInput
                  id="company-street"
                  formControlName="street"
                  autocomplete="street-address"
                  maxlength="120"
                  required
                  [attr.aria-invalid]="invalid('street') || null"
                  [aria-describedby]="hint('street')"
                />
                @if (invalid('street')) {
                  <small id="company-street-error" class="text-destructive">{{
                    t()('companyProfileFix')
                  }}</small>
                }
              </p>
              <p class="${fieldClass}">
                <label hlmLabel for="company-postal-code">{{
                  t()('companyProfilePostalCode')
                }}</label>
                <input
                  hlmInput
                  id="company-postal-code"
                  formControlName="postal_code"
                  autocomplete="postal-code"
                  maxlength="120"
                  required
                  [attr.aria-invalid]="invalid('postal_code') || null"
                  [aria-describedby]="hint('postal_code')"
                />
                @if (invalid('postal_code')) {
                  <small
                    id="company-postal_code-error"
                    class="text-destructive"
                    >{{ t()('companyProfileFix') }}</small
                  >
                }
              </p>
              <p class="${fieldClass}">
                <label hlmLabel for="company-city">{{
                  t()('companyProfileCity')
                }}</label>
                <input
                  hlmInput
                  id="company-city"
                  formControlName="city"
                  autocomplete="address-level2"
                  maxlength="120"
                  required
                  [attr.aria-invalid]="invalid('city') || null"
                  [aria-describedby]="hint('city')"
                />
                @if (invalid('city')) {
                  <small id="company-city-error" class="text-destructive">{{
                    t()('companyProfileFix')
                  }}</small>
                }
              </p>
              <p class="${fieldClass}">
                <label hlmLabel for="company-country">{{
                  t()('companyProfileCountry')
                }}</label>
                <hlm-native-select
                  class="max-w-xs"
                  selectId="company-country"
                  formControlName="country"
                >
                  @for (option of countries(); track option.code) {
                    <option hlmNativeSelectOption [value]="option.code">
                      {{ option.name }}
                    </option>
                  }
                </hlm-native-select>
                @if (invalid('country')) {
                  <small id="company-country-error" class="text-destructive">{{
                    t()('companyProfileFix')
                  }}</small>
                }
              </p>
            </fieldset>
          </section>

          <section
            hlmCard
            class="@container"
            role="group"
            aria-labelledby="company-group-2"
          >
            <div hlmCardHeader>
              <h2 hlmCardTitle id="company-group-2">
                {{ t()('companyProfileContact') }}
              </h2>
            </div>
            <fieldset
              hlmCardContent
              class="${groupClass}"
              [disabled]="!canWrite() || busy()"
            >
              <p class="${fieldClass} @md:col-span-2">
                <label hlmLabel for="company-contact">{{
                  t()('companyProfileContactLines')
                }}</label>
                <textarea
                  hlmTextarea
                  id="company-contact"
                  rows="4"
                  formControlName="contact"
                  aria-describedby="company-contact-hint"
                  [attr.aria-invalid]="invalid('contact') || null"
                ></textarea>
                <small
                  id="company-contact-hint"
                  [class]="
                    invalid('contact')
                      ? 'text-destructive'
                      : 'text-muted-foreground'
                  "
                  >{{ t()('companyProfileContactHint') }}</small
                >
              </p>
            </fieldset>
          </section>

          <section
            hlmCard
            class="@container"
            role="group"
            aria-labelledby="company-group-3"
          >
            <div hlmCardHeader>
              <h2 hlmCardTitle id="company-group-3">
                {{ t()('companyProfileLegal') }}
              </h2>
            </div>
            <fieldset
              hlmCardContent
              class="${groupClass}"
              [disabled]="!canWrite() || busy()"
            >
              <p class="${fieldClass}">
                <label hlmLabel for="company-vat-id">{{
                  t()('companyProfileVatId')
                }}</label>
                <input
                  hlmInput
                  id="company-vat-id"
                  class="uppercase"
                  formControlName="vat_id"
                  maxlength="20"
                  placeholder="DE123456789"
                  [attr.aria-invalid]="invalid('vat_id') || null"
                  [aria-describedby]="hint('vat_id') ?? 'company-tax-hint'"
                />
                @if (invalid('vat_id')) {
                  <small id="company-vat_id-error" class="text-destructive">{{
                    t()('companyProfileFix')
                  }}</small>
                }
              </p>
              <p class="${fieldClass}">
                <label hlmLabel for="company-tax-number">{{
                  t()('companyProfileTaxNumber')
                }}</label>
                <input
                  hlmInput
                  id="company-tax-number"
                  formControlName="tax_number"
                  maxlength="30"
                  [attr.aria-invalid]="invalid('tax_number') || null"
                  [aria-describedby]="hint('tax_number') ?? 'company-tax-hint'"
                />
                @if (invalid('tax_number')) {
                  <small
                    id="company-tax_number-error"
                    class="text-destructive"
                    >{{ t()('companyProfileFix') }}</small
                  >
                }
              </p>
              <small
                id="company-tax-hint"
                class="text-muted-foreground @md:col-span-2"
                >{{ t()('companyProfileTaxHint') }}</small
              >
              <p class="${fieldClass} @md:col-span-2">
                <label hlmLabel for="company-register">{{
                  t()('companyProfileRegister')
                }}</label>
                <input
                  hlmInput
                  id="company-register"
                  formControlName="register_entry"
                  maxlength="120"
                  [attr.aria-invalid]="invalid('register_entry') || null"
                  [aria-describedby]="hint('register_entry')"
                />
                @if (invalid('register_entry')) {
                  <small
                    id="company-register_entry-error"
                    class="text-destructive"
                    >{{ t()('companyProfileFix') }}</small
                  >
                }
              </p>
              <p class="${fieldClass} @md:col-span-2">
                <label hlmLabel for="company-footer">{{
                  t()('companyProfileFooter')
                }}</label>
                <input
                  hlmInput
                  id="company-footer"
                  formControlName="footer_text"
                  maxlength="160"
                  aria-describedby="company-footer-hint"
                  [attr.aria-invalid]="invalid('footer_text') || null"
                />
                <small
                  id="company-footer-hint"
                  [class]="
                    invalid('footer_text')
                      ? 'text-destructive'
                      : 'text-muted-foreground'
                  "
                  >{{ t()('companyProfileFooterHint') }}</small
                >
              </p>
            </fieldset>
          </section>

          <section
            hlmCard
            class="@container"
            role="group"
            aria-labelledby="company-group-4"
          >
            <div hlmCardHeader>
              <h2 hlmCardTitle id="company-group-4">
                {{ t()('companyProfileBank') }}
              </h2>
            </div>
            <fieldset
              hlmCardContent
              class="${groupClass}"
              [disabled]="!canWrite() || busy()"
            >
              <p class="${fieldClass} @md:col-span-2">
                <label hlmLabel for="company-bank">{{
                  t()('companyProfileBankName')
                }}</label>
                <input
                  hlmInput
                  id="company-bank"
                  formControlName="bank_name"
                  maxlength="120"
                  [attr.aria-invalid]="invalid('bank_name') || null"
                  [aria-describedby]="hint('bank_name')"
                />
                @if (invalid('bank_name')) {
                  <small
                    id="company-bank_name-error"
                    class="text-destructive"
                    >{{ t()('companyProfileFix') }}</small
                  >
                }
              </p>
              <p class="${fieldClass}">
                <label hlmLabel for="company-iban">{{
                  t()('companyProfileIban')
                }}</label>
                <input
                  hlmInput
                  id="company-iban"
                  class="uppercase"
                  formControlName="iban"
                  maxlength="42"
                  spellcheck="false"
                  [attr.aria-invalid]="invalid('iban') || null"
                  [aria-describedby]="hint('iban')"
                />
                @if (invalid('iban')) {
                  <small id="company-iban-error" class="text-destructive">{{
                    t()('companyProfileFix')
                  }}</small>
                }
              </p>
              <p class="${fieldClass}">
                <label hlmLabel for="company-bic">{{
                  t()('companyProfileBic')
                }}</label>
                <input
                  hlmInput
                  id="company-bic"
                  class="uppercase"
                  formControlName="bic"
                  maxlength="11"
                  spellcheck="false"
                  [attr.aria-invalid]="invalid('bic') || null"
                  [aria-describedby]="hint('bic')"
                />
                @if (invalid('bic')) {
                  <small id="company-bic-error" class="text-destructive">{{
                    t()('companyProfileFix')
                  }}</small>
                }
              </p>
            </fieldset>
          </section>

          <section
            hlmCard
            role="group"
            id="company-prices"
            aria-labelledby="company-group-prices"
          >
            <div hlmCardHeader>
              <h2 hlmCardTitle id="company-group-prices">
                {{ t()('companyProfilePrices') }}
              </h2>
            </div>
            <fieldset
              hlmCardContent
              class="grid min-w-0 gap-1.5"
              [disabled]="!canWrite() || busy()"
            >
              <label hlmLabel for="company-gross">
                <hlm-checkbox
                  inputId="company-gross"
                  formControlName="prices_include_vat"
                  aria-describedby="company-gross-hint"
                />
                {{ t()('companyProfileGross') }}
              </label>
              <small id="company-gross-hint" class="text-muted-foreground">{{
                t()('companyProfileGrossHint')
              }}</small>
              <label hlmLabel for="company-small" class="mt-3">
                <hlm-checkbox
                  inputId="company-small"
                  formControlName="small_business"
                  aria-describedby="company-small-hint"
                />
                {{ t()('companyProfileSmall') }}
              </label>
              <small id="company-small-hint" class="text-muted-foreground">{{
                t()('companyProfileSmallHint')
              }}</small>
            </fieldset>
          </section>

          <section
            hlmCard
            class="@container"
            role="group"
            aria-labelledby="company-group-5"
          >
            <div hlmCardHeader>
              <h2 hlmCardTitle id="company-group-5">
                {{ t()('companyProfileLook') }}
              </h2>
            </div>
            <fieldset
              hlmCardContent
              class="${groupClass}"
              [disabled]="!canWrite() || busy()"
            >
              <p class="${fieldClass}">
                <label hlmLabel for="company-accent">{{
                  t()('companyProfileAccent')
                }}</label>
                <input
                  id="company-accent"
                  type="color"
                  class="h-9 w-16 cursor-pointer rounded-md border bg-transparent p-1"
                  formControlName="accent_color"
                />
              </p>
              <div class="${fieldClass} @md:col-span-2">
                <span hlmLabel id="company-logo-label">{{
                  t()('companyProfileLogo')
                }}</span>
                @if (!profile()) {
                  <p class="m-0 text-sm text-muted-foreground">
                    {{ t()('companyProfileLogoFirst') }}
                  </p>
                } @else {
                  <div class="flex flex-wrap items-center gap-3">
                    @if (logoUrl(); as url) {
                      <img
                        class="max-h-12 max-w-40 rounded border bg-white object-contain p-1"
                        [src]="url"
                        [alt]="t()('companyProfileLogo')"
                      />
                    }
                    @if (canUpload()) {
                      <button
                        hlmBtn
                        variant="outline"
                        type="button"
                        aria-describedby="company-logo-hint"
                        (click)="logoFile.click()"
                      >
                        <nabs-action-icon action="upload" />
                        {{ t()('companyProfileLogoChoose') }}
                      </button>
                      <input
                        #logoFile
                        id="company-logo-file"
                        hidden
                        type="file"
                        accept="image/png,image/jpeg,image/svg+xml"
                        (change)="chooseLogo($event)"
                      />
                    }
                    @if (logoUrl()) {
                      <button
                        hlmBtn
                        variant="ghost"
                        type="button"
                        (click)="removeLogo()"
                      >
                        <nabs-action-icon action="remove" />
                        {{ t()('companyProfileLogoRemove') }}
                      </button>
                    }
                  </div>
                  <small id="company-logo-hint" class="text-muted-foreground">{{
                    logoNote()
                  }}</small>
                }
              </div>
            </fieldset>
          </section>

          @if (canWrite()) {
            <div class="action-bar">
              <button hlmBtn type="submit" [disabled]="busy()">
                <nabs-action-icon action="save" />
                {{ t()('companyProfileSave') }}
              </button>
              @let note = message();
              <nabs-feedback
                [tone]="note ? tone(note) : 'neutral'"
                [message]="note ? t()(note) : ''"
              />
              @if (note === 'companyProfileConflict') {
                <button
                  hlmBtn
                  variant="outline"
                  type="button"
                  (click)="reload()"
                >
                  <nabs-action-icon action="retry" />
                  {{ t()('companyProfileRetry') }}
                </button>
              }
              <button
                hlmBtn
                variant="outline"
                type="button"
                class="cancel"
                [disabled]="busy()"
                (click)="reload()"
              >
                <nabs-action-icon action="cancel" />
                {{ t()('cancel') }}
              </button>
            </div>
          }
        </form>

        <section
          hlmCard
          class="@2xl:sticky @2xl:top-4"
          aria-labelledby="company-preview-title"
        >
          <div hlmCardHeader>
            <h2 hlmCardTitle id="company-preview-title">
              {{ t()('companyProfilePreview') }}
            </h2>
            <p hlmCardDescription>{{ t()('companyProfilePreviewHint') }}</p>
          </div>
          <div hlmCardContent>
            @let draft = preview();
            <div
              class="aspect-[210/297] w-full overflow-hidden rounded-sm border bg-white shadow-sm [container-type:inline-size]"
              role="img"
              [attr.aria-label]="previewLabel()"
            >
              <div
                class="relative size-full text-[2cqw] leading-snug text-neutral-900 [&_p]:text-inherit"
              >
                @if (logoUrl(); as url) {
                  <img
                    class="absolute top-[5%] right-[9.5%] max-h-[8%] max-w-[35%] object-contain"
                    [src]="url"
                    alt=""
                  />
                }
                <div class="absolute top-[15%] left-[9.5%] w-[40%]">
                  <p
                    class="m-0 truncate border-b border-neutral-400 pb-[0.3cqw] text-[1.4cqw]"
                  >
                    {{ senderLine() }}
                  </p>
                  <p class="m-0 mt-[1.5cqw]">
                    {{ t()('companyProfilePreviewCustomer') }}<br />{{
                      t()('companyProfilePreviewCustomerStreet')
                    }}<br />{{ t()('companyProfilePreviewCustomerCity') }}
                  </p>
                </div>
                <p
                  class="absolute top-[34%] left-[9.5%] m-0 text-[3cqw] font-semibold"
                  [style.color]="draft.accent"
                >
                  {{ t()('companyProfilePreviewTitle') }}
                </p>
                <div
                  class="absolute top-[39%] right-[9.5%] left-[9.5%] border-t-[0.3cqw] pt-[1cqw]"
                  [style.border-color]="draft.accent"
                >
                  <p class="m-0">{{ t()('companyProfilePreviewLine') }}</p>
                  <div class="mt-[1.5cqw] grid gap-[0.8cqw]">
                    <span
                      class="block h-[1cqw] w-[70%] rounded bg-neutral-200"
                    ></span>
                    <span
                      class="block h-[1cqw] w-[55%] rounded bg-neutral-200"
                    ></span>
                    <span
                      class="block h-[1cqw] w-[62%] rounded bg-neutral-200"
                    ></span>
                  </div>
                </div>
                <div
                  class="absolute right-[9.5%] bottom-[4%] left-[9.5%] border-t-[0.2cqw] pt-[1cqw] text-[1.5cqw] text-neutral-600"
                  [style.border-color]="draft.accent"
                >
                  <div class="grid grid-cols-3 gap-[2cqw]">
                    <p class="m-0 [overflow-wrap:anywhere]">
                      @for (entry of draft.address; track $index) {
                        {{ entry }}<br />
                      }
                    </p>
                    <p class="m-0 [overflow-wrap:anywhere]">
                      @for (entry of draft.legal; track $index) {
                        {{ entry }}<br />
                      }
                    </p>
                    <p class="m-0 [overflow-wrap:anywhere]">
                      @for (entry of draft.bank; track $index) {
                        {{ entry }}<br />
                      }
                    </p>
                  </div>
                  @if (draft.footer) {
                    <p class="m-0 mt-[1cqw] text-center">{{ draft.footer }}</p>
                  }
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    }
    <nabs-company-invoice-numbers class="mt-(--section-gap) block" />
    <nabs-sign-in-text class="mt-(--section-gap) block" />
  `,
  styleUrl: './record-new.css',
})
export class CompanyProfilePage {
  private readonly api = inject(ArticleApi);
  private readonly preferences = inject(Preferences);
  private readonly companyPrices = inject(CompanyPrices);
  protected readonly t = this.preferences.t;
  // Country names in the Workspace language instead of a two-letter code;
  // a saved country outside the list stays choosable.
  private readonly savedCountry = signal('DE');
  protected readonly countries = computed(() =>
    countryChoices(this.preferences.locale(), this.savedCountry()),
  );

  protected readonly form = new FormGroup({
    legal_name: text(),
    street: text(),
    postal_code: text(),
    city: text(),
    country: text(),
    contact: text(),
    vat_id: text(),
    tax_number: text(),
    register_entry: text(),
    bank_name: text(),
    iban: text(),
    bic: text(),
    footer_text: text(),
    accent_color: new FormControl(defaultAccent, { nonNullable: true }),
    prices_include_vat: new FormControl(false, { nonNullable: true }),
    small_business: new FormControl(false, { nonNullable: true }),
  });
  private readonly values = toSignal(
    this.form.valueChanges.pipe(startWith(this.form.getRawValue())),
    { requireSync: true },
  );

  protected readonly loaded = signal<Loaded>({ kind: 'loading' });
  protected readonly profile = computed(() => {
    const state = this.loaded();
    return state.kind === 'ok' ? state.value : null;
  });
  protected readonly busy = signal(false);
  protected readonly message = signal<Message | null>(null);
  private readonly errors = signal<ReadonlySet<Field>>(new Set());
  private readonly reloads = signal(0);
  private readonly logo = signal<Logo>({ kind: 'keep' });
  private readonly storedLogo = signal<string | null>(null);
  private controller?: AbortController;

  private readonly permissions = computed(
    () => this.api.grant()?.permissions ?? [],
  );
  protected readonly canWrite = computed(() =>
    this.permissions().includes(companyProfileWrite),
  );
  protected readonly canUpload = computed(
    () =>
      this.canWrite() &&
      this.permissions().includes(documentGrants.upload) &&
      this.permissions().includes(companyProfileRead),
  );

  protected readonly logoUrl = computed(() => {
    const logo = this.logo();
    if (logo.kind === 'none') return null;
    return logo.kind === 'new' ? logo.url : this.storedLogo();
  });
  protected readonly logoNote = computed(() => {
    const logo = this.logo();
    const t = this.t();
    if (logo.kind === 'new')
      return t('companyProfileLogoNew').replace('{name}', logo.name);
    if (logo.kind === 'none') return t('companyProfileLogoRemoved');
    return t('companyProfileLogoHint');
  });

  protected readonly preview = computed(() => {
    const value = this.values();
    const contact = lines(value.contact ?? '');
    const place = [value.postal_code, value.city]
      .map((part) => part?.trim())
      .filter(Boolean)
      .join(' ');
    const t = this.t();
    const vat = compact(value.vat_id ?? '');
    const iban = compact(value.iban ?? '');
    return {
      accent: accent.test(value.accent_color ?? '')
        ? value.accent_color
        : defaultAccent,
      address: [value.legal_name, value.street, place, ...contact]
        .map((entry) => entry?.trim())
        .filter(Boolean),
      legal: [
        value.register_entry?.trim(),
        vat ? `${t('companyProfileVatId')} ${vat}` : '',
        value.tax_number?.trim()
          ? `${t('companyProfileTaxNumber')} ${value.tax_number.trim()}`
          : '',
      ].filter(Boolean),
      bank: [
        value.bank_name?.trim(),
        iban ? `IBAN ${groups(iban)}` : '',
        value.bic?.trim() ? `BIC ${value.bic.trim().toUpperCase()}` : '',
      ].filter(Boolean),
      footer: value.footer_text?.trim() ?? '',
    };
  });
  protected readonly senderLine = computed(() => {
    const value = this.values();
    return [
      value.legal_name,
      value.street,
      [value.postal_code, value.city].filter((part) => part?.trim()).join(' '),
    ]
      .map((part) => part?.trim())
      .filter(Boolean)
      .join(' · ');
  });
  protected readonly previewLabel = computed(() =>
    [
      this.t()('companyProfilePreviewTitle'),
      ...this.preview().address,
      ...this.preview().legal,
      ...this.preview().bank,
      this.preview().footer,
    ]
      .filter(Boolean)
      .join(', '),
  );

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.controller?.abort();
      this.revokeLogos();
    });
    effect((onCleanup) => {
      this.api.scopedContext();
      this.reloads();
      const canRead = this.permissions().includes(companyProfileRead);
      untracked(() => {
        this.controller?.abort();
        this.busy.set(false);
        this.message.set(null);
        this.errors.set(new Set());
        this.revokeLogos();
        this.logo.set({ kind: 'keep' });
        this.storedLogo.set(null);
        if (!canRead || !this.api.credentialStillCurrent()) {
          this.loaded.set({ kind: 'denied' });
          return;
        }
        const controller = new AbortController();
        this.controller = controller;
        this.loaded.set({ kind: 'loading' });
        void readCompanyProfile(
          this.api.requestHeaders(),
          controller.signal,
        ).then((read) => {
          if (controller.signal.aborted) return;
          this.show(read.kind === 'ok' ? read.value : null);
          this.loaded.set(read);
        });
      });
      onCleanup(() => this.controller?.abort());
    });
  }

  protected tone(note: Message) {
    return note === 'companyProfileSaved'
      ? 'success'
      : note === 'companyProfileSaving' ||
          note === 'companyProfileLogoUploading'
        ? 'neutral'
        : 'error';
  }

  protected reload() {
    this.reloads.update((value) => value + 1);
  }

  // An empty required field is marked orange and counted by the form.
  protected invalid(field: Field) {
    return this.errors().has(field) && !blank(this.form.getRawValue()[field]);
  }

  protected hint(field: Field) {
    return this.invalid(field) ? `company-${field}-error` : null;
  }

  protected updated(instant: string) {
    return this.t()('companyProfileUpdated').replace(
      '{date}',
      formatInstant(this.preferences.locale(), instant),
    );
  }

  protected async chooseLogo(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    const profile = this.profile();
    const controller = this.controller;
    if (!file || !profile || !controller || this.busy()) return;
    if (!logoTypes.includes(file.type) || file.size > logoLimit || !file.size) {
      this.message.set('companyProfileLogoFailed');
      return;
    }
    this.busy.set(true);
    this.message.set('companyProfileLogoUploading');
    const ref = await this.upload(file, profile.id, controller.signal);
    if (controller.signal.aborted) return;
    this.busy.set(false);
    if (!ref) {
      this.message.set('companyProfileLogoFailed');
      return;
    }
    this.revokeNew();
    this.logo.set({
      kind: 'new',
      ref,
      name: file.name,
      url: URL.createObjectURL(file),
    });
    this.message.set(null);
  }

  protected removeLogo() {
    this.revokeNew();
    this.logo.set({ kind: 'none' });
  }

  protected async save() {
    const controller = this.controller;
    const state = this.loaded();
    if (
      !controller ||
      this.busy() ||
      !this.canWrite() ||
      (state.kind !== 'ok' && state.kind !== 'missing')
    )
      return;
    const details = this.details();
    if (!details) {
      const value = this.form.getRawValue();
      this.message.set(
        onlyMissing(...[...this.errors()].map((field) => value[field]))
          ? null
          : 'companyProfileInvalid',
      );
      return;
    }
    const profile = this.profile();
    const logo = this.logo();
    const reference =
      logo.kind === 'new'
        ? logo.ref
        : logo.kind === 'none' || !profile?.logo
          ? null
          : {
              document_id: profile.logo.document_id,
              version: profile.logo.version,
            };
    this.busy.set(true);
    this.message.set('companyProfileSaving');
    const saved = await saveCompanyProfile(
      details,
      profile?.revision ?? 0,
      reference,
      this.api.requestHeaders(),
      controller.signal,
    );
    if (controller.signal.aborted) return;
    this.busy.set(false);
    if (saved.kind !== 'ok') {
      this.message.set(
        saved.kind === 'conflict'
          ? 'companyProfileConflict'
          : saved.kind === 'invalid'
            ? logo.kind === 'new'
              ? 'companyProfileLogoRefused'
              : 'companyProfileInvalid'
            : saved.kind === 'denied'
              ? 'companyProfileDenied'
              : 'companyProfileSaveFailed',
      );
      return;
    }
    this.revokeLogos();
    this.logo.set({ kind: 'keep' });
    this.storedLogo.set(null);
    this.show(saved.value);
    this.loaded.set(saved);
    this.companyPrices.reload();
    this.message.set('companyProfileSaved');
  }

  // Mirrors Master Data's rules; marks every field that would be refused.
  private details(): CompanyDetails | null {
    const value = this.form.getRawValue();
    const errors = new Set<Field>();
    const required = (field: Field, entry: string, max = 120) => {
      if (!line(entry.trim(), max)) errors.add(field);
      return entry.trim();
    };
    const optional = (field: Field, entry: string, max = 120) => {
      const trimmed = entry.trim();
      if (trimmed && !line(trimmed, max)) errors.add(field);
      return trimmed || undefined;
    };
    const legal_name = required('legal_name', value.legal_name);
    const address = {
      street: required('street', value.street),
      postal_code: required('postal_code', value.postal_code),
      city: required('city', value.city),
      country: value.country.trim().toUpperCase(),
    };
    if (!country.test(address.country)) errors.add('country');
    const contact = lines(value.contact);
    if (contact.length > 4 || !contact.every((entry) => line(entry)))
      errors.add('contact');
    const vat = compact(value.vat_id);
    if (vat && !vatId.test(vat)) errors.add('vat_id');
    const tax_number = optional('tax_number', value.tax_number, 30);
    const register_entry = optional('register_entry', value.register_entry);
    const footer_text = optional('footer_text', value.footer_text, 160);
    const bankName = value.bank_name.trim();
    const iban = compact(value.iban);
    const bicValue = compact(value.bic);
    const hasBank = !!(bankName || iban || bicValue);
    if (hasBank) {
      if (!line(bankName)) errors.add('bank_name');
      if (!validIban(iban)) errors.add('iban');
      if (bicValue && !bic.test(bicValue)) errors.add('bic');
    }
    if (!accent.test(value.accent_color)) errors.add('accent_color');
    this.errors.set(errors);
    if (errors.size) return null;
    return {
      legal_name,
      address,
      // Without VAT no price can include it.
      ...(value.small_business
        ? { small_business: true }
        : value.prices_include_vat
          ? { prices_include_vat: true }
          : {}),
      ...(contact.length ? { contact_lines: contact } : {}),
      ...(vat ? { vat_id: vat } : {}),
      ...(tax_number ? { tax_number } : {}),
      ...(register_entry ? { register_entry } : {}),
      ...(hasBank
        ? {
            bank: {
              bank_name: bankName,
              iban,
              ...(bicValue ? { bic: bicValue } : {}),
            },
          }
        : {}),
      ...(footer_text ? { footer_text } : {}),
      accent_color: value.accent_color.toLowerCase(),
    };
  }

  private show(profile: CompanyProfile | null) {
    this.savedCountry.set(profile?.address.country ?? 'DE');
    this.form.reset({
      legal_name: profile?.legal_name ?? '',
      street: profile?.address.street ?? '',
      postal_code: profile?.address.postal_code ?? '',
      city: profile?.address.city ?? '',
      country: profile?.address.country ?? 'DE',
      contact: profile?.contact_lines?.join('\n') ?? '',
      vat_id: profile?.vat_id ?? '',
      tax_number: profile?.tax_number ?? '',
      register_entry: profile?.register_entry ?? '',
      bank_name: profile?.bank?.bank_name ?? '',
      iban: profile?.bank ? groups(profile.bank.iban) : '',
      bic: profile?.bank?.bic ?? '',
      footer_text: profile?.footer_text ?? '',
      accent_color: profile?.accent_color ?? defaultAccent,
      prices_include_vat: profile?.prices_include_vat ?? false,
      small_business: profile?.small_business ?? false,
    });
    const controller = this.controller;
    if (!profile?.logo || !controller) return;
    void readCompanyLogo(
      profile.revision,
      this.api.requestHeaders(),
      controller.signal,
    ).then((blob) => {
      if (!blob || controller.signal.aborted) return;
      this.storedLogo.set(URL.createObjectURL(blob));
    });
  }

  private async upload(file: File, profileId: string, signal: AbortSignal) {
    const headers = this.api.requestHeaders();
    const bytes = await file.arrayBuffer();
    const declaration: UploadDeclaration = {
      command_id: crypto.randomUUID(),
      file_name: file.name.slice(0, 200) || 'logo',
      media_type: file.type,
      size_bytes: file.size,
      sha256: await sha256(bytes),
      document: {
        title: this.t()('companyProfileLogo'),
        references: [{ kind: 'company-profile', id: profileId }],
      },
    };
    const staged = await stageUpload(declaration, headers, signal);
    if (!staged.ok) return null;
    const stored = await storeUpload(
      staged.value,
      declaration,
      file,
      headers,
      signal,
      () => undefined,
    );
    if (!stored.ok) return null;
    const released = await publishUpload(
      stored.value,
      declaration,
      headers,
      signal,
    );
    return released.ok
      ? {
          document_id: released.value.version.document_id,
          version: released.value.version.version,
        }
      : null;
  }

  private revokeNew() {
    const logo = this.logo();
    if (logo.kind === 'new') URL.revokeObjectURL(logo.url);
  }

  private revokeLogos() {
    this.revokeNew();
    const stored = this.storedLogo();
    if (stored) URL.revokeObjectURL(stored);
  }
}

function lines(value: string) {
  return value
    .split('\n')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function compact(value: string) {
  return value.replace(/\s+/gu, '').toUpperCase();
}

function groups(iban: string) {
  return compact(iban).replace(/(.{4})(?=.)/gu, '$1 ');
}
