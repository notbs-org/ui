import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import {
  selectCompanyScope,
  setWorkspaceLanguage,
} from './support/workspace-preferences';

// Article commercial facts (master-data-v1.yaml, core#647) with synthetic
// records: Master Data owns kind, prices and the preferred supplier.
const tenant = 'ddcae139-c1e8-47d2-8b48-349cb6f30ce5';
const organization = '3e793fb5-75a7-45f6-8f66-45a58fcec674';
const actor = '2fe61841-322a-452b-8663-88c08a69ce61';
const articleId = '30c9748a-99e0-4b79-a841-72168b19cc1f';
const scopeFields = { tenant_id: tenant, organization_id: organization };
const supplier = {
  ...scopeFields,
  id: '00000020-0000-4000-8000-000000000001',
  code: 'FIX-SUP',
  name: 'Fixture Supplier GmbH',
  roles: ['supplier'],
  schema_version: 1,
  revision: 1,
};
const other = {
  ...supplier,
  id: '00000020-0000-4000-8000-000000000002',
  code: 'ALT-SUP',
  name: 'Alternate Supplier AG',
};
const eur = (amount: string) => ({
  amount,
  currency: 'EUR',
  per: { value: '1', unit: 'EA' },
});
const write = 'master-data.article-commercial.write';
const withoutPurchasePrices = [
  'master-data.article.read',
  'master-data.partner.read',
];
const base = [...withoutPurchasePrices, 'master-data.purchase-price.read'];
const scope = `tenant=${tenant}&organization=${organization}`;

type Article = Record<string, unknown> & { revision: number };

