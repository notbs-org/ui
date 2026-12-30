import AxeBuilder from '@axe-core/playwright';
import {
  expect,
  test,
  type Locator,
  type Page,
  type Route,
} from '@playwright/test';
import {
  applyPageFilters,
  enterWorkspaceGoal,
  openPageFilters,
  openWorkspaceSearch,
  searchPage,
  workspaceSearchDialog,
  workspaceSearchText,
} from './support/workspace-search';
import { selectCompanyScope } from './support/workspace-preferences';

const tenant = 'ddcae139-c1e8-47d2-8b48-349cb6f30ce5';
const organization = '3e793fb5-75a7-45f6-8f66-45a58fcec674';
const actor = '2fe61841-322a-452b-8663-88c08a69ce61';
const otherActor = '6a1c3f2e-5b7d-4e8f-9a0b-1c2d3e4f5a6b';
const customer = {
  id: '00000010-0000-4000-8000-000000000001',
  code: 'FIX-CUS',
  name: 'Fixture Customer GmbH',
};
const read = 'sales.quotation.read';
const allGrants = [
  read,
  'sales.quotation.draft.write',
  'sales.quotation.issue',
  'sales.quotation.record-decision',
  'sales.quotation.convert',
  'sales.order.draft.create',
  'sales.order.confirm',
  'sales.order.read',
  'master-data.partner.read',
  'manufacturing.plan.read',
];
const ids = {
  draft: '50000000-0000-4000-8000-000000000001',
  issued: '50000000-0000-4000-8000-000000000002',
  accepted: '50000000-0000-4000-8000-000000000003',
  expired: '50000000-0000-4000-8000-000000000004',
};
const future = '2099-01-01T00:00:00Z';
const offer = (sku: string, pieces: string, total: string) => ({
  customer: { ...customer, revision: 1, profile: { currency: 'EUR' } },
  line: {
    id: '51000000-0000-4000-8000-000000000001',
    sku,
    product_revision: 'A',
    name: `Fixture ${sku}`,
    unit: 'EA',
    pieces,
    unit_price: '10.00',
  },
  currency: 'EUR',
  total,
});
// The Sales 3.0 multi-line offer shape from the contract example.
const money = (amount: string) => ({ amount, currency: 'EUR' });
const multiLineOffer = {
  customer: { ...customer, revision: 1, profile: { currency: 'EUR' } },
  lines: [
    [
      '51000000-0000-4000-8000-000000000011',
      'NM-1000',
      'Synthetic module',
      '3',
      '2490.5',
      null,
      '7471.50',
    ],
    [
      '51000000-0000-4000-8000-000000000012',
      'NM-2000',
      'Synthetic frame kit',
      '7',
      '890',
      '12.5',
      '5451.25',
    ],
    [
      '51000000-0000-4000-8000-000000000013',
      'NM-2000',
      'Synthetic frame kit',
      '1',
      '10.5',
      null,
      '0.10',
    ],
  ].map(([id, sku, name, pieces, price, discount, net]) => ({
    id,
    sku,
    // Line 2 is a Master Data article without a product revision (Sales 4.1).
    ...(id === '51000000-0000-4000-8000-000000000012'
      ? {
          article_version: {
            article_id: '68000000-0000-4000-8000-000000000001',
            version_id: '68000000-0000-4000-8000-000000000002',
            label: 'v1.7',
          },
        }
      : { product_revision: 'A' }),
    name,
    quantity: { value: pieces, unit: 'EA' },
    // Line 3 is priced per 100 EA (core#673); Sales computes its net.
    unit_price: {
      ...money(price!),
      per: {
        value: id === '51000000-0000-4000-8000-000000000013' ? '100' : '1',
        unit: 'EA',
      },
    },
    ...(discount ? { discount_percent: discount } : {}),
    net: money(net!),
    // Line 2 reached a quantity break; line 3 has a price entered for it
    // (core#803).
    ...(id === '51000000-0000-4000-8000-000000000012'
      ? { price_break_from: { value: '5', unit: 'EA' } }
      : {}),
    ...(id === '51000000-0000-4000-8000-000000000013'
      ? { manual_price: true }
      : {}),
  })),
  currency: 'EUR',
  subtotal: money('12922.85'),
  discount: { percent: '2.5', amount: money('323.07') },
  total: money('12599.78'),
};
const multiLine = {
  draft: '50000000-0000-4000-8000-000000000011',
  accepted: '50000000-0000-4000-8000-000000000012',
};

const issuance = (number: string, revision: number, validUntil = future) => ({
  quotation_number: number,
  issued_at: '2026-12-01T09:00:00Z',
  issued_by: actor,
  issued_revision: revision,
  valid_through: validUntil.slice(0, 10),
  valid_until: new Date(Date.parse(validUntil) + 86_400_000).toISOString(),
});

function seed() {
  return new Map<string, Record<string, unknown>>(
    [
      {
        id: ids.draft,
        revision: 1,
        status: 'draft',
        created_at: '2026-12-01T08:00:00Z',
        updated_at: '2026-12-01T08:00:00Z',
        offer: offer('FIX-A', '5', '50.00'),
      },
      {
        id: ids.issued,
        revision: 2,
        status: 'issued',
        created_at: '2026-12-01T08:00:00Z',
        updated_at: '2026-12-01T09:00:00Z',
        offer: offer('FIX-B', '3', '30.00'),
        ...issuance('SQ-00000001', 2),
      },
      {
        id: ids.accepted,
        revision: 3,
        status: 'accepted',
        created_at: '2026-12-01T08:00:00Z',
        updated_at: '2026-12-02T09:00:00Z',
        offer: offer('FIX-C', '7', '70.00'),
        ...issuance('SQ-00000002', 2),
        decision: {
          outcome: 'accepted',
          decided_at: '2026-12-02T09:00:00Z',
          recorded_by: otherActor,
          recorded_by_name: 'Jordan Example',
          revision: 3,
        },
      },
      {
        id: ids.expired,
        revision: 2,
        status: 'expired',
        created_at: '2026-11-01T08:00:00Z',
        updated_at: '2026-11-01T09:00:00Z',
        offer: offer('FIX-D', '1', '10.00'),
        ...issuance('SQ-00000003', 2, '2026-11-15T00:00:00Z'),
        draft: {
          version: 2,
          offer: offer('FIX-D', '2', '20.00'),
          created_at: '2026-12-02T09:00:00Z',
          created_by: actor,
        },
      },
    ].map((row) => [row.id, row]),
  );
}

type Call = { method: string; path: string; query: string; body: unknown };

