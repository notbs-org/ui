import { RecordIcon } from './record-icon';
import { ActionGroup } from './action-group';
import { DateField } from './date-field';
import { AssistantPanel } from './assistant-panel';
import { MailConversation } from './mail-conversation';
import { RecordLink } from './record-link';
import { blank, RequiredFields } from './required-fields';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  type ElementRef,
  inject,
  Injector,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { merge } from 'rxjs';
import { toast } from '@spartan-ng/brain/sonner';
import { LucideBan, LucideBanknoteArrowDown } from '@lucide/angular';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCheckbox } from '@spartan-ng/helm/checkbox';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { ActionIcon } from './action-icon';
import { stepBy } from './actor-name';
import { ArticleApi, isArticleId } from './article-api';
import { focusField } from './entry-problem';
import { DocumentTitle } from './document-title';
import { FormattedText } from './formatted-text';
import { InvoiceCreditDialog } from './invoice-credit-dialog';
import type { Message } from './messages';
import { openPdfBlob, readOwnerPdf } from './owner-pdf';
import { refusalText, type Refusal } from './refusal';
import type { OwnerFailure, OwnerWrite } from './owner-client';
import { partnerRead, partnersRoute } from './partner-api';
import { Preferences } from './preferences';
import { isTaxFree, taxCaseLabels } from './tax-case';
import {
  cashDiscountText,
  periodText,
  deductionText,
  taxText,
} from './tax-text';
import { salesDefinitions, salesProcess } from './process-stages';
import { ProcessStrip } from './process-strip';
import { RecordHead } from './record-head';
import { RecordLayout } from './record-layout';
import {
  recordLinkScope,
  recordScopeQuery,
  recordScopeStatus,
} from './record-links';
import { RecordCell, RecordList, type RecordColumn } from './record-list';
import { RecordMail } from './record-mail';
import { salesOrdersRoute } from './sales-api';
import {
  cancelInvoice,
  cancellationPdfPath,
  creditPdfPath,
  exceeds,
  invoiceGrants,
  invoicePdfPath,
  paymentAmount,
  readInvoice,
  readInvoiceCredits,
  readInvoicePayments,
  readInvoiceXml,
  recordPayment,
  reversePayment,
  salesInvoicesRoute,
  saveBlob,
  sumOf,
  type CreditSummary,
  type Deduction,
  type Invoice,
  type InvoiceBalance,
  type InvoiceCancellation,
  type InvoiceCredit,
  type InvoiceDiscount,
  type InvoiceItem,
  type InvoiceLine,
  type Payment,
  type PaymentInput,
  type ReversedPayment,
  type InvoiceTotals,
} from './sales-invoice-api';
import { TaskNavigator, type WorkTask } from './task-navigator';
import { Feedback, PageHeading, parentCrumbs, StatusLabel } from './ui';
import { status, Values } from './values';
import { WorkspaceRecords } from './workspace-records';
import { shownAmount } from './typed-number';

type Read<T> =
  { kind: 'ok'; value: T } | { kind: 'failed'; message: Message } | null;

const paymentFailures = {
  denied: 'invoicePaymentDenied',
  missing: 'invoiceMissing',
  conflict: 'invoicePaymentConflict',
  invalid: 'invoicePaymentRefused',
  unknown: 'invoicePaymentUnknown',
} as const satisfies Record<OwnerFailure<OwnerWrite<Payment>>, Message>;
const cancelFailures = {
  denied: 'invoiceCancelDenied',
  missing: 'invoiceMissing',
  conflict: 'invoiceCancelFailed',
  invalid: 'invoiceCancelInvalid',
  unknown: 'invoiceCancelUnknown',
} as const satisfies Record<
  OwnerFailure<OwnerWrite<InvoiceCancellation>>,
  Message
>;
const reverseFailures = {
  denied: 'invoicePaymentReverseDenied',
  missing: 'invoicePaymentReverseFailed',
  conflict: 'invoicePaymentPending',
  invalid: 'invoiceCancelInvalid',
  unknown: 'invoicePaymentReverseUnknown',
} as const satisfies Record<OwnerFailure<OwnerWrite<InvoiceBalance>>, Message>;
// The day where the person is, as the company books it.
const today = () => new Date().toLocaleDateString('sv');
// Sales refuses older payments: a year typed wrongly.
const earliest = () => {
  const day = new Date();
  day.setUTCFullYear(day.getUTCFullYear() - 5);
  return day.toISOString().slice(0, 10);
};

