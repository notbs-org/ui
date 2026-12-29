import { computed, inject, Injectable, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter, map } from 'rxjs';
import { ArticleApi } from './article-api';
import { BrowserIdentity } from './browser-identity';
import { calculationGrants } from './calculation-api';
import { calculationsRoute } from './calculation-list-api';
import { isoDay } from './date-field';
import { goodsReceiptGrants, goodsReceiptRoute } from './goods-receipt-route';
import { simulatedWorkspace } from './loopback-profile';
import type { Message } from './messages';
import {
  bringsGoods,
  listOrderPurchaseOrders,
  orderPurchasingGrants,
} from './order-purchasing-api';
import { orderShippingGrants } from './order-shipping-api';
import { ownerRead } from './owner-client';
import { listPartners } from './partner-api';
import { recordScopeQuery } from './record-links';
import { salesOrdersRoute } from './sales-api';
import { invoiceGrants, salesInvoicesRoute } from './sales-invoice-api';
import { shelfGrants } from './shelf-api';
import {
  findSellableArticle,
  listQuotations,
  quotationGrants,
  salesQuotationsRoute,
} from './sales-quotation-api';

export const flowsRoute = '/flows';

/** One step on a real screen. The guide only ever uses the page's own fields
 * and buttons, so every rule and right of the page applies unchanged. */
export interface FlowStep {
  readonly title: Message;
  readonly text: Message;
  /** Where it happens, the furthest first: an opened form before the button
   * that opens it. */
  readonly target: readonly string[];
  /** Saves: the step is over once the next one appears on the page. */
  readonly saves?: true;
  /** Needs a choice: the place carries `data-chosen` once it is made. */
  readonly input?: true;
  /** What a demo types into the marked place before going on. */
  readonly fill?: (guide: FlowHands, place: HTMLElement) => Promise<void>;
}

export interface Flow {
  readonly id: string;
  readonly title: Message;
  readonly text: Message;
  readonly minutes: number;
  /** The page it starts on; from an example record where it needs one. */
  readonly route:
    string | ((flows: Flows) => Promise<string | { notice: Message }>);
  /** Where its records live, in the order it goes through them. */
  readonly areas: readonly string[];
  readonly permissions: readonly string[];
  readonly steps: readonly FlowStep[];
}

/** What a demo may do on the page, and the example records it uses. */
export interface FlowHands {
  choose(place: HTMLElement, text: string): Promise<void>;
  type(field: HTMLInputElement | HTMLSelectElement, text: string): void;
  say(message: Message): string;
  customer(): Promise<string>;
  article(): Promise<string>;
}

const days = (count: number) => {
  const date = new Date();
  date.setDate(date.getDate() + count);
  return date;
};

const sale: Flow = {
  id: 'sale',
  title: 'flowSale',
  text: 'flowSaleText',
  minutes: 4,
  route: `${salesQuotationsRoute}/new`,
  areas: [salesQuotationsRoute, salesOrdersRoute, salesInvoicesRoute],
  permissions: [
    'master-data.partner.read',
    quotationGrants.read,
    quotationGrants.draft,
    quotationGrants.issue,
    quotationGrants.decide,
    quotationGrants.convert,
    quotationGrants.orderDraft,
    quotationGrants.orderConfirm,
    'sales.order.read',
    ...Object.values(orderShippingGrants),
    invoiceGrants.read,
    invoiceGrants.issue,
  ],
  steps: [
    {
      title: 'flowSaleCustomer',
      text: 'flowSaleCustomerText',
      target: ['nabs-quotation-offer-form nabs-sales-customer-search'],
      input: true,
      fill: async (hands, place) => hands.choose(place, await hands.customer()),
    },
    {
      title: 'flowSaleArticle',
      text: 'flowSaleArticleText',
      target: [
        'nabs-quotation-offer-form hlm-combobox:has(input[id$="-product"])',
      ],
      input: true,
      fill: async (hands, place) => hands.choose(place, await hands.article()),
    },
    {
      title: 'flowSaleCreate',
      text: 'flowSaleCreateText',
      target: ['nabs-quotation-offer-form button[type=submit]'],
      saves: true,
    },
    {
      title: 'flowSaleIssue',
      text: 'flowSaleIssueText',
      target: ['form:has(#quotation-valid-through)', '[data-step=issue]'],
      saves: true,
      fill: async (hands, place) => {
        const field = place.querySelector<HTMLInputElement>(
          '#quotation-valid-through',
        );
        if (field && !field.value) hands.type(field, isoDay(days(30)));
      },
    },
    {
      title: 'flowSaleAccept',
      text: 'flowSaleAcceptText',
      target: ['#quotation-convert', '[data-step=convert]'],
      saves: true,
    },
    {
      title: 'flowSaleShip',
      text: 'flowSaleShipText',
      target: [
        '#order-shipping-panel',
        'button[aria-controls=order-shipping-panel]',
        '#quotation-order',
      ],
      saves: true,
      fill: async (hands, place) => {
        place
          .querySelectorAll<HTMLInputElement>('.serials input')
          .forEach((field, index) => {
            if (!field.value)
              hands.type(field, `D-${Date.now().toString(36)}-${index + 1}`);
          });
      },
    },
    {
      title: 'flowSaleInvoice',
      text: 'flowSaleInvoiceText',
      target: [
        '#order-invoicing-form',
        'button[aria-controls=order-invoicing-form]',
      ],
      saves: true,
    },
    {
      title: 'flowSaleDone',
      text: 'flowSaleDoneText',
      target: ['#sales-invoice-facts'],
    },
  ],
};

