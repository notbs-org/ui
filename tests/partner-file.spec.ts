import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { openFixtureWorkspace, scope } from './support/fixture';

// Customer file from the workspace's partner file read (core#866), with
// a section the reader may not read and a second page. Synthetic data only.
const customerId = '7c1e2d3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f';
const orderId = '7c1e2d3f-4a5b-4c6d-8e7f-9a0b1c2d3e50';
const invoiceId = '7c1e2d3f-4a5b-4c6d-8e7f-9a0b1c2d3e51';
const quotationId = '7c1e2d3f-4a5b-4c6d-8e7f-9a0b1c2d3e52';
const mailId = '7c1e2d3f-4a5b-4c6d-8e7f-9a0b1c2d3e53';
const order = { kind: 'sales-order', id: orderId, number: 'SO-00000021' };
const invoice = { kind: 'sales-invoice', id: invoiceId, number: 'SI-00000009' };
const quotation = {
  kind: 'sales-quotation',
  id: quotationId,
  number: 'SQ-00000014',
};
const entry = (
  record: { kind: string; id: string; number: string },
  at: string,
  key: string,
  params: Record<string, string>,
  severity = 'info',
) => ({
  id: `${record.kind}:${record.id}:file`,
  at,
  record,
  source: 'system',
  title: { key, params, text: `${record.number}` },
  refs: [],
  attachments: [],
  severity,
});
const file = {
  partner: {
    id: customerId,
    code: 'K-10002',
    name: 'Synthetic Bakery',
    roles: ['customer'],
  },
  figures: [
    {
      key: 'revenue',
      year: 2026,
      amounts: [{ amount: '12400.00', currency: 'EUR' }],
      history: [
        { month: '2026-01', count: 0 },
        {
          month: '2026-02',
          count: 2,
          amounts: [{ amount: '12400.00', currency: 'EUR' }],
        },
      ],
    },
    { key: 'revenue', year: 2025, amounts: [] },
    {
      key: 'open_items',
      count: 1,
      amounts: [{ amount: '1190.00', currency: 'EUR' }],
      overdue: 1,
    },
    {
      key: 'open_orders',
      count: 1,
      amounts: [{ amount: '2400.00', currency: 'EUR' }],
    },
  ],
  exceptions: [
    {
      severity: 'problem',
      record: invoice,
      title: {
        key: 'partner-file.invoice-overdue',
        params: {
          invoice: 'SI-00000009',
          due_date: '2026-12-01',
          remaining: '1190.00',
        },
        text: 'Invoice SI-00000009 was due on 2026-12-01',
      },
      next: {
        key: 'partner-file.next.remind-invoice',
        params: { invoice: 'SI-00000009' },
        text: 'Remind the customer of invoice SI-00000009.',
      },
      due: '2026-12-01',
    },
    {
      // A reason this Workspace does not know yet, whose text is only a key.
      severity: 'problem',
      record: order,
      title: {
        key: 'sales-order.reason.not-known-here',
        params: {},
        text: 'sales-order.reason.not-known-here',
      },
      due: '2026-12-20',
    },
    {
      severity: 'warning',
      record: { kind: 'mail', id: mailId },
      title: {
        key: 'partner-file.mail-unanswered',
        params: { subject: 'Delivery in January?', received: '2026-12-18' },
        text: 'Mail not answered yet: Delivery in January?',
      },
      next: {
        key: 'partner-file.next.answer-mail',
        params: {},
        text: 'Answer the mail.',
      },
    },
  ],
  entries: [
    entry(
      invoice,
      '2026-11-17T00:00:00Z',
      'partner-file.sales-invoice',
      {
        number: 'SI-00000009',
        state: 'overdue',
        due_date: '2026-12-01',
        total: '1190.00',
        currency: 'EUR',
      },
      'problem',
    ),
    entry(order, '2026-11-10T09:00:00Z', 'partner-file.sales-order', {
      number: 'SO-00000021',
      state: 'confirmed',
      total: '2400.00',
      currency: 'EUR',
    }),
  ],
  next_before: `2026-11-10T09:00:00Z|sales-order:${orderId}:file`,
  omitted: [
    {
      section: 'quotations',
      reason: 'denied',
      text: 'You may not read quotations, so they are left out.',
    },
  ],
};
const older = {
  ...file,
  entries: [
    entry(quotation, '2026-10-02T08:00:00Z', 'partner-file.sales-quotation', {
      number: 'SQ-00000014',
      state: 'accepted',
      total: '2400.00',
      currency: 'EUR',
    }),
  ],
  next_before: null,
};

