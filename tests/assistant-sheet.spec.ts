import { expect, test, type Page, type Route } from '@playwright/test';
import { openFixtureWorkspace, scope } from './support/fixture';
import { assistantPrompt, assistantSheet } from './support/workspace-search';

// The assistant sheet: context, starter questions, proposals with Edit,
// files dropped into the chat and open proposals on the start page.
// Synthetic data only.
const query = `tenant=${scope.tenant_id}&organization=${scope.organization_id}`;
const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const visit = (page: Page, path: string) =>
  page.evaluate((target) => {
    history.pushState(null, '', target);
    dispatchEvent(new PopStateEvent('popstate'));
  }, path);
const goals = '/v1/workspace/goals';
const conversation = (page: Page) =>
  assistantSheet(page).getByRole('region', { name: 'Workspace conversation' });

function answer(text: string, extra: Record<string, unknown> = {}) {
  return {
    kind: 'assistant_answer',
    source: 'deterministic',
    grounding: 'verified',
    answer: text,
    sources: [],
    steps: [],
    ...extra,
  };
}

const articleProposal = {
  id: id(51),
  status: 'pending',
  expires_at: new Date(Date.now() + 86_400_000).toISOString(),
  confirm: `/v1/workspace/proposals/${id(51)}/confirmation`,
  command: 'article_registration',
  summary: 'Artikel MV-24-2 „Magnetventil 24 V DC“ als Entwurf anlegen.',
  permission: 'master-data.article.register',
  details: {
    article: { sku: 'MV-24-2', name: 'Magnetventil 24 V DC' },
    facts: [
      { key: 'supplier_article_number', value: 'MV 24/2' },
      {
        key: 'price',
        value: {
          amount: '1234.50',
          currency: 'EUR',
          per: { value: '1', unit: 'EA' },
        },
      },
      { key: 'lead_time_days', value: '21' },
      { key: 'supplier', value: 'L-30018 (Beispielwerk Ventile GmbH)' },
    ],
    commercial: {
      kind: 'bought_in_part',
      preferred_supplier: { partner_id: id(61), lead_time_days: 21 },
    },
    tags: ['ersatzteil'],
    similar: [],
  },
};

async function open(
  page: Page,
  baseURL: string | undefined,
  respond: (route: Route, url: URL) => Promise<void> | undefined,
  permissions: string[] = [],
) {
  await openFixtureWorkspace(
    page,
    baseURL,
    ['master-data.article.read', 'master-data.partner.read', ...permissions],
    respond,
    [],
    { settings: { workspaceAssistant: true } },
  );
  await page.route(`**${goals}`, (route) =>
    route.request().method() === 'HEAD'
      ? route.fulfill({
          status: 204,
          headers: { 'X-Nabs-Workspace-Assistant-Contract': 'assistant-v1' },
        })
      : route.fallback(),
  );
}

test('the sheet offers starter questions, names the record and keeps the conversation', async ({
  page,
  baseURL,
}) => {
  const asked: string[] = [];
  const partner = {
    id: id(71),
    ...scope,
    created_by: id(901),
    schema_version: 1,
    revision: 1,
    code: 'K-10001',
    name: 'Zarwenko Prüftechnik',
    roles: ['customer'],
  };
  await open(page, baseURL, (route, url) => {
    const request = route.request();
    if (request.method() === 'GET' && url.pathname === `/v1/partners/${id(71)}`)
      return route.fulfill({ json: partner });
    if (request.method() === 'POST' && url.pathname === goals) {
      const { text } = request.postDataJSON() as { text: string };
      asked.push(text);
      return route.fulfill({ json: answer(`Antwort auf: ${text}`) });
    }
    return undefined;
  });

  // The start page opens the assistant with questions for the day.
  await page.getByRole('button', { name: 'Ask the assistant' }).click();
  const sheet = assistantSheet(page);
  await expect(sheet.getByRole('heading', { name: 'Assistant' })).toBeVisible();
  await expect(
    sheet
      .getByRole('list', { name: 'Suggested questions' })
      .getByRole('button'),
  ).toHaveText([
    'What is important today?',
    'Which orders are at risk?',
    'Which parts are missing?',
  ]);
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();

  // On a partner the record is the context, shown as a removable chip.
  await visit(page, `/partners/${id(71)}?${query}`);
  await expect(page.getByRole('heading', { name: partner.name })).toBeVisible();
  await page
    .locator('nabs-workspace-goal')
    .getByRole('button', { name: 'Ask the assistant' })
    .click();
  await expect(sheet).toContainText('K-10001');
  await sheet
    .getByRole('button', { name: 'What is going on with this partner?' })
    .click();
  await expect(conversation(page)).toContainText(
    'Antwort auf: What is going on with this partner? (K-10001)',
  );
  // The question shows as asked; the number goes along.
  await expect(
    conversation(page).getByRole('heading', {
      name: 'What is going on with this partner?',
    }),
  ).toBeVisible();

  await sheet.getByRole('button', { name: 'Ask without this record' }).click();
  await expect(
    sheet.getByRole('button', { name: 'Ask without this record' }),
  ).toHaveCount(0);
  await assistantPrompt(page).fill('Which orders are open?');
  await assistantPrompt(page).press('Enter');
  await expect(conversation(page)).toContainText(
    'Antwort auf: Which orders are open?',
  );
  expect(asked).toEqual([
    'What is going on with this partner? (K-10001)',
    'Which orders are open?',
  ]);

  // The conversation stays for this person after a reload.
  await page.reload();
  await page
    .locator('nabs-workspace-goal')
    .getByRole('button', { name: 'Ask the assistant' })
    .click();
  await expect(conversation(page)).toContainText(
    'Antwort auf: Which orders are open?',
  );
  await sheet.getByRole('button', { name: 'Clear conversation' }).click();
  await expect(conversation(page)).not.toContainText('Antwort auf');
});

