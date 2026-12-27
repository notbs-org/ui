import { createHash } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import {
  motorDatasheet,
  openArticleDocuments,
} from './support/article-datasheet';
import { openFixtureWorkspace, scope } from './support/fixture';
import { openWorkspaceAccess } from './support/workspace-preferences';
import { openPageFilters, workspaceGoal } from './support/workspace-search';

const root = '/v1/documents';
const date = '2026-12-13T16:30:00Z';
const motor = {
  id: '0136151f-6ef9-4cd7-b7bc-2e5e14ba3d07',
  sku: 'REF-48V',
  name: '48 V reference motor',
  revision: 3,
};
const drive = {
  id: '6b0f3d55-3f5a-4a52-9d1e-2b8f3b7d9a10',
  sku: 'REF-DRIVE',
  name: 'Reference drive module',
  revision: 1,
};
const actor = 'b068aac8-d2e9-4eba-bd35-d0fbadc70d34';
const reader = [
  'master-data.article.read',
  'documents.document.read',
  'documents.version.read',
];
const categories = [
  { code: 'datasheet', name: 'Datasheet', description: null, created_at: date },
  {
    code: 'test-report',
    name: 'Test report',
    description: null,
    created_at: date,
  },
];
const pdf = motorDatasheet('A');
const csv = Buffer.from('rpm,nm\n1000,2.4\n');

interface DocumentFixture {
  document_id: string;
  title: string;
  description: string | null;
  category: string | null;
  revision: number;
  current: {
    version: number;
    file_name: string;
    media_type: string;
    size_bytes: number;
  };
  references: { kind: string; id: string; linked_at: string }[];
  created_at: string;
  updated_at: string;
}

function documentRecord(
  id: string,
  title: string,
  file: { name: string; type: string; size: number },
  references: string[],
  extra: Record<string, unknown> = {},
) {
  return {
    document_id: id,
    title,
    description: null,
    category: null,
    revision: 1,
    current: {
      version: 1,
      file_name: file.name,
      media_type: file.type,
      size_bytes: file.size,
    },
    references: references.map((ref) => ({
      kind: 'article',
      id: ref,
      linked_at: date,
    })),
    created_at: date,
    updated_at: date,
    ...extra,
  } as DocumentFixture;
}

const datasheet = documentRecord(
  'c3eb20ba-bda8-4737-84f3-f354367beb55',
  'Reference motor datasheet',
  { name: pdf.name, type: pdf.mimeType, size: pdf.buffer.length },
  [motor.id],
  { category: 'datasheet' },
);
const testLog = documentRecord(
  '4d2e7d0a-6a6b-4f0e-8a51-3f8c2b0d6e21',
  'Winding test log',
  { name: 'winding.csv', type: 'text/csv', size: csv.length },
  [motor.id, drive.id],
  { category: 'test-report' },
);
const version = (record: DocumentFixture, sha: string) => ({
  ...record.current,
  document_id: record.document_id,
  sha256: sha,
  released_at: date,
  released_by: actor,
});
const sha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

// A record's card opens the preview; the full document is linked from there.
async function openFromPreview(page: Page, title: string) {
  await page.getByRole('button', { name: new RegExp(`^${title}`) }).click();
  await page
    .getByRole('dialog', { name: title })
    .getByRole('link', { name: 'Open document' })
    .click();
}

async function openDocuments(page: Page) {
  await page
    .getByRole('navigation', { name: 'Modules' })
    .getByRole('link', { name: 'Documents' })
    .click();
}

