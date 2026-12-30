import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type Route } from '@playwright/test';
import { openFixtureWorkspace, scope } from './support/fixture';

const customer = {
  id: '00000000-0000-4000-8000-000000000201',
  code: 'CUS-ATLAS',
  name: 'Atlas Handling Technologies GmbH',
  roles: ['customer'],
  profile: { currency: 'EUR' },
};
const articles = [
  {
    sku: 'BOOK-1',
    name: 'Synthetic novel',
    kind: 'goods',
    price: ['22', 'EA'],
  },
  { sku: 'SRV-1', name: 'On-site help', kind: 'service', price: ['95', 'H'] },
];
const lineIds = [
  '00000000-0000-4000-8000-000000000302',
  '00000000-0000-4000-8000-000000000303',
];

type Offer = {
  customer_id: string;
  lines: { sku: string; quantity: { value: string; unit: string } }[];
};
type Body = { id: string; offer: Offer };

function snapshot({ id, offer }: Body, confirmed: boolean) {
  return {
    id,
    status: confirmed ? 'confirmed' : 'draft',
    revision: confirmed ? 2 : 1,
    ...(confirmed ? { order_number: 'SO-00000300' } : {}),
    customer: { id: customer.id, code: customer.code, name: customer.name },
    currency: 'EUR',
    total: { amount: '281.50', currency: 'EUR' },
    lines: offer.lines.map(({ sku, quantity }, index) => ({
      id: lineIds[index],
      sku,
      name: articles.find((item) => item.sku === sku)?.name,
      quantity,
      unit_price: {
        amount: '1',
        currency: 'EUR',
        per: { value: '1', unit: quantity.unit },
      },
      net: { amount: '1.00', currency: 'EUR' },
    })),
  };
}

async function openNewOrder(
  page: Page,
  baseURL: string | undefined,
  permissions: string[],
  sales: (route: Route, url: URL) => Promise<void> | undefined,
) {
  // What the predefined Sales role holds; it reads no production plans.
  await openFixtureWorkspace(
    page,
    baseURL,
    [
      'sales.order.read',
      'sales.order.draft.create',
      'master-data.partner.read',
      'master-data.article.read',
      ...permissions,
    ],
    (route, url) => {
      const post = route.request().method() === 'POST';
      if (post && url.pathname.startsWith('/v1/sales/orders'))
        return sales(route, url);
      if (post && url.pathname === '/v1/articles:search') {
        const { query } = route.request().postDataJSON() as { query: string };
        return route.fulfill({
          json: {
            matches: articles
              .filter(({ sku }) => sku.startsWith(query))
              .map(({ sku, name }) => ({ sku, name })),
          },
        });
      }
      if (post) return undefined;
      switch (url.pathname) {
        case '/v1/sales/orders':
          return route.fulfill({ json: { items: [], next_after: null } });
        case '/v1/partners':
          return route.fulfill({
            json: { items: [{ ...customer, ...scope }], next_after: null },
          });
        case '/v1/articles:find-by-sku': {
          const item = articles.find(
            ({ sku }) => sku === url.searchParams.get('sku'),
          );
          return item
            ? route.fulfill({
                json: {
                  ...scope,
                  id: lineIds[0],
                  revision: 1,
                  sku: item.sku,
                  name: item.name,
                  commercial: {
                    kind: item.kind,
                    sales_price: {
                      amount: item.price[0],
                      currency: 'EUR',
                      per: { value: '1', unit: item.price[1] },
                    },
                  },
                },
              })
            : route.fulfill({ status: 404 });
        }
        // As on every installation: there is no planning catalog.
        case '/v1/manufacturing/products':
          return route.fulfill({ status: 404 });
        default:
          return undefined;
      }
    },
  );
  await page.getByRole('link', { name: 'Sales', exact: true }).click();
  await page.getByRole('link', { name: 'New order' }).click();
  const form = page.getByRole('main');
  const customers = form.getByRole('combobox', {
    name: 'Customer name or code',
  });
  // The search fields for customer and article count as well.
  await form.getByRole('button', { name: '2 fields still missing' }).click();
  await expect(customers).toBeFocused();
  await customers.fill('Atlas');
  await page.getByRole('option', { name: /CUS-ATLAS/ }).click();
  return form;
}

type Form = ReturnType<Page['getByRole']>;

async function fillLines(form: Form) {
  const page = form.page();
  const first = form.getByRole('group', { name: 'Line 1' });
  await first.getByRole('combobox').first().fill('BOOK');
  await page.getByRole('option', { name: /BOOK-1/ }).click();
  await first.getByLabel('Pieces').fill('2');
  await form.getByRole('button', { name: 'Add line', exact: true }).click();
  const second = form.getByRole('group', { name: 'Line 2' });
  await second.getByRole('combobox').first().fill('SRV');
  await page.getByRole('option', { name: /SRV-1/ }).click();
  await second.getByLabel('Hours', { exact: true }).fill('2.5');
}

