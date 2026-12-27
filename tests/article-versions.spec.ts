import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import {
  selectCompanyScope,
  showPageTools,
} from './support/workspace-preferences';

// Article versions (Master Data 0.13, core#753) with synthetic records: a
// draft is released with one question, and the open purchase orders still
// on the older version are listed afterwards.
const tenant = 'ddcae139-c1e8-47d2-8b48-349cb6f30ce5';
const organization = '3e793fb5-75a7-45f6-8f66-45a58fcec674';
const otherOrganization = '50c1473d-dfcc-4285-9f93-5d4637b06ca5';
const actor = '2fe61841-322a-452b-8663-88c08a69ce61';
const articleId = '30c9748a-99e0-4b79-a841-72168b19cc1f';
const first = '7d0c1f1e-3a52-4f7b-9d1e-2c4b5a6d7e80';
const draftId = '7d0c1f1e-3a52-4f7b-9d1e-2c4b5a6d7e81';
const orderId = '5b1e8a3c-2d4f-4e6a-8b9c-0d1e2f3a4b5c';
const scopeFields = { tenant_id: tenant, organization_id: organization };
const read = ['master-data.article.read', 'procurement.purchase-order.read'];
const write = 'master-data.article-lifecycle.write';

const version = (overrides: Record<string, unknown>) => ({
  id: first,
  article_id: articleId,
  line: 1,
  order: 0,
  label: 'v1.0',
  state: 'released',
  reason: null,
  files: [],
  revision: 1,
  created_at: '2026-10-01T08:00:00Z',
  released_at: '2026-10-01T08:00:00Z',
  released_by: null,
  released_by_name: null,
  ...overrides,
});

async function serve(page: Page, grants: string[]) {
  const versions = [
    version({
      id: draftId,
      line: null,
      order: null,
      label: null,
      state: 'draft',
      reason: 'Plate 2 mm thicker.',
      released_at: null,
    }),
    version({}),
  ];
  let current = { id: first, line: 1, order: 0, label: 'v1.0' };
  const releases: unknown[] = [];
  await page.route('**/demo-oidc.json', (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.route('**/v1/session', (route) =>
    route.fulfill({
      json: {
        actor_id: actor,
        grants: [
          { ...scopeFields, permissions: grants },
          {
            tenant_id: tenant,
            organization_id: otherOrganization,
            permissions: read,
          },
        ],
      },
    }),
  );
  await page.route(`**/v1/articles/${articleId}`, (route) =>
    route.fulfill({
      json: {
        ...scopeFields,
        id: articleId,
        sku: 'NM-PLATE-12',
        name: 'Mounting plate 12 mm',
        revision: 3,
        current_version: current,
      },
    }),
  );
  await page.route(`**/v1/articles/${articleId}/versions`, (route) =>
    route.fulfill({
      json: {
        article_id: articleId,
        current_version_id: current.id,
        items: versions,
      },
    }),
  );
  await page.route(
    `**/v1/articles/${articleId}/versions/${draftId}/release`,
    (route) => {
      const body = route.request().postDataJSON();
      releases.push(body);
      const released = version({
        id: draftId,
        line: 1,
        order: 1,
        label: 'v1.1',
        reason: 'Plate 2 mm thicker.',
        revision: 2,
        released_at: '2026-12-16T09:00:00Z',
        released_by: actor,
        released_by_name: 'Synthetic Engineer',
      });
      versions[0] = released;
      current = { id: draftId, line: 1, order: 1, label: 'v1.1' };
      return route.fulfill({ json: released });
    },
  );
  await page.route(
    '**/v1/procurement/order-purchase-orders:other-version-lines?*',
    (route) =>
      route.fulfill({
        json: {
          items: [
            {
              purchase_order_id: orderId,
              purchase_order_number: 'PO-00000801',
              state: 'issued',
              supplier: {
                id: '00000020-0000-4000-8000-000000000001',
                code: 'FIX-SUP',
                name: 'Fixture Supplier GmbH',
              },
              line_id: '00000020-0000-4000-8000-000000000009',
              name: 'Mounting plate 12 mm',
              quantity: { value: '20', unit: 'EA' },
              received: { value: '0', unit: 'EA' },
              article_version: {
                article_id: articleId,
                version_id: first,
                label: 'v1.0',
              },
            },
          ],
          truncated: false,
        },
      }),
  );
  await page.goto('/local-access');
  await page.getByLabel('Demo token').fill('synthetic-versions-demo');
  await page.getByRole('button', { name: 'Use for this session' }).click();
  await selectCompanyScope(page, tenant, organization);
  await page.evaluate((path) => {
    window.history.pushState(null, '', path);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, `/products/${articleId}?tenant=${tenant}&organization=${organization}#versions`);
  return releases;
}

test.describe('Article sections on a phone', () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true });

  test('a direct link reveals the active section and keeps the reading position through tabs and columns', async ({
    page,
  }) => {
    await serve(page, [...read, write, 'documents.document.read']);
    const tabs = page.getByRole('navigation', { name: 'Article sections' });
    const versions = tabs.getByRole('link', { name: 'Versions' });
    await expect(versions).toHaveAttribute('aria-current', 'location');
    await expect(versions).toBeInViewport({ ratio: 1 });

    const overview = tabs.getByRole('link', { name: 'Overview' });
    await overview.tap();
    await expect(overview).toHaveAttribute('aria-current', 'location');
    await versions.evaluate((link) =>
      link.scrollIntoView({ block: 'start', inline: 'nearest' }),
    );
    const scroller = page.locator('.shell-scroll');
    const position = () => scroller.evaluate((el) => el.scrollTop);
    const before = await position();
    expect(before).toBeGreaterThan(0);
    await versions.tap();
    await expect(versions).toHaveAttribute('aria-current', 'location');
    await expect(versions).toBeFocused();
    await expect(versions).toBeInViewport({ ratio: 1 });
    await expect.poll(position).toBe(before);

    const release = page.getByRole('button', { name: 'Release…' });
    await release.evaluate((button) =>
      button.scrollIntoView({ block: 'center' }),
    );
    const reading = await position();
    expect(reading).toBeGreaterThan(0);
    const columns = page.getByRole('button', { name: 'Columns', exact: true });
    await showPageTools(page);
    await columns.tap();
    const panel = page.getByRole('dialog', { name: 'Columns' });
    await expect(panel.getByRole('heading', { name: 'Columns' })).toBeFocused();
    await expect(
      panel.getByRole('checkbox', { name: 'Drawing' }),
    ).toBeVisible();
    await expect(
      panel.getByRole('checkbox', { name: 'Uploaded by' }),
    ).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(columns).toBeFocused();
    await expect.poll(position).toBe(reading);
    await expect(release).toBeInViewport({ ratio: 1 });
  });
});

