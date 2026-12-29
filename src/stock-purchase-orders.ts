import { ArticleVersionBadge } from './article-version';
import { PriceBreakNote } from './price-break-note';
import { RouterLink } from '@angular/router';
import { goodsReceiptGrants, goodsReceiptRoute } from './goods-receipt-route';
import { recordScopeQuery } from './record-links';
import { ActionIcon } from './action-icon';
import {
  Component,
  computed,
  DestroyRef,
  inject,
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
        [attr.aria-label]="order.number ?? t()('orderPurchasingDraft')"
      >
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
          <dt>{{ t()('purchaseOrderSummary') }}</dt>
          <dd class="flex flex-wrap items-center gap-2">
            @if (order.number) {
              <span class="font-semibold">{{ order.number }}</span>
            }
            <nabs-status-label
              [tone]="purchaseStatus[order.state].tone"
              [icon]="purchaseStatus[order.state].icon"
              >{{ t()(purchaseStatus[order.state].label) }}</nabs-status-label
            >
            @if (order.overdue) {
              <nabs-status-label tone="error">{{
                t()('orderPurchasingOverdue')
              }}</nabs-status-label>
            }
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
          } @else {
            <dt>{{ t()('orderPurchasingExpected') }}</dt>
            <dd>
              <nabs-purchase-due [order]="order" />
            </dd>
          }
          @if (order.confirmation?.supplierReference; as reference) {
            <dt>{{ t()('orderPurchasingSupplierReference') }}</dt>
            <dd>
              <bdi>{{ reference }}</bdi>
            </dd>
          }
          @if (order.total !== null) {
            <dt>{{ t()('orderPurchasingTotal') }}</dt>
            <dd>{{ format().money(order.total, order.currency) }}</dd>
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
        @let arriving =
          order.state === 'issued' || order.state === 'partly_received';
        @if (order.state === 'draft' || arriving) {
          <p class="m-0 flex flex-wrap items-center gap-2">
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
            }
          </p>
          @if (open()?.id === order.id) {
            <nabs-purchase-order-step
              [order]="order"
              [step]="open()!.step"
              (answered)="finish(order, $event)"
            />
          }
        }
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