test('fixture: the central overview finds readable documents with owner-supported filters', async ({
  page,
  baseURL,
}) => {
  const queries: Record<string, string>[] = [];
  const unexpected = await openFixtureWorkspace(
    page,
    baseURL,
    [...reader, 'documents.directory.read'],
    async (route, url) => {
      const key = `${route.request().method()} ${url.pathname}`;
      if (key === `GET ${root}/categories`)
        return route.fulfill({ json: categories });
      if (key === `GET ${root}`) {
        const query = Object.fromEntries(url.searchParams);
        queries.push(query);
        const rows = [datasheet, testLog].filter(
          (row) =>
            (!query['category'] || row.category === query['category']) &&
            (!query['media_type'] ||
              row.current.media_type === query['media_type']) &&
            (!query['q'] ||
              row.title.toLowerCase().includes(query['q'].toLowerCase())),
        );
        return route.fulfill({ json: { items: rows, next_cursor: null } });
      }
      if (key === `GET ${root}/${testLog.document_id}`)
        return route.fulfill({ json: testLog });
      if (key === `GET ${root}/${testLog.document_id}/versions`)
        return route.fulfill({ json: [version(testLog, sha(csv))] });
      if (key === `GET /v1/articles/${motor.id}`)
        return route.fulfill({ json: motor });
      if (key === `GET /v1/articles/${drive.id}`)
        return route.fulfill({ json: drive });
      return undefined;
    },
  );
  await openDocuments(page);
  await expect(
    page.getByRole('heading', { name: 'Documents', level: 1 }),
  ).toBeVisible();
  const table = page.getByRole('table', {
    name: 'Documents in this organization',
  });
  await expect(table.getByRole('row')).toHaveCount(3);
  await expect(
    page.getByRole('button', { name: /Search documents/ }),
  ).toBeVisible();
  await expect(
    table.getByRole('row', { name: /Winding test log/ }),
  ).toContainText('Test report');
  await expect(
    table.getByRole('row', { name: /Winding test log/ }),
  ).toContainText('CSV table');
  await expect(table).not.toContainText(testLog.document_id);
  expect(queries[0]).toEqual({ limit: '25' });

  // The header search keeps the chosen filter and the verified scope in the link.
  const filters = await openPageFilters(page);
  await filters.getByLabel('Category').selectOption('test-report');
  const goal = workspaceGoal(page);
  await goal.fill('winding');
  await goal.press('Enter');
  await expect(page).toHaveURL(
    `/documents?tenant=${scope.tenant_id}&organization=${scope.organization_id}&q=winding&category=test-report`,
  );
  await expect
    .poll(() => queries.at(-1))
    .toEqual({ q: 'winding', category: 'test-report', limit: '25' });

  // A bookmarked filter link reads exactly what Documents supports.
  const bookmark = `/documents?tenant=${scope.tenant_id}&organization=${scope.organization_id}&q=winding&category=test-report&type=text%2Fcsv`;
  await page.goto(bookmark);
  await expect(page.getByText('Sign in to see documents.')).toBeVisible();
  await openWorkspaceAccess(page);
  await page.locator('#credential').fill('synthetic-walkthrough');
  await page.locator('#credential').press('Enter');
  await page
    .getByRole('link', { name: 'Return to the requested view' })
    .click();
  await expect(page).toHaveURL(bookmark);
  await expect(page.getByRole('button', { name: /“winding”/ })).toBeVisible();
  await expect
    .poll(() => queries.at(-1))
    .toEqual({
      q: 'winding',
      category: 'test-report',
      media_type: 'text/csv',
      limit: '25',
    });
  await page.getByRole('button', { name: /Remove filter.*Category/ }).click();
  await expect
    .poll(() => queries.at(-1))
    .toEqual({ q: 'winding', media_type: 'text/csv', limit: '25' });

  await page.getByRole('link', { name: 'Winding test log' }).click();
  await expect(
    page.getByRole('heading', { name: 'Winding test log', level: 1 }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: `${drive.sku} · ${drive.name}` }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Edit details' })).toHaveCount(
    0,
  );
  const audit = await new AxeBuilder({ page })
    .include('main')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  expect(audit.violations).toEqual([]);
  expect(unexpected).toEqual([]);
});

