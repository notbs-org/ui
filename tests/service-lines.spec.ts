import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { openFixtureWorkspace, scope } from './support/fixture';

// Service lines sold in hours (core#684): never reserved or shipped,
// marked done in Sales. Synthetic data only.
const money = (amount: string) => ({ amount, currency: 'EUR' });
const ea = (value: string) => ({ value, unit: 'EA' });
const customer = {
  id: '00000000-0000-4000-8000-000000000201',
  revision: 1,
  name: 'Atlas Handling Technologies GmbH',
  code: 'CUS-ATLAS',
  profile: { currency: 'EUR' },
};
const machine = {
  id: '00000000-0000-4000-8000-000000000311',
  sku: 'NM-1000',
  product_revision: 'A',
  name: 'Modular handling system',
  quantity: ea('1'),
  unit_price: { ...money('2490.00'), per: ea('1') },
  net: money('2490.00'),
};
const service = {
  id: '00000000-0000-4000-8000-000000000312',
  sku: 'SRV-COMM',
  name: 'Synthetic commissioning',
  quantity: { value: '2.5', unit: 'H' },
  unit_price: { ...money('95.00'), per: { value: '1', unit: 'H' } },
  net: money('237.50'),
};
const open = {
  line_id: service.id,
  ordered: { value: '2.5', unit: 'H' },
  status: 'open',
};
const order = (id: string, lines: object[], goods: boolean) => ({
  id,
  status: 'confirmed',
  revision: 2,
  customer,
  currency: 'EUR',
  lines,
  subtotal: money(goods ? '2727.50' : '237.50'),
  total: money(goods ? '2727.50' : '237.50'),
  fulfillment: {
    status: 'not_shipped',
    lines: goods
      ? [
          {
            line_id: machine.id,
            ordered: ea('1'),
            shipped: ea('0'),
            open: ea('1'),
          },
        ]
      : [],
    services: [{ ...open }],
    shipments: [],
  },
});
const mixed = order(
  '00000000-0000-4000-8000-000000000111',
  [machine, service],
  true,
);
const servicesOnly = order(
  '00000000-0000-4000-8000-000000000112',
  [service],
  false,
);
const detail = (id: string) =>
  `/sales/orders/${id}?tenant=${scope.tenant_id}&organization=${scope.organization_id}`;
const visit = (page: Page, path: string) =>
  page.evaluate((target) => {
    history.pushState(null, '', target);
    dispatchEvent(new PopStateEvent('popstate'));
  }, path);

async function serve(
  page: Page,
  baseURL: string | undefined,
  grants: string[],
) {
  const entries = [
    { order_number: 'SO-00000111', order: structuredClone(mixed) },
    { order_number: 'SO-00000112', order: structuredClone(servicesOnly) },
  ];
  const done: string[] = [];
  const billed: object[] = [];
  const unexpected = await openFixtureWorkspace(
    page,
    baseURL,
    ['sales.order.read', 'inventory.reservation.read', ...grants],
    (route, url) => {
      const method = route.request().method();
      const mark =
        /^\/v1\/sales\/orders\/([^/]+)\/service-lines\/([^/]+)\/done$/.exec(
          url.pathname,
        );
      if (method === 'POST' && mark) {
        done.push(url.pathname);
        expect(route.request().postData()).toBeNull();
        const entry = entries.find(({ order }) => order.id === mark[1]);
        if (!entry) return route.fulfill({ status: 404, json: {} });
        Object.assign(entry.order.fulfillment.services[0], {
          status: 'done',
          done_at: '2026-12-15T10:30:00Z',
          done_by: '00000000-0000-4000-8000-000000000901',
        });
        // Sales counts an order of services only as shipped once all are done.
        if (!entry.order.fulfillment.lines.length)
          entry.order.fulfillment.status = 'shipped';
        return route.fulfill({ json: entry.order });
      }
      const amend = /^\/v1\/sales\/orders\/([^/]+)\/details$/.exec(
        url.pathname,
      );
      if (method === 'POST' && amend) {
        const { hours } = route.request().postDataJSON() as {
          hours: { id: string; quantity: { value: string; unit: string } }[];
        };
        billed.push(hours);
        const entry = entries.find(({ order }) => order.id === amend[1]);
        if (!entry) return route.fulfill({ status: 404, json: {} });
        entry.order.revision += 1;
        return route.fulfill({ json: entry.order });
      }
      if (method !== 'GET') return undefined;
      if (url.pathname.startsWith('/v1/sales/order-directory')) {
        const id = url.searchParams.get('order_id');
        const items = entries
          .filter((entry) => !id || entry.order.id === id)
          .map((entry) => ({ kind: 'legacy', late: false, ...entry }));
        return route.fulfill({ json: { items, next_after: null } });
      }
      if (url.pathname === '/v1/partners')
        return route.fulfill({
          json: { items: [{ ...customer, ...scope }], next_after: null },
        });
      if (url.pathname === '/v1/manufacturing/products')
        return route.fulfill({ json: [] });
      return undefined;
    },
  );
  return { done, billed, unexpected };
}