test('a result table it cannot show keeps the answer text; the technical key is left out', async ({
  page,
  baseURL,
}) => {
  const columns = [
    ['fact', 'Fact', 'text'],
    ['label', 'What', 'text'],
    ['year', 'Year', 'number'],
    ['count', 'Count', 'number'],
    ['of', 'Of', 'number'],
    ['percent', 'Percent', 'number'],
    ['amount', 'Amount', 'money'],
    ['outstanding', 'Outstanding', 'money'],
    ['overdue', 'Overdue', 'number'],
    ['record', 'Number', 'text'],
    ['due', 'Due', 'date'],
    ['next', 'Next step', 'text'],
    ['key', 'Key', 'text'],
  ].map(([key, label, type]) => ({ key, label, type }));
  const table = (rows: Record<string, unknown>[]) => ({
    columns,
    rows,
    total: rows.length,
    kind: 'partner_file',
  });
  await open(page, baseURL, (route, url) => {
    const request = route.request();
    if (request.method() !== 'POST' || url.pathname !== goals) return undefined;
    const { text } = request.postDataJSON() as { text: string };
    return route.fulfill({
      json: text.includes('K-99999')
        ? answer('Ein Partner K-99999 ist nicht sichtbar.', {
            result: table([]),
          })
        : text.includes('K-10001')
          ? answer('Zarwenko hat einen offenen Auftrag über 72.179,10 EUR.', {
              result: table([
                {
                  fact: 'partner',
                  label: 'K-10001 Zarwenko',
                  key: 'customer',
                },
                {
                  fact: 'order',
                  record: 'SO-00000015',
                  amount: { amount: '72179.10', currency: 'EUR' },
                },
              ]),
            })
          : answer('Diese Tabelle hat zu viele Spalten.', {
              result: {
                ...table([]),
                columns: [...columns, ...columns].map((column, index) => ({
                  ...column,
                  key: `${column.key}${index}`,
                })),
              },
            }),
    });
  });
  await page.getByRole('button', { name: 'Ask the assistant' }).click();
  const prompt = assistantPrompt(page);
  await prompt.fill('What is going on with customer K-10001?');
  await prompt.press('Enter');
  await expect(conversation(page)).toContainText(
    'Zarwenko hat einen offenen Auftrag über 72.179,10 EUR.',
  );
  const shown = conversation(page).getByRole('table');
  // Only columns with a value.
  await expect(shown.getByRole('columnheader')).toHaveText([
    /Fact/,
    /What/,
    /Amount/,
    /Number/,
  ]);
  await expect(
    shown.getByRole('columnheader', { name: 'Key', exact: true }),
  ).toHaveCount(0);

  await prompt.fill('What is going on with customer K-99999?');
  await prompt.press('Enter');
  await expect(conversation(page)).toContainText(
    'Ein Partner K-99999 ist nicht sichtbar.',
  );
  await prompt.fill('And the whole history?');
  await prompt.press('Enter');
  await expect(conversation(page)).toContainText(
    'Diese Tabelle hat zu viele Spalten.',
  );
  await expect(conversation(page)).not.toContainText(
    'The assistant gave no usable answer. Please ask again.',
  );
});

