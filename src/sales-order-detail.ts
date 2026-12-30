import { RecordIcon } from './record-icon';
import { ArticleVersionBadge } from './article-version';
import { LinePicture } from './line-picture';
import { AssistantPanel } from './assistant-panel';
import { RecordLink } from './record-link';
import { RecordTags } from './record-tags';
import { MailConversation } from './mail-conversation';
import {
  evidenceLink,
  isPurchaseOrder,
  OrderRisk,
  reasonEvidence,
} from './order-risk';
import type { RecordStage } from './record-file-api';
import { PriceBreakNote } from './price-break-note';
import { ActionIcon, RowAction } from './action-icon';
import { ActionGroup } from './action-group';
import { NgTemplateOutlet } from '@angular/common';
import { WorkspaceRecords } from './workspace-records';
import {
  DestroyRef,
  Component,
  computed,
  effect,
  inject,
  afterNextRender,
  Injector,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  LucideClipboardCheck,
  LucideFiles,
  LucideBan,
  LucideCalendarCheck,
  LucideWrench,
  LucideTriangleExclamationPoint,
} from '@lucide/angular';
import {
  ArticleApi,
  isArticleId,
  purchaseOrderRead,
  salesOrderRead,
} from './article-api';
import { MasterDataGlossary } from './master-data-glossary';
import { BusinessDocuments } from './business-documents';
import { documentReadGrant } from './documents-api';
import type { Message } from './messages';
import { OrderSupply } from './order-supply';
import {
  assemblySummary,
  OrderAssembly,
  readOrderAssembly,
  type AssemblyNotice,
  type OrderAssemblyInfo,
} from './order-assembly';
import { assemblyOrdersRoute } from './assembly-order-api';
import { Preferences } from './preferences';
import { WorkingTimeButton } from './working-time-button';
import { RecordCell, RecordList, type RecordColumn } from './record-list';
import { recordTitle } from './record-texts';
import { dayCount, status, Values } from './values';
import { partnerRead, partnersRoute } from './partner-api';
import { ProcessStrip } from './process-strip';
import { salesDefinitions, salesProcess } from './process-stages';
import { RecordHead } from './record-head';
import { RecordLayout } from './record-layout';
import { TaskNavigator, type WorkTask } from './task-navigator';
import {
  recordLinkScope,
  recordScopeQuery,
  recordScopeStatus,
} from './record-links';
import {
  isOrderNumber,
  readSalesOrderDetail,
  salesOrderKindParam,
  salesOrdersRoute,
  readSalesOrderPdf,
  salesOrderPdfPath,
  type SalesLine,
  type SalesOrder,
} from './sales-api';
import { openPdfBlob } from './owner-pdf';
import { SalesOrderConfirm } from './sales-order-confirm';
import { whileVisible } from './while-visible';
import { OrderChangeHeld } from './order-change-held';
import { SalesOrderDetails } from './sales-order-details';
import { SalesOrderActions, type ActionOrder } from './sales-order-actions';
import { quotationGrants, salesQuotationsRoute } from './sales-quotation-api';
import { RecordMail } from './record-mail';
import { OrderPurchasing } from './order-purchasing';
import { OrderRemainder } from './order-remainder';
import {
  changeSalesOrder,
  salesOrderChangeGrant,
} from './sales-order-command-api';
import { deliveryDateGrants } from './delivery-date-api';
import { DeliveryAbroadNote } from './delivery-abroad';
import { DeliveryDateProposal } from './delivery-date-proposal';
import { FormattedText } from './formatted-text';
import { OrderServices } from './order-services';
import { readTimeline } from './record-file-api';
import { salesInvoicesRoute } from './sales-invoice-api';
import { canIssueInvoices, OrderInvoicing } from './order-invoicing';
import { OrderShipping } from './order-shipping';
import {
  matchesShipment,
  orderShippingGrants,
  readOrderShipments,
  type Shipment,
} from './order-shipping-api';
import { stepBy } from './actor-name';
import { orderPurchasingGrants } from './order-purchasing-api';
import { Feedback, PageHeading, parentCrumbs, StatusLabel } from './ui';
import { DocumentTitle } from './document-title';
import { OrderViews } from './order-views';
import { salesOrderFileSegment } from './sales-order-flow';

/** How often an open order is read again, in milliseconds. */
const refreshEvery = 5_000;
type ReadResult = Awaited<ReturnType<typeof readSalesOrderDetail>>;

