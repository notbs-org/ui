import {
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { ArticleApi } from './article-api';
import { readLineReservation, type LineReservation } from './order-supply-api';
import { Preferences } from './preferences';
import { recordScopeQuery } from './record-links';
import { salesOrdersRoute } from './sales-api';
import { Feedback, StatusLabel } from './ui';
import { UnitPipe } from './unit-pipe';

type Reservation =
  | { kind: 'found'; reservation: LineReservation }
  | { kind: 'loading' | 'settling' | 'missing' | 'denied' | 'unavailable' };

/**
 * Goal 1 order overview (#300): what is reserved for the order line,
 * from Inventory's own read. It links to the line status page.
 */
@Component({
  selector: 'nabs-order-supply',
  imports: [UnitPipe, Feedback, RouterLink, StatusLabel],
  template: `
    <section
      class="min-w-0 rounded-lg border bg-card p-4 text-card-foreground [overflow-wrap:anywhere]"
      aria-labelledby="order-supply-heading"
    >
      <h2 class="mt-0 mb-3 text-base font-semibold" id="order-supply-heading">
        {{ t()('supplyTitle') }}
      </h2>
      @let state = reservation();
      @switch (state.kind) {
        @case ('loading') {
          <nabs-feedback [message]="t()('busy')" />
        }
        @case ('settling') {
          <nabs-feedback [message]="t()('supplySettling')" />
        }
        @case ('missing') {
          <p>{{ t()('supplyNoReservation') }}</p>
        }
        @case ('denied') {
          <nabs-feedback [message]="t()('reservationDenied')" />
        }
        @case ('unavailable') {
          <nabs-feedback tone="error" [message]="t()('supplyUnavailable')" />
        }
        @case ('found') {
          @if (state.kind === 'found') {
            @let row = state.reservation;
            @let sold = quantities(row);
            <p class="summary">
              @if (fulfilled(row)) {
                <nabs-status-label tone="success">{{
                  t()('supplyFulfilled')
                }}</nabs-status-label>
              } @else if (row.outstanding === '0') {
                <nabs-status-label tone="success">{{
                  t()('supplyReserved')
                }}</nabs-status-label>
              } @else {
                <nabs-status-label tone="warning"
                  >{{ number(row.outstanding) }} {{ row.unit | nabsUnit }}
                  {{ t()('supplyMissing') }}</nabs-status-label
                >
              }
            </p>
            <dl class="figures">
              @if (sold) {
                <div>
                  <dt>{{ t()('supplyOrdered') }}</dt>
                  <dd>{{ number(sold.ordered) }} {{ row.unit | nabsUnit }}</dd>
                </div>
                @if (sold.shipped !== null) {
                  <div>
                    <dt>{{ t()('supplyShipped') }}</dt>
                    <dd>
                      {{ number(sold.shipped) }} {{ row.unit | nabsUnit }}
                    </dd>
                  </div>
                }
              }
              <!-- Inventory lowers its requested quantity with every
                   shipment: it is the need still open, not the order. -->
              <div>
                <dt>{{ t()('supplyRequested') }}</dt>
                <dd>{{ number(row.requested) }} {{ row.unit | nabsUnit }}</dd>
              </div>
              @if (!fulfilled(row)) {
                <div>
                  <dt>{{ t()('supplyReservedPieces') }}</dt>
                  <dd>{{ number(row.reserved) }} {{ row.unit | nabsUnit }}</dd>
                </div>
                <div>
                  <dt>{{ t()('supplyOutstanding') }}</dt>
                  <dd>
                    {{ number(row.outstanding) }} {{ row.unit | nabsUnit }}
                  </dd>
                </div>
              }
            </dl>
          }
        }
      }
      @if (state.kind !== 'denied' && state.kind !== 'loading') {
        <p class="next-step">
          <a [routerLink]="lineStatus()" [queryParams]="scope()">{{
            t()('supplyOpenLine')
          }}</a>
        </p>
      }
    </section>
  `,
  styles: `
    .summary {
      margin-block: 0 var(--space-3);
    }
    .figures {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-3) var(--space-6, 2rem);
      margin: 0 0 var(--space-3);
    }
    .figures dt {
      color: var(--muted);
      font-size: 0.9rem;
    }
    .figures dd {
      margin: 0;
      font-weight: 600;
    }
    .next-step {
      margin-block: var(--space-3) 0;
    }
    .next-step a {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2);
      font-weight: 600;
    }
  `,
})
export class OrderSupply {
  readonly orderId = input.required<string>();
  readonly lineId = input.required<string>();
  /** The order as the page shows it: a later one is read again. */
  readonly revision = input<number | null>(null);
  /** Sales' ordered and shipped quantities of the line: the fallback for
   * an Inventory before inventory-v1 1.21, which reports only the need
   * that is still open. */
  readonly delivery = input<{
    ordered: string;
    shipped: string | null;
    open: string | null;
  } | null>(null);
  // Inventory's own ordered and shipped quantities (inventory-v1 1.21).
  protected quantities(row: LineReservation) {
    return row.ordered !== null && row.shipped !== null
      ? { ordered: row.ordered, shipped: row.shipped, open: row.requested }
      : this.delivery();
  }
  protected fulfilled(row: LineReservation) {
    const line = this.quantities(row);
    return (
      !!line && line.open === '0' && !!line.shipped && line.shipped !== '0'
    );
  }
  private readonly api = inject(ArticleApi);
  private readonly preferences = inject(Preferences);
  protected readonly t = this.preferences.t;
  protected readonly scope = computed(() => recordScopeQuery(this.api.grant()));
  protected readonly lineStatus = computed(() => [
    salesOrdersRoute,
    this.orderId(),
    'reservations',
    this.lineId(),
  ]);
  protected readonly reservation = signal<Reservation>({ kind: 'loading' });
  private readonly format = computed(
    () => new Intl.NumberFormat(this.preferences.locale()),
  );

  constructor() {
    let shown = '';
    effect((onCleanup) => {
      const order = this.orderId();
      const line = this.lineId();
      this.revision();
      this.api.scopedContext();
      const known =
        untracked(this.reservation).kind === 'found' && order === shown;
      // Another version of the same order replaces the figures in place.
      if (!known) this.reservation.set({ kind: 'loading' });
      shown = order;
      if (!this.api.credentialStillCurrent()) return;
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      const { signal: abort } = controller;
      const headers = this.api.requestHeaders();
      // Right after the confirmation Inventory still has to reserve.
      let left = 4;
      let timer: ReturnType<typeof setTimeout> | undefined;
      abort.addEventListener('abort', () => clearTimeout(timer));
      const read = async () => {
        const result = await readLineReservation(order, line, headers, abort);
        if (abort.aborted) return;
        if (result.kind === 'missing' && left-- > 0) {
          this.reservation.set({ kind: 'settling' });
          timer = setTimeout(read, 1500);
        } else this.reservation.set(result);
        // Inventory hears of a changed order a moment later.
        if (known && follow-- > 0) timer = setTimeout(read, 2_000);
      };
      let follow = 3;
      void read();
    });
  }

  protected number(value: string) {
    return this.format().format(Number(value));
  }
}
