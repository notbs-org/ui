import { expect, test } from '@playwright/test';
import {
  createDeliveredUnitScenario,
  deliveredUnitPermission,
} from '../scripts/mock/delivered-units.mjs';
import { createMailScenario, mailPermission } from '../scripts/mock/mail.mjs';
import { openFixtureWorkspace, scope } from './support/fixture';
import { openWorkspaceSearch } from './support/workspace-search';

// Delivered units (core#753): one shipped serial number with the version
// that shipped, the parts recorded at delivery and one retrofit. Synthetic.
const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const unit = {
  instance_id: id(9001),
  serial_number: 'PS-7',
  sku: 'NM-PACKER',
  article_id: id(9100),
  version_id: id(9110),
  version: 'v1.1',
  customer_id: id(9200),
  sales_order_id: id(9300),
  shipment_id: id(9301),
  shipped_at: '2026-12-04T10:30:00Z',
};
// Two articles that shipped with the same number.
const twins = [
  { ...unit, serial_number: 'PS-9' },
  {
    ...unit,
    serial_number: 'PS-9',
    instance_id: id(9002),
    sku: 'NM-DRIVE',
    article_id: id(9103),
    version_id: id(9113),
    version: 'v1.0',
  },
];
const part = (article: number, version: number, value: string) => ({
  article_id: id(article),
  version_id: id(version),
  quantity: { value, unit: 'EA' },
});
const sensor = (value: string) => part(9101, 9111, value);
const limitSwitch = (value: string) => part(9102, 9112, value);
// A numbered bought drive with its own motor, one level deep.
const drive = {
  ...part(9103, 9113, '1'),
  serial_number: 'D-17',
  components: [{ ...part(9104, 9114, '1'), serial_number: 'M-5' }],
};
const articles: Record<string, { sku: string; name: string }> = {
  [id(9100)]: { sku: 'NM-PACKER', name: 'Packaging station' },
  [id(9101)]: { sku: 'NM-SENSOR', name: 'Inductive sensor M12' },
  [id(9102)]: { sku: 'NM-SWITCH', name: 'Limit switch' },
  [id(9103)]: { sku: 'NM-DRIVE', name: 'Drive module' },
  [id(9104)]: { sku: 'NM-MOTOR-48', name: 'Servo motor' },
};
const labels: Record<string, [string, string]> = {
  [id(9100)]: [id(9110), 'v1.1'],
  [id(9101)]: [id(9111), 'v1.0'],
  [id(9102)]: [id(9112), 'v2.0'],
  [id(9103)]: [id(9113), 'v1.0'],
  [id(9104)]: [id(9114), 'v1.0'],
};