test('fixture: a sales person orders an article and a service, confirms and starts over', async ({
  page,
  baseURL,
}) => {
  const writes: { path: string; body: Record<string, unknown> }[] = [];
  const replies = [503, 422];
  const form = await openNewOrder(
    page,
    baseURL,
    ['sales.order.confirm'],
    (route, url) => {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      writes.push({ path: url.pathname, body });
      const status = replies.shift();
      if (status) return route.fulfill({ status });
      const saved = writes[0]?.body as unknown as Body;
      return url.pathname.endsWith('/confirmation')
        ? route.fulfill({ json: snapshot(saved, true) })
        : route.fulfill({ status: 201, json: snapshot(saved, false) });
    },
  );
  const save = form.getByRole('button', { name: 'Save draft', exact: true });
  await fillLines(form);
  await form.getByLabel('Document discount in % (optional)').fill('10');
  // A date nobody can read is far above the button: the cursor goes there.
  const day = form.getByLabel(/delivery date/i);
  await day.fill('2027-02-31');
  await save.click();
  await expect(day).toBeFocused();
  expect(writes).toEqual([]);
  await day.fill('');
  // An unreachable or refusing owner keeps the command for an exact retry.
  await save.click();
  await expect(form).toContainText('could not be confirmed');
  await save.click();
  await expect(form).toContainText('Choose an eligible customer and article');
  await save.click();
  await expect(
    form.getByRole('heading', { name: 'Order saved as a draft' }),
  ).toBeFocused();
  expect(writes[1]).toEqual(writes[0]);
  expect(writes[2]).toEqual(writes[0]);
  expect(writes[0]).toEqual({
    path: '/v1/sales/orders',
    body: {
      id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      offer: {
        customer_id: customer.id,
        lines: [
          { sku: 'BOOK-1', quantity: { value: '2', unit: 'EA' } },
          { sku: 'SRV-1', quantity: { value: '2.5', unit: 'H' } },
        ],
        discount_percent: '10',
      },
    },
  });
  await expect(form).toContainText('EUR 281.50');
  await expect(form.getByRole('listitem')).toHaveText([
    /2.*BOOK-1 ·\s+Synthetic novel/,
    /2\.5.*SRV-1 ·\s+On-site help/,
  ]);
  await form.getByRole('button', { name: 'Confirm order' }).click();
  await expect(form).toContainText('Order confirmed: SO-00000300');
  expect(writes[3]).toEqual({
    path: `/v1/sales/orders/${String(writes[0]?.body['id'])}/confirmation`,
    body: {
      command_id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      expected_revision: 1,
    },
  });
  await expect(form.getByRole('button', { name: 'Confirm order' })).toHaveCount(
    0,
  );
  await form.getByRole('button', { name: 'Another order' }).click();
  await expect(
    form.getByRole('combobox', { name: 'Customer name or code' }),
  ).toHaveValue('');
  await expect(form.getByRole('group', { name: /^Line/ })).toHaveCount(1);
});

test('fixture: the new order page stays readable and accessible on a phone', async ({
  page,
  baseURL,
}) => {
  const form = await openNewOrder(page, baseURL, [], () => undefined);
  await page.setViewportSize({ width: 390, height: 844 });
  await fillLines(form);
  await expect(form).toContainText('Printed below the order number');
  await expect(page.locator('html')).toHaveJSProperty('scrollWidth', 390);
  expect(
    (await new AxeBuilder({ page }).include('main').analyze()).violations,
  ).toEqual([]);
  // Leaving a started order asks first.
  page.once('dialog', (dialog) => void dialog.dismiss());
  await form.getByRole('button', { name: 'Cancel' }).click();
  await expect(page).toHaveURL(/\/sales\/orders\/new/);
});

test('fixture: without the confirmation grant a saved draft stays unconfirmed', async ({
  page,
  baseURL,
}) => {
  const form = await openNewOrder(page, baseURL, [], (route) =>
    route.fulfill({
      status: 201,
      json: snapshot(route.request().postDataJSON() as Body, false),
    }),
  );
  await fillLines(form);
  await form.getByRole('button', { name: 'Save draft', exact: true }).click();
  await expect(form).toContainText('Order saved as a draft');
  await expect(form.getByRole('button', { name: 'Confirm order' })).toHaveCount(
    0,
  );
  await expect(form).toContainText(
    'Confirming requires the Sales order confirmation permission.',
  );
});
