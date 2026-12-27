import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { forgetWorkspaceSignIn } from './support/preview-browser';
import {
  connectStockReader,
  stubWorkspaceSignIn,
} from './support/stock-threshold-signin';
import {
  choosePreference,
  chooseScope,
  closeDrawer,
  holdWorkspaceAccessOnLoad,
  openWorkspaceAccess,
  setWorkspaceLanguage,
} from './support/workspace-preferences';

const tenant = 'ddcae139-c1e8-47d2-8b48-349cb6f30ce5';
const organization = '3e793fb5-75a7-45f6-8f66-45a58fcec674';
const other = '50c1473d-dfcc-4285-9f93-5d4637b06ca5';
const actor = '77ced91e-b988-4121-a4ed-f77055df87f5';
const alternateActor = 'f27a430b-02c0-45c5-a0c7-d11fa333a3c8';
const token = 'synthetic-notification-planner';
const alternateToken = 'synthetic-second-notification-planner';
const permissions = ['procurement.purchase-order.read'];
const inbox = '/v1/workspace/notifications';
const notificationRoutes = /\/v1\/workspace\/notifications(?:[/?]|$)/;
const purchaseOrder = 'PO-00000042';
const recordLink = `/purchase-orders/${purchaseOrder}?tenant=${tenant}&organization=${organization}`;
const notification = {
  id: '90bb7e26-c3e8-49e9-969f-f64af9f08f5f',
  code: 'purchase-order.overdue',
  severity: 'warning',
  occurredAt: '2026-12-11T10:00:00.123Z',
  title: {
    key: 'notification.purchase-order.overdue',
    params: { purchase_order: purchaseOrder, supplier: 'Fixture Metals' },
    text: `Purchase order ${purchaseOrder} from Fixture Metals is overdue`,
  },
  record: {
    kind: 'order-purchase-order',
    id: '2e6ac071-5ea3-4013-b22d-f7bd0f886ee2',
    number: purchaseOrder,
  },
};

async function session(page: Page) {
  await page.route('**/v1/session', (route) =>
    route.fulfill({
      json: {
        actor_id:
          route.request().headers()['authorization'] ===
          `Bearer ${alternateToken}`
            ? alternateActor
            : actor,
        grants: [
          { tenant_id: tenant, organization_id: organization, permissions },
          {
            tenant_id: other,
            organization_id: organization,
            tenant_name: 'Other company',
            permissions,
          },
          {
            tenant_id: tenant,
            organization_id: other,
            organization_name: 'Restricted team',
            permissions,
          },
        ],
      },
    }),
  );
}

const settings = {
  kinds: [{ code: 'purchase-order.overdue', enabled: true }],
  toasts: true,
  browser: false,
};

const badge = (page: Page) => page.locator('#workspace-notification-count');
const toggle = (page: Page) =>
  page.getByRole('contentinfo').getByRole('button', {
    name: /^(Notifications|Benachrichtigungen)(?: [\d.,]+\+?)?$/,
  });
const drawer = (page: Page) =>
  page.getByRole('dialog', { name: /^(Notifications|Benachrichtigungen)$/ });

