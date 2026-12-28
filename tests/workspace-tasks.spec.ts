import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type Route } from '@playwright/test';
import { openFixtureWorkspace, scope } from './support/fixture';
import { openPersonalSettings } from './support/workspace-preferences';

// "My tasks" (core#826, registry-workspace-tasks-v1): work belongs to an
// area; a person only takes it over. Synthetic data only.
const orderId = '6d1f1d3e-4b8c-4f0a-9a51-2f6f1b0c0a21';
const invoiceId = '6d1f1d3e-4b8c-4f0a-9a51-2f6f1b0c0a22';
const quotationId = '6d1f1d3e-4b8c-4f0a-9a51-2f6f1b0c0a23';
const colleague = {
  id: '3f6c1a2b-7d8e-4f90-a1b2-c3d4e5f6a7b8',
  name: 'Alex Example',
  at: '2026-12-18T08:00:00Z',
};
const me = {
  id: 'b068aac8-d2e9-4eba-bd35-d0fbadc70d34',
  name: 'Sam Synthetic',
  at: '2026-12-18T09:00:00Z',
};
const blocked = {
  id: `sales-order-blocked:${orderId}`,
  kind: 'sales-order-blocked',
  record: { kind: 'sales-order', id: orderId, number: 'SO-00000012' },
  area: 'purchasing',
  title: {
    key: 'task.sales-order-blocked',
    params: { order: 'SO-00000012', customer: 'Synthetic Customer' },
    text: 'Order SO-00000012 is blocked',
  },
  detail: {
    key: 'sales-order.reason.missing-parts',
    params: { parts: '1' },
    text: '1 articles are neither in stock nor ordered',
  },
  due: '2020-01-05',
  severity: 'problem',
  derived_at: '2026-12-18T10:00:00Z',
};
const invoice = {
  id: `supplier-invoice-check:${invoiceId}`,
  kind: 'supplier-invoice-check',
  record: { kind: 'supplier-invoice', id: invoiceId, number: 'RE-1001' },
  area: 'purchasing',
  title: {
    key: 'task.supplier-invoice-check',
    params: { invoice: 'RE-1001', supplier: 'Synthetic Parts' },
    text: 'Check invoice RE-1001 from Synthetic Parts',
  },
  severity: 'info',
  derived_at: '2026-12-18T10:00:00Z',
};
// A step this UI has no words for shows the owner's English text.
const unknown = {
  id: `quotation-call-back:${quotationId}`,
  kind: 'quotation-call-back',
  record: { kind: 'sales-quotation', id: quotationId, number: 'SQ-00000003' },
  area: 'sales',
  title: { key: 'task.quotation-call-back', params: {}, text: 'Call back' },
  severity: 'info',
  derived_at: '2026-12-18T10:00:00Z',
};
const away = { absent: false, until: null };
// "Heute": the same items from one viewpoint, by business impact.
const today = (view: string) => ({
  view,
  default: 'management',
  views: ['management', 'purchasing'],
  items:
    view === 'management'
      ? [{ ...blocked, impact: 1000 }]
      : [
          { ...blocked, impact: 1000 },
          { ...invoice, impact: 350 },
        ],
  incomplete: view === 'purchasing' ? ['supplier-invoices'] : [],
});

async function serve(
  page: Page,
  baseURL: string | undefined,
  respond: (route: Route, url: URL) => Promise<void> | undefined,
) {
  return openFixtureWorkspace(
    page,
    baseURL,
    ['sales.order.read'],
    respond,
    [],
    { settings: {} },
  );
}

