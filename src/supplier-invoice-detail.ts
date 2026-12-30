import type { PartQuantity } from './part-quantity';
import { RecordIcon } from './record-icon';
import { DateField } from './date-field';
import { AssistantPanel } from './assistant-panel';
import { MailConversation } from './mail-conversation';
import { RecordLink } from './record-link';
import { RequiredFields } from './required-fields';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import {
  LucideHandCoins,
  LucideReceiptText,
  LucideScale,
  LucideTriangleAlert,
  LucideUserCheck,
} from '@lucide/angular';
import { HlmAlertImports } from '@spartan-ng/helm/alert';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmDialog, HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmLabel } from '@spartan-ng/helm/label';
import { HlmTextarea } from '@spartan-ng/helm/textarea';
import { ActionIcon } from './action-icon';
import { ArticleApi, isArticleId } from './article-api';
import { focusField } from './entry-problem';
import { DocumentTitle } from './document-title';
import { inboundMailRoute } from './mail-api';
import type { Message } from './messages';
import { Preferences } from './preferences';
import { RecordHead } from './record-head';
import { StepActions } from './step-actions';
import { RecordLayout } from './record-layout';
import {
  TaskNavigator,
  type StepAction,
  type WorkTask,
} from './task-navigator';
import { purchaseDirectoryRoute } from './purchase-directory-api';
import {
  recordLinkScope,
  recordScopeQuery,
  recordScopeStatus,
} from './record-links';
import { RecordCell, RecordList, type RecordColumn } from './record-list';
import { saveBlob } from './sales-invoice-api';
import {
  approveSupplierInvoice,
  deviationsOf,
  disputeSupplierInvoice,
  markSupplierInvoicePaid,
  readFile,
  readSupplierInvoice,
  supplierInvoiceAmbiguous,
  supplierInvoiceNumberLink,
  supplierInvoiceGrants,
  supplierInvoiceOriginalPath,
  supplierInvoicesRoute,
  type CheckLine,
  type Deviation,
  type SupplierInvoice,
  type SupplierInvoiceWrite,
} from './supplier-invoice-api';
import { Feedback, PageHeading, parentCrumbs, StatusLabel } from './ui';
import { status, Values } from './values';
import { WorkspaceRecords } from './workspace-records';

type Read =
  | { kind: 'ok'; value: SupplierInvoice }
  | { kind: 'failed'; message: Message }
  | null;
type Notice = {
  message: Message;
  detail?: string;
  tone: 'neutral' | 'success' | 'error';
};
type LineRow = {
  id: string;
  name: string;
  sku: string | undefined;
  article: string;
  quantity: string;
  unit: string;
  unitPrice: string;
  priceBasis: string;
  adjustment: string | undefined;
  net: string;
  check: CheckLine | undefined;
  deviations: Deviation[];
};
type Decision = 'approve' | 'dispute' | 'pay';

const today = () => new Date().toLocaleDateString('sv');
const codeLabels = {
  siCode_price: true,
  siCode_quantity_over_order: true,
  siCode_quantity_not_received: true,
  siCode_line_not_ordered: true,
  siCode_unit: true,
  siCode_line_amount: true,
  siCode_line_total: true,
  siCode_net_total: true,
  siCode_vat_amount: true,
  siCode_vat_rate: true,
  siCode_vat_basis: true,
  siCode_vat_total: true,
  siCode_gross_total: true,
  siCode_amount_due: true,
  siCode_credit_note: true,
  siCode_no_order_reference: true,
  siCode_order_not_found: true,
  siCode_order_not_issued: true,
  siCode_order_cancelled: true,
  siCode_supplier: true,
  siCode_buyer: true,
  siCode_currency: true,
} as const satisfies Partial<Record<Message, true>>;
// The UN/ECE codes of an e-invoice for the units the Workspace names.
const invoiceUnits: Record<string, string> = {
  H87: 'EA',
  C62: 'EA',
  XPP: 'EA',
  PR: 'PAIR',
  GRM: 'G',
  KGM: 'KG',
  TNE: 'T',
  MMT: 'MM',
  CMT: 'CM',
  MTR: 'M',
  MTK: 'M2',
  MTQ: 'M3',
  MLT: 'ML',
  LTR: 'L',
  HUR: 'H',
  KWH: 'kWh',
};
// Which figures a deviation is about, to mark them in the line.
const marks: Record<string, readonly string[]> = {
  price: ['price', 'orderedPrice'],
  quantity_over_order: ['quantity', 'ordered', 'invoicedBefore'],
  quantity_not_received: ['quantity', 'received', 'invoicedBefore'],
  line_amount: ['net'],
  unit: ['quantity'],
  line_not_ordered: ['article'],
};