// One issued invoice (core#768): what was billed, what is still open and
// the payments received. Sales owns every figure and the status; recording a
// payment is the person's confirmed command.
@Component({
  imports: [
    RecordHead,
    RecordIcon,
    ActionGroup,
    RecordLink,
    DateField,
    RequiredFields,
    MailConversation,
    ActionIcon,
    Feedback,
    FormattedText,
    HlmButtonImports,
    HlmInputImports,
    HlmLabelImports,
    HlmCheckbox,
    InvoiceCreditDialog,
    PageHeading,
    ProcessStrip,
    ReactiveFormsModule,
    RecordLayout,
    RecordCell,
    RecordList,
    RecordMail,
    RouterLink,
    StatusLabel,
    TaskNavigator,
  ],
  template: `
    <nabs-page-heading
      [title]="invoice()?.number ?? t()('invoiceDetail')"
      [crumbs]="crumbs()"
      [subtitle]="invoice()?.customer?.name"
    />
    <nabs-process-strip
      [label]="t()('salesNavigation')"
      [stages]="stages()"
      current="invoice"
    />
    @if (message(); as notice) {
      <nabs-feedback
        [tone]="notice === 'busy' ? 'neutral' : 'error'"
        [message]="t()(notice)"
      />
      @if (notice === 'recordScopeSelect' && scopeLabel(); as label) {
        <p>{{ label }}</p>
      }
      @if (notice === 'invoiceUnavailable') {
        <button hlmBtn variant="outline" type="button" (click)="retry()">
          <nabs-action-icon action="retry" />
          {{ t()('invoiceRetry') }}
        </button>
      }
    }
    @if (invoice(); as saved) {
      @let item = balance()?.item;
      <nabs-record-layout>
        <nabs-task-navigator
          aside
          id="sales-invoice-tasks"
          [label]="t()('recordTasks')"
          [tasks]="tasks()"
          [current]="
            item?.status === 'paid' && !item?.toRefund
              ? undefined
              : item?.cancellation
                ? 'cancellation'
                : 'payment'
          "
        />
        <section
          id="sales-invoice-facts"
          class="min-w-0 rounded-lg border bg-card p-4 text-card-foreground [overflow-wrap:anywhere]"
          aria-labelledby="sales-invoice-status"
        >
          <!-- What the invoice is about now: open, to pay back or paid. -->
          <nabs-record-head
            headingId="sales-invoice-status"
            [caption]="t()(headline(item).label)"
            [figure]="format().money(headline(item).amount ?? saved.total)"
          >
            @if (item) {
              @let state = invoiceStatus(item.status);
              <nabs-status-label
                state
                [tone]="state.tone"
                [icon]="state.icon"
                >{{ t()(state.label) }}</nabs-status-label
              >
            }
            @if (item?.status === 'overdue') {
              <p class="m-0 font-medium text-destructive">
                {{
                  t()('invoiceOverdueHint').replace(
                    '{date}',
                    format().date(saved.dueDate)
                  )
                }}
              </p>
            } @else if (item && item.status !== 'paid' && !item.cancellation) {
              <p class="m-0 text-muted-foreground">
                {{ t()('invoiceDueDate') }} {{ format().date(saved.dueDate) }}
              </p>
            }
            @if (payable()) {
              <button
                action
                hlmBtn
                type="button"
                aria-controls="sales-invoice-payment"
                [variant]="paying() || reversing() ? 'outline' : 'default'"
                [attr.aria-expanded]="paying()"
                (click)="togglePayment()"
              >
                <nabs-action-icon action="payment" />
                {{
                  t()(
                    item?.toRefund
                      ? 'invoiceRefundRecord'
                      : 'invoiceRecordPayment'
                  )
                }}
              </button>
            }
          </nabs-record-head>
          @if (paying() && item) {
            @let refund = !!item.toRefund;
            <form
              id="sales-invoice-payment"
              class="mb-4 grid max-w-xl gap-3 rounded-md border p-3"
              aria-labelledby="sales-invoice-payment-title"
              (submit)="$event.preventDefault(); record(saved, item)"
            >
              <h3
                #paymentHeading
                tabindex="-1"
                class="m-0 text-base font-semibold"
                id="sales-invoice-payment-title"
              >
                {{
                  t()(refund ? 'invoiceRefundRecord' : 'invoiceRecordPayment')
                }}
              </h3>
              <p class="m-0" id="sales-invoice-payment-help">
                {{ t()(refund ? 'invoiceRefundHelp' : 'invoicePaymentHelp') }}
              </p>
              <div class="grid gap-3 sm:grid-cols-2">
                <div class="grid gap-1">
                  <label hlmLabel for="sales-invoice-payment-amount"
                    >{{ t()('invoicePaymentAmount') }} (EUR)</label
                  >
                  <input
                    hlmInput
                    id="sales-invoice-payment-amount"
                    inputmode="decimal"
                    autocomplete="off"
                    maxlength="20"
                    required
                    [formControl]="amount"
                  />
                </div>
                <div class="grid gap-1">
                  <label hlmLabel for="sales-invoice-payment-date">{{
                    t()('invoicePaymentDate')
                  }}</label>
                  <nabs-date-field
                    inputId="sales-invoice-payment-date"
                    [min]="earliest()"
                    [max]="today()"
                    required
                    [formControl]="paymentDate"
                  />
                </div>
              </div>
              <div class="grid gap-1">
                <label hlmLabel for="sales-invoice-payment-reference">{{
                  t()('invoicePaymentReference')
                }}</label>
                <input
                  hlmInput
                  id="sales-invoice-payment-reference"
                  autocomplete="off"
                  maxlength="140"
                  aria-describedby="sales-invoice-payment-reference-hint"
                  required
                  [formControl]="reference"
                />
                <small
                  id="sales-invoice-payment-reference-hint"
                  class="text-muted-foreground"
                  >{{ t()('invoicePaymentReferenceHint') }}</small
                >
              </div>
              @if (discountRest(); as rest) {
                <label hlmLabel class="items-start leading-normal font-normal">
                  <hlm-checkbox
                    class="mt-0.5"
                    [checked]="restIsDiscount()"
                    [disabled]="paymentBusy()"
                    (checkedChange)="restIsDiscount.set($event)"
                  />
                  <span
                    >{{
                      t()('cashDiscountRest').replace(
                        '{amount}',
                        format().money(rest)
                      )
                    }}<small class="block text-muted-foreground">{{
                      t()('cashDiscountRestHint')
                    }}</small></span
                  >
                </label>
              }
              @if (late(); as question) {
                <div
                  #lateQuestion
                  tabindex="-1"
                  role="group"
                  aria-labelledby="sales-invoice-payment-late-text"
                  class="grid gap-3 rounded-md border border-warning p-3"
                >
                  <p class="m-0" id="sales-invoice-payment-late-text">
                    {{ question }}
                  </p>
                  <div class="flex flex-wrap gap-2">
                    <button
                      hlmBtn
                      type="button"
                      [disabled]="paymentBusy()"
                      (click)="
                        restIsDiscount.set(false);
                        record(saved, item, confirmed)
                      "
                    >
                      <nabs-action-icon action="payment" />
                      {{ t()('cashDiscountLateNo') }}
                    </button>
                    <button
                      hlmBtn
                      variant="outline"
                      type="button"
                      [disabled]="paymentBusy()"
                      (click)="
                        record(saved, item, {
                          second: confirmed.second,
                          lateCashDiscount: true,
                        })
                      "
                    >
                      <nabs-action-icon action="confirm" />
                      {{ t()('cashDiscountLateYes') }}
                    </button>
                  </div>
                </div>
              } @else if (twin(); as same) {
                <div
                  #twinQuestion
                  tabindex="-1"
                  id="sales-invoice-payment-twin"
                  role="group"
                  aria-labelledby="sales-invoice-payment-twin-text"
                  class="grid gap-3 rounded-md border border-warning p-3"
                >
                  <p class="m-0" id="sales-invoice-payment-twin-text">
                    {{ twinText(same) }}
                    @if (!exceeds(same.amount, balanceOf(item))) {
                      <strong>{{ t()('invoicePaymentTwinAsk') }}</strong>
                    }
                  </p>
                  <div class="flex flex-wrap gap-2">
                    <button
                      hlmBtn
                      type="button"
                      [disabled]="paymentBusy()"
                      (click)="showPayments()"
                    >
                      <nabs-action-icon action="payment" />
                      {{ t()('invoicePaymentTwinShow') }}
                    </button>
                    @if (!exceeds(same.amount, balanceOf(item))) {
                      <button
                        hlmBtn
                        variant="outline"
                        type="button"
                        [disabled]="paymentBusy()"
                        (click)="
                          record(saved, item, {
                            lateCashDiscount: confirmed.lateCashDiscount,
                            second: true,
                          })
                        "
                      >
                        <nabs-action-icon action="create" />
                        {{ t()('invoicePaymentTwinRecord') }}
                      </button>
                    }
                  </div>
                </div>
              } @else {
                <div class="flex flex-wrap gap-2">
                  <button
                    hlmBtn
                    type="submit"
                    aria-describedby="sales-invoice-payment-help"
                    [disabled]="paymentBusy()"
                  >
                    <nabs-action-icon action="confirm" />
                    {{
                      t()(
                        refund
                          ? 'invoiceRefundConfirm'
                          : 'invoicePaymentConfirm'
                      )
                    }}
                  </button>
                  <button
                    hlmBtn
                    variant="outline"
                    type="button"
                    [disabled]="paymentBusy()"
                    (click)="togglePayment()"
                  >
                    <nabs-action-icon action="cancel" />
                    {{ t()('cancel') }}
                  </button>
                </div>
              }
            </form>
          }
          <nabs-feedback
            [tone]="paymentNotice()?.tone ?? 'neutral'"
            [message]="paymentText()"
          />
          @if (item?.toRefund; as amount) {
            <nabs-feedback
              [message]="
                t()('invoiceToRefundHint').replace(
                  '{amount}',
                  format().money(amount)
                )
              "
            />
          }
          <dl
            class="m-0 grid grid-cols-[fit-content(45%)_minmax(0,1fr)] gap-x-4 gap-y-2 [&_dt]:text-muted-foreground"
          >
            <dt>{{ t()('customer') }}</dt>
            <dd>
              @if (partnerScope()) {
                <a
                  [routerLink]="[partnersRoute, saved.customer.id, 'file']"
                  [queryParams]="partnerScope()"
                  ><nabs-record-icon
                    class="me-1.5 align-[-0.15em]"
                    kind="partner"
                  />{{ saved.customer.name }}</a
                >
              } @else {
                {{ saved.customer.name }}
              }
              ·
              <bdi class="font-mono text-muted-foreground">{{
                saved.customer.code
              }}</bdi>
            </dd>
            <dt>{{ t()('invoiceOrder') }}</dt>
            <dd>
              @if (orderScope()) {
                <a
                  [routerLink]="[salesOrdersRoute, saved.orderId]"
                  [queryParams]="orderScope()"
                  ><nabs-record-icon
                    class="me-1.5 align-[-0.15em]"
                    kind="sales-order"
                  />{{ saved.orderNumber }}</a
                >
              } @else {
                {{ saved.orderNumber }}
              }
            </dd>
            @if (saved.customerReference; as reference) {
              <dt>{{ t()('customerReference') }}</dt>
              <dd>{{ reference }}</dd>
            }
            <dt>{{ t()('invoiceKind') }}</dt>
            <dd>
              {{ t()(kindOf(saved)) }}
            </dd>
            @if (saved.servicePeriod; as period) {
              <dt>{{ t()('invoicePeriod') }}</dt>
              <dd>{{ periodText(t(), format(), period) }}</dd>
            }
            <dt>{{ t()('invoiceIssued') }}</dt>
            <dd>{{ format().instant(saved.issuedAt) }}</dd>
            <dt>{{ t()('invoiceDueDate') }}</dt>
            <dd>
              {{ format().date(saved.dueDate) }} ·
              {{
                t()('invoicePaymentDays').replace(
                  '{days}',
                  saved.paymentDays.toString()
                )
              }}
            </dd>
            @if (saved.deliveryNotes.length) {
              <dt>{{ t()('invoiceDeliveryNotes') }}</dt>
              <dd>
                @for (note of saved.deliveryNotes; track note.shipmentId) {
                  <span class="block"
                    >{{ note.number }} ·
                    <span class="text-muted-foreground">{{
                      format().instant(note.shippedAt)
                    }}</span></span
                  >
                }
              </dd>
            }
            <dt>{{ t()('invoiceTotal') }}</dt>
            <dd class="font-semibold">{{ format().money(saved.total) }}</dd>
            @if (item) {
              @if (item.cashDiscount; as discount) {
                <dt>{{ t()('cashDiscountEarly') }}</dt>
                <dd>{{ discountText(discount) }}</dd>
              }
            }
          </dl>
          <nabs-record-mail
            class="mt-3 block"
            [record]="{ kind: 'sales-invoice', id: saved.id }"
            [number]="saved.number"
            [partnerId]="saved.customer.id"
            [pdfPath]="pdfPath()"
            [eInvoice]="true"
            [sendable]="!item?.cancellation"
            audience="customer"
          >
            <button
              hlmBtn
              variant="outline"
              type="button"
              [disabled]="xmlBusy()"
              (click)="downloadXml(saved)"
            >
              <nabs-action-icon action="eInvoice" />
              {{ t()('invoiceDownloadXml') }}
            </button>
            @if (creditable()) {
              <nabs-action-group mailRowEnd>
                <ng-template #more>
                  <button
                    hlmBtn
                    variant="outline"
                    type="button"
                    aria-haspopup="dialog"
                    (click)="startCredit()"
                  >
                    <nabs-action-icon action="undo" />
                    {{ t()('invoiceCreditStart') }}
                  </button>
                  @if (cancellable()) {
                    <button
                      hlmBtn
                      variant="outline"
                      type="button"
                      aria-controls="sales-invoice-cancel"
                      [attr.aria-expanded]="cancelling()"
                      (click)="toggleCancel()"
                    >
                      <nabs-action-icon action="stop" />
                      {{ t()('invoiceCancel') }}
                    </button>
                  }
                </ng-template>
              </nabs-action-group>
            }
          </nabs-record-mail>
          <nabs-feedback
            [tone]="xmlMessage() === 'busy' ? 'neutral' : 'error'"
            [message]="xmlMessage() ? t()(xmlMessage()!) : ''"
          />
          <nabs-invoice-credit-dialog
            [invoice]="saved"
            (credited)="credited($event)"
          />
          @if (cancelling()) {
            <form
              id="sales-invoice-cancel"
              class="mt-3 grid max-w-xl gap-3 rounded-md border p-3"
              aria-labelledby="sales-invoice-cancel-title"
              (submit)="$event.preventDefault(); cancel(saved)"
            >
              <h3
                #cancelHeading
                tabindex="-1"
                class="m-0 text-base font-semibold"
                id="sales-invoice-cancel-title"
              >
                {{ t()('invoiceCancel') }}
              </h3>
              <p class="m-0" id="sales-invoice-cancel-help">
                {{
                  t()(
                    saved.progress
                      ? 'invoiceProgressCancelHelp'
                      : 'invoiceCancelHelp'
                  )
                }}
              </p>
              <div class="grid gap-1">
                <label hlmLabel for="sales-invoice-cancel-reason">{{
                  t()('invoiceCancelReason')
                }}</label>
                <input
                  hlmInput
                  id="sales-invoice-cancel-reason"
                  autocomplete="off"
                  maxlength="140"
                  aria-describedby="sales-invoice-cancel-reason-hint"
                  required
                  [formControl]="cancelReason"
                />
                <small
                  id="sales-invoice-cancel-reason-hint"
                  class="text-muted-foreground"
                  >{{ t()('invoiceCancelReasonHint') }}</small
                >
              </div>
              <div class="flex flex-wrap gap-2">
                <button
                  hlmBtn
                  variant="destructive"
                  type="submit"
                  aria-describedby="sales-invoice-cancel-help"
                  [disabled]="cancelBusy()"
                >
                  <nabs-action-icon action="stop" />
                  {{ t()('invoiceCancelConfirm') }}
                </button>
                <button
                  hlmBtn
                  variant="outline"
                  type="button"
                  [disabled]="cancelBusy()"
                  (click)="cancelling.set(false)"
                >
                  <nabs-action-icon action="back" />
                  {{ t()('invoiceKeep') }}
                </button>
              </div>
              <nabs-feedback
                [tone]="cancelBusy() ? 'neutral' : 'error'"
                [message]="cancelText()"
              />
            </form>
          }
        </section>
        @if (item?.cancellation; as own) {
          <section
            id="sales-invoice-cancellation"
            class="min-w-0 rounded-lg border bg-card p-4 text-card-foreground [overflow-wrap:anywhere]"
            aria-labelledby="sales-invoice-cancellation-title"
          >
            <h2
              class="mt-0 mb-3 text-base font-semibold"
              id="sales-invoice-cancellation-title"
            >
              {{ t()('invoiceCancellation') }} {{ own.number }}
            </h2>
            <dl
              class="m-0 grid grid-cols-[fit-content(45%)_minmax(0,1fr)] gap-x-4 gap-y-2 [&_dt]:text-muted-foreground"
            >
              <dt>{{ t()('invoiceCancelled') }}</dt>
              <dd>{{ format().instant(own.cancelledAt) }}</dd>
              @if (own.cancelledBy) {
                <dt>{{ t()('invoiceCancelledBy') }}</dt>
                <dd>{{ own.cancelledBy }}</dd>
              }
              <dt>{{ t()('invoiceCancelReason') }}</dt>
              <dd>{{ own.reason }}</dd>
              <dt>{{ t()('invoiceCredited') }}</dt>
              <dd class="font-semibold">{{ format().money(saved.total) }}</dd>
            </dl>
            <nabs-record-mail
              class="mt-3 block"
              [record]="{ kind: 'sales-invoice', id: saved.id }"
              letter="invoice-cancellation"
              [number]="own.number"
              [partnerId]="saved.customer.id"
              [pdfPath]="cancellationPdfPath(saved.id)"
              [eInvoice]="true"
              audience="customer"
            >
              <button
                hlmBtn
                variant="outline"
                type="button"
                [disabled]="xmlBusy()"
                (click)="downloadXml(saved, own)"
              >
                <nabs-action-icon action="eInvoice" />
                {{ t()('invoiceDownloadXml') }}
              </button>
            </nabs-record-mail>
            <p class="mt-3 mb-0">
              {{ t()('invoiceBillAgain') }}
              @if (orderScope()) {
                <a
                  [routerLink]="[salesOrdersRoute, saved.orderId]"
                  [queryParams]="orderScope()"
                  ><nabs-record-icon
                    class="me-1.5 align-[-0.15em]"
                    kind="sales-order"
                  />{{ t()('invoiceToOrder') }}</a
                >
              }
            </p>
          </section>
        }
        @if (item?.credits?.length) {
          <section
            id="sales-invoice-credits"
            class="grid min-w-0 gap-3 rounded-lg border bg-card p-4 text-card-foreground [overflow-wrap:anywhere]"
            aria-labelledby="sales-invoice-credits-title"
          >
            <h2
              class="m-0 text-base font-semibold"
              id="sales-invoice-credits-title"
            >
              {{ t()('invoiceCredits') }}
            </h2>
            @for (credit of item?.credits; track credit.id) {
              @let detail = credits().get(credit.id);
              <article
                class="grid gap-2 border-t pt-3"
                [attr.aria-labelledby]="'credit-' + credit.id"
              >
                <h3
                  class="m-0 flex flex-wrap justify-between gap-x-4 text-sm font-semibold"
                  [id]="'credit-' + credit.id"
                >
                  <span>{{ credit.number }}</span>
                  <span class="tabular-nums"
                    >− {{ format().money(credit.total) }}</span
                  >
                </h3>
                <p class="m-0 text-sm text-muted-foreground">
                  {{ creditedText(credit, detail) }}
                </p>
                <p class="m-0">{{ credit.reason }}</p>
                @if (detail) {
                  <ul class="m-0 grid gap-1 ps-5 text-sm">
                    @for (line of detail.lines; track line.lineId) {
                      <li>{{ creditedLine(line) }}</li>
                    }
                  </ul>
                }
                <nabs-record-mail
                  [record]="{ kind: 'sales-invoice', id: saved.id }"
                  letter="invoice-credit"
                  [creditId]="credit.id"
                  [number]="credit.number"
                  [partnerId]="saved.customer.id"
                  [attachmentPath]="creditPdfPath(saved.id, credit.id)"
                  [eInvoice]="true"
                  audience="customer"
                >
                  <button
                    hlmBtn
                    variant="outline"
                    type="button"
                    [disabled]="xmlBusy()"
                    [attr.aria-label]="
                      t()('invoiceCreditPdf').replace('{number}', credit.number)
                    "
                    (click)="openCredit(saved, credit)"
                  >
                    <nabs-action-icon action="file" />
                    {{ t()('mailOpenPdf') }}
                  </button>
                  <button
                    hlmBtn
                    variant="outline"
                    type="button"
                    [disabled]="xmlBusy()"
                    [attr.aria-label]="
                      t()('invoiceCreditXml').replace('{number}', credit.number)
                    "
                    (click)="downloadXml(saved, credit, true)"
                  >
                    <nabs-action-icon action="eInvoice" />
                    {{ t()('invoiceXml') }}
                  </button>
                </nabs-record-mail>
              </article>
            }
            <p class="m-0 text-sm text-muted-foreground">
              {{ t()('invoiceCreditNoCancel') }}
            </p>
          </section>
        }
        <section
          id="sales-invoice-lines"
          class="min-w-0 rounded-lg border bg-card p-4 text-card-foreground [overflow-wrap:anywhere]"
          aria-labelledby="sales-invoice-lines-title"
        >
          <h2
            class="mt-0 mb-3 text-base font-semibold"
            id="sales-invoice-lines-title"
          >
            {{ t()('invoiceLines') }}
          </h2>
          <nabs-record-list
            [caption]="t()('invoiceLines')"
            [hideCaption]="true"
            [columns]="lineColumns()"
            [rows]="saved.lines"
            [key]="lineKey"
          >
            <ng-template [nabsCellOf]="saved.lines" nabsCell="net" let-line>
              {{ format().money(line.gross ?? line.net) }}
              @if (line.orderDiscount !== '0.00') {
                <span class="block text-xs text-muted-foreground"
                  >{{ t()('invoiceOrderDiscount') }}<br />{{
                    format().money(line.orderDiscount)
                  }}</span
                >
              }
            </ng-template>
            <ng-template [nabsCellOf]="saved.lines" nabsCell="article" let-line>
              {{ line.name }}
              <span class="block font-mono text-xs text-muted-foreground"
                ><nabs-record-link kind="article" [ref]="line.sku">{{
                  line.sku
                }}</nabs-record-link></span
              >
              <!-- The service period says it instead. -->
              @if (!saved.servicePeriod && line.performedAt; as performed) {
                <span class="block text-sm font-normal text-muted-foreground">{{
                  t()('invoicePerformedOn').replace(
                    '{date}',
                    format().date(performed.slice(0, 10))
                  )
                }}</span>
              }
              @if (line.text; as text) {
                <nabs-formatted-text
                  class="mt-1 text-muted-foreground"
                  [text]="text"
                />
              }
            </ng-template>
          </nabs-record-list>
          <dl
            class="ms-auto mt-3 grid max-w-sm grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 [&_dd]:text-end [&_dd]:tabular-nums [&_dt]:text-muted-foreground"
          >
            <!-- The lines above add up to the first sum: net, or incl. VAT. -->
            @if (saved.deductions.length) {
              <dt>
                {{
                  t()(saved.pricesIncludeVat ? 'invoiceWork' : 'invoiceWorkNet')
                }}
              </dt>
              <dd>{{ format().money(workOf(saved)) }}</dd>
              @for (own of saved.deductions; track own.invoiceId) {
                <dt>
                  <a
                    [routerLink]="[invoicesRoute, own.invoiceId]"
                    [queryParams]="scopeQuery()"
                    ><nabs-record-icon
                      class="me-1.5 align-[-0.15em]"
                      kind="invoice"
                    />{{ deductionText(own) }}</a
                  >
                </dt>
                <dd>
                  −
                  {{
                    format().money(saved.pricesIncludeVat ? own.total : own.net)
                  }}
                </dd>
              }
            }
            @if (saved.pricesIncludeVat) {
              <dt class="font-semibold text-foreground!">
                {{ format().priceLabel('invoiceTotal', true) }}
              </dt>
              <dd class="font-semibold">{{ format().money(saved.total) }}</dd>
            } @else {
              <dt>{{ t()('invoiceNet') }}</dt>
              <dd>{{ format().money(saved.net) }}</dd>
            }
            @for (tax of saved.taxes; track tax.percent + tax.taxCase) {
              <dt>{{ taxLine(tax, saved.pricesIncludeVat) }}</dt>
              <dd>{{ format().money(tax.amount) }}</dd>
            }
            @if (saved.pricesIncludeVat) {
              <dt>{{ t()('invoiceNet') }}</dt>
              <dd>{{ format().money(saved.net) }}</dd>
            } @else {
              <dt class="font-semibold text-foreground!">
                {{ t()('invoiceTotal') }}
              </dt>
              <dd class="font-semibold">{{ format().money(saved.total) }}</dd>
            }
            @if (item && taken().length) {
              @for (part of taken(); track part.label) {
                <dt>{{ t()(part.label) }}</dt>
                <dd>− {{ format().money(part.amount) }}</dd>
              }
              <dt class="font-semibold text-foreground!">
                {{
                  t()(item.toRefund ? 'invoiceToRefund' : 'invoiceRemaining')
                }}
              </dt>
              <dd class="font-semibold">
                {{ format().money(balanceOf(item)) }}
              </dd>
            }
          </dl>
        </section>
        @if (!item?.cancellation || balance()?.reversed?.length) {
          <section
            id="sales-invoice-payments"
            class="min-w-0 rounded-lg border bg-card p-4 text-card-foreground [overflow-wrap:anywhere]"
            aria-labelledby="sales-invoice-payments-title"
          >
            <h2
              class="mt-0 mb-3 text-base font-semibold"
              tabindex="-1"
              id="sales-invoice-payments-title"
            >
              {{ t()('invoicePayments') }}
            </h2>
            @if (balance(); as current) {
              @if (paymentRows().length) {
                <nabs-record-list
                  [caption]="t()('invoicePayments')"
                  [hideCaption]="true"
                  [columns]="paymentColumns()"
                  [rows]="paymentRows()"
                  [key]="paymentKey"
                >
                  <ng-template
                    [nabsCellOf]="paymentRows()"
                    nabsCell="reference"
                    let-payment
                  >
                    @if (payment.reversal) {
                      <s class="text-muted-foreground">{{
                        payment.reference
                      }}</s>
                      <span
                        class="block text-sm font-normal whitespace-normal text-muted-foreground"
                        >{{ reversedText(payment.reversal) }}</span
                      >
                    } @else {
                      {{ payment.reference }}
                    }
                    @if (payment.cashDiscount; as discount) {
                      <span
                        class="block text-sm font-normal text-muted-foreground"
                        >{{ t()('cashDiscount') }}
                        {{ format().money(discount) }}</span
                      >
                    }
                    @if (payment.refund) {
                      <span
                        class="block text-sm font-normal text-muted-foreground"
                        >{{ t()('invoiceRefund') }}</span
                      >
                    }
                  </ng-template>
                  <ng-template
                    [nabsCellOf]="paymentRows()"
                    nabsCell="amount"
                    let-payment
                  >
                    @if (payment.reversal) {
                      <s class="text-muted-foreground">{{
                        format().money(payment.amount)
                      }}</s>
                    } @else {
                      {{ payment.refund ? '−' : '' }}
                      {{ format().money(payment.amount) }}
                    }
                  </ng-template>
                  <ng-template
                    [nabsCellOf]="paymentRows()"
                    nabsCell="actions"
                    let-payment
                  >
                    @if (!payment.reversal) {
                      <button
                        hlmBtn
                        size="sm"
                        variant="ghost"
                        type="button"
                        aria-controls="sales-invoice-reverse"
                        [attr.aria-expanded]="
                          reversing()?.commandId === payment.commandId
                        "
                        [disabled]="reverseBusy()"
                        (click)="startReversal(payment)"
                      >
                        <nabs-action-icon action="undo" />
                        {{ t()('invoicePaymentReverse') }}
                      </button>
                    }
                  </ng-template>
                </nabs-record-list>
              } @else {
                <p class="m-0 text-muted-foreground">
                  {{ t()('invoiceNoPayments') }}
                </p>
              }
              @if (reversing(); as payment) {
                <form
                  id="sales-invoice-reverse"
                  class="mt-3 grid max-w-xl gap-3 rounded-md border p-3"
                  aria-labelledby="sales-invoice-reverse-title"
                  (submit)="$event.preventDefault(); reverse(saved, payment)"
                >
                  <h3
                    tabindex="-1"
                    class="m-0 text-base font-semibold"
                    id="sales-invoice-reverse-title"
                  >
                    {{ t()('invoicePaymentReverseTitle') }}
                  </h3>
                  <p class="m-0" id="sales-invoice-reverse-help">
                    {{
                      t()(
                        payment.refund
                          ? 'invoiceRefundReverseHelp'
                          : 'invoicePaymentReverseHelp'
                      )
                        .replace('{amount}', format().money(payment.amount))
                        .replace('{date}', format().date(payment.paymentDate))
                    }}
                  </p>
                  <div class="grid gap-1">
                    <label hlmLabel for="sales-invoice-reverse-reason">{{
                      t()('invoiceCancelReason')
                    }}</label>
                    <input
                      hlmInput
                      id="sales-invoice-reverse-reason"
                      autocomplete="off"
                      maxlength="140"
                      aria-describedby="sales-invoice-reverse-reason-hint"
                      required
                      [formControl]="reverseReason"
                    />
                    <small
                      id="sales-invoice-reverse-reason-hint"
                      class="text-muted-foreground"
                      >{{ t()('invoicePaymentReverseHint') }}</small
                    >
                  </div>
                  <div class="flex flex-wrap gap-2">
                    <button
                      hlmBtn
                      type="submit"
                      aria-describedby="sales-invoice-reverse-help"
                      [disabled]="reverseBusy()"
                    >
                      <nabs-action-icon action="undo" />
                      {{ t()('invoicePaymentReverseConfirm') }}
                    </button>
                    <button
                      hlmBtn
                      variant="outline"
                      type="button"
                      [disabled]="reverseBusy()"
                      (click)="reversingId.set(null)"
                    >
                      <nabs-action-icon action="cancel" />
                      {{ t()('cancel') }}
                    </button>
                  </div>
                </form>
              }
              <nabs-feedback
                [tone]="reverseBusy() ? 'neutral' : 'error'"
                [message]="reverseText()"
              />
            } @else if (paymentsMessage(); as notice) {
              <nabs-feedback
                [tone]="notice === 'busy' ? 'neutral' : 'error'"
                [message]="t()(notice)"
              />
            }
          </section>
        }
        <nabs-mail-conversation
          id="sales-invoice-mail"
          sectionId="sales-invoice-mail"
          [reference]="{ kind: 'sales-invoice', id: saved.id }"
          [partnerId]="saved.customer.id"
        />
      </nabs-record-layout>
    }
  `,
})
export class SalesInvoiceDetail {
  private readonly api = inject(ArticleApi);
  private readonly route = inject(ActivatedRoute);
  private readonly injector = inject(Injector);
  private readonly preferences = inject(Preferences);
  protected readonly t = this.preferences.t;
  protected readonly format = inject(Values).format;
  protected taxLine(tax: InvoiceTotals['taxes'][number], within: boolean) {
    return taxText(this.t(), this.format(), tax, within);
  }
  protected readonly salesOrdersRoute = salesOrdersRoute;
  protected readonly partnersRoute = partnersRoute;
  protected readonly today = today;
  protected readonly earliest = earliest;
  protected readonly invoiceStatus = (state: string) =>
    status('invoice', state);
  private readonly path = toSignal(this.route.url, { requireSync: true });
  private readonly query = toSignal(this.route.queryParamMap, {
    requireSync: true,
  });
  private readonly scope = computed(() =>
    this.query().keys.length === 2 ? recordLinkScope(this.query()) : 'invalid',
  );
  protected readonly scopeLabel = computed(() => {
    const scope = this.scope();
    return scope && scope !== 'invalid' ? this.api.scopeLabel(scope) : null;
  });
  private readonly access = computed(() => {
    const id = this.path()[2]?.path;
    const scope = this.scope();
    if (
      !id ||
      !isArticleId(id) ||
      !scope ||
      scope === 'invalid' ||
      this.path().some((segment) => Object.keys(segment.parameters).length > 0)
    )
      return { error: 'recordScopeDenied' } as const;
    if (!this.api.freshCredential()) return { error: 'invoiceSignIn' } as const;
    const error = recordScopeStatus(
      scope,
      this.api.grant(),
      this.api.grants(),
      invoiceGrants.read,
    );
    if (error) return { error };
    return { id: id.toLowerCase(), context: this.api.scopedContext() };
  });
  private readonly attempt = signal(0);
  private readonly result = linkedSignal<unknown, Read<Invoice>>({
    source: this.access,
    computation: () => null,
  });
  private readonly payments = linkedSignal<unknown, Read<InvoiceBalance>>({
    source: this.access,
    computation: () => null,
  });
  protected readonly invoice = computed(() => {
    const result = this.result();
    return result?.kind === 'ok' ? result.value : null;
  });
  protected readonly balance = computed(() => {
    const result = this.payments();
    return result?.kind === 'ok' ? result.value : null;
  });
  protected readonly message = computed<Message | null>(() => {
    const error = this.access().error;
    if (error) return error;
    const result = this.result();
    if (!result) return 'busy';
    return result.kind === 'ok' ? null : result.message;
  });
  protected readonly paymentsMessage = computed<Message | null>(() => {
    const result = this.payments();
    if (!result) return 'busy';
    return result.kind === 'ok' ? null : result.message;
  });
  private readonly scopeQuery = computed(() =>
    recordScopeQuery(this.api.grant()),
  );
  private readonly has = (permission: string) =>
    this.api.grant()?.permissions.includes(permission) ?? false;
  protected readonly partnerScope = computed(() =>
    this.has(partnerRead) ? this.scopeQuery() : undefined,
  );
  protected readonly orderScope = computed(() =>
    this.has('sales.order.read') ? this.scopeQuery() : undefined,
  );
  protected readonly pdfPath = computed(() => {
    const invoice = this.invoice();
    return invoice ? invoicePdfPath(invoice.id) : null;
  });
  protected readonly payable = computed(() => {
    const item = this.balance()?.item;
    return (
      this.has(invoiceGrants.payment) &&
      !!item &&
      this.balanceOf(item) !== '0.00'
    );
  });
  /** The figure the invoice is about: what is open, else its total. */
  protected headline(item: InvoiceItem | undefined): {
    label: Message;
    amount?: string;
  } {
    if (item?.toRefund)
      return { label: 'invoiceToRefund', amount: item.toRefund };
    return item && item.status !== 'paid' && !item.cancellation
      ? { label: 'invoiceRemaining', amount: item.remaining }
      : { label: 'invoiceTotal' };
  }
  /** What a person can record now: the open balance, or what the customer
   * gets back. */
  protected balanceOf(item: InvoiceItem) {
    return item.toRefund ?? item.remaining;
  }
  // Whoever issues invoices also cancels them, as long as nothing is paid.
  protected readonly cancellable = computed(() => {
    const balance = this.balance();
    return (
      this.has(invoiceGrants.issue) &&
      !!balance &&
      !balance.payments.length &&
      !balance.item.credits.length &&
      !balance.item.cancellation
    );
  });
  // A part can be credited also once it is paid, until nothing is left.
  protected readonly creditable = computed(() => {
    const item = this.balance()?.item;
    return (
      this.has(invoiceGrants.issue) &&
      !!item &&
      !item.cancellation &&
      sumOf(...item.credits.map(({ total }) => total)) !== item.total
    );
  });
  /** The credit notes with their lines, as far as they are read. */
  protected readonly credits = linkedSignal<
    unknown,
    ReadonlyMap<string, InvoiceCredit>
  >({ source: this.access, computation: () => new Map() });
  private readonly creditDialog = viewChild(InvoiceCreditDialog);
  protected readonly invoicesRoute = salesInvoicesRoute;
  protected readonly periodText = periodText;
  protected kindOf(invoice: Invoice): Message {
    if (invoice.direct) return 'invoice';
    return invoice.progress
      ? 'invoiceProgress'
      : invoice.finalInvoice
        ? 'invoiceFinal'
        : 'invoicePartial';
  }
  /** What the lines add up to, before the progress invoices are off. */
  protected workOf(invoice: Invoice) {
    return invoice.pricesIncludeVat
      ? sumOf(invoice.total, ...invoice.deductions.map(({ total }) => total))
      : sumOf(invoice.net, ...invoice.deductions.map(({ net }) => net));
  }
  protected deductionText(own: Deduction) {
    return deductionText(this.t(), this.format(), own);
  }
  /** What was taken off the total so far. */
  protected readonly taken = computed(() => {
    const balance = this.balance();
    if (!balance || balance.item.cancellation) return [];
    const parts: { label: Message; amount: string }[] = [
      {
        label: 'invoiceCredited',
        amount: sumOf(...balance.item.credits.map(({ total }) => total)),
      },
      {
        label: 'invoicePaid',
        amount: sumOf(
          ...balance.payments.map(({ amount, refund }) =>
            refund ? `-${amount}` : amount,
          ),
        ),
      },
    ];
    parts.push({
      label: 'cashDiscount',
      amount: sumOf(
        ...balance.payments.map(({ cashDiscount }) => cashDiscount ?? '0.00'),
      ),
    });
    return parts.filter(({ amount }) => amount !== '0.00');
  });
  protected readonly crumbs = computed(() =>
    parentCrumbs({
      label: this.t()('salesInvoiceList'),
      route: [salesInvoicesRoute],
    }),
  );
  /** Nothing is left to pay, and nothing to pay back. */
  private readonly settled = computed(() => {
    const item = this.balance()?.item;
    return item?.status === 'paid' && !item.toRefund;
  });
  // The order and its shipments are done once an invoice bills them.
  protected readonly stages = computed(() => {
    const invoice = this.invoice();
    const paid = this.settled();
    return salesProcess(this.t(), {
      order: {
        state: invoice ? 'done' : undefined,
        link:
          invoice && this.orderScope()
            ? {
                route: [salesOrdersRoute, invoice.orderId],
                queryParams: this.orderScope(),
              }
            : null,
      },
      // An invoice for services only has no delivery.
      shipment: {
        state: invoice?.deliveryNotes.length ? 'done' : undefined,
      },
      invoice: { state: !invoice ? undefined : paid ? 'done' : 'current' },
    });
  });
  protected readonly tasks = computed((): WorkTask[] => {
    const invoice = this.invoice();
    if (!invoice) return [];
    const t = this.t();
    const balance = this.balance();
    const last = balance?.payments.at(-1);
    const cancellation = balance?.item.cancellation;
    return [
      {
        id: 'invoice',
        phase: t('stageInvoice'),
        label: t('taskInvoice'),
        icon: salesDefinitions.invoice.icon,
        fragment: 'sales-invoice-facts',
        state: 'done',
        done: {
          at: invoice.issuedAt,
          outcome: t(this.kindOf(invoice)),
        },
      },
      cancellation
        ? {
            id: 'cancellation',
            phase: t('stageInvoice'),
            label: t('invoiceCancellation'),
            icon: LucideBan,
            fragment: 'sales-invoice-cancellation',
            state: 'done',
            done: { at: cancellation.cancelledAt },
          }
        : {
            id: 'payment',
            phase: t('stageInvoice'),
            label: t(balance?.item.toRefund ? 'invoiceRefund' : 'taskPayment'),
            icon: LucideBanknoteArrowDown,
            fragment: 'sales-invoice-payments',
            state: !balance ? undefined : this.settled() ? 'done' : 'open',
            done: this.settled() && last ? { at: last.recordedAt } : null,
          },
    ];
  });
  protected readonly lineKey = (line: InvoiceLine) => line.lineId;
  protected readonly lineColumns = computed((): RecordColumn<InvoiceLine>[] => {
    const t = this.t();
    const format = this.format();
    const lines = this.invoice()?.lines ?? [];
    const gross = this.invoice()?.pricesIncludeVat ?? false;
    return [
      {
        key: 'article',
        label: t('invoiceArticle'),
        header: true,
        wrap: true,
        value: (line) => [line.name, line.sku].filter(Boolean).join(' · '),
        sort: (line) => line.name,
      },
      {
        key: 'quantity',
        label: t(
          lines.some((line) => line.unit !== 'EA')
            ? 'salesQuantity'
            : 'planningPieces',
        ),
        numeric: true,
        value: (line) => format.quantity(line.quantity, line.unit),
        sort: (line) => Number(line.quantity),
      },
      {
        key: 'price',
        label: format.priceLabel('salesUnitPrice', gross),
        numeric: true,
        value: (line) => format.unitPrice(line.unitPrice, line.per, line.unit),
        sort: (line) => Number(line.unitPrice),
      },
      ...(lines.some((line) => line.discountPercent)
        ? [
            {
              key: 'discount',
              label: t('quotationLineDiscount'),
              numeric: true,
              value: (line: InvoiceLine) =>
                line.discountPercent
                  ? format.percent(line.discountPercent)
                  : '–',
            },
          ]
        : []),
      {
        key: 'vat',
        label: t('invoiceVat'),
        numeric: true,
        value: (line) =>
          isTaxFree(line.taxCase)
            ? t(taxCaseLabels[line.taxCase])
            : format.percent(line.vatPercent),
      },
      {
        key: 'net',
        summary: 'figure',
        label: t(gross ? 'quotationLineGross' : 'quotationLineNet'),
        numeric: true,
        value: (line) => format.money(line.gross ?? line.net),
        sort: (line) => Number(line.gross ?? line.net),
      },
    ];
  });
  protected readonly paymentKey = (payment: Payment) => payment.commandId;
  /** What came in, with the payments taken back, in the order recorded. */
  protected readonly paymentRows = computed(
    (): (Payment & Partial<ReversedPayment>)[] => {
      const balance = this.balance();
      return balance?.reversed.length
        ? [...balance.payments, ...balance.reversed].sort(
            (a, b) => Date.parse(a.recordedAt) - Date.parse(b.recordedAt),
          )
        : (balance?.payments ?? []);
    },
  );
  protected readonly paymentColumns = computed(
    (): RecordColumn<Payment & Partial<ReversedPayment>>[] => {
      const t = this.t();
      const format = this.format();
      return [
        {
          key: 'date',
          summary: 'reference',
          label: t('invoicePaymentDate'),
          header: true,
          value: (payment) => format.date(payment.paymentDate),
          sort: (payment) => payment.paymentDate,
        },
        {
          key: 'reference',
          summary: 'title',
          label: t('invoicePaymentReference'),
          value: (payment) => payment.reference,
        },
        {
          key: 'amount',
          summary: 'figure',
          label: t('invoicePaymentAmount'),
          numeric: true,
          value: (payment) => format.money(payment.amount),
          sort: (payment) => Number(payment.amount),
        },
        {
          key: 'remaining',
          label: t('invoiceBalanceAfter'),
          numeric: true,
          value: (payment) =>
            payment.reversal ? '–' : format.money(payment.remaining),
        },
        {
          key: 'recorded',
          label: t('invoiceRecordedAt'),
          value: (payment) => format.instant(payment.recordedAt),
          sort: (payment) => payment.recordedAt,
        },
        ...(this.has(invoiceGrants.payment) && this.balance()?.payments.length
          ? [
              {
                key: 'actions',
                label: t('invoicePaymentReverse'),
                hiddenLabel: true,
              },
            ]
          : []),
      ];
    },
  );