test('fixture: opens the record and changes only the signed-in actor’s notification state', async ({
  page,
  browser,
  baseURL,
}, testInfo) => {
  const states = new Map<string, 'unread' | 'read' | 'acknowledged'>();
  const writes: unknown[] = [];
  async function ownerFixture(view: Page) {
    await session(view);
    await view.route(notificationRoutes, (route) => {
      const request = route.request();
      const headers = request.headers();
      const bearer = headers['authorization'];
      expect([`Bearer ${token}`, `Bearer ${alternateToken}`]).toContain(bearer);
      if (headers['x-nabs-tenant'] === other)
        return route.fulfill({ status: 403 });
      expect(headers['x-nabs-tenant']).toBe(tenant);
      expect(headers['x-nabs-organization']).toBe(organization);
      expect(headers['cookie']).toBeUndefined();
      const { pathname, searchParams } = new URL(request.url());
      if (pathname === `${inbox}/settings`)
        return route.fulfill({ json: settings });
      const state = states.get(bearer) ?? 'unread';
      if (pathname === `${inbox}/count`)
        return route.fulfill({
          json: {
            unread: Number(state === 'unread'),
            total: 1,
            truncated: false,
          },
        });
      if (pathname === inbox) {
        expect(request.method()).toBe('GET');
        expect(searchParams.get('limit')).toBe('25');
        return route.fulfill({
          json: { items: [{ ...notification, state }], nextCursor: null },
        });
      }
      expect(pathname).toBe(`${inbox}/${notification.id}/state`);
      expect(request.method()).toBe('PUT');
      const body: unknown = request.postDataJSON();
      writes.push(body);
      states.set(bearer, writes.length === 1 ? 'read' : 'acknowledged');
      return route.fulfill({ status: 204 });
    });
  }
  await ownerFixture(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await connectStockReader(page, token);
  await expect(badge(page)).toHaveText('1 unread');
  await toggle(page).focus();
  await page.keyboard.press('Enter');
  await expect(
    drawer(page).getByRole('button', { name: 'Close', exact: true }),
  ).toBeFocused();
  await expect(
    drawer(page).getByText(
      `Purchase order ${purchaseOrder} from Fixture Metals is overdue`,
    ),
  ).toBeVisible();
  const open = drawer(page).getByRole('link', { name: 'Open', exact: true });
  await expect(open).toHaveAttribute('href', recordLink);
  await page.keyboard.press('Escape');
  await expect(toggle(page)).toBeFocused();
  await expect(badge(page)).toHaveText('1 unread');
  await toggle(page).press('Enter');
  await open.press('Enter');
  await expect(page).toHaveURL(recordLink);
  await expect(drawer(page)).toBeHidden();
  expect(writes).toEqual([]);
  await expect(badge(page)).toHaveText('1 unread');

  await toggle(page).press('Enter');
  await drawer(page)
    .getByRole('button', { name: 'Mark as read' })
    .press('Enter');
  await expect(
    drawer(page).getByRole('button', { name: 'Mark as read' }),
  ).toHaveCount(0);
  await expect(badge(page)).toHaveText('0 unread');
  await drawer(page)
    .getByRole('button', { name: 'Acknowledge', exact: true })
    .press('Enter');
  await expect(
    drawer(page).getByRole('button', { name: 'Acknowledge', exact: true }),
  ).toHaveCount(0);
  await expect(
    drawer(page).getByRole('button', { name: 'Refresh notifications' }),
  ).toBeFocused();
  expect(writes).toEqual([{ state: 'read' }, { state: 'acknowledged' }]);

  const second = await browser.newContext({ baseURL });
  try {
    const secondPage = await second.newPage();
    await ownerFixture(secondPage);
    await connectStockReader(secondPage, alternateToken);
    await expect(badge(secondPage)).toHaveText('1 unread');
    await toggle(secondPage).press('Enter');
    await expect(
      drawer(secondPage).getByRole('button', { name: 'Mark as read' }),
    ).toBeVisible();
  } finally {
    await second.close();
  }

  // A reload in a signed-in tab would first try a silent provider sign-in.
  await forgetWorkspaceSignIn(page);
  await page.reload();
  await openWorkspaceAccess(page, { returning: true });
  await page.getByRole('button', { name: 'Sign in with Keycloak' }).click();
  await expect(page).toHaveURL(recordLink);
});

test('fixture: pages the owner cursor and keeps the mobile German inbox keyboard accessible', async ({
  page,
}, testInfo) => {
  await session(page);
  await page.route(notificationRoutes, (route) => {
    const { pathname, searchParams } = new URL(route.request().url());
    if (pathname.endsWith('/settings'))
      return route.fulfill({ json: settings });
    if (pathname.endsWith('/count'))
      return route.fulfill({
        json: { total: 1000, unread: 1000, truncated: true },
      });
    expect(pathname).toBe(inbox);
    const cursor = searchParams.get('cursor');
    if (cursor === null)
      return route.fulfill({
        json: {
          items: [{ ...notification, state: 'unread' }],
          nextCursor: 'opaque+/?=',
        },
      });
    expect(cursor).toBe('opaque+/?=');
    return route.fulfill({
      json: {
        items: [
          {
            ...notification,
            id: '39a058bb-9db1-461a-916c-d5dc5712f8bd',
            state: 'read',
            title: { key: 'unknown', params: {}, text: 'Second notice' },
          },
        ],
        nextCursor: null,
      },
    });
  });
  await page.setViewportSize({ width: 360, height: 780 });
  await connectStockReader(page, token);
  await setWorkspaceLanguage(page, 'de');
  await choosePreference(page, /^Farbschema/, 'Dunkles Design');
  await closeDrawer(page);
  await expect(badge(page)).toHaveText('1.000 ungelesen (letzte 1.000)');
  await expect(toggle(page)).toHaveAccessibleName('Benachrichtigungen 1.000+');
  await expect(toggle(page)).toHaveAccessibleDescription(
    '1.000 ungelesen (letzte 1.000)',
  );
  await toggle(page).scrollIntoViewIfNeeded();
  await expect(
    toggle(page).getByText('1.000+', { exact: true }),
  ).toBeInViewport();
  expect(
    await page
      .getByRole('contentinfo')
      .evaluate((footer) => footer.getBoundingClientRect().height),
  ).toBeLessThanOrEqual(64);
  await toggle(page).press('Enter');
  await expect(
    drawer(page).getByText(
      `Bestellung ${purchaseOrder} von Fixture Metals ist überfällig`,
    ),
  ).toBeVisible();
  const next = drawer(page).getByRole('button', { name: 'Nächste Seite' });
  await next.press('Enter');
  await expect(drawer(page).getByText('Second notice')).toBeVisible();
  await expect(next).toHaveCount(0);
  await drawer(page)
    .getByRole('button', { name: 'Vorherige Seite' })
    .press('Enter');
  await expect(next).toBeVisible();
  expect(
    await drawer(page).evaluate((panel) => panel.scrollWidth),
  ).toBeLessThanOrEqual(360);
  expect(
    (await new AxeBuilder({ page }).exclude('.cdk-overlay-container').analyze())
      .violations,
  ).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(toggle(page)).toBeFocused();
});

test('fixture: distinguishes unknown, disabled, denied, unavailable and empty and cancels stale reads', async ({
  page,
}) => {
  await session(page);
  let countRequests = 0;
  let outage = false;
  const heldReads: string[] = [];
  let hold: Promise<void> | undefined;
  let release: (() => void) | undefined;
  await page.route(notificationRoutes, async (route) => {
    const headers = route.request().headers();
    const { pathname, search } = new URL(route.request().url());
    // Any member reads the inbox; the owner decides about this organization.
    if (headers['x-nabs-organization'] === other)
      return route.fulfill({ status: 403 });
    expect(headers['x-nabs-organization']).toBe(organization);
    if (headers['x-nabs-tenant'] === other)
      return route.fulfill({ status: 403 });
    expect(headers['x-nabs-tenant']).toBe(tenant);
    if (pathname.endsWith('/settings'))
      return route.fulfill({ json: settings });
    if (pathname.endsWith('/count')) countRequests++;
    if (hold) {
      heldReads.push(pathname + search);
      await hold;
    }
    if (outage) return route.fulfill({ status: 503 });
    return route.fulfill({
      json: pathname.endsWith('/count')
        ? { total: 0, unread: 0, truncated: false }
        : { items: [], nextCursor: null },
    });
  });
  await stubWorkspaceSignIn(page, token);
  await holdWorkspaceAccessOnLoad(page);
  await page.goto('/local-access');
  await expect(badge(page)).toHaveText('Sign in to check notifications');
  await toggle(page).press('Enter');
  await expect(
    drawer(page).getByText('Sign in to check notifications'),
  ).toBeVisible();
  expect(countRequests).toBe(0);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Sign in with Keycloak' }).click();
  await expect(badge(page)).toHaveText('0 unread');
  await toggle(page).press('Enter');
  await expect(drawer(page).getByText('No notifications.')).toBeVisible();
  outage = true;
  const refresh = drawer(page).getByRole('button', {
    name: 'Refresh notifications',
  });
  await refresh.click();
  await expect(
    drawer(page).getByText('Notifications unavailable'),
  ).toBeVisible();
  await expect(badge(page)).toHaveText('Notifications unavailable');

  const listPath = `${inbox}?limit=25`;
  const countPath = `${inbox}/count`;
  // A held Playwright route can delay requestfailed. Fetch signals expose
  // cancellation immediately and distinguish it from the request timeout.
  const signals = await page.evaluateHandle(
    ({ listPath, countPath, tenant }) => {
      const observed = new Map<string, AbortSignal>();
      const fetch = window.fetch.bind(window);
      window.fetch = (input, init) => {
        const signal = init?.signal;
        if (
          signal &&
          (input === listPath || input === countPath) &&
          new Headers(init?.headers).get('x-nabs-tenant') === tenant
        )
          observed.set(input, signal);
        return fetch(input, init);
      };
      return observed;
    },
    { listPath, countPath, tenant },
  );
  outage = false;
  hold = new Promise((resolve) => {
    release = resolve;
  });
  const abortReason = (path: string) =>
    signals.evaluate(
      (observed, path) => observed.get(path)?.reason?.name,
      path,
    );
  try {
    await refresh.click();
    await expect
      .poll(() => [...heldReads].sort())
      .toEqual([countPath, listPath]);
    await page.keyboard.press('Escape');
    await expect(drawer(page)).toBeHidden();
    await expect.poll(() => abortReason(listPath)).toBe('AbortError');
    expect(await abortReason(countPath)).toBeUndefined();
    await chooseScope(page, '1');
    await expect.poll(() => abortReason(countPath)).toBe('AbortError');
  } finally {
    release?.();
    await signals.dispose();
  }
  await expect(badge(page)).toHaveText('Notifications access denied');
  await toggle(page).press('Enter');
  await expect(
    drawer(page).getByText('Notifications access denied'),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await chooseScope(page, '2');
  await expect(badge(page)).toHaveText('Notifications access denied');
});