async function serve(
  page: Page,
  baseURL: string | undefined,
  merges: object = {},
) {
  const reads: string[] = [];
  const unexpected = await openFixtureWorkspace(
    page,
    baseURL,
    ['master-data.partner.read', 'sales.order.read'],
    (route, url) => {
      if (route.request().method() !== 'GET') return undefined;
      if (url.pathname === `/v1/partners/${customerId}`)
        return route.fulfill({
          json: {
            ...file.partner,
            ...scope,
            schema_version: 1,
            revision: 2,
            ...merges,
          },
        });
      if (url.pathname === `/v1/workspace/partners/${customerId}/notes`)
        return route.fulfill({ json: { items: [] } });
      if (url.pathname !== `/v1/workspace/partners/${customerId}/file`)
        return undefined;
      reads.push(url.search);
      return route.fulfill({
        json: url.searchParams.get('before') ? older : file,
      });
    },
  );
  return { reads, unexpected };
}

test('fixture: the customer file shows figures, what to do first and the timeline', async ({
  page,
  baseURL,
}) => {
  const { reads, unexpected } = await serve(page, baseURL);
  await page.evaluate((target) => {
    history.pushState(null, '', target);
    dispatchEvent(new PopStateEvent('popstate'));
  }, `/partners/${customerId}/file?tenant=${scope.tenant_id}&organization=${scope.organization_id}`);
  const main = page.getByRole('main');
  await expect(
    main.getByRole('heading', { name: 'Synthetic Bakery', exact: true }),
  ).toBeVisible();

  await expect(main).toContainText('Customer file K-10002');
  const figures = main.getByRole('list', { name: 'Figures' });
  await expect(figures).toContainText('Revenue 2026');
  await expect(figures).toContainText('EUR 12,400.00');
  await expect(figures).toContainText('Open items (1)EUR 1,190.00');
  await expect(figures).toContainText('thereof overdue: 1');

  // A figure that knows how it developed opens its months; open items do not.
  await expect(figures.getByRole('button')).toHaveCount(1);
  const revenue = figures.getByRole('button', { name: 'Revenue 2026' });
  await revenue.click();
  await expect(revenue).toHaveAttribute('aria-expanded', 'true');
  const months = main.getByRole('region', {
    name: 'Revenue 2026 by month, net',
  });
  await expect(months.getByRole('listitem')).toHaveText([
    /Jan 26.*–/,
    /Feb 26.*EUR\s12,400$/,
  ]);
  expect(
    (await new AxeBuilder({ page }).include('main').analyze()).violations,
  ).toEqual([]);
  await revenue.click();
  await expect(months).toHaveCount(0);

  const todo = main.getByRole('region', { name: 'To do' });
  await expect(todo).toContainText(
    'Invoice SI-00000009 was due on Dec 1, 2026',
  );
  await expect(todo).toContainText(
    'Remind the customer of invoice SI-00000009.',
  );
  await expect(todo.getByRole('link', { name: 'SI-00000009' })).toBeVisible();
  // No entry shows a bare key; an unknown one asks to look at the record.
  await expect(todo).toContainText('Please look at the record');
  expect(await todo.innerText()).not.toMatch(
    /\b[a-z][a-z0-9-]*(?:\.[a-z0-9-]+){2,}\b/,
  );
  // The part the reader may not read is named, not hidden.
  await expect(todo).toContainText(
    'You may not read these, so they are left out: quotations.',
  );

  await expect(todo.getByRole('link', { name: 'Open mail' })).toHaveAttribute(
    'href',
    new RegExp(`^/documents/mail/${mailId}\\?`),
  );

  const timeline = main.getByRole('tabpanel');
  // The title opens the record; its number is not repeated, and a day-only
  // invoice shows no time of day.
  await expect(
    timeline.getByRole('link', { name: 'Invoice SI-00000009' }),
  ).toBeVisible();
  await expect(
    timeline.getByRole('link', { name: 'SI-00000009', exact: true }),
  ).toHaveCount(0);
  await expect(timeline.locator('time').first()).toHaveText('');
  await expect(timeline).toContainText('Overdue');
  await expect(timeline).toContainText('Order SO-00000021');
  await expect(timeline).not.toContainText('Quotation SQ-00000014');

  await main.getByRole('button', { name: 'Show older entries' }).click();
  await expect(timeline).toContainText('Quotation SQ-00000014');
  await expect(timeline).toContainText('Accepted');
  await expect(
    main.getByRole('button', { name: 'Show older entries' }),
  ).toHaveCount(0);
  expect(reads).toEqual([
    '?limit=30',
    `?limit=30&before=${encodeURIComponent(file.next_before)}`,
  ]);

  const audit = await new AxeBuilder({ page }).include('main').analyze();
  expect(audit.violations).toEqual([]);
  expect(unexpected).toEqual([]);
});

