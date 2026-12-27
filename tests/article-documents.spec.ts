import { createHash } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import {
  expectDatasheetDownload,
  motorDatasheet,
  openArticleDocuments,
  uploadDatasheet,
} from './support/article-datasheet';
import {
  automationScope,
  openFixtureWorkspace,
  scope,
} from './support/fixture';
import { selectCompanyScope } from './support/workspace-preferences';

const article = {
  id: '0136151f-6ef9-4cd7-b7bc-2e5e14ba3d07',
  sku: 'REF-48V',
  name: '48 V reference motor',
  revision: 3,
};
const documentId = 'c3eb20ba-bda8-4737-84f3-f354367beb55';
const uploadId = 'cb7d305d-8650-40be-b8a8-ab56036ef737';
const downloadId = 'b1b0892a-0a6d-473d-92d4-026fc1cb9706';
const date = '2026-12-13T16:30:00Z';
const root = '/v1/documents';
const documentPath = `${root}/${documentId}`;
const uploadPath = `${root}/uploads/${uploadId}`;
const redeemPath = `${root}/downloads/${downloadId}`;
const documentTitle = 'Reference motor datasheet';
const permissions = [
  'master-data.article.read',
  'documents.document.read',
  'documents.version.read',
];
const bookmark = `/products/${article.id}?tenant=${scope.tenant_id}&organization=${scope.organization_id}`;
const linked = { kind: 'article', id: article.id, linked_at: date };
const { buffer, name, mimeType } = motorDatasheet('A');
const checksum = createHash('sha256').update(buffer).digest('hex');
const file = {
  version: 1,
  file_name: name,
  media_type: mimeType,
  size_bytes: buffer.length,
};
const document = {
  document_id: documentId,
  title: documentTitle,
  references: [linked],
  revision: 1,
  current: file,
  created_at: date,
  updated_at: date,
  description: null,
  category: null,
};
const version = {
  ...file,
  document_id: documentId,
  released_at: date,
  sha256: checksum,
};
const latest = {
  ...version,
  version: 2,
  file_name: 'motor-other-editor.pdf',
};
const receipt = {
  document_id: documentId,
  upload_id: uploadId,
  expected_version: 0,
  file_name: name,
  media_type: mimeType,
  size_bytes: buffer.length,
  sha256: checksum,
  content_path: `${uploadPath}/content`,
  expires_at: '2099-12-13T16:45:00Z',
  reason: null,
};

test('fixture: recover a lost declaration, upload and publication without duplicating writes', async ({
  page,
  baseURL,
}) => {
  let state = 'staged';
  let command: string | undefined;
  const calls: string[] = [];
  const unexpected = await openFixtureWorkspace(
    page,
    baseURL,
    [...permissions, 'documents.upload', 'master-data.article.rename'],
    async (route, url) => {
      const request = route.request();
      const method = request.method();
      if (url.pathname === '/v1/articles')
        return route.fulfill({ json: { items: [article], next_after: null } });
      if (url.pathname === `/v1/articles/${article.id}`)
        return route.fulfill({ json: article });
      calls.push(`${method} ${url.pathname}`);
      switch (`${method} ${url.pathname}`) {
        case `GET ${root}/categories`:
          return route.fulfill({ json: [] });
        case `GET ${root}`:
          expect(Object.fromEntries(url.searchParams)).toEqual({
            entity_kind: 'article',
            entity_id: article.id,
            limit: '25',
          });
          return route.fulfill({ json: { items: [], next_cursor: null } });
        case `POST ${root}/uploads`: {
          const proposal = request.postDataJSON() as { command_id: string };
          expect(proposal).toEqual({
            command_id: expect.any(String),
            file_name: name,
            media_type: mimeType,
            size_bytes: buffer.length,
            sha256: checksum,
            document: {
              title: documentTitle,
              references: [{ kind: 'article', id: article.id }],
            },
          });
          if (!command) {
            command = proposal.command_id;
            return route.abort('connectionreset');
          }
          expect(proposal.command_id).toBe(command);
          return route.fulfill({ json: { ...receipt, state, version: null } });
        }
        case `PUT ${uploadPath}/content`:
          expect(request.headers()['content-type']).toBe(mimeType);
          expect(request.postDataBuffer()).toEqual(buffer);
          state = 'stored';
          return route.abort('connectionreset');
        case `POST ${uploadPath}/finalize`:
          expect(state).toBe('stored');
          state = 'released';
          return route.abort('connectionreset');
        case `GET ${uploadPath}`:
          return route.fulfill({
            json: {
              ...receipt,
              state,
              version: state === 'released' ? 1 : null,
            },
          });
        case `GET ${documentPath}`:
          expect(state).toBe('released');
          return route.fulfill({ json: document });
        case `GET ${documentPath}/versions`:
          return route.fulfill({ json: [version] });
        case `GET ${documentPath}/versions/1`:
          return route.fulfill({ json: version });
        default:
          throw new Error(
            `Unexpected scoped request: ${method} ${url.pathname}`,
          );
      }
    },
  );
  await openArticleDocuments(page, article);
  await expect(
    page.getByText('No files yet. Drop drawings, quotes or data sheets here.'),
  ).toBeVisible();
  await uploadDatasheet(page, 'A', documentTitle);
  await expect(
    page.getByText('It is unclear whether the upload started.', {
      exact: false,
    }),
  ).toBeVisible();
  expect(calls.filter((call) => call.startsWith('PUT'))).toEqual([]);
  // The explicit retry repeats the same declaration and continues the upload.
  await page.getByRole('button', { name: 'Try again' }).press('Enter');
  await expect(
    page.getByText('It is unclear whether the last step worked.', {
      exact: false,
    }),
  ).toBeVisible();
  expect(calls.filter((call) => call.startsWith('PUT'))).toEqual([
    `PUT ${uploadPath}/content`,
  ]);
  await expect(
    page.getByRole('button', { name: 'Publish version' }),
  ).toHaveCount(0);
  // A status check only reads; publication stays an explicit step.
  await page.getByRole('button', { name: 'Check upload' }).press('Enter');
  await expect(
    page.getByText('File uploaded.', { exact: false }),
  ).toBeVisible();
  expect(calls.filter((call) => call.endsWith('/finalize'))).toEqual([]);
  await page.getByRole('button', { name: 'Publish version' }).press('Enter');
  await expect(
    page.getByText('It is unclear whether the last step worked.', {
      exact: false,
    }),
  ).toBeVisible();
  await expect(page.getByText('Document published.')).toHaveCount(0);
  await page.getByRole('button', { name: 'Check upload' }).press('Enter');
  await expect(page.getByText('Document published.')).toBeVisible();
  // The files list reloads after the publication.
  await expect
    .poll(() => calls.filter((call) => call === `GET ${root}`).length)
    .toBeGreaterThan(1);
  expect(calls.filter((call) => call.startsWith('PUT'))).toEqual([
    `PUT ${uploadPath}/content`,
  ]);
  expect(calls.filter((call) => call.endsWith('/finalize'))).toEqual([
    `POST ${uploadPath}/finalize`,
  ]);
  expect(unexpected).toEqual([]);
});

