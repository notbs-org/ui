import { ArticleVersionBadge } from './article-version';
import { PriceBreakNote } from './price-break-note';
import { RouterLink } from '@angular/router';
import { goodsReceiptGrants, goodsReceiptRoute } from './goods-receipt-route';
import { recordScopeQuery } from './record-links';
import { ActionIcon } from './action-icon';
import {
  booleanAttribute,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  model,
  signal,
} from '@angular/core';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { PurchaseDue } from './purchase-due';
import { PurchaseOrderStep } from './purchase-order-step';
import { stepBy } from './actor-name';
import { ArticleApi } from './article-api';
import type { Message } from './messages';
import {
  bringsGoods,
  issueOrderPurchaseOrder,
  orderPurchasePdfPath,
  orderPurchasingGrants as grants,
  readOrderPurchaseOrder,
  type OrderPurchaseOrder,
  type PurchasingWrite,
  orderedVersions,
} from './order-purchasing-api';
import { Preferences } from './preferences';
import { ActionGroup } from './action-group';
import { RecordHead } from './record-head';
import { RecordIcon } from './record-icon';
import { RecordTags } from './record-tags';
import { salesOrdersRoute } from './sales-api';
import { RecordLink } from './record-link';
import { RecordCell, RecordList } from './record-list';
import { Feedback, StatusLabel } from './ui';
import { RecordMail } from './record-mail';
import { statuses, Values } from './values';

