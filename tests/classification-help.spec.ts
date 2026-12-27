import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { showPageTools } from './support/workspace-preferences';

const catalog = '/products/classifications';
const id = 'a1000000-0000-4000-8000-000000000001';
const revision = `${id}/revisions/1`;

const destinations = [
  catalog,
  `${catalog}/${revision}`,
  `${catalog}/${revision}/new`,
  `${catalog}/new`,
  `${catalog}/attributes`,
  `${catalog}/attributes/${revision}`,
  `${catalog}/attributes/new`,
  `/products/${id}`,
];

test('classification pages provide keyboard-accessible help without business requests before sign-in', async ({
  page,
}) => {
  const businessRequests: string[] = [];
  await page.route(/\/v1\/(?:classification|articles)(?:[/:?]|$)/, (route) => {
    businessRequests.push(route.request().method());
    return route.fulfill({ status: 503 });
  });

  for (const path of destinations) {
    await test.step(path, async () => {
      await page.goto(path);
      const help = page.getByRole('button', { name: 'View help' });
      await expect(help).toHaveAttribute('aria-expanded', 'false');
      await help.press('Enter');
      const title = path.startsWith(catalog)
        ? 'Article classification guide'
        : 'Article guide';
      const guide = page.getByRole('dialog', { name: title });
      await expect(guide.getByRole('heading', { name: title })).toBeFocused();
      await expect(guide).toContainText(
        'Zero and No (false) are actual values',
      );
      if (title === 'Article guide') {
        await expect(guide).toContainText(
          'Apply saves it as a new assignment revision.',
        );
      }
      await page.keyboard.press('Escape');
      await expect(help).toBeFocused();
      await expect(guide).toBeHidden();
    });
  }

  expect(businessRequests).toEqual([]);
});

test.describe('German classification help on mobile', () => {
  test.use({ locale: 'de-DE', viewport: { width: 320, height: 720 } });

  test('glossary explains authoring, exact values and history', async ({
    page,
  }) => {
    await page.goto(`${catalog}/attributes/new`);
    const help = page.getByRole('button', { name: 'Hilfe zum Bereich' });
    await showPageTools(page);
    await help.press('Enter');
    const guide = page.getByRole('dialog', {
      name: 'Hilfe zur Artikelklassifikation',
    });
    await expect(guide.getByRole('heading', { name: 'Glossar' })).toBeVisible();
    await expect(guide).toContainText('Null und Nein (falsch)');
    await expect(guide).toContainText('Die Grenzwerte selbst sind erlaubt.');
    await expect(guide).toContainText(
      'Spätere Revisionen lassen diese früheren Datensätze unverändert.',
    );
    expect(
      await page.locator('html').evaluate((html) => html.scrollWidth),
    ).toBe(320);
    expect(
      (await new AxeBuilder({ page }).include('#context-panel').analyze())
        .violations,
    ).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(help).toBeFocused();
  });
});