test('fixture: an order with goods and hours ships the goods and marks the service done', async ({
  page,
  baseURL,
}) => {
  const { done, unexpected } = await serve(page, baseURL, [
    'sales.order.service-done',
  ]);
  const main = page.getByRole('main');
  await visit(page, detail(mixed.id));
  await expect(
    main.getByRole('heading', { name: 'SO-00000111' }),
  ).toBeVisible();
  const lines = main.getByRole('table', { name: 'Order lines' });
  const hours = lines.getByRole('row', { name: /Synthetic commissioning/ });
  await expect(hours).toContainText('2.5 h');
  await expect(hours).toContainText('EUR 95.00 / h');
  // Only the goods line is reserved and shipped.
  await expect(
    hours.getByRole('link', { name: 'Check reservation' }),
  ).toHaveCount(0);
  const shipping = main.getByRole('region', { name: /^Delivery/ });
  await expect(shipping).toContainText('Modular handling system');
  await expect(shipping).not.toContainText('Synthetic commissioning');
  const tasks = main.getByRole('navigation', { name: 'Tasks' });
  await expect(tasks.getByRole('link', { name: 'Services' })).toBeVisible();

  const services = main.getByRole('region', { name: 'Services' });
  await expect(services).toContainText('Open');
  expect(
    (await new AxeBuilder({ page }).include('main').analyze()).violations,
  ).toEqual([]);
  await services
    .getByRole('button', { name: 'Mark done: Synthetic commissioning' })
    .click();
  await expect(services).toContainText('Done');
  await expect(
    services.getByRole('button', { name: /^Mark done:/ }),
  ).toHaveCount(0);
  expect(done).toEqual([
    `/v1/sales/orders/${mixed.id}/service-lines/${service.id}/done`,
  ]);
  expect(unexpected).toEqual([]);
});

test('fixture: an order of services only shows no reservation or shipping', async ({
  page,
  baseURL,
}) => {
  const { done, unexpected } = await serve(page, baseURL, []);
  const main = page.getByRole('main');
  await visit(page, detail(servicesOnly.id));
  await expect(
    main.getByRole('heading', { name: 'SO-00000112' }),
  ).toBeVisible();
  await expect(main.getByRole('region', { name: 'Services' })).toContainText(
    'Open',
  );
  await expect(main.getByRole('region', { name: /^Delivery/ })).toHaveCount(0);
  await expect(
    main.getByRole('columnheader', { name: 'Follow-up' }),
  ).toHaveCount(0);
  const tasks = main.getByRole('navigation', { name: 'Tasks' });
  await expect(tasks.getByRole('link', { name: 'Reservation' })).toHaveCount(0);
  await expect(tasks.getByRole('link', { name: 'Delivery' })).toHaveCount(0);
  // It ends with an invoice all the same.
  await expect(
    main.getByRole('navigation', { name: 'Sales order navigation' }),
  ).toContainText(/Quotation.*Order.*Invoice/s);
  // Without the grant there is nothing to mark.
  await expect(main.getByRole('button', { name: /Mark done/ })).toHaveCount(0);
  expect(done).toEqual([]);
  expect(unexpected).toEqual([]);
});

test('fixture: an order whose services are all done still opens, and so does the list', async ({
  page,
  baseURL,
}) => {
  const { unexpected } = await serve(page, baseURL, [
    'sales.order.service-done',
    'sales.invoice.issue',
    'master-data.company-profile.read',
  ]);
  const main = page.getByRole('main');
  await visit(page, detail(servicesOnly.id));
  const services = main.getByRole('region', { name: 'Services' });
  await services.getByRole('button', { name: /^Mark done:/ }).click();
  await expect(services).toContainText('Done');
  // What is done can be billed: the tasks lead on to the invoice.
  await expect(
    main
      .getByRole('navigation', { name: 'Tasks' })
      .getByRole('link', { name: 'Invoice' }),
  ).toBeVisible();
  const { tenant_id, organization_id } = scope;
  await visit(
    page,
    `/sales/orders?tenant=${tenant_id}&organization=${organization_id}`,
  );
  await expect(main.getByRole('link', { name: 'SO-00000112' })).toBeVisible();
  await visit(page, detail(servicesOnly.id));
  await expect(
    main.getByRole('heading', { name: 'SO-00000112' }),
  ).toBeVisible();
  await expect(services).toContainText('Done');
  expect(unexpected).toEqual([]);
});

