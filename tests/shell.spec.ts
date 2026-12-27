import { answerRegistryPageReads } from './support/registry-page-reads';
import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {
  chooseScope,
  choosePreference,
  chosenScope,
  openPersonalSettings,
  openProductsPage,
  openSidebar,
  personalSettings,
  scopeSwitcher,
} from './support/workspace-preferences';
import { stubWorkspaceSignIn } from './support/stock-threshold-signin';
import {
  closeWorkspaceSearch,
  openWorkspaceSearch,
  workspaceGoal,
  workspaceSearchTrigger,
} from './support/workspace-search';

test('keyboard navigation, focus, unsigned context and persistent preferences', async ({
  page,
}) => {
  await page.goto('/');
  await page.keyboard.press('Tab');
  await expect(
    page.getByRole('link', { name: 'Skip to content' }),
  ).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
  // Unsigned, the switcher at the top of the sidebar names no company.
  await expect(page.locator('[data-sidebar="header"]')).toContainText(
    'No company selected',
  );
  await expect(page.getByLabel('Demo token')).toHaveCount(0);
  await page
    .getByRole('navigation', { name: 'Modules' })
    .getByRole('link', { name: 'Master data' })
    .press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
  // One sidebar: the active module unfolds its sub-areas below it.
  const rail = page.getByRole('navigation', { name: 'Modules' });
  const articles = rail.getByRole('link', { name: 'Articles', exact: true });
  await expect(articles).toHaveAttribute('aria-current', 'page');
  await expect(
    rail.getByRole('link', { name: 'Users', exact: true }),
  ).toHaveCount(0);
  // The chevron folds a module's sub-areas away and back.
  const entries = rail.getByRole('button', {
    name: 'Sub-areas of Master data',
  });
  await expect(entries).toHaveAttribute('aria-expanded', 'true');
  await entries.press('Enter');
  await expect(entries).toHaveAttribute('aria-expanded', 'false');
  await expect(articles).toBeHidden();
  await entries.press('Enter');
  await expect(articles).toBeVisible();
  // So does its name, and other modules stay as they are.
  const masterName = rail.getByRole('button', {
    name: 'Master data',
    exact: true,
  });
  await masterName.press('Enter');
  await expect(articles).toBeHidden();
  await masterName.press('Enter');
  await expect(articles).toBeVisible();
  const crumbs = page.getByRole('navigation', { name: 'Breadcrumbs' });
  await expect(crumbs).toHaveText(/Master data\s*Articles/);
  await expect(crumbs.getByRole('link', { name: 'Master data' })).toHaveCount(
    1,
  );
  await expect(crumbs.locator('[aria-current="page"]')).toHaveText('Articles');
  const help = page.getByRole('button', { name: 'View help' });
  await help.press('Enter');
  const panelTitle = page.getByRole('heading', { name: 'Article guide' });
  await expect(panelTitle).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(help).toBeFocused();
  const collapse = page
    .getByRole('banner')
    .getByRole('button', { name: 'Collapse module labels' });
  await expect(collapse).toHaveAttribute('aria-expanded', 'true');
  await collapse.press('Enter');
  // The icon rail opens a module's sub-areas in a menu by keyboard, click
  // or touch; Escape closes it and returns to the module.
  const masterData = rail.getByRole('button', { name: 'Master data' });
  await expect(articles).toBeHidden();
  await masterData.press('Enter');
  await expect(masterData).toHaveAttribute('aria-expanded', 'true');
  const flyout = page.getByRole('menu', { name: 'Master data' });
  await expect(
    flyout.getByRole('menuitem', { name: 'Master data' }),
  ).toBeFocused();
  const flyoutArticles = flyout.getByRole('menuitem', {
    name: 'Articles',
    exact: true,
  });
  await expect(flyoutArticles).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(flyout).toBeHidden();
  await expect(masterData).toBeFocused();
  await masterData.click();
  await flyoutArticles.click();
  await expect(flyout).toBeHidden();
  await expect(page).toHaveURL(/\/products$/);
  // The account menu at the bottom of the sidebar holds the preferences.
  const preferences = personalSettings(page);
  await preferences.press('Enter');
  const account = page.getByRole('menu');
  await expect(account).toBeVisible();
  const language = page.getByRole('menuitem', { name: /^Language/ });
  await expect(language).toBeFocused();
  await language.press('ArrowRight');
  await expect(
    page.getByRole('menuitemradio', { name: 'English' }),
  ).toBeFocused();
  await page.getByRole('menuitemradio', { name: 'Deutsch' }).press('Enter');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(preferences).toBeFocused();
  await choosePreference(page, /^Farbschema/, 'Dunkles Design');
  await choosePreference(page, /^Anzeigedichte/, 'Kompakt');
  await page.reload();
  await expect(
    page.getByRole('heading', { name: 'Artikel', exact: true }),
  ).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('html')).toHaveAttribute('data-density', 'compact');
  await expect(
    page.getByRole('navigation', { name: 'Module' }).getByRole('link', {
      name: 'Artikel',
      exact: true,
    }),
  ).toBeHidden();
  await expect(
    page.getByRole('button', { name: 'Modulbeschriftungen ausklappen' }),
  ).toBeVisible();
  await preferences.press('Enter');
  await expect(page.getByRole('menuitem', { name: 'Anmeldung' })).toBeVisible();
  await page.getByRole('menuitem', { name: 'Anmeldung' }).click();
  await expect(page).toHaveURL(
    (url) =>
      url.pathname === '/local-access' &&
      url.searchParams.get('returnTo') === '/products',
  );
  await expect(page.getByRole('main')).toBeFocused();
  await expect(page.getByRole('menu')).toHaveCount(0);
});

