import { createHash } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type Route } from '@playwright/test';
import {
  chooseScope,
  selectCompanyScope,
} from './support/workspace-preferences';

const tenant = 'd8a4c7e1-3b2f-4a6d-9e5c-1f0b2a3c4d5e';
const organization = '6f1e2d3c-4b5a-4987-8a6b-5c4d3e2f1a0b';
const actor = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const profileId = '11111111-2222-4333-8444-555555555555';
const read = 'master-data.company-profile.read';
const write = 'master-data.company-profile.write';
const upload = 'documents.upload';

// A 2 x 1 synthetic PNG.
const png = Buffer.from(
  '89504e470d0a1a0a0000000d4948445200000002000000010806000000f478d4fa0000001049444154789c63f8cfc0f01f0000050101007dbe0ae20000000049454e44ae426082',
  'hex',
);
const sha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

const saved = {
  id: profileId,
  revision: 3,
  legal_name: 'Synthetic Drives GmbH',
  address: {
    street: 'Example Road 1',
    postal_code: '12345',
    city: 'Example City',
    country: 'DE',
  },
  contact_lines: ['info@drives.example'],
  vat_id: 'DE123456789',
  bank: { bank_name: 'Synthetic Bank', iban: 'DE89370400440532013000' },
  accent_color: '#1f6f6b',
  logo: null,
  updated_at: '2026-12-14T09:30:00Z',
  updated_by: actor,
};

async function signIn(
  page: Page,
  grants: string[],
  otherOrganizations: string[] = [],
) {
  await page.route('**/v1/session', (route) =>
    route.fulfill({
      json: {
        actor_id: actor,
        grants: [organization, ...otherOrganizations].map((id) => ({
          tenant_id: tenant,
          organization_id: id,
          permissions: grants,
        })),
      },
    }),
  );
  await page.goto('/local-access');
  await page.getByLabel('Demo token').fill('synthetic-company-demo');
  await page.getByRole('button', { name: 'Use for this session' }).click();
  await selectCompanyScope(page, tenant, organization);
}

async function openCompany(page: Page) {
  await page
    .getByRole('navigation', { name: 'Modules' })
    .getByRole('link', { name: 'Administration' })
    .click();
  await page.getByRole('link', { name: 'Letterhead', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Letterhead', level: 1 }),
  ).toBeVisible();
}

test('A first letterhead is checked like Master Data, saved at revision 0 and previewed live', async ({
  page,
}) => {
  const puts: unknown[] = [];
  await page.route('**/v1/company-profile', async (route: Route) => {
    if (route.request().method() === 'GET')
      return route.fulfill({
        status: 404,
        contentType: 'application/problem+json',
        json: { code: 'company_profile_missing' },
      });
    const body = route.request().postDataJSON();
    puts.push(body);
    const { expected_revision: _expected, logo: _logo, ...details } = body;
    return route.fulfill({
      json: {
        ...details,
        id: profileId,
        revision: 1,
        logo: null,
        updated_at: '2026-12-15T10:00:00Z',
        updated_by: actor,
      },
    });
  });
  await signIn(page, [read, write]);
  await openCompany(page);
  const main = page.getByRole('main');
  await expect(
    main.getByText('No letterhead is set up yet.', { exact: false }),
  ).toBeVisible();
  await expect(
    main.getByText('Save the letterhead once to add a logo.'),
  ).toBeVisible();

  await main.getByLabel('Legal name').fill('Synthetic Drives GmbH');
  await main.getByLabel('Street and number').fill('Example Road 1');
  await main.getByLabel('Postal code').fill('12345');
  await main.getByLabel('City').fill('Example City');
  await main
    .getByLabel('Contact lines')
    .fill('info@drives.example\nPhone +49 000 0000');
  await main.getByLabel('VAT ID').fill('de 123 456 789');
  await main.getByLabel('Tax number').fill(' 99012/00345 ');
  await main.getByLabel('Bank', { exact: true }).fill('Synthetic Bank');
  await main
    .getByLabel('IBAN', { exact: true })
    .fill('DE89 3704 0044 0532 0130 01');
  await main.getByLabel('Footer note').fill('Synthetic footer');
  const preview = main.getByRole('img', { name: /^Quotation SQ-00000001/ });
  await expect(preview).toContainText(
    'Synthetic Drives GmbH · Example Road 1 · 12345 Example City',
  );
  await expect(preview).toContainText('VAT ID DE123456789');
  await expect(preview).toContainText('Tax number 99012/00345');
  await expect(preview).toContainText('IBAN DE89 3704 0044 0532 0130 01');
  await expect(preview).toContainText('Synthetic footer');

  // A wrong IBAN check digit is marked before anything is sent.
  await main.getByRole('button', { name: 'Save letterhead' }).click();
  await expect(main.getByLabel('IBAN', { exact: true })).toHaveAttribute(
    'aria-invalid',
    'true',
  );
  await expect(
    main.getByText('The letterhead was not accepted.', { exact: false }),
  ).toBeVisible();
  expect(puts).toEqual([]);

  await main
    .getByLabel('IBAN', { exact: true })
    .fill('DE89 3704 0044 0532 0130 00');
  await main.getByRole('button', { name: 'Save letterhead' }).click();
  await expect(
    main.getByText('Saved. New documents print this letterhead.'),
  ).toBeVisible();
  expect(puts).toEqual([
    {
      legal_name: 'Synthetic Drives GmbH',
      address: {
        street: 'Example Road 1',
        postal_code: '12345',
        city: 'Example City',
        country: 'DE',
      },
      contact_lines: ['info@drives.example', 'Phone +49 000 0000'],
      vat_id: 'DE123456789',
      tax_number: '99012/00345',
      bank: { bank_name: 'Synthetic Bank', iban: 'DE89370400440532013000' },
      footer_text: 'Synthetic footer',
      accent_color: '#1f6f6b',
      expected_revision: 0,
      logo: null,
    },
  ]);
  await expect(main.getByLabel('IBAN', { exact: true })).toHaveValue(
    'DE89 3704 0044 0532 0130 00',
  );
  // The letterhead stays paper in the dark theme.
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    const audit = await new AxeBuilder({ page })
      .include('main')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze();
    expect(audit.violations).toEqual([]);
  }
});

