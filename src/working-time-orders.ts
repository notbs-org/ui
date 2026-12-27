import {
  computed,
  effect,
  inject,
  Injectable,
  signal,
  type Signal,
} from '@angular/core';
import { ArticleApi } from './article-api';
import { readArticleCatalog } from './article-catalog-api';
import {
  assemblableArticles,
  assemblyGrants,
  listAssemblyOrders,
  type AssemblyOrder,
} from './assembly-order-api';
import { deliveredUnitRead } from './delivered-unit-api';
import { lookupDelay, lookupMinimum } from './lookup';
import { listPartners } from './partner-api';
import {
  readSalesDirectory,
  type SalesDirectoryRow,
} from './sales-directory-api';
import { listServiceCases, type ServiceCase } from './service-case-api';
import { Values } from './values';
import { workKey, workNumbers, type WorkSubject } from './working-time-api';

const most = 5;
type Filter = Parameters<typeof readSalesDirectory>[2];

/** Finds what somebody works on: orders, assembly orders, assemblies built
 * beforehand and service cases, by number, customer, article or problem. */
@Injectable({ providedIn: 'root' })
export class WorkFinder {
  private readonly api = inject(ArticleApi);
  private readonly format = inject(Values).format;

  async find(text: string, signal: AbortSignal): Promise<WorkSubject[]> {
    const numbers = workNumbers(text);
    // A number with its letters is clear; whether it exists, the server says.
    if (numbers.length === 1) {
      const [{ kind, number }] = numbers;
      return [{ kind, id: null, number, label: '' }];
    }
    const found = await Promise.all(
      numbers.length
        ? [
            this.orders({ field: 'order_number', value: numbers[0].number }),
            this.assemblies({ number: numbers[1].number }),
            this.cases({ number: numbers[2].number }),
            this.builds(text),
          ].map((read) => read(signal))
        : [
            this.ofCustomers(text, signal),
            this.orders(null, text)(signal),
            this.assemblies({ state: 'open' }, text)(signal),
            this.builds(text)(signal),
            this.cases({ state: 'open', order: 'due' }, text)(signal),
          ],
    );
    const seen = new Set<string>();
    return found
      .flat()
      .filter(
        (subject) =>
          !seen.has(workKey(subject)) && !!seen.add(workKey(subject)),
      );
  }

  /** Orders under way, for somebody who recorded nothing yet. */
  underWay(signal: AbortSignal) {
    return this.orders(null)(signal);
  }

  private may(permission: string) {
    return !!this.api.grant()?.permissions.includes(permission);
  }

  /** People know for whom they work, not the number. */
  private async ofCustomers(text: string, signal: AbortSignal) {
    if (!this.api.canReadPartners() || !this.api.canReadSales()) return [];
    const customers = await listPartners(
      this.api.requestHeaders(),
      signal,
      { role: 'customer', sort: 'name', text },
      null,
      3,
    );
    if (customers.kind !== 'ready') return [];
    const found = await Promise.all(
      customers.items.map(({ id }) =>
        this.orders({ field: 'customer_id', value: id })(signal),
      ),
    );
    return found.flat().slice(0, most);
  }

  private orders(filter: Filter, text = '') {
    return async (signal: AbortSignal): Promise<WorkSubject[]> => {
      if (!this.api.canReadSales()) return [];
      const read = await readSalesDirectory(
        this.api.requestHeaders(),
        signal,
        filter,
      );
      if (read.kind !== 'ready') return [];
      return read.page.items
        .filter(({ order }) => order.status === 'confirmed')
        .filter(({ order }) =>
          has(text, [
            order.customer.name,
            ...order.lines.flatMap(({ name, sku }) => [name, sku]),
          ]),
        )
        .flatMap((row) => this.order(row))
        .slice(0, most);
    };
  }

  private order({ order }: SalesDirectoryRow): WorkSubject[] {
    if (!order.orderNumber) return [];
    const about = [
      order.customer.name,
      order.lines[0]?.name,
      order.deliveryDate && this.format().date(order.deliveryDate),
    ];
    return [
      {
        kind: 'sales_order',
        id: order.id,
        number: order.orderNumber,
        label: about.filter(Boolean).join(' · '),
      },
    ];
  }

