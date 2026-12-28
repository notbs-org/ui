import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { workloadScenario } from '../scripts/mock/workload.mjs';
import { workingTime } from '../scripts/mock/working-time.mjs';
import { openFixtureWorkspace, scope } from './support/fixture';

// The costs of a running order, what is ready to bill, deliveries abroad and
// the tax case of an invoice. Synthetic data only.
const orderId = '00000000-0000-4000-8000-000000000111';
const lineId = '00000000-0000-4000-8000-000000000311';
const customerId = '00000000-0000-4000-8000-000000000201';
const query = `tenant=${scope.tenant_id}&organization=${scope.organization_id}`;
const eur = (amount: string) => ({ amount, currency: 'EUR' });
const ea = (value: string) => ({ value, unit: 'EA' });
const order = {
  id: orderId,
  status: 'confirmed',
  revision: 2,
  customer: {
    id: customerId,
    revision: 1,
    code: 'CUS-WIEN',
    name: 'Alpen Fördertechnik GmbH',
    profile: { currency: 'EUR', payment_days: 30 },
  },
  currency: 'EUR',
  lines: [
    {
      id: lineId,
      sku: 'NM-1000',
      product_revision: 'A',
      name: 'Drive module',
      quantity: ea('2'),
      unit_price: { ...eur('500.00'), per: ea('1') },
      net: eur('1000.00'),
    },
  ],
  subtotal: eur('1000.00'),
  total: eur('1000.00'),
  fulfillment: {
    status: 'shipped',
    lines: [
      { line_id: lineId, ordered: ea('2'), shipped: ea('2'), open: ea('0') },
    ],
    shipments: [
      {
        shipment_id: '00000000-0000-4000-8000-000000000411',
        delivery_note_number: 'DN-00000041',
        shipped_at: '2026-12-10T10:00:00Z',
        lines: [
          {
            line_id: lineId,
            sku: 'NM-1000',
            product_revision: 'A',
            quantity: ea('2'),
            shipped_total: ea('2'),
          },
        ],
      },
    ],
  },
};
const costs = {
  net: eur('1000.00'),
  complete: false,
  quotation: {
    id: '00000000-0000-4000-8000-000000000501',
    quotation_number: 'SQ-00000031',
    accepted_revision: 2,
  },
  planned: {
    material: eur('400.00'),
    hours: { value: '4', unit: 'H' },
    labour: eur('200.00'),
    other: eur('50.00'),
    cost: eur('650.00'),
    margin: eur('350.00'),
    margin_percent: '35',
  },
  so_far: {
    material: eur('460.00'),
    hours: { value: '1.5', unit: 'H' },
    labour: eur('75.00'),
    other: eur('50.00'),
    cost: eur('585.00'),
  },
  other_as_planned: true,
  missing: ['part_price'],
  bought: [
    {
      sku: 'NM-MOTOR',
      name: 'Motor',
      quantity: ea('2'),
      net: eur('460.00'),
      purchase_order: {
        id: '00000000-0000-4000-8000-000000000601',
        number: 'PO-00000071',
      },
      state: 'used',
      invoiced: true,
    },
  ],
};
const abroad = {
  abroad: true,
  country: 'AT',
  within_eu: true,
  vat_id_missing: false,
  goods: 'eu_delivery',
  services: 'reverse_charge',
};
const visit = (page: Page, path: string) =>
  page.evaluate((target) => {
    history.pushState(null, '', target);
    dispatchEvent(new PopStateEvent('popstate'));
  }, path);

/** One tax row at the rate or case the command asks for. */
function preview(body: { vat_rates?: { tax_case?: string }[] }) {
  const kind = body.vat_rates?.[0].tax_case;
  const vat = kind ? '0.00' : '190.00';
  return {
    prices_include_vat: false,
    taxes: [
      {
        percent: kind ? '0' : '19',
        ...(kind ? { tax_case: kind } : {}),
        taxable: eur('1000.00'),
        amount: eur(vat),
      },
    ],
    net: eur('1000.00'),
    vat: eur(vat),
    total: eur(kind ? '1000.00' : '1190.00'),
    e_invoice_missing: [],
    hints: kind ? [] : [{ line_id: lineId, suggested_tax_case: 'eu_delivery' }],
  };
}

async function serve(
  page: Page,
  baseURL: string | undefined,
  grants: string[],
) {
  const reads: URL[] = [];
  const posted: Record<string, unknown>[] = [];
  const plan = workloadScenario([
    {
      id: orderId,
      number: 'SO-00000111',
      customer: 'Alpen Fördertechnik GmbH',
    },
  ]);
  const company = workingTime();
  await openFixtureWorkspace(page, baseURL, grants, (route, url) => {
    const path = url.pathname;
    if (route.request().method() === 'POST') {
      const body = route.request().postDataJSON() as Record<string, unknown>;
      if (path === `/v1/sales/orders/${orderId}/invoices:preview`)
        return route.fulfill({ json: preview(body) });
      if (path === `/v1/sales/orders/${orderId}/invoices`) {
        posted.push(body);
        return route.fulfill({ status: 503 });
      }
      return undefined;
    }
    reads.push(url);
    const own =
      plan.handle('GET', path, null, { permissions: grants }) ??
      (path === '/v1/registry/functions'
        ? company.handle('GET', path, url.searchParams, null, {
            permissions: grants,
          })
        : null);
    if (own) return route.fulfill({ status: own.status, json: own.json });
    switch (path) {
      case '/v1/sales/order-directory/combined':
      case '/v1/sales/order-directory':
        return route.fulfill({
          json: {
            items: [
              {
                kind: 'legacy',
                late: false,
                order_number: 'SO-00000111',
                order,
              },
            ],
            next_after: null,
          },
        });
      case `/v1/sales/orders/${orderId}/file`:
        return route.fulfill({
          json: {
            record: { kind: 'sales-order', id: orderId, number: 'SO-00000111' },
            entries: [],
            links: [],
            incomplete: [],
          },
        });
      case `/v1/sales/orders/${orderId}/costs`:
        return route.fulfill({ json: costs });
      case `/v1/sales/customers/${customerId}/delivery-abroad`:
        return route.fulfill({ json: abroad });
      default:
        return undefined;
    }
  });
  return { reads, posted };
}