// One received supplier invoice (core#813): what the supplier billed, the
// check against the purchase order and the receipts line by line, and the
// decision. Approve, dispute and mark paid are the person's confirmed
// commands at the invoice's revision; nothing is posted.
@Component({
  imports: [
    RecordHead,
    StepActions,
    RecordIcon,
    RecordLayout,
    RecordLink,
    TaskNavigator,
    DateField,
    RequiredFields,
    MailConversation,
    ActionIcon,
    Feedback,
    HlmAlertImports,
    HlmButton,
    HlmDialogImports,
    HlmLabel,
    HlmTextarea,
    LucideTriangleAlert,
    PageHeading,
    ReactiveFormsModule,
    RecordCell,
    RecordList,
    RouterLink,
    StatusLabel,
  ],
  template: `
    <nabs-page-heading
      [title]="invoice()?.invoice?.number ?? t()('siDetail')"
      [crumbs]="crumbs()"
      [subtitle]="invoice()?.invoice?.seller?.name"
    />
    @if (message(); as notice) {
      <nabs-feedback
        [tone]="notice === 'busy' ? 'neutral' : 'error'"
        [message]="t()(notice)"
      />
      @if (notice === 'siUnavailableOne') {
        <button hlmBtn variant="outline" type="button" (click)="retry()">
          <nabs-action-icon action="retry" />
          {{ t()('siRetryOne') }}
        </button>
      }
    }
    @if (invoice(); as saved) {
      @let bill = saved.invoice;
      @let currency = bill.currency;
      <nabs-record-layout roomy>
        <nabs-task-navigator
          aside
          id="supplier-invoice-tasks"
          [label]="t()('recordTasks')"
          [tasks]="tasks()"
          [current]="currentTask()"
        />
        <section
          id="supplier-invoice-facts"
          class="min-w-0 rounded-lg border bg-card p-4 text-card-foreground [overflow-wrap:anywhere]"
          aria-labelledby="supplier-invoice-status"
        >
          <nabs-record-head
            headingId="supplier-invoice-status"
            [caption]="t()('siAmountDue')"
            [figure]="format().money(bill.totals.due, currency)"
          >
            @let state = invoiceStatus(saved.status);
            <nabs-status-label state [tone]="state.tone" [icon]="state.icon">{{
              t()(state.label)
            }}</nabs-status-label>
            @if (saved.overdue) {
              <nabs-status-label state tone="error">{{
                t()('siOverdue')
              }}</nabs-status-label>
            }
            @if (saved.overdue && bill.dueDate) {
              <p class="m-0 font-medium text-destructive">
                {{
                  t()('siOverdueHint').replace(
                    '{date}',
                    format().date(bill.dueDate)
                  )
                }}
              </p>
            } @else if (saved.status !== 'paid' && bill.dueDate) {
              <p class="m-0 text-muted-foreground">
                {{ t()('siDueDate') }}: {{ format().date(bill.dueDate) }}
              </p>
            }
            @if (disputeText(); as text) {
              <p class="m-0">{{ text }}</p>
            }
            @if (actions().length) {
              <nabs-step-actions
                action
                [actions]="actions()"
                (act)="act($any($event), saved)"
              />
            }
          </nabs-record-head>
          <!-- What does not match comes first, also on a phone. -->
          @if (saved.check.deviations.length) {
            <div hlmAlert variant="destructive" class="mb-4">
              <svg lucideTriangleAlert aria-hidden="true"></svg>
              <p hlmAlertTitle>{{ t()('siCheckDeviations') }}</p>
              <ul hlmAlertDescription class="m-0 ps-4">
                @for (deviation of saved.check.deviations; track $index) {
                  <li>{{ deviationText(deviation) }}</li>
                }
              </ul>
            </div>
          }
          <dl
            class="m-0 grid grid-cols-[fit-content(45%)_minmax(0,1fr)] gap-x-4 gap-y-2 [&_dt]:text-muted-foreground"
          >
            <dt>{{ t()('siSeller') }}</dt>
            <dd>
              <nabs-record-link
                kind="partner"
                [ref]="saved.check.purchaseOrder?.supplier?.id"
                >{{ bill.seller.name }}</nabs-record-link
              >
              @if (bill.seller.vatId; as vat) {
                ·
                <span class="text-muted-foreground">{{
                  t()('siVatId').replace('{id}', vat)
                }}</span>
              }
            </dd>
            <dt>{{ t()('siKind') }}</dt>
            <dd>
              {{
                t()(
                  bill.kind === 'credit_note'
                    ? 'siKindCreditNote'
                    : 'siKindInvoice'
                )
              }}
            </dd>
            <dt>{{ t()('siIssueDate') }}</dt>
            <dd>{{ format().date(bill.issueDate) }}</dd>
            @if (bill.dueDate) {
              <dt>{{ t()('siDueDate') }}</dt>
              <dd>{{ format().date(bill.dueDate) }}</dd>
            }
            @if (bill.cashDiscount; as discount) {
              <dt>{{ t()('siCashDiscount') }}</dt>
              <dd>
                {{
                  t()('siCashDiscountUntil')
                    .replace('{percent}', format().percent(discount.percent))
                    .replace('{date}', format().date(discount.until))
                }}
              </dd>
            }
            @if (bill.deliveryDate) {
              <dt>{{ t()('siDeliveryDate') }}</dt>
              <dd>{{ format().date(bill.deliveryDate) }}</dd>
            }
            <dt>{{ t()('siPurchaseOrder') }}</dt>
            <dd>
              @if (saved.check.purchaseOrder; as order) {
                @if (canReadOrders()) {
                  <a
                    [routerLink]="[purchaseOrders, order.number]"
                    [queryParams]="scopeQuery()"
                    ><nabs-record-icon
                      class="me-1.5 align-[-0.15em]"
                      kind="purchase-order"
                    />{{ order.number }}</a
                  >
                } @else {
                  {{ order.number }}
                }
                @if (order.supplier.name !== bill.seller.name) {
                  ·
                  <span class="text-muted-foreground">{{
                    order.supplier.name
                  }}</span>
                }
              } @else if (bill.orderReference) {
                {{
                  t()('siOrderUnknown').replace(
                    '{reference}',
                    bill.orderReference
                  )
                }}
              } @else {
                {{ t()('siOrderNone') }}
              }
            </dd>
            @if (bill.paymentTerms; as terms) {
              <dt>{{ t()('siPaymentTerms') }}</dt>
              <dd>{{ termsText(terms) }}</dd>
            }
            <dt>{{ t()('siReceived') }}</dt>
            <dd>
              {{ format().instant(saved.received.at) }} ·
              @if (saved.source.kind === 'mail' && saved.source.mailId) {
                @if (canReadMail()) {
                  <a
                    [routerLink]="[inboundMail, saved.source.mailId]"
                    [queryParams]="scopeQuery()"
                    >{{ t()('siFromMail') }}</a
                  >
                } @else {
                  {{ t()('siFromMail') }}
                }
              } @else {
                {{ t()('siUploaded') }}
              }
              @if (saved.received.actorName; as name) {
                {{ t()('siBy').replace('{name}', name) }}
              }
            </dd>
            @if (saved.decision; as decision) {
              <dt>
                {{
                  t()(
                    decision.status === 'approved'
                      ? 'siApprovedOn'
                      : 'siDisputedOn'
                  )
                }}
              </dt>
              <dd>
                {{ format().instant(decision.at) }}
                @if (decision.actorName; as name) {
                  {{ t()('siBy').replace('{name}', name) }}
                }
              </dd>
              @if (decision.reason) {
                <dt>{{ t()('siReason') }}</dt>
                <dd>{{ decision.reason }}</dd>
              }
              @if (decision.acceptedDeviations.length) {
                <dt>{{ t()('siAcceptedDeviations') }}</dt>
                <dd>
                  <ul class="m-0 ps-4">
                    @for (entry of decision.acceptedDeviations; track $index) {
                      <li>{{ entry }}</li>
                    }
                  </ul>
                </dd>
              }
            }
            @if (saved.payment; as payment) {
              <dt>{{ t()('siPaidOn') }}</dt>
              <dd>
                {{ format().date(payment.paidOn) }}
                @if (payment.actorName; as name) {
                  · {{ t()('siBy').replace('{name}', name) }}
                }
              </dd>
            }
            <dt>{{ t()('siFile') }}</dt>
            <dd>{{ saved.file.name }}</dd>
          </dl>
          <div class="mt-3 flex flex-wrap gap-2">
            <button
              hlmBtn
              variant="outline"
              type="button"
              [disabled]="downloadBusy()"
              (click)="download(saved)"
            >
              <nabs-action-icon action="download" />
              {{ t()('siDownload') }}
            </button>
          </div>
          <nabs-feedback
            [tone]="pageNotice()?.tone ?? 'neutral'"
            [message]="noticeText(pageNotice())"
          />
        </section>
        <section
          id="supplier-invoice-check"
          tabindex="-1"
          class="min-w-0 rounded-lg border bg-card p-4 text-card-foreground [overflow-wrap:anywhere]"
          aria-labelledby="supplier-invoice-check-title"
        >
          <h2
            class="mt-0 mb-3 text-base font-semibold"
            id="supplier-invoice-check-title"
          >
            {{ t()('siCheck') }}
          </h2>
          @if (!saved.check.deviations.length) {
            <nabs-feedback tone="success" [message]="t()('siCheckOk')" />
          }
          <h3 class="mt-4 mb-2 text-sm font-semibold">{{ t()('siLines') }}</h3>
          @let rows = lineRows();
          <nabs-record-list
            [caption]="t()('siLines')"
            [hideCaption]="true"
            [columns]="lineColumns()"
            [rows]="rows"
            [phoneSort]="false"
            key="id"
          >
            <ng-template [nabsCellOf]="rows" nabsCell="article" let-row>
              <span class="grid" [class]="mark(row, 'article')"
                >{{ row.name }}
                @if (row.article) {
                  <span class="text-sm text-muted-foreground"
                    ><nabs-record-link kind="article" [ref]="row.sku">{{
                      row.article
                    }}</nabs-record-link></span
                  >
                }
                @if (row.check; as check) {
                  <span
                    class="hidden text-sm font-normal text-muted-foreground max-[641px]:block @max-[34rem]:block"
                    >{{
                      t()('siQuantities')
                        .replace(
                          '{billed}',
                          format().quantity(row.quantity, row.unit)
                        )
                        .replace('{ordered}', matched(check.ordered))
                        .replace('{received}', matched(check.received))
                    }}</span
                  >
                }
              </span>
            </ng-template>
            <ng-template [nabsCellOf]="rows" nabsCell="quantity" let-row>
              <span [class]="mark(row, 'quantity')">{{
                format().quantity(row.quantity, row.unit)
              }}</span>
            </ng-template>
            <ng-template [nabsCellOf]="rows" nabsCell="ordered" let-row>
              <span [class]="mark(row, 'ordered')">{{
                matched(row.check?.ordered)
              }}</span>
            </ng-template>
            <ng-template [nabsCellOf]="rows" nabsCell="received" let-row>
              <span [class]="mark(row, 'received')">{{
                matched(row.check?.received)
              }}</span>
            </ng-template>
            <ng-template [nabsCellOf]="rows" nabsCell="invoicedBefore" let-row>
              <span [class]="mark(row, 'invoicedBefore')">{{
                row.check?.invoicedBefore
                  ? format().decimal(row.check!.invoicedBefore!)
                  : '–'
              }}</span>
            </ng-template>
            <ng-template [nabsCellOf]="rows" nabsCell="price" let-row>
              <span [class]="mark(row, 'price')">{{
                format().unitPrice(
                  row.unitPrice,
                  row.priceBasis,
                  row.unit,
                  currency
                )
              }}</span>
              @if (row.adjustment; as amount) {
                <span class="block text-sm text-muted-foreground"
                  >{{
                    t()(amount.startsWith('-') ? 'siAllowances' : 'siCharges')
                  }}
                  {{ format().money(amount, currency) }}</span
                >
              }
            </ng-template>
            <ng-template [nabsCellOf]="rows" nabsCell="orderedPrice" let-row>
              <span [class]="mark(row, 'orderedPrice')">{{
                row.check?.orderedPrice
                  ? format().money(row.check!.orderedPrice!, currency)
                  : '–'
              }}</span>
            </ng-template>
            <ng-template [nabsCellOf]="rows" nabsCell="net" let-row>
              <span [class]="mark(row, 'net')">{{
                format().money(row.net, currency)
              }}</span>
            </ng-template>
            <ng-template [nabsCellOf]="rows" nabsCell="check" let-row>
              @if (row.deviations.length) {
                <span
                  class="grid gap-0.5 rounded-sm font-medium text-destructive focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                  tabindex="-1"
                  [id]="
                    row.id === firstDeviation()
                      ? 'supplier-invoice-deviation'
                      : null
                  "
                >
                  @for (deviation of row.deviations; track $index) {
                    <span
                      class="inline-flex items-center gap-1 whitespace-nowrap"
                      [title]="deviation.message"
                      ><nabs-action-icon action="warning" />{{
                        codeLabel(deviation)
                      }}{{ difference(deviation, row) }}</span
                    >
                  }
                </span>
              } @else if (row.check?.ordered === undefined) {
                –
              } @else {
                <span class="inline-flex items-center gap-1 text-success"
                  ><nabs-action-icon action="choose" />{{
                    t()('siLineOk')
                  }}</span
                >
              }
            </ng-template>
          </nabs-record-list>
          <dl
            class="ms-auto mt-3 grid max-w-sm grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 [&_dd]:text-end [&_dd]:tabular-nums [&_dt]:text-muted-foreground"
          >
            @if (bill.totals.lines !== bill.totals.net) {
              <dt>{{ t()('siTotalLines') }}</dt>
              <dd>{{ format().money(bill.totals.lines, currency) }}</dd>
            }
            @if (bill.totals.allowances; as amount) {
              <dt>{{ t()('siAllowances') }}</dt>
              <dd>− {{ format().money(amount, currency) }}</dd>
            }
            @if (bill.totals.charges; as amount) {
              <dt>{{ t()('siCharges') }}</dt>
              <dd>{{ format().money(amount, currency) }}</dd>
            }
            <dt>{{ t()('siTotalNet') }}</dt>
            <dd>{{ format().money(bill.totals.net, currency) }}</dd>
            @for (tax of bill.vat; track $index) {
              <dt>
                {{
                  (tax.percent
                    ? t()('siVatAt').replace(
                        '{percent}',
                        format().percent(tax.percent)
                      )
                    : t()('siVatCategory').replace('{category}', tax.category)
                  ).replace('{amount}', format().money(tax.basis, currency))
                }}
              </dt>
              <dd>{{ format().money(tax.amount, currency) }}</dd>
            }
            @if (bill.vat.length !== 1) {
              <dt>{{ t()('siTotalVat') }}</dt>
              <dd>{{ format().money(bill.totals.vat, currency) }}</dd>
            }
            <dt class="font-semibold text-foreground!">
              {{ t()('siTotalGross') }}
            </dt>
            <dd class="font-semibold">
              {{ format().money(bill.totals.gross, currency) }}
            </dd>
            @if (bill.totals.prepaid; as amount) {
              <dt>{{ t()('siPrepaid') }}</dt>
              <dd>− {{ format().money(amount, currency) }}</dd>
            }
            <dt class="font-semibold text-foreground!">
              {{ t()('siAmountDue') }}
            </dt>
            <dd class="font-semibold">
              {{ format().money(bill.totals.due, currency) }}
            </dd>
          </dl>
        </section>
        <nabs-mail-conversation
          id="supplier-invoice-mail"
          sectionId="supplier-invoice-mail"
          [reference]="{ kind: 'supplier-invoice', id: saved.id }"
          [partnerId]="saved.check.purchaseOrder?.supplier?.id ?? null"
        />
      </nabs-record-layout>
      <hlm-dialog #decisionDialog (closed)="closed()">
        <hlm-dialog-content
          *hlmDialogPortal="let ctx"
          class="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg"
          [closeLabel]="t()('shellClose')"
        >
          <hlm-dialog-header>
            <h2 hlmDialogTitle>{{ dialogTitle() }}</h2>
            <p hlmDialogDescription>
              {{
                t()(
                  decision() === 'dispute'
                    ? 'siDisputeHelp'
                    : decision() === 'pay'
                      ? 'siPayHelp'
                      : 'siApproveHelp'
                )
              }}
            </p>
          </hlm-dialog-header>
          <form
            id="supplier-invoice-decision"
            class="grid gap-3"
            (submit)="$event.preventDefault(); submit()"
          >
            @if (decision() === 'approve' && disputeText()) {
              <nabs-feedback tone="neutral" [message]="disputeText()" />
            }
            @if (decision() === 'approve' && deviations().length) {
              <div hlmAlert variant="destructive">
                <svg lucideTriangleAlert aria-hidden="true"></svg>
                <p hlmAlertTitle>{{ t()('siApproveDeviations') }}</p>
                <ul hlmAlertDescription class="m-0 ps-4">
                  @for (entry of deviations(); track $index) {
                    <li>{{ entry }}</li>
                  }
                </ul>
              </div>
            }
            @if (
              decision() === 'dispute' ||
              (decision() === 'approve' && deviations().length)
            ) {
              <div class="grid gap-1.5">
                <label hlmLabel for="supplier-invoice-reason">{{
                  t()(decision() === 'dispute' ? 'siReason' : 'siApproveReason')
                }}</label>
                <textarea
                  hlmTextarea
                  id="supplier-invoice-reason"
                  class="min-h-20"
                  maxlength="500"
                  required
                  [formControl]="reason"
                ></textarea>
              </div>
            }
            @if (decision() === 'pay') {
              <div class="grid gap-1.5 sm:max-w-56">
                <label hlmLabel for="supplier-invoice-paid-on">{{
                  t()('siPaidOn')
                }}</label>
                <nabs-date-field
                  inputId="supplier-invoice-paid-on"
                  [max]="today()"
                  required
                  [formControl]="paidOn"
                />
              </div>
            }
            <nabs-feedback
              [tone]="dialogNotice()?.tone ?? 'neutral'"
              [message]="noticeText(dialogNotice())"
            />
          </form>
          <hlm-dialog-footer>
            <button
              hlmBtn
              type="button"
              variant="outline"
              [disabled]="busy()"
              (click)="ctx.close()"
            >
              <nabs-action-icon action="cancel" />
              {{ t()('cancel') }}
            </button>
            <button
              hlmBtn
              type="submit"
              form="supplier-invoice-decision"
              [variant]="decision() === 'dispute' ? 'destructive' : 'default'"
              [disabled]="busy()"
            >
              <nabs-action-icon
                [action]="
                  decision() === 'dispute'
                    ? 'dispute'
                    : decision() === 'pay'
                      ? 'payment'
                      : 'confirm'
                "
              />
              {{ confirmLabel() }}
            </button>
          </hlm-dialog-footer>
        </hlm-dialog-content>
      </hlm-dialog>
    }
  `,
})
export class SupplierInvoiceDetail {
  private readonly api = inject(ArticleApi);
  private readonly route = inject(ActivatedRoute);
  protected readonly t = inject(Preferences).t;
  protected readonly format = inject(Values).format;
  protected readonly purchaseOrders = purchaseDirectoryRoute;
  protected readonly inboundMail = inboundMailRoute;
  protected readonly today = today;
  protected readonly invoiceStatus = (state: string) =>
    status('supplierInvoice', state);
  private readonly path = toSignal(this.route.url, { requireSync: true });
  private readonly query = toSignal(this.route.queryParamMap, {
    requireSync: true,
  });
  private readonly scope = computed(() => {
    const query = this.query();
    // A link that names no company opens in the selected one (core#855).
    if (!query.keys.length) return null;
    return query.keys.length === 2 ? recordLinkScope(query) : 'invalid';
  });
  private readonly access = computed(() => {
    const id = this.path()[2]?.path;
    const scope = this.scope();
    if (
      !id ||
      (!isArticleId(id) && !supplierInvoiceNumberLink(id)) ||
      scope === 'invalid' ||
      this.path().some((segment) => Object.keys(segment.parameters).length > 0)
    )
      return { error: 'recordScopeDenied' } as const;
    if (!this.api.freshCredential()) return { error: 'siSignIn' } as const;
    const error = recordScopeStatus(
      scope,
      this.api.grant(),
      this.api.grants(),
      supplierInvoiceGrants.read,
    );
    if (error) return { error };
    return {
      id: isArticleId(id) ? id.toLowerCase() : id,
      context: this.api.scopedContext(),
    };
  });
  private readonly attempt = signal(0);
  private readonly result = linkedSignal<unknown, Read>({
    source: this.access,
    computation: () => null,
  });
  protected readonly invoice = computed(() => {
    const result = this.result();
    return result?.kind === 'ok' ? result.value : null;
  });
  protected readonly message = computed<Message | null>(() => {
    const error = this.access().error;
    if (error) return error;
    const result = this.result();
    if (!result) return 'busy';
    return result.kind === 'ok' ? null : result.message;
  });
  protected readonly scopeQuery = computed(() =>
    recordScopeQuery(this.api.grant()),
  );
  private readonly has = (permission: string) =>
    this.api.grant()?.permissions.includes(permission) ?? false;
  protected readonly canReadOrders = computed(() =>
    this.api.canReadPurchaseOrders(),
  );
  protected readonly canReadMail = computed(() =>
    this.has('documents.mail.read'),
  );
  protected readonly canDecide = computed(() =>
    this.has(supplierInvoiceGrants.approve),
  );
  protected readonly approvable = computed(() =>
    ['matched', 'exception', 'disputed'].includes(this.invoice()?.status ?? ''),
  );
  protected readonly disputable = computed(() =>
    ['matched', 'exception', 'approved'].includes(this.invoice()?.status ?? ''),
  );
  protected readonly payable = computed(
    () => this.invoice()?.status === 'approved',
  );
  private readonly mail = viewChild(MailConversation);
  /** The steps follow from the check and the recorded decision. */
  protected readonly tasks = computed((): WorkTask[] => {
    const saved = this.invoice();
    if (!saved) return [];
    const t = this.t();
    const by = (step: { at: string; actorName?: string | null }) => ({
      at: step.at,
      by: step.actorName ?? undefined,
    });
    const settled = ['approved', 'paid'].includes(saved.status);
    const disputed = saved.status === 'disputed';
    return [
      {
        id: 'received',
        label: t('siStepReceived'),
        icon: LucideReceiptText,
        fragment: 'supplier-invoice-facts',
        state: 'done',
        done: by(saved.received),
      },
      {
        id: 'check',
        label: t('siStepCheck'),
        icon: LucideScale,
        fragment: 'supplier-invoice-check',
        // Accepted deviations are settled with the approval.
        state: settled || !saved.check.deviations.length ? 'done' : 'at_risk',
      },
      {
        id: 'decision',
        label: t(disputed ? 'siStepResolve' : 'siStepDecision'),
        icon: LucideUserCheck,
        state: settled ? 'done' : disputed ? 'blocked' : 'open',
        done: settled && saved.decision ? by(saved.decision) : null,
      },
      {
        id: 'payment',
        label: t('siStepPayment'),
        icon: LucideHandCoins,
        state:
          saved.status === 'paid'
            ? 'done'
            : saved.status === 'approved'
              ? 'open'
              : undefined,
        done: saved.payment && by(saved.payment),
      },
    ];
  });
  /** What the person can do with the invoice now. */
  protected readonly actions = computed((): StepAction[] => {
    const saved = this.invoice();
    if (!saved || !this.canDecide()) return [];
    const t = this.t();
    const disputed = saved.status === 'disputed';
    const dispute = {
      id: 'dispute',
      label: t('siDispute'),
      symbol: 'dispute',
    } as const;
    if (this.payable())
      return [
        {
          id: 'pay',
          label: t('siMarkPaid'),
          symbol: 'payment',
          primary: true,
        },
        dispute,
      ];
    if (saved.status === 'paid') return [];
    // What differs is looked at before anybody approves it.
    const check = !disputed && !!saved.check.deviations.length;
    return [
      ...(check
        ? [
            {
              id: 'check',
              label: t('siCheckDeviation'),
              symbol: 'review' as const,
              primary: true,
            },
          ]
        : []),
      // First ask the supplier; approving all the same stays possible.
      ...(disputed && this.mail()?.reachable()
        ? [
            {
              id: 'write',
              label: t('siWrite'),
              symbol: 'mail' as const,
              primary: true,
            },
          ]
        : []),
      ...(this.approvable()
        ? [
            {
              id: 'approve',
              label: t(disputed || check ? 'siApproveAnyway' : 'siApprove'),
              symbol: 'confirm' as const,
              primary: !disputed && !check,
            },
          ]
        : []),
      ...(this.disputable() ? [dispute] : []),
    ];
  });
  /** What purchasing is waiting for while the invoice is disputed. */
  protected readonly disputeText = computed(() => {
    const saved = this.invoice();
    return saved?.status === 'disputed' && saved.decision?.reason
      ? this.t()('siDisputeWaiting').replace('{reason}', saved.decision.reason)
      : '';
  });
  protected readonly currentTask = computed(() => {
    const status = this.invoice()?.status;
    return status === 'paid'
      ? undefined
      : status === 'approved'
        ? 'payment'
        : 'decision';
  });
  protected readonly crumbs = computed(() =>
    parentCrumbs({
      label: this.t()('supplierInvoiceList'),
      route: [supplierInvoicesRoute],
    }),
  );