  private assemblies(
    filter: Parameters<typeof listAssemblyOrders>[2],
    text = '',
  ) {
    return async (signal: AbortSignal): Promise<WorkSubject[]> => {
      if (!this.may(assemblyGrants.read)) return [];
      const read = await listAssemblyOrders(
        this.api.requestHeaders(),
        signal,
        filter,
      );
      if (read.kind !== 'ok') return [];
      return read.value.items
        .filter(({ sku, articleName, salesOrderNumber }) =>
          has(text, [sku, articleName, salesOrderNumber]),
        )
        .map((order: AssemblyOrder) => ({
          kind: 'assembly_order' as const,
          id: order.id,
          number: order.number,
          label: [order.articleName ?? order.sku, order.salesOrderNumber]
            .filter(Boolean)
            .join(' · '),
        }))
        .slice(0, most);
    };
  }

  /** Articles the company assembles itself, by name or number. */
  private builds(text: string) {
    return async (signal: AbortSignal): Promise<WorkSubject[]> => {
      if (
        !this.may(assemblyGrants.read) ||
        !this.may('master-data.article.read')
      )
        return [];
      const headers = this.api.requestHeaders();
      const read = await readArticleCatalog(
        { query: text },
        null,
        'relevance',
        headers,
        signal,
      );
      if ('error' in read || !read.page.items.length) return [];
      const own = await assemblableArticles(
        read.page.items.map(({ sku }) => sku),
        headers,
        signal,
      );
      if (own.kind !== 'ok') return [];
      return read.page.items
        .filter(({ sku }) => own.value.has(sku))
        .map(({ id, sku, name }) => ({
          kind: 'assembly' as const,
          id,
          number: sku,
          label: name,
        }))
        .slice(0, most);
    };
  }

  private cases(filter: Parameters<typeof listServiceCases>[0], text = '') {
    return async (signal: AbortSignal): Promise<WorkSubject[]> => {
      if (!this.may(deliveredUnitRead)) return [];
      const read = await listServiceCases(filter, {
        headers: this.api.requestHeaders(),
        signal,
      });
      if (read.kind !== 'ok') return [];
      return read.value.cases
        .filter(({ problem, serial, sku }) => has(text, [problem, serial, sku]))
        .map((found: ServiceCase) => ({
          kind: 'service_case' as const,
          id: found.id,
          number: found.number,
          label: `${found.problem} · ${found.serial}`,
        }))
        .slice(0, most);
    };
  }
}

const has = (text: string, words: readonly (string | null | undefined)[]) =>
  !text ||
  words.some((word) => word?.toLowerCase().includes(text.toLowerCase()));

/** What was typed, found while typing; `now` waits for the answer, so that
 * Enter works right away. Null until there is an answer. */
export function workFound(said: Signal<string>) {
  const finder = inject(WorkFinder);
  const answer = signal<{ text: string; found: WorkSubject[] } | null>(null);
  const text = computed(() => said().trim());
  const enough = (typed: string) =>
    typed.length >= lookupMinimum || workNumbers(typed).length > 0;
  const look = async (typed: string, signal: AbortSignal) => {
    const found = await finder.find(typed, signal).catch(() => []);
    if (!signal.aborted && text() === typed) answer.set({ text: typed, found });
    return found;
  };
  effect((cleanup) => {
    const typed = text();
    answer.set(null);
    if (!enough(typed)) return;
    const controller = new AbortController();
    const wait = setTimeout(
      () => void look(typed, controller.signal),
      lookupDelay,
    );
    cleanup(() => {
      clearTimeout(wait);
      controller.abort();
    });
  });
  return {
    found: computed(() => answer()?.found ?? null),
    now: async () => {
      const [typed, known] = [text(), answer()];
      if (known?.text === typed) return known.found;
      return enough(typed) ? look(typed, new AbortController().signal) : [];
    },
  };
}
