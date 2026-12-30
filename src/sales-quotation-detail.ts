import { DateField } from './date-field';
import { AssistantPanel } from './assistant-panel';
import { RecordLink } from './record-link';
import { RecordTags } from './record-tags';
import { MailConversation } from './mail-conversation';
import { RequiredFields } from './required-fields';
import { PriceBreakNote } from './price-break-note';
import { ArticleVersionBadge } from './article-version';
import { ActionIcon } from './action-icon';
import { deliveryDateGrants } from './delivery-date-api';
import { DeliveryDateProposal } from './delivery-date-proposal';
import {
  Component,
  computed,
  effect,
  inject,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { partnersRoute } from './partner-api';
import { calculationsRoute } from './calculation-list-api';
import { LucideFiles, LucideSend, LucideUserCheck } from '@lucide/angular';
import { ArticleApi, isArticleId } from './article-api';
import { BusinessDocuments } from './business-documents';
import { documentReadGrant } from './documents-api';
import type { Message } from './messages';
import { refusalText, type Refusal } from './refusal';
import { Preferences } from './preferences';
import { statuses, Values } from './values';
import { ProcessStrip } from './process-strip';
import { salesDefinitions, salesProcess } from './process-stages';
import { RecordHead } from './record-head';
import { RecordLayout } from './record-layout';
import { RecordCell, RecordList, type RecordColumn } from './record-list';
import {
  TaskNavigator,
  type StepAction,
  type WorkTask,
} from './task-navigator';
import { QuotationOfferForm } from './quotation-offer-form';
import {
  recordLinkScope,
  recordScopeQuery,
  recordScopeStatus,
} from './record-links';
import { LinePicture } from './line-picture';
import { salesOrdersRoute } from './sales-api';
import {
  convertQuotation,
  decideQuotation,
  issueQuotation,
  isQuotationNumber,
  quotationGrants,
  readQuotationPdf,
  quotationOpen,
  quotationParty,
  readQuotation,
  salesQuotationsRoute,
  startVersion,
  updateQuotation,
  type Quotation,
  type QuotationCommand,
  type QuotationLine,
  type QuotationOffer,
  type QuotationOfferInput,
  type QuotationRead,
} from './sales-quotation-api';
import { offerExport } from './table-export';
import { openPdfBlob } from './owner-pdf';
import { RecordMail } from './record-mail';
import { StepActions } from './step-actions';
import { Feedback, PageHeading, parentCrumbs, StatusLabel } from './ui';
import { NgTemplateOutlet } from '@angular/common';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmTabsImports } from '@spartan-ng/helm/tabs';
import { calculationGrants } from './calculation-api';
import { CalculationTexts } from './calculation-texts';
import { QuotationCalculation } from './quotation-calculation';
import { DeliveryAbroadNote } from './delivery-abroad';
import { QuotationCustomer } from './quotation-customer';
import { QuotationVersions, versionStartable } from './quotation-versions';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { DocumentTitle } from './document-title';
import { FormattedText } from './formatted-text';
import { WorkspaceRecords } from './workspace-records';

type Tab = 'offer' | 'calculation' | 'versions';
type Pending = 'issue' | 'accept' | 'decline' | 'convert' | null;

const answerSteps = ['convert', 'accept', 'decline'] as const;

