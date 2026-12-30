import { expect, test } from '@playwright/test';
import { expectScope } from './support/workspace-preferences';

const tenant_id = 'ddcae139-c1e8-47d2-8b48-349cb6f30ce5';
const organization_id = '3e793fb5-75a7-45f6-8f66-45a58fcec674';
const id = '30c9748a-99e0-4b79-a841-72168b19cc1f';
const units = [
  { code: 'EA', name: 'Piece', standard: true },
  { code: 'CASE', name: 'Case', standard: true },
  { code: 'H', name: 'Hour', standard: true },
  { code: 'LS', name: 'Flat rate', standard: true },
  { code: 'SYN-DRUM', name: 'SYN-DRUM', standard: false },
];

test('a new article is created with its stock unit and a purchase unit with conversion', async ({
  page,
}) => {
  await page.route('**/demo-oidc.json', (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.route('**/v1/session', (route) =>
    route.fulfill({
      json: {
        grants: [
          {
            tenant_id,
            organization_id,
            permissions: [
              'master-data.article.read',
              'master-data.article.register',
              'master-data.article-commercial.write',
              'master-data.unit.read',
              'master-data.article-unit-roles.write',
              'master-data.article-pack-rule.write',
              'master-data.tag.read',
              'master-data.tag.assign',
            ],
          },
        ],
      },
    }),
  );
  await page.route('**/v1/units', (route) =>
    route.fulfill({ json: { units } }),
  );
  const sent: unknown[] = [];
  await page.route('**/v1/articles:register', (route) => {
    sent.push(route.request().postDataJSON());
    return route.fulfill({
      status: 201,
      json: {
        id,
        tenant_id,
        organization_id,
        revision: 1,
        sku: 'CABLE-TIE',
        name: 'Cable tie',
      },
    });
  });
  const commercial: unknown[] = [];
  await page.route('**/v1/articles/*/set-commercial', (route) => {
    commercial.push(route.request().postDataJSON());
    return route.fulfill({
      json: {
        id,
        tenant_id,
        organization_id,
        revision: 1,
        sku: 'CABLE-TIE',
        name: 'Cable tie',
        commercial: { kind: 'goods', vat_percent: '7' },
      },
    });
  });
  await page.route('**/v1/tags', (route) =>
    route.fulfill({ json: { items: [{ name: 'Ersatzteil', color: null }] } }),
  );
  await page.route('**/v1/articles:tag', (route) =>
    route.fulfill({ json: { items: [{ id, tags: ['Ersatzteil'] }] } }),
  );
  const texts: unknown[] = [];
  await page.route('**/v1/articles/*/sales-text', (route) => {
    if (route.request().method() !== 'GET')
      texts.push(route.request().postDataJSON());
    return route.fulfill({ json: { article_id: id, revision: 2 } });
  });
  const steps = page.getByRole('tablist', { name: 'Steps to the new article' });
  const step = (name: string) => steps.getByRole('tab', { name });
  await page.goto('/local-access');
  await page.getByLabel('Demo token').fill('article-new-browser-fixture');
  await page.getByRole('button', { name: 'Use for this session' }).click();
  await expectScope(page);
  await page.evaluate(() => {
    history.pushState(null, '', '/products/new');
    dispatchEvent(new PopStateEvent('popstate'));
  });

  // Number and name come first: the next step waits for them.
  await page.getByRole('button', { name: 'Next: Prices and supplier' }).click();
  await expect(page.getByLabel('Name', { exact: true })).toBeFocused();
  await expect(step('Prices and supplier')).toHaveAttribute(
    'aria-disabled',
    'true',
  );
  const stock = page.getByLabel('Stock unit');
  await expect(stock).toHaveValue('EA');
  await expect(stock.locator('option', { hasText: 'Piece (EA)' })).toHaveCount(
    1,
  );
  await expect(stock.locator('option', { hasText: 'Flat rate' })).toHaveCount(
    0,
  );
  // A service is counted in hours or as a flat rate, nothing else.
  await page.getByRole('button', { name: 'Service', exact: true }).click();
  await expect(page.getByLabel('Unit', { exact: true })).toHaveValue('H');
  await expect(page.locator('#article-new-stock-unit option')).toHaveText([
    'Hour (H)',
    'Flat rate (LS)',
  ]);
  await expect(
    page.getByRole('checkbox', { name: 'Buy in another unit' }),
  ).toHaveCount(0);
  await page.getByLabel('Unit', { exact: true }).selectOption('LS');
  await page.getByRole('button', { name: 'Trading goods' }).click();
  await expect(stock).toHaveValue('EA');
  await page.getByLabel('Name', { exact: true }).fill('Cable tie');
  const other = page.getByRole('checkbox', { name: 'Buy in another unit' });
  await other.click();
  await expect(other).toBeChecked();
  await page.getByLabel('Purchase unit').selectOption('CASE');
  // Without the conversion the article is not created.
  await page.getByRole('button', { name: 'Create article' }).click();
  await expect(page.getByText('1 case = 12 pieces')).toBeVisible();
  expect(sent).toEqual([]);

  await page.getByLabel('Conversion').fill('12');
  await expect(page.getByText('1 Case =', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Next: Prices and supplier' }).click();
  await page.getByRole('button', { name: /^Add text/ }).click();
  await page
    .getByLabel('Sales text', { exact: true })
    .fill('**Black**, 200 mm');
  // An ISBN as the number proposes the reduced VAT rate; the person decides.
  const vat = page.getByLabel('VAT rate');
  await expect(vat).toHaveValue('19');
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByLabel('Article no.').fill('978-3-000001-23-4');
  await step('Prices and supplier').click();
  await expect(vat).toHaveValue('7');
  await expect(page.getByText('A book: the reduced rate')).toBeVisible();
  await vat.selectOption('0');
  // The next free number of the series that was begun.
  await page.route('**/v1/articles:next-sku?prefix=*', (route) =>
    route.fulfill({
      json: {
        sku: `${new URL(route.request().url()).searchParams.get('prefix')}012`,
      },
    }),
  );
  await step('Basics').click();
  // What was entered in a step is still there.
  await expect(page.getByLabel('Conversion')).toHaveValue('12');
  const number = page.getByLabel('Article no.');
  const next = page.getByRole('button', { name: /^Next free number/ });
  await number.fill('');
  await expect(next).toBeDisabled();
  await number.fill('MB-003');
  await next.click();
  await expect(number).toHaveValue('MB-012');
  await expect(number).toBeFocused();
  await page.getByLabel('Article no.').fill('CABLE-TIE');
  await step('Prices and supplier').click();
  await expect(vat).toHaveValue('0');
  await vat.selectOption('7');
  // A price that is no number is named at its field.
  const price = page.getByLabel('Sales price');
  await price.fill('three');
  // The step with the wrong entry opens by itself.
  await step('Basics').click();
  await page.getByRole('button', { name: 'Create article' }).click();
  await expect(price).toBeFocused();
  await expect(price).toHaveAttribute('aria-invalid', 'true');
  await expect(price).toHaveAccessibleDescription(/^Sales price: .*three/);
  expect(sent).toEqual([]);
  await price.fill('');
  await expect(price).toHaveAttribute('aria-invalid', 'false');
  await step('Attributes and tags').click();
  await page.getByRole('button', { name: 'Add tag' }).click();
  await expect(page.locator('#tag-input-new')).toBeFocused();
  await page.keyboard.type('Ersatzteil');
  await expect(
    page.getByRole('option', { name: 'Ersatzteil' }),
  ).toHaveAttribute('data-highlighted');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Create article' }).click();
  await expect.poll(() => sent).toHaveLength(1);
  expect(sent[0]).toEqual({
    sku: 'CABLE-TIE',
    name: 'Cable tie',
    units: {
      stock: { unit: 'EA' },
      purchase: { unit: 'CASE', stock_per_unit: '12' },
    },
  });
  await expect
    .poll(() => texts)
    .toEqual([{ expected_revision: 1, text: '**Black**, 200 mm' }]);
  expect(commercial).toEqual([
    { expected_revision: 1, kind: 'goods', vat_percent: '7' },
  ]);
  // The saved article opens at once: nothing counts as unsaved.
  await expect(page).toHaveURL(new RegExp(`/products/${id}`));
  await expect(page.getByTestId('record-tags').first()).toContainText(
    'Ersatzteil',
  );
});