test('fixture: an editor changes details after a conflict and links the same file to another article', async ({
  page,
  baseURL,
}) => {
  let current: DocumentFixture = { ...datasheet };
  let conflicted = false;
  const writes: unknown[] = [];
  const unexpected = await openFixtureWorkspace(
    page,
    baseURL,
    [
      ...reader,
      'master-data.article.rename',
      'documents.metadata.write',
      'documents.link.write',
      'documents.audit.read',
    ],
    async (route, url) => {
      const request = route.request();
      const key = `${request.method()} ${url.pathname}`;
      const path = `${root}/${datasheet.document_id}`;
      switch (key) {
        case 'POST /v1/articles:search':
          return route.fulfill({ json: { matches: [drive] } });
        case `GET /v1/articles/${motor.id}`:
          return route.fulfill({ json: motor });
        case `GET /v1/articles/${drive.id}`:
          return route.fulfill({ json: drive });
        case `GET ${root}/categories`:
          return route.fulfill({ json: categories });
        case `GET ${root}`:
          return route.fulfill({
            json: { items: [current], next_cursor: null },
          });
        case `GET ${path}`:
          return route.fulfill({ json: current });
        case `GET ${path}/versions`:
          return route.fulfill({ json: [version(datasheet, sha(pdf.buffer))] });
        case `PATCH ${path}`: {
          const body = request.postDataJSON() as Record<string, unknown>;
          writes.push(body);
          if (!conflicted) {
            conflicted = true;
            current = { ...current, revision: 2, title: 'Renamed elsewhere' };
            return route.fulfill({
              status: 409,
              contentType: 'application/problem+json',
              json: { status: 409, detail: 'stale' },
            });
          }
          current = {
            ...current,
            revision: 3,
            title: String(body['title'] ?? current.title),
            description: (body['description'] as string) || null,
          };
          return route.fulfill({ json: current });
        }
        case `POST ${path}/links`: {
          const body = request.postDataJSON();
          writes.push(body);
          current = {
            ...current,
            revision: current.revision + 1,
            references: [
              ...current.references,
              { kind: 'article', id: drive.id, linked_at: date },
            ],
          };
          return route.fulfill({ json: current });
        }
        // The card preview reads the file; a refused grant leaves it closed.
        case `GET ${path}/versions/1`:
          return route.fulfill({ json: version(datasheet, 'b'.repeat(64)) });
        case `POST ${path}/versions/1/download-grants`:
          return route.fulfill({ status: 404 });
        case `GET ${path}/audit`:
          return route.fulfill({
            json: {
              items: [
                {
                  at: date,
                  actor_id: actor,
                  action: 'link.add',
                  outcome: 'added',
                  reason: null,
                  version: null,
                },
                {
                  at: date,
                  actor_id: '1f0c6a4e-9d1b-4b8e-8f3a-0c7d5e2b1a99',
                  action: 'version.release',
                  outcome: 'released',
                  reason: null,
                  version: 1,
                },
              ],
              next_cursor: null,
            },
          });
      }
      return undefined;
    },
  );
  await openArticleDocuments(page, motor);
  await openFromPreview(page, datasheet.title);
  await page.getByRole('button', { name: 'Edit details' }).click();
  await page.getByLabel('Description (optional)').fill('Rated at 48 V.');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(
    page.getByText('The document was changed in the meantime.', {
      exact: false,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Renamed elsewhere' }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Edit details' }).click();
  await page.getByLabel('Description (optional)').fill('Rated at 48 V.');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Details saved.')).toBeVisible();
  expect(writes).toEqual([
    { expected_revision: 1, description: 'Rated at 48 V.' },
    { expected_revision: 2, description: 'Rated at 48 V.' },
  ]);

  await page.getByRole('button', { name: 'Link to another record' }).click();
  await page.getByRole('combobox', { name: 'Belongs to' }).fill('dri');
  await page.getByRole('option', { name: new RegExp(drive.sku) }).click();
  await page.getByRole('button', { name: `Link to ${drive.sku}` }).click();
  await expect(page.getByText('Record linked.')).toBeVisible();
  expect(writes.at(-1)).toEqual({
    expected_revision: 3,
    reference: { kind: 'article', id: drive.id },
  });
  await expect(
    page.getByRole('link', { name: `${drive.sku} · ${drive.name}` }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Show activity' }).click();
  const activity = page.getByRole('list', { name: 'Activity' });
  await expect(activity).toContainText('Record linked');
  await expect(activity).toContainText('you');
  await expect(activity).toContainText('another user');
  await expect(activity).not.toContainText(actor);
  expect(unexpected).toEqual([]);
});

test('fixture: several dropped files upload one by one; oversized Outlook mail and unknown types stay local', async ({
  page,
  baseURL,
}) => {
  const staged: Record<string, unknown>[] = [];
  const eml = Buffer.from(
    'From: buyer@example.invalid\r\nDate: Thu, 10 Dec 2026 10:12:00 +0100\r\n\r\nOK\r\n',
  );
  const uploads = new Map<
    string,
    { receipt: Record<string, unknown>; declaration: Record<string, unknown> }
  >();
  const unexpected = await openFixtureWorkspace(
    page,
    baseURL,
    [...reader, 'documents.upload', 'master-data.article.rename'],
    async (route, url) => {
      const request = route.request();
      const key = `${request.method()} ${url.pathname}`;
      if (key === 'GET /v1/articles')
        return route.fulfill({ json: { items: [motor], next_after: null } });
      if (key === `GET /v1/articles/${motor.id}`)
        return route.fulfill({ json: motor });
      if (key === `GET ${root}/categories`)
        return route.fulfill({ json: categories });
      if (key === `GET ${root}`)
        return route.fulfill({ json: { items: [], next_cursor: null } });
      if (key === `POST ${root}/uploads`) {
        const declaration = request.postDataJSON() as Record<string, unknown>;
        staged.push(declaration);
        const id = `00000000-0000-4000-8000-00000000000${staged.length}`;
        const receipt = {
          upload_id: id,
          document_id: `10000000-0000-4000-8000-00000000000${staged.length}`,
          state: 'staged',
          expected_version: 0,
          file_name: declaration['file_name'],
          media_type: declaration['media_type'],
          size_bytes: declaration['size_bytes'],
          sha256: declaration['sha256'],
          content_path: `${root}/uploads/${id}/content`,
          expires_at: '2099-12-13T16:45:00Z',
          version: null,
          reason: null,
        };
        uploads.set(id, { receipt, declaration });
        return route.fulfill({ status: 201, json: receipt });
      }
      const content = /^\/v1\/documents\/uploads\/([^/]+)\/content$/.exec(
        url.pathname,
      );
      if (request.method() === 'PUT' && content) {
        const upload = uploads.get(content[1] ?? '');
        if (!upload) return route.fulfill({ status: 404 });
        const { receipt } = upload;
        expect(request.headers()['content-type']).toBe(receipt['media_type']);
        receipt['state'] = 'stored';
        return route.fulfill({ json: receipt });
      }
      const finalize = /^\/v1\/documents\/uploads\/([^/]+)\/finalize$/.exec(
        url.pathname,
      );
      if (request.method() === 'POST' && finalize) {
        const upload = uploads.get(finalize[1] ?? '');
        if (!upload) return route.fulfill({ status: 404 });
        const { receipt, declaration } = upload;
        const document = declaration['document'] as Record<string, unknown>;
        const record = documentRecord(
          String(receipt['document_id']),
          String(document['title']),
          {
            name: String(receipt['file_name']),
            type: String(receipt['media_type']),
            size: Number(receipt['size_bytes']),
          },
          [motor.id],
        );
        return route.fulfill({
          status: 201,
          json: {
            document: record,
            version: {
              ...record.current,
              document_id: record.document_id,
              sha256: receipt['sha256'],
              released_at: date,
              released_by: actor,
            },
          },
        });
      }
      return undefined;
    },
  );
  await openArticleDocuments(page, motor);
  await page.locator('#record-document-files').setInputFiles([
    pdf,
    { name: 'winding.csv', mimeType: 'text/csv', buffer: csv },
    {
      name: 'supplier-confirmation.eml',
      mimeType: 'message/rfc822',
      buffer: eml,
    },
    {
      // Documents caps Outlook mail at 4 MiB below the general limit.
      name: 'large-thread.msg',
      mimeType: 'application/vnd.ms-outlook',
      buffer: Buffer.concat([
        Buffer.from('d0cf11e0a1b11ae1', 'hex'),
        Buffer.alloc(4 * 1024 * 1024),
      ]),
    },
    {
      name: 'drawing.dwg',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from('synthetic'),
    },
  ]);
  const files = page.getByRole('list', { name: 'Selected files' });
  await expect(files.getByRole('listitem')).toHaveCount(5);
  await expect(files).toContainText(
    'Outlook e-mail files (.msg) can be at most 4 MiB.',
  );
  await expect(files).toContainText('This file type is not supported.');
  // On an article the kind is asked up front.
  await page.getByLabel('Kind', { exact: true }).selectOption('test-report');
  await page.getByRole('button', { name: 'Upload and publish all' }).click();
  await expect(page.getByText('Documents published.')).toBeVisible();
  expect(staged).toEqual([
    expect.objectContaining({
      file_name: pdf.name,
      media_type: 'application/pdf',
      sha256: sha(pdf.buffer),
      document: {
        title: 'motor-A',
        category: 'test-report',
        references: [{ kind: 'article', id: motor.id }],
      },
    }),
    expect.objectContaining({
      file_name: 'winding.csv',
      media_type: 'text/csv',
      document: expect.objectContaining({ title: 'winding' }),
    }),
    expect.objectContaining({
      file_name: 'supplier-confirmation.eml',
      media_type: 'message/rfc822',
      sha256: sha(eml),
      document: expect.objectContaining({ title: 'supplier-confirmation' }),
    }),
  ]);
  expect(unexpected).toEqual([]);
});

test('fixture: an issued purchase order lists its supplier mail; the mail is never shown as HTML', async ({
  page,
  baseURL,
}) => {
  const orderId = '00000002-0000-4000-8000-000000000001';
  const supplierId = '00000004-0000-4000-8000-000000000001';
  const quotationId = '00000006-0000-4000-8000-000000000001';
  const number = 'PO-00000001';
  const mail = Buffer.from(
    'From: orders@fix-sup.example\r\nDate: Thu, 10 Dec 2026 10:12:00 +0100\r\nContent-Type: text/html\r\n\r\n<script>alert(1)</script>\r\n',
  );
  const confirmation: DocumentFixture = {
    ...documentRecord(
      '7a3c1b52-0d4e-4f1a-9b6c-5e2f8d1a0c34',
      'Supplier order confirmation',
      {
        name: 'supplier-confirmation.eml',
        type: 'message/rfc822',
        size: mail.length,
      },
      [],
      { category: 'test-report' },
    ),
    references: [
      { kind: 'order-purchase-order', id: orderId, linked_at: date },
      { kind: 'partner', id: supplierId, linked_at: date },
      { kind: 'sales-quotation', id: quotationId, linked_at: date },
    ],
  };
  const download = '5b1d2c3e-4f50-4a61-8b72-9c83d4e5f601';
  const eur = (amount: string) => ({ amount, currency: 'EUR' });
  const ea = (value: string) => ({ value, unit: 'EA' });
  const purchase = {
    purchase_order_id: orderId,
    purchase_order_number: number,
    sales_order_id: null,
    revision: 2,
    state: 'issued',
    supplier: { id: supplierId, code: 'FIX-SUP', name: 'Reference Supplier' },
    currency: 'EUR',
    total: eur('8.00'),
    expected_date: '2026-12-20',
    due_date: '2026-12-20',
    due_date_source: 'expected',
    overdue: false,
    lines: [
      {
        line_id: '00000003-0000-4000-8000-000000000001',
        sku: 'FIX-A',
        product_revision: 'A',
        name: 'Fixture part',
        quantity: ea('4'),
        unit_price: { ...eur('2.00'), per: ea('1') },
        net: eur('8.00'),
        lead_time_days: 7,
      },
    ],
    created_at: '2026-12-10T09:00:00Z',
    issued_at: '2026-12-10T09:46:40Z',
    issued_by: '00000004-0000-4000-8000-000000000009',
    issued_by_name: 'Alex Example',
    cancellation: null,
  };
  const lists: Record<string, string>[] = [];
  const unexpected = await openFixtureWorkspace(
    page,
    baseURL,
    [...reader, 'procurement.purchase-order.read', 'master-data.partner.read'],
    async (route, url) => {
      const key = `${route.request().method()} ${url.pathname}`;
      if (url.pathname.startsWith('/v1/procurement/order-purchase-orders'))
        return url.pathname.includes('/by-number/')
          ? route.fulfill({ json: purchase })
          : route.fulfill({ json: { items: [purchase], next_cursor: null } });
      if (key === `GET ${root}/categories`)
        return route.fulfill({ json: categories });
      if (key === `GET ${root}`) {
        lists.push(Object.fromEntries(url.searchParams));
        return route.fulfill({
          json: { items: [confirmation], next_cursor: null },
        });
      }
      if (key === `GET ${root}/${confirmation.document_id}`)
        return route.fulfill({ json: confirmation });
      if (key === `GET ${root}/${confirmation.document_id}/versions`)
        return route.fulfill({ json: [version(confirmation, sha(mail))] });
      if (key === `GET ${root}/${confirmation.document_id}/versions/1`)
        return route.fulfill({ json: version(confirmation, sha(mail)) });
      if (
        key ===
        `POST ${root}/${confirmation.document_id}/versions/1/download-grants`
      )
        return route.fulfill({
          status: 201,
          json: {
            grant: 'a'.repeat(64),
            expires_at: '2026-12-10T10:00:00Z',
            redeem_path: `${root}/downloads/${download}`,
          },
        });
      if (key === `POST ${root}/downloads/${download}`)
        return route.fulfill({
          body: mail,
          headers: { 'X-Document-Sha256': sha(mail) },
        });
      return undefined;
    },
  );
  await page
    .getByRole('navigation', { name: 'Modules' })
    .getByRole('link', { name: 'Purchase orders' })
    .click();
  await page.getByRole('link', { name: number }).click();
  await expect(page.getByRole('heading', { name: number })).toBeVisible();
  const card = page.getByRole('button', {
    name: /^Supplier order confirmation/,
  });
  await expect(card).toBeVisible();
  expect(lists[0]).toEqual({
    entity_kind: 'order-purchase-order',
    entity_id: orderId,
    limit: '25',
  });
  // Without the owner's attach grant the page offers no upload.
  await expect(page.locator('#record-document-files')).toHaveCount(0);

  // The card previews the mail: sender and plain text only, never its HTML.
  await card.click();
  const preview = page.getByRole('dialog', {
    name: 'Supplier order confirmation',
  });
  await expect(preview.getByText('orders@fix-sup.example')).toBeVisible();
  await expect(
    preview.getByText('This e-mail has no plain-text body.', { exact: false }),
  ).toBeVisible();
  await expect(page.locator('[role="dialog"] :is(iframe, script)')).toHaveCount(
    0,
  );
  await expect(preview.getByText('alert(1)')).toHaveCount(0);
  const previewAudit = await new AxeBuilder({ page })
    .include('[role="dialog"]')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  expect(previewAudit.violations).toEqual([]);
  await preview.getByRole('link', { name: 'Open document' }).click();
  // The document's own page shows the same at once.
  const shown = page.getByRole('main');
  await expect(shown.getByText('orders@fix-sup.example')).toBeVisible();
  await expect(preview).toBeHidden();
  await expect(page.locator('main iframe, main script')).toHaveCount(0);
  await expect(page.getByText('alert(1)')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Partner' })).toBeVisible();
  // A linked quotation opens its Sales record in the same verified scope.
  await expect(
    page.getByRole('link', { name: 'Sales quotation' }),
  ).toHaveAttribute(
    'href',
    new RegExp(
      `^/sales/quotations/${quotationId}\\?tenant=.+&organization=.+$`,
    ),
  );
  const audit = await new AxeBuilder({ page })
    .include('main')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  expect(audit.violations).toEqual([]);

  expect(unexpected).toEqual([]);
});

test('fixture: article cards preview a CSV as a table and a PDF inline, verified before shown', async ({
  page,
  baseURL,
}) => {
  const files = new Map([
    [datasheet.document_id, { record: datasheet, bytes: pdf.buffer }],
    [testLog.document_id, { record: testLog, bytes: csv }],
  ]);
  const downloads = [
    '0d3a5b7c-9e1f-4a2b-8c4d-6e8f0a1b2c3d',
    '7e9f1a2b-3c4d-4e5f-8a6b-7c8d9e0f1a2b',
  ];
  const unexpected = await openFixtureWorkspace(
    page,
    baseURL,
    reader,
    async (route, url) => {
      const key = `${route.request().method()} ${url.pathname}`;
      if (key === `GET /v1/articles/${motor.id}`)
        return route.fulfill({ json: motor });
      if (key === `GET ${root}/categories`)
        return route.fulfill({ json: categories });
      if (key === `GET ${root}`)
        return route.fulfill({
          json: { items: [datasheet, testLog], next_cursor: null },
        });
      const read =
        /^\/v1\/documents\/([^/]+)(\/versions\/1(\/download-grants)?)?$/.exec(
          url.pathname,
        );
      const file = read && files.get(read[1]);
      if (file && key.startsWith('GET') && !read[2])
        return route.fulfill({ json: file.record });
      if (file && key.startsWith('GET') && read[2])
        return route.fulfill({ json: version(file.record, sha(file.bytes)) });
      if (file && read[3]) {
        const index = file.record === datasheet ? 0 : 1;
        return route.fulfill({
          status: 201,
          json: {
            grant: 'a'.repeat(64),
            expires_at: '2026-12-13T16:45:00Z',
            redeem_path: `${root}/downloads/${downloads[index]}`,
          },
        });
      }
      const redeemed = downloads.findIndex(
        (id) => key === `POST ${root}/downloads/${id}`,
      );
      if (redeemed >= 0) {
        const bytes = redeemed ? csv : pdf.buffer;
        return route.fulfill({
          body: bytes,
          headers: { 'X-Document-Sha256': sha(bytes) },
        });
      }
      return undefined;
    },
  );
  await openArticleDocuments(page, motor);
  const log = page.getByRole('button', { name: /^Winding test log/ });
  await expect(page.getByRole('row').filter({ has: log })).toContainText(
    'Test report',
  );
  await log.click();
  const csvPreview = page.getByRole('dialog', { name: 'Winding test log' });
  const table = csvPreview.getByRole('table', { name: 'Winding test log' });
  await expect(table.locator('tbody tr')).toHaveCount(2);
  await expect(table.locator('tbody tr').nth(1)).toHaveText(/1000\s*2\.4/);
  const audit = await new AxeBuilder({ page })
    .include('[role="dialog"]')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  expect(audit.violations).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(csvPreview).toBeHidden();
  await expect(log).toBeFocused();

  await page
    .getByRole('button', { name: /^Reference motor datasheet/ })
    .click();
  const pdfPreview = page.getByRole('dialog', {
    name: 'Reference motor datasheet',
  });
  await expect(
    pdfPreview.locator('iframe[title="Reference motor datasheet"]'),
  ).toHaveAttribute('src', /^blob:/);
  await expect(
    pdfPreview.getByRole('button', { name: 'Download' }),
  ).toBeVisible();
  await pdfPreview.getByRole('button', { name: 'Close preview' }).click();
  await expect(pdfPreview).toBeHidden();
  expect(unexpected).toEqual([]);
});

test('fixture: a 404 problem without detail is an unreachable route, not a missing document', async ({
  page,
  baseURL,
}) => {
  const missing = '5d6e7f80-1a2b-4c3d-8e9f-0a1b2c3d4e5f';
  const routeless = '6e7f8091-2b3c-4d4e-9f0a-1b2c3d4e5f60';
  const unexpected = await openFixtureWorkspace(
    page,
    baseURL,
    [...reader, 'documents.directory.read'],
    async (route, url) => {
      const key = `${route.request().method()} ${url.pathname}`;
      if (key === `GET ${root}/categories`)
        return route.fulfill({ json: categories });
      if (key === `GET ${root}`)
        return route.fulfill({ json: { items: [], next_cursor: null } });
      // Documents names a missing record; its error layer gives an unknown
      // route the bare problem members only (core#646).
      if (key === `GET ${root}/${missing}`)
        return route.fulfill({
          status: 404,
          contentType: 'application/problem+json',
          json: {
            type: 'about:blank',
            title: 'Not Found',
            status: 404,
            detail: 'Resource not found',
          },
        });
      if (key === `GET ${root}/${routeless}`)
        return route.fulfill({
          status: 404,
          contentType: 'application/problem+json',
          json: { type: 'about:blank', title: 'Not Found', status: 404 },
        });
      return undefined;
    },
  );
  const query = `tenant=${scope.tenant_id}&organization=${scope.organization_id}`;
  const visit = (id: string) =>
    page.evaluate((path) => {
      window.history.pushState(null, '', path);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }, `/documents/${id}?${query}`);
  await visit(missing);
  await expect(
    page.getByText('This document or the record it belongs to was not found', {
      exact: false,
    }),
  ).toBeVisible();
  await visit(routeless);
  await expect(
    page.getByText('The documents could not be loaded.', { exact: false }),
  ).toBeVisible();
  await expect(
    page.getByText('This document or the record it belongs to was not found', {
      exact: false,
    }),
  ).toHaveCount(0);
  expect(unexpected).toEqual([]);
});