test('fixture: the order file compares the costs so far with the calculation', async ({
  page,
  baseURL,
}) => {
  await serve(page, baseURL, ['sales.order.read', 'sales.calculation.read']);
  await visit(page, `/sales/orders/${orderId}/file?${query}`);
  const main = page.getByRole('main');
  await expect(main.getByRole('link', { name: 'Calculation' })).toHaveAttribute(
    'href',
    /\/sales\/calculations\/00000000-0000-4000-8000-000000000501\?/,
  );
  // Planned and so far at a glance, before any tab is opened.
  const figures = main.getByRole('list', { name: 'Costs' });
  await expect(figures).toContainText(
    /Material.*EUR\s460\.00.*of EUR\s400\.00 planned.*EUR\s60\.00 more/,
  );
  await expect(figures).toContainText('1.5 h / 4 h');
  await expect(figures).toContainText(/Total costs.*EUR\s585\.00/);
  await main.getByRole('tab', { name: 'Costs' }).click();
  const table = main.getByRole('table', { name: 'Costs', exact: true });
  await expect(table.getByRole('row', { name: /^Material/ })).toContainText(
    /EUR\s400\.00.*EUR\s460\.00.*EUR\s60\.00 more/,
  );
  await expect(table.getByRole('row', { name: /^Labour/ })).toContainText(
    /EUR\s125\.00 left/,
  );
  await expect(main).toContainText('known once everything is delivered');
  await expect(main).toContainText('A part has no purchase price.');
  await expect(main.getByRole('link', { name: 'SQ-00000031' })).toBeVisible();
  await expect(main).toContainText('PO-00000071');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('html')).toHaveJSProperty('scrollWidth', 390);
  expect(
    (await new AxeBuilder({ page }).include('nabs-order-costs').analyze())
      .violations,
  ).toEqual([]);
});

test('fixture: without the right to calculations the order file has no costs', async ({
  page,
  baseURL,
}) => {
  const { reads } = await serve(page, baseURL, ['sales.order.read']);
  await visit(page, `/sales/orders/${orderId}/file?${query}`);
  const main = page.getByRole('main');
  await expect(
    main.getByRole('tab', { name: /Order lines|Lines/ }),
  ).toBeVisible();
  await expect(main.getByRole('tab', { name: 'Costs' })).toHaveCount(0);
  await expect(main.getByRole('list', { name: 'Costs' })).toHaveCount(0);
  expect(reads.map((url) => url.pathname)).not.toContain(
    `/v1/sales/orders/${orderId}/costs`,
  );
});

test('fixture: the order list shows what is ready to bill', async ({
  page,
  baseURL,
}) => {
  const { reads } = await serve(page, baseURL, ['sales.order.read']);
  await visit(page, `/sales/orders?${query}`);
  const main = page.getByRole('main');
  await expect(main.getByRole('link', { name: 'SO-00000111' })).toBeVisible();
  await main
    .getByRole('combobox', { name: 'Show', exact: true })
    .selectOption({ label: 'Ready to bill' });
  await expect
    .poll(() => reads.at(-1)?.searchParams.get('to_bill'))
    .toBe('true');
  await expect(
    main.getByRole('button', { name: 'Remove filter: Ready to bill' }),
  ).toBeVisible();
});

test('fixture: an invoice to another EU country takes the suggested case', async ({
  page,
  baseURL,
}) => {
  const { posted } = await serve(page, baseURL, [
    'sales.order.read',
    'sales.invoice.read',
    'sales.invoice.issue',
    'master-data.company-profile.read',
  ]);
  await visit(page, `/sales/orders/${orderId}?${query}`);
  const main = page.getByRole('main');
  await expect(main).toContainText('Delivery abroad: Austria');
  await main.getByRole('button', { name: 'Create invoice' }).first().click();
  const total = main.locator('#order-invoicing-total');
  await expect(total).toContainText(/EUR\s1,190\.00/);
  await expect(total).toContainText(
    'Fits this customer: Delivery within the EU',
  );
  expect(
    (await new AxeBuilder({ page }).include('#order-invoicing-form').analyze())
      .violations,
  ).toEqual([]);
  await total.getByRole('button', { name: 'Use it' }).click();
  await expect(total).toContainText(
    /Delivery within the EU, no VAT on net EUR\s1,000\.00/,
  );
  await main.getByRole('button', { name: 'Issue invoice' }).click();
  await expect.poll(() => posted).toHaveLength(1);
  expect(posted[0]).toMatchObject({
    vat_rates: [{ line_id: lineId, percent: '0', tax_case: 'eu_delivery' }],
  });
});

test('fixture: the order file shows the work steps of the order', async ({
  page,
  baseURL,
}) => {
  await serve(page, baseURL, [
    'sales.order.read',
    'manufacturing.workload.read',
  ]);
  await visit(page, `/sales/orders/${orderId}/file?${query}`);
  const main = page.getByRole('main');
  await main.getByRole('tab', { name: 'Work steps' }).click();
  await expect(main.getByText('5-axis milling').first()).toBeVisible();
  await expect(main).toContainText('44 h');
  // Without the right to change them, there is nothing to report or edit.
  await expect(
    main.getByRole('button', { name: 'Report as done' }),
  ).toHaveCount(0);
});