test('fixture: working alone, everything open is simply My tasks', async ({
  page,
  baseURL,
}) => {
  const unexpected = await serve(page, baseURL, (route, url) => {
    if (url.pathname === '/v1/workspace/tasks')
      return route.fulfill({
        json: {
          mine: [
            { ...blocked, shared: false },
            { ...invoice, shared: false },
            { ...unknown, shared: false },
          ],
          unowned: [],
          others: [],
          shared: false,
          me: away,
          incomplete: ['mail', 'mailboxes', 'article-duplicates'],
        },
      });
    if (url.pathname === '/v1/workspace/today')
      return route.fulfill({
        json: today(url.searchParams.get('view') ?? 'management'),
      });
    return undefined;
  });
  // Heute opens on the person's default viewpoint with the step to take.
  const heute = page.getByRole('region', { name: /^Today/ });
  await expect(
    heute.getByRole('link', {
      name: 'Open order file: Order SO-00000012 for Synthetic Customer is blocked',
    }),
  ).toBeVisible();
  await expect(heute.getByText(/RE-1001/)).toHaveCount(0);
  await heute.getByRole('button', { name: 'Purchasing' }).click();
  await expect(
    heute.getByRole('link', { name: /^Check invoice: Check invoice RE-1001/ }),
  ).toBeVisible();
  await expect(heute).toContainText('(supplier invoices)');
  const row = heute.getByRole('listitem').filter({ hasText: 'SO-00000012' });
  await expect(row).toContainText(
    'Order SO-00000012 for Synthetic Customer is blocked',
  );
  await expect(row).toContainText('1 article is neither in stock nor ordered.');
  await expect(row).toContainText('(overdue)');
  // One place per item: My tasks leaves out what Heute shows.
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { name: /My tasks/ })).toBeVisible();
  const mine = main
    .getByRole('region', { name: /My tasks/ })
    .getByRole('list')
    .first();
  await expect(mine.getByRole('link', { name: /SO-00000012/ })).toHaveCount(0);
  await expect(mine.getByRole('link', { name: /RE-1001/ })).toHaveCount(0);
  await expect(mine.getByRole('link', { name: /Call back/ })).toBeVisible();
  await expect(main).toContainText(
    'Not everything could be read (mail, mailboxes, duplicate articles); those tasks are missing here.',
  );
  // Alone in the area: nothing to take over, no absence.
  await expect(main.getByText('Open in my area')).toHaveCount(0);
  await expect(main.getByRole('button', { name: /Take over/ })).toHaveCount(0);
  await page.getByRole('button', { name: /Personal settings/ }).click();
  await expect(page.getByRole('button', { name: 'Away …' })).toHaveCount(0);
  await page.keyboard.press('Escape');

  const audit = await new AxeBuilder({ page }).include('main').analyze();
  expect(audit.violations).toEqual([]);

  // An order opens its file.
  await row.getByRole('link', { name: /^Open order file:/ }).click();
  await expect(page).toHaveURL(
    new RegExp(
      `/sales/orders/${orderId}/file\\?tenant=${scope.tenant_id}&organization=${scope.organization_id}$`,
    ),
  );
  expect(unexpected.filter((call) => !call.includes('/v1/sales/'))).toEqual([]);
});

test('fixture: in a shared area an item is taken over and the person can mark themselves away', async ({
  page,
  baseURL,
}) => {
  let taken = false;
  let absence: { absent: boolean; until: string | null } = away;
  const writes: string[] = [];
  const unexpected = await serve(page, baseURL, async (route, url) => {
    const method = route.request().method();
    // An absent person's take-overs are open in the area again.
    const mineNow = taken && !absence.absent;
    if (url.pathname === '/v1/workspace/tasks' && method === 'GET')
      return route.fulfill({
        json: {
          mine: mineNow
            ? [{ ...blocked, shared: true, taken_over_by: me }]
            : [],
          unowned: mineNow ? [] : [{ ...blocked, shared: true }],
          others: [{ ...invoice, shared: true, taken_over_by: colleague }],
          shared: true,
          me: absence,
          incomplete: [],
        },
      });
    if (url.pathname === '/v1/workspace/today')
      return route.fulfill({ json: today('management') });
    if (
      url.pathname ===
        `/v1/workspace/tasks/${encodeURIComponent(blocked.id)}/take-over` &&
      method === 'POST'
    ) {
      writes.push('take-over');
      taken = true;
      return route.fulfill({
        json: { ...blocked, shared: true, taken_over_by: me },
      });
    }
    if (url.pathname === '/v1/workspace/absence' && method === 'PUT') {
      const body = route.request().postDataJSON() as typeof absence;
      writes.push(JSON.stringify(body));
      absence = { absent: body.absent, until: body.until ?? null };
      return route.fulfill({ json: { ...absence, user_id: me.id } });
    }
    return undefined;
  });
  const main = page.getByRole('main');
  await expect(main.getByText('Nothing open for you right now.')).toBeVisible();
  const others = main.getByRole('button', { name: /With colleagues/ });
  await expect(others).toHaveAttribute('aria-expanded', 'false');
  await others.click();
  await expect(main).toContainText('Taken over by Alex Example');

  await main
    .getByRole('button', {
      name: 'Take over: Order SO-00000012 for Synthetic Customer is blocked',
    })
    .click();
  await expect(
    main.getByRole('button', {
      name: 'Give back to the area: Order SO-00000012 for Synthetic Customer is blocked',
    }),
  ).toBeVisible();
  await expect(main.getByText('Nothing open in your area.')).toBeVisible();
  expect(writes).toEqual(['take-over']);

  await openPersonalSettings(page);
  await page.getByRole('menuitem', { name: 'Away …' }).click();
  const dialog = page.getByRole('dialog', { name: 'Away' });
  await dialog.getByLabel('Last day away (optional)').fill('2099-01-15');
  await dialog.getByRole('button', { name: 'Mark as away' }).click();
  await expect(dialog).toHaveCount(0);
  expect(writes[1]).toBe('{"absent":true,"until":"2099-01-15"}');
  await expect(main).toContainText('You are marked away until Jan 15, 2099.');
  await expect(
    main.getByRole('button', { name: /^Take over: Order SO-00000012/ }),
  ).toBeVisible();

  const audit = await new AxeBuilder({ page }).include('main').analyze();
  expect(audit.violations).toEqual([]);
  expect(unexpected).toEqual([]);
});

