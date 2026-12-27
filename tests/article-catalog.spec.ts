import {
  chooseScope,
  expectScope,
  inSidebar,
  personalSettings,
  showPageTools,
} from './support/workspace-preferences';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import {
  applyPageFilters,
  closeWorkspaceSearch,
  openPageFilters,
  openWorkspaceSearch,
  workspaceGoal,
  workspaceSearchDialog,
  workspaceSearchTrigger,
} from './support/workspace-search';

const tenant = 'ddcae139-c1e8-47d2-8b48-349cb6f30ce5';
const organization = '3e793fb5-75a7-45f6-8f66-45a58fcec674';
const other = '8af68084-19d6-4e31-8203-f9f4708b9bee';
const denied = '8af68084-19d6-4e31-8203-f9f4708b9bef';
const read = 'master-data.article.read';
const articles = Array.from({ length: 21 }, (_, index) => {
  const suffix = String(index + 1).padStart(2, '0');
  return {
    id: `c0120000-0000-4000-8000-0000000000${suffix}`,
    sku: `NM-${suffix}`,
    name: index === 0 ? 'Motor 48V' : `Bracket ${suffix}`,
    revision: 1,
  };
});

for (const viewport of [
  { width: 1280, height: 800, name: 'desktop' },
  { width: 360, height: 800, name: 'mobile' },
]) {
  test(`fixture: ${viewport.name} compact workspace and scoped article workflow`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(viewport);
    await page.route('**/v1/session', (route) =>
      route.fulfill({
        json: {
          actor_id: 'b068aac8-d2e9-4eba-bd35-d0fbadc70d34',
          display_name: 'Alex Meyer',
          grants: [
            {
              tenant_id: tenant,
              organization_id: other,
              tenant_name: 'NovaMotion',
              organization_name: 'Service West',
              permissions: [read],
            },
            {
              tenant_id: tenant,
              organization_id: organization,
              tenant_name: 'NovaMotion',
              organization_name: 'Main Works',
              permissions: [
                read,
                'master-data.partner.read',
                'master-data.article.rename',
                'master-data.article.register',
              ],
            },
            { tenant_id: tenant, organization_id: denied, permissions: [] },
          ],
        },
      }),
    );
    const calls: string[] = [];
    let motor = articles[0];
    await page.route('**/v1/partners?**', (route) => {
      const request = route.request();
      expect(request.headers()['x-nabs-organization']).toBe(organization);
      expect(new URL(request.url()).searchParams.get('query')).toBe('motor');
      return route.fulfill({
        json: {
          items: [
            {
              id: 'b068aac8-d2e9-4eba-bd35-d0fbadc70d35',
              code: 'MOTOR-SUP',
              name: 'Motor supply',
              roles: ['supplier'],
              tenant_id: tenant,
              organization_id: organization,
            },
          ],
          next_after: null,
        },
      });
    });
    await page.route(/\/v1\/(?:articles|workspace\/goals)/u, async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const scoped = request.headers()['x-nabs-organization'];
      calls.push(`${request.method()} ${url.pathname}`);
      expect(request.headers()['x-nabs-tenant']).toBe(tenant);
      if (url.pathname === '/v1/articles') {
        const after = url.searchParams.get('after');
        const afterName = url.searchParams.get('after_name');
        const prefix = url.searchParams.get('sku_prefix');
        const byName = url.searchParams.get('sort') === 'name';
        const rows = byName
          ? [...articles.slice(1), motor]
          : [motor, ...articles.slice(1)];
        const items =
          scoped === organization
            ? rows.filter(
                ({ sku, name }) =>
                  (!after ||
                    (byName && name !== afterName
                      ? name > (afterName ?? '')
                      : sku > after)) &&
                  (!prefix || sku.startsWith(prefix)),
              )
            : [];
        return route.fulfill({
          json: {
            items: items.slice(0, 20),
            next_after: items.length > 20 ? items[19].sku : null,
          },
        });
      }
      expect(scoped).toBe(organization);
      if (url.pathname === '/v1/articles:catalog') {
        const { query, after, filters, limit } = request.postDataJSON();
        expect([20, 50]).toContain(limit);
        expect(request.method()).toBe('POST');
        expect(request.postDataJSON()).toEqual({
          ...(query ? { query } : {}),
          after,
          // The catalog shows every lifecycle until the user filters.
          filters: {
            ...(filters.lifecycle ? { lifecycle: ['active'] } : {}),
            ...(filters.preferred === false ? { preferred: false } : {}),
          },
          limit,
          sort: query ? 'relevance' : expect.stringMatching(/^(?:sku|name)$/),
        });
        const { sort } = request.postDataJSON();
        const matches = query
          ? [motor]
          : [motor, ...articles.slice(1)].sort((a, b) =>
              sort === 'name'
                ? a.name.localeCompare(b.name)
                : a.sku.localeCompare(b.sku),
            );
        // The cursor is the last row of the first page in the chosen order.
        if (after)
          expect(after).toEqual({
            sku: matches[limit - 1].sku,
            name: matches[limit - 1].name,
          });
        const items = (
          after ? matches.slice(limit) : matches.slice(0, limit)
        ).map((article) => ({
          ...article,
          management: { lifecycle: 'active', preferred: false },
        }));
        return route.fulfill({
          json: {
            items,
            next_after:
              !after && matches.length > limit
                ? { sku: matches[limit - 1].sku, name: matches[limit - 1].name }
                : null,
            truncated: false,
          },
        });
      }
      if (url.pathname === '/v1/articles:search-page') {
        expect(request.postDataJSON()).toEqual({
          query: 'motor',
          limit: 20,
          sort: 'relevance',
          after: null,
        });
        return route.fulfill({
          json: { items: [motor], next_after: null, truncated: false },
        });
      }
      if (url.pathname === `/v1/articles/${motor.id}/rename`) {
        expect(request.postDataJSON()).toEqual({
          name: 'Motor 48 V',
          expectedRevision: 1,
        });
        motor = { ...motor, name: 'Motor 48 V', revision: 2 };
        return route.fulfill({ json: motor });
      }
      if (url.pathname === `/v1/articles/${motor.id}/management`)
        return route.fulfill({
          json: {
            article_id: motor.id,
            article_revision: motor.revision,
            lifecycle: 'active',
            new_document_use: 'allowed',
            standard_kind: 'regular',
            standard_references: [],
            preferred: false,
          },
        });
      if (url.pathname === `/v1/articles/${motor.id}/sales-text`)
        return route.fulfill({
          json: { article_id: motor.id, revision: motor.revision },
        });
      expect(url.pathname).toBe(`/v1/articles/${motor.id}`);
      return route.fulfill({ json: motor });
    });

    await page.goto('/local-access');
    await page.getByLabel('Demo token').fill('synthetic-article-editor');
    await page.getByRole('button', { name: 'Use for this session' }).click();
    await expectScope(page);
    await chooseScope(page, { label: 'NovaMotion / Main Works' });
    const header = page.getByRole('banner');
    await inSidebar(page, () =>
      expect(personalSettings(page)).toContainText('Alex Meyer'),
    );
    const goal = workspaceGoal(page);
    const main = page.getByRole('main');
    const articlesTab = main.getByRole('link', {
      name: 'Articles',
      exact: true,
    });
    const articleResults = main.getByRole('region', {
      name: 'Articles',
      exact: true,
    });

    await openWorkspaceSearch(page);
    await goal.fill('motor');
    await goal.press('Enter');
    await expect(
      main.getByRole('heading', { name: 'Extended Search' }),
    ).toBeVisible();
    await expect(main.getByRole('link', { name: 'MOTOR-SUP' })).toBeVisible();
    await articlesTab.press('Enter');
    await expect(articlesTab).toHaveAttribute('aria-current', 'page');
    await expect(main.getByRole('link', { name: 'MOTOR-SUP' })).toHaveCount(0);
    await expect(
      articleResults.getByRole('link', { name: 'NM-01' }),
    ).toBeVisible();
    await expect(main.getByRole('textbox')).toHaveCount(0);
    await expect(articleResults.getByLabel('Sort by')).toHaveValue('relevance');
    await main.getByLabel('Lifecycle', { exact: true }).selectOption('active');
    await main.getByText('Additional filters', { exact: true }).press('Enter');
    await main.getByLabel('Preferred part', { exact: true }).selectOption('no');
    await main.getByRole('button', { name: 'Apply filters' }).press('Enter');
    await expect(
      main.getByRole('button', { name: /Remove filter:.*Not preferred/ }),
    ).toBeVisible();
    const filtered = page.url();
    const motorLink = articleResults.getByRole('link', { name: 'NM-01' });
    await motorLink.click();
    await expect(
      main.getByRole('heading', { name: 'Motor 48V' }),
    ).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(filtered);
    await expect(motorLink).toBeVisible();
    const readsBeforeSwitch = calls.length;
    await chooseScope(page, { label: 'NovaMotion / Service West' });
    // A company change clears the shared search.
    await expect(await openWorkspaceSearch(page)).toHaveValue('');
    await closeWorkspaceSearch(page);
    await expect(motorLink).toHaveCount(0);
    await expect(main).toContainText(
      'Select the company and organization from the link',
    );
    expect(calls).toHaveLength(readsBeforeSwitch);
    await chooseScope(page, { label: 'NovaMotion / Main Works' });
    await expect(motorLink).toBeVisible();
    await main
      .getByRole('button', { name: /Remove filter:.*Not preferred/ })
      .click();
    await expect(page).not.toHaveURL(/preferred=no/);
    await main.getByRole('button', { name: 'Clear filters' }).click();
    await expect(page).not.toHaveURL(/lifecycle=active/);

    if (viewport.width < 760)
      await page.getByRole('button', { name: 'Menu', exact: true }).click();
    await page.getByRole('link', { name: 'Master data', exact: true }).click();
    await expect(main.getByLabel('Search by article no. or name')).toHaveCount(
      0,
    );
    await expect(main.getByLabel('SKU starts with')).toHaveCount(0);

    await expect(main.getByRole('link', { name: 'NM-01' })).toBeVisible();
    const size = main.getByRole('combobox', { name: 'Per page' });
    await expect(size).toHaveValue('50');
    await expect(main.getByText('Page 1 of 1')).toBeVisible();
    const statusFilter = main.getByRole('combobox', {
      name: 'Status',
      exact: true,
    });
    await expect(statusFilter.locator('option[value="active"]')).toHaveText(
      'Active (21)',
    );
    await statusFilter.selectOption('active');
    await main.getByRole('button', { name: /Remove filter:.*Active/ }).click();
    await expect(statusFilter).toBeFocused();
    await expect(main.getByText('Page 1 of 1')).toBeVisible();
    await showPageTools(page);
    const columns = page.getByRole('button', { name: 'Columns', exact: true });
    await columns.press('Enter');
    const panel = page.getByRole('dialog', { name: 'Columns' });
    const traits = panel.getByRole('checkbox', { name: 'Status' });
    // The modal sheet hides the page from assistive tech while it is open.
    const statusColumn = page
      .locator('main')
      .getByRole('columnheader', { name: 'Status', includeHidden: true });
    await traits.press('Space');
    await expect(traits).not.toBeChecked();
    await expect(traits).toBeFocused();
    await expect(statusColumn).toHaveCount(0);
    await panel.getByText('Status', { exact: true }).click();
    await expect(traits).toBeChecked();
    await expect(statusColumn).toBeVisible();
    await traits.click();
    await expect(traits).not.toBeChecked();
    await expect(statusColumn).toHaveCount(0);
    await panel.getByRole('button', { name: 'Default view' }).click();
    await expect(traits).toBeChecked();
    await traits.press('Escape');
    await expect(columns).toBeFocused();
    await page.getByRole('button', { name: 'Hide settings and help' }).click();
    await expect(columns).toBeHidden();
    await page.getByRole('button', { name: 'Show settings and help' }).click();
    await expect(columns).toBeVisible();
    await expect(panel).toBeHidden();
    await size.selectOption('20');
    await expect(main.getByText('Page 1 of 2')).toBeVisible();
    // The catalog lends its order and filters to the central search.
    await (
      await openPageFilters(page)
    )
      .getByLabel('Sort by')
      .selectOption('name');
    await closeWorkspaceSearch(page);
    await expect(main.getByRole('row').nth(1)).toContainText('Bracket 02');
    await expect(main.locator('nabs-page-stepper')).not.toContainText('of');
    // A paged owner response cannot tell us how many matches exist overall.
    await expect(statusFilter.locator('option[value="active"]')).toHaveText(
      'Active',
    );
    await main.getByRole('button', { name: 'Next page' }).click();
    await expect(main.getByRole('link', { name: 'NM-01' })).toBeVisible();
    await expect(main.getByText('Page 2 of 2')).toBeVisible();
    await size.selectOption('50');
    await expect(main.getByText('Page 1 of 1')).toBeVisible();
    await size.selectOption('20');
    await (
      await openPageFilters(page)
    )
      .getByLabel('Sort by')
      .selectOption('sku');
    await closeWorkspaceSearch(page);
    await expect(main.getByRole('row').nth(1)).toContainText('Motor 48V');
    await main.getByRole('button', { name: 'Next page' }).click();
    await expect(main.getByRole('link', { name: 'NM-21' })).toBeVisible();
    await main.getByRole('button', { name: 'Previous page' }).click();
    await expect(main.getByRole('link', { name: 'NM-01' })).toBeVisible();
    await openWorkspaceSearch(page);
    if (viewport.name === 'desktop') {
      await goal.fill('motor');
      const dialog = workspaceSearchDialog(page);
      const hit = dialog.getByRole('option', { name: /NM-01/ });
      await expect(hit).toBeVisible();
      // Hover near the trailing edge: opening the preview must leave this
      // point clickable on the same option, even when filters are present.
      const point = await hit.evaluate((row) => {
        const { right, top, height } = row.getBoundingClientRect();
        return { x: right - 12, y: top + height / 2 };
      });
      await page.mouse.move(point.x, point.y);
      await expect(dialog.getByRole('complementary')).toContainText('NM-01');
      expect(
        await hit.evaluate(
          (row, { x, y }) => row.contains(document.elementFromPoint(x, y)),
          point,
        ),
      ).toBe(true);
    }
    await closeWorkspaceSearch(page);
    await expect(workspaceSearchTrigger(page)).toBeInViewport();
    const pageFilters = await openPageFilters(page);
    await pageFilters
      .getByLabel('Lifecycle', { exact: true })
      .selectOption('active');
    await pageFilters
      .getByLabel('Preferred part', { exact: true })
      .selectOption('no');
    await applyPageFilters(page);
    const table = main.getByRole('table', { name: 'Article catalog' });
    // Preferred parts carry a star; the filter itself is shown as a chip.
    await expect(
      main.getByRole('button', { name: /Remove filter:.*Not preferred/ }),
    ).toBeVisible();
    await expect(table.getByText('Preferred', { exact: true })).toHaveCount(0);
    await expect(table.getByRole('link')).toHaveCount(20);
    await main.getByRole('button', { name: 'Next page' }).press('Enter');
    await expect(table.getByRole('link')).toHaveText(['NM-21']);
    await main.getByRole('button', { name: 'Previous page' }).press('Enter');
    await expect(table.getByRole('link')).toHaveCount(20);
    // A table that overflows becomes a focusable, named scroll region.
    const scroller = main
      .locator('nabs-table-scroll')
      .getByRole('region', { name: 'Article catalog' });
    if (await scroller.count())
      await expect(scroller).toHaveAttribute('tabindex', '0');
    await expect(page.locator('html')).toHaveJSProperty(
      'scrollWidth',
      viewport.width,
    );
    await main.getByRole('link', { name: 'NM-01' }).scrollIntoViewIfNeeded();
    await page.screenshot({
      path: testInfo.outputPath('workspace-catalog.png'),
    });
    // The tooltip of the focused paging button lies outside the landmarks.
    expect(
      (
        await new AxeBuilder({ page })
          .exclude('.cdk-overlay-container')
          .analyze()
      ).violations,
    ).toEqual([]);

    const trigger = workspaceSearchTrigger(page);
    await openWorkspaceSearch(page);
    await expect(
      header.getByText('The assistant is not available here.', {
        exact: false,
      }),
    ).toHaveCount(0);
    await closeWorkspaceSearch(page);
    await expect(trigger).toBeFocused();
    await trigger.press('Enter');
    await workspaceSearchDialog(page)
      .getByRole('button', { name: 'Close', exact: true })
      .press('Enter');
    await expect(trigger).toBeFocused();

    const detail = main.getByRole('link', { name: 'NM-01' });
    const href = await detail.getAttribute('href');
    await detail.click();
    await main.getByRole('button', { name: 'Edit', exact: true }).click();
    await main.getByLabel('Name', { exact: true }).fill('Motor 48 V');
    await main.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(
      main.getByRole('heading', { name: 'Motor 48 V' }),
    ).toBeVisible();
    await expect(main.getByText('Saved.')).toBeVisible();
    // The save is read back next; other sections may reread on their own.
    const rename = `POST /v1/articles/${motor.id}/rename`;
    expect(calls.filter((call) => call === rename)).toHaveLength(1);
    expect(
      calls
        .slice(calls.indexOf(rename))
        .filter((call) => !call.endsWith('/management'))
        .slice(0, 2),
    ).toEqual([rename, `GET /v1/articles/${motor.id}`]);

    await chooseScope(page, { label: 'NovaMotion / Service West' });
    await expect(page).toHaveURL(href!);
    await expect(
      main.getByText('Select the company and organization from the link', {
        exact: false,
      }),
    ).toBeVisible();
    await expect(
      main.getByRole('button', { name: 'Edit', exact: true }),
    ).toHaveCount(0);
    await chooseScope(page, { value: '2' });
    await expect(main.getByRole('heading', { name: 'Motor 48 V' })).toHaveCount(
      0,
    );
    await openWorkspaceSearch(page);
    await expect(
      header.getByText('Recent searches and goals', { exact: true }),
    ).toHaveCount(0);
    await closeWorkspaceSearch(page);
    await main.getByRole('link', { name: 'Back to articles' }).click();
    await expect(
      main.getByRole('link', { name: 'Register article' }),
    ).toHaveCount(0);
    await expect(
      main.getByRole('region', { name: 'Article catalog' }).getByRole('status'),
    ).toContainText('You do not have permission');
    expect(calls).not.toContain('POST /v1/workspace/goals');
  });
}
