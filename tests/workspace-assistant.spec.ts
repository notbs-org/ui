import { createHash } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import {
  expect,
  test,
  type Locator,
  type Page,
  type Route,
} from '@playwright/test';
import { articleAnswer } from './fixtures/assistant-evidence.mjs';
import { connectStockReader } from './support/stock-threshold-signin';
import {
  choosePreference,
  chooseScope,
  closeDrawer,
  setWorkspaceLanguage,
} from './support/workspace-preferences';
import {
  assistantSheet,
  openWorkspaceSearch,
  workspaceSearchDialog,
} from './support/workspace-search';

const tenant = 'ddcae139-c1e8-47d2-8b48-349cb6f30ce5';
const organization = '3e793fb5-75a7-45f6-8f66-45a58fcec674';
const other = '50c1473d-dfcc-4285-9f93-5d4637b06ca5';
const goal = '/v1/workspace/goals';
const token = 'synthetic-assistant-reader';
const motor = {
  id: '242a290f-4bbc-438e-aefe-e3697a8bcd16',
  sku: 'FIX-MOTOR',
  name: 'Synthetic motor',
};
const answer = articleAnswer('motor', [motor]);

async function open(page: Page, extra: string[] = []) {
  await page.route('**/v1/session', (route) =>
    route.fulfill({
      json: {
        actor_id: '77ced91e-b988-4121-a4ed-f77055df87f5',
        grants: [
          {
            tenant_id: tenant,
            organization_id: organization,
            permissions: ['master-data.article.read', ...extra],
          },
          {
            tenant_id: other,
            organization_id: organization,
            tenant_name: 'Other company',
            organization_name: 'Service',
            permissions: ['master-data.article.read'],
          },
        ],
      },
    }),
  );
  await connectStockReader(page, token, {
    workspaceAssistant: true,
  });
  return { prompt: await openWorkspaceSearch(page), panel: conversation(page) };
}

function conversation(page: Page) {
  return assistantSheet(page).getByRole('region', {
    name: /^(Workspace conversation|Arbeitsbereich-Konversation)$/,
  });
}

// A question (ending in "?") goes to the assistant on Enter.
async function ask(prompt: Locator, text: string) {
  await prompt.fill(text);
  await prompt.press('Enter');
}

async function intercept(page: Page, reply: (route: Route) => Promise<void>) {
  await page.route(`**${goal}`, (route) => {
    const request = route.request();
    const headers = request.headers();
    if (request.method() === 'HEAD') {
      expect(request.postData()).toBeNull();
      expect(headers['authorization']).toBeUndefined();
      expect(headers['x-nabs-tenant']).toBeUndefined();
      expect(headers['x-nabs-organization']).toBeUndefined();
      expect(headers['cookie']).toBeUndefined();
      return route.fulfill({
        status: 204,
        headers: { 'X-Nabs-Workspace-Assistant-Contract': 'assistant-v1' },
      });
    }
    expect(request.method()).toBe('POST');
    expect(headers['authorization']).toBe(`Bearer ${token}`);
    expect(headers['x-nabs-tenant']).toBe(tenant);
    expect(headers['x-nabs-organization']).toBe(organization);
    return reply(route);
  });
}

test('fixture: receipt guidance cites only the installed handbook without sending the question', async ({
  page,
}) => {
  const version = '2026.12.16.36';
  const site = 'https://notbs.org';
  const path = `/docs/${version}/goods-receipt/#open-quantity`;
  const heading = 'Check an outstanding delivery';
  await page.route('**/release.json', (route) =>
    route.fulfill({ json: { release: version } }),
  );
  let requests = 0;
  await page.route(`${site}/**`, (route) => {
    const request = route.request();
    expect(request.url()).toBe(`${site}/docs/help/${version}/en.json`);
    expect(request.postData()).toBeNull();
    for (const header of [
      'authorization',
      'referer',
      'cookie',
      'x-nabs-tenant',
      'x-nabs-organization',
    ])
      expect(request.headers()[header]).toBeUndefined();
    requests++;
    return route.fulfill({
      headers: { 'Access-Control-Allow-Origin': '*' },
      json: {
        version: requests === 1 ? version : '2026.12.16.35',
        locale: 'en',
        sections: {
          'inventory.goods-receipt.open': {
            heading,
            path,
            text: 'Read Open on the line.',
            audience: 'user',
          },
        },
      },
    });
  });
  const { prompt, panel } = await open(page, [
    'procurement.purchase-order.read',
    'inventory.reservation.read',
  ]);
  await ask(prompt, 'How do I check the open quantity on a goods receipt?');
  await expect(
    panel.getByRole('link', { name: `${heading} · ${version}` }),
  ).toHaveAttribute('href', site + path);
  await ask(prompt, 'How do I see the remaining quantity on a goods receipt?');
  await expect(
    panel.getByRole('link', { name: 'Choose a handbook release' }),
  ).toHaveAttribute('href', site + '/docs/');
  await expect(panel.getByText('Read Open on the line.')).toHaveCount(1);
});