test('A new logo is uploaded to Documents for the profile and kept by reference when saving', async ({
  page,
}) => {
  const documentId = '99999999-8888-4777-8666-555555555555';
  const uploadId = '77777777-6666-4555-8444-333333333333';
  const puts: Record<string, unknown>[] = [];
  let declaration: Record<string, unknown> = {};
  let current: Record<string, unknown> = saved;
  await page.route('**/v1/company-profile**', async (route: Route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname.endsWith('/logo'))
      return route.fulfill({ body: png, contentType: 'image/png' });
    if (request.method() === 'GET') return route.fulfill({ json: current });
    const body = request.postDataJSON();
    puts.push(body);
    if (body.expected_revision !== current['revision'])
      return route.fulfill({ status: 409 });
    if (declaration['media_type'] === 'image/svg+xml')
      return route.fulfill({ status: 422 });
    current = {
      ...current,
      revision: body.expected_revision + 1,
      logo: {
        ...body.logo,
        media_type: 'image/png',
        width: 2,
        height: 1,
        sha256: sha(png),
      },
    };
    return route.fulfill({ json: current });
  });
  await page.route('**/v1/documents/uploads**', async (route: Route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const receipt = (state: string, version: number | null) => ({
      upload_id: uploadId,
      document_id: documentId,
      state,
      expected_version: 0,
      file_name: declaration['file_name'],
      media_type: declaration['media_type'],
      size_bytes: declaration['size_bytes'],
      sha256: declaration['sha256'],
      content_path: `/v1/documents/uploads/${uploadId}/content`,
      expires_at: '2099-12-15T10:00:00Z',
      version,
    });
    if (path === '/v1/documents/uploads') {
      declaration = request.postDataJSON();
      return route.fulfill({ status: 201, json: receipt('staged', null) });
    }
    if (path.endsWith('/content'))
      return route.fulfill({ json: receipt('stored', null) });
    const file = {
      version: 1,
      file_name: declaration['file_name'],
      media_type: declaration['media_type'],
      size_bytes: declaration['size_bytes'],
    };
    return route.fulfill({
      status: 201,
      json: {
        document: {
          document_id: documentId,
          title: 'Logo',
          description: null,
          category: null,
          revision: 1,
          current: file,
          references: [
            {
              kind: 'company-profile',
              id: profileId,
              linked_at: '2026-12-15T10:00:00Z',
            },
          ],
          created_at: '2026-12-15T10:00:00Z',
          updated_at: '2026-12-15T10:00:00Z',
        },
        version: {
          ...file,
          document_id: documentId,
          sha256: declaration['sha256'],
          released_at: '2026-12-15T10:00:00Z',
          released_by: actor,
        },
      },
    });
  });
  await signIn(page, [read, write, upload, 'documents.document.read']);
  await openCompany(page);
  const main = page.getByRole('main');
  await expect(main.getByLabel('Legal name')).toHaveValue(
    'Synthetic Drives GmbH',
  );
  await main.locator('#company-logo-file').setInputFiles({
    name: 'logo.png',
    mimeType: 'image/png',
    buffer: png,
  });
  await expect(
    main.getByText('New logo: logo.png. It is used when you save.'),
  ).toBeVisible();
  expect(declaration).toMatchObject({
    file_name: 'logo.png',
    media_type: 'image/png',
    size_bytes: png.length,
    sha256: sha(png),
    document: { references: [{ kind: 'company-profile', id: profileId }] },
  });
  await expect(main.getByRole('img', { name: 'Logo' })).toBeVisible();
  await main.getByRole('button', { name: 'Save letterhead' }).click();
  await expect(
    main.getByText('Saved. New documents print this letterhead.'),
  ).toBeVisible();
  expect(puts[0]).toMatchObject({
    expected_revision: 3,
    logo: { document_id: documentId, version: 1 },
  });

  // Saving again keeps the same logo reference; a stale revision asks to re-read.
  current = { ...current, revision: 9 };
  await main.getByRole('button', { name: 'Save letterhead' }).click();
  await expect(
    main.getByText('Someone else changed the letterhead', { exact: false }),
  ).toBeVisible();
  expect(puts[1]).toMatchObject({
    expected_revision: 4,
    logo: { document_id: documentId, version: 1 },
  });
  await main.getByRole('button', { name: 'Try again' }).click();
  // The page reads the letterhead again before another file can be chosen.
  await expect(
    main.getByText('Someone else changed the letterhead', { exact: false }),
  ).toHaveCount(0);

  // An SVG is offered too; the owner refuses one with live text on saving.
  const svg = Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 20"><text y="15">SD</text></svg>',
  );
  await main.locator('#company-logo-file').setInputFiles({
    name: 'logo.svg',
    mimeType: 'image/svg+xml',
    buffer: svg,
  });
  await expect(
    main.getByText('New logo: logo.svg. It is used when you save.'),
  ).toBeVisible();
  expect(declaration).toMatchObject({
    media_type: 'image/svg+xml',
    sha256: sha(svg),
  });
  await expect
    .poll(() =>
      main
        .getByRole('img', { name: 'Logo' })
        .evaluate((image: HTMLImageElement) => image.naturalWidth),
    )
    .toBeGreaterThan(0);
  await main.getByRole('button', { name: 'Save letterhead' }).click();
  await expect(
    main.getByText('convert text to outlines', { exact: false }),
  ).toBeVisible();
});

