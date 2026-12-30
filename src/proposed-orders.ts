import { RecordIcon } from './record-icon';
import { Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ArticleVersionBadge } from './article-version';
import { ArticleApi } from './article-api';
import { exact } from './part-quantity';
import type { ProposedOrder } from './order-purchasing-api';
import { partnersRoute } from './partner-api';
import { Preferences } from './preferences';
import { PriceBreakNote } from './price-break-note';
import { RecordLink } from './record-link';
import { recordScopeQuery } from './record-links';
import { Values } from './values';

/** Procurement's proposed purchase orders for stock, one per supplier, with
 * their lines. */
@Component({
  selector: 'nabs-proposed-orders',
  imports: [
    RecordIcon,
    ArticleVersionBadge,
    PriceBreakNote,
    RecordLink,
    RouterLink,
  ],
  template: `
    @for (order of orders(); track $index) {
      <article
        class="rounded-sm border px-3 py-2"
        [attr.aria-label]="order.supplier.name"
      >
        <h3 class="m-0 text-sm font-semibold">
          <a
            [routerLink]="[partnersRoute, order.supplier.id, 'file']"
            [queryParams]="scopeQuery()"
            ><nabs-record-icon
              class="me-1.5 align-[-0.15em]"
              kind="partner"
            /><bdi>{{ order.supplier.name }}</bdi>
            <span class="font-mono text-muted-foreground">
              {{ order.supplier.code }}</span
            ></a
          >
        </h3>
        <p class="m-0">
          {{ t()('orderPurchasingExpected') }}:
          {{ format().date(order.expectedDate) }}
          @if (order.total !== null) {
            · {{ t()('orderPurchasingTotal') }}:
            {{ format().money(order.total, order.currency) }}
          }
        </p>
        <ul class="my-1 ps-4">
          @for (line of order.lines; track $index) {
            <li>
              {{ format().ordered(line.quantity, line.unit, line.packed)
              }}{{ line.unit === 'EA' ? ' ×' : '' }}
              <nabs-record-link kind="article" [ref]="line.sku"
                >{{ line.sku }} · {{ line.name }}</nabs-record-link
              >
              <nabs-article-version [label]="line.version?.label" />
              @if (line.supplierArticleNumber; as number) {
                ({{ t()('orderPurchasingSupplierNumber') }}
                <bdi>{{ number }}</bdi>)
              }
              @if (line.unitPrice !== null && line.net !== null) {
                ·
                {{
                  format().unitPrice(
                    line.unitPrice,
                    line.pricePer,
                    line.unit,
                    order.currency
                  )
                }}
                · {{ t()('orderPurchasingNet') }}
                {{ format().money(line.net, order.currency) }}
              }
              @if (line.packed; as packed) {
                @if (packed.needed !== line.quantity) {
                  ·
                  {{
                    t()('orderPurchasingPackedNeeded').replace(
                      '{quantity}',
                      format().quantity(packed.needed, line.unit)
                    )
                  }}
                  @if (over(line.quantity, packed.needed); as more) {
                    ·
                    {{
                      t()('orderPurchasingPackedOver').replace(
                        '{quantity}',
                        format().quantity(more, line.unit)
                      )
                    }}
                  }
                }
              }
              @if (line.net !== null) {
                <nabs-price-break-note
                  [from]="line.priceBreakFrom"
                  [unit]="line.unit"
                  [cheaper]="line.cheaperBreak"
                  [quantity]="line.quantity"
                  [net]="line.net"
                  [currency]="order.currency"
                />
              }
            </li>
          }
        </ul>
      </article>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: var(--space-2);
      min-inline-size: 0;
      overflow-wrap: anywhere;
    }
  `,
})
export class ProposedOrders {
  private readonly api = inject(ArticleApi);
  protected readonly t = inject(Preferences).t;
  protected readonly format = inject(Values).format;
  readonly orders = input.required<readonly ProposedOrder[]>();
  protected readonly partnersRoute = partnersRoute;
  /** What a full pack brings beyond the need. */
  protected over(ordered: string, needed: string) {
    const more = exact(Number(ordered) - Number(needed));
    return more > 0 ? String(more) : null;
  }
  protected readonly scopeQuery = computed(() =>
    recordScopeQuery(this.api.grant() ?? undefined),
  );
}