test('cancelled navigation preserves unsubmitted edits', async ({ page }) => {
  await page.goto('/products/new');
  await page.getByLabel('Name', { exact: true }).fill('Unsubmitted name');
  page.once('dialog', (dialog) => dialog.dismiss());
  await page.getByRole('link', { name: 'Cancel' }).click();
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue(
    'Unsubmitted name',
  );
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('link', { name: 'Cancel' }).click();
  await expect(page).toHaveURL(/\/products$/);
});

const designs = [
  {
    name: 'workspace-light',
    path: '/',
    color: 'light',
    width: 1280,
    height: 800,
  },
  {
    name: 'products-dark',
    path: '/products',
    color: 'dark',
    width: 1280,
    height: 800,
  },
  {
    name: 'products-mobile',
    path: '/products',
    color: 'light',
    width: 390,
    height: 844,
  },
] as const;

for (const design of designs) {
  test(`accessibility and layout: ${design.name}`, async ({ page }) => {
    await page.route('**/release.json', (route) =>
      route.fulfill({ json: { release: '2026.12.15.2' } }),
    );
    await page.setViewportSize({ width: design.width, height: design.height });
    await page.emulateMedia({
      colorScheme: design.color,
      reducedMotion: 'reduce',
    });
    await page.goto(design.path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('html')).toHaveCSS('color-scheme', design.color);
    const scan = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(scan.violations).toEqual([]);
    if (design.width < 400) {
      await page.setViewportSize({ width: 320, height: 720 });
      const modules = page.getByRole('navigation', { name: 'Modules' });
      const menu = page.getByRole('banner').getByRole('button', {
        name: 'Menu',
      });
      const masterData = modules.getByRole('button', {
        name: 'Master data',
        exact: true,
      });
      await expect(masterData).toBeHidden();
      // The Menu opens a modal drawer over the content: nothing below moves,
      // focus starts in the drawer and comes back to the Menu button.
      const content = page.locator('#content');
      const before = await content.boundingBox();
      // The modal drawer hides the rest from assistive technology, so read
      // the Menu button's state directly.
      const trigger = page.locator('button[data-sidebar="trigger"]');
      await menu.press('Enter');
      await expect(trigger).toHaveAttribute('aria-expanded', 'true');
      const menuDrawer = page.getByRole('dialog', { name: 'Menu' });
      await expect(
        menuDrawer.getByRole('button', { name: 'Close', exact: true }),
      ).toBeFocused();
      await expect(masterData).toBeVisible();
      expect(await content.boundingBox()).toEqual(before);
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
      await page.keyboard.press('Escape');
      await expect(menuDrawer).toBeHidden();
      await expect(masterData).toBeHidden();
      await expect(trigger).toHaveAttribute('aria-expanded', 'false');
      await expect(menu).toBeFocused();
      // A click on the backdrop beside the drawer closes it as well.
      await menu.click();
      await expect(
        menuDrawer.getByRole('link', { name: 'Workspace' }),
      ).toBeVisible();
      await page.mouse.click(310, 400);
      await expect(menuDrawer).toBeHidden();
      await expect(menu).toBeFocused();
      // The fixed breadcrumb names the module without another navigation row.
      await expect(page.locator('nabs-breadcrumb-bar')).toContainText(
        'Master data',
      );
      expect(await page.locator('html').evaluate((el) => el.scrollWidth)).toBe(
        320,
      );
      const scroller = page.locator('.shell-scroll');
      const sideways = () =>
        scroller.evaluate((el) => el.scrollWidth - el.clientWidth);
      expect(await sideways()).toBe(0);
      // On short screens, reach the footer after the form.
      await page.setViewportSize({ width: 320, height: 480 });
      await page.goto('/products/new');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      expect(await sideways()).toBe(0);
      await expect(page.getByRole('contentinfo')).not.toBeInViewport({
        ratio: 1,
      });
      await scroller.evaluate((el) => (el.scrollTop = el.scrollHeight));
      expect(await scroller.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
      const footer = page.getByRole('contentinfo');
      // Scroll offsets are rounded to whole CSS pixels.
      await expect(footer).toBeInViewport({ ratio: 0.98 });
      await page.setViewportSize({ width: 320, height: 720 });
      const details = footer.getByRole('button', { name: 'Status details' });
      const status = footer.locator('#workspace-status-details');
      await expect(status).toBeHidden();
      await details.press('Enter');
      await expect(details).toHaveAttribute('aria-expanded', 'true');
      await expect(status).toBeVisible();
      await expect(status).toContainText('Release 2026.12.15.2');
      await expect(status).not.toContainText(/Environment|Background activity/);
      const notifications = footer.getByRole('button', {
        name: 'Notifications',
      });
      await notifications.press('Enter');
      const drawer = page.getByRole('dialog', { name: 'Notifications' });
      const close = drawer.getByRole('button', { name: 'Close', exact: true });
      await expect(close).toBeFocused();
      await expect(drawer).toContainText('Sign in to check notifications');
      expect(
        (
          await new AxeBuilder({ page })
            .exclude('.cdk-overlay-container')
            .analyze()
        ).violations,
      ).toEqual([]);
      await page.keyboard.press('Escape');
      await expect(drawer).toBeHidden();
      await expect(notifications).toBeFocused();
      await notifications.press('Escape');
      await expect(status).toBeHidden();
      await expect(details).toHaveAttribute('aria-expanded', 'false');
      await expect(details).toBeFocused();
      // Following a link in the drawer closes it and opens the page.
      await menu.click();
      await menuDrawer
        .getByRole('link', { name: 'Workspace', exact: true })
        .click();
      await expect(page).toHaveURL(/\/$/);
      await expect(menuDrawer).toBeHidden();
      await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    }
  });
}

const actorId = 'c91e4897-7e64-4795-9d29-b2640f49c7a1';
const company =
  'NovaMotion International Drive Systems & Industrial Automation GmbH';
const workspaceGrants = [
  {
    tenant_id: 'ddcae139-c1e8-47d2-8b48-349cb6f30ce5',
    organization_id: '3e793fb5-75a7-45f6-8f66-45a58fcec674',
    permissions: ['master-data.article.read'],
  },
  {
    tenant_id: 'ddcae139-c1e8-47d2-8b48-349cb6f30ce5',
    organization_id: 'a260610d-ebcf-4bb7-b871-9d221ace30a8',
    permissions: ['master-data.article.read'],
  },
];

async function openScopedWorkspace(page: Page) {
  await page.route('**/demo-oidc.json', (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.route('**/v1/session', (route) =>
    route.fulfill({
      json: { actor_id: actorId, grants: workspaceGrants },
    }),
  );
  await page.goto('/local-access');
  await page.getByLabel('Demo token').fill('shell-fixture');
  await page.getByRole('button', { name: 'Use for this session' }).click();
  await expect(workspaceSearchTrigger(page)).toBeVisible();
  await openSidebar(
    page,
    page
      .getByRole('navigation', { name: 'Modules' })
      .getByRole('link', { name: 'Workspace', exact: true }),
  );
  await page
    .getByRole('navigation', { name: 'Modules' })
    .getByRole('link', { name: 'Workspace', exact: true })
    .click();
  // On a phone the drawer closes after navigation; let it settle.
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

test('ordinary OIDC sign-in renews on activity and never treats access expiry as idle timeout', async ({
  page,
}) => {
  const now = new Date('2026-01-01T12:00:00Z');
  await page.clock.install({ time: now });
  const accessToken = (seconds: number) =>
    `fixture.${Buffer.from(JSON.stringify({ exp: now.valueOf() / 1000 + seconds })).toString('base64url')}.unsigned`;
  const first = accessToken(120);
  const renewed = accessToken(240);
  const resumed = accessToken(480);
  await stubWorkspaceSignIn(page, first);
  const sessionReads: string[] = [];
  await page.route('**/v1/session', (route) => {
    const bearer = route.request().headers()['authorization'];
    sessionReads.push(
      bearer === `Bearer ${first}`
        ? 'initial'
        : bearer === `Bearer ${renewed}`
          ? 'renewed'
          : bearer === `Bearer ${resumed}`
            ? 'resumed'
            : 'unexpected',
    );
    return route.fulfill({
      json: {
        actor_id: actorId,
        display_name: 'Robin Example',
        grants: workspaceGrants,
      },
    });
  });
  let renewals = 0;
  await page.route('**/protocol/openid-connect/token', (route) => {
    const request = new URLSearchParams(route.request().postData() ?? '');
    const attempt =
      request.get('grant_type') === 'refresh_token' ? ++renewals : 0;
    const headers = { 'Access-Control-Allow-Origin': 'http://127.0.0.1:4200' };
    if (attempt === 2) return route.fulfill({ status: 503, headers });
    if (attempt === 4)
      return route.fulfill({
        status: 400,
        headers,
        json: { error: 'invalid_grant' },
      });
    return route.fulfill({
      headers,
      json: {
        access_token: attempt === 0 ? first : attempt === 1 ? renewed : resumed,
        refresh_token: `fixture-refresh-${attempt}`,
        token_type: 'Bearer',
      },
    });
  });
  // Signed out, the access page goes straight to the provider's login form.
  await page.goto('/local-access');
  await expect(page).toHaveURL('/');
  await expect(personalSettings(page)).toHaveAccessibleName(
    'Personal settings · Robin Example',
  );
  const prompt = await openWorkspaceSearch(page);
  await prompt.fill('motor');
  // The open search dialog hides the page, the status bar included, from
  // assistive tech; the notice still shows there.
  const footer = page.locator('footer.statusbar');
  await page.clock.fastForward(70_000);
  await expect(
    footer.getByText('Sign-in access needs renewal soon.'),
  ).toBeVisible();
  expect(renewals).toBe(0);
  await prompt.press('ArrowLeft');
  await expect.poll(() => sessionReads).toEqual(['initial', 'renewed']);
  await expect(
    footer.getByText('Sign-in access needs renewal soon.'),
  ).toHaveCount(0);
  await expect(prompt).toHaveValue('motor');
  await page.clock.fastForward(180_000);
  const renew = footer.getByRole('button', { name: 'Renew sign-in access' });
  await expect(prompt).toHaveCount(0);
  await expect(
    footer.getByText('Renew sign-in access to continue.'),
  ).toBeVisible();
  expect(renewals).toBe(1);
  await renew.click();
  await expect.poll(() => renewals).toBe(2);
  await expect(renew).toBeVisible();
  await page.clock.fastForward(11_000);
  await renew.click();
  await expect
    .poll(() => sessionReads)
    .toEqual(['initial', 'renewed', 'resumed']);
  await expect(prompt).toBeVisible();
  // Once the provider refuses renewal the session has ended: straight to
  // its login form, no signed-out Workspace page in between.
  await page.unroute('**/protocol/openid-connect/auth?**');
  await page.route('**/protocol/openid-connect/auth?**', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<title>Provider</title><h1>Provider sign-in</h1>',
    }),
  );
  const loginForm = page.waitForRequest('**/protocol/openid-connect/auth?**');
  await page.clock.fastForward(220_000);
  await renew.click();
  await expect.poll(() => renewals).toBe(4);
  expect(new URL((await loginForm).url()).searchParams.get('prompt')).toBe(
    null,
  );
  await expect(
    page.getByRole('heading', { name: 'Provider sign-in' }),
  ).toBeVisible();
});

test('personal settings show only a current owner-verified session', async ({
  page,
}) => {
  const now = new Date('2026-01-01T12:00:00Z');
  await page.clock.install({ time: now });
  const claims = Buffer.from(
    JSON.stringify({
      exp: now.valueOf() / 1000 + 60,
      preferred_username: 'Unverified name',
    }),
  ).toString('base64url');
  await page.route('**/demo-oidc.json', (route) =>
    route.fulfill({ status: 404 }),
  );
  let releasePrevious = () => {};
  const previous = new Promise<void>((resolve) => {
    releasePrevious = resolve;
  });
  const invalidNames = [
    { name: 'Invalid object' },
    null,
    '   ',
    'Invalid\u0000name',
    'Invalid\u202ename',
    '😀'.repeat(121),
    actorId,
  ];
  await page.route('**/v1/session', async (route) => {
    const bearer = route.request().headers()['authorization'];
    if (bearer === 'Bearer denied-fixture') {
      await route.fulfill({ status: 403 });
      return;
    }
    if (bearer === 'Bearer pending-fixture') await previous;
    const invalid = /^Bearer invalid-name-(\d+)$/.exec(bearer);
    const displayName = invalid
      ? invalidNames[Number(invalid[1])]
      : {
          'Bearer verified-fixture': 'Robin Example',
          [`Bearer named.${claims}.unsigned`]: 'Robin Example',
          'Bearer pending-fixture': 'Previous Account',
          'Bearer replacement-fixture': 'Alex Example',
          'Bearer malformed-fixture': 'Unverified owner label',
        }[bearer];
    await route.fulfill({
      json: {
        actor_id:
          bearer === 'Bearer malformed-fixture'
            ? 'unknown'
            : bearer === 'Bearer replacement-fixture'
              ? '6d8b012e-4956-4bdb-b7ce-fe46f1b1b8c0'
              : actorId,
        grants: workspaceGrants,
        display_name: displayName,
      },
    });
  });
  await page.goto('/local-access');
  const header = page.getByRole('banner');
  const settings = personalSettings(page);
  const signedIn = 'Personal settings · Signed in';
  const named = 'Personal settings · Robin Example';
  const signedOut = 'Personal settings';
  const submit = async (value: string) => {
    const request = page.waitForRequest('**/v1/session');
    await page.getByLabel('Demo token').fill(value);
    await page.getByRole('button', { name: 'Use for this session' }).click();
    await request;
  };
  await expect(settings).toHaveAccessibleName(signedOut);
  await submit(`fixture.${claims}.unsigned`);
  await expect(settings).toHaveAccessibleName(signedIn);
  await expect(header).not.toContainText(/Unverified name/);
  await submit(`named.${claims}.unsigned`);
  await expect(settings).toHaveAccessibleName(named);
  await page.clock.fastForward(60_000);
  await expect(settings).toHaveAccessibleName(signedOut);

  await submit('verified-fixture');
  await expect(settings).toHaveAccessibleName(named);
  await page.getByRole('button', { name: 'Clear session credential' }).click();
  await expect(
    page.getByRole('button', { name: /^Company and organization: / }),
  ).toBeHidden();
  await expect(settings).toHaveAccessibleName(signedOut);

  await submit('verified-fixture');
  await expect(settings).toHaveAccessibleName(named);
  try {
    await submit('pending-fixture');
    await expect(settings).toHaveAccessibleName(signedOut);
    const cancelled = page.waitForEvent(
      'requestfailed',
      (request) =>
        request.headers()['authorization'] === 'Bearer pending-fixture',
    );
    await submit('replacement-fixture');
    await cancelled;
    await expect(
      page.getByRole('button', { name: /^Company and organization: / }),
    ).toBeVisible();
  } finally {
    releasePrevious();
  }
  await expect(settings).toHaveAccessibleName(
    'Personal settings · Alex Example',
  );

  const denial = page.waitForResponse('**/v1/session');
  await submit('denied-fixture');
  expect((await denial).status()).toBe(403);
  await expect(settings).toHaveAccessibleName(signedOut);
  await submit('malformed-fixture');
  await expect(
    page.getByRole('button', { name: /^Company and organization: / }),
  ).toBeVisible();
  await expect(settings).toHaveAccessibleName(signedOut);
  for (const index of invalidNames.keys()) {
    await submit(`invalid-name-${index}`);
    await expect(settings).toHaveAccessibleName(signedIn);
    await page
      .getByRole('button', { name: 'Clear session credential' })
      .click();
    await expect(settings).toHaveAccessibleName(signedOut);
  }
});

test('a single unnamed company shows a neutral name without a number', async ({
  page,
}) => {
  await page.route('**/demo-oidc.json', (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.route('**/v1/**', (route) =>
    route.fulfill({
      json: { actor_id: actorId, grants: [workspaceGrants[0]] },
    }),
  );
  await page.goto('/local-access');
  await page.getByLabel('Demo token').fill('unnamed-company-fixture');
  await page.getByRole('button', { name: 'Use for this session' }).click();
  // One company: the switcher names it and offers it as the only choice.
  const scope = await scopeSwitcher(page);
  await expect(scope).toHaveAccessibleName('Company and organization: Company');
  await scope.click();
  await expect(page.getByRole('menuitemradio')).toHaveText(['Company']);
});

test('a long verified display name stays plain text and usable in the mobile settings', async ({
  page,
}) => {
  const width = 320;
  await page.setViewportSize({ width, height: 720 });
  const name = `<i>${'Ä'.repeat(111)}</i> 😀`;
  const ownerRequests: string[] = [];
  await page.route('**/demo-oidc.json', (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.route('**/v1/**', (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    ownerRequests.push(`${request.method()} ${path}`);
    if (path === '/v1/articles:catalog')
      return route.fulfill({
        json: {
          items: [
            {
              id: 'c0120000-0000-4000-8000-000000000001',
              sku: 'NM-BEARING',
              name: 'Ball bearing 6204',
              revision: 1,
              management: { lifecycle: 'active', preferred: false },
            },
          ],
          next_after: null,
          truncated: false,
        },
      });
    return route.fulfill({
      json: {
        actor_id: actorId,
        grants: [
          {
            ...workspaceGrants[0],
            tenant_name: company,
            organization_name: 'Assembly and Distribution',
          },
          workspaceGrants[1],
          // Only the company profile names this one.
          {
            ...workspaceGrants[1],
            organization_id: '7d1f3c52-08a4-4c1e-9b3d-5f0e2a6c4b18',
            tenant_name: 'Synthetic Works GmbH',
            organization_name: 'Synthetic Works GmbH',
          },
        ],
        display_name: name,
      },
    });
  });
  await answerRegistryPageReads(page);
  await page.goto('/local-access');
  await page.getByLabel('Demo token').fill('long-name-fixture');
  await page.getByRole('button', { name: 'Use for this session' }).click();
  const header = page.getByRole('banner');
  const preferences = personalSettings(page);
  await openSidebar(page, preferences);
  await expect(preferences).toHaveAccessibleName(`Personal settings · ${name}`);
  await expect(preferences.getByText(name, { exact: true })).toBeVisible();
  const scope = await scopeSwitcher(page);
  await scope.click();
  // Each company leads with its short code, as in the collapsed rail.
  await expect(page.getByRole('menuitemradio')).toHaveText([
    `NI${company} / Assembly and Distribution`,
    'C2Company (2)',
    'SWSynthetic Works GmbH',
  ]);
  await page.keyboard.press('Escape');
  // The start page has its own search field; other pages use the header's.
  await page.keyboard.press('Escape');
  await openProductsPage(page);
  const search = header.locator('nabs-workspace-goal .search-trigger');
  await expect(search).toHaveCount(1);
  const menu = page.locator('button[data-sidebar="trigger"]');
  for (const viewport of [320, 390, 901, 1440]) {
    await page.setViewportSize({ width: viewport, height: 844 });
    const searchBox = await search.boundingBox();
    const menuBox = await menu.boundingBox();
    if (!searchBox || !menuBox) throw new Error('Missing header controls');
    await expect(menu).toBeInViewport({ ratio: 1 });
    await expect(search).toBeInViewport({ ratio: 1 });
    if (viewport > 900) {
      // Wide: the sidebar stays beside the page, the search in the header.
      await expect(preferences).toBeInViewport({ ratio: 1 });
      await expect(scope).toBeInViewport({ ratio: 1 });
      // Wait for the sidebar to finish sliding in before measuring.
      await expect
        .poll(async () => {
          const [m, s] = [await menu.boundingBox(), await search.boundingBox()];
          return !!m && !!s && m.x + m.width < s.x && m.y < s.y + s.height;
        })
        .toBe(true);
    } else if (viewport <= 760) {
      // Phone: the search stands as an icon in the same row as the Menu button.
      await expect(preferences).toBeHidden();
      expect(searchBox.x).toBeGreaterThan(menuBox.x + menuBox.width);
      expect(searchBox.y).toBeLessThan(menuBox.y + menuBox.height);
      if (viewport === 390) {
        const article = page.getByRole('link', { name: 'NM-BEARING' });
        await expect(article).toBeInViewport({ ratio: 1 });
      }
      await search.press('Enter');
      await expect(workspaceGoal(page)).toBeFocused();
      await closeWorkspaceSearch(page);
      await expect(search).toBeFocused();
    }
  }
  await page.setViewportSize({ width, height: 720 });
  await chooseScope(page, '1');
  await openSidebar(page, preferences);
  await expect(preferences).toHaveAccessibleName(`Personal settings · ${name}`);
  await expect(preferences).toBeInViewport({ ratio: 1 });
  await expect(page.locator('html')).toHaveJSProperty('scrollWidth', width);

  await preferences.press('Enter');
  await choosePreference(page, /^Language/, 'Deutsch');
  await expect(preferences).toHaveAccessibleName(
    `Persönliche Einstellungen · ${name}`,
  );
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  // Besides the session, only the Products page read its catalog.
  expect(
    ownerRequests.filter(
      (request) => !/^(GET|POST) \/v1\/articles(:catalog)?$/.test(request),
    ),
  ).toEqual(['GET /v1/session']);
});

test('the verified workspace goal is separate from header preferences', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1280, height: 800 });
  await openScopedWorkspace(page);
  const header = page.getByRole('banner');
  const goal = workspaceSearchTrigger(page);
  await expect(goal).toBeInViewport();
  const preferences = personalSettings(page);
  await expect(preferences).toHaveAccessibleName(
    'Personal settings · Signed in',
  );
  await expect(header).not.toContainText(actorId);
  await chooseScope(page, '1');
  await expect(preferences).toHaveAccessibleName(
    'Personal settings · Signed in',
  );
  await chooseScope(page, '0');
  await preferences.click();
  await expect(page.getByRole('menuitem', { name: /^Language/ })).toBeVisible();
  await expect(
    page.getByRole('menuitem', { name: 'Workspace access' }),
  ).toBeVisible();
  await expect(goal).toBeVisible();
  await expect(
    page
      .getByRole('contentinfo')
      .getByRole('button', { name: 'Notifications' }),
  ).toBeVisible();
  // The open menu floats in an overlay outside the page landmarks.
  expect(
    (await new AxeBuilder({ page }).disableRules(['region']).analyze())
      .violations,
  ).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('mobile Workspace keeps verified scope, search and content usable in EN and DE', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await openScopedWorkspace(page);
  const scroller = page.locator('.shell-scroll');
  const footer = page.getByRole('contentinfo');
  const details = footer.getByRole('button', {
    name: /^(Status details|Statusdetails)$/,
  });
  const preferences = personalSettings(page);
  const goal = workspaceSearchTrigger(page);
  const menu = page.locator('button[data-sidebar="trigger"]');
  for (const locale of ['en', 'de']) {
    await page.setViewportSize({ width: 320, height: 720 });
    // On a phone the account menu sits in the Menu drawer.
    await choosePreference(
      page,
      /^(Language|Sprache)/,
      locale === 'en' ? 'English' : 'Deutsch',
    );
    await choosePreference(
      page,
      /^(Density|Anzeigedichte)/,
      /^(Compact|Kompakt)$/,
    );
    await openPersonalSettings(page);
    const access = page.getByRole('menuitem', {
      name: locale === 'en' ? 'Workspace access' : 'Anmeldung',
    });
    await expect(access).toBeInViewport({ ratio: 1 });
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toHaveCount(0);
    await expect(preferences).toBeFocused();
    await expect(preferences).toHaveAccessibleName(
      locale === 'en'
        ? 'Personal settings · Signed in'
        : 'Persönliche Einstellungen · Angemeldet',
    );
    await page.keyboard.press('Escape');
    await expect(preferences).toBeHidden();
    await expect(menu).toBeFocused();
    await expect(page.locator('html')).toHaveAttribute('lang', locale);
    await scroller.evaluate((el) => (el.scrollTop = 0));

    for (const width of [320, 375, 390]) {
      await page.setViewportSize({ width, height: 720 });
      await expect(menu).toBeInViewport({ ratio: 1 });
      await expect(goal).toBeInViewport({ ratio: 1 });
      expect(await chosenScope(page)).toBe(0);
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(page.locator('html')).toHaveJSProperty('scrollWidth', width);
      expect(
        await scroller.evaluate((el) => el.scrollWidth - el.clientWidth),
      ).toBe(0);
      await scroller.evaluate((el) => (el.scrollTop = el.scrollHeight));
      await expect(footer).toBeInViewport({ ratio: 1 });
      expect(
        await footer.evaluate((el) => el.getBoundingClientRect().height),
      ).toBeLessThanOrEqual(64);
      for (const control of [menu, goal, details]) {
        expect(
          await control.evaluate((el) => el.getBoundingClientRect().height),
        ).toBeGreaterThanOrEqual(44);
      }

      await details.press('Enter');
      await expect(details).toHaveAttribute('aria-expanded', 'true');
      await expect(
        footer.locator('#workspace-status-details'),
      ).toBeInViewport();
      const footerTop = await footer.evaluate(
        (el) => el.getBoundingClientRect().top,
      );
      const main = page.getByRole('main');
      // The integer scroll offset can leave a fraction of a CSS pixel.
      expect(
        await main.evaluate((el) => el.getBoundingClientRect().bottom),
      ).toBeLessThanOrEqual(footerTop + 1);
      await details.press('Escape');
      await scroller.evaluate((el) => (el.scrollTop = 0));
    }

    const input = await openWorkspaceSearch(page);
    await input.fill('NM-1000');
    await expect(input).toHaveValue('NM-1000');
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    await closeWorkspaceSearch(page);
    await expect(goal).toBeFocused();
  }
});