// A Sales stand-in that follows the quotation contract for the routes used.
async function serveQuotations(
  page: Page,
  options: {
    failConversion?: number;
    refuseConversion?: boolean;
    staleDecision?: boolean;
    multiLine?: boolean;
    foreignCurrency?: boolean;
    gross?: boolean;
  } = {},
) {
  const records = seed();
  if (options.multiLine) {
    records.set(multiLine.draft, {
      id: multiLine.draft,
      revision: 1,
      status: 'draft',
      created_at: '2026-12-01T08:00:00Z',
      updated_at: '2026-12-01T08:00:00Z',
      offer: multiLineOffer,
    });
    records.set(multiLine.accepted, {
      id: multiLine.accepted,
      revision: 3,
      status: 'accepted',
      created_at: '2026-12-01T08:00:00Z',
      updated_at: '2026-12-02T09:00:00Z',
      offer: multiLineOffer,
      ...issuance('SQ-00000011', 2),
      decision: {
        outcome: 'accepted',
        decided_at: '2026-12-02T09:00:00Z',
        recorded_by: otherActor,
        revision: 3,
      },
    });
  }
  if (options.gross)
    records.set(multiLine.draft, {
      id: multiLine.draft,
      revision: 1,
      status: 'draft',
      created_at: '2026-12-01T08:00:00Z',
      updated_at: '2026-12-01T08:00:00Z',
      offer: { ...multiLineOffer, prices_include_vat: true },
    });
  const calls: Call[] = [];
  let failures = options.failConversion ?? 0;
  await page.route('**/v1/sales/quotations**', async (route: Route) => {
    const request = route.request();
    const url = new URL(request.url());
    expect(request.headers()['x-nabs-organization']).toBe(organization);
    const body = request.postData() ? request.postDataJSON() : undefined;
    calls.push({
      method: request.method(),
      path: url.pathname,
      query: url.search.slice(1),
      body,
    });
    const [, , , , id, action] = url.pathname.split('/');
    if (request.method() === 'GET' && !id) {
      const exact = url.searchParams.get('quotation_number');
      const prefix = url.searchParams.get('number_prefix');
      const items = [...records.values()].filter(({ quotation_number }) =>
        exact !== null
          ? quotation_number === exact
          : prefix === null || String(quotation_number).startsWith(prefix),
      );
      return route.fulfill({ json: { items, next_after: null } });
    }
    if (request.method() === 'POST' && !id) {
      if (options.foreignCurrency)
        return route.fulfill({
          status: 422,
          contentType: 'application/problem+json',
          json: {
            type: 'https://notbs.org/problems/sales-customer-currency-unsupported',
            title: 'Customer currency not supported',
            status: 422,
            detail: `${customer.code} bills in CHF.`,
            customer: customer.code,
            currency: 'CHF',
          },
        });
      const row = {
        id: body.id,
        revision: 1,
        status: 'draft',
        created_at: '2026-12-14T08:00:00Z',
        updated_at: '2026-12-14T08:00:00Z',
        offer: offer(
          body.offer.lines[0].sku,
          body.offer.lines[0].quantity.value,
          '20.00',
        ),
      };
      records.set(row.id, row);
      return route.fulfill({ status: 201, json: row });
    }
    const row = records.get(id);
    if (!row) return route.fulfill({ status: 404, json: {} });
    if (request.method() === 'GET' && action === 'pdf')
      return row.status === 'draft'
        ? route.fulfill({ status: 409, json: {} })
        : route.fulfill({
            contentType: 'application/pdf',
            body: '%PDF-1.7\n% synthetic quotation\n%%EOF\n',
          });
    if (request.method() === 'GET') return route.fulfill({ json: row });
    if (body.expected_revision !== row.revision)
      return route.fulfill({ status: 409, json: {} });
    const revision = (row.revision as number) + 1;
    if (request.method() === 'PUT' && !action) {
      // Sales re-prices the draft; the stand-in keeps its first line only.
      const [first] = body.offer.lines;
      Object.assign(row, {
        revision,
        offer: offer(first.sku, first.quantity.value, '30.00'),
      });
      return route.fulfill({ json: row });
    }
    if (action === 'issue') {
      Object.assign(row, {
        status: 'issued',
        revision,
        ...issuance('SQ-00000009', revision, body.valid_until),
      });
      return route.fulfill({ json: row });
    }
    if (action === 'accept' || action === 'decline') {
      if (options.staleDecision)
        return route.fulfill({ status: 409, json: {} });
      const outcome = action === 'accept' ? 'accepted' : 'declined';
      Object.assign(row, {
        status: outcome,
        revision,
        decision: {
          outcome,
          decided_at: '2026-12-14T10:00:00Z',
          recorded_by: actor,
          revision,
        },
      });
      return route.fulfill({ json: row });
    }
    if (action === 'conversion') {
      if (failures-- > 0) return route.fulfill({ status: 503, json: {} });
      if (options.refuseConversion)
        return route.fulfill({ status: 422, json: {} });
      row.conversion = {
        order_id: body.command_id,
        converted_at: '2026-12-14T11:00:00Z',
        converted_by: actor,
      };
      return route.fulfill({
        status: 201,
        json: {
          id: body.command_id,
          status: 'confirmed',
          order_number: 'SO-00000901',
        },
      });
    }
    return route.fulfill({ status: 501, json: {} });
  });
  await page.route('**/v1/manufacturing/products', (route) =>
    route.fulfill({
      json: [
        { sku: 'FIX-A', revision: 'A', name: 'Fixture A', price_eur: '10.00' },
        { sku: 'FIX-B', revision: 'A', name: 'Fixture B', price_eur: '10.00' },
      ],
    }),
  );
  await page.route('**/v1/partners?*', (route) =>
    route.fulfill({
      json: {
        items: [
          {
            ...customer,
            roles: ['customer'],
            tenant_id: tenant,
            organization_id: organization,
          },
        ],
        next_after: null,
      },
    }),
  );
  return calls;
}

async function signIn(page: Page, grants: string[]) {
  await page.route('**/v1/session', (route) =>
    route.fulfill({
      json: {
        actor_id: actor,
        grants: [
          {
            tenant_id: tenant,
            organization_id: organization,
            permissions: grants,
          },
        ],
      },
    }),
  );
  await page.goto('/local-access');
  await page.getByLabel('Demo token').fill('synthetic-quotation-demo');
  await page.getByRole('button', { name: 'Use for this session' }).click();
  await selectCompanyScope(page, tenant, organization);
}

const scope = `tenant=${tenant}&organization=${organization}`;