  /** XRechnung writes a cash discount as `#SKONTO#TAGE=14#PROZENT=2.00#`. */
  protected termsText(terms: string) {
    return terms
      .replace(
        /#SKONTO#TAGE=(\d+)#PROZENT=(\d+(?:\.\d+)?)#(?:BASISBETRAG=[\d.]+#)?/g,
        (_, days: string, percent: string) =>
          `; ${this.t()('siTermsDiscount')
            .replace('{percent}', this.format().percent(percent))
            .replace('{days}', days)}`,
      )
      .replace(/^; /, '');
  }
  protected readonly lineRows = computed((): LineRow[] => {
    const saved = this.invoice();
    if (!saved) return [];
    return saved.invoice.lines.map((line) => ({
      id: line.id,
      name: line.name,
      // Only our own number names an article here.
      sku: line.buyerItemId,
      article: line.buyerItemId ?? line.sellerItemId ?? '',
      quantity: line.quantity,
      unit: invoiceUnits[line.unit] ?? line.unit,
      unitPrice: line.unitPrice,
      priceBasis: line.priceBasis,
      adjustment: line.adjustment,
      net: line.net,
      check: saved.check.lines.find((entry) => entry.line === line.id),
      deviations: saved.check.deviations.filter(
        (deviation) => deviation.line === line.id,
      ),
    }));
  });
  protected readonly lineColumns = computed((): RecordColumn<LineRow>[] => {
    const t = this.t();
    const rows = this.lineRows();
    return [
      {
        key: 'line',
        summary: 'reference',
        label: t('siLineNo'),
        header: true,
        value: (row) => row.id,
      },
      { key: 'article', summary: 'title', label: t('siArticle') },
      { key: 'quantity', label: t('siInvoiced'), numeric: true },
      { key: 'ordered', label: t('siOrdered'), numeric: true },
      { key: 'received', label: t('siReceivedQty'), numeric: true },
      ...(rows.some((row) => row.check?.invoicedBefore)
        ? [
            {
              key: 'invoicedBefore',
              label: t('siInvoicedBefore'),
              numeric: true,
            },
          ]
        : []),
      { key: 'price', label: t('siUnitPrice'), numeric: true },
      { key: 'orderedPrice', label: t('siOrderedPrice'), numeric: true },
      { key: 'net', summary: 'figure', label: t('siNet'), numeric: true },
      { key: 'check', summary: 'status', label: t('siLineCheck') },
    ];
  });
  protected readonly mark = (row: LineRow, cell: string) =>
    row.deviations.some((deviation) => marks[deviation.code]?.includes(cell))
      ? 'font-semibold text-destructive underline decoration-dotted underline-offset-4'
      : '';
  /** A short word for a line's deviation; the full text is listed above. */
  protected readonly codeLabel = (deviation: Deviation) => {
    const key = `siCode_${deviation.code}`;
    return key in codeLabels
      ? this.t()(key as keyof typeof codeLabels)
      : deviation.message;
  };
  /** The line "Check the deviation" leads to; null when none is about a line. */
  protected readonly firstDeviation = computed(
    () => this.lineRows().find((row) => row.deviations.length)?.id ?? null,
  );
  /** ": +€3.59" per unit of the order, when the price differs. */
  protected difference({ code }: Deviation, row: LineRow) {
    const ordered = Number(row.check?.orderedPrice);
    const billed = Number(row.unitPrice) / Number(row.priceBasis ?? 1);
    const more = Math.round((billed - ordered) * 10_000) / 10_000;
    return code === 'price' && more
      ? `: ${more > 0 ? '+' : '−'}${this.format().money(String(Math.abs(more)), this.invoice()?.invoice.currency ?? '')}`
      : '';
  }
  protected readonly deviationText = (deviation: Deviation) => {
    const text = this.german() ? this.germanText(deviation) : deviation.message;
    return deviation.line
      ? `${this.t()('siLineRef').replace('{line}', deviation.line)}: ${text}`
      : text;
  };
  /** Pieces as a plain number, a measure with its unit. */
  protected matched(amount: PartQuantity | undefined) {
    return !amount
      ? '–'
      : amount.unit === 'EA'
        ? amount.value
        : this.format().quantity(amount.value, amount.unit);
  }
  private readonly german = inject(Preferences).german;
  /** Procurement explains a deviation in English; in German its short word
   * comes with the figures of the line. */
  private germanText(deviation: Deviation) {
    const row = this.lineRows().find(({ id }) => id === deviation.line);
    const { check } = row ?? {};
    const currency = this.invoice()?.invoice.currency ?? '';
    // Earlier invoices count too: 10 before and 2 now are more than 10.
    const billedSoFar = [check?.invoicedBefore, row?.quantity]
      .filter(Boolean)
      .join(' + ');
    const pair =
      deviation.code === 'price' && row && check?.orderedPrice
        ? [
            this.format().unitPrice(
              row.unitPrice,
              row.priceBasis,
              row.unit,
              currency,
            ),
            this.format().money(check.orderedPrice, currency),
          ]
        : deviation.code === 'quantity_over_order'
          ? [billedSoFar, check?.ordered && this.matched(check.ordered)]
          : deviation.code === 'quantity_not_received'
            ? [billedSoFar, check?.received && this.matched(check.received)]
            : [];
    const [billed, ordered] = pair;
    const text = [row?.article, this.codeLabel(deviation)]
      .filter(Boolean)
      .join(' · ');
    if (deviation.code === 'buyer')
      return [text, this.invoice()?.invoice.buyer].filter(Boolean).join(': ');
    return billed === undefined || ordered === undefined
      ? text
      : `${text}: ${this.t()('siInstead')
          .replace('{billed}', String(billed))
          .replace('{ordered}', String(ordered))}`;
  }

