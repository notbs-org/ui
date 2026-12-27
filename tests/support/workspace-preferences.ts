import { expect, type Locator, type Page } from '@playwright/test';

import { closeWorkspaceSearch } from './workspace-search';

export { openWorkspaceSearch } from './workspace-search';

/** The company switcher at the top of the sidebar; on a phone it sits in
 * the Menu drawer, so open that first. */
export async function scopeSwitcher(page: Page) {
  const switcher = page.getByRole('button', {
    name: /^(Company and organization|Firma und Bereich): /,
  });
  // The modal search covers the sidebar; leave it first.
  await closeWorkspaceSearch(page);
  await openSidebar(page, switcher);
  return switcher;
}

/** Phones (up to 760 px) show the sidebar in a drawer behind Menu. */
function onPhone(page: Page) {
  return (page.viewportSize()?.width ?? 1280) <= 760;
}

function drawer(page: Page) {
  return page.locator('[data-sidebar="sidebar"][data-mobile="true"]');
}

/** On a phone the page's settings and help stay away until asked for. */
export async function showPageTools(page: Page) {
  if (!onPhone(page)) return;
  await page
    .getByRole('button', {
      name: /^(Show settings and help|Einstellungen und Hilfe einblenden)$/,
    })
    .click();
}

/** Opens the phone drawer when `target` sits in the hidden sidebar. */
export async function openSidebar(page: Page, target: Locator) {
  if (onPhone(page) && !(await target.isVisible())) {
    // A drawer that is still closing must finish first.
    await expect(drawer(page)).toHaveCount(0);
    await page.locator('button[data-sidebar="trigger"]').click();
  }
  await expect(target).toBeVisible();
}

/** Runs `check` inside the sidebar; on a phone it opens the Menu drawer
 * for the check and closes it again. */
export async function inSidebar(page: Page, check: () => Promise<void>) {
  if (!onPhone(page)) return check();
  if (!(await drawer(page).count())) {
    await page.locator('button[data-sidebar="trigger"]').click();
  }
  await expect(drawer(page)).toBeVisible();
  await check();
  await closeDrawer(page);
}

/** Waits until the company switcher shows the verified scope. */
export async function expectScope(page: Page) {
  await inSidebar(page, () =>
    expect(
      page.getByRole('button', {
        name: /^(Company and organization|Firma und Bereich): /,
      }),
    ).toBeVisible(),
  );
}

/** Opens the Workspace start page from the sidebar, as a person does. */
export async function openWorkspaceHome(page: Page) {
  const home = page
    .getByRole('navigation', { name: 'Modules' })
    .getByRole('link', { name: 'Workspace', exact: true });
  await openSidebar(page, home);
  await home.click();
  await closeDrawer(page);
}

/** Closes the phone drawer if it is open. */
export async function closeDrawer(page: Page) {
  if (!(await drawer(page).count())) return;
  await page.keyboard.press('Escape');
  await expect(drawer(page)).toHaveCount(0);
}

export type ScopeChoice =
  number | string | { index: number } | { value: string } | { label: string };

/** Chooses a company and organization in the switcher: by position (a
 * number, a numeric string, `index` or `value`) or by its label. */
export async function chooseScope(page: Page, choice: ScopeChoice) {
  const switcher = await scopeSwitcher(page);
  await switcher.click();
  const items = page.getByRole('menuitemradio');
  const index =
    typeof choice === 'number'
      ? choice
      : typeof choice === 'string'
        ? /^\d+$/.test(choice)
          ? Number(choice)
          : undefined
        : 'index' in choice
          ? choice.index
          : 'value' in choice
            ? Number(choice.value)
            : undefined;
  const label =
    typeof choice === 'string'
      ? choice
      : typeof choice === 'object' && 'label' in choice
        ? choice.label
        : '';
  const item =
    index === undefined
      ? items.filter({ hasText: label }).first()
      : items.nth(index);
  await expect(item).toBeVisible();
  // Only several companies have a code.
  const code = item.locator('span[aria-hidden]');
  const chosen = (await code.count()) ? await code.innerText() : '';
  await item.click();
  await expect(items).toHaveCount(0);
  // The page clears its forms in the same update that shows the new choice.
  await expect(switcher).toContainText(chosen);
  await closeDrawer(page);
}