test('Without the write grant the letterhead is read only', async ({
  page,
}) => {
  await page.route('**/v1/company-profile', (route) =>
    route.fulfill({ json: saved }),
  );
  await signIn(page, [read]);
  await openCompany(page);
  const main = page.getByRole('main');
  await expect(main.getByLabel('Legal name')).toHaveValue(
    'Synthetic Drives GmbH',
  );
  await expect(main.getByLabel('Legal name')).toBeDisabled();
  await expect(
    main.getByText('You can view the letterhead but not change it.'),
  ).toBeVisible();
  await expect(
    main.getByRole('button', { name: 'Save letterhead' }),
  ).toHaveCount(0);
  await expect(main.locator('#company-logo-file')).toHaveCount(0);
});

test('The company switches its sales prices to incl. VAT and back', async ({
  page,
}) => {
  const sent: unknown[] = [];
  let profile: object = saved;
  await page.route('**/v1/company-profile', (route) => {
    if (route.request().method() === 'PUT') {
      const body = route.request().postDataJSON();
      sent.push(body.prices_include_vat);
      const { expected_revision: revision, ...details } = body;
      profile = { ...saved, ...details, revision: revision + 1 };
      if (!body.prices_include_vat)
        profile = { ...profile, prices_include_vat: undefined };
    }
    return route.fulfill({ json: profile });
  });
  await signIn(page, [read, write]);
  await openCompany(page);
  const gross = page.getByRole('checkbox', {
    name: 'Our sales prices include VAT',
  });
  await expect(gross).not.toBeChecked();
  await expect(gross).toHaveAccessibleDescription(
    /^Existing sales prices are then read as prices incl\. VAT/,
  );
  const save = page.getByRole('button', { name: 'Save letterhead' });
  for (const on of [true, false]) {
    await gross.click();
    await save.click();
    await expect.poll(() => sent.length).toBe(on ? 1 : 2);
    await expect(gross).toBeChecked({ checked: on });
    await expect(gross).toBeEnabled();
  }
  expect(sent).toEqual([true, undefined]);
});