@Component({
  imports: [
    RecordHead,
    ArticleVersionBadge,
    DeliveryAbroadNote,
    RecordLink,
    DateField,
    LinePicture,
    RecordTags,
    RequiredFields,
    MailConversation,
    ActionIcon,
    PriceBreakNote,
    RecordMail,
    BusinessDocuments,
    CalculationTexts,
    DeliveryDateProposal,
    Feedback,
    FormattedText,
    HlmBadgeImports,
    HlmButtonImports,
    HlmInputImports,
    HlmLabelImports,
    HlmTabsImports,
    NgTemplateOutlet,
    PageHeading,
    StepActions,
    ProcessStrip,
    QuotationCalculation,
    QuotationCustomer,
    QuotationOfferForm,
    QuotationVersions,
    ReactiveFormsModule,
    RecordLayout,
    RouterLink,
    StatusLabel,
    RecordCell,
    RecordList,
    TaskNavigator,
  ],
  template: `
    <nabs-page-heading
      [title]="reference()"
      [crumbs]="crumbs()"
      [subtitle]="party()"
      [description]="t()('quotationDetailIntro')"
    />
    @if (!isTemplate()) {
      <nabs-process-strip
        [label]="t()('quotationNavigation')"
        [stages]="stages()"
        current="quotation"
      />
    }
    @if (message(); as status) {
      <nabs-feedback [message]="t()(status)" />
      @if (status === 'recordScopeSelect' && scopeLabel(); as label) {
        <p>{{ label }}</p>
      }
      @if (status === 'quotationUnavailable') {
        <button hlmBtn variant="outline" type="button" (click)="retryRead()">
          <nabs-action-icon action="retry" />
          {{ t()('quotationRetry') }}
        </button>
      }
    }
    @if (quotation(); as saved) {
      @if (tabs().length > 1) {
        <div
          hlmTabs
          class="gap-4"
          [tab]="tab()"
          (tabActivated)="tab.set($any($event))"
        >
          @if (!isTemplate()) {
            <div
              hlmTabsList
              variant="line"
              class="no-scrollbar w-full justify-start overflow-x-auto border-b"
              [attr.aria-label]="t()('calcTabs')"
            >
              @for (item of tabs(); track item.id) {
                <button
                  type="button"
                  class="min-h-(--control) flex-none gap-2 px-3 text-muted-foreground"
                  [hlmTabsTrigger]="item.id"
                >
                  {{ t()(item.label) }}
                </button>
              }
            </div>
          }
          <div hlmTabsContent="offer">
            <ng-container [ngTemplateOutlet]="offerView" />
          </div>
          <div hlmTabsContent="calculation">
            @if (tab() === 'calculation') {
              <nabs-quotation-calculation
                [quotation]="saved"
                (offered)="show($event)"
                (addressed)="show($event)"
              />
            }
          </div>
          <div hlmTabsContent="versions">
            @if (tab() === 'versions') {
              <nabs-quotation-versions
                [quotation]="saved"
                (changed)="show($event)"
              />
            }
          </div>
        </div>
      } @else {
        <ng-container [ngTemplateOutlet]="offerView" />
      }
      <ng-template #offerView>
        @let offer = saved.draft?.offer ?? saved.offer;
        <nabs-record-layout>
          <nabs-task-navigator
            aside
            id="quotation-tasks"
            [label]="t()('recordTasks')"
            [tasks]="tasks()"
            [current]="nextTask()"
          />
          <nabs-delivery-abroad [customerId]="saved.offer.customer?.id" />
          <section
            class="min-w-0 rounded-lg border bg-card p-4 text-card-foreground [overflow-wrap:anywhere]"
            id="quotation-offer"
            aria-labelledby="quotation-status"
          >
            <nabs-record-head
              headingId="quotation-status"
              [caption]="
                format().priceLabel('quotationTotal', offer.pricesIncludeVat)
              "
              [figure]="format().money(offer.total, offer.currency)"
            >
              @if (saved.draft; as next) {
                <span state hlmBadge variant="outline"
                  >{{ versionLabel(next.version) }} ·
                  {{ t()('quotationStatusDraft') }}</span
                >
              } @else {
                <nabs-status-label
                  state
                  [tone]="quotations[saved.status].tone"
                  [icon]="quotations[saved.status].icon"
                  >{{ t()(quotations[saved.status].label) }}</nabs-status-label
                >
              }
              @if (!saved.draft && saved.version > 1) {
                <span state hlmBadge variant="outline">{{
                  versionLabel(saved.version)
                }}</span>
              }
              @if (ownActions().length) {
                <nabs-step-actions
                  action
                  [actions]="ownActions()"
                  (act)="onStep($event)"
                />
              }
            </nabs-record-head>
            @if (pending() && !answers()) {
              <div class="mb-3">
                <ng-container [ngTemplateOutlet]="stepForm" />
              </div>
            }
            @if (saved.draft; as next) {
              <div
                class="mb-3 rounded-md border-s-3 border-warning bg-warning/10 px-3 py-2 text-sm"
              >
                <div class="flex flex-wrap items-center justify-between gap-3">
                  <p role="status" class="m-0 min-w-0 flex-1 basis-60">
                    {{ draftNote(saved.version, next.version) }}
                  </p>
                  @if (answerActions().length && !pending()) {
                    <button
                      hlmBtn
                      variant="outline"
                      type="button"
                      aria-controls="quotation-answer"
                      [attr.aria-expanded]="answering()"
                      (click)="answering.set(!answering())"
                    >
                      <nabs-action-icon action="confirm" />
                      {{ answerLabel(saved.version) }}
                    </button>
                  }
                </div>
                <div id="quotation-answer" class="mt-3 empty:hidden">
                  @if (
                    (pending() && answers()) || (answering() && !pending())
                  ) {
                    <p class="mt-0 mb-2 font-medium">{{ answered(saved) }}</p>
                  }
                  @if (pending() && answers()) {
                    <ng-container [ngTemplateOutlet]="stepForm" />
                  } @else if (answering() && !pending()) {
                    <div class="flex flex-wrap gap-2">
                      @for (action of answerActions(); track action.id) {
                        <button
                          hlmBtn
                          variant="outline"
                          type="button"
                          [attr.data-step]="action.id"
                          (click)="onStep(action.id)"
                        >
                          <nabs-action-icon [action]="action.symbol" />
                          {{ action.label }}
                        </button>
                      }
                    </div>
                  }
                </div>
              </div>
            }
            <dl
              class="m-0 grid grid-cols-[fit-content(45%)_minmax(0,1fr)] gap-x-4 gap-y-2 [&_dt]:text-muted-foreground"
            >
              <dt>{{ t()('customer') }}</dt>
              <dd>
                <nabs-quotation-customer
                  [quotation]="saved"
                  [locked]="editing() || busy()"
                  (changed)="show($event)"
                />
              </dd>
              @if (offer.subject; as subject) {
                <dt>{{ t()('quotationSubjectShort') }}</dt>
                <dd>{{ subject }}</dd>
              }
              <dt>{{ t()('quotationValidUntil') }}</dt>
              <dd>
                @if (saved.issuance) {
                  <time [attr.datetime]="saved.issuance.validThrough">{{
                    format().date(saved.issuance.validThrough)
                  }}</time>
                } @else {
                  {{ t()('quotationValidityOnIssue') }}
                }
              </dd>
              @if (offer.deliveryDate; as requested) {
                <dt>{{ t()('quotationRequestedDate') }}</dt>
                <dd>
                  <time [attr.datetime]="requested">{{
                    format().date(requested)
                  }}</time>
                </dd>
              }
              <dt>{{ t()('tags') }}</dt>
              <dd>
                <nabs-record-tags
                  kind="quotation"
                  [id]="saved.id"
                  [tags]="saved.tags"
                />
              </dd>
            </dl>
            @if (saved.status === 'draft') {
              <p class="mt-3 mb-0 text-muted-foreground">
                {{
                  t()(
                    saved.calculationOnly
                      ? 'calculationOnlyNote'
                      : 'quotationDraftNote'
                  )
                }}
              </p>
            }
            @if (saved.status === 'expired') {
              <p class="mt-3 mb-0 text-muted-foreground">
                {{ t()('quotationExpiredNote') }}
              </p>
            }
            @if (saved.issuance) {
              <nabs-record-mail
                class="mt-3 block"
                [record]="{ kind: 'sales-quotation', id: saved.id }"
                [number]="saved.issuance.number"
                [partnerId]="saved.offer.customer?.id ?? ''"
                audience="customer"
              >
                @if (
                  saved.conversion && canReadOrders() && scopeQuery();
                  as scope
                ) {
                  <a
                    hlmBtn
                    id="quotation-order"
                    [routerLink]="[ordersRoute, saved.conversion.orderId]"
                    [queryParams]="scope"
                  >
                    <nabs-action-icon action="next" />
                    {{ t()('orderOpen') }}
                  </a>
                }
                <button
                  hlmBtn
                  variant="outline"
                  type="button"
                  (click)="openPdf(saved)"
                  [disabled]="pdfBusy()"
                >
                  <nabs-action-icon action="file" />
                  {{
                    saved.draft
                      ? t()('quotationOpenPdfVersion').replace(
                          '{version}',
                          '' + saved.version
                        )
                      : t()('quotationOpenPdf')
                  }}
                </button>
              </nabs-record-mail>
              <nabs-feedback
                [tone]="pdfMessage() === 'busy' ? 'neutral' : 'error'"
                [message]="pdfMessage() ? t()(pdfMessage()!) : ''"
              />
            }
          </section>
          <section
            class="min-w-0 rounded-lg border bg-card p-4 text-card-foreground"
            aria-labelledby="quotation-lines"
          >
            <h2 id="quotation-lines" class="mt-0 mb-3 text-base font-semibold">
              {{ t()('quotationLines') }}
              @if (saved.draft; as next) {
                <span hlmBadge variant="outline" class="ms-2 align-middle"
                  >{{ versionLabel(next.version) }} ·
                  {{ t()('quotationStatusDraft') }}</span
                >
              }
            </h2>
            @if (!offer.lines.length) {
              <p class="m-0 text-muted-foreground">
                {{ t()('quotationEmptyOffer') }}
              </p>
            } @else {
              <nabs-record-list
                listId="sales-quotations.lines"
                [caption]="t()('quotationLines')"
                [hideCaption]="true"
                [columns]="lineColumns()"
                [rows]="offer.lines"
                [key]="lineKey"
              >
                <ng-template
                  [nabsCellOf]="offer.lines"
                  nabsCell="product"
                  let-line
                >
                  <div class="flex items-center gap-3">
                    @if (line.sku) {
                      <nabs-line-picture [sku]="line.sku" />
                    }
                    <div class="min-w-0">
                      {{ line.name }}
                      <span
                        class="block font-mono text-xs text-muted-foreground"
                        ><nabs-record-link kind="article" [ref]="line.sku">{{
                          line.sku
                        }}</nabs-record-link
                        ><nabs-article-version
                          [label]="
                            line.offeredVersion ?? line.product_revision
                          "
                      /></span>
                      @if (line.text; as text) {
                        <nabs-formatted-text
                          class="mt-1 text-muted-foreground"
                          [text]="text"
                        />
                      }
                    </div>
                  </div>
                </ng-template>
                <ng-template
                  [nabsCellOf]="offer.lines"
                  nabsCell="price"
                  let-line
                >
                  {{
                    format().unitPrice(
                      line.unit_price,
                      line.price_per,
                      line.unit,
                      offer.currency
                    )
                  }}
                  <nabs-price-break-note
                    [from]="line.price_break_from"
                    [unit]="line.unit"
                    [manual]="line.manual_price && !!line.sku"
                  />
                </ng-template>
              </nabs-record-list>
              <dl
                class="mt-3 mb-0 ml-auto grid w-fit grid-cols-[auto_auto] gap-x-6 gap-y-1 text-end"
              >
                @if (offer.discount || offer.lines.length > 1) {
                  <dt>
                    {{
                      format().priceLabel(
                        'quotationSubtotal',
                        offer.pricesIncludeVat
                      )
                    }}
                  </dt>
                  <dd>
                    {{ format().money(offer.subtotal, offer.currency) }}
                  </dd>
                }
                @if (offer.discount; as discount) {
                  <dt>
                    {{ t()('quotationDocumentDiscount') }}
                    ({{ format().percent(discount.percent) }})
                  </dt>
                  <dd>
                    − {{ format().money(discount.amount, offer.currency) }}
                  </dd>
                }
                <dt>
                  {{
                    format().priceLabel(
                      'quotationTotal',
                      offer.pricesIncludeVat
                    )
                  }}
                </dt>
                <dd class="font-semibold">
                  {{ format().money(offer.total, offer.currency) }}
                </dd>
              </dl>
            }
            @if (deliveryLines(); as lines) {
              <div class="mt-3 flex flex-wrap items-center gap-2">
                <button
                  hlmBtn
                  variant="outline"
                  type="button"
                  [attr.aria-expanded]="deliveryOpen()"
                  (click)="deliveryOpen.set(!deliveryOpen())"
                >
                  <nabs-action-icon action="search" />
                  {{ t()('deliveryAsk') }}
                </button>
              </div>
              @if (deliveryOpen()) {
                <nabs-delivery-date-proposal
                  [question]="{ kind: 'lines', lines }"
                />
              }
            }
          </section>

          @if (actionMessage(); as notice) {
            <nabs-feedback
              [tone]="notice === 'busy' ? 'neutral' : 'error'"
              [message]="actionNotice()"
            />
            @if (addressMissing(); as customer) {
              <a
                hlmBtn
                variant="outline"
                class="justify-self-start"
                [routerLink]="[partnersRoute, customer.id, 'file']"
                [queryParams]="scopeQuery()"
              >
                <nabs-action-icon action="edit" />
                {{ t()('quotationEnterAddress') }}
              </a>
            }
            @if (notice === 'quotationStale') {
              <button
                hlmBtn
                variant="outline"
                type="button"
                (click)="retryRead()"
              >
                <nabs-action-icon action="retry" />
                {{ t()('quotationReload') }}
              </button>
            }
          }

          @if (editing()) {
            <nabs-quotation-offer-form
              headingId="quotation-edit"
              [title]="t()('quotationEdit')"
              [submitLabel]="t()('quotationSaveChanges')"
              [initial]="offer"
              [keepCustomer]="!!saved.draft"
              [busy]="busy()"
              [status]="formMessage()"
              [detail]="formDetail()"
              (submitted)="update(saved, $event)"
              (cancelled)="editing.set(false)"
            />
          }

          @if (mayWord()) {
            <nabs-calculation-texts
              [quotation]="saved"
              (offered)="show($event)"
            />
          }

          <nabs-mail-conversation
            id="quotation-mail"
            sectionId="quotation-mail"
            [reference]="{ kind: 'sales-quotation', id: saved.id }"
            [partnerId]="saved.offer.customer?.id"
          />
          @if (canReadDocuments()) {
            <nabs-business-documents
              id="quotation-documents"
              kind="sales-quotation"
              [entityId]="saved.id"
              [scope]="documentScope()"
            />
          }
        </nabs-record-layout>
      </ng-template>
      <ng-template #stepForm>
        @switch (pending()) {
          @case ('issue') {
            @if (!saved.offer.customer) {
              <p class="mt-0 mb-3">
                {{ t()('quotationCustomerMissing') }}
              </p>
              <div class="flex flex-wrap gap-2">
                <button hlmBtn type="button" (click)="chooseCustomer()">
                  <nabs-action-icon action="choose" />
                  {{ t()('chooseCustomer') }}
                </button>
                <button
                  hlmBtn
                  variant="ghost"
                  type="button"
                  (click)="pending.set(null)"
                >
                  <nabs-action-icon action="cancel" />
                  {{ t()('cancel') }}
                </button>
              </div>
            } @else {
              <form
                class="grid max-w-xl gap-2"
                [formGroup]="issueForm"
                (ngSubmit)="issue(saved)"
              >
                <label hlmLabel for="quotation-valid-through">{{
                  t()('quotationValidThrough')
                }}</label>
                <nabs-date-field
                  inputId="quotation-valid-through"
                  formControlName="validThrough"
                  [min]="today()"
                  aria-describedby="quotation-valid-through-help"
                />
                <small
                  id="quotation-valid-through-help"
                  class="text-muted-foreground"
                  >{{ t()('quotationValidThroughHelp') }}</small
                >
                <p class="my-1">{{ issueNote(saved) }}</p>
                <div class="flex flex-wrap gap-2">
                  <button hlmBtn type="submit" [disabled]="busy()">
                    <nabs-action-icon action="confirm" />
                    {{
                      saved.draft
                        ? t()('versionIssue').replace(
                            '{version}',
                            '' + saved.draft.version
                          )
                        : t()('quotationIssueConfirm')
                    }}
                  </button>
                  <button
                    hlmBtn
                    variant="ghost"
                    type="button"
                    (click)="pending.set(null)"
                    [disabled]="busy()"
                  >
                    <nabs-action-icon action="cancel" />
                    {{ t()('cancel') }}
                  </button>
                </div>
              </form>
            }
          }
          @case ('accept') {
            <p class="mt-0 mb-3">{{ t()('quotationAcceptNote') }}</p>
            <div class="flex flex-wrap gap-2">
              <button
                hlmBtn
                type="button"
                (click)="decide(saved, 'accept')"
                [disabled]="busy()"
              >
                <nabs-action-icon action="confirm" />
                {{ acceptLabel(saved, 'quotationAcceptConfirm') }}
              </button>
              <button
                hlmBtn
                variant="ghost"
                type="button"
                (click)="pending.set(null)"
                [disabled]="busy()"
              >
                <nabs-action-icon action="cancel" />
                {{ t()('cancel') }}
              </button>
            </div>
          }
          @case ('decline') {
            <p class="mt-0 mb-3">{{ t()('quotationDeclineNote') }}</p>
            <div class="flex flex-wrap gap-2">
              <button
                hlmBtn
                type="button"
                (click)="decide(saved, 'decline')"
                [disabled]="busy()"
              >
                <nabs-action-icon action="stop" />
                {{ t()('quotationDeclineConfirm') }}
              </button>
              <button
                hlmBtn
                variant="ghost"
                type="button"
                (click)="pending.set(null)"
                [disabled]="busy()"
              >
                <nabs-action-icon action="cancel" />
                {{ t()('cancel') }}
              </button>
            </div>
          }
          @case ('convert') {
            <div id="quotation-convert">
              <p class="mt-0 mb-3">
                {{
                  t()(
                    saved.status === 'issued'
                      ? 'quotationAcceptConvertNote'
                      : 'quotationConvertNote'
                  )
                }}
              </p>
              <label hlmLabel class="mb-3 grid justify-items-start gap-2">
                {{ t()('quotationConvertDeliveryDate') }}
                <nabs-date-field [formControl]="deliveryDate" [min]="today()" />
              </label>
              <div class="flex flex-wrap gap-2">
                <button
                  hlmBtn
                  data-step="confirm"
                  type="button"
                  (click)="convert(saved)"
                  [disabled]="busy()"
                >
                  <nabs-action-icon action="confirm" />
                  {{ acceptLabel(saved, 'quotationConvertConfirm') }}
                </button>
                <button
                  hlmBtn
                  variant="ghost"
                  type="button"
                  (click)="pending.set(null)"
                  [disabled]="busy()"
                >
                  <nabs-action-icon action="cancel" />
                  {{ t()('cancel') }}
                </button>
              </div>
            </div>
          }
        }
      </ng-template>
    }
  `,
})
export class SalesQuotationDetail {
  // "When can we deliver?" for the goods lines (core#714): a read only;
  // the date is typed into the quotation or order as usual.
  protected readonly deliveryOpen = signal(false);
  protected readonly deliveryLines = computed(() => {
    const permissions = this.api.grant()?.permissions ?? [];
    const lines = (this.working()?.lines ?? [])
      .filter((line) => line.unit === 'EA')
      .map((line) => ({
        sku: line.sku,
        name: line.name,
        revision: line.product_revision,
        quantity: line.pieces,
      }));
    return lines.length &&
      lines.length <= 50 &&
      deliveryDateGrants.every((grant) => permissions.includes(grant))
      ? lines
      : null;
  });
  private readonly api = inject(ArticleApi);
  private readonly preferences = inject(Preferences);
  protected readonly t = this.preferences.t;
  protected readonly quotations = statuses.quotation;
  protected readonly ordersRoute = salesOrdersRoute;
  // Documents check the owner read again; the grant only hides the section.
  protected readonly documentScope = computed(() => this.api.grant());
  private readonly has = (permission: string) =>
    this.api.grant()?.permissions.includes(permission) ?? false;
  protected readonly canReadDocuments = computed(() =>
    this.has(documentReadGrant),
  );
  protected readonly canReadOrders = computed(() => this.api.canReadSales());
  protected readonly scopeQuery = computed(() =>
    recordScopeQuery(this.api.grant()),
  );
  private readonly route = inject(ActivatedRoute);
  private readonly path = toSignal(this.route.url, { requireSync: true });
  /** Opened from the calculations: the same record, seen from there. */
  protected readonly asCalculation = computed(
    () =>
      `/${this.path()[0]?.path}/${this.path()[1]?.path}` === calculationsRoute,
  );
  private readonly query = toSignal(this.route.queryParamMap, {
    requireSync: true,
  });
  private readonly scope = computed(() => {
    // A bare quotation number (a bookmark, core#855) opens in the selected
    // company.
    const grant = this.api.grant();
    if (!this.query().keys.length && isQuotationNumber(this.path()[2]?.path))
      return grant
        ? {
            tenant_id: grant.tenant_id.toLowerCase(),
            organization_id: grant.organization_id.toLowerCase(),
          }
        : null;
    return this.query().keys.length === 2
      ? recordLinkScope(this.query())
      : 'invalid';
  });
  protected readonly scopeLabel = computed(() => {
    const scope = this.scope();
    return scope && scope !== 'invalid' ? this.api.scopeLabel(scope) : null;
  });
  private readonly access = computed(() => {
    const id = this.path()[2]?.path;
    const scope = this.scope();
    if (
      !id ||
      (!isArticleId(id) && !isQuotationNumber(id)) ||
      !scope ||
      scope === 'invalid' ||
      this.path().some((segment) => Object.keys(segment.parameters).length > 0)
    )
      return { error: 'recordScopeDenied' } as const;
    if (!this.api.freshCredential())
      return { error: 'quotationSignIn' } as const;
    const error = recordScopeStatus(
      scope,
      this.api.grant(),
      this.api.grants(),
      quotationGrants.read,
    );
    if (error) return { error };
    if (this.asCalculation() && !this.has(calculationGrants.read))
      return { error: 'calcDenied' } as const;
    const reference: string = id;
    return {
      id: isQuotationNumber(reference) ? reference : reference.toLowerCase(),
      context: this.api.scopedContext(),
    };
  });
  private readonly retry = signal(0);
  private readonly result = linkedSignal<
    ReturnType<SalesQuotationDetail['access']>,
    QuotationRead | null
  >({ source: this.access, computation: () => null });
  protected readonly quotation = computed(() => {
    const result = this.result();
    return result?.kind === 'found' ? result.quotation : null;
  });
  /** What the page shows and changes: the next version while there is one. */
  protected readonly working = computed(() => {
    const saved = this.quotation();
    return saved?.draft?.offer ?? saved?.offer ?? null;
  });
  protected readonly tab = signal<Tab>('offer');
  private readonly calculation = viewChild(QuotationCalculation);
  /** A template has no offer, so neither its tab nor the way to the invoice. */
  protected readonly isTemplate = computed(
    () => this.calculation()?.isTemplate() ?? false,
  );
  // A quotation with one version and no calculation is just the offer.
  protected readonly tabs = computed(() => {
    const saved = this.quotation();
    const tabs: { id: Tab; label: Message }[] = [];
    if (this.has(calculationGrants.read))
      tabs.push({ id: 'calculation', label: 'calcTabCalculation' });
    tabs.push({ id: 'offer', label: 'calcTabOffer' });
    if (saved && (saved.version > 1 || saved.draft))
      tabs.push({ id: 'versions', label: 'calcTabVersions' });
    return tabs;
  });
  /** Whether the assistant may suggest texts for the packages here. */
  protected readonly mayWord = computed(() => {
    const saved = this.quotation();
    return (
      !!saved &&
      (saved.status === 'draft' || !!saved.draft) &&
      this.has(calculationGrants.write) &&
      this.has(quotationGrants.draft)
    );
  });
  protected readonly editing = signal(false);
  protected readonly pending = signal<Pending>(null);
  protected readonly answering = signal(false);
  protected readonly busy = signal(false);
  protected readonly actionMessage = signal<Message | null>(null);
  protected readonly formMessage = signal<Message | null>(null);
  // Why Sales refused the changed offer, in words naming the customer.
  private readonly formRefusal = linkedSignal<Message | null, Refusal | null>({
    source: this.formMessage,
    computation: () => null,
  });
  protected readonly formDetail = computed(() =>
    refusalText(this.t(), this.formRefusal()),
  );
  // Why Sales refused the last step; a new message clears it.
  private readonly actionRefusal = linkedSignal<Message | null, Refusal | null>(
    { source: this.actionMessage, computation: () => null },
  );
  protected readonly actionNotice = computed(() => {
    const message = this.actionMessage();
    return message
      ? (refusalText(this.t(), this.actionRefusal()) ?? this.t()(message))
      : '';
  });
  /** A new customer without an address holds the issue back. */
  protected readonly addressMissing = computed(() =>
    this.actionRefusal()?.code === 'sales-customer-address-missing'
      ? this.quotation()?.offer.customer
      : null,
  );
  protected readonly partnersRoute = partnersRoute;
  protected readonly pdfBusy = signal(false);
  protected readonly pdfMessage = signal<Message | null>(null);
  protected readonly issueForm = new FormGroup({
    validThrough: new FormControl('', { nonNullable: true }),
  });
  // Optional requested delivery date for the order (core#657).
  protected readonly deliveryDate = new FormControl('', { nonNullable: true });
  private conversion?: { key: string; command: string };
  private controller?: AbortController;
  private readonly now = signal(Date.now());
  protected readonly actions = computed(() => {
    const saved = this.quotation();
    if (!saved || this.busy()) return [];
    const writeDraft =
      this.has(quotationGrants.draft) && this.api.canReadPartners();
    const actions: ('edit' | 'version' | NonNullable<Pending>)[] = [];
    if (saved.status === 'draft' || saved.draft) {
      if (writeDraft) actions.push('edit');
      // An empty offer waits for its lines.
      if (this.has(quotationGrants.issue) && this.working()?.lines.length)
        actions.push('issue');
    }
    if (this.has(quotationGrants.draft) && versionStartable(saved))
      actions.push('version');
    // Conversion creates the confirmed order, so one step records the
    // acceptance and creates the order when the user may do both.
    const convert =
      this.has(quotationGrants.convert) &&
      this.has(quotationGrants.orderDraft) &&
      this.has(quotationGrants.orderConfirm);
    if (quotationOpen(saved, this.now()) && this.has(quotationGrants.decide))
      actions.push(convert ? 'convert' : 'accept', 'decline');
    if (saved.status === 'accepted' && !saved.conversion && convert)
      actions.push('convert');
    return actions;
  });
  protected readonly crumbs = computed(() => parentCrumbs(this.parent()));
  protected readonly parent = computed(() => ({
    label: this.t()(
      this.asCalculation() ? 'calculations' : 'salesQuotationList',
    ),
    route: [this.asCalculation() ? calculationsRoute : salesQuotationsRoute],
    queryParams: this.scopeQuery(),
  }));
  // The sales flow this quotation starts. Progress comes from Sales: the
  // quotation's status and its recorded conversion, never from page visits.
  protected readonly stages = computed(() => {
    const t = this.t();
    const saved = this.quotation();
    const scope = this.scopeQuery();
    const order = saved?.conversion;
    return salesProcess(t, {
      quotation: {
        state:
          saved?.status === 'accepted'
            ? 'done'
            : saved?.status === 'declined' || saved?.status === 'expired'
              ? 'blocked'
              : saved
                ? 'current'
                : undefined,
      },
      order: {
        link:
          order && scope && this.canReadOrders()
            ? { route: [salesOrdersRoute, order.orderId], queryParams: scope }
            : null,
        // Until the customer has declined or the quotation has expired,
        // the order is simply still ahead.
        state: order
          ? 'current'
          : saved?.status === 'declined' || saved?.status === 'expired'
            ? 'unavailable'
            : undefined,
      },
    });
  });
  // The current position is the first task the owner reports as open.
  protected readonly nextTask = computed(
    () =>
      this.tasks().find((task) => task.state === 'open')?.id ??
      // After a refusal or the deadline, the next version is the way on.
      (this.actions().includes('version') ? 'decision' : undefined),
  );
  protected readonly tasks = computed(() => {
    const t = this.t();
    const saved = this.quotation();
    if (!saved) return [];
    const issued = !!saved.issuance;
    const open = quotationOpen(saved, this.now());
    const decision = saved.decision;
    // The process bar's names; a finished phase folds into one line.
    const phases = { quotation: t('stageQuotation'), order: t('stageOrder') };
    const tasks: WorkTask[] = [
      {
        id: 'offer',
        phase: phases.quotation,
        label: t('taskOffer'),
        icon: salesDefinitions.quotation.icon,
        fragment: 'quotation-offer',
        state: 'done',
        done: { at: saved.createdAt },
      },
      {
        id: 'issue',
        phase: phases.quotation,
        label: t('taskIssue'),
        icon: LucideSend,
        state: issued && !saved.draft ? 'done' : 'open',
        // The customer can still take the issued version meanwhile.
        done: saved.issuance && {
          at: saved.issuance.issuedAt,
          by: this.actor(saved.issuance.issuedBy, saved.issuance.issuedByName),
        },
      },
      {
        id: 'decision',
        phase: phases.quotation,
        label: t('taskDecision'),
        icon: LucideUserCheck,
        state: decision
          ? 'done'
          : open
            ? 'open'
            : saved.status === 'expired'
              ? 'blocked'
              : undefined,
        done: decision && {
          at: decision.decidedAt,
          outcome: t(this.quotations[decision.outcome].label),
          by: this.actor(decision.recordedBy, decision.recordedByName),
        },
      },
      {
        id: 'order',
        phase: phases.order,
        label: t('taskOrder'),
        icon: salesDefinitions.order.icon,
        ...(saved.conversion && this.canReadOrders() && this.scopeQuery()
          ? {
              route: [salesOrdersRoute, saved.conversion.orderId],
              queryParams: this.scopeQuery(),
            }
          : {}),
        state: saved.conversion
          ? 'done'
          : saved.status === 'accepted'
            ? 'open'
            : saved.status === 'declined' || saved.status === 'expired'
              ? 'unavailable'
              : undefined,
        done: saved.conversion && {
          at: saved.conversion.convertedAt,
          by: this.actor(
            saved.conversion.convertedBy,
            saved.conversion.convertedByName,
          ),
        },
      },
    ];
    if (this.canReadDocuments())
      tasks.push({
        id: 'documents',
        label: t('taskDocuments'),
        icon: LucideFiles,
        fragment: 'quotation-documents',
        state: 'optional',
      });
    return tasks;
  });
  private readonly stepActions = (() => {
    const t = this.t;
    const symbols = {
      edit: 'edit',
      issue: 'publish',
      accept: 'confirm',
      decline: 'stop',
      convert: 'create',
      version: 'copy',
    } as const;
    const make = (
      id: 'edit' | 'version' | NonNullable<Pending>,
      label: Message | (() => Message),
      primary: boolean | (() => boolean) = true,
    ): StepAction => ({
      id,
      symbol: symbols[id],
      get label() {
        return t()(typeof label === 'function' ? label() : label);
      },
      get primary() {
        return typeof primary === 'function' ? primary() : primary;
      },
    });
    // With two versions about, the button says which one goes out.
    const label = () => {
      const draft = this.quotation()?.draft;
      return draft
        ? t()('versionIssue').replace('{version}', `${draft.version}`)
        : t()('quotationIssue');
    };
    return {
      edit: make('edit', 'quotationEdit', false),
      issue: {
        id: 'issue',
        symbol: symbols.issue,
        primary: true,
        get label() {
          return label();
        },
      } satisfies StepAction,
      accept: make('accept', 'quotationAccept'),
      decline: make('decline', 'quotationDecline', false),
      version: make('version', 'versionStart', false),
      convert: make('convert', () =>
        this.quotation()?.status === 'issued'
          ? 'quotationAcceptConvert'
          : 'quotationConvert',
      ),
    };
  })();
  /** Commands for what the page shows, the main one first. */
  protected readonly ownActions = computed(() => {
    const answers = this.quotation()?.draft ? answerSteps : [];
    return this.offered(
      (['issue', 'convert', 'accept', 'decline', 'edit', 'version'] as const)
        // An answer to the issued version stands next to that version.
        .filter((id) => !answers.some((answer) => answer === id)),
    );
  });
  protected readonly answerActions = computed(() =>
    this.quotation()?.draft ? this.offered(answerSteps) : [],
  );
  /** The open step answers the issued version while the next is written. */
  protected readonly answers = computed(
    () =>
      !!this.quotation()?.draft &&
      answerSteps.some((step) => step === this.pending()),
  );
  private offered(ids: readonly ReturnType<typeof this.actions>[number][]) {
    const actions = this.pending() ? [] : this.actions();
    return ids.flatMap((id) =>
      actions.includes(id) ? [this.stepActions[id]] : [],
    );
  }
  /** What the customer answers to: "V1 · €132,800.00 · valid until …". */
  protected answered({ version, offer, issuance }: Quotation) {
    const format = this.format();
    return [
      `V${version}`,
      format.money(offer.total, offer.currency),
      ...(issuance
        ? [
            `${this.t()('quotationValidUntil')} ${format.date(issuance.validThrough)}`,
          ]
        : []),
    ].join(' · ');
  }
  protected answerLabel(version: number) {
    return this.t()('quotationAnswer').replace('{version}', `${version}`);
  }
  protected onStep(id: string) {
    // Giving up a form returns to the answers it came from.
    this.answering.set(this.answerActions().some((a) => a.id === id));
    if (id === 'edit') this.startEdit();
    else if (id === 'version') this.nextVersion();
    else this.pending.set(id as Pending);
    // The order takes the date the customer asked for unless changed here.
    const requested = this.quotation()?.offer.deliveryDate;
    if (id === 'convert' && !this.deliveryDate.value && requested)
      if (requested >= this.today()) this.deliveryDate.setValue(requested);
  }
  protected readonly reference = computed(() => {
    const saved = this.quotation();
    if (!saved)
      return this.t()(this.asCalculation() ? 'calculation' : 'quotation');
    return (
      saved.issuance?.number ??
      this.t()(saved.calculationOnly ? 'calculation' : 'quotationUnnumbered')
    );
  });
  protected readonly party = computed(() => {
    const saved = this.quotation();
    return saved ? quotationParty(saved.offer) : '';
  });
  // The version the page shows, as the customer reads it. The calculation
  // offers its own export.
  private readonly exportOffer = offerExport(() => {
    const saved = this.quotation();
    return saved && this.tab() === 'offer' && this.working()?.lines.length
      ? {
          path: `/v1/sales/quotations/${saved.id}/versions/${saved.draft?.version ?? saved.version}`,
        }
      : null;
  });
  private readonly customerField = viewChild(QuotationCustomer);
  protected chooseCustomer() {
    this.customerField()?.focusField();
  }
  protected readonly message = computed<Message | null>(() => {
    const error = this.access().error;
    if (error) return error;
    switch (this.result()?.kind) {
      case 'found':
        return null;
      case 'denied':
        return 'quotationReadRequired';
      case 'missing':
        return 'quotationMissing';
      case 'unavailable':
        return 'quotationUnavailable';
      default:
        return 'busy';
    }
  });
  protected readonly format = inject(Values).format;
  protected readonly lineKey = (line: QuotationLine) =>
    String(this.working()?.lines.indexOf(line));
  protected readonly lineColumns = computed(
    (): RecordColumn<QuotationLine>[] => {
      const t = this.t();
      const format = this.format();
      const saved = this.working();
      const currency = saved?.currency;
      const gross = saved?.pricesIncludeVat ?? false;
      return [
        {
          key: 'product',
          label: t('quotationLineProduct'),
          header: true,
          wrap: true,
          sort: (line) => line.name,
        },
        {
          key: 'pieces',
          sort: (line) => Number(line.pieces),
          // Hours of services and pieces of goods share the column.
          label: t(
            saved?.lines.some((line) => line.unit !== 'EA')
              ? 'salesQuantity'
              : 'planningPieces',
          ),
          numeric: true,
          value: (line) => format.quantity(line.pieces, line.unit),
        },
        {
          key: 'price',
          sort: (line) => Number(line.unit_price),
          label: format.priceLabel('salesUnitPrice', gross),
          numeric: true,
          value: (line) =>
            format.unitPrice(
              line.unit_price,
              line.price_per,
              line.unit,
              currency,
            ),
        },
        ...(saved && this.hasLineDiscount(saved)
          ? [
              {
                key: 'discount',
                sort: (line: QuotationLine) =>
                  line.discount_percent == null
                    ? null
                    : Number(line.discount_percent),
                label: t('quotationLineDiscount'),
                numeric: true,
                value: (line: QuotationLine) =>
                  line.discount_percent === null
                    ? '–'
                    : format.percent(line.discount_percent),
              },
            ]
          : []),
        {
          key: 'net',
          sort: (line) => Number(line.net),
          label: t(gross ? 'quotationLineGross' : 'quotationLineNet'),
          numeric: true,
          value: (line) => format.money(line.net, currency),
        },
      ];
    },
  );