const calculation: Flow = {
  id: 'calculation',
  title: 'flowCalc',
  text: 'flowCalcText',
  minutes: 4,
  route: calculationsRoute,
  areas: [calculationsRoute, salesQuotationsRoute],
  permissions: [
    'master-data.partner.read',
    'master-data.article.read',
    'master-data.purchase-price.read',
    quotationGrants.read,
    quotationGrants.draft,
    ...Object.values(calculationGrants),
  ],
  steps: [
    {
      title: 'flowCalcStart',
      text: 'flowCalcStartText',
      target: ['[data-step=calculation]'],
      saves: true,
    },
    {
      title: 'flowCalcCustomer',
      text: 'flowCalcCustomerText',
      target: ['nabs-quotation-calculation nabs-quotation-customer'],
      fill: async (hands, place) => hands.choose(place, await hands.customer()),
    },
    {
      title: 'flowCalcPackage',
      text: 'flowCalcPackageText',
      target: ['#calculation-package', '[data-step=package]'],
      saves: true,
      fill: async (hands, place) => {
        const field = place.querySelector<HTMLInputElement>(
          '#calculation-package-title',
        );
        if (field && !field.value)
          hands.type(field, hands.say('flowCalcPackageExample'));
      },
    },
    {
      title: 'flowCalcCost',
      text: 'flowCalcCostText',
      target: ['#calculation-cost', '[data-step=cost]'],
      saves: true,
      fill: async (hands, place) => {
        for (const [id, text] of [
          ['calculation-cost-title', hands.say('flowCalcCostExample')],
          ['calculation-cost-quantity', '8'],
          ['calculation-cost-rate', '55'],
          ['calculation-charge-rate', '85'],
        ]) {
          const field = place.querySelector<HTMLInputElement>(`#${id}`);
          if (field && !field.value) hands.type(field, text);
        }
      },
    },
    {
      title: 'flowCalcPrice',
      text: 'flowCalcPriceText',
      target: ['[data-step=price]'],
    },
    {
      title: 'flowCalcOffer',
      text: 'flowCalcOfferText',
      target: ['[data-step=offer]'],
      saves: true,
    },
    {
      title: 'flowCalcDone',
      text: 'flowCalcDoneText',
      target: ['[data-step=offered]'],
    },
  ],
};