/** The position of the chosen company and organization in the switcher. */
export async function chosenScope(page: Page): Promise<number> {
  await (await scopeSwitcher(page)).click();
  const items = page.getByRole('menuitemradio');
  await expect(items.first()).toBeVisible();
  const checked = await items.evaluateAll((all) =>
    all.findIndex((item) => item.getAttribute('aria-checked') === 'true'),
  );
  await page.keyboard.press('Escape');
  await expect(items).toHaveCount(0);
  await closeDrawer(page);
  return checked;
}

export async function selectCompanyScope(
  page: Page,
  tenant: string,
  organization: string,
) {
  await (await scopeSwitcher(page)).click();
  await page
    .locator(
      `[role="menuitemradio"][data-tenant="${tenant}"][data-organization="${organization}"]`,
    )
    .click();
  await expect(page.getByRole('menuitemradio')).toHaveCount(0);
  await closeDrawer(page);
}

export function selectNovaMotion(page: Page) {
  return selectCompanyScope(
    page,
    'ddcae139-c1e8-47d2-8b48-349cb6f30ce5',
    '3e793fb5-75a7-45f6-8f66-45a58fcec674',
  );
}

/** The account menu button at the bottom of the sidebar. */
export function personalSettings(page: Page) {
  return page.getByRole('button', {
    name: /^(Personal settings|Persönliche Einstellungen)( · |$)/,
  });
}

/** Opens the account menu, from the phone drawer if needed. */
export async function openPersonalSettings(page: Page) {
  const settings = personalSettings(page);
  await openSidebar(page, settings);
  await settings.click();
  await expect(page.getByRole('menu')).toBeVisible();
}

/** Chooses a preference in the account menu, e.g. `('Theme', 'Dark
 * theme')`; opens the menu when needed. Choosing closes the menu. */
export async function choosePreference(
  page: Page,
  preference: string | RegExp,
  option: string | RegExp,
) {
  if (!(await page.getByRole('menu').count())) await openPersonalSettings(page);
  // The arrow key opens the sub-menu; a click could close one that the
  // pointer has just opened.
  await page.getByRole('menuitem', { name: preference }).press('ArrowRight');
  await page.getByRole('menuitemradio', { name: option }).click();
  await expect(page.getByRole('menu')).toHaveCount(0);
}

// The access page forwards a signed-out visitor straight to the provider's
// login form, unless it already did so moments ago. Tests that exercise the
// page's own sign-in button mark that recent attempt first.
const accessAttempt = 'nabs.workspace-access-sign-in';

/** Keep the access page on screen for the next in-app visit. */
export async function holdWorkspaceAccess(page: Page) {
  await page.evaluate(
    (key) => sessionStorage.setItem(key, String(Date.now())),
    accessAttempt,
  );
}

/** Keep the access page on screen when it is loaded directly. */
export async function holdWorkspaceAccessOnLoad(page: Page) {
  await page.addInitScript((key) => {
    if (location.pathname === '/local-access')
      sessionStorage.setItem(key, String(Date.now()));
  }, accessAttempt);
}

export async function openWorkspaceAccess(
  page: Page,
  {
    keyboard = false,
    returning = false,
  }: { keyboard?: boolean; hosted?: boolean; returning?: boolean } = {},
) {
  await holdWorkspaceAccess(page);
  const settings = personalSettings(page);
  const access = page.getByRole('menuitem', {
    name: /^(Workspace access|Arbeitsbereich-Zugang)$/,
  });
  await openSidebar(page, settings);
  if (keyboard) await settings.press('Enter');
  else await settings.click();
  // A bookmark rides along only once the app has routed to it.
  if (returning) await expect(access).toHaveAttribute('href', /returnTo=/);
  if (keyboard) await access.press('Enter');
  else await access.click();
}

export async function setWorkspaceLanguage(page: Page, locale: 'en' | 'de') {
  await openPersonalSettings(page);
  await choosePreference(
    page,
    /^(Language|Sprache)/,
    locale === 'de' ? 'Deutsch' : 'English',
  );
  // On a phone the drawer stays open; close it to return to the page.
  await closeDrawer(page);
}

/** Open Products inside the app, as the former access-page link did. */
export async function openProductsPage(page: Page) {
  await page.evaluate(() => {
    history.pushState(null, '', '/products');
    dispatchEvent(new PopStateEvent('popstate'));
  });
}