  constructor() {
    inject(WorkspaceRecords).watch(() => {
      const saved = this.quotation();
      return saved
        ? {
            area: 'salesQuotations',
            route: saved.calculationOnly
              ? [calculationsRoute, saved.id]
              : [salesQuotationsRoute, saved.issuance?.number ?? saved.id],
            label: `${this.reference()} · ${this.party()}`,
          }
        : null;
    });
    inject(AssistantPanel).about(() => {
      const number = this.quotation()?.issuance?.number;
      return number ? { kind: 'quotation', code: number } : null;
    });
    inject(DocumentTitle).record(() => {
      const saved = this.quotation();
      return saved
        ? (saved.issuance?.number ??
            // Several drafts can be open: the name tells the tabs apart.
            [this.reference(), this.party()].filter(Boolean).join(' · '))
        : undefined;
    });
    // A link can name the view, or a section of it as the work steps do.
    const view = toSignal(this.route.fragment);
    const record = computed(() => this.path()[2]?.path);
    effect(() => {
      record();
      const named = view()?.split('-')[0];
      this.tab.set(
        named === 'versions'
          ? 'versions'
          : named === 'offer' || named === 'quotation'
            ? 'offer'
            : named === 'calculation' || this.asCalculation()
              ? 'calculation'
              : 'offer',
      );
    });
    effect((onCleanup) => {
      const access = this.access();
      this.retry();
      this.editing.set(false);
      this.busy.set(false);
      this.pending.set(null);
      this.actionMessage.set(null);
      if (!access.id || !this.api.credentialStillCurrent()) return;
      this.result.set(null);
      const controller = new AbortController();
      this.controller = controller;
      onCleanup(() => controller.abort());
      void readQuotation(
        access.id,
        this.api.requestHeaders(),
        controller.signal,
      ).then((result) => {
        if (!controller.signal.aborted && this.access() === access) {
          this.now.set(Date.now());
          this.result.set(result);
        }
      });
    });
  }