  // The decision dialog: approve (with accepted deviations), dispute, pay.
  private readonly dialog = viewChild<HlmDialog>('decisionDialog');
  protected readonly decision = signal<Decision>('approve');
  protected readonly deviations = signal<string[]>([]);
  protected readonly reason = new FormControl('', { nonNullable: true });
  protected readonly paidOn = new FormControl('', { nonNullable: true });
  protected readonly busy = signal(false);
  protected readonly dialogNotice = signal<Notice | null>(null);
  protected readonly pageNotice = signal<Notice | null>(null);
  protected readonly downloadBusy = signal(false);
  protected readonly dialogTitle = computed(() => {
    const number = this.invoice()?.invoice.number ?? '';
    const key: Message =
      this.decision() === 'dispute'
        ? 'siDisputeTitle'
        : this.decision() === 'pay'
          ? 'siPayTitle'
          : 'siApproveTitle';
    return this.t()(key).replace('{number}', number);
  });
  protected readonly confirmLabel = computed(() =>
    this.t()(
      this.decision() === 'dispute'
        ? 'siDisputeConfirm'
        : this.decision() === 'pay'
          ? 'siMarkPaid'
          : this.deviations().length
            ? 'siApproveAccept'
            : 'siApproveConfirm',
    ),
  );
  protected readonly noticeText = (notice: Notice | null) =>
    notice
      ? this.t()(notice.message).replace('{detail}', notice.detail ?? '')
      : '';
  private lifetime = new AbortController();