  // Record payment: amount (the open balance), date (today) and reference.
  protected readonly paying = linkedSignal({
    source: this.access,
    computation: () => false,
  });
  private readonly paymentHeading =
    viewChild<ElementRef<HTMLHeadingElement>>('paymentHeading');
  protected readonly amount = new FormControl('', { nonNullable: true });
  protected readonly paymentDate = new FormControl('', { nonNullable: true });
  protected readonly reference = new FormControl('', { nonNullable: true });
  protected readonly paymentBusy = signal(false);
  protected readonly paymentNotice = signal<{
    key: Message;
    tone: 'neutral' | 'success' | 'error';
    amount?: string;
    refusal?: Refusal | null;
  } | null>(null);
  protected readonly exceeds = exceeds;
  /** The payment with the same amount, date and reference recorded already,
   * by someone else or in another window. */
  protected readonly twin = signal<Payment | null>(null);
  private readonly typedAmount = toSignal(this.amount.valueChanges, {
    initialValue: '',
  });
  /** What the typed amount leaves open, when that can be cash discount. */
  protected readonly discountRest = computed(() => {
    const item = this.balance()?.item;
    const amount = paymentAmount(this.typedAmount(), this.preferences.german());
    if (!item?.cashDiscount || item.toRefund || !amount) return null;
    if (exceeds(amount, item.remaining) || amount === item.remaining)
      return null;
    const rest = sumOf(item.remaining, `-${amount}`);
    return exceeds(rest, item.cashDiscount.amount) ? null : rest;
  });
  /** The person says so; another amount asks again. */
  protected readonly restIsDiscount = linkedSignal({
    source: this.discountRest,
    computation: () => false,
  });
  /** Asks whether the discount is granted after its last day. */
  protected readonly late = signal<string | null>(null);
  /** What the person already confirmed for this payment. */
  protected confirmed: Pick<PaymentInput, 'second' | 'lateCashDiscount'> = {};
  private readonly lateQuestion =
    viewChild<ElementRef<HTMLElement>>('lateQuestion');
  protected discountText(discount: InvoiceDiscount) {
    const text = cashDiscountText(this.t(), this.format(), discount);
    return discount.until < today()
      ? `${text} (${this.t()('cashDiscountOver')})`
      : text;
  }
  private readonly twinQuestion =
    viewChild<ElementRef<HTMLElement>>('twinQuestion');
  protected twinText(same: Payment) {
    const at = this.format().instant(same.recordedAt);
    const cut = at.lastIndexOf(', ');
    const by = stepBy(
      this.t(),
      this.api.actorId(),
      same.recordedBy,
      same.recordedByName,
    );
    return this.t()('invoicePaymentTwin')
      .replace('{amount}', this.format().money(same.amount))
      .replace('{date}', at.slice(0, cut))
      .replace('{time}', at.slice(cut + 2))
      .replace('{by}', () => by ?? '');
  }
  protected readonly paymentText = computed(() => {
    const notice = this.paymentNotice();
    if (!notice) return '';
    const text = refusalText(this.t(), notice.refusal) ?? this.t()(notice.key);
    return notice.amount
      ? text.replace('{amount}', this.format().money(notice.amount))
      : text;
  });
  protected readonly cancellationPdfPath = cancellationPdfPath;
  protected readonly creditPdfPath = creditPdfPath;
  protected readonly cancelling = linkedSignal({
    source: this.access,
    computation: () => false,
  });
  private readonly cancelHeading =
    viewChild<ElementRef<HTMLHeadingElement>>('cancelHeading');
  protected readonly cancelReason = new FormControl('', { nonNullable: true });
  protected readonly cancelBusy = signal(false);
  private readonly cancelNotice = signal<{
    key: Message;
    refusal?: Refusal | null;
  } | null>(null);
  protected readonly cancelText = computed(() => {
    const notice = this.cancelNotice();
    return notice
      ? (refusalText(this.t(), notice.refusal) ?? this.t()(notice.key))
      : '';
  });
  // Take back a payment recorded wrongly; it stays in the list.
  protected readonly reversingId = linkedSignal({
    source: this.access,
    computation: (): string | null => null,
  });
  protected readonly reversing = computed(
    () =>
      this.balance()?.payments.find(
        ({ commandId }) => commandId === this.reversingId(),
      ) ?? null,
  );
  protected readonly reverseReason = new FormControl('', {
    nonNullable: true,
  });
  protected readonly reverseBusy = signal(false);
  // A new choice of payment clears it.
  private readonly reverseNotice = linkedSignal({
    source: this.reversingId,
    computation: (): { key: Message; refusal?: Refusal | null } | null => null,
  });
  protected readonly reverseText = computed(() => {
    const notice = this.reverseNotice();
    return notice
      ? (refusalText(this.t(), notice.refusal) ?? this.t()(notice.key))
      : '';
  });
  private reverseCommand: { key: string; id: string } | null = null;
  protected reversedText({
    reason,
    at,
    by,
    byName,
  }: ReversedPayment['reversal']) {
    return this.t()('invoicePaymentReversed')
      .replace('{date}', this.format().instant(at))
      .replace(
        ' {by}',
        () => ` ${stepBy(this.t(), this.api.actorId(), by, byName) ?? ''}`,
      )
      .replace('{reason}', () => reason);
  }
  private cancelCommand: { reason: string; id: string } | null = null;
  private paymentCommand: { key: string; id: string } | null = null;
  protected readonly xmlBusy = signal(false);
  protected readonly xmlMessage = signal<Message | null>(null);
  private lifetime = new AbortController();