test('A draft version is released with one question and lists the open orders on the older version', async ({
  page,
}) => {
  const releases = await serve(page, [...read, write]);
  await expect(page.getByText('NM-PLATE-12 v1.0')).toBeVisible();
  const versions = page.locator('nabs-article-versions');
  await expect(versions.getByRole('row', { name: /v1\.0/ })).toContainText(
    'Current',
  );
  await expect(versions.getByRole('row', { name: /Draft/ })).toContainText(
    'Plate 2 mm thicker.',
  );

  const columns = page.getByRole('button', { name: 'Columns', exact: true });
  await columns.click();
  const drawing = page.getByRole('checkbox', { name: 'Drawing' });
  // The choice is locked until the saved columns are read; a key press does
  // not wait for that by itself.
  await expect(drawing).toBeEnabled();
  await drawing.press('Space');
  await expect(drawing).not.toBeChecked();
  await drawing.press('Escape');
  await expect(
    versions.getByRole('columnheader', { name: 'Drawing' }),
  ).toHaveCount(0);
  await versions.getByRole('button', { name: 'Version', exact: true }).click();
  await versions
    .getByRole('row', { name: /Draft/ })
    .getByRole('button', { name: 'Release…' })
    .click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText(
    'Can the new part replace the old one everywhere?',
  );
  await expect(dialog).toContainText('It becomes v1.1.');
  await expect(dialog).toContainText('It becomes v2.0, a new main version.');
  expect(
    (await new AxeBuilder({ page }).include('[role="dialog"]').analyze())
      .violations,
  ).toEqual([]);
  const fits = dialog.getByRole('radio', { name: /Yes, it fits/ });
  await fits.press('Space');
  await expect(fits).toBeChecked();
  await dialog.getByRole('button', { name: 'Release', exact: true }).click();

  expect(releases).toEqual([{ expected_revision: 1, replaces_previous: true }]);
  await expect(versions).toContainText('Released as v1.1.');
  await expect(versions.getByRole('row', { name: /v1\.1/ })).toContainText(
    'Synthetic Engineer',
  );
  const affected = versions.getByRole('region', {
    name: 'Open purchase orders on an older version',
  });
  await expect(
    affected.getByRole('link', { name: 'PO-00000801' }),
  ).toBeVisible();
  await expect(affected).toContainText('Fixture Supplier GmbH');
  await expect(affected).toContainText('v1.0');
  await expect(page.getByText('NM-PLATE-12 v1.1')).toBeVisible();
  await versions.getByRole('button', { name: 'New version' }).click();
  const reason = versions.getByRole('textbox', { name: 'What changed?' });
  await reason.fill('Moved the mounting holes.');
  await versions.getByRole('button', { name: 'Version', exact: true }).click();
  await columns.click();
  await drawing.press('Space');
  await drawing.press('Escape');
  await expect(
    versions.getByRole('columnheader', { name: 'Drawing' }),
  ).toBeVisible();
  await expect(reason).toHaveValue('Moved the mounting holes.');
  const tabs = page.locator('nabs-page-tabs');
  await tabs.getByRole('link', { name: 'Overview', exact: true }).click();
  await expect(reason).toBeHidden();
  await expect(columns).toHaveCount(0);
  await tabs
    .getByRole('link', { name: 'Versions and history', exact: true })
    .click();
  await expect(reason).toBeVisible();
  await expect(reason).toHaveValue('Moved the mounting holes.');
  await expect(
    versions.getByRole('combobox', { name: 'Drawing', exact: true }),
  ).toHaveValue('');
  expect(releases).toHaveLength(1);
  expect(
    (await new AxeBuilder({ page }).include('nabs-article-versions').analyze())
      .violations,
  ).toEqual([]);
  await tabs.getByRole('link', { name: 'Overview', exact: true }).click();
  await selectCompanyScope(page, tenant, otherOrganization);
  await expect(versions).toHaveCount(0);
  await selectCompanyScope(page, tenant, organization);
  await tabs
    .getByRole('link', { name: 'Versions and history', exact: true })
    .click();
  await expect(
    versions.getByRole('button', { name: 'New version' }),
  ).toBeVisible();
  await expect(reason).toHaveCount(0);
});