const receipt: Flow = {
  id: 'receipt',
  title: 'flowReceipt',
  text: 'flowReceiptText',
  minutes: 2,
  route: (guide) => guide.receiptRoute(),
  areas: [goodsReceiptRoute],
  permissions: [
    ...goodsReceiptGrants,
    orderPurchasingGrants.receive,
    shelfGrants.shelves,
  ],
  steps: [
    {
      title: 'flowReceiptOrder',
      text: 'flowReceiptOrderText',
      target: ['#goods-receipt-lines'],
      // The form opens first, so that its button says what will be booked.
      fill: async () =>
        document
          .querySelector<HTMLElement>('main [data-step=receive]')
          ?.click(),
    },
    {
      title: 'flowReceiptBook',
      text: 'flowReceiptBookText',
      target: ['form:has(#receipt-new-lines)', '[data-step=receive]'],
      saves: true,
    },
    {
      title: 'flowReceiptDone',
      text: 'flowReceiptDoneText',
      target: ['#goods-receipt-bookings .border-primary'],
    },
  ],
};

export const flows: readonly Flow[] = [calculation, sale, receipt];

interface Running {
  readonly flow: string;
  readonly step: number;
  /** The demo fills in and saves; otherwise the person does. */
  readonly show: boolean;
  readonly paused: boolean;
  /** The company, page and record it works on. */
  readonly company: Company;
  readonly page: string;
  readonly record: string;
}

interface Company {
  readonly tenant_id: string;
  readonly organization_id: string;
}
const sameCompany = (one: Company, other: Company | undefined) =>
  one.tenant_id === other?.tenant_id &&
  one.organization_id === other.organization_id;

/** The area of a page and the record it shows; a form has none yet. */
function recordOf(flow: Flow, page: string) {
  const area = flow.areas.findIndex(
    (route) => page === route || page.startsWith(`${route}/`),
  );
  const [id = ''] = page.slice((flow.areas[area]?.length ?? 0) + 1).split('/');
  return { area, id: id === 'new' ? '' : id };
}

const stored = 'nabs.flow';

/** Which guided flow runs. It survives a reload, then paused. */
@Injectable({ providedIn: 'root' })
export class Flows {
  private readonly api = inject(ArticleApi);
  private readonly identity = inject(BrowserIdentity);
  private readonly router = inject(Router);

  /** Only in a throwaway demo a flow fills in and saves by itself. */
  readonly canShow = computed(
    () =>
      simulatedWorkspace || this.identity.available()?.workspaceDemo === true,
  );
  readonly offered = computed(() => {
    const permissions = this.api.grant()?.permissions ?? [];
    return this.api.freshCredential()
      ? flows.filter((flow) =>
          flow.permissions.every((needed) => permissions.includes(needed)),
        )
      : [];
  });
  private readonly state = signal<Running | null>(this.restore());
  private readonly page = () => this.router.url.split(/[?#]/)[0];
  /** The page the person sees. */
  readonly path = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      map(this.page),
    ),
    { initialValue: this.page() },
  );
  readonly running = computed(() => {
    const state = this.state();
    const grant = this.api.grant();
    if (!state || !grant) return null;
    const home = sameCompany(state.company, grant);
    // In another company it still says where it belongs.
    const flow = (home ? this.offered() : flows).find(
      (entry) => entry.id === state.flow,
    );
    const step = flow?.steps[state?.step ?? 0];
    if (!flow) return null;
    const [own, shown] = [state.page, this.path()].map((page) =>
      recordOf(flow, page),
    );
    return step
      ? {
          ...state,
          /** Another company or record: nothing may be done there. */
          elsewhere: !home || own.area !== shown.area || own.id !== shown.id,
          /** The record a saved step has led to, such as the new order. */
          onward:
            home &&
            shown.id !== '' &&
            (shown.area > own.area ||
              (shown.area === own.area && own.id === '')),
          show: state.show && this.canShow(),
          flow,
          step,
          at: state.step,
        }
      : null;
  });

  async start(flow: Flow, show: boolean) {
    const route =
      typeof flow.route === 'string' ? flow.route : await flow.route(this);
    if (typeof route !== 'string') return route.notice;
    const company = this.api.grant();
    if (!company || !(await this.router.navigateByUrl(route))) return null;
    this.set({
      flow: flow.id,
      step: 0,
      show,
      paused: false,
      company: {
        tenant_id: company.tenant_id,
        organization_id: company.organization_id,
      },
      page: this.page(),
      record: '',
    });
    return null;
  }