test('Edit opens the new article page filled from the proposal and discards the proposal', async ({
  page,
  baseURL,
}) => {
  const cancelled: string[] = [];
  await open(
    page,
    baseURL,
    (route, url) => {
      const request = route.request();
      if (request.method() === 'POST' && url.pathname === goals)
        return route.fulfill({
          json: answer(articleProposal.summary, { proposal: articleProposal }),
        });
      if (
        request.method() === 'DELETE' &&
        url.pathname === `/v1/workspace/proposals/${id(51)}`
      ) {
        cancelled.push(url.pathname);
        return route.fulfill({ status: 204 });
      }
      return undefined;
    },
    [
      'master-data.article.register',
      'master-data.article-commercial.write',
      'master-data.partner.read',
    ],
  );
  await page.getByRole('button', { name: 'Ask the assistant' }).click();
  await assistantPrompt(page).fill('Create the valve MV-24-2 as an article');
  await assistantPrompt(page).press('Enter');
  const card = conversation(page).getByRole('region', {
    name: 'Prepared: new article',
  });
  await expect(card).toContainText('Valid until');
  await expect(card).toContainText(/\((24|23) h left\)/);
  await expect(card.getByRole('button')).toHaveText([
    'Apply',
    'Edit',
    'Discard',
  ]);
  await card.getByRole('button', { name: 'Edit' }).click();

  await expect(page).toHaveURL(/\/products\/new\?/);
  await expect(assistantSheet(page)).toBeHidden();
  await expect(
    page.getByText('Filled in from the assistant’s proposal.'),
  ).toBeVisible();
  await expect(page.locator('#sku')).toHaveValue('MV-24-2');
  await expect(page.locator('#name')).toHaveValue('Magnetventil 24 V DC');
  await page.getByRole('tab', { name: 'Prices and supplier' }).click();
  await expect(page.locator('#new-article-supplier')).toHaveValue(
    'Beispielwerk Ventile GmbH',
  );
  await expect(page.locator('#new-article-supplier-number')).toHaveValue(
    'MV 24/2',
  );
  expect(cancelled).toEqual([`/v1/workspace/proposals/${id(51)}`]);
});

test('a file dropped into the chat lands in the inbox and the assistant proposes', async ({
  page,
  baseURL,
}) => {
  const documentId = id(31);
  const asked: unknown[] = [];
  let declared: Record<string, unknown> = {};
  const upload = (state: string) => ({
    upload_id: id(41),
    document_id: documentId,
    state,
    expected_version: 0,
    file_name: declared['file_name'],
    media_type: declared['media_type'],
    size_bytes: declared['size_bytes'],
    sha256: declared['sha256'],
    content_path: `/v1/documents/uploads/${id(41)}/content`,
    expires_at: '2099-01-01T00:00:00Z',
    version: state === 'released' ? 1 : null,
    reason: null,
  });
  const version = () => ({
    document_id: documentId,
    version: 1,
    file_name: declared['file_name'],
    media_type: declared['media_type'],
    size_bytes: declared['size_bytes'],
    sha256: declared['sha256'],
    released_at: '2026-12-21T08:12:00Z',
    released_by: id(901),
    released_by_name: 'Sam Example',
  });
  const document = {
    document_id: documentId,
    title: 'Angebot-4711',
    description: null,
    category: null,
    revision: 1,
    references: [],
    current: {
      version: 1,
      file_name: 'Angebot-4711.pdf',
      media_type: 'application/pdf',
      size_bytes: 1200,
      released_at: '2026-12-21T08:12:00Z',
      released_by: id(901),
      released_by_name: 'Sam Example',
    },
    created_at: '2026-12-21T08:12:00Z',
    updated_at: '2026-12-21T08:12:00Z',
  };
  await open(
    page,
    baseURL,
    (route, url) => {
      const request = route.request();
      const method = request.method();
      const path = url.pathname;
      if (method === 'POST' && path === '/v1/documents/uploads') {
        declared = request.postDataJSON() as Record<string, unknown>;
        return route.fulfill({ status: 201, json: upload('staged') });
      }
      if (method === 'PUT' && path.endsWith('/content'))
        return route.fulfill({ json: upload('stored') });
      if (method === 'POST' && path.endsWith('/finalize'))
        return route.fulfill({
          status: 201,
          json: { document, version: version() },
        });
      if (method === 'GET' && path === `/v1/documents/${documentId}`)
        return route.fulfill({ json: document });
      if (method === 'GET' && path === `/v1/documents/${documentId}/versions/1`)
        return route.fulfill({ json: version() });
      if (method === 'POST' && path === goals) {
        asked.push(request.postDataJSON());
        return route.fulfill({
          json: answer(articleProposal.summary, { proposal: articleProposal }),
        });
      }
      return undefined;
    },
    [
      'documents.document.read',
      'documents.version.read',
      'documents.upload',
      'master-data.article.register',
    ],
  );
  await page.getByRole('button', { name: 'Ask the assistant' }).click();
  const sheet = assistantSheet(page);
  const files = await page.evaluateHandle(() => {
    const transfer = new DataTransfer();
    transfer.items.add(
      new File(
        ['%PDF-1.4\n% synthetic quotation\n%%EOF\n'],
        'Angebot-4711.pdf',
        {
          type: 'application/pdf',
        },
      ),
    );
    return transfer;
  });
  await sheet.dispatchEvent('dragenter', { dataTransfer: files });
  await expect(
    sheet.getByText('Drop the file to store it in your inbox'),
  ).toBeVisible();
  await sheet.dispatchEvent('drop', { dataTransfer: files });
  await expect(sheet.getByText('Angebot-4711.pdf')).toBeVisible();
  expect(asked).toEqual([]);
  await assistantPrompt(page).fill('Order this');
  await sheet.getByRole('button', { name: 'Send' }).click();
  await expect(
    conversation(page).getByRole('region', { name: 'Prepared: new article' }),
  ).toBeVisible();
  await expect(
    conversation(page).getByRole('heading', {
      name: 'Order this: Angebot-4711.pdf',
    }),
  ).toBeVisible();
  expect(declared).toMatchObject({ file_name: 'Angebot-4711.pdf' });
  expect(asked).toEqual([
    expect.objectContaining({
      text: 'Order this',
      document_id: documentId,
    }),
  ]);
});