  protected hasLineDiscount(offer: QuotationOffer) {
    return offer.lines.some((line) => line.discount_percent !== null);
  }

  /** Another view of the page changed the quotation. */
  protected show(quotation: Quotation) {
    this.now.set(Date.now());
    this.result.set({ kind: 'found', quotation });
    // The versions tab goes with the only version left.
    if (!this.tabs().some(({ id }) => id === this.tab())) this.tab.set('offer');
  }

  private nextVersion() {
    const saved = this.quotation();
    if (!saved) return;
    void this.run(
      (signal) => startVersion(saved, this.api.requestHeaders(), signal),
      'action',
    );
  }

  protected versionLabel(version: number) {
    return this.t()('calcVersion').replace('{version}', `${version}`);
  }

  protected draftNote(version: number, next: number) {
    return `${this.t()('versionDraftNote')} ${this.t()('versionDraftOver')}`
      .replaceAll('{next}', `${next}`)
      .replaceAll('{version}', `${version}`);
  }

  protected issueNote({ version, draft }: Quotation) {
    return draft
      ? this.t()('versionIssueNote')
          .replaceAll('{next}', `${draft.version}`)
          .replaceAll('{version}', `${version}`)
      : this.t()('quotationIssueNote');
  }

  /** The last button says when accepting drops the version being written. */
  protected acceptLabel(
    { version, draft, status }: Quotation,
    label: 'quotationAcceptConfirm' | 'quotationConvertConfirm',
  ) {
    return draft && status === 'issued'
      ? this.t()('versionAcceptOverDraft')
          .replace('{version}', `${version}`)
          .replace('{next}', `${draft.version}`)
      : this.t()(label);
  }