  constructor() {
    // What was wrong is being corrected; recording checks it again.
    merge(
      this.amount.valueChanges,
      this.paymentDate.valueChanges,
      this.reference.valueChanges,
    )
      .pipe(takeUntilDestroyed())
      .subscribe(() => {
        if (this.paymentBusy()) return;
        this.paymentNotice.set(null);
        this.dropQuestions();
      });
    inject(AssistantPanel).about(() => {
      const number = this.invoice()?.number;
      return number ? { kind: 'invoice', code: number } : null;
    });
    inject(DocumentTitle).record(() => this.invoice()?.number);
    inject(WorkspaceRecords).watch(() => {
      const invoice = this.invoice();
      return invoice
        ? {
            area: 'salesInvoiceList',
            route: [salesInvoicesRoute, invoice.id],
            label: invoice.number,
          }
        : null;
    });
    inject(DestroyRef).onDestroy(() => this.lifetime.abort());
    effect((onCleanup) => {
      const access = this.access();
      this.attempt();
      this.lifetime.abort();
      this.lifetime = new AbortController();
      this.paymentBusy.set(false);
      this.paymentNotice.set(null);
      this.dropQuestions();
      this.cancelBusy.set(false);
      this.cancelNotice.set(null);
      this.cancelCommand = null;
      this.reverseBusy.set(false);
      this.reverseCommand = null;
      this.xmlBusy.set(false);
      this.xmlMessage.set(null);
      this.paymentCommand = null;
      if (!access.id || !this.api.credentialStillCurrent()) return;
      this.result.set(null);
      this.payments.set(null);
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      const headers = this.api.requestHeaders();
      void readInvoice(access.id, headers, controller.signal).then((read) => {
        if (controller.signal.aborted || this.access() !== access) return;
        this.result.set(
          read.kind === 'ok'
            ? read
            : {
                kind: 'failed',
                message:
                  read.kind === 'denied'
                    ? 'invoiceReadRequired'
                    : read.kind === 'missing'
                      ? 'invoiceMissing'
                      : 'invoiceUnavailable',
              },
        );
      });
      void this.readPayments(access.id, headers, controller.signal);
    });
  }