// Purchase orders with their facts, lines and the steps on them:
// the purchase-order detail, and the drafts just made for stock or a reorder.
// Every figure is Procurement's answer.
@Component({
  selector: 'nabs-stock-purchase-orders',
  imports: [
    RecordIcon,
    RecordTags,
    ActionGroup,
    RecordHead,
    ArticleVersionBadge,
    RecordLink,
    ActionIcon,
    HlmButtonImports,
    Feedback,
    PriceBreakNote,
    PurchaseDue,
    PurchaseOrderStep,
    RecordCell,
    RecordList,
    RecordMail,
    RouterLink,
    StatusLabel,
  ],
  template: `
    @for (order of orders(); track order.id) {
      <section
        class="order"
        [class]="page() ? 'rounded-lg border bg-card p-4' : ''"
        [attr.aria-label]="order.number ?? t()('orderPurchasingDraft')"
      >
        @let arriving =
          order.state === 'issued' || order.state === 'partly_received';
        <nabs-record-head
          [headingId]="'purchase-order-' + order.id"
          [caption]="t()('orderPurchasingTotal')"
          [figure]="
            order.total === null
              ? null
              : format().money(order.total, order.currency)
          "
        >
          <nabs-status-label
            state
            [tone]="purchaseStatus[order.state].tone"
            [icon]="purchaseStatus[order.state].icon"
            >{{ t()(purchaseStatus[order.state].label) }}</nabs-status-label
          >
          @if (order.overdue) {
            <nabs-status-label state tone="error">{{
              t()('orderPurchasingOverdue')
            }}</nabs-status-label>
          }
          @if (order.number && !page()) {
            <span state class="font-normal text-muted-foreground">{{
              order.number
            }}</span>
          }
          @if (!order.cancellation) {
            <p class="m-0" [class.text-destructive]="order.overdue">
              {{ t()('orderPurchasingExpected') }}:
              <nabs-purchase-due [order]="order" />
            </p>
          }
          @if (order.state === 'draft' || arriving) {
            <nabs-action-group action>
              @if (order.state === 'draft' && canIssue()) {
                <button
                  hlmBtn
                  type="button"
                  aria-describedby="stock-orders-issue-help"
                  [disabled]="busy()"
                  (click)="issue(order)"
                >
                  <nabs-action-icon action="publish" />
                  {{ t()('orderPurchasingIssue') }}
                </button>
              }
              @if (arriving && canReceive(order)) {
                <a
                  hlmBtn
                  class="no-underline"
                  [variant]="
                    mainStep(order) === 'receive' ? 'default' : 'outline'
                  "
                  [routerLink]="[goodsReceiptRoute, order.number, 'new']"
                  [queryParams]="scopeQuery()"
                >
                  <nabs-action-icon action="receive" />
                  {{ t()('goodsReceiptBook') }}
                </a>
              }
              @if (arriving && canConfirm()) {
                <button
                  hlmBtn
                  [variant]="
                    mainStep(order) === 'confirm' ? 'default' : 'outline'
                  "
                  type="button"
                  [attr.aria-expanded]="isOpen(order, 'confirm')"
                  (click)="toggle(order, 'confirm')"
                >
                  <nabs-action-icon action="confirm" />
                  {{
                    t()(
                      order.overdue
                        ? 'orderPurchasingSettleDate'
                        : 'orderPurchasingConfirm'
                    )
                  }}
                </button>
              }
              @if (canIssue()) {
                <ng-template #more>
                  <button
                    hlmBtn
                    variant="outline"
                    type="button"
                    [attr.aria-expanded]="isOpen(order, 'cancel')"
                    (click)="toggle(order, 'cancel')"
                  >
                    <nabs-action-icon action="stop" />
                    {{ t()('orderPurchasingCancel') }}
                  </button>
                </ng-template>
              }
            </nabs-action-group>
          }
        </nabs-record-head>
        @if (order.state === 'draft' || arriving) {
          @if (open()?.id === order.id) {
            <nabs-purchase-order-step
              [order]="order"
              [step]="open()!.step"
              (answered)="finish(order, $event)"
            />
          }
        }
        <dl
          class="m-0 grid grid-cols-[fit-content(45%)_minmax(0,1fr)] gap-x-4 gap-y-2 [&_dt]:text-muted-foreground"
        >
          <dt>{{ t()('orderPurchaseListSupplier') }}</dt>
          <dd>
            <nabs-record-link kind="partner" [ref]="order.supplier.id"
              ><bdi>{{ order.supplier.name }}</bdi></nabs-record-link
            >
            <bdi class="font-mono text-muted-foreground">
              {{ order.supplier.code }}</bdi
            >
          </dd>
          @if (order.cancellation; as cancellation) {
            <dt>{{ t()('orderPurchasingCancelledState') }}</dt>
            <dd>
              {{ format().instant(cancellation.cancelledAt) }}
              @if (by(cancellation); as actor) {
                · {{ actor }}
              }
            </dd>
            <dt>{{ t()('orderPurchasingCancelReason') }}</dt>
            <dd>{{ cancellation.reason }}</dd>
          }
          @if (order.confirmation?.supplierReference; as reference) {
            <dt>{{ t()('orderPurchasingSupplierReference') }}</dt>
            <dd>
              <bdi>{{ reference }}</bdi>
            </dd>
          }
          @if (page()) {
            @if (salesOrderOf(order); as id) {
              <dt>{{ t()('assemblySalesOrder') }}</dt>
              <dd>
                <a
                  [routerLink]="[salesOrdersRoute, id]"
                  [queryParams]="scopeQuery()"
                  ><nabs-record-icon
                    class="me-1.5 align-[-0.15em]"
                    kind="sales-order"
                  />{{ t()('orderPurchaseListOpenSalesOrder') }}</a
                >
              </dd>
            }
            @if (seesReceipts(order)) {
              <dt>{{ t()('purchaseDirectoryOpenReceipt') }}</dt>
              <dd>
                <a
                  [routerLink]="[goodsReceiptRoute, order.number]"
                  [queryParams]="scopeQuery()"
                  >{{ t()('orderPurchasingReceiptsShow') }}</a
                >
              </dd>
            }
            <dt>{{ t()('tags') }}</dt>
            <dd>
              <nabs-record-tags
                kind="purchase-order"
                [id]="order.id"
                [tags]="order.tags"
              />
            </dd>
          }
        </dl>
        <nabs-record-list
          [caption]="t()('purchaseOrderLines')"
          [hideCaption]="true"
          [rows]="order.lines"
        >
          <ng-template
            [nabsCellOf]="order.lines"
            nabsCell="article"
            [label]="t()('purchaseOrderArticle')"
            let-line
          >
            <span class="min-w-36 whitespace-normal">
              @if (line.sku) {
                <span class="font-mono font-normal"
                  ><nabs-record-link kind="article" [ref]="line.sku">{{
                    line.sku
                  }}</nabs-record-link></span
                >
                <nabs-article-version [label]="line.version?.label" />
                <br />
              }
              {{ line.name }}
            </span>
          </ng-template>
          <ng-template
            [nabsCellOf]="order.lines"
            nabsCell="quantity"
            [label]="t()('purchaseOrderQuantity')"
            numeric
            let-line
            >{{
              format().ordered(line.quantity, line.unit, line.packed)
            }}</ng-template
          >
          <ng-template
            [nabsCellOf]="order.lines"
            nabsCell="supplierNumber"
            [label]="t()('purchaseOrderSupplierNumber')"
            let-line
            ><bdi>{{ line.supplierArticleNumber ?? '–' }}</bdi></ng-template
          >
          @if (order.total !== null) {
            <ng-template
              [nabsCellOf]="order.lines"
              nabsCell="price"
              [label]="t()('orderPurchasingUnitPrice')"
              numeric
              let-line
            >
              @if (line.unitPrice !== null && line.net !== null) {
                <span class="[overflow-wrap:normal] whitespace-normal">
                  {{
                    format().unitPrice(
                      line.unitPrice,
                      line.pricePer,
                      line.unit,
                      order.currency
                    )
                  }}
                  <nabs-price-break-note
                    [from]="line.priceBreakFrom"
                    [unit]="line.unit"
                    [cheaper]="line.cheaperBreak"
                    [quantity]="line.quantity"
                    [net]="line.net"
                    [currency]="order.currency"
                  />
                </span>
              }
            </ng-template>
            <ng-template
              [nabsCellOf]="order.lines"
              nabsCell="net"
              [label]="t()('purchaseOrderNet')"
              numeric
              let-line
            >
              @if (line.net !== null) {
                {{ format().money(line.net, order.currency) }}
              }
            </ng-template>
          }
          <ng-template
            [nabsCellOf]="order.lines"
            nabsCell="due"
            [label]="t()('orderPurchasingExpected')"
            let-line
            >{{ format().date(line.dueDate) }}</ng-template
          >
        </nabs-record-list>
        @if (order.number && order.state !== 'draft') {
          <nabs-record-mail
            [record]="{ kind: 'order-purchase-order', id: order.id }"
            [number]="order.number"
            [partnerId]="order.supplier.id"
            [pdfPath]="order.total === null ? null : pdfPath(order)"
            [sendable]="order.state !== 'cancelled' && order.total !== null"
            [articleVersions]="orderedVersions(order.lines)"
            audience="supplier"
          />
        }
      </section>
    }
    @if (canIssue() && hasDraft()) {
      <p id="stock-orders-issue-help" class="text-sm text-muted-foreground">
        {{ t()('orderPurchasingIssueHelp') }}
      </p>
    }
    <nabs-feedback
      [tone]="message() === 'stockOrderIssued' ? 'neutral' : 'error'"
      [message]="message() ? t()(message()!) : ''"
    />
  `,
  styles: `
    :host {
      display: grid;
      gap: var(--section-gap, var(--space-4));
      overflow-wrap: anywhere;
    }
    .order {
      display: grid;
      gap: var(--space-3);
      min-inline-size: 0;
    }
  `,
})
export class StockPurchaseOrders {
  private readonly api = inject(ArticleApi);
  protected readonly t = inject(Preferences).t;
  protected readonly format = inject(Values).format;
  protected readonly orderedVersions = orderedVersions;
  protected readonly purchaseStatus = statuses.purchaseOrder;
  protected readonly pdfPath = orderPurchasePdfPath;
  readonly orders = model.required<OrderPurchaseOrder[]>();
  /** The order is the page: its card also has the order it is for and tags. */
  readonly page = input(false, { transform: booleanAttribute });
  protected readonly salesOrdersRoute = salesOrdersRoute;
  protected salesOrderOf(order: OrderPurchaseOrder) {
    return order.salesOrderId ?? order.forSalesOrderId ?? null;
  }
  protected readonly busy = signal(false);
  protected readonly message = signal<Message | null>(null);
  protected readonly canIssue = computed(() => this.may(grants.issue));
  protected readonly canConfirm = computed(() => this.may(grants.confirm));
  protected readonly goodsReceiptRoute = goodsReceiptRoute;
  protected readonly scopeQuery = computed(() =>
    recordScopeQuery(this.api.grant()),
  );
  protected canReceive(order: OrderPurchaseOrder) {
    return (
      !!order.number &&
      bringsGoods(order) &&
      goodsReceiptGrants.every((grant) => this.may(grant)) &&
      this.may(grants.receive)
    );
  }
  /** Something arrived, or the person cannot book it from here. */
  protected seesReceipts(order: OrderPurchaseOrder) {
    return (
      !!order.number &&
      !['draft', 'cancelled'].includes(order.state) &&
      (order.state !== 'issued' || !this.may(grants.receive)) &&
      bringsGoods(order) &&
      goodsReceiptGrants.every((grant) => this.may(grant))
    );
  }
  /** The one highlighted step: a date that has passed is settled first. */
  protected mainStep(order: OrderPurchaseOrder) {
    if (this.canConfirm() && (order.overdue || !this.canReceive(order)))
      return order.overdue || !order.confirmation ? 'confirm' : null;
    return this.canReceive(order) ? 'receive' : null;
  }
  /** The step whose form is open. */
  protected readonly open = signal<{
    id: string;
    step: 'confirm' | 'cancel';
  } | null>(null);
  protected readonly hasDraft = computed(() =>
    this.orders().some((order) => order.state === 'draft'),
  );
  private readonly lifetime = new AbortController();
  // Reused only to repeat the same command after an unconfirmed answer.
  private retry: { key: string; id: string } | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.lifetime.abort());
  }

  private may(grant: string) {
    const held = this.api.grant()?.permissions ?? [];
    return held.includes(grants.read) && held.includes(grant);
  }
  protected by(step: { by: string | null; byName: string | null }) {
    return stepBy(this.t(), this.api.actorId(), step.by, step.byName);
  }
  protected isOpen(order: OrderPurchaseOrder, step: 'confirm' | 'cancel') {
    const open = this.open();
    return open?.id === order.id && open.step === step;
  }
  protected toggle(order: OrderPurchaseOrder, step: 'confirm' | 'cancel') {
    this.message.set(null);
    this.open.set(this.isOpen(order, step) ? null : { id: order.id, step });
  }

  protected async issue(order: OrderPurchaseOrder) {
    if (this.busy()) return;
    const key = `${order.id}:${order.revision}`;
    if (this.retry?.key !== key) this.retry = { key, id: crypto.randomUUID() };
    const signal = this.lifetime.signal;
    this.busy.set(true);
    this.message.set(null);
    const result = await issueOrderPurchaseOrder(
      order,
      this.retry.id,
      this.api.requestHeaders(),
      signal,
    );
    if (signal.aborted) return;
    this.busy.set(false);
    if (result.kind === 'unknown') {
      this.message.set('orderPurchasingUnknown');
      return;
    }
    this.retry = null;
    await this.finish(order, result);
    if (result.kind === 'ok') this.message.set('stockOrderIssued');
  }

  /** A step was answered: shows the saved order, or reads the one that
   * changed in the meantime. */
  protected async finish(
    order: OrderPurchaseOrder,
    result: PurchasingWrite<OrderPurchaseOrder>,
  ) {
    this.open.set(null);
    // Answers to a command carry no tags.
    if (result.kind === 'ok')
      return this.replace({ ...result.value, tags: order.tags });
    this.message.set(
      result.kind === 'conflict'
        ? 'orderPurchasingStale'
        : result.kind === 'denied'
          ? 'orderPurchasingWriteDenied'
          : 'orderPurchasingInvalid',
    );
    if (result.kind !== 'conflict') return;
    const signal = this.lifetime.signal;
    const read = await readOrderPurchaseOrder(
      order.id,
      this.api.requestHeaders(),
      signal,
    );
    if (!signal.aborted && read.kind === 'ok') this.replace(read.value);
  }

  private replace(saved: OrderPurchaseOrder) {
    this.orders.update((list) =>
      list.map((entry) => (entry.id === saved.id ? saved : entry)),
    );
  }
}