@Component({
  imports: [
    RecordHead,
    RecordIcon,
    ArticleVersionBadge,
    DeliveryAbroadNote,
    WorkingTimeButton,
    RecordLink,
    LinePicture,
    RecordTags,
    OrderRisk,
    MailConversation,
    LucideTriangleExclamationPoint,
    ActionIcon,
    PriceBreakNote,
    ActionGroup,
    NgTemplateOutlet,
    RowAction,
    HlmButtonImports,
    BusinessDocuments,
    Feedback,
    PageHeading,
    RecordLayout,
    TaskNavigator,
    OrderSupply,
    OrderAssembly,
    OrderRemainder,
    DeliveryDateProposal,
    FormattedText,
    OrderServices,
    OrderInvoicing,
    ProcessStrip,
    RouterLink,
    StatusLabel,
    OrderPurchasing,
    OrderShipping,
    OrderViews,
    OrderChangeHeld,
    SalesOrderActions,
    SalesOrderConfirm,
    SalesOrderDetails,
    RecordCell,
    RecordMail,
    RecordList,
  ],
  template: `
    <nabs-page-heading
      [title]="orderReference() || t()('salesOrderDetail')"
      [crumbs]="crumbs()"
      [subtitle]="subtitle()"
    >
      @if (order(); as saved) {
        <nabs-working-time-button kind="sales_order" [record]="saved.id" />
      }
    </nabs-page-heading>
    @if (order(); as saved) {
      <nabs-order-views [orderId]="saved.id" current="order" />
    }
    @if (!order()?.internal) {
      <nabs-process-strip
        [label]="t()('salesNavigation')"
        [stages]="stages()"
        current="order"
      />
    }
    @if (message(); as status) {
      <nabs-feedback [message]="t()(status)" />
      @if (status === 'recordScopeSelect' && scopeLabel(); as label) {
        <p>{{ label }}</p>
      }
      @if (status === 'salesOrderUnavailable') {
        <button hlmBtn variant="outline" type="button" (click)="retryRead()">
          <nabs-action-icon action="retry" />
          {{ t()('salesRetryOrder') }}
        </button>
      }
    }
    @if (order(); as saved) {
      <nabs-record-layout>
        <nabs-task-navigator
          aside
          id="sales-order-tasks"
          [label]="t()('recordTasks')"
          [tasks]="tasks()"
          [current]="nextTask()"
        />
        <!-- Why an order of own assembly is at risk, e.g. a late part. Other
             orders say it at their delivery date. -->
        @if (saved.status === 'confirmed' && hasGoods()) {
          <nabs-order-risk
            [silent]="!assemblyLines().length"
            [orderId]="saved.id"
            [revision]="saved.revision"
            (found)="stageItem.set($event)"
          >
            @if (assemble()) {
              <button
                hlmBtn
                type="button"
                aria-haspopup="dialog"
                (click)="assembly()?.create()"
              >
                <nabs-action-icon action="assemble" />
                {{ t()('assemblyCreate') }}
              </button>
            } @else if (orderParts()) {
              <button
                hlmBtn
                type="button"
                aria-controls="order-purchasing"
                (click)="purchasing()?.openProposal()"
              >
                <nabs-action-icon action="review" />
                {{ t()('orderPurchasingPropose') }}
              </button>
            } @else if (buildParts()) {
              <button
                hlmBtn
                type="button"
                aria-controls="order-purchasing"
                (click)="purchasing()?.show()"
              >
                <nabs-action-icon action="assemble" />
                {{ t()('orderPurchasingBuild') }}
              </button>
            } @else if (latePurchase(); as late) {
              <a
                hlmBtn
                [routerLink]="late.route"
                [queryParams]="late.queryParams"
              >
                <nabs-action-icon action="next" />
                {{ late.label }}
              </a>
            } @else if (dateOpen()) {
              <button
                hlmBtn
                type="button"
                aria-controls="sales-order-delivery-date"
                (click)="openProposal()"
              >
                <nabs-action-icon action="deliveryDate" />
                {{ t()('deliveryPropose') }}
              </button>
            }
          </nabs-order-risk>
        }
        @if (saved.status !== 'cancelled' && !saved.internal) {
          <nabs-delivery-abroad [customerId]="saved.customer.id" />
        }
        <section
          id="sales-order-facts"
          class="min-w-0 rounded-lg border bg-card p-4 text-card-foreground [overflow-wrap:anywhere]"
          aria-labelledby="sales-order-status"
        >
          @let editor = orderEditor();
          @let rest = remainder();
          @let mailer = orderMail();
          @let propose = dateOpen();
          @let buy = nextTask() === 'reservation' && partsToOrder();
          @let reserve =
            nextTask() === 'reservation' &&
            !buy &&
            (reservationTarget() || lineLinks()?.reservation);
          <!-- The late part's purchase order leads above. -->
          @let editing =
            !!editor?.mode() ||
            deliveryOpen() ||
            !!purchasing()?.proposalOpen() ||
            (!!assemblyLines().length && !assemble() && !!latePurchase());
          @let commands =
            [
              assemble() ? assembleCommand : null,
              openAssembly() ? assemblyCommand : null,
              invoiceable() ? invoice : null,
              shippable() ? ship : null,
              !assemblyLines().length && latePurchase() ? openPurchase : null,
              buy ? parts : null,
              reserve ? reservation : null,
              propose && dateHelps() ? date : null,
              editor?.canChange() && !saved.internal ? change : null,
              saved.status !== 'draft' && !saved.internal ? pdf : null,
              mailer?.canSend() ? mail : null,
              propose && !dateHelps() ? date : null,
              prebillable() ? prebill : null,
            ].filter((command) => command !== null);
          @let primary = commands.at(0) ?? null;
          <!-- One contextual primary, at most two outlined secondaries, the
               rest behind the three-dot menu. -->
          @let secondaries = commands.slice(1, 3);
          @let overflow = commands.slice(3);
          <ng-template #assembleCommand>
            <button
              hlmBtn
              [variant]="
                primary === assembleCommand && !editing ? 'default' : 'outline'
              "
              type="button"
              aria-haspopup="dialog"
              (click)="assembly()?.create()"
            >
              <nabs-action-icon action="assemble" />
              {{ t()('assemblyCreate') }}
            </button>
          </ng-template>
          <!-- Built already in part: the work goes on in the assembly order. -->
          <ng-template #assemblyCommand>
            @if (openAssembly(); as open) {
              <a
                hlmBtn
                [variant]="
                  primary === assemblyCommand && !editing
                    ? 'default'
                    : 'outline'
                "
                [routerLink]="[assemblyRoute, open.id]"
                [queryParams]="scopeQuery()"
              >
                <nabs-action-icon action="assemble" />
                {{ t()('assemblyOrderOpen') }}
              </a>
            }
          </ng-template>
          <ng-template #openPurchase>
            @if (latePurchase(); as target) {
              <a
                hlmBtn
                [variant]="
                  primary === openPurchase && !editing ? 'default' : 'outline'
                "
                [routerLink]="target.route"
                [queryParams]="target.queryParams"
              >
                <nabs-action-icon action="next" />
                {{ target.label }}
              </a>
            }
          </ng-template>
          <ng-template #ship>
            <button
              hlmBtn
              [variant]="primary === ship && !editing ? 'default' : 'outline'"
              type="button"
              aria-controls="sales-order-shipping"
              (click)="startShipping()"
            >
              <nabs-action-icon action="dispatch" />
              {{ t()('orderShippingStart') }}
            </button>
          </ng-template>
          <ng-template #invoice>
            <button
              hlmBtn
              [variant]="
                primary === invoice && !editing ? 'default' : 'outline'
              "
              type="button"
              aria-controls="sales-order-invoicing"
              (click)="invoicing()?.show()"
            >
              <nabs-action-icon action="invoice" />
              {{ t()('invoiceCreate') }}
            </button>
          </ng-template>
          <ng-template #prebill>
            <button
              hlmBtn
              variant="outline"
              type="button"
              aria-controls="sales-order-invoicing"
              [attr.aria-expanded]="prebilling()"
              (click)="startPrebilling()"
            >
              <nabs-action-icon action="invoice" />
              {{ t()('invoiceProgressStart') }}
            </button>
          </ng-template>
          <ng-template #parts>
            <button
              hlmBtn
              [variant]="primary === parts && !editing ? 'default' : 'outline'"
              type="button"
              aria-controls="order-purchasing"
              (click)="purchasing()?.openProposal()"
            >
              <nabs-action-icon action="review" />
              {{ t()('orderPurchasingPropose') }}
            </button>
          </ng-template>
          <ng-template #reservation>
            @if (reservationTarget(); as target) {
              <a
                hlmBtn
                [variant]="
                  primary === reservation && !editing ? 'default' : 'outline'
                "
                [routerLink]="target.route"
                [queryParams]="target.queryParams"
              >
                <nabs-action-icon action="reservation" />
                {{ t()('reservationLink') }}
              </a>
            } @else {
              <button
                hlmBtn
                [variant]="
                  primary === reservation && !editing ? 'default' : 'outline'
                "
                type="button"
                (click)="focusLines()"
              >
                <nabs-action-icon action="reservation" />
                {{ t()('reservationLink') }}
              </button>
            }
          </ng-template>
          <ng-template #date>
            <button
              hlmBtn
              id="sales-order-propose"
              [variant]="primary === date && !editing ? 'default' : 'outline'"
              type="button"
              [attr.aria-expanded]="deliveryOpen()"
              (click)="deliveryOpen.set(!deliveryOpen())"
            >
              <nabs-action-icon action="deliveryDate" />
              {{ t()('deliveryPropose') }}
            </button>
          </ng-template>
          <ng-template #change>
            @if (editor && editor.canChange()) {
              <button
                hlmBtn
                [variant]="
                  primary === change && !editing && saved.status !== 'draft'
                    ? 'default'
                    : 'outline'
                "
                type="button"
                [attr.aria-expanded]="editor.mode() === 'change'"
                aria-controls="sales-order-change"
                [disabled]="editor.busy()"
                (click)="editor.open('change')"
              >
                <nabs-action-icon action="edit" />
                {{ t()('salesOrderChange') }}
              </button>
            }
          </ng-template>
          <ng-template #pdf>
            <button
              hlmBtn
              [variant]="primary === pdf && !editing ? 'default' : 'outline'"
              type="button"
              (click)="openPdf(saved.id)"
              [disabled]="pdfBusy()"
            >
              <nabs-action-icon action="file" />
              {{ t()('salesOrderOpenPdf') }}
            </button>
          </ng-template>
          <ng-template #mail>
            <button
              hlmBtn
              [variant]="primary === mail && !editing ? 'default' : 'outline'"
              type="button"
              aria-haspopup="dialog"
              [disabled]="mailer?.busy()"
              (click)="mailer?.prepare()"
            >
              <nabs-action-icon action="mail" />
              {{ t()('mailSendCustomer') }}
            </button>
          </ng-template>
          <nabs-record-head
            headingId="sales-order-status"
            [caption]="
              format().priceLabel('salesOrderTotal', saved.pricesIncludeVat)
            "
            [figure]="
              saved.internal
                ? null
                : format().money(saved.total, saved.currency)
            "
          >
            <nabs-status-label
              state
              [tone]="
                saved.status === 'confirmed'
                  ? 'success'
                  : saved.status === 'cancelled'
                    ? 'warning'
                    : 'neutral'
              "
              [icon]="salesStatus('salesOrder', saved.status).icon"
            >
              {{ t()(salesStatus('salesOrder', saved.status).label) }}
            </nabs-status-label>
            @if (late()) {
              <nabs-status-label state tone="error">{{
                t()('salesOrderLate')
              }}</nabs-status-label>
            }
            <p class="m-0" [class.text-destructive]="late()">
              <span [class.text-muted-foreground]="!late()"
                >{{ t()('salesDeliveryDate') }}:</span
              >
              {{
                saved.deliveryDate
                  ? format().date(saved.deliveryDate)
                  : t()('salesNoDeliveryDate')
              }}
            </p>
            @if (lateSupply(); as reason) {
              <p
                id="sales-order-late"
                class="m-0 flex items-start gap-1.5 font-medium"
              >
                <svg
                  lucideTriangleExclamationPoint
                  class="mt-0.5 size-4 shrink-0 text-warning"
                  aria-hidden="true"
                ></svg>
                <span>{{ reason }}</span>
              </p>
            }
            <div action class="grid gap-2 empty:hidden">
              @if (saved.status === 'draft') {
                <div class="flex flex-wrap items-center gap-2">
                  <nabs-sales-order-confirm
                    [order]="saved"
                    (confirmed)="retryRead()"
                  />
                </div>
              }
              <nabs-action-group class="empty:hidden">
                <ng-container [ngTemplateOutlet]="primary" />
                @if (secondaries.length) {
                  <ng-template #secondary>
                    @for (command of secondaries; track command) {
                      <ng-container [ngTemplateOutlet]="command" />
                    }
                  </ng-template>
                }
                @if (
                  overflow.length ||
                  canEditDetails() ||
                  (editor && editor.canCancel()) ||
                  (rest && rest.canCancel())
                ) {
                  <ng-template #more>
                    @for (command of overflow; track command) {
                      <ng-container [ngTemplateOutlet]="command" />
                    }
                    @if (canEditDetails()) {
                      <button
                        hlmBtn
                        variant="outline"
                        type="button"
                        aria-haspopup="dialog"
                        (click)="orderDetails()?.open()"
                      >
                        <nabs-action-icon action="edit" />
                        {{ t()('orderDetailsEdit') }}
                      </button>
                    }
                    @if (editor && editor.canCancel()) {
                      <button
                        hlmBtn
                        variant="outline"
                        type="button"
                        [attr.aria-expanded]="editor.mode() === 'cancel'"
                        aria-controls="sales-order-cancel"
                        [disabled]="editor.busy()"
                        (click)="editor.open('cancel')"
                      >
                        <nabs-action-icon action="stop" />
                        {{ t()('salesOrderCancel') }}
                      </button>
                    }
                    @if (rest && rest.canCancel()) {
                      <button
                        hlmBtn
                        variant="outline"
                        type="button"
                        [attr.aria-expanded]="rest.opened()"
                        aria-controls="sales-order-remainder"
                        [disabled]="rest.busy()"
                        (click)="rest.opened.set(!rest.opened())"
                      >
                        <nabs-action-icon action="stop" />
                        {{ t()('remainderCancel') }}
                      </button>
                    }
                  </ng-template>
                }
              </nabs-action-group>
            </div>
          </nabs-record-head>
          <dl
            class="m-0 grid grid-cols-[fit-content(45%)_minmax(0,1fr)] gap-x-4 gap-y-2 [&_dt]:text-muted-foreground"
          >
            @if (saved.internal) {
              <dt>{{ t()('orderInternal') }}</dt>
              <dd>{{ t()('orderInternalHint') }}</dd>
            } @else {
              <dt>{{ t()('customer') }}</dt>
              <dd>
                @let customerLink = partnerLink(saved.customer.id);
                @if (customerLink) {
                  <a
                    [routerLink]="customerLink"
                    [queryParams]="partnerScope()"
                    >{{ saved.customer.name }}</a
                  >
                } @else {
                  {{ saved.customer.name }}
                }
                ·
                <bdi class="font-mono text-muted-foreground">{{
                  saved.customer.code
                }}</bdi>
              </dd>
            }
            @if (saved.customerReference; as reference) {
              <dt>{{ t()('customerReference') }}</dt>
              <dd>{{ reference }}</dd>
            }
            @if (
              saved.deliveryPlace?.elsewhere && saved.deliveryPlace;
              as place
            ) {
              <dt>{{ t()('orderDeliveryPlace') }}</dt>
              <dd>
                @if (place.name) {
                  {{ place.name }}<br />
                }
                {{ place.street }}, {{ place.postal_code }} {{ place.city }},
                {{ place.country }}
              </dd>
            }
            @if (saved.discount || saved.lines.length > 1) {
              <dt>
                {{
                  format().priceLabel(
                    'quotationSubtotal',
                    saved.pricesIncludeVat
                  )
                }}
              </dt>
              <dd>
                {{ format().money(saved.subtotal, saved.currency) }}
              </dd>
            }
            @if (saved.discount; as discount) {
              <dt>
                {{ t()('quotationDocumentDiscount') }}
                ({{ format().percent(discount.percent) }})
              </dt>
              <dd>− {{ format().money(discount.amount, saved.currency) }}</dd>
            }
            <dt>{{ t()('tags') }}</dt>
            <dd>
              <nabs-record-tags
                kind="order"
                [id]="saved.id"
                [tags]="saved.tags"
              />
            </dd>
          </dl>
          @if (saved.cancellation; as cancellation) {
            <h3>{{ t()('salesCancellation') }}</h3>
            <dl
              class="m-0 grid grid-cols-[fit-content(45%)_minmax(0,1fr)] gap-x-4 gap-y-2 [&_dt]:text-muted-foreground"
            >
              <dt>{{ t()('salesCancellationReason') }}</dt>
              <dd class="whitespace-pre-line">{{ cancellation.reason }}</dd>
              <dt>{{ t()('salesCancelledAt') }}</dt>
              <dd>
                {{ format().instant(cancellation.cancelledAt) }}
              </dd>
            </dl>
          }
          <nabs-order-change-held [order]="saved" />
          <nabs-sales-order-details [order]="saved" (saved)="retryRead()" />
          @if (actionOrder(); as editable) {
            <nabs-sales-order-actions
              [order]="editable"
              (saved)="retryRead()"
            />
          }
          @if (saved.status !== 'draft') {
            <nabs-feedback
              [tone]="pdfMessage() === 'busy' ? 'neutral' : 'error'"
              [message]="pdfMessage() ? t()(pdfMessage()!) : ''"
            />
          }
          @if (
            saved.status === 'confirmed' &&
            saved.orderNumber &&
            saved.customer.id &&
            !saved.internal
          ) {
            <!-- The order confirmation goes to the customer's contact; the
                 mails about the order show in the Mail section below. -->
            <nabs-record-mail
              [record]="{ kind: 'sales-order', id: saved.id }"
              [number]="saved.orderNumber"
              [partnerId]="saved.customer.id"
              [attachmentPath]="orderPdfPath(saved.id)"
              [showButton]="false"
              purpose="sales"
              [references]="[
                {
                  kind: 'sales-order',
                  id: saved.id,
                  number: saved.orderNumber,
                },
                { kind: 'partner', id: saved.customer.id },
              ]"
              audience="customer"
            />
          }
          <nabs-order-remainder [order]="saved" (saved)="retryRead()" />
          @if (propose) {
            @if (deliveryOpen()) {
              <nabs-delivery-date-proposal
                id="sales-order-delivery-date"
                [question]="{
                  kind: 'order',
                  orderId: saved.id,
                  revision: saved.revision,
                }"
                [canUse]="canSetDate()"
                [saving]="dateMessage() === 'busy'"
                (use)="useDate($event)"
                [assemblable]="assemblableSkus()"
                (assemble)="assembleSku($event)"
              />
            }
            @if (dateMessage(); as notice) {
              <nabs-feedback
                [tone]="
                  notice === 'busy' || notice === 'deliverySaved'
                    ? 'neutral'
                    : 'error'
                "
                [message]="t()(notice)"
              />
              <!-- A new date is news for the customer: the mail is the next step. -->
              @if (notice === 'deliverySaved' && mailer?.canSend()) {
                <nabs-action-group class="mt-3">
                  <ng-container [ngTemplateOutlet]="mail" />
                </nabs-action-group>
              }
            }
          }
        </section>
        @if (saved.line; as line) {
          <section
            class="min-w-0 rounded-lg border bg-card p-4 text-card-foreground [overflow-wrap:anywhere]"
            aria-labelledby="sales-order-line"
          >
            <h2 class="mt-0 mb-3 text-base font-semibold" id="sales-order-line">
              {{ t()('salesOrderLine') }}
            </h2>
            <dl
              class="m-0 grid grid-cols-[fit-content(45%)_minmax(0,1fr)] gap-x-4 gap-y-2 [&_dt]:text-muted-foreground"
            >
              <dt>{{ t()('salesArticleVersion') }}</dt>
              <dd class="flex items-center gap-3">
                <nabs-line-picture [sku]="line.sku" />
                <div class="min-w-0">
                  @if (line.name) {
                    {{ line.name }}
                  }
                  <span class="block font-mono text-xs text-muted-foreground"
                    >{{ line.sku
                    }}<nabs-article-version
                      [label]="line.offeredVersion ?? line.product_revision"
                  /></span>
                  @if (line.text; as text) {
                    <nabs-formatted-text
                      class="mt-1 text-muted-foreground"
                      [text]="text"
                    />
                  }
                </div>
              </dd>
              <dt>{{ t()('planningPieces') }}</dt>
              <dd>{{ format().quantity(line.pieces, line.unit) }}</dd>
              <dt>
                {{
                  format().priceLabel('salesUnitPrice', saved.pricesIncludeVat)
                }}
              </dt>
              <dd>
                {{
                  format().unitPrice(
                    line.unit_price,
                    line.price_per,
                    line.unit,
                    saved.currency
                  )
                }}
              </dd>
              @if (line.discount_percent; as discount) {
                <dt>{{ t()('quotationLineDiscount') }}</dt>
                <dd>{{ format().percent(discount) }}</dd>
              }
              @if (assemblyOf(line.id); as built) {
                <dt>{{ t()('assemblySection') }}</dt>
                <dd>
                  <ng-container
                    [ngTemplateOutlet]="assemblyCell"
                    [ngTemplateOutletContext]="{ $implicit: built }"
                  />
                </dd>
              }
            </dl>
          </section>
        }
        @if (!saved.line && !saved.internal) {
          <section
            id="sales-order-line-items"
            class="min-w-0 rounded-lg border bg-card p-4 text-card-foreground [overflow-wrap:anywhere]"
            aria-labelledby="sales-order-lines"
          >
            <h2
              class="mt-0 mb-3 text-base font-semibold"
              id="sales-order-lines"
            >
              {{ t()('salesOrderLines') }}
            </h2>
            <nabs-record-list
              listId="sales-orders.lines"
              [caption]="t()('salesOrderLines')"
              [hideCaption]="true"
              [columns]="lineColumns()"
              [rows]="saved.lines"
              [key]="lineKey()"
            >
              <ng-template
                [nabsCellOf]="saved.lines"
                nabsCell="product"
                let-line
              >
                <div class="flex items-center gap-3">
                  <nabs-line-picture [sku]="line.sku" />
                  <div class="min-w-0">
                    @if (line.name) {
                      {{ line.name }}
                    }
                    <span class="block font-mono text-xs text-muted-foreground"
                      ><nabs-record-link kind="article" [ref]="line.sku">{{
                        line.sku
                      }}</nabs-record-link
                      ><nabs-article-version
                        [label]="line.offeredVersion ?? line.product_revision"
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
              <ng-template [nabsCellOf]="saved.lines" nabsCell="price" let-line>
                {{
                  format().unitPrice(
                    line.unit_price,
                    line.price_per,
                    line.unit,
                    saved.currency
                  )
                }}
                <nabs-price-break-note
                  [from]="line.price_break_from"
                  [unit]="line.unit"
                  [manual]="line.manual_price && !!line.sku"
                />
              </ng-template>
              <ng-template
                [nabsCellOf]="saved.lines"
                nabsCell="assembly"
                let-line
              >
                @if (assemblyOf(line.id); as built) {
                  <ng-container
                    [ngTemplateOutlet]="assemblyCell"
                    [ngTemplateOutletContext]="{ $implicit: built }"
                  />
                }
              </ng-template>
              <ng-template [nabsCellOf]="saved.lines" nabsCell="links" let-line>
                @if (line.id && line.unit === 'EA' && lineLinks(); as links) {
                  @if (links.reservation) {
                    <a
                      nabsRowAction="reservation"
                      [label]="t()('reservationLink')"
                      [routerLink]="[
                        salesOrdersRoute,
                        saved.id,
                        'reservations',
                        line.id,
                      ]"
                      [queryParams]="links.reservation"
                    ></a>
                  }
                }
              </ng-template>
            </nabs-record-list>
          </section>
        }
        <ng-template #assemblyCell let-built>
          @for (order of built.assemblies; track order.id) {
            <a
              class="block"
              [routerLink]="[assemblyRoute, order.id]"
              [queryParams]="scopeQuery()"
              ><nabs-record-icon
                class="me-1.5 align-[-0.15em]"
                kind="assembly-order"
              />{{ order.number }}</a
            >
            <span class="block text-xs text-muted-foreground">{{
              summary(order)
            }}</span>
          }
          @if (built.toBuild > 0) {
            <span class="block text-muted-foreground">{{
              t()('assemblyToBuild').replace('{count}', built.toBuild)
            }}</span>
          }
        </ng-template>
        <!-- What the order waits for comes first; the rest keeps its order. -->
        @for (area of areas(); track area) {
          @switch (area) {
            @case ('assembly') {
              @if (
                saved.status === 'confirmed' && assemblyInfo();
                as assemblyState
              ) {
                <nabs-order-assembly
                  id="sales-order-assembly"
                  [info]="assemblyState"
                  [orderId]="saved.id"
                  [orderNumber]="saved.orderNumber ?? null"
                  [primary]="nextTask() === 'assembly' && !assemble()"
                  [notice]="assemblyNotice()"
                  (changed)="assemblyNotice.set($event); retryRead()"
                />
              }
            }
            @case ('shipment') {
              @if (
                saved.status === 'confirmed' &&
                hasGoods() &&
                (saved.fulfillment || canReadShipping())
              ) {
                <nabs-order-shipping
                  id="sales-order-shipping"
                  [order]="saved"
                  [history]="shipmentHistory()"
                  [historyMessage]="historyMessage()"
                  (retryHistory)="retryHistory()"
                  [recorded]="lastShipment()"
                  (shipped)="afterShipment($event)"
                />
              }
            }
            @case ('invoice') {
              @if (invoiceable() || (prebillable() && prebilling())) {
                <nabs-order-invoicing
                  id="sales-order-invoicing"
                  [order]="saved"
                  (closed)="prebilling.set(false)"
                />
              }
            }
            @case ('services') {
              @if (services().length) {
                <nabs-order-services
                  id="sales-order-services"
                  [order]="saved"
                  (changed)="serviceDone($event)"
                />
              }
            }
            @case ('reservation') {
              @if (
                saved.status !== 'draft' && hasGoods() && canReadPurchasing()
              ) {
                <nabs-order-purchasing
                  [orderId]="saved.id"
                  [revision]="saved.revision ?? null"
                  [cancelled]="saved.status === 'cancelled'"
                  [late]="lateSupply()"
                  [assemblable]="assemblableSkus()"
                  [assembled]="assembledSkus()"
                  (assemble)="assembleSku($event)"
                  (changed)="risk()?.reload()"
                />
              }
            }
          }
        }
        @if (
          saved.status === 'confirmed' && canReadSupply() && saved.line?.id;
          as lineId
        ) {
          <nabs-order-supply
            [orderId]="saved.id"
            [lineId]="lineId"
            [revision]="saved.revision ?? null"
            [delivery]="lineDelivery(saved, lineId)"
          />
        }
        @if (!saved.internal) {
          <nabs-mail-conversation
            id="sales-order-mail"
            sectionId="sales-order-mail"
            [reference]="{ kind: 'sales-order', id: saved.id }"
            [also]="
              saved.quotationId
                ? [{ kind: 'sales-quotation', id: saved.quotationId }]
                : []
            "
            [partnerId]="saved.customer.id"
          />
        }
        @if (canReadDocuments()) {
          <nabs-business-documents
            id="sales-order-documents"
            kind="sales-order"
            [entityId]="saved.id"
            [scope]="documentScope()"
          />
        }
      </nabs-record-layout>
    }
  `,
})
export class SalesOrderDetail {
  private readonly api = inject(ArticleApi);
  // Documents check the owner read again; the grant only hides the section.
  protected readonly documentScope = computed(() => this.api.grant());
  protected readonly canReadDocuments = computed(
    () => this.api.grant()?.permissions.includes(documentReadGrant) ?? false,
  );
  private readonly route = inject(ActivatedRoute);
  private readonly preferences = inject(Preferences);
  protected readonly t = this.preferences.t;
  protected readonly format = inject(Values).format;
  protected readonly lineColumns = computed((): RecordColumn<SalesLine>[] => {
    const t = this.t();
    const format = this.format();
    const order = this.order();
    const currency = order?.currency;
    const gross = order?.pricesIncludeVat ?? false;
    return [
      {
        key: 'product',
        label: t('salesArticleVersion'),
        header: true,
        wrap: true,
        sort: (line) => line.name ?? line.sku,
      },
      {
        key: 'pieces',
        sort: (line) => Number(line.pieces),
        // Hours of services and pieces of goods share the column.
        label: t(this.services().length ? 'salesQuantity' : 'planningPieces'),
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
      ...(order?.lines.some((line) => line.discount_percent)
        ? [
            {
              key: 'discount',
              sort: (line: SalesLine) =>
                line.discount_percent == null
                  ? null
                  : Number(line.discount_percent),
              label: t('quotationLineDiscount'),
              numeric: true,
              value: (line: SalesLine) =>
                line.discount_percent
                  ? format.percent(line.discount_percent)
                  : '–',
            },
          ]
        : []),
      {
        key: 'net',
        sort: (line) => (line.net == null ? null : Number(line.net)),
        label: t(gross ? 'quotationLineGross' : 'quotationLineNet'),
        numeric: true,
        value: (line) => (line.net ? format.money(line.net, currency) : '–'),
      },
      ...(this.assemblyLines().length
        ? [{ key: 'assembly', label: t('assemblySection') }]
        : []),
      ...(this.lineLinks()
        ? [
            {
              key: 'links',
              label: t('salesOrderLineFollowUp'),
              hiddenLabel: true,
            },
          ]
        : []),
    ];
  });
  protected readonly lineKey = computed(() => {
    const lines = this.order()?.lines ?? [];
    return (line: SalesLine) => line.id ?? String(lines.indexOf(line));
  });
  protected readonly salesStatus = status;
  protected readonly salesOrdersRoute = salesOrdersRoute;
  protected readonly pdfBusy = signal(false);
  protected readonly pdfMessage = signal<Message | null>(null);
  private pdfController: AbortController | null = null;
  protected readonly reservationScope = computed(() => {
    const grant = this.api.grant();
    return grant?.permissions.includes(orderPurchasingGrants.reservation)
      ? recordScopeQuery(grant)
      : undefined;
  });
  private readonly path = toSignal(this.route.url, { requireSync: true });
  private readonly query = toSignal(this.route.queryParamMap, {
    requireSync: true,
  });
  private readonly orderKind = computed(() =>
    salesOrderKindParam(this.query()),
  );
  private readonly scope = computed(() => {
    const kind = this.orderKind();
    // A bare order number (a bookmark, core#855) opens in the selected company.
    const grant = this.api.grant();
    if (!this.query().keys.length && isOrderNumber(this.path()[2]?.path))
      return grant
        ? {
            tenant_id: grant.tenant_id.toLowerCase(),
            organization_id: grant.organization_id.toLowerCase(),
          }
        : null;
    return kind !== 'invalid' && this.query().keys.length === (kind ? 3 : 2)
      ? recordLinkScope(this.query())
      : 'invalid';
  });
  protected readonly scopeLabel = computed(() => {
    const scope = this.scope();
    return scope && scope !== 'invalid' ? this.api.scopeLabel(scope) : null;
  });
  private readonly access = computed(() => {
    const id = this.path()[2]?.path;
    // A link may name the order number instead of the ID (core#855).
    const byNumber = isOrderNumber(id);
    const scope = this.scope();
    const kind = this.orderKind();
    if (
      !id ||
      (!isArticleId(id) && !byNumber) ||
      scope === 'invalid' ||
      kind === 'invalid' ||
      this.path().some((segment) => Object.keys(segment.parameters).length > 0)
    )
      return { error: 'recordScopeDenied' } as const;
    if (!this.api.freshCredential())
      return { error: 'salesOrderSignIn' } as const;
    const error = recordScopeStatus(
      scope,
      this.api.grant(),
      this.api.grants(),
      salesOrderRead,
    );
    if (error) return { error };
    if (!scope && !this.api.canReadSales())
      return { error: 'recordScopeDenied' } as const;
    const reference: string = id;
    return {
      id: byNumber ? reference : reference.toLowerCase(),
      context: this.api.scopedContext(),
    };
  });
  private readonly retry = signal(0);
  private readonly result = linkedSignal<
    ReturnType<SalesOrderDetail['access']>,
    ReadResult | null
  >({
    source: this.access,
    computation: () => null,
  });
  protected readonly order = computed(() => {
    const result = this.result();
    return result?.kind === 'found' ? result.order : null;
  });
  protected readonly scopeQuery = computed(() => {
    const scope = this.scope();
    return scope && scope !== 'invalid'
      ? recordScopeQuery(this.api.grant())
      : undefined;
  });
  protected readonly partnerScope = computed(() =>
    this.api.grant()?.permissions.includes(partnerRead)
      ? this.scopeQuery()
      : undefined,
  );
  protected partnerLink(id: string | undefined) {
    return id && this.partnerScope() ? [partnersRoute, id, 'file'] : null;
  }
  protected readonly canReadSupply = this.api.canReadReservation;
  /** What Sales says was ordered and shipped on the line. */
  protected lineDelivery(
    order: {
      fulfillment: SalesOrder['fulfillment'];
      lines: readonly { id?: string; pieces: string }[];
    },
    lineId: string,
  ) {
    const line = order.fulfillment?.lines.find((row) => row.lineId === lineId);
    if (line)
      return { ordered: line.ordered, shipped: line.shipped, open: line.open };
    const ordered = order.lines.find((row) => row.id === lineId)?.pieces;
    return ordered ? { ordered, shipped: null, open: null } : null;
  }
  // Procurement checks both grants again; they only show the section.
  protected readonly canReadPurchasing = computed(() => {
    const held = this.api.grant()?.permissions ?? [];
    return (
      held.includes(orderPurchasingGrants.read) &&
      held.includes(orderPurchasingGrants.reservation)
    );
  });
  // Inventory checks both grants again; they only show the section.
  protected readonly canReadShipping = computed(() => {
    const held = this.api.grant()?.permissions ?? [];
    return (
      held.includes(orderShippingGrants.read) &&
      held.includes(orderShippingGrants.ship)
    );
  });
  // One scoped Inventory read supplies both the shipper and the actual
  // article versions, including for partial deliveries.
  protected readonly shipmentHistory = signal(new Map<string, Shipment>());
  protected readonly historyMessage = signal<Message | null>(null);
  private readonly historyAttempt = signal(0);
  protected retryHistory() {
    this.historyAttempt.update((attempt) => attempt + 1);
  }
  /** What Inventory still reserves for the order's lines: `ready` when some
   * of it can ship, `reserved` when nothing open is missing. */
  private readonly supply = linkedSignal({
    source: this.access,
    computation: (): { ready: boolean; reserved: boolean } | null => null,
  });
  protected readonly shipping = viewChild(OrderShipping);
  /** Goods are reserved and the person may ship them. */
  protected readonly shippable = computed(
    () =>
      this.nextTask() === 'shipment' &&
      !!this.supply()?.ready &&
      this.canReadShipping(),
  );
  protected startShipping() {
    this.shipping()?.start();
    document
      .getElementById('sales-order-shipping')
      ?.scrollIntoView({ block: 'start' });
  }
  private readonly lastShipped = computed(() => {
    const order = this.order();
    const shipments = order?.fulfillment?.shipments ?? [];
    if (order?.fulfillment?.status !== 'shipped' || !shipments.length)
      return null;
    const last = shipments.reduce((latest, shipment) =>
      Date.parse(shipment.shippedAt) > Date.parse(latest.shippedAt)
        ? shipment
        : latest,
    );
    return { id: last.id, at: last.shippedAt };
  });
  private readonly readHistory = effect((onCleanup) => {
    this.historyAttempt();
    const order = this.order();
    const deliveries = order?.fulfillment?.shipments;
    const held = this.api.grant()?.permissions ?? [];
    this.shipmentHistory.set(new Map());
    this.historyMessage.set(null);
    // Until everything is shipped the same read says what is reserved.
    const open =
      order?.status === 'confirmed' &&
      this.hasGoods() &&
      order.fulfillment?.status !== 'shipped';
    if (
      !order ||
      !(deliveries?.length || open) ||
      !held.includes(orderShippingGrants.read)
    )
      return;
    const controller = new AbortController();
    onCleanup(() => controller.abort());
    if (deliveries?.length) this.historyMessage.set('busy');
    void readOrderShipments(
      order.id.toLowerCase(),
      this.api.requestHeaders(),
      controller.signal,
    ).then((result) => {
      if (controller.signal.aborted || !this.api.credentialStillCurrent())
        return;
      if (result.kind === 'ok') {
        const { lines } = result.value;
        this.supply.set({
          ready: lines.some((line) => line.ready !== '0'),
          reserved:
            lines.length > 0 && lines.every((line) => line.outstanding === '0'),
        });
      }
      if (!deliveries?.length) return;
      if (result.kind !== 'ok') {
        this.historyMessage.set(
          result.kind === 'denied'
            ? 'orderShippingHistoryDenied'
            : result.kind === 'missing'
              ? 'orderShippingHistoryMissing'
              : 'orderShippingHistoryUnavailable',
        );
        return;
      }
      const history = new Map<string, Shipment>();
      for (const delivery of deliveries) {
        const stock = result.value.shipments.find((entry) =>
          matchesShipment(delivery, entry),
        );
        if (stock) history.set(delivery.id, stock);
      }
      this.shipmentHistory.set(history);
      this.historyMessage.set(
        history.size === deliveries.length ? null : 'orderShippingHistoryStale',
      );
    });
  });
  // Sales learns a shipment from Inventory's event: read now and once more.
  private shipmentReread: ReturnType<typeof setTimeout> | undefined;
  private readonly stopReread = inject(DestroyRef).onDestroy(() =>
    clearTimeout(this.shipmentReread),
  );
  // Kept here: the re-read rebuilds the shipping section.
  protected readonly lastShipment = linkedSignal({
    source: this.access,
    computation: (): Shipment | null => null,
  });
  protected afterShipment(shipment: Shipment) {
    this.lastShipment.set(shipment);
    this.retryRead();
    clearTimeout(this.shipmentReread);
    this.shipmentReread = setTimeout(() => this.retryRead(), 2500);
  }
  // Per-line reservation for multi-line orders: the owner read is keyed by
  // order and line, so each line opens its own record.
  protected readonly lineLinks = computed(() => {
    const order = this.order();
    if (order?.status !== 'confirmed' || order.line || !this.hasGoods())
      return null;
    const reservation = this.canReadSupply()
      ? (this.scopeQuery() ?? null)
      : null;
    return reservation ? { reservation } : null;
  });
  // Own assembly (core#854): the lines whose article has a released BOM,
  // with their assembly orders. Kept while the order is read again.
  protected readonly assemblyRoute = assemblyOrdersRoute;
  protected readonly assembly = viewChild(OrderAssembly);
  protected readonly assemblyInfo = linkedSignal({
    source: this.access,
    computation: (): OrderAssemblyInfo | null => null,
  });
  protected readonly assemblyNotice = linkedSignal({
    source: this.access,
    computation: (): AssemblyNotice | null => null,
  });
  protected readonly assemblyLines = computed(() => {
    const info = this.assemblyInfo();
    return info?.kind === 'ok' ? info.lines : [];
  });
  protected assemblyOf(lineId: string | undefined) {
    const id = lineId?.toLowerCase();
    return this.assemblyLines().find((line) => line.lineId === id) ?? null;
  }
  protected summary(order: Parameters<typeof assemblySummary>[1]) {
    return assemblySummary(this.t(), order);
  }
  /** Lines Procurement cannot buy that the person can assemble instead. */
  protected readonly assemblableSkus = computed(() =>
    this.assemblyLines()
      .filter((line) => line.canCreate && line.toBuild > 0)
      .map((line) => line.sku),
  );
  /** What the company builds itself: never bought for the order. */
  protected readonly assembledSkus = computed(() =>
    this.assemblyLines().map((line) => line.sku),
  );
  protected assembleSku(sku: string) {
    const line = this.assemblyLines().find((entry) => entry.sku === sku);
    if (line) this.assembly()?.create(line.lineId);
  }
  /** "Create assembly" is offered while a line has pieces to assemble. */
  protected readonly assemble = computed(
    () =>
      this.order()?.status === 'confirmed' &&
      this.assemblyLines().some((line) => line.canCreate && line.toBuild > 0),
  );
  /** The assembly order to go on with once nothing is left to create. */
  protected readonly openAssembly = computed(() =>
    this.order()?.status === 'confirmed' && !this.assemble()
      ? (this.assemblyLines()
          .flatMap((line) => line.assemblies)
          .find((order) => order.state === 'open') ?? null)
      : null,
  );
  /** Every assembled line is built and nothing is left to assemble. */
  private readonly assembled = computed(() => {
    const lines = this.assemblyLines();
    return (
      lines.length > 0 &&
      lines.every(
        (line) =>
          line.toBuild === 0 &&
          line.assemblies.every((order) => order.state === 'completed'),
      )
    );
  });
  private readonly readAssembly = effect((onCleanup) => {
    const order = this.order();
    const permissions = this.api.grant()?.permissions ?? [];
    if (!order) return;
    if (order.status !== 'confirmed' || !this.hasGoods()) {
      this.assemblyInfo.set(null);
      return;
    }
    const controller = new AbortController();
    const headers = this.api.requestHeaders();
    let timer: ReturnType<typeof setTimeout> | undefined;
    onCleanup(() => {
      controller.abort();
      clearTimeout(timer);
    });
    // Right after the confirmation Inventory still has to hear of the order.
    let left = 4;
    const read = async () => {
      const info = await readOrderAssembly(
        order.id,
        order.lines,
        permissions,
        headers,
        controller.signal,
      );
      if (controller.signal.aborted || !this.api.credentialStillCurrent())
        return;
      this.assemblyInfo.set(info);
      if (info?.kind === 'ok' && info.settling && left-- > 0)
        timer = setTimeout(read, 1500);
    };
    void read();
  });
  // A link to a section of the order, e.g. "What is missing" from an
  // assembly order: the router does not scroll to fragments.
  private readonly fragment = toSignal(this.route.fragment);
  private readonly scrollToFragment = effect(() => {
    const fragment = this.fragment();
    if (!fragment || !this.order()) return;
    // "Propose delivery date" from an exception on Today opens the proposal.
    if (fragment === 'sales-order-delivery-date' && untracked(this.canPropose))
      this.deliveryOpen.set(true);
    setTimeout(() =>
      document.getElementById(fragment)?.scrollIntoView({ block: 'start' }),
    );
  });
  protected readonly orderEditor = viewChild(SalesOrderActions);
  protected readonly orderDetails = viewChild(SalesOrderDetails);
  /** Who ordered, or what an internal order is about. */
  protected readonly subtitle = computed(() => {
    const order = this.order();
    return order?.internal
      ? (order.lines[0]?.name ?? undefined)
      : order?.customer.name;
  });
  protected readonly canEditDetails = computed(() => {
    if (this.order()?.internal) return false;
    const order = this.order();
    return (
      order?.revision !== undefined &&
      order.status !== 'cancelled' &&
      !!this.api.grant()?.permissions.includes(salesOrderChangeGrant)
    );
  });
  private readonly injector = inject(Injector);
  protected readonly remainder = viewChild(OrderRemainder);
  protected readonly invoicing = viewChild(OrderInvoicing);
  protected readonly orderMail = viewChild(RecordMail);
  protected readonly orderPdfPath = salesOrderPdfPath;
  // Sales bills whole delivery notes and names the billed ones (core#858).
  protected readonly unbilled = computed(() => {
    const order = this.order();
    const billed = new Set(order?.billedShipmentIds);
    return (order?.fulfillment?.shipments ?? []).filter(
      (shipment) => !billed.has(shipment.id.toLowerCase()),
    );
  });
  // A service is billed once it is done, without a delivery note.
  protected readonly unbilledServices = computed(() => {
    const order = this.order();
    const billed = new Set(order?.billedServiceIds);
    return (order?.fulfillment?.services ?? []).filter(
      (service) => service.done && !billed.has(service.lineId.toLowerCase()),
    );
  });
  private readonly mayInvoice = computed(
    () =>
      this.order()?.status === 'confirmed' &&
      !this.order()?.internal &&
      this.order()?.revision !== undefined &&
      !!this.scopeQuery() &&
      canIssueInvoices(this.api.grant()?.permissions ?? []),
  );
  private readonly billable = computed(
    () =>
      this.mayInvoice() &&
      (!!this.order()?.fulfillment?.shipments.length ||
        !!this.order()?.fulfillment?.services.some((item) => item.done)),
  );
  /** Nothing delivered waits for its invoice, but a part of the rest can be
   * billed in advance. */
  protected readonly prebillable = computed(
    () => this.mayInvoice() && !this.invoiceable() && !this.invoiced(),
  );
  protected readonly prebilling = linkedSignal({
    source: this.order,
    computation: () => false,
  });
  protected startPrebilling() {
    this.prebilling.set(true);
    afterNextRender(() => this.invoicing()?.show(), {
      injector: this.injector,
    });
  }
  protected readonly invoiceable = computed(
    () =>
      this.billable() &&
      this.unbilled().length + this.unbilledServices().length > 0,
  );
  // Change and cancel need the owner revision and every line ID; Sales
  // decides whether the order may still change (nothing shipped).
  protected readonly actionOrder = computed<ActionOrder | null>(() => {
    const order = this.order();
    if (
      !order ||
      order.status === 'cancelled' ||
      // Sales takes no change or cancellation once something shipped or a
      // service is billed.
      !!order.fulfillment?.shipments.length ||
      order.billedServiceIds.length > 0 ||
      order.revision === undefined ||
      !this.scopeQuery()
    )
      return null;
    const lines = order.lines.flatMap((line) =>
      line.id
        ? [
            {
              id: line.id,
              sku: line.sku,
              offeredVersion: line.offeredVersion,
              name: line.name,
              pieces: line.pieces,
              unit: line.unit,
            },
          ]
        : [],
    );
    return lines.length === order.lines.length
      ? {
          id: order.id,
          revision: order.revision,
          status: order.status,
          deliveryDate: order.deliveryDate,
          pricesIncludeVat: order.pricesIncludeVat,
          lines,
        }
      : null;
  });
  // This order's own work steps; only facts the reads report set a state.
  protected readonly tasks = computed((): WorkTask[] => {
    const t = this.t();
    const order = this.order();
    if (!order) return [];
    const { status, fulfillment } = order;
    const live = status !== 'cancelled';
    const shipped = fulfillment?.status;
    const services = this.services();
    const tasks: WorkTask[] = [
      {
        id: 'order',
        phase: t('stageOrder'),
        label: t('taskOrder'),
        icon: salesDefinitions.order.icon,
        fragment: 'sales-order-facts',
        state: status === 'draft' ? 'open' : 'done',
      },
      {
        id: 'confirm',
        phase: t('stageOrder'),
        label: t('taskOrderConfirm'),
        icon: LucideClipboardCheck,
        fragment: 'sales-order-facts',
        state: status === 'confirmed' ? 'done' : live ? 'open' : 'unavailable',
      },
      ...this.deliveryTask(status),
      ...this.goodsTasks(status, shipped),
    ];
    // Services are never reserved or shipped: their own step, done once
    // every service line is.
    if (services.length)
      tasks.push({
        id: 'services',
        phase: t('taskServices'),
        label: t('taskServices'),
        icon: LucideWrench,
        fragment: 'sales-order-services',
        state: services.every((service) => service.done)
          ? 'done'
          : status === 'confirmed'
            ? 'open'
            : status === 'cancelled'
              ? 'unavailable'
              : undefined,
      });
    // Billing follows the goods and the services.
    tasks.push(...this.invoiceTask());
    if (this.canReadDocuments())
      tasks.push({
        id: 'documents',
        label: t('taskDocuments'),
        icon: LucideFiles,
        fragment: 'sales-order-documents',
        state: 'optional',
      });
    return tasks;
  });
  private goodsTasks(
    status: 'draft' | 'confirmed' | 'cancelled',
    shipped: string | undefined,
  ): WorkTask[] {
    if (!this.hasGoods()) return [];
    const t = this.t();
    return [
      {
        id: 'reservation',
        phase: t('stageReservation'),
        label: t('taskReservation'),
        icon: salesDefinitions.reservation.icon,
        route: this.reservationTarget()?.route,
        queryParams: this.reservationTarget()?.queryParams,
        fragment:
          !this.reservationTarget() && this.lineLinks()?.reservation
            ? 'sales-order-line-items'
            : undefined,
        state:
          status === 'cancelled'
            ? 'unavailable'
            : this.reserved()
              ? 'done'
              : undefined,
      },
      ...this.assemblyTask(status),
      {
        id: 'shipment',
        phase: t('stageShipment'),
        label: t('taskShipment'),
        icon: salesDefinitions.shipment.icon,
        fragment: 'sales-order-shipping',
        done: this.shipmentDone(),
        state:
          shipped === 'shipped'
            ? 'done'
            : shipped === 'partly_shipped'
              ? 'open'
              : status === 'cancelled'
                ? 'unavailable'
                : undefined,
      },
      ...this.remainderTask(shipped),
    ];
  }
  private assemblyTask(
    status: 'draft' | 'confirmed' | 'cancelled',
  ): WorkTask[] {
    if (!this.assemblyLines().length) return [];
    return [
      {
        id: 'assembly',
        phase: this.t()('stageAssembly'),
        label: this.t()('taskAssembly'),
        icon: salesDefinitions.assembly.icon,
        fragment: 'sales-order-assembly',
        state: this.assembled()
          ? 'done'
          : status === 'confirmed'
            ? 'open'
            : status === 'cancelled'
              ? 'unavailable'
              : undefined,
      },
    ];
  }
  /** Everything is reserved, or already delivered. */
  private readonly reserved = computed(
    () =>
      this.order()?.status !== 'cancelled' &&
      (this.order()?.fulfillment?.status === 'shipped' ||
        !!this.supply()?.reserved),
  );
  // Billing starts with the first delivery note or service done and is done
  // once each of them is on an invoice.
  private readonly billed = computed(
    () => this.billable() && !this.invoiceable(),
  );
  // The step itself is done once nothing is left to deliver, do or bill.
  private readonly invoiced = computed(() => {
    const fulfillment = this.order()?.fulfillment;
    return (
      this.billed() &&
      fulfillment?.status === 'shipped' &&
      fulfillment.services.every((service) => service.done)
    );
  });
  private readonly invoices = signal<readonly string[]>([]);
  /** The invoice of a billed order; several are listed in the order file. */
  private readonly invoiceLink = computed(() => {
    const [first, ...more] = this.invoices();
    const queryParams = this.scopeQuery();
    const id = this.order()?.id;
    if (!first || !id || !queryParams) return null;
    return {
      route: more.length
        ? [salesOrdersRoute, id, salesOrderFileSegment]
        : [salesInvoicesRoute, first],
      queryParams,
    };
  });
  private invoiceTask(): WorkTask[] {
    if (!this.billable()) return [];
    return [
      {
        id: 'invoice',
        phase: this.t()('stageInvoice'),
        label: this.t()(this.invoiced() ? 'taskInvoiced' : 'taskInvoice'),
        icon: salesDefinitions.invoice.icon,
        ...(this.invoiceable()
          ? { fragment: 'sales-order-invoicing' }
          : this.invoiceLink()),
        state: this.invoiced()
          ? 'done'
          : this.invoiceable()
            ? 'open'
            : undefined,
      },
    ];
  }
  private shipmentDone() {
    const last = this.lastShipped();
    if (!last) return null;
    const shipper = this.shipmentHistory().get(last.id);
    const by = shipper
      ? stepBy(this.t(), this.api.actorId(), shipper.by, shipper.byName)
      : undefined;
    return { at: last.at, ...(by ? { by } : {}) };
  }
  // Shown once something shipped and while something is open, or once a
  // rest was cancelled (done, with when and by whom).
  private remainderTask(shipped: string | undefined): WorkTask[] {
    const order = this.order();
    const last = order?.reductions.at(-1);
    if (!order || (!last && shipped !== 'partly_shipped')) return [];
    const actor = this.api.actorId();
    return [
      {
        id: 'remainder',
        phase: this.t()('stageShipment'),
        label: this.t()('taskRemainder'),
        icon: LucideBan,
        fragment: last ? 'sales-order-reductions' : 'sales-order-facts',
        state: last ? 'done' : 'optional',
        done: last
          ? {
              at: last.reducedAt,
              ...(last.reducedByName
                ? { by: last.reducedByName }
                : actor && last.reducedBy === actor
                  ? { by: this.t()('remainderYou') }
                  : {}),
            }
          : null,
      },
    ];
  }
  // Proposed delivery date (core#714): a read of stock and purchasing;
  // the order date is set only when the person uses it.
  protected readonly canPropose = computed(() => {
    const permissions = this.api.grant()?.permissions ?? [];
    return deliveryDateGrants.every((grant) => permissions.includes(grant));
  });
  /** A date is only open to propose until something shipped. */
  protected readonly dateOpen = computed(() => {
    const order = this.order();
    return (
      this.canPropose() &&
      order?.status === 'confirmed' &&
      this.hasGoods() &&
      (!order.fulfillment || order.fulfillment.status === 'not_shipped')
    );
  });
  /** With everything reserved another date is no next step. */
  protected readonly dateHelps = computed(() => this.nextTask() !== 'shipment');
  // Sales takes a date change only while nothing shipped.
  protected readonly canSetDate = computed(() => {
    const order = this.order();
    return (
      (this.api.grant()?.permissions.includes(salesOrderChangeGrant) ??
        false) &&
      order?.revision !== undefined &&
      (!order.fulfillment || order.fulfillment.status === 'not_shipped')
    );
  });
  protected readonly deliveryOpen = linkedSignal({
    source: this.access,
    computation: () => false,
  });
  /** The order's card as Sales reports it: why it is at risk, if it is. */
  protected readonly stageItem = signal<RecordStage | null>(null);
  protected readonly risk = viewChild(OrderRisk);
  /** The delivery date has passed, as Sales reports it. */
  protected readonly late = computed(() => {
    const item = this.stageItem();
    return (
      item?.record.id === this.order()?.id &&
      !!item?.reasons.some(({ key }) => key === 'sales-order.reason.late')
    );
  });
  /** What a supplier delivers after the customer's date, as Sales reports it:
   * "PRT-1 comes 6 days too late (Jan 12, 2027)". */
  protected readonly lateSupply = computed(() => {
    const item = this.stageItem();
    if (!item || item.record.id !== this.order()?.id) return '';
    const locale = this.preferences.locale();
    return item.reasons
      .filter(
        ({ key }) =>
          key === 'sales-order.reason.purchase-overdue' ||
          key === 'sales-order.reason.supply-after-due' ||
          key === 'sales-order.reason.draft-after-due',
      )
      .map((reason) => {
        if (reason.key !== 'sales-order.reason.supply-after-due')
          return recordTitle(locale, reason);
        const { supply_date: date, due_date: due } = reason.params;
        const days = (Date.parse(date) - Date.parse(due)) / 86_400_000;
        const part =
          this.purchasing()?.openArticle(reason.record?.id) ??
          reason.params['purchase_order'];
        return days > 0 && part
          ? this.t()('orderLateSupply')
              .replace('{part}', () => part)
              .replace('{days}', dayCount(days, locale, this.t()))
              .replace('{date}', this.format().date(date))
          : recordTitle(locale, reason);
      })
      .join(', ');
  });
  /** The purchase order the delivery hangs on, for whoever may read it. */
  protected readonly latePurchase = computed(() => {
    const item = this.stageItem();
    if (
      item?.record.id !== this.order()?.id ||
      !this.api.grant()?.permissions.includes(purchaseOrderRead)
    )
      return null;
    const purchase = item?.reasons
      .filter(({ severity }) => severity !== 'ok')
      .flatMap(reasonEvidence)
      .find((record) => isPurchaseOrder(record) && !!record.number);
    const link = purchase && evidenceLink(purchase, this.scopeQuery());
    return link
      ? {
          ...link,
          label: this.t()('orderLatePurchase').replace(
            '{number}',
            () => purchase.number ?? '',
          ),
        }
      : null;
  });
  /** A late part holds up one of the order's assembly orders. */
  private readonly assemblyAtRisk = computed(
    () =>
      this.stageItem()?.reasons.some(
        (reason) =>
          reason.severity !== 'ok' &&
          reason.refs?.some((ref) => ref.kind === 'assembly-order'),
      ) ?? false,
  );
  protected readonly purchasing = viewChild(OrderPurchasing);
  /** Parts are missing that this person can order. */
  protected readonly partsToOrder = computed(
    () => !!this.purchasing()?.canOrderParts(),
  );
  /** Sales names ordering the missing parts as the next step. */
  protected readonly orderParts = computed(
    () =>
      this.stageItem()?.nextStep?.key === 'sales-order.next.order-part' &&
      this.partsToOrder(),
  );
  protected readonly buildParts = computed(
    () =>
      this.stageItem()?.nextStep?.key === 'sales-order.next.order-part' &&
      this.purchasing()?.onlyAssemblies(),
  );
  protected openProposal() {
    this.deliveryOpen.set(true);
    setTimeout(() =>
      document
        .getElementById('sales-order-delivery-date')
        ?.scrollIntoView({ block: 'start' }),
    );
  }
  protected readonly dateMessage = signal<Message | null>(null);
  private dateCommand: { key: string; id: string } | null = null;
  protected async useDate(date: string) {
    const order = this.order();
    if (!order || order.revision === undefined || this.dateMessage() === 'busy')
      return;
    const key = JSON.stringify([order.id, order.revision, date]);
    if (this.dateCommand?.key !== key)
      this.dateCommand = { key, id: crypto.randomUUID() };
    this.dateMessage.set('busy');
    const result = await changeSalesOrder(
      { id: order.id, revision: order.revision, status: order.status },
      this.dateCommand.id,
      { deliveryDate: date },
      this.api.requestHeaders(),
      new AbortController().signal,
    );
    if (result.kind === 'saved') {
      this.dateCommand = null;
      this.deliveryOpen.set(false);
      this.dateMessage.set('deliverySaved');
      this.retryRead();
      return;
    }
    if (result.kind !== 'unavailable') this.dateCommand = null;
    this.dateMessage.set(
      result.kind === 'stale'
        ? 'salesOrderCommandStale'
        : result.kind === 'denied'
          ? 'salesOrderCommandDenied'
          : result.kind === 'refused'
            ? 'salesOrderCommandRefused'
            : 'salesOrderCommandUnknown',
    );
  }
  // Confirm order → Propose delivery date → Purchase: done once the order
  // has a delivery date. Without one it ends with the first delivery.
  private deliveryTask(
    status: 'draft' | 'confirmed' | 'cancelled',
  ): WorkTask[] {
    const order = this.order();
    if (
      !order ||
      !this.hasGoods() ||
      (!order.deliveryDate &&
        (status === 'confirmed' ? !this.dateOpen() : !this.canPropose()))
    )
      return [];
    return [
      {
        id: 'delivery-date',
        phase: this.t()('stageOrder'),
        label: this.t()('taskDeliveryDate'),
        icon: LucideCalendarCheck,
        fragment:
          status === 'confirmed' && this.canPropose() && !order.deliveryDate
            ? 'sales-order-propose'
            : 'sales-order-facts',
        state: order.deliveryDate
          ? 'done'
          : status === 'confirmed'
            ? 'open'
            : 'unavailable',
      },
    ];
  }
  protected readonly services = computed(
    () => this.order()?.fulfillment?.services ?? [],
  );
  protected readonly hasGoods = computed(
    () => this.order()?.lines.some((line) => line.unit === 'EA') ?? true,
  );
  protected serviceDone(order: SalesOrder) {
    this.result.set({ kind: 'found', order });
  }
  // The first open step; a confirmed order that has not shipped is at its
  // reservation.
  protected readonly nextTask = computed(() => {
    const order = this.order();
    // Own assembly: build what is still to assemble before shipping.
    if (
      order?.status === 'confirmed' &&
      this.assemblyLines().length &&
      !this.assembled() &&
      (order.deliveryDate || !this.canPropose())
    )
      return 'assembly';
    // Goods come first: open services run alongside the reservation.
    if (
      order?.status === 'confirmed' &&
      this.hasGoods() &&
      (!order.fulfillment || order.fulfillment.status === 'not_shipped')
    )
      // A date to promise comes before the reservation.
      return !order.deliveryDate && this.canPropose()
        ? 'delivery-date'
        : this.supply()?.reserved
          ? 'shipment'
          : 'reservation';
    return this.tasks().find((task) => task.state === 'open')?.id;
  });
  protected readonly areas = computed(() => {
    const order = [
      'assembly',
      'shipment',
      'invoice',
      'services',
      'reservation',
    ];
    const current = this.nextTask();
    return [
      ...order.filter((area) => area === current),
      ...order.filter((area) => area !== current),
    ];
  });
  // Where "Check reservation" leads: the single line's reservation, or the
  // order lines with their per-line links.
  protected readonly reservationTarget = computed(() => {
    const stage = this.stages().find((item) => item.id === 'reservation');
    return stage?.route
      ? { route: stage.route, queryParams: stage.queryParams }
      : null;
  });
  protected focusLines() {
    const lines = document.getElementById('sales-order-line-items');
    lines?.scrollIntoView({ block: 'start' });
    lines?.setAttribute('tabindex', '-1');
    lines?.focus({ preventScroll: true });
  }
  protected readonly crumbs = computed(() => parentCrumbs(this.parent()));
  protected readonly parent = computed(() => ({
    label: this.t()('salesOrderList'),
    route: [salesOrdersRoute],
  }));
  // The sales flow around this order. Only Sales facts set a state: the
  // order's own status. The quotation, reservation and shipment stay neutral
  // because this read does not report them.
  protected readonly stages = computed(() => {
    const t = this.t();
    const order = this.order();
    const status = order?.status;
    const scope = this.reservationScope();
    const line = order?.status === 'confirmed' ? order.line?.id : undefined;
    // An order of services only is never reserved or shipped.
    const goods = this.hasGoods();
    const quotation = order?.quotationId;
    const stages = salesProcess(
      t,
      {
        quotation: {
          state: quotation ? 'done' : undefined,
          link:
            quotation &&
            this.scopeQuery() &&
            this.api.grant()?.permissions.includes(quotationGrants.read)
              ? {
                  route: [salesQuotationsRoute, quotation],
                  queryParams: this.scopeQuery(),
                }
              : null,
        },
        order: {
          state:
            status === 'confirmed' ? 'done' : status ? 'current' : undefined,
          // Completed with the rest cancelled: nothing is open any more.
          note:
            order?.reductions.length && order.fulfillment?.status === 'shipped'
              ? t('remainderReduced')
              : order?.deliveryDate
                ? `${t('deliveryShort')} ${this.format().date(order.deliveryDate)}`
                : undefined,
        },
        // The line status holds reservation, plan, purchasing and receipts.
        reservation: {
          state: this.reserved() ? 'done' : undefined,
          link:
            order && line && scope
              ? {
                  route: [salesOrdersRoute, order.id, 'reservations', line],
                  queryParams: scope,
                }
              : null,
        },
        assembly: {
          state: this.assembled()
            ? 'done'
            : this.assemblyAtRisk()
              ? 'at_risk'
              : undefined,
          link: this.assemblyStageLink(),
        },
        shipment: {
          state: order?.fulfillment?.status === 'shipped' ? 'done' : undefined,
        },
        invoice: {
          state: this.invoiced() ? 'done' : undefined,
          link: this.invoiceLink(),
        },
      },
      this.assemblyLines().length ? 'assembly' : 'trading',
    );
    return goods
      ? stages
      : stages.filter(({ id }) => id !== 'reservation' && id !== 'shipment');
  });
  // The assembly order of the line, when there is exactly one.
  private assemblyStageLink() {
    const orders = this.assemblyLines().flatMap((line) => line.assemblies);
    const scope = this.scopeQuery();
    return orders.length === 1 && scope
      ? { route: [assemblyOrdersRoute, orders[0].id], queryParams: scope }
      : null;
  }
  protected readonly orderReference = computed(() => {
    const result = this.result();
    if (result?.kind !== 'found') return '';
    if (result.order.status === 'draft')
      return this.t()('salesUnnumberedDraft');
    return (
      result.order.orderNumber ??
      this.t()(
        result.order.orderNumber === null
          ? 'salesUnnumberedLegacy'
          : 'salesNumberUnavailable',
      )
    );
  });
  protected readonly message = computed<Message | null>(() => {
    const error = this.access().error;
    if (error) return error;
    switch (this.result()?.kind) {
      case 'found':
        return null;
      case 'denied':
        return 'salesReadRequired';
      case 'missing':
        return 'salesOrderMissing';
      case 'unavailable':
        return 'salesOrderUnavailable';
      default:
        return 'busy';
    }
  });

  constructor() {
    inject(AssistantPanel).about(() => {
      const order = this.order();
      return order?.orderNumber
        ? {
            kind: 'sales-order',
            code: order.orderNumber,
            name: order.customer.name,
          }
        : null;
    });
    inject(DocumentTitle).record(() => this.orderReference() || undefined);
    inject(WorkspaceRecords).watch(() => {
      const order = this.order();
      return order
        ? {
            area: 'salesOrders',
            route: [salesOrdersRoute, order.orderNumber ?? order.id],
            kind: 'legacy',
            label: this.orderReference(),
          }
        : null;
    });
    effect((onCleanup) => {
      const id = this.order()?.id;
      this.invoices.set([]);
      if (!id || !this.billed() || !this.api.credentialStillCurrent()) return;
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      const { signal } = controller;
      void readTimeline(`/v1/sales/timeline/sales-order/${id}`, {
        headers: this.api.requestHeaders(),
        signal,
      }).then((read) => {
        if (read.kind === 'ok' && !signal.aborted)
          this.invoices.set(
            read.value.links
              .filter(({ record }) => record.kind === 'sales-invoice')
              .map(({ record }) => record.id),
          );
      });
    });
    effect((onCleanup) => {
      const access = this.access();
      if (!access.id) return;
      onCleanup(
        whileVisible(refreshEvery, (signal) => this.refresh(access, signal))
          .stop,
      );
    });
    effect((onCleanup) => {
      const access = this.access();
      this.retry();
      this.pdfController?.abort();
      this.pdfBusy.set(false);
      this.pdfMessage.set(null);
      if (!access.id || !this.api.credentialStillCurrent()) return;
      this.result.set(null);
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      const { id } = access;
      const headers = this.api.requestHeaders();
      const { signal } = controller;
      void readSalesOrderDetail(id, headers, signal).then((result) => {
        if (
          !signal.aborted &&
          this.access() === access &&
          this.api.credentialStillCurrent()
        )
          this.result.set(result);
      });
    });
  }

  /** What others changed meanwhile, unless something is being entered here. */
  private async refresh(access: { id: string | null }, signal: AbortSignal) {
    const known = this.result();
    const entering = () =>
      !!this.orderEditor()?.mode() ||
      !!document.querySelector('.ng-dirty, [role="dialog"]');
    if (known?.kind !== 'found' || entering()) return;
    if (!access.id || !this.api.credentialStillCurrent()) return;
    const read = await readSalesOrderDetail(
      access.id,
      this.api.requestHeaders(),
      signal,
    );
    if (
      !signal.aborted &&
      read.kind === 'found' &&
      this.access() === access &&
      this.result() === known &&
      !entering() &&
      JSON.stringify(read.order) !== JSON.stringify(known.order)
    )
      this.result.set(read);
  }

  protected retryRead() {
    this.retry.update((attempt) => attempt + 1);
  }

  protected async openPdf(id: string) {
    if (this.pdfBusy()) return;
    this.pdfController?.abort();
    const controller = new AbortController();
    this.pdfController = controller;
    this.pdfBusy.set(true);
    this.pdfMessage.set('busy');
    const result = await readSalesOrderPdf(
      id,
      this.api.requestHeaders(),
      controller.signal,
    );
    if (controller.signal.aborted) return;
    this.pdfBusy.set(false);
    if (result.kind !== 'ready') {
      this.pdfMessage.set(
        result.kind === 'denied'
          ? 'salesReadRequired'
          : result.kind === 'draft'
            ? 'salesOrderPdfDraft'
            : result.kind === 'missing'
              ? 'salesOrderMissing'
              : 'salesOrderPdfUnavailable',
      );
      return;
    }
    this.pdfMessage.set(null);
    openPdfBlob(result.pdf);
  }
}

@Component({
  selector: 'nabs-sales-order-guide',
  imports: [MasterDataGlossary],
  template: `
    <p>{{ t()('scopeMeaning') }}</p>
    <p>{{ t()('salesOrderDetailIntro') }}</p>
    <p>{{ t()('salesOrderGuideStatus') }}</p>
    <nabs-master-data-glossary [entries]="['sku', 'revision', 'stockUnit']" />
  `,
})
export class SalesOrderGuide {
  protected readonly t = inject(Preferences).t;
}