test('fixture: a reader follows an empty page cursor; unsafe or corrupt downloads never open', async ({
  page,
  baseURL,
}) => {
  let downloadAttempt = 0;
  const requests: string[] = [];
  const grant = 'a'.repeat(64);
  const unexpected = await openFixtureWorkspace(
    page,
    baseURL,
    permissions,
    async (route, url) => {
      const method = route.request().method();
      requests.push(`${method} ${url.pathname}`);
      switch (`${method} ${url.pathname}`) {
        case `GET ${root}/categories`:
          return route.fulfill({ json: [] });
        case 'GET /v1/articles':
          return route.fulfill({
            json: { items: [article], next_after: null },
          });
        case `GET /v1/articles/${article.id}`:
          return route.fulfill({ json: article });
        case `GET ${root}`:
          return route.fulfill({
            json:
              url.searchParams.get('cursor') === 'opaque/+cursor'
                ? { items: [document], next_cursor: null }
                : { items: [], next_cursor: 'opaque/+cursor' },
          });
        case `GET ${documentPath}`:
          return route.fulfill({ json: document });
        case `GET ${documentPath}/versions`:
          return route.fulfill({ json: [version] });
        case `GET ${documentPath}/versions/1`:
          return route.fulfill({ json: version });
        case `POST ${documentPath}/versions/1/download-grants`:
          downloadAttempt++;
          return route.fulfill({
            status: 201,
            json: {
              grant,
              expires_at: receipt.expires_at,
              redeem_path:
                downloadAttempt === 1
                  ? 'https://unused.invalid/never-redeem'
                  : redeemPath,
            },
          });
        case `POST ${redeemPath}`:
          expect(route.request().postDataJSON()).toEqual({ grant });
          return route.fulfill({
            body: downloadAttempt === 2 ? Buffer.alloc(buffer.length) : buffer,
            headers: {
              'X-Document-Sha256': checksum,
              'Content-Type': mimeType,
            },
          });
        default:
          throw new Error(`Unexpected reader call: ${method} ${url.pathname}`);
      }
    },
    [{ ...automationScope, permissions }],
  );
  await openArticleDocuments(page, article);
  await expect(
    page.getByText('Nothing to show on this page.', { exact: false }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Next documents' }).press('Enter');
  // The card preview takes the first grant; its foreign redeem path is
  // never followed and the preview reports the failed read.
  await page
    .getByRole('button', { name: new RegExp(`^${documentTitle}`) })
    .press('Enter');
  const preview = page.getByRole('dialog', { name: documentTitle });
  await expect(
    preview.getByText('The file could not be downloaded.', {
      exact: false,
    }),
  ).toBeVisible();
  expect(requests).not.toContain(`POST ${redeemPath}`);
  downloadAttempt = 0;
  await preview.getByRole('link', { name: 'Open document' }).press('Enter');
  await expect(
    page.getByRole('heading', { name: 'Version history' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Add new version' }),
  ).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Edit details' })).toHaveCount(
    0,
  );
  const downloads: string[] = [];
  page.on('download', (file) => downloads.push(file.suggestedFilename()));
  const button = page.getByRole('button', { name: /^Download · Version 1/ });
  const failed = page.getByText('The file could not be downloaded.', {
    exact: false,
  });
  // The page shows the file itself: its own read fails first, then the
  // download that is asked for.
  await expect(failed).toHaveCount(1);
  expect(requests).not.toContain(`POST ${redeemPath}`);
  downloadAttempt = 0;
  await button.press('Enter');
  await expect(failed).toHaveCount(2);
  expect(requests).not.toContain(`POST ${redeemPath}`);
  await button.press('Enter');
  await expect
    .poll(
      () =>
        requests.filter((request) => request === `POST ${redeemPath}`).length,
    )
    .toBe(1);
  await expect(failed).toHaveCount(2);
  expect(downloads).toEqual([]);
  await expectDatasheetDownload(page, 1, 'A');
  expect(page.context().pages()).toHaveLength(1);
  const audit = await new AxeBuilder({ page })
    .include('nabs-business-documents')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  expect(audit.violations).toEqual([]);
  await selectCompanyScope(
    page,
    automationScope.tenant_id,
    automationScope.organization_id,
  );
  await expect(
    page.getByText('Select the company and organization from the link', {
      exact: false,
    }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: documentTitle })).toHaveCount(
    0,
  );
  expect(unexpected).toEqual([]);
});

test('fixture: a competing release closes the stale upload and refreshes the history', async ({
  page,
  baseURL,
}) => {
  let publishedByOtherEditor = false;
  let finalizationCount = 0;
  const replacement = motorDatasheet('B');
  const pending = {
    ...receipt,
    file_name: replacement.name,
    size_bytes: replacement.buffer.length,
    sha256: createHash('sha256').update(replacement.buffer).digest('hex'),
    expected_version: 1,
  };
  const unexpected = await openFixtureWorkspace(
    page,
    baseURL,
    [...permissions, 'documents.upload', 'master-data.article.rename'],
    async (route, url) => {
      switch (`${route.request().method()} ${url.pathname}`) {
        case `GET ${root}/categories`:
          return route.fulfill({ json: [] });
        case 'GET /v1/articles':
          return route.fulfill({
            json: { items: [article], next_after: null },
          });
        case `GET /v1/articles/${article.id}`:
          return route.fulfill({ json: article });
        case `GET ${root}`:
          return route.fulfill({
            json: { items: [document], next_cursor: null },
          });
        case `GET ${documentPath}`:
          return route.fulfill({
            json: publishedByOtherEditor
              ? { ...document, current: latest }
              : document,
          });
        case `GET ${documentPath}/versions`:
          return route.fulfill({
            json: publishedByOtherEditor ? [version, latest] : [version],
          });
        case `GET ${documentPath}/versions/1`:
          return route.fulfill({ json: version });
        case `GET ${documentPath}/versions/2`:
          return route.fulfill({ json: latest });
        case `POST ${documentPath}/versions/1/download-grants`:
        case `POST ${documentPath}/versions/2/download-grants`:
          return route.fulfill({ status: 404 });
        case `POST ${root}/uploads`:
          expect(route.request().postDataJSON()).toMatchObject({
            document_id: documentId,
            expected_version: 1,
          });
          return route.fulfill({
            status: 201,
            json: { ...pending, state: 'staged', version: null },
          });
        case `PUT ${uploadPath}/content`:
          return route.fulfill({
            json: { ...pending, state: 'stored', version: null },
          });
        case `POST ${uploadPath}/finalize`:
          finalizationCount++;
          publishedByOtherEditor = true;
          return route.fulfill({ status: 409 });
        case `GET ${uploadPath}`:
          return route.fulfill({
            json: { ...pending, state: 'rejected', version: null },
          });
        default:
          throw new Error(`Unexpected scoped request: ${url.pathname}`);
      }
    },
  );
  await openArticleDocuments(page, article);
  await page
    .getByRole('button', { name: new RegExp(`^${documentTitle}`) })
    .press('Enter');
  await page
    .getByRole('dialog', { name: documentTitle })
    .getByRole('link', { name: 'Open document' })
    .press('Enter');
  await expect(
    page.getByRole('heading', { name: documentTitle }),
  ).toBeFocused();
  await uploadDatasheet(page, 'B');
  await page.getByRole('button', { name: 'Check upload' }).press('Enter');
  await expect(
    page.getByText('The upload was not published because', {
      exact: false,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Publish version' }),
  ).toHaveCount(0);
  await page
    .getByRole('button', { name: 'Close upload and refresh' })
    .press('Enter');
  await expect(
    page.getByRole('button', {
      name: `Download · Version 2 · ${latest.file_name}`,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: `Download · Version 1 · ${name}` }),
  ).toBeVisible();
  await expect(page.getByText('New version published.')).toHaveCount(0);
  expect(finalizationCount).toBe(1);
  expect(unexpected).toEqual([]);
});