test('A small business bills without VAT, and its prices include none', async ({
  page,
}) => {
  let sent: Record<string, unknown> = {};
  await page.route('**/v1/company-profile', (route) => {
    if (route.request().method() === 'GET')
      return route.fulfill({ json: { ...saved, prices_include_vat: true } });
    sent = route.request().postDataJSON();
    return route.fulfill({
      json: { ...saved, revision: 2, small_business: true },
    });
  });
  await signIn(page, [read, write]);
  await openCompany(page);
  const small = page.getByRole('checkbox', { name: /^Small business/ });
  await expect(small).toHaveAccessibleDescription(/tax advisor/);
  await small.click();
  await page.getByRole('button', { name: 'Save letterhead' }).click();
  await expect.poll(() => sent['small_business']).toBe(true);
  expect(sent).not.toHaveProperty('prices_include_vat');
  await expect(small).toBeChecked();
});

test('Another company can be edited after switching while a letterhead is being saved', async ({
  page,
}) => {
  const other = '7a2f3e4d-5c6b-4a98-9b7c-6d5e4f3a2b1c';
  let saves = 0;
  await page.route('**/v1/company-profile', async (route: Route) => {
    if (route.request().method() === 'GET')
      return route.fulfill({ json: saved });
    // The first save gets no answer before the company is switched.
    if (++saves === 1) return;
    return route.fulfill({ json: { ...saved, revision: 4 } });
  });
  await signIn(page, [read, write], [other]);
  await openCompany(page);
  const save = page
    .getByRole('main')
    .getByRole('button', { name: 'Save letterhead' });
  await save.click();
  await expect(save).toBeDisabled();
  await chooseScope(page, 1);
  await expect(save).toBeEnabled();
  await save.click();
  await expect(
    page.getByText('Saved. New documents print this letterhead.'),
  ).toBeVisible();
});

test('fixture: the text on the sign-in page is read and saved', async ({
  page,
}) => {
  let text = 'Synthetic Drives';
  const sent: string[] = [];
  await page.route('**/v1/company-profile', (route) =>
    route.fulfill({ json: saved }),
  );
  await page.route('**/v1/registry/sign-in-text', (route) => {
    if (route.request().method() === 'PUT') {
      text = route.request().postDataJSON().text;
      sent.push(text);
      if (sent.length === 1) return route.fulfill({ status: 503 });
    }
    return route.fulfill({ json: { text } });
  });
  await signIn(page, [read, write, 'registry.users.manage']);
  await openCompany(page);
  const field = page.getByLabel('Text on the sign-in page');
  await expect(field).toHaveValue('Synthetic Drives');
  await field.fill('Synthetic Drives GmbH\nPlant North');
  const save = page.getByRole('button', { name: 'Save text' });
  await save.click();
  await expect(page.getByText('The text was not saved.')).toBeVisible();
  await expect(field).toHaveValue('Synthetic Drives GmbH\nPlant North');
  await save.click();
  await expect(
    page.getByText('Saved. The sign-in page shows this text.'),
  ).toBeVisible();
  expect(sent).toEqual(Array(2).fill('Synthetic Drives GmbH\nPlant North'));
});

test('A company from another system continues its invoice numbers before the first invoice', async ({
  page,
}) => {
  const puts: unknown[] = [];
  let changeable = true;
  await page.route('**/v1/company-profile', (route) =>
    route.fulfill({ json: saved }),
  );
  await page.route('**/v1/sales/invoice-numbers', (route) => {
    const change = route.request().method() === 'PUT';
    if (change) puts.push(route.request().postDataJSON());
    const next = change ? route.request().postDataJSON().next : 1;
    return route.fulfill({
      json: {
        next_number: `INV-${String(next).padStart(8, '0')}`,
        next,
        changeable,
      },
    });
  });
  await signIn(page, [
    read,
    write,
    'sales.invoice.read',
    'sales.invoice.issue',
  ]);
  await openCompany(page);
  const numbers = page.getByRole('region', { name: 'Invoice numbers' });
  const next = numbers.getByLabel('Next invoice number');
  const save = numbers.getByRole('button', { name: 'Save number' });
  await expect(next).toHaveValue('1');
  await next.fill('0');
  await save.click();
  await expect(numbers).toContainText('Enter a whole number from 1 to');
  expect(puts).toEqual([]);
  await next.fill('4712');
  await expect(numbers).toContainText(
    'The next invoice is called INV-00004712.',
  );
  await save.click();
  await expect(numbers).toContainText('Saved.');
  expect(puts).toEqual([{ next: 4712 }]);

  // Once there is an invoice, nothing asks for it any more.
  changeable = false;
  await page
    .getByRole('navigation', { name: 'Breadcrumbs' })
    .getByRole('link', { name: 'Administration' })
    .click();
  const answered = page.waitForResponse('**/v1/sales/invoice-numbers');
  await page.getByRole('link', { name: 'Letterhead', exact: true }).click();
  await answered;
  await expect(numbers).toHaveCount(0);
});