// The demo credential lives in memory: navigate inside the running app.
async function visit(page: Page, target: string) {
  await page.evaluate((path) => {
    window.history.pushState(null, '', path);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, target);
}

/** Master Data finds these articles by number or name. */
async function serveArticles(
  page: Page,
  articles: Record<string, unknown>[],
  salesTexts: Record<string, string> = {},
) {
  const searches: string[] = [];
  await page.route('**/v1/articles:search', (route) => {
    const { query } = route.request().postDataJSON() as { query: string };
    searches.push(query);
    const matches = articles
      .filter(({ sku, name }) =>
        `${sku} ${name}`.toLowerCase().includes(query.toLowerCase()),
      )
      .map(({ id, sku, name, revision }) => ({ id, sku, name, revision }));
    return route.fulfill({ json: { matches, truncated: false } });
  });
  await page.route('**/v1/articles:find-by-sku?*', (route) => {
    const sku = new URL(route.request().url()).searchParams.get('sku');
    const article = articles.find((item) => item.sku === sku);
    return article
      ? route.fulfill({ json: article })
      : route.fulfill({ status: 404, json: {} });
  });
  await page.route('**/v1/articles/*/sales-text', (route) => {
    const id = new URL(route.request().url()).pathname.split('/')[3];
    const article = articles.find((item) => item.id === id);
    const text = salesTexts[String(article?.sku)];
    return route.fulfill({
      json: { article_id: id, revision: 1, ...(text ? { text } : {}) },
    });
  });
  return searches;
}
const article = (
  number: number,
  sku: string,
  name: string,
  commercial?: object,
) => ({
  id: `52000000-0000-4000-8000-${String(number).padStart(12, '0')}`,
  sku,
  name,
  revision: 1,
  ...(commercial ? { commercial } : {}),
});
const salesPrice = (amount: string, per: string, unit: string) => ({
  ...money(amount),
  per: { value: per, unit },
});

test('Quotation directory lists owner states, searches loaded rows and opens records by goal', async ({
  page,
}) => {
  await serveQuotations(page);
  await signIn(page, allGrants);
  await enterWorkspaceGoal(page, 'Find quotations');
  await expect(page).toHaveURL(
    new RegExp(
      `/sales/quotations\\?tenant=${tenant}&organization=${organization}$`,
    ),
  );
  const main = page.getByRole('main');
  const table = main.getByRole('table', { name: 'Sales quotations' });
  await expect(table.getByRole('row')).toHaveCount(5);
  const total = table.getByRole('button', { name: 'Offer total' });
  const rows = table.locator('tbody tr');
  await total.press('Enter');
  await expect(rows.first()).toContainText('SQ-00000003');
  await total.press('Enter');
  await expect(rows.first()).toContainText('SQ-00000002');
  // The next version is written while the old one still stands.
  const replaced = rows.filter({ hasText: 'SQ-00000003' });
  await expect(replaced).toContainText('EUR 10.00');
  await expect(replaced).toContainText('V2 draft');
  await expect(replaced).toContainText('V1 Expired');
  await expect(replaced).toContainText('EUR 10.00 (V1)');
  const validity = table.getByRole('button', { name: 'Valid until' });
  await validity.click();
  await expect(rows.last()).toContainText('Draft quotation');
  await validity.click();
  await expect(rows.last()).toContainText('Draft quotation');
  await page.setViewportSize({ width: 390, height: 844 });
  await main
    .getByRole('combobox', { name: 'Column sorting: Sales quotations' })
    .selectOption('ascending:total');
  await expect(rows.first()).toContainText('SQ-00000003');
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(
    table.getByRole('columnheader', { name: 'Offer total' }),
  ).toHaveAttribute('aria-sort', 'ascending');
  // The browser tab names the page, and on a record the record first.
  await expect(page).toHaveTitle('Quotations · NABS');
  await expect(table.getByRole('row', { name: /SQ-00000003/ })).toContainText(
    'Expired',
  );
  await expect(
    table.getByRole('row', { name: /Draft quotation/ }),
  ).toContainText('Set on issue');
  const searchHint = page.getByText(
    'Search and status filters apply to all quotations loaded so far',
  );
  await expect(searchHint).toBeHidden();
  await page.getByRole('button', { name: 'View help' }).click();
  await expect(searchHint).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(searchHint).toBeHidden();

  await searchPage(page, 'SQ-00000001');
  await expect(table.getByRole('row')).toHaveCount(2);
  await expect(page).toHaveURL(/[?&]q=SQ-00000001$/);
  await expect(workspaceSearchText(page)).toHaveText('SQ-00000001');

  const filters = await openPageFilters(page);
  await filters.getByLabel('Status', { exact: true }).selectOption('accepted');
  await applyPageFilters(page);
  await expect(main.getByText('No loaded quotation matches')).toBeVisible();
  await main
    .getByRole('button', { name: 'Remove filter: “SQ-00000001”' })
    .click();
  await expect(table.getByRole('row')).toHaveCount(2);
  await expect(table.getByRole('row', { name: /SQ-00000002/ })).toBeVisible();

  expect(
    (await new AxeBuilder({ page }).include('main').analyze()).violations,
  ).toEqual([]);

  // A quotation number elsewhere opens the directory filtered by it.
  await visit(page, `/sales/orders?${scope}`);
  await expect(page).toHaveTitle('Orders · NABS');
  await enterWorkspaceGoal(page, 'SQ-00000001');
  await expect(page).toHaveURL(/\/sales\/quotations\?.*q=SQ-00000001/);
  await expect(table.getByRole('row')).toHaveCount(2);
  await table.getByRole('link', { name: 'SQ-00000001' }).click();
  await expect(page).toHaveURL(
    new RegExp(`/sales/quotations/${ids.issued}\\?${scope}$`),
  );
  await expect(
    page.getByRole('heading', { name: 'SQ-00000001', level: 1 }),
  ).toBeVisible();
  await expect(page).toHaveTitle('SQ-00000001 · Quotations · NABS');
  // Partner readers open the customer as its partner record in this scope.
  await expect(
    page.getByRole('main').getByRole('link', { name: customer.name }),
  ).toHaveAttribute('href', `/partners/${customer.id}/file?${scope}`);
});

test('Loading another batch fills the filtered page before advancing and keeps the remaining matches', async ({
  page,
}) => {
  const reads: (string | null)[] = [];
  const issued = seed().get(ids.issued);
  const items = Array.from({ length: 35 }, (_, i) => ({
    ...issued,
    id: `50000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
    quotation_number: `SQ-${String(i + 1).padStart(8, '0')}`,
    offer: offer(i < 21 ? 'FIX-A' : 'FIX-B', '3', '30.00'),
  }));
  await page.route('**/v1/sales/quotations?*', (route) => {
    const params = new URL(route.request().url()).searchParams;
    expect(params.get('limit')).toBe('25');
    const after = params.get('after');
    reads.push(after);
    return route.fulfill({
      json: after
        ? { items: items.slice(25), next_after: null }
        : { items: items.slice(0, 25), next_after: items[24].id },
    });
  });
  await signIn(page, allGrants);
  await visit(page, `/sales/quotations?${scope}`);
  const main = page.getByRole('main');
  const rows = main.locator('tbody tr');
  await expect(rows).toHaveCount(25);
  await main.getByLabel('Per page').selectOption('10');
  await searchPage(page, 'FIX-B');
  await expect(rows).toHaveCount(4);
  expect(reads).toEqual([null]);
  await main
    .getByRole('button', { name: 'Load more quotations' })
    .press('Enter');
  await expect(main.getByText('Page 1 of 2')).toBeVisible();
  await expect(rows).toHaveCount(10);
  await expect(rows.last()).toContainText('SQ-00000031');
  await main.getByRole('button', { name: 'Next page' }).press('Enter');
  await expect(rows).toHaveCount(4);
  await expect(rows.first()).toContainText('SQ-00000032');
  expect(reads).toEqual([null, items[24].id]);
});

test('Today and its list ask for offers that wait for an answer', async ({
  page,
}) => {
  const soon = new Date(Date.now() + 3 * 86_400_000).toISOString();
  const expiring = {
    ...seed().get(ids.issued),
    ...issuance('SQ-00000001', 2, soon),
  };
  await page.route('**/v1/sales/quotations?*', (route) => {
    const params = new URL(route.request().url()).searchParams;
    expect(params.get('pending')).toBe('answer');
    return route.fulfill({ json: { items: [expiring], next_after: null } });
  });
  await signIn(page, allGrants);
  await visit(page, `/?${scope}`);
  const main = page.getByRole('main');
  await main
    .getByRole('region', { name: 'At a glance' })
    .getByRole('link', { name: /1\s*Quotations expiring within 7 days/ })
    .click();
  await expect(page).toHaveURL(/\/sales\/quotations\?.*view=expiring$/);
  await expect(
    main.getByRole('table', { name: 'Sales quotations' }).getByRole('row', {
      name: /SQ-00000001/,
    }),
  ).toBeVisible();
});

test('A quotation number prefix lists matching quotations and pads a short number', async ({
  page,
}) => {
  const calls = await serveQuotations(page);
  await signIn(page, allGrants);
  const goal = await openWorkspaceSearch(page);
  const hits = workspaceSearchDialog(page).getByRole('group', {
    name: 'Sales quotations',
  });
  await goal.fill('sq-0000');
  await expect(hits.getByRole('option')).toHaveText([
    /^SQ-00000001/,
    /^SQ-00000002/,
    /^SQ-00000003/,
  ]);
  expect(calls).toContainEqual(
    expect.objectContaining({ query: 'limit=25&number_prefix=SQ-0000' }),
  );
  await goal.fill('SQ-2');
  await expect(hits.getByRole('option')).toHaveText([/^SQ-00000002/]);
  expect(calls).toContainEqual(
    expect.objectContaining({
      query: 'limit=25&quotation_number=SQ-00000002',
    }),
  );
  await hits.getByRole('option').click();
  await expect(page).toHaveURL(
    new RegExp(`/sales/quotations/SQ-00000002\\?${scope}$`),
  );
});

test('Quotation lifecycle sends reviewed revisions and keeps stale decisions explicit', async ({
  page,
}) => {
  const calls = await serveQuotations(page);
  await signIn(page, allGrants);
  const main = page.getByRole('main');

  await visit(page, `/sales/quotations/${ids.draft}?${scope}`);
  await expect(
    page.getByRole('heading', { name: 'Draft quotation', level: 1 }),
  ).toBeVisible();
  await expect(
    main.getByRole('button', { name: 'Accept and create order' }),
  ).toHaveCount(0);
  await main.getByRole('button', { name: 'Issue quotation' }).click();
  await main.getByLabel('Valid through').fill('2000-01-01');
  await main.getByRole('button', { name: 'Issue with this validity' }).click();
  await expect(
    main.getByText('Choose a validity date that is today or later.'),
  ).toBeVisible();
  expect(calls.filter(({ method }) => method === 'POST')).toEqual([]);
  // 03/04 is March to some and April to others: the field asks, never guesses.
  await main.getByLabel('Valid through').fill('03/04/2098');
  await main.getByRole('button', { name: 'Issue with this validity' }).click();
  await expect(main.getByRole('alert')).toContainText('2027-01-31');
  expect(calls.filter(({ method }) => method === 'POST')).toEqual([]);
  await main.getByLabel('Valid through').fill('12/31/2098');
  await expect(main.getByText('Write the date as')).toHaveCount(0);
  await main.getByRole('button', { name: 'Issue with this validity' }).click();
  await expect(
    page.getByRole('heading', { name: 'SQ-00000009', level: 1 }),
  ).toBeVisible();
  const issue = calls.find(({ path }) => path.endsWith('/issue'));
  expect(issue?.body).toEqual({
    expected_revision: 1,
    valid_until: '2098-12-31',
  });
  await expect(main.getByText('Dec 31, 2098')).toBeVisible();

  // One step records the acceptance and creates the confirmed order.
  await expect(
    main.getByRole('button', { name: 'Record acceptance' }),
  ).toHaveCount(0);
  await main.getByRole('button', { name: 'Accept and create order' }).click();
  await expect(
    main.getByText('Records that the customer accepted'),
  ).toBeVisible();
  await main.getByRole('button', { name: 'Create the order' }).click();
  await expect(
    main
      .getByRole('navigation', { name: 'Tasks' })
      .getByRole('link', { name: /^Order/ }),
  ).toBeVisible();
  expect(calls.find(({ path }) => path.endsWith('/accept'))?.body).toEqual({
    expected_revision: 2,
  });
  expect(
    calls.find(({ path }) => path.endsWith('/conversion'))?.body,
  ).toMatchObject({ expected_revision: 3 });

  // An expired offer accepts no decision, even with the grant.
  await visit(page, `/sales/quotations/${ids.expired}?${scope}`);
  await expect(main.getByText('The validity date has passed.')).toBeVisible();
  await expect(
    main.getByRole('button', { name: 'Accept and create order' }),
  ).toHaveCount(0);
});

test('A stale decision asks for a fresh read instead of guessing', async ({
  page,
}) => {
  await serveQuotations(page, { staleDecision: true });
  await signIn(page, allGrants);
  const main = page.getByRole('main');
  await visit(page, `/sales/quotations/${ids.issued}?${scope}`);
  await main.getByRole('button', { name: 'Record refusal' }).click();
  await main.getByRole('button', { name: 'Customer declined' }).click();
  await expect(main.getByText('Sales rejected the step')).toBeVisible();
  await expect(main.getByText('Issued', { exact: true }).first()).toBeVisible();
  await main.getByRole('button', { name: 'Read current quotation' }).click();
  await expect(main.getByText('Sales rejected the step')).toHaveCount(0);
});

test('Conversion retries with the same command and links the order', async ({
  page,
}) => {
  const calls = await serveQuotations(page, { failConversion: 1 });
  await signIn(page, allGrants);
  const main = page.getByRole('main');
  await visit(page, `/sales/quotations/${ids.accepted}?${scope}`);
  await main.getByRole('button', { name: 'Create order' }).click();
  await expect(
    main.getByText('Creates the confirmed order from the accepted offer'),
  ).toBeVisible();
  await main
    .getByLabel('Requested delivery date (optional)')
    .fill('2099-03-01');
  await main.getByRole('button', { name: 'Create the order' }).click();
  await expect(main.getByText(/Request failed/)).toBeVisible();
  await main.getByRole('button', { name: 'Create the order' }).click();
  await expect(
    main
      .getByRole('navigation', { name: 'Tasks' })
      .getByRole('link', { name: /^Order/ }),
  ).toBeVisible();
  const sent = calls
    .filter(({ path }) => path.endsWith('/conversion'))
    .map(({ body }) => body as { command_id: string });
  expect(sent).toHaveLength(2);
  expect(sent[1]).toEqual(sent[0]);
  expect(sent[0]).toMatchObject({ delivery_date: '2099-03-01' });
  expect(sent[0]).not.toHaveProperty('order_id');
  await expect(
    main
      .getByRole('navigation', { name: 'Tasks' })
      .getByRole('link', { name: /^Order/ }),
  ).toHaveAttribute('href', `/sales/orders/${sent[0].command_id}?${scope}`);
});

test('A refused conversion names the delivery date and older Sales versions', async ({
  page,
}) => {
  await serveQuotations(page, { refuseConversion: true });
  await signIn(page, allGrants);
  const main = page.getByRole('main');
  await visit(page, `/sales/quotations/${ids.accepted}?${scope}`);
  await main.getByRole('button', { name: 'Create order' }).click();
  await main.getByRole('button', { name: 'Create the order' }).click();
  await expect(main.getByText('Sales refused the conversion.')).toBeVisible();
  await expect(
    main
      .getByRole('navigation', { name: 'Tasks' })
      .getByRole('link', { name: /^Order/ }),
  ).toHaveCount(0);
});

test('Multi-line quotations show lines and totals and convert as a whole', async ({
  page,
}) => {
  await serveQuotations(page, { multiLine: true });
  await signIn(page, allGrants);
  const main = page.getByRole('main');
  await visit(page, `/sales/quotations?${scope}`);
  const directory = main.getByRole('table', { name: 'Sales quotations' });
  await expect(
    directory.getByRole('row', { name: /SQ-00000011/ }),
  ).toContainText('NM-1000 A · 3 EA + 2 more lines');

  await visit(page, `/sales/quotations/${multiLine.draft}?${scope}`);
  const lines = main.getByRole('table', { name: 'Lines' });
  await expect(lines.getByRole('row')).toHaveCount(4);
  await expect(lines.getByRole('row').nth(2)).toContainText('NM-2000 v1.7');
  await expect(lines.getByRole('row').nth(2)).not.toContainText('NM-2000 /');
  await expect(lines.getByRole('row').nth(3)).toContainText('NM-2000 A');
  await expect(lines.getByRole('row').nth(3)).not.toContainText('v1.7');
  await expect(lines.getByRole('row').nth(2)).toContainText('12.5');
  await expect(lines.getByRole('row').nth(2)).toContainText('5,451.25');
  await expect(lines.getByRole('row').nth(2)).not.toContainText(' / 1 EA');
  await expect(lines.getByRole('row').nth(3)).toContainText(
    'EUR 10.50 / 100 EA',
  );
  await expect(lines.getByRole('row').nth(3)).toContainText('0.10');
  await expect(lines.getByRole('row').nth(2)).toContainText(/Price from 5\sEA/);
  await expect(lines.getByRole('row').nth(3)).toContainText(
    'Price entered manually',
  );
  // The totals follow the owner's figures, not a browser recalculation.
  const totals = main.getByRole('region', { name: 'Lines' }).locator('dl');
  await expect(totals).toHaveText(
    /^\s*Subtotal\s*EUR\s12,922\.85\s*Document discount \(2\.5%\)\s*− EUR\s323\.07\s*Offer total\s*EUR\s12,599\.78\s*$/,
  );
  expect(
    (await new AxeBuilder({ page }).include('main').analyze()).violations,
  ).toEqual([]);

  await visit(page, `/sales/quotations/${multiLine.accepted}?${scope}`);
  // Sales converts every line and discount since core#657.
  await expect(
    main.getByRole('button', { name: 'Create order' }),
  ).toBeVisible();
  await expect(lines.getByRole('row').nth(2)).toContainText('NM-2000 v1.7');
});

test('A multi-line draft is edited line by line without copying saved prices', async ({
  page,
}) => {
  const calls = await serveQuotations(page, { multiLine: true });
  await signIn(page, allGrants);
  const main = page.getByRole('main');
  await visit(page, `/sales/quotations/${multiLine.draft}?${scope}`);
  await main.getByRole('button', { name: 'Edit draft' }).click();
  const form = main.locator('form', {
    has: page.getByRole('heading', { name: 'Edit draft' }),
  });
  await expect(form.getByRole('group', { name: /^Line \d+$/ })).toHaveCount(3);
  const second = form.getByRole('group', { name: 'Line 2' });
  await expect(second.getByLabel('Pieces')).toHaveValue('7');
  await expect(second.getByLabel('Line discount in % (optional)')).toHaveValue(
    '12.5',
  );
  // The saved price is a reference, not an override the actor did not enter.
  await expect(second.getByLabel('Unit price in EUR (optional)')).toHaveValue(
    '',
  );
  await expect(
    second.getByLabel('Unit price in EUR (optional)'),
  ).toHaveAccessibleDescription(/Saved price: EUR\s890\.00/);
  await expect(
    form.getByLabel('Document discount in % (optional)'),
  ).toHaveValue('2.5');
  await form.getByRole('button', { name: 'Remove line 3' }).click();
  await expect(form.getByRole('group', { name: /^Line \d+$/ })).toHaveCount(2);
  await second.getByLabel('Unit price in EUR (optional)').fill('1.1234567');
  await form.getByRole('button', { name: 'Save changes' }).click();
  await expect(
    form.getByText(
      'Line 2 · NM-2000: a price from 0 with at most six decimals. Entered: 1.1234567.',
    ),
  ).toBeVisible();
  await expect(second.getByLabel('Unit price in EUR (optional)')).toBeFocused();
  await second.getByLabel('Unit price in EUR (optional)').fill('');
  await second.getByLabel('Pieces').fill('10000000');
  await form.getByRole('button', { name: 'Save changes' }).click();
  await expect(
    form.getByText(
      'Line 2 · NM-2000: 1 to 1,000,000 whole pieces. Entered: 10,000,000.',
    ),
  ).toBeVisible();
  await expect(second.getByLabel('Pieces')).toBeFocused();
  await second.getByLabel('Pieces').fill('7');
  expect(calls.filter(({ method }) => method === 'PUT')).toEqual([]);
  await second.getByLabel('Unit price in EUR (optional)').fill('875,50');
  await form.getByLabel('Document discount in % (optional)').fill('');
  await form.getByRole('button', { name: 'Save changes' }).click();
  await expect(form).toHaveCount(0);
  const put = calls.find(({ method }) => method === 'PUT');
  expect(put?.body).toEqual({
    expected_revision: 1,
    offer: {
      customer_id: customer.id,
      lines: [
        {
          sku: 'NM-1000',
          product_revision: 'A',
          quantity: { value: '3', unit: 'EA' },
        },
        {
          sku: 'NM-2000',
          quantity: { value: '7', unit: 'EA' },
          unit_price: {
            amount: '875.5',
            currency: 'EUR',
            per: { value: '1', unit: 'EA' },
          },
          discount_percent: '12.5',
        },
      ],
    },
  });
});

test('A quotation with prices incl. VAT says so and asks for a price when the article is net again', async ({
  page,
}) => {
  await serveQuotations(page, { gross: true });
  await serveArticles(page, [
    article(2000, 'NM-2000', 'Synthetic gear', {
      kind: 'goods',
      sales_price: salesPrice('890', '1', 'EA'),
    }),
  ]);
  await signIn(page, allGrants);
  const main = page.getByRole('main');
  await visit(page, `/sales/quotations?${scope}`);
  // The other rows are net, so the row says it, not the column.
  const directory = main.getByRole('table', { name: 'Sales quotations' });
  await expect(
    directory.getByRole('cell', { name: /EUR\s12,599\.78 incl\. VAT/ }),
  ).toBeVisible();
  await visit(page, `/sales/quotations/${multiLine.draft}?${scope}`);
  const region = main.getByRole('region', { name: 'Lines' });
  for (const name of ['Price per unit incl. VAT', 'Amount incl. VAT'])
    await expect(region.getByRole('columnheader', { name })).toBeVisible();
  await expect(region.locator('dl')).toContainText(
    /Offer total incl\. VAT\s*EUR\s12,599\.78/,
  );
  await main.getByRole('button', { name: 'Edit draft' }).click();
  const second = main
    .locator('form')
    .getByRole('group', { name: 'Line 2', exact: true });
  await expect(second).toContainText(
    'The catalog price is now net, this document includes VAT. Enter a price incl. VAT.',
  );
});

test('An issued quotation opens the owner PDF from memory', async ({
  page,
}) => {
  const calls = await serveQuotations(page);
  await signIn(page, allGrants);
  const main = page.getByRole('main');
  await visit(page, `/sales/quotations/${ids.draft}?${scope}`);
  await expect(
    page.getByRole('heading', { name: 'Draft quotation', level: 1 }),
  ).toBeVisible();
  await expect(main.getByRole('button', { name: 'Open PDF' })).toHaveCount(0);
  await visit(page, `/sales/quotations/${ids.issued}?${scope}`);
  const popup = page.waitForEvent('popup');
  await main.getByRole('button', { name: 'Open PDF' }).click();
  // Headless Chromium has no PDF viewer; a new tab is what the actor gets.
  await popup;
  expect(
    calls
      .filter(({ path }) => path.endsWith('/pdf'))
      .map(({ method }) => method),
  ).toEqual(['GET']);
});

test('A lost save keeps the reviewed draft and its retry ID on the new quotation page', async ({
  page,
}) => {
  const calls = await serveQuotations(page);
  let release!: () => void;
  const response = new Promise<void>((resolve) => {
    release = resolve;
  });
  let firstAttempt: unknown;
  await page.route(
    '**/v1/sales/quotations',
    async (route) => {
      firstAttempt = route.request().postDataJSON();
      await response;
      return route.fulfill({ status: 503, json: {} });
    },
    { times: 1 },
  );
  await signIn(page, allGrants);
  await visit(page, `/sales/quotations?${scope}`);
  const main = page.getByRole('main');
  const open = main.getByRole('link', { name: 'New quotation' });
  await open.click();
  await expect(
    page.getByRole('heading', { name: 'New quotation', level: 1 }),
  ).toBeVisible();
  await expect(
    page.getByRole('navigation', { name: 'Breadcrumbs' }).getByRole('link'),
  ).toHaveText(['Sales', 'Quotations']);
  await main.getByRole('button', { name: 'Cancel' }).click();
  await expect(
    main.getByRole('table', { name: 'Sales quotations' }),
  ).toBeVisible();
  await open.click();
  await chooseCustomer(page);
  const line = main.getByRole('group', { name: 'Line 1' });
  await chooseProduct(page, line, 'FIX-A', /^FIX-A · Fixture A \(A\)/);
  await line.getByLabel('Pieces').fill('7');
  const save = main.getByRole('button', { name: 'Create quotation' });
  await save.click();
  try {
    await expect(line.getByRole('combobox')).toBeDisabled();
    await expect(line.getByLabel('Pieces')).toBeDisabled();
    await expect(
      main.getByLabel('Document discount in % (optional)'),
    ).toBeDisabled();
  } finally {
    release();
  }
  const warning = main.getByText('Saving could not be confirmed');
  await expect(warning).toBeVisible();
  await expect(line.getByRole('combobox')).toBeEditable();
  await expect(line.getByLabel('Pieces')).toHaveValue('7');
  expect(calls.filter(({ method }) => method === 'POST')).toHaveLength(0);
  await save.click();
  await expect(
    page.getByRole('heading', { name: 'Draft quotation', level: 1 }),
  ).toBeVisible();
  expect(
    calls.filter(({ method }) => method === 'POST').map((call) => call.body),
  ).toEqual([firstAttempt]);
});

test('New quotations are created once from the actor’s explicit offer', async ({
  page,
}) => {
  const calls = await serveQuotations(page);
  await signIn(page, allGrants);
  const main = page.getByRole('main');
  await visit(page, `/sales/quotations?${scope}`);
  await main.getByRole('link', { name: 'New quotation' }).click();
  await chooseCustomer(page);
  const first = main.getByRole('group', { name: 'Line 1' });
  await chooseProduct(page, first, 'FIX-B', /^FIX-B · Fixture B \(A\)/);
  await first.getByLabel('Pieces').fill('2');
  await expect(first.getByRole('button', { name: /Remove line/ })).toHaveCount(
    0,
  );
  await main.getByRole('button', { name: 'Add line' }).click();
  const second = main.getByRole('group', { name: 'Line 2' });
  await chooseProduct(page, second, 'FIX-A', /^FIX-A · Fixture A \(A\)/);
  await second.getByLabel('Pieces').fill('3');
  await second.getByLabel('Unit price in EUR (optional)').fill('12,50');
  await second.getByLabel('Line discount in % (optional)').fill('5.0');
  await main.getByLabel('Document discount in % (optional)').fill('2.50');
  await main
    .getByLabel('Requested delivery date (optional)')
    .fill('2099-02-15');
  await main.getByRole('button', { name: 'Create quotation' }).click();
  await expect(
    page.getByRole('heading', { name: 'Draft quotation', level: 1 }),
  ).toBeVisible();
  const created = calls.filter(
    ({ method, path }) => method === 'POST' && path === '/v1/sales/quotations',
  );
  expect(created).toHaveLength(1);
  expect(created[0].body).toEqual({
    id: expect.stringMatching(/^[0-9a-f-]{36}$/),
    offer: {
      customer_id: customer.id,
      lines: [
        {
          sku: 'FIX-B',
          product_revision: 'A',
          quantity: { value: '2', unit: 'EA' },
        },
        {
          sku: 'FIX-A',
          product_revision: 'A',
          quantity: { value: '3', unit: 'EA' },
          unit_price: {
            amount: '12.5',
            currency: 'EUR',
            per: { value: '1', unit: 'EA' },
          },
          discount_percent: '5',
        },
      ],
      discount_percent: '2.5',
      delivery_date: '2099-02-15',
    },
  });
  await expect(page).toHaveURL(
    new RegExp(
      `/sales/quotations/${(created[0].body as { id: string }).id}\\?`,
    ),
  );
});

test('A customer billing in another currency is named with its currency', async ({
  page,
}) => {
  await serveQuotations(page, { foreignCurrency: true });
  await signIn(page, allGrants);
  const main = page.getByRole('main');
  await visit(page, `/sales/quotations?${scope}`);
  await main.getByRole('link', { name: 'New quotation' }).click();
  await chooseCustomer(page);
  const first = main.getByRole('group', { name: 'Line 1' });
  await chooseProduct(page, first, 'FIX-B', /^FIX-B · Fixture B \(A\)/);
  await main.getByRole('button', { name: 'Create quotation' }).click();
  await expect(
    main.getByText(
      'FIX-CUS bills in CHF. Quotations are currently only possible for EUR customers.',
    ),
  ).toBeVisible();
});

test('A Master Data article is found by number or name and quoted without a product revision', async ({
  page,
}) => {
  const calls = await serveQuotations(page);
  const searches = await serveArticles(page, [
    article(3028, 'PRT-3028', 'Synthetic cable tie', {
      kind: 'bought_in_part',
      sales_price: salesPrice('23.78', '100', 'EA'),
    }),
  ]);
  await signIn(page, allGrants);
  const main = page.getByRole('main');
  await visit(page, `/sales/quotations?${scope}`);
  await main.getByRole('link', { name: 'New quotation' }).click();
  await chooseCustomer(page);
  const first = main.getByRole('group', { name: 'Line 1' });
  const product = first.getByRole('combobox', { name: 'Article and version' });
  const option = page
    .getByRole('listbox')
    .getByRole('option', { name: 'PRT-3028 · Synthetic cable tie' });
  await product.fill('PRT-9999');
  await expect(
    page.getByText('No article matches this number or name.'),
  ).toBeVisible();
  await product.fill('cable tie');
  await expect(option).toBeVisible();
  await product.fill('prt-3028');
  await option.click();
  await expect(product).toHaveValue('PRT-3028 · Synthetic cable tie');
  await expect(first).toContainText(/Catalog price: EUR\s23\.78\s\/\s100\sEA/);
  // A slipped decimal point is pointed out; the price stays the person's.
  const price = first.getByRole('textbox', { name: /price/i });
  await price.fill('24.00');
  await expect(first).toContainText('Far from the catalog price');
  await price.fill('0.25');
  await expect(first).not.toContainText('Far from the catalog price');
  await price.fill('0');
  await expect(first).toContainText(
    /Free of charge\? The catalog price is EUR\s23\.78/,
  );
  await price.fill('');
  // What the line costs shows before anything is saved: 59.45 less 10 %.
  await first.getByLabel('Pieces').fill('250');
  await expect(first).toContainText(/Net: EUR\s59\.45/);
  await first.getByLabel('Line discount').fill('10');
  await expect(first).toContainText(/Net: EUR\s53\.51/);
  await first.getByLabel('Line discount').fill('');
  expect(searches).toEqual(['PRT-9999', 'cable tie']);
  expect(
    (await new AxeBuilder({ page }).include('main').analyze()).violations,
  ).toEqual([]);
  await main.getByRole('button', { name: 'Create quotation' }).click();
  await expect(
    page.getByRole('heading', { name: 'Draft quotation', level: 1 }),
  ).toBeVisible();
  const created = calls.filter(
    ({ method, path }) => method === 'POST' && path === '/v1/sales/quotations',
  );
  expect(created).toHaveLength(1);
  // No product revision: Sales prices the article from Master Data.
  expect(
    (created[0].body as { offer: { lines: unknown[] } }).offer.lines,
  ).toEqual([{ sku: 'PRT-3028', quantity: { value: '250', unit: 'EA' } }]);
});

test('Lines take own prices, a flat rate and formatted texts, and keep them when the draft is edited', async ({
  page,
}) => {
  await serveQuotations(page);
  const template = '**Enthält den Industrie-PC.**\n\n- Aufbau\n- Verdrahtung';
  await serveArticles(
    page,
    [
      article(1, 'LE-B-001', 'Control cabinet'),
      article(2, 'LE-D-003', 'Assembly on site', {
        kind: 'service',
        sales_price: salesPrice('110', '1', 'H'),
      }),
    ],
    { 'LE-B-001': template },
  );
  await page.route('**/v1/sales/quotation-line-texts?*', (route) =>
    route.fulfill({
      json: {
        items: [
          {
            text: 'Used before',
            customer: 'Fixture Customer GmbH',
            used_at: '2026-12-10T08:00:00Z',
            quotation_id: ids.issued,
            quotation_number: 'SQ-00000001',
          },
        ],
      },
    }),
  );
  // Sales prices the lines; the stand-in answers with what was sent.
  type Line = {
    sku: string;
    quantity: { value: string; unit: string };
    unit_price: { amount: string };
    text?: string;
  };
  const sent: { method: string; lines: Line[] }[] = [];
  let saved: Record<string, unknown> | undefined;
  await page.route('**/v1/sales/quotations**', async (route) => {
    const request = route.request();
    if (request.method() === 'GET')
      return saved && request.url().includes(String(saved.id))
        ? route.fulfill({ json: saved })
        : route.fallback();
    const body = request.postDataJSON();
    const lines = body.offer.lines as Line[];
    sent.push({ method: request.method(), lines });
    saved = {
      id: body.id ?? saved?.id,
      revision: (body.expected_revision ?? 0) + 1,
      status: 'draft',
      created_at: '2026-12-14T08:00:00Z',
      updated_at: '2026-12-14T08:00:00Z',
      offer: {
        customer: { ...customer, revision: 1, profile: { currency: 'EUR' } },
        lines: lines.map((line, index) => ({
          ...line,
          id: `51000000-0000-4000-8000-00000000070${index}`,
          name: line.sku,
          net: money(`${line.unit_price.amount}.00`),
          manual_price: true,
        })),
        currency: 'EUR',
        subtotal: money('64100.00'),
        total: money('64100.00'),
      },
    };
    return route.fulfill({ status: body.id ? 201 : 200, json: saved });
  });
  await signIn(page, allGrants);
  const main = page.getByRole('main');
  await visit(page, `/sales/quotations/new?${scope}`);
  await chooseCustomer(page);
  const choose = async (line: Locator, name: string, option: RegExp) => {
    await line
      .getByRole('combobox', { name: 'Article and version' })
      .fill(name);
    await page
      .getByRole('listbox')
      .getByRole('option', { name: option })
      .click();
  };
  const first = main.getByRole('group', { name: 'Line 1' });
  await choose(first, 'cabinet', /^LE-B-001/);
  await expect(first).toContainText('No catalog price. Enter a price.');
  // Leaving the field never brings the earlier article back unnoticed.
  const field = first.getByRole('combobox', { name: 'Article and version' });
  await field.fill('nothing like it');
  await field.press('Escape');
  await expect(field).toHaveValue(/^LE-B-001/);
  await field.fill('nothing like it');
  await field.press('Tab');
  await expect(field).toHaveValue('');
  // A number typed in full counts as chosen, also before the hits are there.
  await field.fill('le-b-001');
  await field.press('Tab');
  await expect(field).toHaveValue(/^LE-B-001/);
  await main.getByRole('button', { name: 'Create quotation' }).click();
  expect(sent).toHaveLength(0);
  await first.getByLabel('Unit price in EUR').fill('8900');
  await first.getByRole('button', { name: 'Add text: Line 1' }).click();
  await first.getByRole('button', { name: 'Use a text' }).click();
  await expect(
    page.getByRole('menuitem', { name: /Used before.*SQ-00000001/ }),
  ).toBeVisible();
  await page
    .getByRole('menuitem', { name: /Sales text of the article/ })
    .click();
  const text = first.getByLabel('Text for the customer');
  await expect(text).toHaveValue(template);
  const preview = first.getByRole('region', { name: 'Preview' });
  await expect(preview.getByRole('listitem')).toHaveText([
    'Aufbau',
    'Verdrahtung',
  ]);

  await main.getByRole('button', { name: 'Add line' }).click();
  const second = main.getByRole('group', { name: 'Line 2' });
  await choose(second, 'assembly', /^LE-D-003/);
  await expect(second.getByLabel('Hours', { exact: true })).toHaveValue('1');
  await second.getByLabel('Hours', { exact: true }).fill('1,50');
  await expect(second).toContainText(/Catalog price: EUR\s110\.00\s\/\sh/);
  // As a flat rate the hourly price does not help.
  await second.getByLabel('Sell by').selectOption('LS');
  await expect(second).toContainText('No catalog price. Enter a price.');
  await second.getByLabel('Flat rate', { exact: true }).fill('1');
  await second.getByLabel('Unit price in EUR').fill('55200');
  await second.getByRole('button', { name: 'Add text: Line 2' }).click();
  const own = second.getByLabel('Text for the customer');
  await own.fill('Montage\nEinweisung');
  await own.press('ControlOrMeta+a');
  await second.getByRole('button', { name: 'Bullet list' }).click();
  await expect(own).toHaveValue('- Montage\n- Einweisung');
  await own.press('End');
  await own.press('Enter');
  await second.getByRole('button', { name: 'Bold' }).click();
  await expect(own).toHaveValue('- Montage\n- Einweisung\n**Text**');
  await page.keyboard.type('Neu');
  await expect(own).toHaveValue('- Montage\n- Einweisung\n**Neu**');
  await own.fill('<b>x</b>');
  await expect(second).toContainText('HTML is not supported');
  await main.getByRole('button', { name: 'Create quotation' }).click();
  await expect(main).toContainText('A line text cannot be used.');
  await own.fill('Montage ');
  expect(
    (await new AxeBuilder({ page }).include('main').analyze()).violations,
  ).toEqual([]);
  await main.getByRole('button', { name: 'Create quotation' }).click();
  await expect(
    page.getByRole('heading', { name: 'Draft quotation', level: 1 }),
  ).toBeVisible();
  const lines = [
    {
      sku: 'LE-B-001',
      quantity: { value: '1', unit: 'EA' },
      unit_price: salesPrice('8900', '1', 'EA'),
      text: template,
    },
    {
      sku: 'LE-D-003',
      quantity: { value: '1', unit: 'LS' },
      unit_price: salesPrice('55200', '1', 'LS'),
      text: 'Montage',
    },
  ];
  expect(sent).toEqual([{ method: 'POST', lines }]);
  await expect(main).toContainText(/1\sflat rate/);
  await expect(
    main.getByRole('listitem').filter({ hasText: 'Aufbau' }),
  ).toBeVisible();

  // Editing keeps the entered prices and texts.
  await main.getByRole('button', { name: 'Edit draft' }).click();
  await main.getByRole('button', { name: 'Save changes' }).click();
  await expect.poll(() => sent.length).toBe(2);
  expect(sent[1]).toEqual({ method: 'PUT', lines });
});

// The unchanged standard sales role from the Registry access catalog: no
// planning read, so no manufacturing product list (ui#515).
const salesRole = [
  'sales.quotation.read',
  'sales.quotation.draft.write',
  'sales.quotation.issue',
  'sales.quotation.record-decision',
  'sales.quotation.convert',
  'sales.order.read',
  'sales.order.draft.create',
  'sales.order.confirm',
  'sales.order.change',
  'sales.order.cancel',
  'sales.order.service-done',
  'sales.invoice.read',
  'sales.invoice.issue',
  'sales.payment.record',
  'sales.invoice.export',
  'inventory.warehouse.read',
  'inventory.warehouse-stock.read',
  'inventory.warehouse-stock.directory.read',
  'inventory.reservation.read',
  'inventory.warehouse-stock.reservation.read',
  'inventory.instance.read',
  'master-data.article.read',
  'master-data.article-image.read',
  'master-data.article-pack-rule.read',
  'master-data.article-substitution.read',
  'master-data.article-unit-roles.read',
  'master-data.unit.read',
  'master-data.classification.read',
  'master-data.partner.read',
  'master-data.partner.register',
  'master-data.partner.details.write',
  'master-data.partner.addresses.write',
  'master-data.partner.roles.assign',
  'master-data.company-profile.read',
  'documents.directory.read',
  'documents.document.read',
  'documents.version.read',
  'documents.upload',
  'documents.metadata.write',
  'documents.link.write',
  'documents.mail.read',
  'documents.mail.send',
  'documents.mail.process',
];

test('The standard sales role quotes a catalog article without planning read', async ({
  page,
}) => {
  const calls = await serveQuotations(page);
  const planning: string[] = [];
  await page.route('**/v1/manufacturing/**', (route) => {
    planning.push(route.request().url());
    return route.fulfill({ status: 403, json: {} });
  });
  await serveArticles(page, [
    article(42, 'NM-SENSOR', 'Synthetic sensor', {
      kind: 'spare_part',
      sales_price: salesPrice('21.9', '1', 'EA'),
    }),
  ]);
  await signIn(page, salesRole);
  const main = page.getByRole('main');
  await visit(page, `/sales/quotations?${scope}`);
  await main.getByRole('link', { name: 'New quotation' }).click();
  await chooseCustomer(page);
  const first = main.getByRole('group', { name: 'Line 1' });
  const product = first.getByRole('combobox', { name: 'Article and version' });
  await expect(product).toHaveAttribute('placeholder', 'Article no. or name');
  // A lower-case entry finds the same article number.
  await product.fill('nm-sensor');
  await page
    .getByRole('listbox')
    .getByRole('option', { name: /^NM-SENSOR · Synthetic sensor/ })
    .click();
  await first.getByLabel('Pieces').fill('4');
  await main.getByRole('button', { name: 'Create quotation' }).click();
  await expect(
    page.getByRole('heading', { name: 'Draft quotation', level: 1 }),
  ).toBeVisible();
  const created = calls.filter(
    ({ method, path }) => method === 'POST' && path === '/v1/sales/quotations',
  );
  expect(
    (created[0].body as { offer: { lines: unknown[] } }).offer.lines,
  ).toEqual([{ sku: 'NM-SENSOR', quantity: { value: '4', unit: 'EA' } }]);
  // The draft can be edited with the same role.
  await expect(main.getByRole('button', { name: 'Edit draft' })).toBeVisible();
  // Nothing asked Manufacturing, so nothing was refused.
  expect(planning).toEqual([]);
});

test('A Master Data service is quoted in hours with decimals', async ({
  page,
}) => {
  const calls = await serveQuotations(page);
  await serveArticles(page, [
    article(684, 'SRV-COMM', 'Synthetic commissioning', {
      kind: 'service',
      sales_price: salesPrice('95', '1', 'H'),
    }),
  ]);
  // Sales prices the hours; the stand-in answers with the service line.
  let created: unknown;
  await page.route('**/v1/sales/quotations**', async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (
      route.request().method() === 'GET' &&
      created &&
      path.endsWith((created as { id: string }).id)
    )
      return route.fulfill({ json: created });
    if (route.request().method() !== 'POST' || path !== '/v1/sales/quotations')
      return route.fallback();
    const body = route.request().postDataJSON();
    const row = {
      id: body.id,
      revision: 1,
      status: 'draft',
      created_at: '2026-12-14T08:00:00Z',
      updated_at: '2026-12-14T08:00:00Z',
      offer: {
        customer: { ...customer, revision: 1, profile: { currency: 'EUR' } },
        lines: [
          {
            id: '51000000-0000-4000-8000-000000000684',
            sku: 'SRV-COMM',
            name: 'Synthetic commissioning',
            quantity: { value: '2.5', unit: 'H' },
            unit_price: { ...money('95.00'), per: { value: '1', unit: 'H' } },
            net: money('237.50'),
          },
        ],
        currency: 'EUR',
        subtotal: money('237.50'),
        total: money('237.50'),
      },
    };
    calls.push({
      method: 'POST',
      path: '/v1/sales/quotations',
      query: '',
      body,
    });
    created = row;
    return route.fulfill({ status: 201, json: row });
  });
  await signIn(page, allGrants);
  const main = page.getByRole('main');
  await visit(page, `/sales/quotations?${scope}`);
  await main.getByRole('link', { name: 'New quotation' }).click();
  await chooseCustomer(page);
  const first = main.getByRole('group', { name: 'Line 1' });
  await first
    .getByRole('combobox', { name: 'Article and version' })
    .fill('SRV-COMM');
  await page
    .getByRole('listbox')
    .getByRole('option', {
      name: 'SRV-COMM · Synthetic commissioning',
    })
    .click();
  await first.getByLabel('Hours').fill('2.5');
  await expect(first).toContainText(/Net: EUR\s237\.50/);
  await expect(main).not.toContainText('Whole pieces');
  await main.getByRole('button', { name: 'Create quotation' }).click();
  await expect(
    page.getByRole('heading', { name: 'Draft quotation', level: 1 }),
  ).toBeVisible();
  await expect(main).toContainText('2.5 h');
  await expect(main).toContainText('EUR 95.00 / h');
  const posts = calls.filter(
    ({ method, path }) => method === 'POST' && path === '/v1/sales/quotations',
  );
  expect(posts).toHaveLength(1);
  expect(
    (posts[0].body as { offer: { lines: unknown[] } }).offer.lines,
  ).toEqual([{ sku: 'SRV-COMM', quantity: { value: '2.5', unit: 'H' } }]);
});

test('Read-only and missing grants show no quotation commands', async ({
  page,
}) => {
  await serveQuotations(page);
  await signIn(page, [read]);
  const main = page.getByRole('main');
  await visit(page, `/sales/quotations?${scope}`);
  await expect(
    main.getByRole('table', { name: 'Sales quotations' }),
  ).toBeVisible();
  await expect(main.getByRole('link', { name: 'New quotation' })).toHaveCount(
    0,
  );
  await visit(page, `/sales/quotations/${ids.draft}?${scope}`);
  await expect(
    page.getByRole('heading', { name: 'Draft quotation', level: 1 }),
  ).toBeVisible();
  await expect(main.getByRole('heading', { name: 'Next step' })).toHaveCount(0);
  await expect(main.getByText(customer.name).first()).toBeVisible();
  await expect(main.getByRole('link', { name: customer.name })).toHaveCount(0);
});

test('Without the quotation read grant the directory explains the missing permission', async ({
  page,
}) => {
  await serveQuotations(page);
  await signIn(page, ['sales.order.read']);
  const main = page.getByRole('main');
  await visit(page, `/sales/quotations?${scope}`);
  await expect(
    main.getByText(
      'Reading quotations requires the sales quotation read permission',
    ),
  ).toBeVisible();
});

test('The quotation shows its sales flow and owner-backed tasks without implying progress', async ({
  page,
}) => {
  // Measures bars that move while scrolling, so it needs their real motion.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await serveQuotations(page);
  await signIn(page, allGrants);
  const main = page.getByRole('main');
  await visit(page, `/sales/quotations/${ids.issued}?${scope}`);
  const flow = main.getByRole('navigation', { name: 'Quotation steps' });
  await expect(
    page
      .getByRole('navigation', { name: 'Breadcrumbs' })
      .getByRole('link', { name: 'Quotations', exact: true }),
  ).toHaveAttribute('href', `/sales/quotations?${scope}`);
  await expect(flow.locator('[aria-current="step"]')).toHaveText(
    /Quotation\s*·\s*in progress/,
  );
  // No conversion is recorded: the order stage is neither a link nor done.
  await expect(flow.getByRole('link', { name: /Order/ })).toHaveCount(0);
  await expect(flow.getByText('Order', { exact: true })).toBeVisible();
  // The order is still ahead: no placeholder says it is unavailable.
  await expect(flow).not.toContainText('does not apply');

  const tasks = main.getByRole('navigation', { name: 'Tasks' });
  await expect(tasks.getByRole('listitem')).toHaveText([
    /Draft\s*Done/,
    /Issue\s*Done/,
    /Customer decision\s*Open/,
    /^Order/,
  ]);
  await expect(tasks).not.toContainText('Does not apply');
  await expect(
    tasks.getByRole('link', { name: 'Order', exact: true }),
  ).toHaveCount(0);
  // The current step carries its commands and done steps say when.
  await expect(tasks.locator('[aria-current="step"]')).toHaveText(
    'Customer decision',
  );
  await expect(
    main.getByRole('button', { name: 'Accept and create order' }),
  ).toBeInViewport();
  await expect(tasks.getByRole('listitem').nth(1)).toContainText('by');
  expect(
    (await new AxeBuilder({ page }).include('main').analyze()).violations,
  ).toEqual([]);

  // The accepted, converted quotation links its order from the flow.
  await visit(page, `/sales/quotations/${ids.accepted}?${scope}`);
  await expect(flow.locator('[aria-current="step"]')).toHaveText(
    /Quotation\s*·\s*recorded as done/,
  );
  // The finished quotation phase folds into one line; the current phase
  // stays in full.
  const phase = tasks.getByRole('button', { name: /^Quotation/ });
  await expect(phase).toHaveAttribute('aria-expanded', 'false');
  await expect(phase).toHaveText(
    /^Quotation · Done · 3 steps · Accepted · by Jordan Example$/,
  );
  // Two lines in the narrow steps column: the phase, then a muted summary
  // that ends in an ellipsis rather than wrapping; the title has it all.
  await expect(phase).toHaveAttribute(
    'title',
    'Quotation · 3 steps · Accepted · by Jordan Example',
  );
  const summaryLine = phase.getByText('3 steps · Accepted · by Jordan Example');
  await expect(summaryLine).toHaveCSS('text-overflow', 'ellipsis');
  await expect(summaryLine).toHaveCSS('white-space', 'nowrap');
  const phaseBox = await phase.boundingBox();
  const summaryBox = await summaryLine.boundingBox();
  if (!phaseBox || !summaryBox) throw new Error('phase not laid out');
  expect(summaryBox.height).toBeLessThan(20);
  expect(phaseBox.height).toBeLessThan(44);
  await expect(tasks.getByRole('listitem').nth(1)).toHaveText(/Order\s*Open/);
  await phase.click();
  await expect(phase).toHaveAttribute('aria-expanded', 'true');
  // Sales records the actor's name with the step (core#699); a step
  // without one names only the current actor.
  await expect(tasks.getByRole('listitem').nth(2)).toContainText('by you');
  await expect(tasks.getByRole('listitem').nth(3)).toContainText(
    'Accepted · by Jordan Example',
  );

  // The header with the breadcrumb and the process bar stay in place while
  // the body scrolls, and an anchor stops below the bars.
  const crumbs = page.locator('nabs-breadcrumb-bar');
  const header = page.getByRole('banner');
  const strip = page.locator('nabs-process-strip');
  const scroller = page.locator('.shell-scroll');
  await page.setViewportSize({ width: 1280, height: 480 });
  await scroller.evaluate((el) => (el.scrollTop = el.scrollHeight));
  await expect(crumbs).toBeInViewport();
  await expect(strip).toBeInViewport();
  const crumbBox = await crumbs.boundingBox();
  const headerBox = await header.boundingBox();
  const stripBox = await strip.boundingBox();
  if (!crumbBox || !headerBox || !stripBox) {
    throw new Error('bars not laid out');
  }
  expect(crumbBox.height).toBeLessThanOrEqual(32);
  expect(Math.abs(stripBox.y - headerBox.y - headerBox.height)).toBeLessThan(2);
  await tasks.getByRole('link', { name: 'Draft', exact: true }).click();
  await expect(page.locator('#quotation-offer')).toBeFocused();
  const target = await page.locator('#quotation-offer').boundingBox();
  if (!target) throw new Error('offer not laid out');
  expect(target.y).toBeGreaterThanOrEqual(stripBox.y + stripBox.height);
});

test('On a phone the task list starts collapsed and keeps an accessible toggle', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await serveQuotations(page, { multiLine: true });
  await signIn(page, allGrants);
  const main = page.getByRole('main');
  await visit(page, `/sales/quotations/${ids.draft}?${scope}`);
  // The task list collapses to the current step and keeps its commands.
  const toggle = main.locator('[aria-controls="quotation-tasks-list"]');
  await expect(toggle).toHaveAccessibleName(/^Step 2 of 4: Issue/);
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(
    main.getByRole('button', { name: 'Issue quotation' }),
  ).toBeVisible();
  await expect(
    main.getByRole('link', { name: 'Draft', exact: true }),
  ).toBeHidden();
  await toggle.press('Enter');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(
    main.getByRole('link', { name: 'Draft', exact: true }),
  ).toBeVisible();

  // The process bar collapses to its location and opens all steps.
  const steps = main.getByRole('button', {
    name: /^Business flow: Quotation/,
  });
  await expect(steps).toHaveAttribute('aria-expanded', 'false');
  await expect(main.getByText('Reservation', { exact: true })).toBeHidden();
  await steps.click();
  await expect(steps).toHaveAttribute('aria-expanded', 'true');
  await expect(
    main
      .getByRole('navigation', { name: 'Quotation steps' })
      .getByRole('listitem'),
  ).toHaveCount(5);

  // Wide lines scroll inside their table; the page itself never overflows.
  await visit(page, `/sales/quotations/${multiLine.accepted}?${scope}`);
  const lines = main.getByRole('table', { name: 'Lines' });
  await expect(lines).toBeVisible();
  expect(
    await main.evaluate((element) => element.scrollWidth - element.clientWidth),
  ).toBe(0);
});

async function chooseCustomer(page: Page) {
  await page
    .getByRole('main')
    .getByRole('combobox', { name: 'Customer name or code' })
    .fill('FIX');
  await page.getByRole('option', { name: /FIX-CUS/ }).click();
}

async function chooseProduct(
  page: Page,
  line: Locator,
  search: string,
  option: RegExp,
) {
  await line
    .getByRole('combobox', { name: 'Article and version' })
    .fill(search);
  await page.getByRole('option', { name: option }).click();
}