  private async readPayments(
    id: string,
    headers: Record<string, string>,
    signal: AbortSignal,
  ) {
    const read = await readInvoicePayments(id, headers, signal);
    if (signal.aborted) return;
    if (read.kind === 'ok' && read.value.item.credits.length)
      void readInvoiceCredits(id, headers, signal).then((credits) => {
        if (!signal.aborted && credits.kind === 'ok')
          this.credits.set(
            new Map(credits.value.items.map((credit) => [credit.id, credit])),
          );
      });
    this.payments.set(
      read.kind === 'ok'
        ? read
        : {
            kind: 'failed',
            message:
              read.kind === 'denied'
                ? 'invoiceReadRequired'
                : 'invoicePaymentsUnavailable',
          },
    );
  }

  protected retry() {
    this.attempt.update((value) => value + 1);
  }

  protected togglePayment() {
    this.dropQuestions();
    if (this.paying()) {
      this.paying.set(false);
      this.paymentNotice.set(null);
      return;
    }
    const item = this.balance()?.item;
    if (!item) return;
    this.amount.setValue(
      shownAmount(this.balanceOf(item), this.preferences.german()),
    );
    this.paymentDate.setValue(today());
    this.reference.setValue('');
    this.paymentNotice.set(null);
    this.cancelling.set(false);
    this.paying.set(true);
    afterNextRender(() => this.paymentHeading()?.nativeElement.focus(), {
      injector: this.injector,
    });
  }