test('A drawing selection stays with its version across sorting and tab changes until explicitly saved', async ({
  page,
}) => {
  const date = '2026-10-01T08:00:00Z';
  const drawings = [
    'c3eb20ba-bda8-4737-84f3-f354367beb55',
    'c3eb20ba-bda8-4737-84f3-f354367beb56',
  ].map((id, index) => ({
    document_id: id,
    title: index ? 'Hole layout' : 'Base plate',
    references: [{ kind: 'article', id: articleId, linked_at: date }],
    revision: 3,
    current: {
      version: index + 1,
      file_name: `plate-${index}.pdf`,
      media_type: 'application/pdf',
      size_bytes: 4200,
    },
    created_at: date,
    updated_at: date,
    description: null,
    category: 'drawing',
  }));
  await page.route('**/v1/documents?*', (route) =>
    route.fulfill({ json: { items: drawings, next_cursor: null } }),
  );
  const writes: unknown[] = [];
  await page.route(`**/v1/articles/${articleId}/versions/*/files`, (route) => {
    const body = route.request().postDataJSON();
    writes.push({ path: new URL(route.request().url()).pathname, body });
    if (writes.length === 1) return route.fulfill({ status: 503 });
    return route.fulfill({
      json: version({ revision: 2, files: body.files }),
    });
  });
  await serve(page, [...read, write, 'documents.document.read']);
  const versions = page.locator('nabs-article-versions');
  const row = versions.getByRole('row', { name: /v1\.0/ });
  const draft = versions.getByRole('row', { name: /Draft/ });
  await draft.getByRole('button', { name: 'Link drawing' }).click();
  await expect(
    row.getByRole('button', { name: 'Link drawing' }),
  ).toBeDisabled();
  await draft.getByRole('button', { name: 'Cancel' }).click();
  await row.getByRole('button', { name: 'Link drawing' }).click();
  const choice = row.getByRole('combobox', { name: 'Drawing' });
  await choice.selectOption({ label: 'Hole layout' });
  await versions.getByRole('button', { name: 'Version', exact: true }).click();
  await expect(versions.locator('tbody tr').first()).toContainText('v1.0');
  await expect(choice).toHaveValue(drawings[1].document_id);
  const tabs = page.locator('nabs-page-tabs');
  const columns = page.getByRole('button', { name: 'Columns', exact: true });
  await tabs.getByRole('link', { name: 'Files', exact: true }).click();
  await expect(choice).toBeHidden();
  await columns.click();
  const uploader = page.getByRole('checkbox', { name: 'Uploaded by' });
  const drawingColumn = page.getByRole('checkbox', { name: 'Drawing' });
  await expect(uploader).toBeVisible();
  await expect(drawingColumn).toHaveCount(0);
  await uploader.press('Escape');
  await tabs
    .getByRole('link', { name: 'Versions and history', exact: true })
    .click();
  await columns.click();
  await expect(drawingColumn).toBeVisible();
  await expect(uploader).toHaveCount(0);
  await drawingColumn.press('Escape');
  await expect(choice).toHaveValue(drawings[1].document_id);
  expect(writes).toEqual([]);
  const save = row.getByRole('button', { name: 'Save drawing' });
  await save.click();
  const failure = versions.getByText('Master Data did not save it. Try again.');
  await expect(failure).toBeVisible();
  await expect(choice).toHaveValue(drawings[1].document_id);
  const request = {
    path: `/v1/articles/${articleId}/versions/${first}/files`,
    body: {
      expected_revision: 1,
      files: [{ document_id: drawings[1].document_id, document_version: 2 }],
    },
  };
  expect(writes).toEqual([request]);
  await save.click();
  await expect(failure).toHaveCount(0);
  await expect(
    row.getByRole('link', { name: /Hole layout, version 2/ }),
  ).toBeVisible();
  expect(writes).toEqual([request, request]);
});

test('Without the lifecycle grant the versions are read only', async ({
  page,
}) => {
  await serve(page, read);
  const versions = page.locator('nabs-article-versions');
  await expect(versions.getByRole('row', { name: /v1\.0/ })).toBeVisible();
  // Column headings can still be sorted by a reader.
  await expect(versions.locator('button:not(thead button)')).toHaveCount(0);
});