  constructor() {
    inject(AssistantPanel).about(() => {
      const number = this.invoice()?.invoice.number;
      return number ? { kind: 'invoice', code: number } : null;
    });
    inject(DocumentTitle).record(() => this.invoice()?.invoice.number);
    inject(WorkspaceRecords).watch(() => {
      const invoice = this.invoice();
      return invoice
        ? {
            area: 'supplierInvoiceList',
            route: [supplierInvoicesRoute, invoice.id],
            label: invoice.invoice.number,
          }
        : null;
    });
    inject(DestroyRef).onDestroy(() => this.lifetime.abort());
    effect((onCleanup) => {
      const access = this.access();
      this.attempt();
      if (!access.id || !this.api.credentialStillCurrent()) return;
      this.lifetime.abort();
      this.lifetime = new AbortController();
      this.busy.set(false);
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      void this.read(access.id, controller.signal, true);
    });
  }

  private async read(id: string, signal: AbortSignal, fresh = false) {
    if (fresh) this.result.set(null);
    const read = await readSupplierInvoice(
      id,
      this.api.requestHeaders(),
      signal,
    );
    if (signal.aborted) return;
    this.result.set(
      read.kind === 'ok'
        ? read
        : {
            kind: 'failed',
            message:
              read.kind === 'denied'
                ? 'siReadRequired'
                : read.kind === 'missing'
                  ? 'siMissing'
                  : read.problem?.endsWith(supplierInvoiceAmbiguous)
                    ? 'siNumberAmbiguous'
                    : 'siUnavailableOne',
          },
    );
  }