  /** The normal way out: nothing is recorded, the payment there is shown. */
  protected showPayments() {
    this.togglePayment();
    focusField('sales-invoice-payments-title');
  }

  protected startCredit() {
    this.paying.set(false);
    this.paymentNotice.set(null);
    this.cancelling.set(false);
    void this.creditDialog()?.start();
  }

  protected credited(credit: InvoiceCredit) {
    const invoice = this.invoice();
    if (!invoice) return;
    toast.success(
      this.t()('invoiceCreditDone').replace('{number}', credit.number),
    );
    void this.readPayments(
      invoice.id,
      this.api.requestHeaders(),
      this.lifetime.signal,
    );
  }

  protected creditedText(credit: CreditSummary, detail?: InvoiceCredit) {
    const by = detail
      ? stepBy(
          this.t(),
          this.api.actorId(),
          detail.issuedBy,
          detail.issuedByName,
        )
      : '';
    return this.t()('invoiceCreditIssued')
      .replace('{date}', this.format().instant(credit.issuedAt))
      .replace('{by}', () => by ?? '')
      .trim();
  }

  /** `Drive module · 2 pieces · EUR 200.00`; credited by amount it has no
   * quantity to name. */
  protected creditedLine(line: InvoiceLine) {
    const format = this.format();
    const flat = line.unit === 'LS' && line.quantity === '1';
    return [
      line.name,
      ...(flat ? [] : [format.quantity(line.quantity, line.unit)]),
      format.money(line.gross ?? line.net),
    ].join(' · ');
  }