async function serve(
  page: Page,
  grants: string[],
  commercial?: object,
  renames: unknown[] = [],
) {
  let article: Article = {
    ...scopeFields,
    id: articleId,
    sku: 'NM-BRACKET',
    name: 'Steel bracket',
    revision: 4,
    ...(commercial ? { commercial } : {}),
  };
  const writes: unknown[] = [];
  await page.route('**/demo-oidc.json', (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.route('**/v1/session', (route) =>
    route.fulfill({
      json: {
        actor_id: actor,
        grants: [{ ...scopeFields, permissions: grants }],
      },
    }),
  );
  await page.route(`**/v1/articles/${articleId}`, (route) =>
    route.fulfill({ json: article }),
  );
  await page.route(`**/v1/articles/${articleId}/rename`, (route) => {
    const body = route.request().postDataJSON();
    renames.push(body);
    article = {
      ...article,
      name: body.name,
      revision: article.revision + 1,
    };
    return route.fulfill({ json: article });
  });
  await page.route(`**/v1/articles/${articleId}/set-commercial`, (route) => {
    const body = route.request().postDataJSON();
    writes.push(body);
    if (body.expected_revision !== article.revision)
      return route.fulfill({ status: 409, json: {} });
    const { expected_revision: _revision, ...facts } = body;
    void _revision;
    article = {
      ...article,
      revision: article.revision + 1,
      commercial: {
        ...facts,
        updated_at: '2026-12-14T10:00:00Z',
        updated_by: actor,
      },
    };
    return route.fulfill({ json: article });
  });
  let salesText = '';
  await page.route(`**/v1/articles/${articleId}/sales-text`, (route) => {
    if (route.request().method() === 'PUT') {
      const body = route.request().postDataJSON();
      writes.push(body);
      if (body.expected_revision !== article.revision)
        return route.fulfill({ status: 409, json: {} });
      article = { ...article, revision: article.revision + 1 };
      salesText = body.text ?? '';
    }
    return route.fulfill({
      json: {
        article_id: articleId,
        revision: article.revision,
        ...(salesText ? { text: salesText } : {}),
      },
    });
  });
  await page.route('**/v1/partners/*', (route) => {
    const id = new URL(route.request().url()).pathname.split('/').at(-1);
    const match = [supplier, other].find((partner) => partner.id === id);
    return match
      ? route.fulfill({ json: match })
      : route.fulfill({ status: 404, json: {} });
  });
  await page.route('**/v1/partners?*', (route) =>
    route.fulfill({ json: { items: [other], next_after: null } }),
  );
  await page.goto('/local-access');
  await page.getByLabel('Demo token').fill('synthetic-commercial-demo');
  await page.getByRole('button', { name: 'Use for this session' }).click();
  await selectCompanyScope(page, tenant, organization);
  await page.evaluate((path) => {
    window.history.pushState(null, '', path);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, `/products/${articleId}?${scope}`);
  return writes;
}

test('Commercial facts show the owner prices and supplier and replace them at the reviewed revision', async ({
  page,
}) => {
  const writes = await serve(page, [...base, write], {
    kind: 'bought_in_part',
    sales_price: eur('18.9'),
    purchase_price: {
      amount: '72.5',
      currency: 'EUR',
      per: { value: '10', unit: 'EA' },
    },
    preferred_supplier: {
      partner_id: supplier.id,
      lead_time_days: 14,
      supplier_article_number: 'FS-4711',
    },
    minimum_stock: { value: '20', unit: 'EA' },
    updated_at: '2026-12-01T09:00:00Z',
    updated_by: actor,
  });
  const facts = page.locator('#article-commercial');
  await expect(facts).toContainText('Bought-in part');
  await expect(facts).toContainText('EUR 18.90 per EA');
  await expect(facts).toContainText('EUR 72.50 per 10 EA');
  await expect(facts.getByRole('link', { name: /FIX-SUP/ })).toHaveAttribute(
    'href',
    `/partners/${supplier.id}?${scope}`,
  );
  await expect(facts).toContainText('14 days');
  await expect(facts).toContainText('Minimum stock 20 EA');
  await expect(facts).toContainText('Supplier article numberFS-4711');
  expect(
    (await new AxeBuilder({ page }).include('#article-commercial').analyze())
      .violations,
  ).toEqual([]);

  await page
    .getByRole('main')
    .getByRole('button', { name: 'Edit', exact: true })
    .click();
  await expect(
    facts.getByLabel('Sales price in EUR per EA (optional)'),
  ).toHaveValue('18.9');
  // A price on another basis is kept as saved, never reinterpreted.
  await expect(facts).toContainText('kept as saved');
  await facts.getByLabel('Article kind').selectOption('spare_part');
  await facts
    .getByLabel('Sales price in EUR per EA (optional)')
    .fill('1,2345678');
  await facts.getByLabel('VAT rate').selectOption('7');
  await facts.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(
    facts.getByText('These details were not accepted.'),
  ).toBeVisible();
  expect(writes).toEqual([]);
  await facts.getByLabel('Sales price in EUR per EA (optional)').fill('21,50');
  // The supplier is chosen while typing, right in the form.
  await facts.getByRole('combobox', { name: 'Preferred supplier' }).fill('ALT');
  await page.getByRole('option', { name: /ALT-SUP/ }).click();
  await facts.getByLabel('Lead time in days').fill('21');
  await facts.getByLabel('Supplier article number (optional)').fill('ALT 88/2');
  await facts.getByLabel('Minimum stock in pieces (optional)').fill('25');
  // Each unit ships with its own serial number (core#687).
  const serial = facts.getByRole('checkbox', { name: 'Serial numbers' });
  await serial.click();
  await expect(serial).toBeChecked();
  // What customs asks for stays folded away until it is needed.
  await facts.getByRole('button', { name: 'Customs and shipping' }).click();
  await facts.getByLabel('Customs tariff number').fill('8501');
  await facts.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(facts).toContainText('Check the customs details');
  expect(writes).toEqual([]);
  await facts.getByLabel('Customs tariff number').fill('8501 51 00');
  await facts.getByLabel('Country of origin').fill('de');
  await facts.getByLabel('Net weight per piece in kg').fill('2,5');
  await facts.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(facts.getByText('Saved.')).toBeVisible();
  expect(writes).toEqual([
    {
      expected_revision: 4,
      kind: 'spare_part',
      sales_price: eur('21.5'),
      purchase_price: {
        amount: '72.5',
        currency: 'EUR',
        per: { value: '10', unit: 'EA' },
      },
      preferred_supplier: {
        partner_id: other.id,
        lead_time_days: 21,
        supplier_article_number: 'ALT 88/2',
      },
      minimum_stock: { value: '25', unit: 'EA' },
      serial_numbered: true,
      lot_tracked: false,
      vat_percent: '7',
      tariff_number: '85015100',
      origin_country: 'DE',
      net_weight_kg: '2.5',
    },
  ]);
  await expect(facts).toContainText('Spare part');
  await expect(facts).toContainText('One per unit');
  await expect(facts.getByRole('link', { name: /ALT-SUP/ })).toBeVisible();

  await setWorkspaceLanguage(page, 'de');
  await expect(facts).toContainText('Ersatzteil');
  await expect(facts).toContainText('EUR 21,50 pro Stück');
});

test('Without the write grant or facts the section only reports what Master Data holds', async ({
  page,
}) => {
  await serve(page, base);
  const facts = page.locator('#article-commercial');
  await expect(facts).toContainText(
    'Prices and preferred supplier are not set yet.',
  );
  await expect(
    page.getByRole('main').getByRole('button', { name: 'Edit', exact: true }),
  ).toHaveCount(0);
});

test('In a company whose prices include VAT the sales price says so, the purchase price does not', async ({
  page,
}) => {
  await page.route('**/v1/company-profile', (route) =>
    route.fulfill({
      json: {
        id: articleId,
        revision: 1,
        legal_name: 'Synthetic Books',
        address: {
          street: 'Example Road 1',
          postal_code: '12345',
          city: 'Example City',
          country: 'DE',
        },
        prices_include_vat: true,
        logo: null,
        updated_at: '2026-12-14T09:30:00Z',
        updated_by: actor,
      },
    }),
  );
  await serve(page, [...base, write, 'master-data.company-profile.read'], {
    kind: 'goods',
    sales_price: eur('14.9'),
    sales_price_includes_vat: true,
    purchase_price: eur('9'),
  });
  const facts = page.locator('#article-commercial');
  await expect(facts).toContainText(/Sales price incl\. VAT\s*EUR\s14\.90/);
  await expect(facts).toContainText(/Purchase price\s*EUR\s9\.00/);
  await expect(page.getByRole('main')).toContainText(
    /EUR\s14\.90 per EA incl\. VAT/,
  );
  await page
    .getByRole('main')
    .getByRole('button', { name: 'Edit', exact: true })
    .click();
  await expect(
    facts.getByLabel('Sales price in EUR incl. VAT per EA (optional)'),
  ).toHaveValue('14.9');
});

test('Without the right to purchase prices the facts, the form and the write leave them out', async ({
  page,
}) => {
  const writes = await serve(page, [...withoutPurchasePrices, write], {
    kind: 'bought_in_part',
    sales_price: eur('18.9'),
    purchase_price_withheld: true,
  });
  const facts = page.locator('#article-commercial');
  await expect(facts).toContainText('EUR 18.90 per EA');
  await expect(facts).not.toContainText('Purchase price');
  await page
    .getByRole('main')
    .getByRole('button', { name: 'Edit', exact: true })
    .click();
  await facts.getByLabel('Sales price in EUR per EA (optional)').fill('21,50');
  await expect(facts.getByLabel(/Purchase price/)).toHaveCount(0);
  await facts.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(facts.getByText('Saved.')).toBeVisible();
  // Nothing about it is sent, so Master Data keeps what is stored.
  expect(writes).toEqual([
    {
      expected_revision: 4,
      kind: 'bought_in_part',
      sales_price: eur('21.5'),
      minimum_stock: null,
      serial_numbered: false,
      lot_tracked: false,
      vat_percent: '19',
    },
  ]);
});

test('Removing the supplier clears it and a stale revision asks for a fresh read', async ({
  page,
}) => {
  const writes = await serve(page, [...base, write], {
    kind: 'machine',
    preferred_supplier: { partner_id: supplier.id, lead_time_days: 3 },
  });
  const facts = page.locator('#article-commercial');
  await expect(facts.getByRole('link', { name: /FIX-SUP/ })).toBeVisible();
  await page
    .getByRole('main')
    .getByRole('button', { name: 'Edit', exact: true })
    .click();
  await facts.getByRole('button', { name: 'Remove supplier' }).click();
  await expect(facts.getByLabel('Lead time in days')).toHaveCount(0);
  await facts.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(facts.getByText('Saved.')).toBeVisible();
  expect(writes).toEqual([
    {
      expected_revision: 4,
      kind: 'machine',
      minimum_stock: null,
      serial_numbered: false,
      lot_tracked: false,
      vat_percent: '19',
    },
  ]);
  await expect(facts).toContainText('Not set');
});

test('Prices by quantity show from 1 EA on, are edited as rows and refused breaks say why', async ({
  page,
}) => {
  const step = (from: string, amount: string) => ({
    from: { value: from, unit: 'EA' },
    price: eur(amount),
  });
  const writes = await serve(page, [...base, write], {
    kind: 'spare_part',
    sales_price: eur('21.9'),
    sales_price_breaks: [step('10', '18.5'), step('50', '16.9')],
    purchase_price: eur('12.4'),
  });
  const facts = page.locator('#article-commercial');
  const sales = facts.getByRole('table', { name: 'Sales price by quantity' });
  await expect(sales.getByRole('row')).toHaveText([
    /From quantity.*Unit price/,
    /1\sEA\s*EUR\s21\.90/,
    /10\sEA\s*EUR\s18\.50/,
    /50\sEA\s*EUR\s16\.90/,
  ]);
  await expect(
    facts.getByRole('table', { name: 'Purchase price by quantity' }),
  ).toHaveCount(0);

  await page
    .getByRole('main')
    .getByRole('button', { name: 'Edit', exact: true })
    .click();
  const salesRows = facts.getByRole('group', {
    name: 'Sales price by quantity (optional)',
  });
  await expect(salesRows.getByLabel('From quantity, row 2')).toHaveValue('10');
  await salesRows
    .getByRole('button', { name: 'Remove quantity price 3' })
    .click();
  const purchaseRows = facts.getByRole('group', {
    name: 'Purchase price by quantity (optional)',
  });
  await purchaseRows
    .getByRole('button', { name: 'Add quantity price' })
    .click();
  await purchaseRows.getByLabel('From quantity, row 2').fill('1');
  await purchaseRows.getByLabel('Unit price, row 2').fill('11,20');
  const save = facts.getByRole('button', { name: 'Save', exact: true });
  await save.click();
  await expect(
    facts.getByText('Each quantity must be above 1 and above the quantity'),
  ).toBeVisible();
  expect(writes).toEqual([]);
  await purchaseRows.getByLabel('From quantity, row 2').fill('40');
  await save.click();
  await expect(facts.getByText('Saved.')).toBeVisible();
  expect(writes).toEqual([
    {
      expected_revision: 4,
      kind: 'spare_part',
      minimum_stock: null,
      serial_numbered: false,
      lot_tracked: false,
      vat_percent: '19',
      sales_price: eur('21.9'),
      purchase_price: eur('12.4'),
      sales_price_breaks: [step('10', '18.5')],
      purchase_price_breaks: [step('40', '11.2')],
    },
  ]);
  await expect(
    facts.getByRole('table', { name: 'Purchase price by quantity' }),
  ).toContainText(/EUR\s11\.20/);

  // Master Data's reason for a refusal is shown in plain words.
  await page.route(`**/v1/articles/${articleId}/set-commercial`, (route) =>
    route.fulfill({
      status: 422,
      contentType: 'application/problem+json',
      json: {
        status: 422,
        detail: 'A price break uses the currency and unit of its price',
      },
    }),
  );
  await page
    .getByRole('main')
    .getByRole('button', { name: 'Edit', exact: true })
    .click();
  // Only a change is sent.
  await facts.getByLabel('VAT rate').selectOption('7');
  await save.click();
  await expect(
    facts.getByText(
      'Prices by quantity use the currency and unit of their price.',
    ),
  ).toBeVisible();
});

test('The sales text is written, replaced and removed at the reviewed revision', async ({
  page,
}) => {
  const writes = await serve(page, [...base, write]);
  const section = page.locator('#article-sales-text');
  await expect(section).toContainText('No sales text yet.');
  await section.getByRole('button', { name: 'Add text' }).click();
  const text = section.getByLabel('Sales text', { exact: true });
  await text.fill('Bracket for the **24 V drive**  ');
  await section.getByRole('button', { name: 'Save' }).click();
  await expect(section).toContainText('Bracket for the 24 V drive');
  await expect(section).toContainText('Sales text saved.');
  // The price form works on at the new revision.
  await page
    .getByRole('main')
    .getByRole('button', { name: 'Edit', exact: true })
    .click();
  await page
    .locator('#article-commercial')
    .getByRole('button', { name: 'Save' })
    .click();
  await expect.poll(() => writes.length).toBe(2);
  await section.getByRole('button', { name: 'Edit sales text' }).click();
  await text.fill('');
  await section.getByRole('button', { name: 'Save' }).click();
  await expect(section).toContainText('No sales text yet.');
  expect(writes).toEqual([
    { expected_revision: 4, text: 'Bracket for the **24 V drive**' },
    expect.objectContaining({ expected_revision: 5, kind: 'goods' }),
    { expected_revision: 6, text: null },
  ]);
});

test('One form changes the name and the prices, and a new name alone leaves the prices', async ({
  page,
}) => {
  const renames: unknown[] = [];
  const writes = await serve(
    page,
    [...base, write, 'master-data.article.rename'],
    { kind: 'goods', sales_price: eur('18.9') },
    renames,
  );
  const main = page.getByRole('main');
  const edit = main.getByRole('button', { name: 'Edit', exact: true });
  const save = main.getByRole('button', { name: 'Save', exact: true });
  await edit.click();
  const name = main.getByLabel('Name', { exact: true });
  await expect(name).toBeFocused();
  await name.fill('Quiet motor');
  await save.click();
  await expect(main.getByText('Saved.')).toBeVisible();
  await expect(
    main.getByRole('heading', { name: /Quiet motor/, level: 1 }),
  ).toBeVisible();
  expect(renames).toEqual([{ name: 'Quiet motor', expectedRevision: 4 }]);
  expect(writes).toEqual([]);

  await edit.click();
  await name.fill('Very quiet motor');
  await main.getByLabel('Sales price in EUR per EA (optional)').fill('20');
  await save.click();
  await expect(main.getByText('Saved.')).toBeVisible();
  expect(renames).toHaveLength(2);
  // The prices are saved for the revision the new name made.
  expect(writes).toMatchObject([
    { expected_revision: 6, sales_price: eur('20') },
  ]);
});