test('fixture: a serial number opens what was delivered, what is installed now and the retrofit', async ({
  page,
  baseURL,
}) => {
  const lookups: string[] = [];
  const unexpected = await openFixtureWorkspace(
    page,
    baseURL,
    [
      'inventory.instance.read',
      'master-data.article.read',
      'master-data.partner.read',
    ],
    (route, url) => {
      const path = url.pathname;
      if (route.request().method() !== 'GET') return undefined;
      if (path === '/v1/inventory/service-cases')
        return route.fulfill({ json: { items: [], next_after: null } });
      if (path === `/v1/inventory/instances/${unit.instance_id}`)
        return route.fulfill({ json: unit });
      if (
        path === '/v1/inventory/instances' &&
        url.searchParams.has('customer_id')
      )
        return route.fulfill({ json: { items: [unit], total: 1 } });
      if (path === '/v1/inventory/instances') {
        const serial = url.searchParams.get('serial_number') ?? '';
        lookups.push(serial);
        return route.fulfill({
          json: {
            items: serial === 'PS-7' ? [unit] : serial === 'PS-9' ? twins : [],
          },
        });
      }
      if (path === `/v1/inventory/instances/${unit.instance_id}/changes`)
        return route.fulfill({
          json: {
            revision: 1,
            delivered_components: [sensor('4')],
            units: [],
            current_components: [sensor('2'), limitSwitch('2'), drive],
            items: [
              {
                revision: 1,
                changed_by: id(9400),
                changed_at: '2026-12-16T09:40:00Z',
                command: {
                  command_id: id(9401),
                  expected_revision: 0,
                  kind: 'retrofit',
                  performed_on: '2026-12-15',
                  reason: 'End-position sensors replaced with limit switches.',
                  removed: [sensor('2')],
                  installed: [limitSwitch('2')],
                },
              },
            ],
            next_after_revision: null,
          },
        });
      const versions = /^\/v1\/articles\/([^/]+)\/versions$/.exec(path);
      if (versions) {
        const [version, label] = labels[versions[1]];
        return route.fulfill({
          json: {
            article_id: versions[1],
            current_version_id: version,
            items: [
              {
                id: version,
                article_id: versions[1],
                label,
                state: 'released',
                files: [],
                revision: 1,
                created_at: '2026-10-01T08:00:00Z',
              },
            ],
          },
        });
      }
      const article = /^\/v1\/articles\/([^/]+)$/.exec(path);
      if (article)
        return route.fulfill({
          json: { id: article[1], revision: 1, ...articles[article[1]] },
        });
      return undefined;
    },
  );

  const query = `tenant=${scope.tenant_id}&organization=${scope.organization_id}`;
  // In-app navigation keeps the fixture session.
  const open = (serial: string) =>
    page.evaluate((url) => {
      history.pushState({}, '', url);
      dispatchEvent(new PopStateEvent('popstate'));
    }, `/delivered-units/${serial}?${query}`);
  await open('PS-7');
  const main = page.getByRole('main');
  await expect(
    main.getByRole('heading', { name: 'Packaging station · PS-7' }),
  ).toBeVisible();
  await expect(main).toContainText('v1.1');

  const short = page.getByRole('region', {
    name: 'Installed now',
    exact: true,
  });
  await expect(short).toContainText('Limit switch');
  await expect(short).toContainText('No. D-17');
  await short.getByRole('button', { name: 'All 4 parts' }).click();
  const now = page.getByRole('region', { name: 'All parts installed now' });
  await expect(now).toContainText('NM-SWITCH');
  await expect(now).toContainText('v2.0');
  // The drive's motor sits indented under the drive, with its number.
  await expect(now.getByRole('row').last()).toContainText('↳');
  await expect(now.getByRole('row').last()).toContainText('M-5');
  const delivered = page.getByRole('region', { name: 'As delivered' });
  await expect(delivered).toContainText('4 EA');
  await expect(delivered).not.toContainText('NM-SWITCH');
  const entries = page.getByRole('region', { name: 'Life story' });
  await expect(entries).toContainText('Retrofit');
  await expect(entries).toContainText('Dec 15, 2026');
  await expect(entries).toContainText('Out: 2 EA Inductive sensor M12');
  await expect(entries).toContainText('In: 2 EA Limit switch');
  await expect(entries).toContainText('Delivered');
  // Recording needs its own permission.
  await expect(page.getByRole('button', { name: 'Record work' })).toHaveCount(
    0,
  );
  await expect(page.getByRole('button', { name: 'Service case' })).toHaveCount(
    0,
  );

  // An unknown serial number says so plainly.
  await open('PS-8');
  await expect(
    page.getByText(
      'No delivered product has this serial number in this company.',
    ),
  ).toBeVisible();
  await open('PS-9');
  await expect(
    page.getByRole('region', {
      name: 'Several articles shipped with this serial number',
    }),
  ).toContainText('NM-DRIVE');
  expect(lookups).toEqual(['PS-7', 'PS-8', 'PS-9']);
  expect(unexpected.filter((call) => !call.includes('/partners/'))).toEqual([]);
});