  protected async openCredit(invoice: Invoice, credit: CreditSummary) {
    if (this.xmlBusy()) return;
    const signal = this.lifetime.signal;
    this.xmlBusy.set(true);
    this.xmlMessage.set('busy');
    const read = await readOwnerPdf(
      creditPdfPath(invoice.id, credit.id),
      this.api.requestHeaders(),
      signal,
    );
    if (signal.aborted) return;
    this.xmlBusy.set(false);
    this.xmlMessage.set(
      read.kind === 'ready' ? null : 'invoiceCreditUnavailable',
    );
    if (read.kind === 'ready') openPdfBlob(read.pdf);
  }

  protected toggleCancel() {
    if (this.cancelling()) {
      this.cancelling.set(false);
      return;
    }
    this.cancelReason.setValue('');
    this.cancelNotice.set(null);
    this.paymentNotice.set(null);
    this.paying.set(false);
    this.cancelling.set(true);
    afterNextRender(() => this.cancelHeading()?.nativeElement.focus(), {
      injector: this.injector,
    });
  }

  protected async cancel(invoice: Invoice) {
    if (this.cancelBusy()) return;
    const reason = this.cancelReason.value.trim();
    this.cancelNotice.set(null);
    if (!reason) return;
    // The same reason reuses its command; a lost answer replays.
    if (this.cancelCommand?.reason !== reason)
      this.cancelCommand = { reason, id: crypto.randomUUID() };
    const signal = this.lifetime.signal;
    this.cancelBusy.set(true);
    this.cancelNotice.set({ key: 'busy' });
    const result = await cancelInvoice(
      invoice.id,
      this.cancelCommand.id,
      reason,
      this.api.requestHeaders(),
      signal,
    );
    if (signal.aborted) return;
    this.cancelBusy.set(false);
    if (result.kind !== 'ok') {
      if (result.kind !== 'unknown') this.cancelCommand = null;
      this.cancelNotice.set({
        key: cancelFailures[result.kind],
        refusal: result.refusal,
      });
      return;
    }
    this.cancelling.set(false);
    void this.readPayments(invoice.id, this.api.requestHeaders(), signal);
  }