test('fixture: the hours worked go on the invoice when the service is done', async ({
  page,
  baseURL,
}) => {
  const { done, billed, unexpected } = await serve(page, baseURL, [
    'sales.order.service-done',
    'sales.order.change',
  ]);
  const main = page.getByRole('main');
  await visit(page, detail(servicesOnly.id));
  await main
    .getByRole('button', { name: 'Mark done: Synthetic commissioning' })
    .click();
  const form = page.getByRole('form', { name: 'Mark done' });
  const hours = form.getByRole('textbox', { name: 'Hours to bill' });
  // Ordered is not worked: the hours are the person's to say.
  await expect(hours).toHaveValue('');
  await expect(form).toContainText('Ordered: 2.5 h');
  await hours.fill('0');
  await form.getByRole('button', { name: 'Mark done' }).click();
  await expect(form).toContainText('Enter the hours');
  expect(done).toEqual([]);
  await hours.fill('4.25');
  await form.getByRole('button', { name: 'Mark done' }).click();
  await expect(main.getByRole('region', { name: 'Services' })).toContainText(
    'Done',
  );
  expect(billed).toEqual([
    [{ id: service.id, quantity: { value: '4.25', unit: 'H' } }],
  ]);
  expect(done).toHaveLength(1);
  expect(unexpected).toEqual([]);
});

test('fixture: an internal order asks for its name only and has no customer or invoice', async ({
  page,
  baseURL,
}) => {
  const id = '00000000-0000-4000-8000-000000000113';
  const flat = { value: '1', unit: 'LS' };
  const line = '00000000-0000-4000-8000-000000000313';
  const internal = {
    ...order(
      id,
      [
        {
          id: line,
          name: 'Synthetic gripper study',
          quantity: flat,
          unit_price: { ...money('0'), per: flat },
          net: money('0.00'),
        },
      ],
      false,
    ),
    internal: true,
    order_number: 'SO-00000113',
    subtotal: money('0.00'),
    total: money('0.00'),
    fulfillment: {
      status: 'not_shipped',
      lines: [],
      services: [{ line_id: line, ordered: flat, status: 'open' }],
      shipments: [],
    },
  };
  let title: unknown;
  await openFixtureWorkspace(
    page,
    baseURL,
    [
      'sales.order.read',
      'sales.order.draft.create',
      'master-data.partner.read',
      'master-data.article.read',
      'sales.order.confirm',
      'sales.invoice.read',
      'sales.invoice.issue',
    ],
    (route, url) => {
      if (url.pathname === '/v1/sales/internal-orders') {
        ({ title } = route.request().postDataJSON() as { title: string });
        return route.fulfill({ status: 201, json: internal });
      }
      if (url.pathname.startsWith('/v1/sales/order-directory'))
        return route.fulfill({
          json: {
            items: title
              ? [
                  {
                    kind: 'legacy',
                    late: false,
                    order_number: 'SO-00000113',
                    order: internal,
                  },
                ]
              : [],
            next_after: null,
          },
        });
      return undefined;
    },
  );
  await visit(
    page,
    `/sales/orders?tenant=${scope.tenant_id}&organization=${scope.organization_id}`,
  );
  await page.getByRole('button', { name: 'Internal order' }).click();
  const form = page.getByRole('dialog', { name: 'New internal order' });
  await form.getByLabel('What is it about?').fill('Synthetic gripper study');
  await form.getByRole('button', { name: 'Create order' }).click();
  const main = page.getByRole('main');
  await expect(
    main.getByRole('heading', { name: 'SO-00000113' }),
  ).toBeVisible();
  expect(title).toBe('Synthetic gripper study');
  await expect(main).toContainText('Own project, no invoice');
  await expect(main).not.toContainText(customer.name);
  await expect(main).not.toContainText('EUR');
  await expect(main.getByRole('button', { name: /invoice/i })).toHaveCount(0);
});