test('fixture: a part replacement goes to Inventory; a stale revision reloads the unit', async ({
  page,
  baseURL,
}) => {
  let revision = 0;
  const posts: Record<string, unknown>[] = [];
  const declared: object[] = [];
  await openFixtureWorkspace(
    page,
    baseURL,
    [
      'inventory.instance.read',
      'inventory.instance.change',
      'master-data.article.read',
      'documents.document.read',
      'documents.upload',
      'documents.link.write',
    ],
    (route, url) => {
      const path = url.pathname;
      const method = route.request().method();
      if (method === 'POST' && path === '/v1/documents/uploads') {
        declared.push(route.request().postDataJSON() as object);
        return route.fulfill({ status: 403, json: {} });
      }
      if (path === '/v1/inventory/instances')
        return route.fulfill({ json: { items: [unit] } });
      if (path === `/v1/inventory/instances/${unit.instance_id}/changes`) {
        if (method === 'POST') {
          const body = route.request().postDataJSON();
          posts.push(body);
          // Someone else recorded first: the second attempt is stale.
          if (posts.length === 1) {
            revision = 1;
            return route.fulfill({ status: 409, json: { code: 'stale' } });
          }
          return route.fulfill({
            status: 201,
            json: {
              revision: 2,
              changed_by: id(9400),
              changed_at: '2026-12-18T10:00:00Z',
              command: body,
            },
          });
        }
        return route.fulfill({
          json: {
            revision,
            delivered_components: [drive],
            units: [],
            current_components: [drive],
            items: [],
            next_after_revision: null,
          },
        });
      }
      if (path === '/v1/articles:find-by-sku')
        return route.fulfill({
          json: { id: id(9104), ...articles[id(9104)] },
        });
      const versions = /^\/v1\/articles\/([^/]+)\/versions$/.exec(path);
      if (versions) {
        const [version, label] = labels[versions[1]];
        return route.fulfill({
          json: {
            article_id: versions[1],
            current_version_id: version,
            items: [
              {
                id: version,
                article_id: versions[1],
                label,
                state: 'released',
                files: [],
                revision: 1,
                created_at: '2026-10-01T08:00:00Z',
              },
            ],
          },
        });
      }
      const article = /^\/v1\/articles\/([^/]+)$/.exec(path);
      if (article)
        return route.fulfill({
          json: { id: article[1], revision: 1, ...articles[article[1]] },
        });
      return undefined;
    },
  );
  await page.evaluate((url) => {
    history.pushState({}, '', url);
    dispatchEvent(new PopStateEvent('popstate'));
  }, `/delivered-units/PS-7?tenant=${scope.tenant_id}&organization=${scope.organization_id}`);

  const replace = async () => {
    await page.getByRole('button', { name: 'Record work' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Kind').selectOption('part_replaced');
    await dialog.getByLabel('Work done').fill('Motor replaced.');
    // The motor inside the drive.
    await dialog.getByLabel('Part', { exact: true }).selectOption('0.0');
    await expect(dialog.getByLabel('Article number')).toHaveValue(
      'NM-MOTOR-48',
    );
    await expect(
      dialog.getByText('NM-MOTOR-48 · Servo motor', { exact: true }),
    ).toBeVisible();
    await dialog.getByLabel('Serial number').fill('M-6');
    await dialog.locator('#unit-service-files').setInputFiles({
      name: 'motor.png',
      mimeType: 'image/png',
      buffer: Buffer.from('synthetic'),
    });
    await expect(dialog).toContainText('motor.png is filed with the product');
    if (process.env['SHOT'])
      await page.screenshot({ path: `${process.env['SHOT']}work.png` });
    await dialog.getByRole('button', { name: 'Record' }).click();
    return dialog;
  };
  const dialog = await replace();
  await expect(dialog).toContainText('changed in the meantime');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await replace();
  await expect(page.getByText('Work recorded.')).toBeVisible();
  // The photo waits for the work: nothing was filed with the refused attempt.
  expect(declared).toEqual([
    expect.objectContaining({
      file_name: 'motor.png',
      document: {
        title: 'Motor replaced. · motor.png',
        references: [{ kind: 'delivered-unit', id: unit.instance_id }],
      },
    }),
  ]);
  await expect(page.getByText('motor.png was not filed')).toBeVisible();

  // The inner part changes by taking the drive out and putting it back.
  const [stale, recorded] = posts;
  expect(stale['expected_revision']).toBe(0);
  expect(recorded).toMatchObject({
    expected_revision: 1,
    kind: 'part_replaced',
    removed: [{ article_id: id(9103), serial_number: 'D-17' }],
    installed: [
      {
        article_id: id(9103),
        serial_number: 'D-17',
        components: [
          {
            article_id: id(9104),
            serial_number: 'M-6',
            quantity: { value: '1' },
          },
        ],
      },
    ],
  });
  expect(recorded['removed']).not.toHaveProperty('0.components');
  expect(recorded['command_id']).not.toBe(stale['command_id']);
});

test('fixture: an article lists the delivered machines it is installed in', async ({
  page,
  baseURL,
}) => {
  const queries: string[] = [];
  await openFixtureWorkspace(
    page,
    baseURL,
    ['inventory.instance.read', 'master-data.article.read'],
    (route, url) => {
      const path = url.pathname;
      if (path === '/v1/inventory/instances') {
        queries.push(url.search);
        return route.fulfill({
          json: {
            items: [unit],
            total: url.searchParams.get('current') === 'true' ? 73 : 1,
          },
        });
      }
      if (path === `/v1/articles/${id(9104)}/versions`)
        return route.fulfill({
          json: {
            article_id: id(9104),
            current_version_id: id(9114),
            items: [
              {
                id: id(9114),
                article_id: id(9104),
                label: 'v1.0',
                state: 'released',
                files: [],
                revision: 1,
                created_at: '2026-10-01T08:00:00Z',
              },
            ],
          },
        });
      if (path === `/v1/articles/${id(9104)}`)
        return route.fulfill({
          json: { id: id(9104), revision: 1, ...articles[id(9104)] },
        });
      return undefined;
    },
  );
  await page.evaluate(
    (url) => {
      history.pushState({}, '', url);
      dispatchEvent(new PopStateEvent('popstate'));
    },
    `/products/${id(9104)}?tenant=${scope.tenant_id}&organization=${scope.organization_id}#delivered`,
  );
  const panel = page.getByRole('region', {
    name: 'Delivered machines with this article',
  });
  await expect(panel.getByRole('link', { name: 'PS-7' })).toBeVisible();
  await expect(panel).toContainText('Showing the newest 1 of 73 machines.');
  await panel.getByRole('button', { name: 'As delivered' }).click();
  await expect(panel).not.toContainText('Showing the newest');
  await panel.getByLabel('Version').selectOption('v1.0');
  await expect
    .poll(() => queries.at(-1))
    .toContain(`contains_version_id=${id(9114)}`);
  expect(queries[0]).toBe(`?contains_article_id=${id(9104)}&current=true`);
  expect(queries[1]).toContain('current=false');
});

test('fixture: a mail becomes a service case, and recording the work closes it', async ({
  page,
  baseURL,
}) => {
  const units = createDeliveredUnitScenario(
    () => [],
    (articleId: string) => ({ article_id: articleId, version_id: id(9110) }),
    { actor_id: id(901), display_name: 'Sam Example' },
  );
  const mail = createMailScenario('2026-12-22');
  const writes: { path: string; body: Record<string, unknown> }[] = [];
  await openFixtureWorkspace(
    page,
    baseURL,
    [
      'inventory.instance.read',
      'inventory.instance.change',
      'documents.mail.read',
      'documents.mail.process',
    ],
    (route, url) => {
      const method = route.request().method();
      const path = url.pathname;
      const body =
        method === 'GET' ? undefined : route.request().postDataJSON();
      const owner = deliveredUnitPermission(method, path)
        ? units
        : mailPermission(method, path)
          ? mail
          : null;
      if (!owner) return undefined;
      if (body) writes.push({ path, body });
      const result =
        owner === units
          ? units(path, url.searchParams, method, body)
          : mail(method, path, url.searchParams, body);
      return route.fulfill({ status: result.status, json: result.json });
    },
  );
  const query = `tenant=${scope.tenant_id}&organization=${scope.organization_id}`;
  const visit = (path: string) =>
    page.evaluate((url) => {
      history.pushState({}, '', url);
      dispatchEvent(new PopStateEvent('popstate'));
    }, `${path}?${query}`);
  const main = page.getByRole('main');

  await visit(`/documents/mail/${id(7241)}`);
  await main.getByRole('link', { name: 'Create service case' }).click();
  // The mail names one product, so the list shows that one alone.
  await expect(main.getByRole('link', { name: 'PS-2026-0011' })).toHaveCount(0);
  await main.getByRole('button', { name: /PS-2026-0012/ }).click();
  await main.getByRole('link', { name: 'PS-2026-0011' }).click();
  const form = page.getByRole('dialog');
  await expect(form).toContainText('does not mention PS-2026-0011');
  await form.getByRole('button', { name: 'Cancel' }).click();
  await page.goBack();
  await main.getByRole('link', { name: 'PS-2026-0012' }).click();
  await expect(
    form.getByRole('region', { name: 'Text of the mail' }),
  ).toBeVisible();
  await expect(form).not.toContainText('does not mention');
  await expect(form.getByLabel('What is wrong?')).toHaveValue(
    'Packstation: Tür schließt nicht mehr richtig\nan unserer Packstation PS-2026-0012 schließt die Schutztür seit gestern nicht mehr richtig.',
  );
  await expect(form.getByLabel('Reported by')).toHaveValue('Kim Muster');
  await form.getByLabel('Who takes care?').fill('Lars Lager');
  await form.getByRole('button', { name: 'Create' }).click();
  await expect(main.getByText('Service case saved.')).toBeVisible();
  const life = page.getByRole('region', { name: 'Life story' });
  const entry = life.getByRole('listitem').filter({ hasText: 'SF-00000005' });
  await expect(entry).toContainText('Open');
  await expect(entry).toContainText('Lars Lager');
  // The mail itself now belongs to the product.
  await expect(life).toContainText('Mail from Kim Muster');
  // And the mail leads to its case.
  await visit(`/documents/mail/${id(7241)}`);
  await expect(
    main.getByRole('link', { name: 'Service case SF-00000005' }).first(),
  ).toBeVisible();
  await visit('/delivered-units/PS-2026-0012');

  await entry.getByRole('button', { name: 'Record work and close' }).click();
  const work = page.getByRole('dialog');
  await work.getByLabel('Work done').fill('Door hinge adjusted.');
  await work.getByRole('button', { name: 'Record' }).click();
  const done = life
    .getByRole('listitem')
    .filter({ hasText: 'Door hinge adjusted.' });
  await expect(done).toContainText('Done');
  await expect(done).toContainText('SF-00000005');
  expect(writes[0].body).toMatchObject({
    mail_id: id(7241),
    assignee: 'Lars Lager',
  });
  expect(writes[1].path).toContain(id(7241));
  expect(writes.at(-1)?.body).toMatchObject({ case_id: writes[0].body['id'] });

  // A motor replaced inside the numbered drive: the motor went, the rest stayed.
  await visit('/delivered-units/PS-2026-0011');
  const motor = life
    .getByRole('listitem')
    .filter({ hasText: 'Antriebsmotor getauscht' });
  await expect(motor.getByText(/^\s*Out:/)).toHaveCount(1);
  await expect(motor.getByText(/^\s*In:/)).toHaveCount(1);
  await expect(motor).toContainText('SM48-21307');

  // The cases still open, over all products.
  await visit('/service-cases');
  await expect(main.getByRole('link', { name: 'SF-00000003' })).toBeVisible();
  await expect(main.getByRole('link', { name: 'SF-00000005' })).toHaveCount(0);
});

test('fixture: Service lists what is due first; finishing the commissioning starts the warranty', async ({
  page,
  baseURL,
}) => {
  const units = createDeliveredUnitScenario(
    () => [],
    (articleId: string) => ({ article_id: articleId, version_id: id(9110) }),
    { actor_id: id(901), display_name: 'Sam Example' },
  );
  await openFixtureWorkspace(
    page,
    baseURL,
    ['inventory.instance.read', 'inventory.instance.change'],
    (route, url) => {
      const method = route.request().method();
      if (!deliveredUnitPermission(method, url.pathname)) return undefined;
      const result = units(
        url.pathname,
        url.searchParams,
        method,
        method === 'GET' ? undefined : route.request().postDataJSON(),
      );
      return route.fulfill({ status: result.status, json: result.json });
    },
  );
  const main = page.getByRole('main');
  const sidebar = page.getByRole('navigation').first();
  await sidebar.getByRole('link', { name: 'Service', exact: true }).click();
  const cases = main.getByRole('row').filter({ hasText: 'SF-' });
  await expect(cases).toHaveCount(3);
  await expect(cases.first()).toContainText('SF-00000002');
  await expect(cases.first()).toContainText('overdue');
  await expect(cases.nth(1)).toContainText('Commissioning');

  // The link leads to the case itself, not only to its product; so does Enter
  // on the only hit of a case number.
  await main.getByRole('link', { name: 'SF-00000003' }).click();
  const chosen = main.getByRole('listitem').filter({ hasText: 'SF-00000003' });
  await expect(chosen).toBeFocused();
  await page
    .getByRole('navigation', { name: 'Breadcrumbs' })
    .getByRole('link', { name: 'Service', exact: true })
    .click();
  await openWorkspaceSearch(page);
  await page.keyboard.type('SF-3');
  await expect(page.getByRole('option', { name: /SF-00000003/ })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(chosen).toBeFocused();

  await sidebar.getByRole('link', { name: 'Delivered products' }).click();
  await main
    .getByRole('combobox', { name: 'Stage' })
    .selectOption({ label: 'Being commissioned' });
  await expect(main.getByRole('link', { name: 'PS-2026-0011' })).toHaveCount(0);
  await main.getByRole('link', { name: 'PS-2026-0012' }).click();
  const warranty = page.getByRole('region', { name: 'Warranty' });
  await expect(main).toContainText('Being commissioned');

  await page
    .getByRole('listitem')
    .filter({ hasText: 'SF-00000004' })
    .getByRole('button', { name: 'Record work or acceptance' })
    .click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Kind').selectOption('inspection');
  await dialog.getByLabel('Work done').fill('Test run stopped.');
  await dialog.getByRole('button', { name: 'Record', exact: true }).click();
  await expect(main).toContainText('Test run stopped.');
  await expect(main).toContainText('Being commissioned');

  await page
    .getByRole('listitem')
    .filter({ hasText: 'SF-00000004' })
    .getByRole('button', { name: 'Record work or acceptance' })
    .click();
  await expect(dialog.getByLabel('Kind')).toHaveValue('commissioning');
  await dialog.getByLabel('Work done').fill('Handed over and signed.');
  const accepted = dialog.getByRole('checkbox');
  await accepted.click();
  await expect(accepted).toBeChecked();
  await dialog.getByRole('button', { name: 'Record acceptance' }).click();
  await expect(main).toContainText('Under warranty');
  await expect(warranty).toContainText('from the acceptance on');
  // Both on the same day; what was recorded last comes first.
  await expect(
    page
      .getByRole('region', { name: 'Life story' })
      .getByRole('listitem')
      .filter({ hasText: /Handed over and signed\.|Test run stopped\./ }),
  ).toContainText(['Handed over and signed.', 'Test run stopped.']);

  // Something else was agreed for this product.
  await warranty.getByRole('button', { name: 'Set the end' }).click();
  await dialog.getByLabel('Warranty until').fill('31.02.2031');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog.getByRole('alert')).toBeVisible();
  await dialog.getByLabel('Warranty until').fill('2031-03-31');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(warranty).toContainText('Mar 31, 2031');
  await expect(warranty).toContainText('agreed for this product');
});

test('fixture: numbers and details are written on the parts, and the search finds them', async ({
  page,
  baseURL,
}) => {
  const read = createDeliveredUnitScenario(
    () => [],
    (article: string) => ({ article_id: article, version_id: article }),
    { actor_id: id(9400), display_name: 'Jo' },
  );
  const posts: Record<string, unknown>[] = [];
  await openFixtureWorkspace(
    page,
    baseURL,
    ['inventory.instance.read', 'inventory.instance.change'],
    (route, url) => {
      const method = route.request().method();
      if (!deliveredUnitPermission(method, url.pathname)) return undefined;
      const body = method === 'POST' ? route.request().postDataJSON() : null;
      if (body) posts.push(body);
      return route.fulfill(
        read(url.pathname, url.searchParams, method, body) as {
          status: number;
          json: object;
        },
      );
    },
  );
  const open = (path: string) =>
    page.evaluate((url) => {
      history.pushState({}, '', url);
      dispatchEvent(new PopStateEvent('popstate'));
    }, `${path}?tenant=${scope.tenant_id}&organization=${scope.organization_id}`);
  await open('/delivered-units/PS-2026-0012');
  const dialog = page.getByRole('dialog');
  const fill = async (name: string, value: string) => {
    await dialog.getByLabel('What', { exact: true }).last().fill(name);
    await dialog.getByLabel('Value', { exact: true }).last().fill(value);
  };

  // The motor inside the drive gets its firmware; the drive stays.
  const now = page.getByRole('region', { name: 'Installed now', exact: true });
  await now
    .getByRole('button', { name: /^Edit details of .*SM48-20944$/ })
    .click();
  await expect(dialog.getByLabel('Serial number')).toHaveValue('SM48-20944');
  await fill('Firmware', '3.2.1');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(now).toContainText('Firmware: 3.2.1');
  expect(posts[0]).toMatchObject({
    kind: 'details',
    removed: [{ serial_number: 'DM-4472' }],
    installed: [
      {
        serial_number: 'DM-4472',
        components: [
          { serial_number: 'SM48-20944', details: [{ name: 'Firmware' }] },
          {},
        ],
      },
    ],
  });

  // One of the two valves gets the number of its maker.
  await now
    .getByRole('button', { name: /^Edit details of/ })
    .nth(4)
    .click();
  await dialog.getByLabel('Serial number').fill('V-881');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toHaveCount(0);
  expect(posts[1]).toMatchObject({
    removed: [{ quantity: { value: '1' } }],
    installed: [{ quantity: { value: '1' }, serial_number: 'V-881' }],
  });

  // A note about the product itself changes no part.
  const own = page.getByRole('region', { name: 'Details' });
  await own.getByRole('button').click();
  await fill('Remote support set up', '');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(own).toContainText('Remote support set up');
  expect(posts[2]).not.toHaveProperty('installed');

  await open('/delivered-units');
  const list = page.getByRole('main');
  await expect(list).toContainText('PS-2026-0011');
  await openWorkspaceSearch(page);
  await page.getByRole('combobox').first().fill('V-881');
  await expect(
    page.getByRole('option', { name: /^No\. PS-2026-0012.*V-881/ }),
  ).toBeVisible();
});

test('fixture: a machine being built takes the module from stock with its motor and the lot of its parts', async ({
  page,
  baseURL,
}) => {
  const read = createDeliveredUnitScenario(
    () => [],
    (article: string) => ({ article_id: article, version_id: article }),
    { actor_id: id(9400), display_name: 'Jo' },
  );
  const posts: Record<string, unknown>[] = [];
  await openFixtureWorkspace(
    page,
    baseURL,
    [
      'inventory.instance.read',
      'inventory.instance.change',
      'master-data.article.read',
    ],
    (route, url) => {
      const method = route.request().method();
      if (!deliveredUnitPermission(method, url.pathname)) return undefined;
      const body = method === 'POST' ? route.request().postDataJSON() : null;
      if (body) posts.push(body);
      return route.fulfill(
        read(url.pathname, url.searchParams, method, body) as {
          status: number;
          json: object;
        },
      );
    },
  );
  await page.evaluate((url) => {
    history.pushState({}, '', url);
    dispatchEvent(new PopStateEvent('popstate'));
  }, `/delivered-units/PS-2026-0013?tenant=${scope.tenant_id}&organization=${scope.organization_id}`);
  const main = page.getByRole('main');
  await expect(main).toContainText('Being built');
  // Nothing of service yet: it has not left the house.
  await expect(page.getByRole('region', { name: 'Warranty' })).toHaveCount(0);

  const todo = page.getByRole('region', { name: 'Still to record' });
  await todo.getByRole('button', { name: 'DM-4480' }).click();
  await todo.getByRole('button', { name: 'L-2026-117' }).click();
  await todo.getByRole('button', { name: 'Record parts' }).click();
  const now = page.getByRole('region', { name: 'Installed now', exact: true });
  await expect(now).toContainText('DM-4480');
  // The motor recorded in the module's own file comes along.
  await expect(now).toContainText('SM48-21410');
  await expect(now).toContainText('L-2026-117');
  expect(posts[0]).toMatchObject({
    kind: 'assembly',
    installed: [
      { instance_id: id(75314), quantity: { value: '1' } },
      { lot: 'L-2026-117', quantity: { value: '4' } },
    ],
  });
  // What was left empty stays to record.
  await expect(todo.getByLabel(/Serial number/)).toHaveCount(2);
});