test('open proposals appear under Today and open in the sheet', async ({
  page,
  baseURL,
}) => {
  await open(page, baseURL, (route, url) => {
    const request = route.request();
    if (request.method() !== 'GET') return undefined;
    if (url.pathname === '/v1/workspace/today')
      return route.fulfill({
        json: {
          view: 'sales',
          default: 'sales',
          views: ['sales'],
          incomplete: [],
          items: [
            {
              id: `assistant-proposal:${id(51)}`,
              kind: 'assistant-proposal',
              record: { kind: 'workspace-proposal', id: id(51) },
              area: 'own',
              title: {
                key: 'task.assistant-proposal',
                params: {},
                text: 'Confirm: create article MV-24-2',
              },
              severity: 'info',
              impact: 10,
            },
          ],
        },
      });
    if (url.pathname === `/v1/workspace/proposals/${id(51)}`)
      return route.fulfill({ json: articleProposal });
    return undefined;
  });
  const today = page.getByRole('region', { name: /^Today/ });
  await expect(today).toContainText('Confirm: create article MV-24-2');
  await today
    .getByRole('button', { name: 'Review: Confirm: create article MV-24-2' })
    .click();
  const card = conversation(page).getByRole('region', {
    name: 'Prepared: new article',
  });
  await expect(card).toContainText('Valid until');
  await expect(card.getByRole('button', { name: 'Apply' })).toBeVisible();
});

test('a link from the person’s own AI program opens its proposal once', async ({
  page,
  baseURL,
}) => {
  await open(
    page,
    baseURL,
    (route, url) => {
      if (
        route.request().method() === 'GET' &&
        url.pathname === `/v1/workspace/proposals/${id(51)}`
      )
        return route.fulfill({
          json: {
            ...articleProposal,
            details: { ...articleProposal.details, program: 'Notebook helper' },
          },
        });
      return undefined;
    },
    ['master-data.article.register'],
  );
  await visit(page, `/?proposal=${id(51)}&${query}`);
  const card = conversation(page).getByRole('region', {
    name: 'Prepared: new article',
  });
  await expect(card).toContainText(
    'Prepared by your AI program “Notebook helper”.',
  );
  await expect(card.getByRole('button', { name: 'Apply' })).toBeVisible();
  // The address no longer opens it, so a reload does not either.
  await expect(page).toHaveURL(/\/$/);

  // Another account's company is never opened silently.
  await page.keyboard.press('Escape');
  await visit(
    page,
    `/?proposal=${id(51)}&tenant=${id(1)}&organization=${id(2)}`,
  );
  await expect(
    page.getByText('a company you cannot open with this account'),
  ).toBeVisible();
  await expect(assistantSheet(page)).toBeHidden();
});