  /** The flow is on this page now; `record` is how the page names it. */
  at(page: string, record?: string) {
    const state = this.state();
    if (
      state &&
      (state.page !== page || (record ?? state.record) !== state.record)
    )
      this.change({ page, record: record ?? state.record });
  }

  company() {
    const state = this.state();
    return state ? this.api.scopeLabel(state.company) : '';
  }

  /** Back to the company and record the flow belongs to. */
  async back() {
    const state = this.state();
    const index = this.api
      .grants()
      .findIndex((grant) => !!state && sameCompany(state.company, grant));
    if (!state || index < 0) {
      this.stop();
      return;
    }
    this.api.selectGrant(index);
    await this.router.navigate([state.page], {
      queryParams: recordScopeQuery(state.company),
    });
  }

  go(step: number) {
    const running = this.running();
    if (!running) return;
    if (step >= running.flow.steps.length) this.stop();
    else this.change({ step: Math.max(0, step) });
  }

  pause(paused: boolean) {
    this.change({ paused });
  }

  stop() {
    this.set(null);
  }

  /** A purchase order whose goods are still to come, or that there is none. */
  async receiptRoute(): Promise<string | { notice: Message }> {
    for (const state of ['issued', 'partly_received'] as const) {
      const orders = await listOrderPurchaseOrders(
        { state, limit: 50 },
        this.api.requestHeaders(),
        AbortSignal.timeout(10000),
      );
      if (orders.kind !== 'ok') return { notice: 'goodsReceiptUnavailable' };
      const order = orders.value.items.find(bringsGoods);
      if (order)
        return `${goodsReceiptRoute}/${encodeURIComponent(order.number ?? order.id)}`;
    }
    return { notice: 'flowReceiptNothing' };
  }

  /** An existing customer who was invoiced before, else the first one. */
  async customer(): Promise<string> {
    const headers = this.api.requestHeaders();
    const signal = AbortSignal.timeout(10000);
    const offers = await listQuotations(headers, signal);
    const known =
      offers.kind === 'ready' &&
      offers.items.find((entry) => entry.conversion && entry.offer.customer);
    if (known && known.offer.customer) return known.offer.customer.code;
    const partners = await listPartners(
      headers,
      signal,
      { role: 'customer', text: '', sort: 'code' },
      null,
      1,
    );
    if (partners.kind === 'ready' && partners.items.length)
      return partners.items[0].code;
    throw new Error('no customer');
  }

  /** Of the articles with the most stock the one worth the most. */
  async article(): Promise<string> {
    const headers = this.api.requestHeaders();
    const signal = AbortSignal.timeout(10000);
    const stock = await ownerRead(
      '/v1/inventory/stock?sort=available&order=desc&limit=50',
      { headers, signal },
      (body) => {
        const rows = (body as { rows?: unknown } | null)?.rows;
        return Array.isArray(rows)
          ? rows.flatMap((row: { sku?: unknown }) =>
              typeof row.sku === 'string' ? [row.sku] : [],
            )
          : null;
      },
    );
    const known = await Promise.all(
      [...new Set(stock.kind === 'ok' ? stock.value : [])]
        .slice(0, 12)
        .map((sku) => findSellableArticle(sku, headers, signal)),
    );
    const [best] = known
      .flatMap((found) =>
        found.kind === 'found' && found.article.price?.unit === 'EA'
          ? [found.article]
          : [],
      )
      .sort((a, b) => Number(b.price?.amount) - Number(a.price?.amount));
    if (best) return best.sku;
    throw new Error('no article');
  }

  private change(change: Partial<Running>) {
    const state = this.state();
    if (state) this.set({ ...state, ...change });
  }

  private set(state: Running | null) {
    this.state.set(state);
    try {
      if (state) sessionStorage.setItem(stored, JSON.stringify(state));
      else sessionStorage.removeItem(stored);
    } catch {
      /* The flow still runs in memory when storage is disabled. */
    }
  }

  private restore(): Running | null {
    try {
      const saved = JSON.parse(
        sessionStorage.getItem(stored) ?? 'null',
      ) as Running | null;
      return saved?.company && saved.page && Number.isInteger(saved.step)
        ? { ...saved, show: saved.show === true, paused: true }
        : null;
    } catch {
      return null;
    }
  }
}