  protected today() {
    const now = new Date();
    return new Date(now.getTime() - now.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 10);
  }

  // Sales records the actor's name with the step (core#699); older steps
  // have only the actor ID, and the session names only the current actor.
  protected actor(id: string, name: string | null) {
    if (name) return this.t()('quotationByName').replace('{name}', name);
    return id === this.api.actorId()
      ? this.t()('quotationByYou')
      : this.t()('quotationByOtherActor');
  }

  protected retryRead() {
    this.retry.update((attempt) => attempt + 1);
  }

  protected startEdit() {
    this.formMessage.set(null);
    this.actionMessage.set(null);
    this.editing.set(true);
  }

  private async run(
    action: (signal: AbortSignal) => Promise<QuotationCommand>,
    target: 'form' | 'action',
  ) {
    const controller = this.controller;
    if (!controller || this.busy()) return;
    const report = target === 'form' ? this.formMessage : this.actionMessage;
    this.busy.set(true);
    report.set('busy');
    const result = await action(controller.signal);
    if (controller.signal.aborted) return;
    this.busy.set(false);
    if (result.kind === 'saved') {
      report.set(null);
      this.editing.set(false);
      this.pending.set(null);
      this.now.set(Date.now());
      this.result.set({ kind: 'found', quotation: result.quotation });
      return;
    }
    report.set(this.failure(result.kind));
    (target === 'action' ? this.actionRefusal : this.formRefusal).set(
      result.refusal ?? null,
    );
  }