  protected retry() {
    this.attempt.update((value) => value + 1);
  }

  protected act(step: Decision | 'write' | 'check', saved: SupplierInvoice) {
    if (step === 'check')
      focusField(
        this.firstDeviation() === null
          ? 'supplier-invoice-check'
          : 'supplier-invoice-deviation',
      );
    else if (step === 'write')
      this.mail()?.write(
        this.t()('siWriteSubject').replace('{number}', saved.invoice.number),
      );
    else this.start(step, saved);
  }

  private start(decision: Decision, saved: SupplierInvoice) {
    this.decision.set(decision);
    this.deviations.set(
      decision === 'approve'
        ? saved.check.deviations.map((entry) => this.deviationText(entry))
        : [],
    );
    this.reason.setValue('');
    this.paidOn.setValue(today());
    this.dialogNotice.set(null);
    this.pageNotice.set(null);
    this.dialog()?.open();
  }

  protected closed() {
    this.dialogNotice.set(null);
  }

  protected async submit() {
    const saved = this.invoice();
    if (!saved || this.busy()) return;
    const decision = this.decision();
    const reason = this.reason.value.trim();
    const accepting = decision === 'approve' && this.deviations().length > 0;
    const paidOn = this.paidOn.value;
    this.dialogNotice.set(null);
    if ((accepting || decision === 'dispute') && !reason) return;
    if (decision === 'pay' && (!paidOn || this.paidOn.invalid)) return;
    if (decision === 'pay' && paidOn > today()) {
      this.dialogNotice.set({ message: 'siPayDateInvalid', tone: 'error' });
      return;
    }
    const headers = this.api.requestHeaders();
    const signal = this.lifetime.signal;
    this.busy.set(true);
    this.dialogNotice.set({ message: 'busy', tone: 'neutral' });
    const result: SupplierInvoiceWrite =
      decision === 'dispute'
        ? await disputeSupplierInvoice(saved, reason, headers, signal)
        : decision === 'pay'
          ? await markSupplierInvoicePaid(saved, paidOn, headers, signal)
          : await approveSupplierInvoice(
              saved,
              accepting ? { reason } : null,
              headers,
              signal,
            );
    if (signal.aborted) return;
    this.busy.set(false);
    if (result.kind === 'ok') {
      this.result.set({ kind: 'ok', value: result.value });
      this.dialog()?.close();
      this.pageNotice.set({
        message:
          decision === 'dispute'
            ? 'siDisputed'
            : decision === 'pay'
              ? 'siPaidDone'
              : 'siApproved',
        tone: 'success',
      });
      return;
    }
    // The check found deviations now: list them and ask to accept them.
    const found =
      result.kind === 'conflict' && decision === 'approve'
        ? deviationsOf(result.detail)
        : null;
    if (found?.length) {
      this.deviations.set(found);
      this.dialogNotice.set(null);
      return;
    }
    if (result.kind === 'conflict' && !result.detail) {
      // A stale revision: read the invoice again, decide again.
      this.dialog()?.close();
      this.pageNotice.set({ message: 'siStale', tone: 'error' });
      void this.read(saved.id, signal);
      return;
    }
    this.dialogNotice.set(
      result.kind === 'denied'
        ? { message: 'siDecisionDenied', tone: 'error' }
        : result.kind === 'missing'
          ? { message: 'siMissing', tone: 'error' }
          : result.kind === 'unknown'
            ? { message: 'siDecisionUnknown', tone: 'error' }
            : result.detail
              ? {
                  message: 'siDecisionRefused',
                  detail: result.detail,
                  tone: 'error',
                }
              : { message: 'siDecisionRefusedPlain', tone: 'error' },
    );
    if (result.kind === 'unknown') void this.read(saved.id, signal);
  }

  protected async download(saved: SupplierInvoice) {
    if (this.downloadBusy()) return;
    this.downloadBusy.set(true);
    this.pageNotice.set({ message: 'busy', tone: 'neutral' });
    const signal = this.lifetime.signal;
    const read = await readFile(
      supplierInvoiceOriginalPath(saved.id),
      this.api.requestHeaders(),
      signal,
    );
    this.downloadBusy.set(false);
    if (signal.aborted) return;
    if (read.kind !== 'ready') {
      this.pageNotice.set({
        message: read.kind === 'denied' ? 'siReadRequired' : 'siDownloadFailed',
        tone: 'error',
      });
      return;
    }
    this.pageNotice.set(null);
    saveBlob(read.file, saved.file.name);
  }
}