test('fixture: the customer page lists orders with their total and real status', async ({
  page,
  baseURL,
}) => {
  const saved = (suffix: string, status: string, more = {}) => ({
    kind: 'legacy',
    late: false,
    order_number: `SO-000000${suffix}`,
    order: {
      id: `7c1e2d3f-4a5b-4c6d-8e7f-9a0b1c2d3e${suffix}`,
      customer: {
        id: customerId,
        name: 'Synthetic Bakery',
        code: 'K-10002',
        profile: { currency: 'EUR' },
      },
      status,
      revision: 2,
      currency: 'EUR',
      total: '2400.00',
      line: {
        id: `7c1e2d3f-4a5b-4c6d-8e7f-9a0b1c2d4e${suffix}`,
        sku: 'OVEN-1',
        product_revision: 'A',
        pieces: '1',
        unit_price: '2400.00',
        unit: 'EA',
      },
      ...more,
    },
  });
  const { unexpected } = await serve(page, baseURL);
  await page.route('**/v1/sales/order-directory/combined?*', (route) =>
    route.fulfill({
      json: {
        items: [
          saved('21', 'confirmed'),
          saved('22', 'cancelled', {
            cancellation: {
              reason: 'Ordered twice',
              cancelled_at: '2026-12-11T14:20:00Z',
              cancelled_by: '77ced91e-b988-4121-a4ed-f77055df87f5',
            },
          }),
        ],
        next_after: null,
      },
    }),
  );
  await page.evaluate((target) => {
    history.pushState(null, '', target);
    dispatchEvent(new PopStateEvent('popstate'));
  }, `/partners/${customerId}?tenant=${scope.tenant_id}&organization=${scope.organization_id}`);
  await expect(
    page.locator('#partner-related').getByRole('listitem'),
  ).toHaveText([
    /SO-00000021\s*EUR\s2,400\.00\s*Confirmed/,
    /SO-00000022\s*EUR\s2,400\.00\s*Cancelled/,
  ]);
  expect(unexpected).toEqual([]);
});

test('fixture: a file that cannot be read keeps its heading', async ({
  page,
  baseURL,
}) => {
  await serve(page, baseURL);
  await page.route('**/v1/workspace/partners/*/file*', (route) =>
    route.fulfill({ status: 503, json: { status: 503 } }),
  );
  await page.evaluate((target) => {
    history.pushState(null, '', target);
    dispatchEvent(new PopStateEvent('popstate'));
  }, `/partners/${customerId}/file?tenant=${scope.tenant_id}&organization=${scope.organization_id}`);
  const main = page.getByRole('main');
  await expect(
    main.getByRole('button', { name: 'Read the file again' }),
  ).toBeVisible();
  await expect(main.getByRole('heading', { level: 1 })).toHaveText('File');
});

test('fixture: a merged partner says where its work goes on', async ({
  page,
  baseURL,
}) => {
  const successor = '7c1e2d3f-4a5b-4c6d-8e7f-9a0b1c2d3e99';
  await serve(page, baseURL, {
    merged_into: {
      id: successor,
      code: 'K-10001',
      name: 'Kept Bakery',
      at: '2026-12-20T09:00:00Z',
      by: successor,
    },
  });
  await page.evaluate((target) => {
    history.pushState(null, '', target);
    dispatchEvent(new PopStateEvent('popstate'));
  }, `/partners/${customerId}/file?tenant=${scope.tenant_id}&organization=${scope.organization_id}`);
  await expect(
    page.getByRole('heading', { name: 'Merged into Kept Bakery (K-10001)' }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Go to Kept Bakery' }),
  ).toHaveAttribute('href', new RegExp(`/partners/${successor}/file`));
});

test('fixture: the kept partner links to the records of its duplicates', async ({
  page,
  baseURL,
}) => {
  // As many as Master Data gives, with long names.
  const merged = Array.from({ length: 50 }, (_, index) => ({
    id: `7c1e2d3f-4a5b-4c6d-8e7f-9a0b1c2d3e${index + 10}`,
    code: `K-200${index + 10}`,
    name: `Synthetic Bakery ${'and Sons '.repeat(10)}${index + 10}`,
  }));
  await serve(page, baseURL, { merged });
  await page.evaluate((target) => {
    history.pushState(null, '', target);
    dispatchEvent(new PopStateEvent('popstate'));
  }, `/partners/${customerId}/file?tenant=${scope.tenant_id}&organization=${scope.organization_id}`);
  const links = page.getByRole('link', { name: /\(K-200\d\d\)$/ });
  await expect(links).toHaveCount(50);
  await expect(links.first()).toHaveAttribute(
    'href',
    new RegExp(`^/partners/${merged[0].id}/file\\?tenant=`),
  );
});