  private failure(
    kind: 'missing' | 'conflict' | 'invalid' | 'denied' | 'unavailable',
  ): Message {
    switch (kind) {
      case 'conflict':
        return 'quotationStale';
      case 'invalid':
        return 'quotationInvalid';
      case 'denied':
        return 'quotationWriteDenied';
      case 'missing':
        return 'quotationMissing';
      default:
        return 'unavailable';
    }
  }

  protected update(saved: Quotation, offer: QuotationOfferInput) {
    void this.run(
      (signal) =>
        updateQuotation(saved, offer, this.api.requestHeaders(), signal),
      'form',
    );
  }

  protected issue(saved: Quotation) {
    // Sales ends the day where the company is.
    const field = this.issueForm.controls.validThrough;
    const day = field.value;
    if (field.invalid) return;
    if (!day || day < this.today()) {
      this.actionMessage.set('quotationValidityInvalid');
      return;
    }
    void this.run(
      (signal) => issueQuotation(saved, day, this.api.requestHeaders(), signal),
      'action',
    ).then(() => {
      // Sales says what else is missing, such as the customer's address.
      if (this.actionMessage() === 'quotationInvalid' && !this.actionRefusal())
        this.actionMessage.set('quotationValidityInvalid');
    });
  }

  protected decide(saved: Quotation, outcome: 'accept' | 'decline') {
    void this.run(
      (signal) =>
        decideQuotation(saved, outcome, this.api.requestHeaders(), signal),
      'action',
    );
  }

