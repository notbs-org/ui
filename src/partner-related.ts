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
import { RecordIcon } from './record-icon';
import { ArticleApi, purchaseOrderRead, salesOrderRead } from './article-api';
import type { Message } from './messages';
import type { PartnerRecord } from './partner-api';
import { Preferences } from './preferences';
import { purchaseDirectoryRoute } from './purchase-directory-api';
import { listOrderPurchaseOrders } from './order-purchasing-api';
import { recordScopeQuery } from './record-links';
import { salesOrdersRoute } from './sales-api';
import { readSalesDirectory } from './sales-directory-api';
import { Feedback, StatusLabel } from './ui';
import { formatMoney, status, statuses } from './values';

const limit = 5;

type Row = {
  id: string;
  label: string;
  detail: string;
  route: string[];
  status?: string;
};
type Group =
  | { kind: 'ready'; rows: Row[]; more: boolean }
  | { kind: 'loading' | 'denied' | 'unavailable' };

/**
 * The partner's latest orders from their owners: Sales orders for a customer
 * and purchase orders for a supplier, each filtered by the owner and shown
 * only with that owner's read grant.
 */
@Component({
  selector: 'nabs-partner-related',
  imports: [RecordIcon, Feedback, RouterLink, StatusLabel],
  template: `
    <section class="card" [attr.aria-labelledby]="headingId">
      <h2 [id]="headingId">{{ t()('partnerRelated') }}</h2>
      @if (!groups().length) {
        <p>{{ t()('partnerRelatedNone') }}</p>
      }
      @for (group of groups(); track group.id) {
        <h3>{{ t()(group.title) }}</h3>
        @let state = group.state();
        @switch (state.kind) {
          @case ('loading') {
            <nabs-feedback [message]="t()('busy')" />
          }
          @case ('denied') {
            <nabs-feedback [message]="t()(group.denied)" />
          }
          @case ('unavailable') {
            <nabs-feedback
              tone="error"
              [message]="t()('partnerRelatedUnavailable')"
            />
          }
          @case ('ready') {
            @if (state.kind === 'ready' && state.rows.length) {
              <ul role="list">
                @for (row of state.rows; track row.id) {
                  <li>
                    <a [routerLink]="row.route" [queryParams]="scope()"
                      ><nabs-record-icon
                        class="me-1.5 align-[-0.15em]"
                        [kind]="row.route[0]"
                      /><bdi class="reference">{{ row.label }}</bdi>
                    </a>
                    <span>{{ row.detail }}</span>
                    @if (row.status) {
                      <nabs-status-label>{{ row.status }}</nabs-status-label>
                    }
                  </li>
                }
              </ul>
              @if (state.more) {
                <p>
                  {{ t()('partnerRelatedMore') }}
                  <a [routerLink]="group.list" [queryParams]="scope()">{{
                    t()(group.title)
                  }}</a>
                </p>
              }
            } @else {
              <p>{{ t()(group.empty) }}</p>
            }
          }
        }
      }
    </section>
  `,
  styles: `
    h3 {
      margin: var(--space-3) 0 var(--space-1);
      font-size: 1rem;
    }
    ul {
      list-style: none;
      margin: 0;
      padding: 0;
    }
    li {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-1) var(--space-3);
      padding-block: var(--space-2);
      border-block-end: var(--border-width) solid var(--edge);
    }
    .reference {
      white-space: nowrap;
    }
  `,
})
export class PartnerRelated {
  readonly partner = input.required<PartnerRecord>();
  protected readonly headingId = 'partner-related-heading';
  private readonly api = inject(ArticleApi);
  private readonly preferences = inject(Preferences);
  protected readonly t = this.preferences.t;
  protected readonly scope = computed(() => recordScopeQuery(this.api.grant()));
  private readonly has = (permission: string) =>
    this.api.grant()?.permissions.includes(permission) ?? false;
  private readonly sales = signal<Group>({ kind: 'loading' });
  private readonly purchases = signal<Group>({ kind: 'loading' });
  protected readonly groups = computed(() => {
    const roles = this.partner().roles;
    const groups: {
      id: string;
      title: Message;
      empty: Message;
      denied: Message;
      list: string;
      state: () => Group;
    }[] = [];
    if (roles.includes('customer') && this.has(salesOrderRead))
      groups.push({
        id: 'sales',
        title: 'salesOrders',
        empty: 'partnerRelatedNoSales',
        denied: 'salesReadRequired',
        list: salesOrdersRoute,
        state: this.sales,
      });
    if (roles.includes('supplier') && this.has(purchaseOrderRead))
      groups.push({
        id: 'purchases',
        title: 'purchaseDirectory',
        empty: 'partnerRelatedNoPurchases',
        denied: 'partnerRelatedDenied',
        list: purchaseDirectoryRoute,
        state: this.purchases,
      });
    return groups;
  });

  constructor() {
    effect((onCleanup) => {
      const partner = this.partner();
      this.api.scopedContext();
      if (!this.api.credentialStillCurrent()) return;
      const controller = new AbortController();
      onCleanup(() => controller.abort());
      const { signal: abort } = controller;
      const headers = this.api.requestHeaders();
      // Labels follow the language at load time; a language switch needs no reload.
      const t = untracked(this.t);
      if (partner.roles.includes('customer') && this.has(salesOrderRead)) {
        this.sales.set({ kind: 'loading' });
        void readSalesDirectory(headers, abort, {
          field: 'customer_id',
          value: partner.id,
        }).then((result) => {
          if (abort.aborted) return;
          if (result.kind !== 'ready') {
            this.sales.set({
              kind: result.kind === 'denied' ? 'denied' : 'unavailable',
            });
            return;
          }
          const rows = result.page.items.slice(0, limit).map((row): Row => {
            const order = row.order;
            const number = order.orderNumber ?? t('salesUnnumberedDraft');
            return {
              id: `${row.kind}:${order.id}`,
              label: number,
              detail: formatMoney(
                this.preferences.locale(),
                order.total,
                order.currency,
              ),
              route: [salesOrdersRoute, order.id],
              status: t(status('salesOrder', order.status).label),
            };
          });
          this.sales.set({
            kind: 'ready',
            rows,
            more: result.page.items.length > limit || !!result.page.next,
          });
        });
      }
      if (partner.roles.includes('supplier') && this.has(purchaseOrderRead)) {
        this.purchases.set({ kind: 'loading' });
        void listOrderPurchaseOrders(
          { supplierId: partner.id, limit },
          headers,
          abort,
        ).then((result) => {
          if (abort.aborted) return;
          if (result.kind !== 'ok') {
            this.purchases.set({
              kind: result.kind === 'denied' ? 'denied' : 'unavailable',
            });
            return;
          }
          this.purchases.set({
            kind: 'ready',
            more: !!result.value.next,
            rows: result.value.items.map((item) => ({
              id: item.id,
              label: item.number ?? t('orderPurchasingDraft'),
              detail:
                item.total === null
                  ? ''
                  : formatMoney(
                      this.preferences.locale(),
                      item.total,
                      item.currency,
                    ),
              route: [purchaseDirectoryRoute, item.number ?? item.id],
              status: t(statuses.purchaseOrder[item.state].label),
            })),
          });
        });
      }
    });
  }
}