test('fixture: Ctrl+Enter in the central search asks the assistant directly', async ({
  page,
}) => {
  const asked: string[] = [];
  await intercept(page, (route) => {
    asked.push((route.request().postDataJSON() as { text: string }).text);
    return route.fulfill({ json: answer });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  const { prompt, panel } = await open(page);
  await prompt.fill('motor');
  await prompt.press('Control+Enter');
  await expect(panel.getByText(answer.answer, { exact: true })).toBeVisible();
  expect(asked).toEqual(['motor']);
});

test('fixture: a question about low stock goes to the assistant', async ({
  page,
}) => {
  const asked: string[] = [];
  await intercept(page, (route) => {
    asked.push((route.request().postDataJSON() as { text: string }).text);
    return route.fulfill({ json: answer });
  });
  const { prompt, panel } = await open(page);
  const question = 'Which items have fewer than 10 pieces available?';
  await ask(prompt, question);
  await expect(panel.getByText(answer.answer, { exact: true })).toBeVisible();
  expect(asked).toEqual([question]);
});

test('fixture: a question in the central search opens scoped owner evidence by keyboard', async ({
  page,
}, testInfo) => {
  const methods: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === goal)
      methods.push(request.method());
  });
  const example = 'Which articles have motor in their description?';
  await intercept(page, (route) => {
    expect(route.request().postDataJSON()).toEqual({
      text: example,
      mode: 'assistant_v1',
      allow_model: true,
      session_id: expect.stringMatching(/^[0-9a-f-]{36}$/) as unknown,
    });
    return route.fulfill({ json: answer });
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  const { prompt, panel } = await open(page);
  await prompt.fill(example);
  await expect(
    page.getByRole('option', { name: `Ask the assistant: “${example}”` }),
  ).toBeVisible();
  expect(methods).toEqual([]);
  await prompt.press('Enter');
  const evidence = panel.getByRole('link', {
    name: 'FIX-MOTOR — Synthetic motor',
  });
  const href = `/products/${motor.id}?tenant=${tenant}&organization=${organization}`;
  await expect(evidence).toHaveAttribute('href', href);
  await expect(evidence).toBeInViewport();
  await expect(panel.getByText(answer.answer, { exact: true })).toBeVisible();
  await expect(prompt).toHaveValue('');
  expect(methods).toEqual(['HEAD', 'POST']);
  const violations = await new AxeBuilder({ page })
    .include('.assistant-sheet')
    .analyze();
  expect(violations.violations).toEqual([]);

  // Escape closes the assistant; the conversation stays for later.
  await prompt.press('Escape');
  await expect(assistantSheet(page)).toBeHidden();
  await expect(workspaceSearchDialog(page)).toBeHidden();

  await page.setViewportSize({ width: 360, height: 800 });
  await choosePreference(page, /^Theme/, 'Dark theme');
  await closeDrawer(page);
  await setWorkspaceLanguage(page, 'de');
  const germanPrompt = await openWorkspaceSearch(page);
  await ask(germanPrompt, example);
  // The conversation may still hold the first answer; check the new one.
  await expect(evidence.last()).toBeInViewport();
  expect(
    await page.locator('body').evaluate((body) => body.scrollWidth),
  ).toBeLessThanOrEqual(360);
  await assistantSheet(page)
    .getByRole('button', { name: 'Konversation leeren' })
    .press('Enter');
  await expect(germanPrompt).toBeFocused();
  await expect(germanPrompt).toHaveValue('');
  await expect(evidence).toHaveCount(0);
});

test('fixture: missing wiring, denial, disabled, unavailable, budget and invalid evidence remain distinct', async ({
  page,
}) => {
  let posts = 0;
  const question = 'Which motor is recorded?';
  const { prompt, panel } = await open(page);
  await page.route(`**${goal}`, (route) => {
    expect(route.request().method()).toBe('HEAD');
    return route.fulfill({
      status: 204,
      headers: { 'X-Nabs-Workspace-Intent-Contract': 'read-v1' },
    });
  });
  await ask(prompt, question);
  const status = panel.getByRole('status');
  await expect(status).toHaveText(
    'The assistant is not set up here. Your administrator can set it up.',
  );
  const turns = panel.getByRole('heading', { name: question, exact: true });
  await expect(turns).toHaveCount(1);
  await intercept(page, (route) => {
    const response = [
      { status: 403 },
      { json: { kind: 'clarification', reason: 'model_disabled' } },
      { json: { kind: 'clarification', reason: 'model_unavailable' } },
      { json: { kind: 'clarification', reason: 'model_budget' } },
      {
        json: {
          ...answer,
          steps: [{ ...answer.steps[0], evidence: 'https://example.invalid' }],
        },
      },
      {
        json: {
          ...answer,
          steps: [
            {
              ...answer.steps[0],
              data: { matches: [{ ...motor, tenant_id: other }] },
            },
          ],
        },
      },
      { json: { ...answer, answer: null, grounding: 'withheld' } },
    ][posts++];
    return route.fulfill(response);
  });
  const notices = [
    /Access was refused/,
    'No AI model is switched on here. Your administrator can switch one on.',
    'The assistant cannot be reached right now. Please ask again later.',
    'The AI budget for this month is used up. Questions about one record still work.',
  ];
  for (const [index, text] of notices.entries()) {
    // Consecutive identical notices must not let the next request start early.
    const answered = page.waitForResponse(
      (response) =>
        response.url().endsWith(goal) && response.request().method() === 'POST',
    );
    await ask(prompt, question);
    await answered;
    await expect(turns).toHaveCount(index + 2);
    await expect(status).toHaveText(text);
    await expect(panel.getByRole('link', { name: /FIX-MOTOR/ })).toHaveCount(0);
  }
  // A read this page cannot show leaves the answer readable, without a link.
  for (const shown of [1, 2]) {
    await ask(prompt, question);
    await expect(panel.getByText(answer.answer, { exact: true })).toHaveCount(
      shown,
    );
    await expect(panel.getByRole('link', { name: /FIX-MOTOR/ })).toHaveCount(0);
  }
  await ask(prompt, question);
  await expect(panel.getByText(/No answer could be confirmed/)).toBeVisible();
  await expect(panel.getByRole('link', { name: /FIX-MOTOR/ })).toBeVisible();
  await expect(panel.getByText(answer.answer, { exact: true })).toHaveCount(2);
  expect(posts).toBe(7);
});

test('fixture: without a model every fixed command sentence is offered', async ({
  page,
}) => {
  const forms = [
    'Quotation customer Example Ltd: 2× NM-1000',
    'Order from quotation SQ-00000012',
    'Order missing parts for order 42',
    'Goods receipt PO-00000007',
    'Ship order 42',
  ];
  const { prompt, panel } = await open(page);
  await intercept(page, (route) =>
    route.fulfill({
      json: {
        kind: 'clarification',
        reason: 'model_disabled',
        examples: forms,
      },
    }),
  );
  await ask(prompt, 'Please prepare an offer for two machines?');
  await expect(panel.getByText('You can ask or say instead:')).toBeVisible();
  for (const form of forms)
    await expect(panel.getByRole('button', { name: form })).toBeVisible();
  await panel.getByRole('button', { name: 'Ship order 42' }).click();
  await expect(prompt).toHaveValue('Ship order 42');
});

test('fixture: a command naming a record by its number goes to the assistant, an article to the search', async ({
  page,
}) => {
  await intercept(page, (route) => route.fulfill({ json: answer }));
  const { panel } = await open(page);
  for (const command of [
    'Ship order 42',
    'Wandle Angebot 12 in einen Auftrag um',
    'Create a quotation for K-10001: 5 x NM-1000',
    'Neuer Kunde Muster GmbH, Weg 1, 12345 Berlin, Anna Muster',
  ]) {
    await ask(await openWorkspaceSearch(page), command);
    await expect(panel.getByRole('heading', { name: command })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
  }
  await ask(await openWorkspaceSearch(page), 'Montageplatte 200 mm');
  await expect(page).toHaveURL(/\/search\/results/);
});

test('fixture: cancel keeps the question retryable and a company switch starts empty', async ({
  page,
}) => {
  let release = () => {};
  await intercept(page, async (route) => {
    await new Promise<void>((resolve) => {
      release = resolve;
    });
    // The browser may have already aborted the request.
    await route.fulfill({ json: answer }).catch(() => undefined);
  });
  const { prompt, panel } = await open(page);
  const status = panel.getByRole('status');
  const sent = page.waitForRequest(
    (request) =>
      new URL(request.url()).pathname === goal && request.method() === 'POST',
  );
  await ask(prompt, 'Which articles have motor in their description?');
  await sent;
  await expect(status).toHaveText(/Looking for an answer/);
  await panel.getByRole('button', { name: 'Cancel question' }).press('Enter');
  await expect(status).toHaveText('Question cancelled.');
  await expect(prompt).toBeFocused();
  release();
  await expect(panel.getByRole('link', { name: /FIX-MOTOR/ })).toHaveCount(0);

  await prompt.press('Escape');
  await expect(assistantSheet(page)).toBeHidden();
  await chooseScope(page, { label: 'Other company / Service' });
  await openWorkspaceSearch(page);
  await expect(prompt).toHaveValue('');
  await expect(panel).toBeHidden();
  await expect(panel.getByRole('link', { name: /FIX-MOTOR/ })).toHaveCount(0);
});

test('fixture: Enter asks the assistant when the search finds nothing, and searches when it finds an article', async ({
  page,
}) => {
  await intercept(page, (route) => route.fulfill({ json: answer }));
  await page.route('**/v1/articles:catalog', (route) => {
    const { query } = route.request().postDataJSON() as { query?: string };
    return route.fulfill({
      json: {
        items:
          query === 'Synthetic motor'
            ? [
                {
                  ...motor,
                  revision: 1,
                  management: { lifecycle: 'active', preferred: false },
                },
              ]
            : [],
        next_after: null,
        truncated: false,
      },
    });
  });
  const { prompt, panel } = await open(page);
  await ask(prompt, 'Overdue invoices');
  await expect(
    panel.getByRole('heading', { name: 'Overdue invoices' }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await ask(await openWorkspaceSearch(page), 'Synthetic motor');
  await expect(page).toHaveURL(/\/search\/results/);
});

test('fixture: streamed steps show while it works and a result table follows', async ({
  page,
}) => {
  const bodies: Record<string, unknown>[] = [];
  // Created up front: the panel can show progress before the handler runs.
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  await intercept(page, async (route) => {
    const request = route.request();
    expect(request.headers()['accept']).toContain('text/event-stream');
    bodies.push(request.postDataJSON() as Record<string, unknown>);
    const event = (name: string, value: unknown) =>
      `event: ${name}\ndata: ${JSON.stringify(value)}\n\n`;
    const steps = [
      event('step', { id: '1', kind: 'search_articles', state: 'running' }),
      event('step', {
        id: '1',
        kind: 'search_articles',
        count: 1,
        state: 'done',
      }),
      event('step', { id: '2', kind: 'read_stock', state: 'running' }),
      event('step', { id: '2', kind: 'read_stock', state: 'done' }),
      event('step', { id: '3', kind: 'read_orders', state: 'running' }),
    ];
    if (bodies.length === 1) await released;
    await route.fulfill({
      headers: { 'Content-Type': 'text/event-stream' },
      body:
        steps.join('') +
        event('result', {
          ...answer,
          answer: 'FIX-MOTOR has 4 available.',
          result: {
            kind: 'article_stock',
            columns: [
              { key: 'sku', label: 'Article number', type: 'id' },
              { key: 'available', label: 'Available', type: 'quantity' },
              { key: 'price', label: 'Price', type: 'money' },
            ],
            rows: [
              {
                sku: 'FIX-MOTOR',
                available: { value: '4', unit: 'EA' },
                price: { amount: '12.5', currency: 'EUR' },
              },
              { sku: 'FIX-OTHER' },
            ],
            total: 7,
            query: { tool: 'article_stock', arguments: {} },
          },
        }),
    });
  });
  const { prompt, panel } = await open(page);
  await ask(prompt, 'How much motor stock do we have?');
  await expect(panel.getByText('Working on your question')).toBeVisible();
  release();
  const table = panel.getByRole('table', { name: 'Result with 2 rows' });
  await expect(table.getByRole('columnheader')).toHaveText(
    ['Article number', 'Available', 'Price'],
    { useInnerText: true },
  );
  const rows = table.locator('tbody tr');
  await expect(rows.first().getByRole('cell')).toHaveText([
    'FIX-MOTOR',
    '4\u00a0EA',
    'EUR\u00a012.50',
  ]);
  await expect(rows.last().getByRole('cell')).toHaveText(['FIX-OTHER', '', '']);
  // The sheet is narrow: the table sorts from its list.
  const order = panel.getByRole('combobox', { name: /Result with 2 rows/ });
  await order.selectOption({ label: 'Article number · Descending' });
  await expect(rows.first()).toContainText('FIX-OTHER');
  await order.selectOption({ label: 'Price · Ascending' });
  await expect(rows.last()).toContainText('FIX-OTHER');
  await expect(panel.getByText('Showing 2 of 7.')).toBeVisible();
  await expect(panel.getByText('Working on your question')).toHaveCount(0);
  const taken = panel.getByRole('button', { name: 'Steps taken (2)' });
  await expect(taken).toHaveAttribute('aria-expanded', 'false');
  await taken.press('Enter');
  await expect(taken).toHaveAttribute('aria-expanded', 'true');
  await expect(panel.getByText('Articles searched: 1 found')).toBeVisible();
  await expect(panel.getByText('Stock checked')).toBeVisible();

  await prompt.fill('And which');
  await prompt.press('Shift+Enter');
  await expect(prompt).toHaveValue('And which\n');
  expect(bodies).toHaveLength(1);
  await prompt.pressSequentially('of them is cheapest?');
  await assistantSheet(page)
    .getByRole('button', { name: 'Send', exact: true })
    .click();
  await expect(panel.getByRole('table')).toHaveCount(2);
  await expect(prompt).toBeFocused();
  await page.setViewportSize({ width: 360, height: 800 });
  const sort = panel.getByRole('combobox', { name: /Result with 2 rows/ });
  await expect(sort).toHaveCount(2);
  await sort.last().selectOption({ label: 'Article number · Descending' });
  await expect(rows.first()).toContainText('FIX-MOTOR');
  await expect(
    panel.getByRole('table').last().locator('tbody tr').first(),
  ).toContainText('FIX-OTHER');
  expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  expect(bodies[1]['text']).toBe('And which of them is cheapest?');
  expect(bodies[0]['session_id']).toMatch(/^[0-9a-f-]{36}$/);
  expect(bodies[1]['session_id']).toBe(bodies[0]['session_id']);
});

test('fixture: an empty search says so once, in the language the app sends', async ({
  page,
}) => {
  const languages: (string | undefined)[] = [];
  await intercept(page, (route) => {
    const language = route.request().headers()['accept-language'];
    languages.push(language);
    const german = language === 'de';
    return route.fulfill({
      json: {
        kind: 'assistant_answer',
        source: 'deterministic',
        grounding: 'verified',
        answer: german
          ? 'Keine Artikel zu „antriebe“ gefunden. Gesucht wurde in Artikelnummern und Bezeichnungen.'
          : 'No articles found for “antriebe”. Article numbers and names were searched.',
        steps: [
          {
            step: 1,
            tool: 'article_search',
            arguments: { query: 'antriebe' },
            evidence: '/v1/articles:search',
            outcome: 'no_match',
            data: null,
            data_truncated: false,
          },
        ],
      },
    });
  });
  const { prompt, panel } = await open(page);
  await ask(prompt, 'antriebe?');
  await expect(
    panel.getByText(/No articles found for “antriebe”/),
  ).toBeVisible();
  await expect(panel.getByText('No matching entries found.')).toHaveCount(0);

  await prompt.press('Escape');
  await expect(prompt).toHaveCount(0);
  await setWorkspaceLanguage(page, 'de');
  const germanPrompt = await openWorkspaceSearch(page);
  await ask(germanPrompt, 'antriebe?');
  await expect(panel.getByText(/Keine Artikel zu „antriebe“/)).toBeVisible();
  await expect(
    panel.getByText('Keine passenden Einträge gefunden.'),
  ).toHaveCount(0);
  expect(languages).toEqual(['en', 'de']);
});

test('fixture: a model answer from the typed article search is shown', async ({
  page,
}) => {
  // The step shape of core tests/integration/workspace_intent.py (#819).
  await intercept(page, (route) =>
    route.fulfill({
      json: {
        kind: 'assistant_answer',
        source: 'model',
        grounding: 'verified',
        answer: 'NM-1000 is Synthetic motor.',
        steps: [
          {
            step: 1,
            tool: 'article_search',
            arguments: { text: 'Synthetic motor' },
            evidence: 'master-data article_search',
            outcome: 'found',
            data_truncated: false,
            data: {
              kind: 'article',
              columns: [{ key: 'sku', label: 'SKU', type: 'text' }],
              rows: [{ sku: 'NM-1000' }],
              total: 1,
              query: {
                service: 'master-data',
                tool: 'article_search',
                arguments: { text: 'Synthetic motor' },
              },
            },
          },
        ],
      },
    }),
  );
  const { prompt, panel } = await open(page);
  await ask(prompt, 'Which parts correspond to Synthetic motor?');
  await expect(
    panel.getByText('NM-1000 is Synthetic motor.', { exact: true }),
  ).toBeVisible();
  await expect(
    panel.getByText('The assistant gave no usable answer. Please ask again.'),
  ).toHaveCount(0);
});

test('fixture: a service case and its product open from the answer and its table', async ({
  page,
}) => {
  const unit = '018f0000-0000-7000-8000-000000000077';
  await intercept(page, (route) =>
    route.fulfill({
      json: {
        ...answer,
        answer:
          'PS-7 has a leak (SF-00000003). XSF-00000003 and SF-3 are no numbers.',
        result: {
          kind: 'service_case',
          columns: [
            { key: 'number', label: 'Service case', type: 'text' },
            { key: 'kind', label: 'Kind', type: 'text' },
            { key: 'state', label: 'Status', type: 'text' },
            { key: 'serial_number', label: 'Serial number', type: 'text' },
            { key: 'instance_id', label: 'Instance ID', type: 'id' },
          ],
          rows: [
            {
              number: 'SF-00000003',
              kind: 'commissioning',
              state: 'in work',
              serial_number: 'PS-7',
              instance_id: unit,
            },
          ],
          total: 1,
          query: { tool: 'service_cases', arguments: {} },
        },
      },
    }),
  );
  const { prompt, panel } = await open(page);
  await ask(prompt, 'Which machines leak?');
  const scope = `?tenant=${tenant}&organization=${organization}`;
  const text = panel.locator('p.answer');
  await expect(text.getByRole('link')).toHaveText(['PS-7', 'SF-00000003']);
  const table = panel.getByRole('table', { name: 'Result with one row' });
  for (const place of [text, table]) {
    await expect(
      place.getByRole('link', { name: 'SF-00000003' }),
    ).toHaveAttribute('href', `/service-cases/SF-00000003${scope}`);
    await expect(place.getByRole('link', { name: 'PS-7' })).toHaveAttribute(
      'href',
      `/delivered-units/${unit}${scope}`,
    );
  }
  await expect(table).toContainText('Commissioning');
  await expect(table).toContainText('In work');
});

test('fixture: a result with more rows links to its full list', async ({
  page,
}) => {
  const rows = Array.from({ length: 3 }, (_, index) => ({
    quotation_number: `SQ-0000003${7 - index}`,
    customer: 'Synthetic customer',
    total: { amount: '1250.00', currency: 'EUR' },
  }));
  const result = (kind: string, total: number) => ({
    kind,
    columns: [
      { key: 'quotation_number', label: 'Quotation', type: 'text' },
      { key: 'customer', label: 'Customer', type: 'text' },
      { key: 'total', label: 'Net total', type: 'money' },
    ],
    rows,
    total,
    query: { service: 'sales', tool: 'open_quotations', arguments: {} },
  });
  const replies = [
    // The answer names more than the table leaves out.
    {
      answer: 'Open sales quotations: 3. Newest: SQ-00000037; and 2 more.',
      result: result('quotation', 3),
    },
    { answer: 'Open sales quotations: 37.', result: result('quotation', 37) },
    // A kind without a list gets no link.
    { answer: 'Open sales quotations: 37.', result: result('offer', 37) },
    // Findings are listed at their bill of materials, not among the articles.
    {
      answer: '114 findings, 31 of them errors.',
      result: {
        ...result('article', 114),
        query: {
          service: 'manufacturing',
          tool: 'bom_plausibility',
          arguments: { sku: 'NM-PACKER', revision: 'draft' },
        },
      },
    },
  ];
  await intercept(page, (route) =>
    route.fulfill({
      json: {
        kind: 'assistant_answer',
        source: 'deterministic',
        grounding: 'verified',
        steps: [
          {
            step: 1,
            tool: 'open_quotations',
            arguments: {},
            evidence: 'sales open_quotations',
            outcome: 'found',
            data_truncated: false,
            data: null,
          },
        ],
        ...replies.shift(),
      },
    }),
  );
  const { prompt, panel } = await open(page, ['sales.quotation.read']);
  const href = `/sales/quotations?tenant=${tenant}&organization=${organization}`;
  await ask(prompt, 'Are there open quotations?');
  await expect(
    panel.getByRole('link', { name: 'Show 2 more' }),
  ).toHaveAttribute('href', href);
  await ask(prompt, 'Are there open quotations?');
  await expect(
    panel.getByRole('link', { name: 'Show 34 more' }),
  ).toHaveAttribute('href', href);
  await ask(prompt, 'Are there open quotations?');
  await expect(panel.getByRole('table')).toHaveCount(3);
  await expect(
    panel.getByRole('link', { name: /^Show \d+ more$/ }),
  ).toHaveCount(2);
  await ask(prompt, 'Is NM-PACKER plausible?');
  await expect(
    panel.getByRole('link', { name: 'Show 111 more' }),
  ).toHaveAttribute(
    'href',
    `/manufacturing/boms/NM-PACKER/draft?tenant=${tenant}&organization=${organization}&view=analysis`,
  );
});

// Invoice answers (core#847): sources open the invoice pages, export paths
// become downloads with the person's credentials, a missing export opens
// the export form for the period.
const invoiceIds = [
  '6d0f8f0a-1c2b-4a3d-8e4f-5a6b7c8d9e01',
  '6d0f8f0a-1c2b-4a3d-8e4f-5a6b7c8d9e02',
];
const exportId = '6d0f8f0a-1c2b-4a3d-8e4f-5a6b7c8d9e03';
const invoiceAnswers = {
  overdue: {
    kind: 'assistant_answer',
    source: 'deterministic',
    grounding: 'verified',
    answer: '1 customer invoice is overdue, 1 supplier invoice is due soon.',
    steps: [
      {
        step: 1,
        tool: 'overdue_items',
        arguments: {},
        evidence: 'registry overdue_items',
        outcome: 'found',
        data_truncated: false,
        data: null,
      },
    ],
    sources: [
      {
        service: 'sales',
        resource: 'invoice',
        id: invoiceIds[0],
        label: 'INV-00000011',
        api: `/v1/sales/invoices/${invoiceIds[0]}`,
      },
      {
        service: 'procurement',
        resource: 'supplier_invoice',
        id: invoiceIds[1],
        label: 'ER-2026-0042',
        api: `/v1/procurement/supplier-invoices/${invoiceIds[1]}`,
        ui: null,
      },
    ],
    result: {
      kind: 'open_item',
      columns: [
        { key: 'kind', label: 'Kind', type: 'text' },
        { key: 'invoice_number', label: 'Invoice', type: 'text' },
        { key: 'partner', label: 'Partner', type: 'text' },
        { key: 'open_amount', label: 'Open amount', type: 'money' },
        { key: 'due_date', label: 'Due date', type: 'date' },
        { key: 'days_overdue', label: 'Days overdue', type: 'number' },
        { key: 'status', label: 'Status', type: 'text' },
      ],
      rows: [
        {
          kind: 'customer_invoice',
          invoice_number: 'INV-00000011',
          partner: 'Beta Werkzeugbau GmbH',
          open_amount: { amount: '300.00', currency: 'EUR' },
          due_date: '2026-10-10',
          days_overdue: 69,
          status: 'overdue',
        },
        {
          kind: 'supplier_invoice',
          invoice_number: 'ER-2026-0042',
          partner: 'Gamma Metall AG',
          open_amount: { amount: '1250.00', currency: 'EUR' },
          due_date: '2026-12-22',
          days_overdue: 0,
          status: 'open',
        },
      ],
      total: 2,
      query: { tool: 'overdue_items', arguments: {} },
    },
  },
  export: {
    kind: 'assistant_answer',
    source: 'deterministic',
    grounding: 'verified',
    answer:
      'November 2026: customer invoices exported, supplier invoices not exported.',
    steps: [
      {
        step: 1,
        tool: 'invoice_export',
        arguments: {},
        evidence: 'registry invoice_export',
        outcome: 'found',
        data_truncated: false,
        data: null,
      },
    ],
    result: {
      kind: 'invoice_export',
      columns: [
        { key: 'invoices', label: 'Kind', type: 'text' },
        { key: 'from', label: 'From', type: 'date' },
        { key: 'to', label: 'To', type: 'date' },
        { key: 'status', label: 'Status', type: 'text' },
        { key: 'exported_at', label: 'Exported at', type: 'date' },
        { key: 'invoice_count', label: 'Invoices', type: 'number' },
        { key: 'booking_batch', label: 'Booking batch', type: 'text' },
        { key: 'archive', label: 'Documents (ZIP)', type: 'text' },
        { key: 'start', label: 'Start export', type: 'text' },
      ],
      rows: [
        {
          invoices: 'customer_invoices',
          from: '2026-11-01',
          to: '2026-11-30',
          status: 'exported',
          exported_at: '2026-12-02',
          invoice_count: 14,
          booking_batch: `/v1/sales/invoice-exports/${exportId}/booking-batch`,
          archive: `/v1/sales/invoice-exports/${exportId}/archive`,
        },
        {
          invoices: 'supplier_invoices',
          from: '2026-11-01',
          to: '2026-11-30',
          status: 'not_exported',
          start: '/v1/procurement/supplier-invoice-exports',
        },
      ],
      total: 2,
      query: { tool: 'invoice_export', arguments: { month: 11, year: 2026 } },
    },
  },
};

test('fixture: invoice answers open the invoices, download export files and start the export', async ({
  page,
}) => {
  const replies = [invoiceAnswers.overdue, invoiceAnswers.export];
  await intercept(page, (route) => route.fulfill({ json: replies.shift() }));
  const downloads: (string | undefined)[] = [];
  await page.route('**/v1/sales/invoice-exports/**', (route) => {
    downloads.push(route.request().headers()['authorization']);
    return route.fulfill({
      contentType: 'text/csv',
      headers: { 'Content-Disposition': 'attachment; filename="batch.csv"' },
      body: '"EXTF";700\r\n',
    });
  });
  await page.route(
    (url) => url.pathname.endsWith('invoice-exports'),
    (route) => route.fulfill({ json: { items: [] } }),
  );
  const { prompt, panel } = await open(page, [
    'sales.invoice.read',
    'sales.invoice.export',
    'procurement.supplier-invoice.read',
    'procurement.supplier-invoice.export',
  ]);
  const scoped = `tenant=${tenant}&organization=${organization}`;
  await ask(prompt, 'What is overdue?');
  const overdue = panel.getByRole('table', { name: 'Result with 2 rows' });
  await expect(overdue.locator('tbody tr').first()).toContainText(
    'Customer invoice',
  );
  await expect(overdue.locator('tbody tr').first()).toContainText('Overdue');
  await expect(overdue.locator('tbody tr').last()).toContainText(
    'Supplier invoice',
  );
  await expect(
    panel.getByRole('link', { name: 'INV-00000011' }),
  ).toHaveAttribute('href', `/sales/invoices/${invoiceIds[0]}?${scoped}`);
  await expect(
    panel.getByRole('link', { name: 'ER-2026-0042' }),
  ).toHaveAttribute(
    'href',
    `/purchasing/supplier-invoices/${invoiceIds[1]}?${scoped}`,
  );

  await ask(prompt, 'Prepare the export for November');
  const runs = panel.getByRole('table').last();
  await expect(runs).not.toContainText('/v1/');
  await expect(runs.locator('tbody tr').first()).toContainText('Exported');
  await expect(runs.locator('tbody tr').last()).toContainText('Not exported');
  const download = page.waitForEvent('download');
  await runs
    .getByRole('button', {
      name: 'Booking batch: Customer invoices, Nov 1, 2026 – Nov 30, 2026',
    })
    .click();
  expect((await download).suggestedFilename()).toBe('batch.csv');
  expect(downloads).toEqual([`Bearer ${token}`]);
  await expect(
    runs.getByRole('button', { name: /^Documents \(ZIP\): Customer/ }),
  ).toBeVisible();
  await runs
    .getByRole('link', {
      name: 'Start export: Supplier invoices, Nov 1, 2026 – Nov 30, 2026',
    })
    .click();
  const form = page.getByRole('dialog', { name: 'Create new export' });
  await expect(form.getByLabel('From', { exact: true })).toHaveValue(
    '2026-11-01',
  );
  await expect(form.getByLabel('To', { exact: true })).toHaveValue(
    '2026-11-30',
  );
  await expect(page).toHaveURL(`/finance/tax-advisor-export?${scoped}`);
});

test('fixture: a slow answer keeps working, says so after 10 s and stops after 75 s', async ({
  page,
}) => {
  await page.clock.install();
  await intercept(page, () => new Promise<void>(() => undefined));
  const { prompt, panel } = await open(page);
  await ask(prompt, 'Which articles have motor in their description?');
  await expect(panel.getByText('Working on your question')).toBeVisible();
  await expect(panel.getByText('Taking a little longer …')).toHaveCount(0);
  await page.clock.fastForward(11_000);
  await expect(panel.getByText('Taking a little longer …')).toBeVisible();
  // Registry's own deadline is 60 s; the page waits longer.
  await page.clock.fastForward(60_000);
  await expect(panel.getByText('Working on your question')).toBeVisible();
  await page.clock.fastForward(5_000);
  await expect(panel.getByRole('status')).toHaveText(
    'The answer took too long. Please ask again.',
  );
  await expect(panel.getByText('Taking a little longer …')).toHaveCount(0);
});

test('fixture: a refusal of a proposal is said in the language of the person', async ({
  page,
}) => {
  await intercept(page, (route) =>
    route.fulfill({ json: proposalAnswer({ proposal: quotationProposal() }) }),
  );
  await routeProposal(page, (route) =>
    route.fulfill({
      status: 409,
      contentType: 'application/problem+json',
      body: JSON.stringify({
        type: 'https://notbs.org/problems/working-time-something-else-is-running',
        title: 'Something else is running',
        status: 409,
        detail: 'Other work was begun in the meantime. Nothing was stopped.',
      }),
    }),
  );
  const { prompt, panel } = await open(page);
  await ask(prompt, 'Create a quotation for 2 drives for customer Synthetic?');
  await panel.getByRole('button', { name: 'Apply' }).click();
  const alert = panel.getByRole('alert');
  await expect(alert).toContainText(
    'Other work was begun in the meantime. It keeps running.',
  );
  await expect(alert).not.toContainText('Something else is running');
});

test('fixture: a process answer shows its sources and the missing permissions', async ({
  page,
}) => {
  const order = '5c2f3a8e-4b7d-4e21-9a6f-0d1c2b3a4e5f';
  await intercept(page, (route) =>
    route.fulfill({
      json: {
        kind: 'assistant_answer',
        source: 'deterministic',
        answer: 'Order SO-00000042 is confirmed. Still waiting for stock.',
        grounding: 'verified',
        steps: [
          {
            step: 1,
            tool: 'sales_order_by_number',
            arguments: { order_number: 'SO-00000042' },
            evidence:
              '/v1/sales/order-directory/combined?order_number=SO-00000042',
            outcome: 'found',
            data: { id: order },
            data_truncated: false,
            sources: [],
          },
          {
            step: 2,
            tool: 'order_purchase_orders',
            arguments: {},
            evidence: `/v1/procurement/sales-orders/${order}/purchase-orders`,
            outcome: 'forbidden',
            data: null,
            data_truncated: false,
            sources: [],
          },
        ],
        sources: [
          {
            service: 'sales',
            resource: 'sales_order',
            id: order,
            label: 'SO-00000042',
            api: `/v1/sales/orders/${order}`,
            ui: `/sales/orders/${order}`,
          },
          {
            service: 'inventory',
            resource: 'article_stock',
            id: 'NM-1000',
            api: '/v1/inventory/article-stock/revisions?sku=NM-1000',
          },
          {
            service: 'sales',
            resource: 'sales_order',
            id: order,
            label: 'Elsewhere',
            api: `/v1/sales/orders/${order}`,
            ui: 'https://example.invalid/sales/orders',
          },
        ],
        missing_permissions: ['procurement.purchase-order.read'],
        usage: { model_calls: 0 },
      },
    }),
  );
  const { prompt, panel } = await open(page);
  await ask(prompt, 'What is missing for order 42?');
  await expect(
    panel.getByText('Order SO-00000042 is confirmed. Still waiting for stock.'),
  ).toBeVisible();
  await expect(
    panel.getByRole('link', { name: 'SO-00000042' }).last(),
  ).toHaveAttribute(
    'href',
    // Cited orders open by their number (core#855).
    `/sales/orders/SO-00000042?tenant=${tenant}&organization=${organization}`,
  );
  await expect(panel.getByText('NM-1000', { exact: true })).toHaveAttribute(
    'title',
    'Article stock',
  );
  await expect(panel.getByText('Elsewhere', { exact: true })).toBeVisible();
  await expect(panel.getByRole('link', { name: 'Elsewhere' })).toHaveCount(0);
  await expect(
    panel.getByText(
      'Part of this answer needs more permissions: procurement.purchase-order.read',
    ),
  ).toBeVisible();
  await expect(panel.getByText('Owner evidence')).toHaveCount(0);
});

const proposalId = '0b7d3c2a-6f1e-4a5b-9c8d-7e6f5a4b3c21';
const quotationId = '3f2e1d0c-9b8a-4765-8432-10fedcba9876';
const customerId = '9a8b7c6d-5e4f-4321-8fed-cba987654321';
const confirmation = `/v1/workspace/proposals/${proposalId}/confirmation`;

function quotationProposal(status = 'pending') {
  return {
    id: proposalId,
    command: 'sales_quotation',
    status,
    summary:
      "Create a draft quotation for Synthetic Handling (CUS-SYN): 2 EA FIX-DRIVE A Synthetic drive at EUR 1200.00 = EUR 2400.00. Total EUR 2400.00 at today's catalog prices; Sales prices the draft when it saves it.",
    details: {
      customer: { id: customerId, code: 'CUS-SYN', name: 'Synthetic Handling' },
      lines: [
        {
          sku: 'FIX-DRIVE',
          product_revision: 'A',
          name: 'Synthetic drive',
          quantity: { value: '2', unit: 'EA' },
          unit_price: { amount: '1200.00', currency: 'EUR' },
          net: { amount: '2400.00', currency: 'EUR' },
        },
      ],
      total: { amount: '2400.00', currency: 'EUR' },
    },
    request: {
      service: 'sales',
      method: 'POST',
      path: '/v1/sales/quotations',
      body: { id: quotationId, offer: {} },
    },
    permission: 'sales.quotation.draft.write',
    expires_at: new Date(Date.now() + 15 * 60_000).toISOString(),
    confirm: confirmation,
  };
}

function proposalAnswer(extra: Record<string, unknown>) {
  return {
    kind: 'assistant_answer',
    source: 'deterministic',
    answer: quotationProposal().summary,
    grounding: 'verified',
    steps: [
      {
        step: 1,
        tool: 'sales_products',
        arguments: {},
        evidence: '/v1/sales/products',
        outcome: 'found',
        data: { items: [] },
        data_truncated: false,
        sources: [],
      },
    ],
    sources: [],
    usage: { model_calls: 0 },
    ...extra,
  };
}

async function routeProposal(
  page: Page,
  confirm: (route: Route, attempt: number) => Promise<void>,
) {
  const calls: string[] = [];
  await page.route('**/v1/workspace/proposals/**', (route) => {
    const request = route.request();
    const headers = request.headers();
    const path = new URL(request.url()).pathname;
    calls.push(`${request.method()} ${path}`);
    expect(headers['authorization']).toBe(`Bearer ${token}`);
    expect(headers['x-nabs-tenant']).toBe(tenant);
    expect(headers['x-nabs-organization']).toBe(organization);
    expect(request.postData()).toBeNull();
    if (request.method() === 'DELETE') return route.fulfill({ status: 204 });
    expect(request.method()).toBe('POST');
    expect(path).toBe(confirmation);
    return confirm(route, calls.length);
  });
  return calls;
}

test('fixture: a reader cannot act on a user proposal returned without the management grant', async ({
  page,
}) => {
  const proposal = {
    ...quotationProposal(),
    command: 'set_user_roles',
    summary:
      'Set the complete list of roles for pat@example.test to: Purchasing.',
    details: { person: 'pat@example.test', roles: ['purchasing'] },
    permission: 'registry.users.manage',
    request: {
      method: 'PUT',
      service: 'registry',
      path: `/v1/admin/users/${customerId}/roles`,
      body: { roles: ['purchasing'] },
    },
  };
  await intercept(page, (route) =>
    route.fulfill({
      json: proposalAnswer({ answer: proposal.summary, proposal }),
    }),
  );
  const { prompt, panel } = await open(page);
  await ask(prompt, 'Grant buyer to pat@example.test');
  await expect(panel).toContainText(
    'The assistant gave no usable answer. Please ask again.',
  );
  await expect(panel.locator('nabs-workspace-proposal')).toHaveCount(0);
});

test('fixture: account confirmation shows the first password only on the original answer', async ({
  page,
}) => {
  const proposal = {
    ...quotationProposal(),
    command: 'add_user',
    summary: 'Add Pat Test (pat@example.test) with these roles: Purchasing.',
    details: {},
    permission: 'registry.users.manage',
    request: {
      method: 'POST',
      service: 'registry',
      path: '/v1/admin/users',
      body: { roles: ['purchasing'] },
    },
  };
  await intercept(page, (route) =>
    route.fulfill({
      json: proposalAnswer({ answer: proposal.summary, proposal }),
    }),
  );
  const calls = await routeProposal(page, (route, attempt) =>
    route.fulfill({
      json: {
        proposal: { ...proposal, status: 'confirmed' },
        replayed: attempt > 1,
        result: {
          service: 'registry',
          status: 201,
          body: {
            invitation: { token: 'synthetic-once' },
            user: { email: 'pat@example.test' },
          },
        },
      },
    }),
  );
  const { prompt, panel } = await open(page, ['registry.users.manage']);
  const question = 'Add Pat Test (pat@example.test) as buyer';
  await ask(prompt, question);
  const confirm = panel.getByRole('button', { name: 'Apply', exact: true });
  await expect(panel).toContainText('Purchasing');
  await expect(panel.locator('nabs-invitation-link')).toHaveCount(0);
  expect(calls).toHaveLength(0);
  await confirm.click();
  await expect(panel.locator('nabs-invitation-link')).toContainText(
    'synthetic-once',
  );
  await ask(prompt, question);
  await confirm.click();
  await expect(
    panel.getByText('Already confirmed', { exact: false }),
  ).toBeVisible();
  await expect(panel.locator('nabs-invitation-link')).toHaveCount(1);
});

test('fixture: compare a supplier confirmation before accepting the changes', async ({
  page,
}) => {
  const terms = (delivery_date: string, value: string, price: string) => ({
    delivery_date,
    quantity: { value, unit: 'EA' },
    unit_price: {
      amount: price,
      currency: 'EUR',
      per: { value: '100', unit: 'EA' },
    },
  });
  const proposal = {
    ...quotationProposal(),
    command: 'supplier_confirmation',
    summary: 'The quantity and price will change.',
    details: {
      supplier: { code: 'SYN', name: 'Synthetic Works' },
      purchase_order: { purchase_order_number: 'PO-00000042' },
      lines: [
        {
          line_id: customerId,
          supplier_article_number: 'SUP-A',
          ordered: terms('2027-01-03', '2', '125'),
          confirmed: terms('2027-01-05', '3', '130'),
        },
        {
          line_id: motor.id,
          supplier_article_number: 'SUP-B',
          ordered: terms('2027-01-03', '1500', '10.1'),
          confirmed: terms('2027-01-02', '1500', '10.099999'),
        },
      ],
    },
    permission: 'procurement.purchase-order.confirmation.write',
    request: {
      method: 'POST',
      service: 'procurement',
      path: `/v1/procurement/order-purchase-orders/${quotationId}/supplier-confirmation`,
      body: {
        command_id: proposalId,
        expected_revision: 2,
        delivery_date: '2027-01-05',
        lines: [
          { line_id: customerId, delivery_date: '2027-01-05' },
          { line_id: motor.id, delivery_date: '2027-01-02' },
        ],
        amendments: [
          {
            line_id: customerId,
            quantity: { value: '3', unit: 'EA' },
            unit_price: terms('2027-01-05', '3', '130').unit_price,
          },
          {
            line_id: motor.id,
            quantity: { value: '1500', unit: 'EA' },
            unit_price: terms('2027-01-02', '1500', '10.099999').unit_price,
          },
        ],
      },
    },
  };
  await intercept(page, (route) =>
    route.fulfill({
      json: proposalAnswer({ answer: proposal.summary, proposal }),
    }),
  );
  const calls = await routeProposal(page, (route) =>
    route.fulfill({
      json: {
        proposal: { ...proposal, status: 'confirmed' },
        replayed: false,
        result: { service: 'procurement', status: 200, body: {} },
      },
    }),
  );
  const { prompt, panel } = await open(page, [
    'documents.mail.read',
    'procurement.purchase-order.read',
    proposal.permission,
    'procurement.purchase-order.issue',
  ]);
  await ask(prompt, 'Check supplier confirmation for PO-00000042');
  const review = panel.getByRole('region', {
    name: 'Review supplier confirmation',
  });
  const first = review.getByRole('table', { name: 'Supplier item: SUP-A' });
  await expect(first.getByRole('columnheader')).toHaveText([
    'SUP-A',
    'Ordered',
    'Confirmed',
    'Difference',
  ]);
  await expect(first.getByRole('rowheader')).toHaveText([
    'Delivery date',
    'Quantity',
    'Price per 100 pieces',
  ]);
  await expect(first.getByRole('cell')).toHaveText([
    'Jan 3, 2027',
    'Jan 5, 2027',
    '2 days later',
    '2 pieces',
    '3 pieces',
    '+1 piece',
    '€125.00',
    '€130.00',
    '+€5.00',
  ]);
  const second = review.getByRole('table', { name: 'Supplier item: SUP-B' });
  await expect(second.getByRole('cell')).toHaveText([
    'Jan 3, 2027',
    'Jan 2, 2027',
    '1 day earlier',
    '1,500 pieces',
    '1,500 pieces',
    'Unchanged',
    '€10.10',
    '€10.099999',
    '−€0.000001',
  ]);
  await page.setViewportSize({ width: 320, height: 720 });
  await expect(second.getByRole('cell', { name: '−€0.000001' })).toBeVisible();
  for (const table of [first, second])
    expect(await table.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
      true,
    );
  expect(calls).toHaveLength(0);
  await review.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(review).toContainText('Applied and saved.');
  expect(calls).toHaveLength(1);
  // An amount without its price basis cannot be compared to EUR 125 / 100 EA.
  await intercept(page, (route) =>
    route.fulfill({
      json: proposalAnswer({
        answer: proposal.summary,
        proposal: {
          ...proposal,
          details: {
            ...proposal.details,
            lines: proposal.details.lines.map((line) => ({
              ...line,
              confirmed: {
                ...line.confirmed,
                unit_price: { currency: 'EUR', amount: '130' },
              },
            })),
          },
        },
      }),
    }),
  );
  await ask(prompt, 'Check supplier confirmation for PO-00000042');
  await expect(panel).toContainText(
    'The assistant gave no usable answer. Please ask again.',
  );
  await expect(
    panel.getByRole('button', { name: 'Apply', exact: true }),
  ).toHaveCount(0);
  expect(calls).toHaveLength(1);
});

test('fixture: a prepared quotation is saved only after Confirm and links the new draft', async ({
  page,
}, testInfo) => {
  await intercept(page, (route) =>
    route.fulfill({ json: proposalAnswer({ proposal: quotationProposal() }) }),
  );
  const calls = await routeProposal(page, (route, attempt) =>
    attempt === 1
      ? route.fulfill({
          status: 503,
          contentType: 'application/problem+json',
          body: JSON.stringify({
            type: 'about:blank',
            title: 'Outcome unknown',
            status: 503,
          }),
        })
      : route.fulfill({
          status: 201,
          json: {
            proposal: quotationProposal('confirmed'),
            replayed: false,
            result: {
              service: 'sales',
              status: 201,
              body: { id: quotationId, status: 'draft', revision: 1 },
            },
          },
        }),
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  const { prompt, panel } = await open(page);
  await ask(prompt, 'Create a quotation for 2 drives for customer Synthetic?');
  const proposal = panel.getByRole('region', {
    name: 'Prepared: draft quotation',
  });
  await expect(proposal).toContainText('Synthetic Handling (CUS-SYN)');
  await expect(proposal).toContainText(
    'Article no.: FIX-DRIVE · Article: Synthetic drive · Quantity: 2 EA · Unit price: EUR 1,200.00 · Net: EUR 2,400.00',
  );
  await expect(proposal).toContainText('Total: EUR 2,400.00');
  await expect(proposal).toContainText('Nothing is saved until you apply it.');
  expect(calls).toEqual([]);
  expect(
    (await new AxeBuilder({ page }).include('.assistant-sheet').analyze())
      .violations,
  ).toEqual([]);

  const confirm = proposal.getByRole('button', { name: 'Apply' });
  await confirm.click();
  await expect(proposal.getByRole('alert')).toHaveText(
    'The outcome is unknown. Confirm again; it is applied at most once.',
  );
  await confirm.click();
  await expect(proposal.getByRole('status')).toHaveText('Applied and saved.');
  await expect(
    proposal.getByRole('link', { name: 'Open the quotation' }),
  ).toHaveAttribute(
    'href',
    `/sales/quotations/${quotationId}?tenant=${tenant}&organization=${organization}`,
  );
  await expect(
    proposal.getByRole('button', { name: /^(Apply|Discard)$/ }),
  ).toHaveCount(0);
  expect(calls).toEqual([`POST ${confirmation}`, `POST ${confirmation}`]);
});

test('fixture: a bill of materials with 100 lines shows every line before it is applied', async ({
  page,
}) => {
  const lines = Array.from({ length: 100 }, (_, index) => ({
    sku: `PLT-${index + 1}`,
    name: 'Plate with a long name for the sentence',
    quantity: { value: String(index + 1), unit: 'EA' },
  }));
  // A sentence that spells out every line, as an earlier version wrote it.
  const summary = `Create the draft bill of materials of FIX-DRIVE Drive: ${lines
    .map((line) => `${line.quantity.value} pcs ${line.sku} ${line.name}`)
    .join('; ')}.`;
  expect(summary.length).toBeGreaterThan(5000);
  await intercept(page, (route) =>
    route.fulfill({
      json: proposalAnswer({
        answer: 'The draft waits for you.',
        proposal: {
          ...quotationProposal(),
          command: 'bill_of_materials',
          summary,
          permission: 'manufacturing.bom.write',
          details: { article: { sku: 'FIX-DRIVE', name: 'Drive' }, lines },
        },
      }),
    }),
  );
  const { panel, prompt } = await open(page);
  await ask(prompt, 'Can you draft this bill of materials?');
  const proposal = panel.getByRole('region', {
    name: 'Prepared: draft bill of materials',
  });
  const rows = proposal.getByRole('listitem');
  await expect(rows).toHaveCount(100);
  await expect(rows.last()).toContainText('PLT-100');
  await expect(rows.last()).toContainText('Quantity: 100');
  await expect(proposal.getByRole('button', { name: 'Apply' })).toBeEnabled();
});

test('fixture: several new articles are shown as one list to apply once', async ({
  page,
}) => {
  const price = (amount: string) => ({
    amount,
    currency: 'EUR',
    per: { value: '1', unit: 'EA' },
  });
  const summary = 'Create 2 articles with one confirmation.';
  await intercept(page, (route) =>
    route.fulfill({
      json: proposalAnswer({
        answer: summary,
        proposal: {
          ...quotationProposal(),
          command: 'master_data_import',
          summary,
          permission: 'master-data.import.apply',
          details: {
            import: {
              id: '5d4c3b2a-1f0e-4d9c-8b7a-6f5e4d3c2b1a',
              kind: 'articles',
            },
            counts: { new: 2, changed: 0, unchanged: 0, error: 0 },
            articles: [
              {
                sku: 'HL-1',
                name: 'Halter',
                kind: 'bought_in_part',
                purchase_price: price('7.5'),
                supplier: 'L-1 (Beispiel GmbH)',
              },
              {
                sku: 'WI-2',
                name: 'Winkel',
                sales_price: price('12'),
                class: 'Bracket',
                attributes: [{ name: 'Length', after: '40 MM' }],
                tags: ['steel'],
              },
              {
                sku: 'MO-3',
                name: 'Motor',
                existing: true,
                purchase: {
                  price: { before: price('410'), after: price('398.5') },
                  supplier: {
                    before: { code: 'L-1', name: 'Beispiel GmbH' },
                    after: { code: 'L-2', name: 'Muster AG' },
                  },
                  lead_time_days: { after: 9 },
                },
                attributes: [
                  { name: 'Power', before: '1.5 KW', after: '2 KW' },
                ],
              },
            ],
          },
        },
      }),
    }),
  );
  const { panel, prompt } = await open(page);
  await ask(prompt, 'Can you create these two articles?');
  const proposal = panel.getByRole('region', {
    name: 'Prepared: new articles',
  });
  const rows = proposal.getByRole('listitem');
  await expect(rows).toHaveCount(3);
  await expect(rows.first()).toContainText('HL-1');
  await expect(rows.first()).toContainText('Purchase price: EUR 7.50');
  await expect(rows.first()).toContainText('Supplier: L-1 (Beispiel GmbH)');
  await expect(rows.nth(1)).toContainText('Sales price: EUR 12.00');
  await expect(rows.nth(1)).toContainText('Attributes: Length 40 MM');
  await expect(rows.nth(1)).toContainText('Tags: #steel');
  await expect(rows.last()).toContainText('Power 1.5 KW → 2 KW');
  await expect(rows.last()).toContainText(
    'Purchase price: EUR 410.00 → EUR 398.50',
  );
  await expect(rows.last()).toContainText(
    'Supplier: Beispiel GmbH (L-1) → Muster AG (L-2)',
  );
  if (process.env['SHOT'])
    await page.screenshot({ path: process.env['SHOT'] + '-card.png' });
});

test('fixture: a spreadsheet attached to the assistant is checked first and imported on Confirm', async ({
  page,
}) => {
  const importId = '5d4c3b2a-1f0e-4d9c-8b7a-6f5e4d3c2b1a';
  const summary =
    'Import customers and suppliers from the file: 2 new, 1 changed, 4 unchanged. Master Data checks every row again when you confirm.';
  const proposal = (status = 'pending') => ({
    ...quotationProposal(status),
    command: 'master_data_import',
    summary,
    details: {
      import: { id: importId, kind: 'partners' },
      counts: { new: 2, changed: 1, unchanged: 4, error: 0 },
      error_rows: [],
    },
    request: {
      service: 'master-data',
      method: 'POST',
      path: `/v1/imports/${importId}/apply`,
      body: {},
    },
    permission: 'master-data.import.apply',
  });
  const uploads: string[] = [];
  await page.route('**/v1/imports', async (route) => {
    uploads.push(route.request().postData() ?? '');
    return route.fulfill({
      status: 201,
      json: {
        id: importId,
        kind: 'partners',
        status: 'checked',
        created_at: '2026-12-15T09:00:00Z',
        created_by: '77ced91e-b988-4121-a4ed-f77055df87f5',
        ignored_columns: [],
        check: {
          counts: {
            new: 2,
            changed: 1,
            unchanged: 4,
            error: 0,
            created: 0,
            updated: 0,
          },
          rows: [],
        },
        result: null,
      },
    });
  });
  await intercept(page, (route) => {
    expect(route.request().postDataJSON()).toEqual({
      text: 'Import this file',
      mode: 'assistant_v1',
      allow_model: false,
      import_id: importId,
    });
    return route.fulfill({
      json: proposalAnswer({ answer: summary, proposal: proposal() }),
    });
  });
  const calls = await routeProposal(page, (route) =>
    route.fulfill({
      status: 201,
      json: {
        proposal: proposal('confirmed'),
        replayed: false,
        result: {
          service: 'master-data',
          status: 200,
          body: { id: importId, status: 'applied' },
        },
      },
    }),
  );
  const { panel } = await open(page, ['master-data.import.check']);
  await workspaceSearchDialog(page)
    .locator('input[type=file]')
    .setInputFiles({
      name: 'customers.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('code,name,roles\nCUS-A,Alpha,customer\n'),
    });
  await expect(
    panel.getByRole('heading', { name: 'Import this file: customers.csv' }),
  ).toBeVisible();
  expect(uploads).toEqual(['code,name,roles\nCUS-A,Alpha,customer\n']);
  const card = panel.getByRole('region', { name: 'Prepared: import' });
  await expect(panel.getByText(summary)).toBeVisible();
  expect(calls).toEqual([]);
  expect(
    (await new AxeBuilder({ page }).include('.assistant-sheet').analyze())
      .violations,
  ).toEqual([]);
  await card.getByRole('button', { name: 'Apply' }).click();
  await expect(card.getByRole('status')).toHaveText('Applied and saved.');
  await expect(
    card.getByRole('link', { name: 'Open the import' }),
  ).toHaveAttribute(
    'href',
    `/master-data/import/${importId}?tenant=${tenant}&organization=${organization}`,
  );
  await card.getByRole('link', { name: 'Open the import' }).click();
  await expect(page).toHaveURL(
    new RegExp(`/master-data/import\\?import=${importId}$`),
  );
});

test('fixture: a refused or discarded proposal saves nothing, and several matches let the person choose', async ({
  page,
}) => {
  let answers = 0;
  await intercept(page, (route) => {
    answers += 1;
    if (answers === 3)
      return route.fulfill({
        json: proposalAnswer({
          answer:
            'Several customers match "Atlas": CUS-ATL1 (Atlas Lifting), CUS-ATL2 (Atlas Robotics). Ask again with the exact one.',
          candidates: [
            {
              resource: 'partner',
              id: '11111111-2222-4333-8444-555555555555',
              label: 'CUS-ATL1',
              name: 'Atlas Lifting',
            },
            {
              resource: 'partner',
              id: '66666666-7777-4888-9999-aaaaaaaaaaaa',
              label: 'CUS-ATL2',
              name: 'Atlas Robotics',
            },
          ],
        }),
      });
    return route.fulfill({
      json: proposalAnswer({ proposal: quotationProposal() }),
    });
  });
  const calls = await routeProposal(page, (route) =>
    route.fulfill({
      status: 403,
      contentType: 'application/problem+json',
      body: JSON.stringify({
        type: 'about:blank',
        title: 'Forbidden',
        status: 403,
        detail: 'sales.quotation.draft.write is required',
      }),
    }),
  );
  const { prompt, panel } = await open(page);
  await ask(prompt, 'Create a quotation for 2 drives for customer Synthetic?');
  const first = panel.getByRole('region', {
    name: 'Prepared: draft quotation',
  });
  await first.getByRole('button', { name: 'Apply' }).click();
  await expect(first.getByRole('alert')).toContainText(
    'Not saved. Reason for the refusal:',
  );
  await expect(first.getByRole('alert')).toContainText('You may not do this.');
  await expect(
    first.getByRole('button', { name: /^(Apply|Discard)$/ }),
  ).toHaveCount(0);

  await ask(prompt, 'Create a quotation for 2 drives for customer Synthetic?');
  const second = panel
    .getByRole('region', { name: 'Prepared: draft quotation' })
    .nth(1);
  await second.getByRole('button', { name: 'Discard' }).click();
  await expect(second.getByRole('status')).toHaveText(
    'Discarded. Nothing was saved.',
  );
  expect(calls).toEqual([
    `POST ${confirmation}`,
    `DELETE /v1/workspace/proposals/${proposalId}`,
  ]);

  await ask(prompt, 'Create a quotation for 2 drives for customer Atlas?');
  await expect(panel.getByText('Several records match.')).toBeVisible();
  await panel
    .getByRole('button', { name: 'Partner: CUS-ATL2 — Atlas Robotics' })
    .click();
  await expect(prompt).toHaveValue(
    'Create a quotation for 2 drives for customer CUS-ATL2?',
  );
  await expect(prompt).toBeFocused();
});

const documentId = '00000000-0000-4000-8000-0000000000e1';
const pdfBytes = Buffer.from('%PDF-1.4\n% synthetic data sheet\n%%EOF\n');
const pdfSha = createHash('sha256').update(pdfBytes).digest('hex');
function passage(version: number, page: number | null, snippet: string) {
  return {
    document_id: documentId,
    version,
    page,
    title: 'SM-48 data sheet',
    file_name: 'sm-48.pdf',
    media_type: 'application/pdf',
    snippet,
    // As the Registry hands it over: no download grant path.
  };
}
function documentSource(version: number, page: number) {
  return {
    service: 'documents',
    resource: 'document',
    id: documentId,
    label: 'SM-48 data sheet',
    version,
    page,
    basis: 'document',
    api: `/v1/documents/${documentId}/versions/${version}`,
  };
}
function documentAnswer(
  extra: Record<string, unknown>,
  incomplete = false,
): Record<string, unknown> {
  return {
    kind: 'assistant_answer',
    source: 'model',
    steps: [
      {
        step: 1,
        tool: 'search_documents',
        arguments: { query: 'max torque SM-48' },
        evidence: '/v1/documents/search',
        outcome: 'found',
        data: {
          passages: [
            passage(3, 2, 'Max. torque: 12 Nm <b>Rated</b> speed: 3000 rpm'),
            passage(2, 1, 'Synthetic motor SM-48 Data sheet'),
          ],
          ranking: 'keyword',
          incomplete,
        },
        data_truncated: false,
        sources: [documentSource(3, 2), documentSource(2, 1)],
      },
    ],
    usage: { model_calls: 2 },
    ...extra,
  };
}

test('fixture: a document answer cites title and page, shows the passage and opens the PDF at that page', async ({
  page,
}) => {
  const requests: string[] = [];
  await intercept(page, (route) =>
    route.fulfill({
      json: documentAnswer(
        {
          answer: 'SM-48 has a max. torque of 12 Nm (data sheet, page 2).',
          grounding: 'verified',
          sources: [documentSource(3, 2), documentSource(2, 1)],
        },
        true,
      ),
    }),
  );
  await page.route('**/v1/documents/**', (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    requests.push(`${request.method()} ${path}`);
    expect(request.headers()['authorization']).toBe(`Bearer ${token}`);
    if (path === `/v1/documents/${documentId}/versions/3`)
      return route.fulfill({
        json: {
          document_id: documentId,
          version: 3,
          file_name: 'sm-48.pdf',
          media_type: 'application/pdf',
          size_bytes: pdfBytes.length,
          sha256: pdfSha,
          released_at: '2026-12-01T09:00:00Z',
        },
      });
    if (path === `/v1/documents/${documentId}/versions/3/download-grants`)
      return route.fulfill({
        status: 201,
        json: {
          grant: 'a'.repeat(64),
          redeem_path: `/v1/documents/downloads/${'1d5e3c4b-2a19-4f08-9e7d-6c5b4a392817'}`,
          expires_at: '2026-12-15T12:00:00Z',
        },
      });
    if (path.startsWith('/v1/documents/downloads/')) {
      expect(request.postDataJSON()).toEqual({ grant: 'a'.repeat(64) });
      return route.fulfill({
        status: 200,
        headers: {
          'Content-Type': 'application/pdf',
          'X-Document-Sha256': pdfSha,
        },
        body: pdfBytes,
      });
    }
    return route.fulfill({ status: 404, json: {} });
  });
  const { prompt, panel } = await open(page, [
    'documents.document.read',
    'documents.version.read',
  ]);
  await ask(prompt, 'What is the max. torque of motor SM-48?');
  await expect(
    panel.getByText('SM-48 has a max. torque of 12 Nm (data sheet, page 2).'),
  ).toBeVisible();
  const current = panel.getByRole('button', {
    name: 'SM-48 data sheet · p. 2',
    exact: true,
  });
  // The older version cited alongside names its version.
  const older = panel.getByRole('button', {
    name: 'SM-48 data sheet · p. 1 · v2',
    exact: true,
  });
  await expect(current).toHaveAttribute('aria-expanded', 'false');
  await expect(older).toBeVisible();
  await expect(
    panel.getByText(
      'Some documents could not be checked and are not included.',
    ),
  ).toBeVisible();
  await expect(panel.getByText('Search by keywords only')).toBeVisible();
  await current.click();
  await expect(current).toHaveAttribute('aria-expanded', 'true');
  // File text stays plain text.
  await expect(
    panel.getByText('Max. torque: 12 Nm <b>Rated</b> speed: 3000 rpm'),
  ).toBeVisible();
  await expect(
    panel.getByRole('link', { name: 'Document details' }),
  ).toHaveAttribute(
    'href',
    `/documents/${documentId}?tenant=${tenant}&organization=${organization}`,
  );
  expect(
    (await new AxeBuilder({ page }).include('.assistant-sheet').analyze())
      .violations,
  ).toEqual([]);
  // Record the link the browser would open instead of opening a viewer.
  await page.evaluate(() => {
    const opened: string[] = [];
    Object.assign(window, { opened });
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
      opened.push(`${this.target} ${this.rel} ${this.href}`);
    };
  });
  await panel.getByRole('button', { name: 'Open file' }).click();
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as { opened: string[] }).opened),
    )
    .toEqual([expect.stringMatching(/^_blank noopener blob:\S+#page=2$/)]);
  expect(requests).toEqual([
    `GET /v1/documents/${documentId}/versions/3`,
    `POST /v1/documents/${documentId}/versions/3/download-grants`,
    `POST /v1/documents/downloads/1d5e3c4b-2a19-4f08-9e7d-6c5b4a392817`,
  ]);
  await older.click();
  await expect(current).toHaveAttribute('aria-expanded', 'false');
  await expect(
    panel.getByText('Synthetic motor SM-48 Data sheet'),
  ).toBeVisible();
});

test('fixture: an answer that is not proven keeps what was read, in the language of the reader', async ({
  page,
}) => {
  await intercept(page, (route) =>
    route.fulfill({
      json: {
        ...answer,
        answer: 'Das kann ich nicht belegen.',
        grounding: 'withheld',
        result: {
          kind: 'order',
          columns: [
            { key: 'order_number', label: 'Order', type: 'text' },
            { key: 'amount', label: 'To bill', type: 'money' },
            { key: 'more_to_deliver', label: 'More to deliver', type: 'text' },
          ],
          rows: [
            {
              order_number: 'SO-00000043',
              amount: { amount: '120.00', currency: 'EUR' },
              more_to_deliver: 'true',
            },
          ],
          total: 1,
          query: { tool: 'orders_to_bill', arguments: {} },
        },
      },
    }),
  );
  const { prompt, panel } = await open(page);
  await ask(prompt, 'What is delivered and not billed?');
  await expect(panel.getByText('Das kann ich nicht belegen.')).toBeVisible();
  await expect(
    panel.getByRole('columnheader', { name: 'More to deliver' }),
  ).toBeVisible();
  await prompt.press('Escape');
  await expect(prompt).toHaveCount(0);
  await setWorkspaceLanguage(page, 'de');
  await ask(
    await openWorkspaceSearch(page),
    'Was ist geliefert und nicht berechnet?',
  );
  await expect(
    panel.getByRole('columnheader', { name: 'Noch zu berechnen' }).last(),
  ).toBeVisible();
  await expect(
    panel.getByRole('cell', { name: 'Restlieferung offen ja' }).last(),
  ).toBeVisible();
});

test('fixture: a withheld answer still lists the passages it read', async ({
  page,
}) => {
  await intercept(page, (route) =>
    route.fulfill({
      json: documentAnswer({ answer: null, grounding: 'withheld' }),
    }),
  );
  const { prompt, panel } = await open(page, ['documents.document.read']);
  await ask(prompt, 'What is the max. torque of motor SM-48?');
  const chip = panel.getByRole('button', { name: 'SM-48 data sheet · p. 2' });
  await expect(chip).toBeVisible();
  await expect(
    panel.getByRole('button', { name: 'SM-48 data sheet · p. 1 · v2' }),
  ).toBeVisible();
  await chip.click();
  await expect(
    panel.getByText('Max. torque: 12 Nm <b>Rated</b> speed: 3000 rpm'),
  ).toBeVisible();
  // Without documents.version.read there is no file to open.
  await expect(panel.getByRole('button', { name: 'Open file' })).toHaveCount(0);
  await expect(
    panel.getByText('Some documents could not be checked'),
  ).toHaveCount(0);
});

test('fixture: the rest of an order is cancelled from the assistant only after Cancel the rest', async ({
  page,
}) => {
  const orderId = '5c4b3a29-1807-4f6e-9d5c-4b3a29180765';
  const summary =
    'Cancel the open rest of order SO-00000043: 1 EA NM-1000 Linear module. Every line keeps what has shipped.';
  const remainder = (status = 'pending') => ({
    ...quotationProposal(status),
    command: 'order_remainder_cancellation',
    summary,
    details: {
      sales_order: { id: orderId, order_number: 'SO-00000043', revision: 4 },
      lines: [
        {
          line_id: '5c4b3a29-1807-4f6e-9d5c-4b3a29180766',
          ordered: { value: '3', unit: 'EA' },
          shipped: { value: '2', unit: 'EA' },
          open: { value: '1', unit: 'EA' },
        },
      ],
    },
    permission: 'sales.order.cancel',
  });
  await intercept(page, (route) =>
    route.fulfill({
      json: proposalAnswer({ answer: summary, proposal: remainder() }),
    }),
  );
  const calls = await routeProposal(page, (route) =>
    route.fulfill({
      status: 200,
      json: {
        proposal: remainder('confirmed'),
        replayed: false,
        result: {
          service: 'sales',
          status: 200,
          body: { id: orderId, status: 'confirmed', revision: 5 },
        },
      },
    }),
  );
  const { prompt, panel } = await open(page);
  await ask(
    prompt,
    'The customer no longer wants the rest of order SO-00000043',
  );
  const proposal = panel.getByRole('region', {
    name: 'Prepared: cancel the rest of the order',
  });
  await expect(proposal).toContainText('SO-00000043');
  await expect(proposal).toContainText(
    'Quantity: 3 EA · New quantity: 2 EA · Open: 1 EA',
  );
  await expect(proposal.getByRole('button', { name: 'Keep' })).toBeVisible();
  expect(calls).toEqual([]);
  await proposal.getByRole('button', { name: 'Cancel the rest' }).click();
  await expect(proposal.getByRole('status')).toHaveText('Applied and saved.');
  await expect(
    proposal.getByRole('link', { name: 'Open the Sales order' }),
  ).toHaveAttribute(
    'href',
    `/sales/orders/${orderId}?tenant=${tenant}&organization=${organization}`,
  );
  expect(calls).toEqual([`POST ${confirmation}`]);

  // The decision stays with the conversation: it is not offered again.
  await page.keyboard.press('Escape');
  await expect(proposal).toBeHidden();
  await page.getByRole('button', { name: 'Ask the assistant' }).click();
  await expect(proposal.getByRole('status')).toHaveText('Applied and saved.');
  await expect(proposal.getByRole('button', { name: 'Keep' })).toHaveCount(0);
});

test('fixture: a prepared shipment names what has shipped before and what is ready', async ({
  page,
}) => {
  const summary =
    'Ship from order SO-00000043: 1 EA NM-1000. Still waiting for stock: 1 EA NM-1000.';
  await intercept(page, (route) =>
    route.fulfill({
      json: proposalAnswer({
        answer: summary,
        proposal: {
          ...quotationProposal(),
          command: 'shipment',
          summary,
          details: {
            sales_order: {
              id: '5c4b3a29-1807-4f6e-9d5c-4b3a29180765',
              order_number: 'SO-00000043',
            },
            lines: [
              {
                line_id: '5c4b3a29-1807-4f6e-9d5c-4b3a29180766',
                sku: 'NM-1000',
                ordered: { value: '4', unit: 'EA' },
                shipped: { value: '2', unit: 'EA' },
                ready: { value: '1', unit: 'EA' },
                outstanding: { value: '1', unit: 'EA' },
              },
            ],
          },
          permission: 'inventory.shipment.write',
        },
      }),
    }),
  );
  const { prompt, panel } = await open(page);
  await ask(prompt, 'Create a shipment for order SO-00000043');
  await expect(
    panel.getByRole('region', { name: 'Prepared: shipment' }),
  ).toContainText(
    'Article no.: NM-1000 · Quantity: 4 EA · Delivered: 2 EA · Ready: 1 EA · Open: 1 EA',
  );
});

test('fixture: a proposed order delivery date shows its lines and is decided with Set delivery date or Keep', async ({
  page,
}) => {
  const summary =
    'Set the delivery date of order SO-00000043 to 2027-01-12 (now: none).';
  await intercept(page, (route) =>
    route.fulfill({
      json: proposalAnswer({
        answer: summary,
        proposal: {
          ...quotationProposal(),
          command: 'order_delivery_date',
          summary,
          details: {
            sales_order: {
              id: '5c4b3a29-1807-4f6e-9d5c-4b3a29180765',
              order_number: 'SO-00000043',
              revision: 2,
            },
            delivery_date: '2027-01-12',
            previous_delivery_date: null,
            lines: [
              {
                sku: 'NM-1000',
                name: 'Linear module',
                quantity: { value: '3', unit: 'EA' },
                delivery_date: '2027-01-12',
              },
            ],
          },
          permission: 'sales.order.change',
        },
      }),
    }),
  );
  const calls = await routeProposal(page, (route) =>
    route.fulfill({ status: 204 }),
  );
  const { prompt, panel } = await open(page);
  await ask(prompt, 'Propose a delivery date for order SO-00000043');
  const proposal = panel.getByRole('region', {
    name: 'Prepared: delivery date',
  });
  await expect(proposal).toContainText('expected 2027-01-12');
  await expect(proposal).toContainText(
    'Article no.: NM-1000 · Article: Linear module · Quantity: 3 EA · Delivery date: Jan 12, 2027',
  );
  await expect(
    proposal.getByRole('button', { name: 'Set delivery date' }),
  ).toBeVisible();
  await proposal.getByRole('button', { name: 'Keep' }).click();
  await expect(proposal.getByRole('status')).toBeVisible();
  expect(calls).toEqual([`DELETE /v1/workspace/proposals/${proposalId}`]);
});

test('fixture: prepared assembly commands render, confirm and open the assembly order', async ({
  page,
}) => {
  const salesOrderId = '5c4b3a29-1807-4f6e-9d5c-4b3a29180765';
  const assemblyId = '0b6f3c4e-8f57-4a43-9d6c-53c4d3a1c001';
  const pieces = (value: string) => ({ value, unit: 'EA' });
  const create = {
    ...quotationProposal(),
    command: 'assembly_order',
    summary:
      'Assemble 2 × NM-FILLER / A for order SO-00000042. Inventory reserves the components; what is missing shows in the order’s purchase proposal.',
    details: {
      sales_order: { id: salesOrderId, order_number: 'SO-00000042' },
      line: {
        line_id: '0b6f3c4e-8f57-4a43-9d6c-53c4d3a1c003',
        article: 'NM-FILLER / A',
        quantity: pieces('2'),
      },
    },
    permission: 'manufacturing.assembly-order.create',
  };
  const complete = (status = 'pending') => ({
    ...quotationProposal(status),
    command: 'assembly_completion',
    summary:
      'Report 1 of 2 × NM-FILLER / A of assembly order AO-00000007 as finished. The rest waits for components: 1 SPR-2005.',
    details: {
      assembly_order: {
        id: assemblyId,
        assembly_order_number: 'AO-00000007',
      },
      article: 'NM-FILLER / A',
      quantity: pieces('1'),
      components: [],
    },
    permission: 'manufacturing.assembly-order.complete',
  });
  const replies = [
    proposalAnswer({ answer: create.summary, proposal: create }),
    proposalAnswer({
      answer: complete().summary,
      proposal: complete(),
      sources: [
        {
          service: 'manufacturing',
          resource: 'assembly_order',
          id: assemblyId,
          label: 'AO-00000007',
          api: `/v1/manufacturing/assembly-orders/${assemblyId}`,
        },
      ],
    }),
  ];
  await intercept(page, (route) => route.fulfill({ json: replies.shift() }));
  const calls = await routeProposal(page, (route) =>
    route.fulfill({
      status: 201,
      json: {
        proposal: complete('confirmed'),
        replayed: false,
        result: {
          service: 'manufacturing',
          status: 201,
          body: { id: assemblyId, assembly_order_number: 'AO-00000007' },
        },
      },
    }),
  );
  const { prompt, panel } = await open(page, [
    'manufacturing.assembly-order.read',
  ]);
  const scoped = `tenant=${tenant}&organization=${organization}`;

  await ask(prompt, 'Create assembly for order 42');
  const created = panel.getByRole('region', {
    name: 'Prepared: assembly order',
  });
  await expect(created).toContainText('SO-00000042');
  await expect(created).toContainText('NM-FILLER / A');
  await expect(created).toContainText('Quantity: 2 EA');
  await expect(
    created.getByRole('button', { name: 'Create assembly' }),
  ).toBeVisible();

  await ask(prompt, 'Complete assembly 7');
  const finished = panel.getByRole('region', {
    name: 'Prepared: report assembly finished',
  });
  await expect(finished).toContainText('AO-00000007');
  await expect(finished).toContainText('Quantity: 1 EA');
  await expect(
    panel.getByRole('link', { name: 'AO-00000007' }),
  ).toHaveAttribute(
    'href',
    `/manufacturing/assembly-orders/${assemblyId}?${scoped}`,
  );
  await finished.getByRole('button', { name: 'Report finished' }).click();
  await expect(finished.getByRole('status')).toContainText(
    'Applied and saved. AO-00000007',
  );
  await expect(
    finished.getByRole('link', { name: 'Open the assembly order' }),
  ).toHaveAttribute(
    'href',
    `/manufacturing/assembly-orders/${assemblyId}?${scoped}`,
  );
  expect(calls).toEqual([`POST ${confirmation}`]);
});

test('fixture: a prepared note with a reminder is saved with one click', async ({
  page,
}) => {
  const prepared = (status = 'pending') => ({
    ...quotationProposal(status),
    command: 'partner_note',
    summary: 'Note on Example GmbH, reminder on 2027-01-04: Clarify the length',
    details: {
      partner: { id: proposalId, name: 'Example GmbH', code: 'K-1' },
      text: 'Clarify the length',
      remind_on: '2027-01-04',
    },
    permission: 'master-data.partner.read',
  });
  await intercept(page, (route) =>
    route.fulfill({
      json: proposalAnswer({ answer: 'Prepared.', proposal: prepared() }),
    }),
  );
  await routeProposal(page, (route) =>
    route.fulfill({
      status: 201,
      json: {
        proposal: prepared('confirmed'),
        replayed: false,
        result: { service: 'registry', status: 201, body: { id: proposalId } },
      },
    }),
  );
  const { prompt, panel } = await open(page, ['master-data.partner.read']);
  await ask(prompt, 'Can you remind me of Example GmbH next Monday?');
  const card = panel.getByRole('region', { name: 'Prepared: note' });
  await expect(card).toContainText('reminder on 2027-01-04');
  await card.getByRole('button', { name: 'Save note' }).click();
  await expect(card.getByRole('status')).toBeVisible();
});

test('fixture: a prepared service case names the product and opens its file', async ({
  page,
}) => {
  const unit = '0b6f3c4e-8f57-4a43-9d6c-53c4d3a1c009';
  const prepared = (status = 'pending') => ({
    ...quotationProposal(status),
    command: 'service_case',
    summary: 'Open a service case for Packing station PS-7.',
    details: {
      unit: { id: unit, name: 'Packing station', serial_number: 'PS-7' },
      problem: 'Conveyor stops',
      assignee: 'Lars Lager',
      due_on: '2026-12-29',
      last_work: { performed_on: '2026-12-15', reason: 'Motor replaced' },
    },
    permission: 'inventory.instance.change',
  });
  await intercept(page, (route) =>
    route.fulfill({
      json: proposalAnswer({
        answer: prepared().summary,
        proposal: prepared(),
      }),
    }),
  );
  await routeProposal(page, (route) =>
    route.fulfill({
      status: 201,
      json: {
        proposal: prepared('confirmed'),
        replayed: false,
        result: {
          service: 'inventory',
          status: 201,
          body: { id: proposalId, number: 'SF-00000004', instance_id: unit },
        },
      },
    }),
  );
  const { prompt, panel } = await open(page, ['inventory.instance.read']);
  await ask(prompt, 'The conveyor of PS-7 stops');
  const card = panel.getByRole('region', { name: 'Prepared: service case' });
  await expect(card).toContainText('Packing station · PS-7');
  await expect(card).toContainText('Conveyor stops');
  await expect(card).toContainText('Dec 15, 2026 · Motor replaced');
  await card.getByRole('button', { name: 'Create service case' }).click();
  await expect(card.getByRole('status')).toContainText('SF-00000004');
  await expect(
    card.getByRole('link', { name: 'Open product' }),
  ).toHaveAttribute(
    'href',
    `/delivered-units/${unit}?tenant=${tenant}&organization=${organization}`,
  );
});

test('fixture: "Can we deliver order 12 on Friday?" shows the reason and its evidence without a model', async ({
  page,
}) => {
  const order = '00000000-0000-4000-8000-000000028501';
  const purchase = '00000000-0000-4000-8000-000000028511';
  const assembly = '00000000-0000-4000-8000-000000028510';
  const text =
    'No. Order SO-00000012 can be delivered on 2099-01-08 at the earliest, after Friday 2099-01-02. NM-FILLER: 2 assembled in AO-00000001 by 2099-01-08: NM-MOTOR-24 confirmed on PO-00000031 for 2099-01-06, plus 2 days of assembly. The agreed delivery date is 2099-01-07.';
  await intercept(page, (route) =>
    route.fulfill({
      json: {
        kind: 'assistant_answer',
        source: 'deterministic',
        grounding: 'verified',
        answer: text,
        sources: [
          {
            service: 'procurement',
            resource: 'delivery_date_proposal',
            id: order,
            label: 'SO-00000012',
            api: `/v1/procurement/sales-orders/${order}/delivery-date-proposal`,
            ui: `/sales/orders/${order}`,
          },
          {
            service: 'procurement',
            resource: 'purchase_order',
            id: purchase,
            label: 'PO-00000031',
            api: `/v1/procurement/order-purchase-orders/${purchase}`,
            ui: `/sales/orders/${order}`,
          },
          {
            service: 'manufacturing',
            resource: 'assembly_order',
            id: assembly,
            label: 'AO-00000001',
            api: `/v1/manufacturing/assembly-orders/${assembly}`,
          },
        ],
        steps: [
          {
            step: 1,
            tool: 'order_delivery_date',
            arguments: { number: 'SO-00000012' },
            evidence: `/v1/procurement/sales-orders/${order}/delivery-date-proposal`,
            outcome: 'found',
            data: null,
            data_truncated: false,
          },
        ],
      },
    }),
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  const { prompt, panel } = await open(page, ['sales.order.read']);
  await ask(prompt, 'Can we deliver order 12 on Friday?');
  await expect(panel.getByText(text, { exact: true })).toBeVisible();
  await expect(
    panel.getByRole('link', { name: 'AO-00000001' }),
  ).toHaveAttribute(
    'href',
    `/manufacturing/assembly-orders/${assembly}?tenant=${tenant}&organization=${organization}`,
  );
  await expect(
    panel.getByRole('link', { name: 'AO-00000001' }),
  ).toHaveAttribute('title', 'Assembly order');
  await expect(
    panel.getByRole('link', { name: 'PO-00000031' }).last(),
  ).toHaveAttribute(
    'href',
    `/purchase-orders/PO-00000031?tenant=${tenant}&organization=${organization}`,
  );
});

const sourceFile = '00000000-0000-4000-8000-0000000000f1';
function articleProposal(status = 'pending') {
  return {
    id: proposalId,
    command: 'article_registration',
    status,
    summary:
      'From quotation 4711: create article FIX-VALVE "Synthetic valve" as a draft.',
    details: {
      article: {
        sku: 'FIX-VALVE',
        name: 'Synthetic valve',
        lifecycle: 'draft',
      },
      facts: [
        { key: 'supplier_article_number', value: 'SV 24/2' },
        {
          key: 'price',
          value: {
            amount: '412.50',
            currency: 'EUR',
            per: { value: '1', unit: 'EA' },
          },
        },
        { key: 'lead_time_days', value: '21' },
        { key: 'supplier', value: 'SUP-SYN (Synthetic Supplies)' },
      ],
      attributes: [{ name: 'Voltage', value: '24 V DC' }],
      tags: ['Spare part'],
      commercial: {},
      similar: [],
      source: { kind: 'document', id: sourceFile, label: 'Quotation 4711' },
    },
    permission: 'master-data.article.register',
    expires_at: new Date(Date.now() + 24 * 3_600_000).toISOString(),
    confirm: confirmation,
  };
}

test('fixture: an article from a file shows price, supplier, lead time and tags, and says what was not taken over', async ({
  page,
}) => {
  await intercept(page, (route) =>
    route.fulfill({
      json: proposalAnswer({
        answer: articleProposal().summary,
        proposal: articleProposal(),
      }),
    }),
  );
  await routeProposal(page, (route) =>
    route.fulfill({
      status: 201,
      json: {
        proposal: articleProposal('confirmed'),
        replayed: false,
        result: {
          service: 'master-data',
          status: 201,
          body: { id: motor.id, sku: 'FIX-VALVE' },
          incomplete: ['tags'],
        },
      },
    }),
  );
  const { prompt, panel } = await open(page);
  await ask(prompt, 'Create an article from quotation 4711?');
  const proposal = panel.getByRole('region', {
    name: 'Prepared: new article',
  });
  for (const shown of [
    'Supplier article numberSV 24/2',
    'Price in the sourceEUR 412.50',
    'Lead time in days21',
    'SupplierSUP-SYN (Synthetic Supplies)',
    'Attributes in the sourceVoltage: 24 V DC',
    'Suggested tagsSpare part',
  ])
    await expect(proposal).toContainText(shown);
  await proposal.getByRole('button', { name: 'Apply' }).click();
  await expect(proposal.getByRole('status')).toContainText(
    'Applied and saved.',
  );
  await expect(proposal.getByRole('alert')).toHaveText(
    'Created, but not everything was taken over. Add it on the record: tags.',
  );
});

test('fixture: a new company address is prepared, then saved on Apply', async ({
  page,
}) => {
  const summary =
    'Change the company address from Example Road 12, 70173 Stuttgart to Example Road 5, 01067 Dresden.';
  const change = (status = 'pending') => ({
    id: proposalId,
    command: 'company_profile',
    status,
    summary,
    details: {
      address: {
        street: 'Example Road 5',
        postal_code: '01067',
        city: 'Dresden',
        country: 'DE',
      },
      previous_address: {
        street: 'Example Road 12',
        postal_code: '70173',
        city: 'Stuttgart',
        country: 'DE',
      },
    },
    permission: 'master-data.company-profile.write',
    expires_at: new Date(Date.now() + 24 * 3_600_000).toISOString(),
    confirm: confirmation,
  });
  await intercept(page, (route) =>
    route.fulfill({
      json: proposalAnswer({ answer: summary, proposal: change() }),
    }),
  );
  const calls = await routeProposal(page, (route) =>
    route.fulfill({
      status: 200,
      json: {
        proposal: change('confirmed'),
        replayed: false,
        result: { service: 'master-data', status: 200, body: { revision: 4 } },
      },
    }),
  );
  const { prompt, panel } = await open(page, [
    'master-data.company-profile.write',
  ]);
  await prompt.fill('Our address changed to Example Road 5, 01067 Dresden');
  await prompt.press('Control+Enter');
  await expect(panel).toContainText(summary);
  const proposal = panel.getByRole('region', {
    name: 'Prepared: change the company profile',
  });
  expect(calls).toEqual([]);
  await proposal.getByRole('button', { name: 'Apply' }).click();
  await expect(proposal.getByRole('status')).toContainText(
    'Applied and saved.',
  );
  expect(calls).toEqual([`POST ${confirmation}`]);
});

test('fixture: tagging records by words is prepared, then tagged on Tag', async ({
  page,
}) => {
  const tagging = (status = 'pending') => ({
    id: proposalId,
    command: 'record_tagging',
    status,
    summary: 'Tag 2 articles with #Drive: FIX-MOTOR, FIX-SERVO.',
    details: {
      tag: 'Drive',
      new_tag: true,
      resource: 'article',
      records: [
        { id: motor.id, code: 'FIX-MOTOR', name: 'Synthetic motor' },
        { id: sourceFile, code: 'FIX-SERVO', name: 'Synthetic servo drive' },
      ],
    },
    permission: 'master-data.tag.assign',
    expires_at: new Date(Date.now() + 24 * 3_600_000).toISOString(),
    confirm: confirmation,
  });
  await intercept(page, (route) =>
    route.fulfill({
      json: proposalAnswer({
        answer: tagging().summary,
        proposal: tagging(),
      }),
    }),
  );
  const calls = await routeProposal(page, (route) =>
    route.fulfill({
      status: 200,
      json: {
        proposal: tagging('confirmed'),
        replayed: false,
        result: { service: 'master-data', status: 200, body: { items: [] } },
      },
    }),
  );
  const { prompt, panel } = await open(page, ['master-data.tag.assign']);
  await ask(prompt, 'Tag the drives with #Drive?');
  const proposal = panel.getByRole('region', {
    name: 'Prepared: tag records',
  });
  await expect(proposal).toContainText('New tagDrive');
  await expect(proposal).toContainText(
    'Article no.: FIX-SERVO · Article: Synthetic servo drive',
  );
  expect(calls).toEqual([]);
  await proposal.getByRole('button', { name: 'Tag', exact: true }).click();
  await expect(proposal.getByRole('status')).toContainText(
    'Applied and saved.',
  );
  expect(calls).toEqual([`POST ${confirmation}`]);
});

test('fixture: article classes are prepared with their attributes, then created', async ({
  page,
}) => {
  const attribute = (name: string, constraint: object, status = 'new') => ({
    name,
    constraint,
    status,
    required: false,
  });
  const classes = [
    {
      name: 'Commissioning',
      status: 'new',
      attributes: [
        attribute('Duration', { type: 'decimal', unit: 'H' }, 'known'),
        attribute('Place of work', { type: 'text' }),
      ],
    },
    {
      name: 'Maintenance',
      status: 'new',
      attributes: [attribute('Proof', { type: 'boolean' })],
    },
  ];
  const proposal = (status = 'pending') => ({
    id: proposalId,
    command: 'article_classes',
    status,
    summary:
      'Create the article classes Commissioning with Duration (H), Place of work (Text); Maintenance with Proof (yes or no). New attributes: Place of work, Proof. An attribute cannot be changed later.',
    details: { classes },
    permission: 'master-data.classification.define',
    expires_at: new Date(Date.now() + 24 * 3_600_000).toISOString(),
    confirm: confirmation,
  });
  await intercept(page, (route) =>
    route.fulfill({
      json: proposalAnswer({
        answer: proposal().summary,
        proposal: proposal(),
      }),
    }),
  );
  const calls = await routeProposal(page, (route) =>
    route.fulfill({
      status: 201,
      json: {
        proposal: proposal('confirmed'),
        replayed: false,
        result: { service: 'master-data', status: 201, body: { classes } },
      },
    }),
  );
  const { prompt, panel } = await open(page, [
    'master-data.classification.define',
    'master-data.classification.read',
  ]);
  await ask(prompt, 'Which classes do our services need? Create them.');
  const card = panel.getByRole('region', { name: 'Prepared: article classes' });
  await expect(card.getByRole('listitem')).toHaveText([
    /Commissioning · Attributes: Duration, Place of work/,
    /Maintenance · Attributes: Proof/,
  ]);
  if (process.env['SHOT'])
    await page.screenshot({ path: `${process.env['SHOT']}classes.png` });
  await card.getByRole('button', { name: 'Create', exact: true }).click();
  await expect(card.getByRole('status')).toContainText(
    'Commissioning, Maintenance',
  );
  await expect(
    card.getByRole('link', { name: 'Open article classes' }),
  ).toHaveAttribute('href', /^\/products\/classifications\?/);
  expect(calls).toEqual([`POST ${confirmation}`]);
});

test('fixture: an export the assistant prepared is one button, never a path', async ({
  page,
}) => {
  await intercept(page, (route) =>
    route.fulfill({
      json: {
        ...invoiceAnswers.export,
        answer: 'Orders, only open: 14 rows as Excel. Download the file here.',
        result: {
          kind: 'table_export',
          columns: [
            { key: 'content', label: 'Content', type: 'text' },
            { key: 'rows', label: 'Rows', type: 'number' },
            { key: 'format', label: 'Format', type: 'text' },
            { key: 'status', label: 'Status', type: 'text' },
            { key: 'file', label: 'File', type: 'text' },
          ],
          rows: [
            {
              content: '',
              rows: 14,
              format: 'xlsx',
              status: 'ready',
              file: '/v1/sales/order-directory/combined/export?open=true&format=xlsx',
            },
          ],
          total: 1,
          query: {
            tool: 'table_export',
            arguments: { table: 'orders', only: 'open' },
          },
        },
      },
    }),
  );
  const asked: string[] = [];
  await page.route('**/order-directory/combined/export?*', (route) => {
    asked.push(new URL(route.request().url()).search);
    return route.fulfill({
      contentType: 'application/octet-stream',
      headers: {
        'Content-Disposition': 'attachment; filename="Orders-2026-12-22.xlsx"',
        'Nabs-Rows': '14',
      },
      body: 'x',
    });
  });
  const { prompt, panel } = await open(page, ['sales.order.read']);
  await ask(prompt, 'Export all open orders as Excel');
  await expect(panel).toContainText('Orders, only open: 14 rows as Excel.');
  await expect(panel).not.toContainText('/v1/');
  await expect(panel.getByRole('table')).toHaveCount(0);
  const download = page.waitForEvent('download');
  await panel.getByRole('button', { name: 'Download file (Excel)' }).click();
  expect((await download).suggestedFilename()).toBe('Orders-2026-12-22.xlsx');
  expect(asked).toEqual(['?open=true&format=xlsx&language=en']);
});

const supplier = { id: customerId, code: 'SUP-SYN', name: 'Synthetic Supply' };
const customer = { ...supplier, code: 'CUS-SYN', name: 'Synthetic Handling' };
const mailText = {
  to: 'office@synthetic.example',
  subject: 'Your document',
  text: 'Good day,\n\nplease find our document attached.',
};
const restock = [
  {
    sku: 'FIX-DRIVE',
    name: 'Synthetic drive',
    quantity: { value: '3', unit: 'EA' },
  },
];
test('fixture: the assistant goes on by itself once the person confirmed', async ({
  page,
}) => {
  const asked: Record<string, unknown>[] = [];
  await intercept(page, (route) => {
    asked.push(route.request().postDataJSON());
    return route.fulfill({
      json:
        asked.length === 1
          ? proposalAnswer({
              proposal: quotationProposal(),
              next: 'issue the quotation',
            })
          : proposalAnswer({ answer: 'Until when is it valid?' }),
    });
  });
  await routeProposal(page, (route) =>
    route.fulfill({
      status: 201,
      json: {
        proposal: quotationProposal('confirmed'),
        replayed: false,
        result: {
          service: 'sales',
          status: 201,
          body: { id: quotationId, quotation_number: null },
        },
      },
    }),
  );
  const { prompt, panel } = await open(page);
  await ask(prompt, 'Can you quote two drives and issue it?');
  await expect(panel).toContainText(
    'After you apply it, I go on: issue the quotation',
  );
  expect(asked).toHaveLength(1);
  await panel.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(panel).toContainText('Until when is it valid?');
  expect(asked.map(({ text }) => text)).toEqual([
    'Can you quote two drives and issue it?',
    'Go on: issue the quotation',
  ]);
  expect(asked[1]['session_id']).toBe(asked[0]['session_id']);
  await expect(panel).not.toContainText('After you apply it');
});

for (const { command, details, title, shows, confirm, body, named, opens } of [
  {
    command: 'stock_purchase_order',
    details: { supplier, lines: restock },
    title: 'Prepared: draft purchase orders',
    shows: ['Synthetic Supply (SUP-SYN)', 'Article no.: FIX-DRIVE'],
    confirm: 'Apply',
    body: { purchase_order_id: quotationId },
    opens: ['Open purchase order', '/purchase-orders/'],
  },
  {
    command: 'reorder_purchase_orders',
    details: {
      purchase_orders: [
        {
          supplier,
          lines: restock,
          total: { amount: '75.00', currency: 'EUR' },
          expected_date: '2027-01-12',
        },
      ],
      unresolved: [],
    },
    title: 'Prepared: draft purchase orders',
    shows: ['Synthetic Supply (SUP-SYN)', 'Total EUR 75.00'],
    confirm: 'Apply',
    body: { purchase_orders: [] },
    opens: null,
  },
  {
    command: 'goods_receipt',
    details: {
      purchase_order: {
        id: quotationId,
        purchase_order_number: 'PO-00000007',
      },
      supplier,
      lines: [
        {
          sku: 'PLT-1',
          ordered: { value: '2', unit: 'EA' },
          received: { value: '1', unit: 'EA' },
          open: { value: '1', unit: 'EA' },
        },
      ],
    },
    title: 'Prepared: goods receipt',
    shows: ['Ordered: 2', 'Already received: 1', 'Booking now: 1'],
    confirm: 'Apply',
    body: {},
    opens: null,
  },
  {
    command: 'goods_receipt',
    details: {
      purchase_order: {
        id: quotationId,
        purchase_order_number: 'PO-00000007',
      },
      supplier,
      lines: [
        {
          sku: 'PLT-1',
          ordered: { value: '10', unit: 'EA' },
          received: { value: '0', unit: 'EA' },
          open: { value: '10', unit: 'EA' },
          quantity: { value: '8', unit: 'EA' },
        },
      ],
    },
    title: 'Prepared: goods receipt',
    shows: ['Ordered: 10', 'Booking now: 8'],
    confirm: 'Apply',
    body: {},
    opens: null,
  },
  {
    command: 'quotation_issue',
    details: {
      quotation: { id: quotationId, revision: 1 },
      customer,
      lines: [{ sku: 'PLT-1', quantity: { value: '2', unit: 'EA' } }],
      total: { amount: '75.00', currency: 'EUR' },
    },
    title: 'Prepared: issue the quotation',
    shows: ['Article no.: PLT-1', 'Total: EUR 75.00'],
    confirm: 'Apply',
    body: { id: quotationId, quotation_number: 'SQ-00000012' },
    named: 'SQ-00000012',
    opens: ['Open the quotation', '/sales/quotations/'],
  },
  {
    command: 'purchase_order_issue',
    details: {
      purchase_order: { id: quotationId },
      supplier,
      lines: [{ sku: 'PLT-1', quantity: { value: '2', unit: 'EA' } }],
      total: { amount: '75.00', currency: 'EUR' },
    },
    title: 'Prepared: issue the purchase order',
    shows: ['Synthetic Supply (SUP-SYN)', 'Total: EUR 75.00'],
    confirm: 'Apply',
    body: {
      purchase_order_id: quotationId,
      purchase_order_number: 'PO-00000007',
    },
    named: 'PO-00000007',
    opens: ['Open purchase order', '/purchase-orders/'],
  },
  {
    command: 'bill_of_materials',
    details: {
      article: { sku: 'FIX-DRIVE', name: 'Drive' },
      lines: [
        { sku: 'PLT-1', name: 'Plate', quantity: { value: '4', unit: 'EA' } },
      ],
    },
    title: 'Prepared: draft bill of materials',
    shows: ['Article no.: PLT-1', 'Quantity: 4'],
    confirm: 'Apply',
    body: { sku: 'FIX-DRIVE', revision: 'draft' },
    named: 'FIX-DRIVE',
    opens: [
      'Open the bill of materials',
      '/manufacturing/boms/',
      'FIX-DRIVE/draft',
    ],
  },
  {
    command: 'quotation_mail',
    details: {
      quotation: { id: quotationId, quotation_number: 'SQ-00000012' },
      customer,
      ...mailText,
    },
    title: 'Prepared: mail',
    shows: ['SQ-00000012', mailText.to, 'please find our document attached.'],
    confirm: 'Send mail',
    body: {
      state: 'sent',
      about: { kind: 'sales-quotation', id: quotationId },
    },
    opens: ['Open the quotation', '/sales/quotations/'],
  },
  {
    command: 'invoice_mail',
    details: {
      invoice: { id: quotationId, invoice_number: 'INV-00000012' },
      customer,
      ...mailText,
      files: ['INV-00000012.pdf', 'INV-00000012.xml'],
    },
    title: 'Prepared: mail',
    shows: [
      'INV-00000012',
      mailText.to,
      'please find our document attached.',
      'INV-00000012.pdf, INV-00000012.xml',
    ],
    confirm: 'Send mail',
    body: { state: 'sent', about: { kind: 'sales-invoice', id: quotationId } },
    opens: ['Open the invoice', '/sales/invoices/'],
  },
  {
    command: 'purchase_order_mail',
    details: {
      purchase_order: {
        id: quotationId,
        purchase_order_number: 'PO-00000007',
      },
      supplier,
      ...mailText,
    },
    title: 'Prepared: mail',
    shows: ['PO-00000007', mailText.to, 'please find our document attached.'],
    confirm: 'Send mail',
    // The owner answers 201 for a mail the server refused, too.
    body: {
      state: 'failed',
      error: 'mailbox unavailable',
      about: { kind: 'order-purchase-order', id: quotationId },
    },
    opens: ['Open purchase order', '/purchase-orders/'],
  },
] as const)
  test(`fixture: a prepared ${command} (${shows[0]}) is shown and carried out only on ${confirm}`, async ({
    page,
  }) => {
    const proposal = (status = 'pending') => ({
      ...quotationProposal(status),
      command,
      summary: 'Synthetic summary.',
      details,
      permission: title.endsWith('mail')
        ? 'documents.mail.send'
        : 'procurement.purchase-order.draft.write',
    });
    await intercept(page, (route) =>
      route.fulfill({
        json: proposalAnswer({
          answer: 'Synthetic summary.',
          proposal: proposal(),
        }),
      }),
    );
    const calls = await routeProposal(page, (route) =>
      route.fulfill({
        status: 201,
        json: {
          proposal: proposal('confirmed'),
          replayed: false,
          result: { service: 'documents', status: 201, body },
        },
      }),
    );
    const { prompt, panel } = await open(page);
    await ask(prompt, 'Prepare the synthetic step?');
    const card = panel.getByRole('region', { name: title });
    for (const text of shows) await expect(card).toContainText(text);
    expect(calls).toEqual([]);
    await card.getByRole('button', { name: confirm, exact: true }).click();
    if (command === 'purchase_order_mail')
      await expect(card.getByRole('alert')).toHaveText(
        'The mail could not be sent: mailbox unavailable',
      );
    // A record that gets its number only now is named with it.
    else
      await expect(card.getByRole('status')).toHaveText(
        ['Applied and saved.', named].filter(Boolean).join(' '),
      );
    if (opens)
      await expect(card.getByRole('link', { name: opens[0] })).toHaveAttribute(
        'href',
        new RegExp(`^${opens[1]}${opens[2] ?? quotationId}\\?`),
      );
    expect(calls).toEqual([`POST ${confirmation}`]);
  });