  protected startReversal(payment: Payment) {
    this.reverseReason.setValue('');
    this.paymentNotice.set(null);
    this.paying.set(false);
    this.cancelling.set(false);
    this.reversingId.set(payment.commandId);
    focusField('sales-invoice-reverse-title');
  }

  protected async reverse(invoice: Invoice, payment: Payment) {
    const reason = this.reverseReason.value.trim();
    if (this.reverseBusy() || !reason) return;
    // Every retry reuses the command, so a payment is taken back once.
    const key = JSON.stringify([payment.commandId, reason]);
    if (this.reverseCommand?.key !== key)
      this.reverseCommand = { key, id: crypto.randomUUID() };
    const signal = this.lifetime.signal;
    this.reverseBusy.set(true);
    this.reverseNotice.set({ key: 'busy' });
    const result = await reversePayment(
      invoice.id,
      payment.commandId,
      this.reverseCommand.id,
      reason,
      this.api.requestHeaders(),
      signal,
    );
    if (signal.aborted) return;
    this.reverseBusy.set(false);
    if (result.kind === 'ok') {
      this.reversingId.set(null);
      this.payments.set(result);
      focusField('sales-invoice-payments-title');
      return;
    }
    this.reverseNotice.set({
      key: reverseFailures[result.kind],
      refusal: result.refusal,
    });
    // Someone else may have taken it back or recorded another one.
    if (result.kind !== 'conflict' && result.kind !== 'missing') return;
    await this.readPayments(invoice.id, this.api.requestHeaders(), signal);
    if (!signal.aborted && !this.reversing()) this.reversingId.set(null);
  }

  private dropQuestions() {
    this.twin.set(null);
    this.late.set(null);
  }

  protected async record(
    invoice: Invoice,
    item: InvoiceItem,
    confirmed: typeof this.confirmed = {},
  ) {
    if (this.paymentBusy()) return;
    const refund = !!item.toRefund;
    const amount = paymentAmount(this.amount.value, this.preferences.german());
    if (this.paymentDate.invalid) return;
    const paymentDate = this.paymentDate.value;
    const reference = this.reference.value.trim();
    // The marks at the fields say what is missing; a message says what is wrong.
    const wrong: Message | null =
      !blank(this.amount.value) &&
      (!amount || exceeds(amount, this.balanceOf(item)))
        ? refund
          ? 'invoiceRefundInvalid'
          : 'invoicePaymentAmountInvalid'
        : paymentDate > today() || paymentDate < earliest()
          ? 'invoicePaymentDateInvalid'
          : null;
    if (!amount || !paymentDate || !reference || wrong) {
      this.paymentNotice.set(wrong && { key: wrong, tone: 'error' });
      return;
    }
    this.confirmed = confirmed;
    const { second, lateCashDiscount } = confirmed;
    const cashDiscount = !!this.discountRest() && this.restIsDiscount();
    const input = {
      amount,
      paymentDate,
      reference,
      ...(refund ? { refund } : {}),
      ...(cashDiscount ? { cashDiscount } : {}),
      ...(cashDiscount && lateCashDiscount ? { lateCashDiscount } : {}),
      ...(second ? { second } : {}),
    };
    if (!second) this.twin.set(null);
    if (!lateCashDiscount) this.late.set(null);
    // The same reviewed payment reuses its command; a lost answer replays.
    const key = JSON.stringify([invoice.id, input]);
    if (this.paymentCommand?.key !== key)
      this.paymentCommand = { key, id: crypto.randomUUID() };
    const signal = this.lifetime.signal;
    this.paymentBusy.set(true);
    this.paymentNotice.set({ key: 'busy', tone: 'neutral' });
    const result = await recordPayment(
      invoice.id,
      this.paymentCommand.id,
      input,
      this.api.requestHeaders(),
      signal,
    );
    if (signal.aborted) return;
    // A changed balance is read again before the person retries.
    if (result.kind === 'conflict') {
      await this.readPayments(invoice.id, this.api.requestHeaders(), signal);
      if (signal.aborted) return;
    }
    this.paymentBusy.set(false);
    if (result.kind !== 'ok') {
      if (result.kind !== 'unknown') this.paymentCommand = null;
      const discount = item.cashDiscount;
      if (discount && result.refusal?.code === 'sales-cash-discount-late') {
        const format = this.format();
        this.dropQuestions();
        this.paymentNotice.set(null);
        this.late.set(
          this.t()('cashDiscountLateAsk')
            .replace('{date}', format.date(discount.until))
            .replace('{paid}', format.date(paymentDate))
            .replace(
              '{amount}',
              format.money(sumOf(item.remaining, `-${amount}`)),
            ),
        );
        // A changed balance was read, but the answer stands.
        this.restIsDiscount.set(true);
        afterNextRender(() => this.lateQuestion()?.nativeElement.focus(), {
          injector: this.injector,
        });
        return;
      }
      const same =
        result.kind === 'conflict' && !second
          ? this.balance()
              ?.payments.filter(
                (payment) =>
                  payment.amount === amount &&
                  payment.paymentDate === paymentDate &&
                  payment.reference === reference &&
                  payment.refund === refund,
              )
              .at(-1)
          : undefined;
      if (same) {
        this.paymentNotice.set(null);
        this.late.set(null);
        this.twin.set(same);
        afterNextRender(() => this.twinQuestion()?.nativeElement.focus(), {
          injector: this.injector,
        });
        return;
      }
      this.paymentNotice.set({
        key: paymentFailures[result.kind],
        tone: 'error',
        refusal: result.refusal,
      });
      return;
    }
    this.paymentCommand = null;
    this.dropQuestions();
    this.paying.set(false);
    const left = result.value.remaining;
    if (!refund)
      this.paymentNotice.set(
        left === '0.00'
          ? { key: 'invoicePaymentSettled', tone: 'success' }
          : { key: 'invoicePaymentSaved', tone: 'success', amount: left },
      );
    await this.readPayments(invoice.id, this.api.requestHeaders(), signal);
    if (signal.aborted || !refund) return;
    // Only the invoice says what is still to pay back.
    const rest = this.balance()?.item.toRefund;
    this.paymentNotice.set(
      rest
        ? { key: 'invoiceRefundSaved', tone: 'success', amount: rest }
        : { key: 'invoiceRefundSettled', tone: 'success' },
    );
  }

  protected async downloadXml(
    invoice: Invoice,
    document?: InvoiceCancellation | CreditSummary,
    credit = false,
  ) {
    if (this.xmlBusy()) return;
    const signal = this.lifetime.signal;
    this.xmlBusy.set(true);
    this.xmlMessage.set('busy');
    const result = await readInvoiceXml(
      invoice.id,
      document?.number ?? invoice.number,
      this.api.requestHeaders(),
      signal,
      document ? (credit ? `credits/${document.id}` : 'cancellation') : null,
    );
    if (signal.aborted) return;
    this.xmlBusy.set(false);
    if (result.kind === 'ready') {
      this.xmlMessage.set(null);
      saveBlob(result.xml, result.name);
      return;
    }
    this.xmlMessage.set(
      result.kind === 'denied'
        ? 'invoiceReadRequired'
        : result.kind === 'incomplete'
          ? 'invoiceXmlIncomplete'
          : result.kind === 'missing'
            ? 'invoiceMissing'
            : 'invoiceXmlUnavailable',
    );
  }
}