test('fixture: a mail to the assistant opens as the person’s request and is marked done', async ({
  page,
  baseURL,
}) => {
  const requestId = '6d1f1d3e-4b8c-4f0a-9a51-2f6f1b0c0a31';
  const mailed = {
    id: requestId,
    received_at: '2026-12-21T07:42:00Z',
    from: 'boss@example.test',
    subject: 'Quotation like SQ-12',
    state: 'accepted',
    reason: null,
    user_id: me.id,
    user_name: me.name,
    reply: 'sent',
    attachments: [],
    done_at: null as string | null,
    text: 'Quotation like SQ-12\n\nAs last time, please.',
    attachments_text: [],
  };
  const unexpected = await serve(page, baseURL, (route, url) => {
    if (url.pathname === '/v1/workspace/tasks')
      return route.fulfill({
        json: {
          mine: [
            {
              id: `assistant-request:${requestId}`,
              kind: 'assistant-request',
              record: { kind: 'assistant-request', id: requestId },
              area: 'personal',
              title: {
                key: 'task.assistant-request',
                params: { subject: mailed.subject },
                text: `Your mail to the assistant: ${mailed.subject}`,
              },
              severity: 'info',
              derived_at: '2026-12-21T08:00:00Z',
              shared: false,
            },
          ],
          unowned: [],
          others: [],
          shared: false,
          me: away,
          incomplete: [],
        },
      });
    if (url.pathname === '/v1/workspace/today')
      return route.fulfill({
        json: { ...today('management'), items: [], incomplete: [] },
      });
    if (url.pathname === `/v1/documents/assistant/requests/${requestId}`)
      return route.fulfill({ json: mailed });
    if (
      url.pathname === `/v1/documents/assistant/requests/${requestId}/done` &&
      route.request().method() === 'POST'
    ) {
      mailed.done_at = '2026-12-21T08:05:00Z';
      return route.fulfill({ status: 204 });
    }
    return undefined;
  });
  const main = page.getByRole('main');
  await main
    .getByRole('link', { name: /Your mail to the assistant: Quotation/ })
    .click();
  await expect(page).toHaveURL(new RegExp(`/assistant/requests/${requestId}`));
  await expect(main).toContainText('As last time, please.');
  await expect(main).toContainText('boss@example.test');
  await main.getByRole('button', { name: 'Done' }).click();
  await expect(main).toContainText('Done on');
  await expect(main.getByRole('button', { name: 'Done' })).toHaveCount(0);
  expect(unexpected).toEqual([]);
});

test('fixture: a due reminder opens the customer and is done with one click', async ({
  page,
  baseURL,
}) => {
  const noteId = '7c1e2d3f-4a5b-4c6d-8e7f-9a0b1c2d3e70';
  const reminder = {
    id: `note-reminder:${noteId}`,
    kind: 'note-reminder',
    record: { kind: 'partner-note', id: noteId },
    area: 'personal',
    title: {
      key: 'task.note-reminder',
      params: { partner: 'Synthetic Bakery', note: 'Ask about the budget' },
      text: 'Synthetic Bakery: Ask about the budget',
    },
    refs: [{ kind: 'partner', id: orderId }],
    due: '2020-01-05',
    severity: 'info',
    derived_at: '2026-12-18T10:00:00Z',
  };
  let done = false;
  const unexpected = await serve(page, baseURL, (route, url) => {
    const items = done ? [] : [reminder];
    if (url.pathname === '/v1/workspace/tasks')
      return route.fulfill({
        json: {
          mine: items.map((item) => ({ ...item, shared: false })),
          unowned: [],
          others: [],
          shared: false,
          me: away,
          incomplete: [],
        },
      });
    if (url.pathname === '/v1/workspace/today')
      return route.fulfill({
        json: {
          ...today('management'),
          items: items.map((item) => ({ ...item, impact: 410 })),
        },
      });
    if (url.pathname === `/v1/workspace/notes/${noteId}/done`) {
      done = true;
      return route.fulfill({
        json: {
          id: noteId,
          text: 'Ask about the budget',
          at: '2020-01-01T09:00:00Z',
          remind_on: null,
          person: { id: orderId, name: null },
        },
      });
    }
    return undefined;
  });
  const row = page.getByRole('region', { name: /^Today/ });
  await expect(row.getByRole('link', { name: /^Open file/ })).toHaveAttribute(
    'href',
    new RegExp(`^/partners/${orderId}/file\\?`),
  );
  await row.getByRole('button', { name: /^Done/ }).click();
  await expect(row.getByText('Ask about the budget')).toHaveCount(0);
  expect(done).toBe(true);
  expect(unexpected).toEqual([]);
});