  protected async convert(quotation: Quotation) {
    const controller = this.controller;
    if (!controller || this.busy() || this.deliveryDate.invalid) return;
    const date = this.deliveryDate.value;
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      this.actionMessage.set('quotationConvertRefused');
      return;
    }
    this.busy.set(true);
    this.actionMessage.set('busy');
    let saved = quotation;
    // An open offer is accepted first; if the conversion then fails, the
    // accepted quotation stays and the same step only converts.
    if (saved.status === 'issued') {
      const accepted = await decideQuotation(
        saved,
        'accept',
        this.api.requestHeaders(),
        controller.signal,
      );
      if (controller.signal.aborted) return;
      if (accepted.kind !== 'saved') {
        this.busy.set(false);
        this.actionMessage.set(this.failure(accepted.kind));
        this.actionRefusal.set(accepted.refusal ?? null);
        return;
      }
      saved = accepted.quotation;
      this.result.set({ kind: 'found', quotation: saved });
    }
    // Keep the command for this reviewed revision and date so a retry returns
    // the same order; Sales requires a retry to repeat the delivery date.
    const key = `${saved.id}:${saved.revision}:${date}`;
    if (this.conversion?.key !== key)
      this.conversion = { key, command: crypto.randomUUID() };
    const result = await convertQuotation(
      saved,
      { command: this.conversion.command, deliveryDate: date || undefined },
      this.api.requestHeaders(),
      controller.signal,
    );
    if (controller.signal.aborted) return;
    this.busy.set(false);
    if (result.kind === 'converted') {
      this.actionMessage.set(null);
      this.pending.set(null);
      this.retryRead();
      return;
    }
    if (result.kind === 'conflict') this.conversion = undefined;
    this.actionMessage.set(
      result.kind === 'invalid'
        ? 'quotationConvertRefused'
        : this.failure(result.kind),
    );
    this.actionRefusal.set(result.refusal ?? null);
  }

  // The PDF is read with the session's credentials and shown from memory;
  // the Workspace neither stores it nor attaches it to Documents.
  protected async openPdf(saved: Quotation) {
    const controller = this.controller;
    if (!controller || this.pdfBusy()) return;
    this.pdfBusy.set(true);
    this.pdfMessage.set('busy');
    const result = await readQuotationPdf(
      saved,
      this.api.requestHeaders(),
      controller.signal,
    );
    this.pdfBusy.set(false);
    if (controller.signal.aborted) return;
    if (result.kind !== 'ready') {
      this.pdfMessage.set(
        result.kind === 'denied'
          ? 'quotationReadRequired'
          : result.kind === 'draft'
            ? 'quotationPdfDraft'
            : result.kind === 'missing'
              ? 'quotationMissing'
              : 'quotationPdfUnavailable',
      );
      return;
    }
    this.pdfMessage.set(null);
    openPdfBlob(result.pdf);
  }
}
