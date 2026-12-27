import AxeBuilder from '@axe-core/playwright';
import { createHash } from 'node:crypto';
import { expect, type Page, test } from '@playwright/test';
import { motorImage } from './support/article-image';
import {
  automationScope,
  openFixtureWorkspace,
  scope,
} from './support/fixture';
import { chooseScope, openProductsPage } from './support/workspace-preferences';

const article = {
  id: '0136151f-6ef9-4cd7-b7bc-2e5e14ba3d07',
  sku: 'REF-48V',
  name: '48 V reference motor',
  revision: 3,
};
const imageId = 'c3eb20ba-bda8-4737-84f3-f354367beb55';
const articlePath = `/v1/articles/${article.id}`;
const catalog = {
  items: [
    { ...article, management: { lifecycle: 'active', preferred: false } },
  ],
  next_after: null,
  truncated: false,
};
const imagePath = `${articlePath}/images/${imageId}`;
const policy = {
  article_id: article.id,
  article_revision: article.revision,
  lifecycle: 'phase_out',
  lifecycle_reason: 'Owner has recorded a phase-out.',
  new_document_use: 'discouraged',
  standard_kind: 'standard_part',
  standard_references: ['DIN 933'],
  preferred: false,
};
const read = 'master-data.article.read';
const imageRead = 'master-data.article-image.read';
const imageWrite = 'master-data.article-image.write';
const storage = {
  configured: true,
  max_image_bytes: 5 * 1024 * 1024,
  max_images_per_article: 12,
  accepted_content_types: ['image/png', 'image/jpeg', 'image/webp'],
};
const image = {
  id: imageId,
  position: 0,
  is_primary: true,
  alt_text: 'Motor housing side view',
  size_bytes: motorImage.length,
  content_type: 'image/png',
  sha256: createHash('sha256').update(motorImage).digest('hex'),
};

// Lifecycle, standard part and successors fold out on the article overview.
async function openManagementSection(page: Page) {
  await expect(
    page.getByText('Lifecycle, standard part and successors', { exact: true }),
  ).toBeVisible();
}

for (const viewport of [
  { width: 1440, height: 900, name: 'desktop' },
  { width: 390, height: 844, name: 'mobile' },
]) {
  test(`fixture: review scoped article product facts on ${viewport.name}`, async ({
    page,
    baseURL,
  }, testInfo) => {
    await page.setViewportSize(viewport);
    await page.emulateMedia({
      colorScheme: viewport.name === 'mobile' ? 'dark' : 'light',
    });
    let releasePolicy = () => {};
    const policyGate = new Promise<void>((resolve) => {
      releasePolicy = resolve;
    });
    const reads: string[] = [];
    const unexpected = await openFixtureWorkspace(
      page,
      baseURL,
      [read, imageRead],
      async (route, url) => {
        expect(route.request().method()).toBe(
          url.pathname === '/v1/articles:catalog' ? 'POST' : 'GET',
        );
        reads.push(url.pathname);
        switch (url.pathname) {
          case '/v1/articles:catalog':
            return route.fulfill({
              json: catalog,
            });
          case articlePath:
            return route.fulfill({ json: article });
          case `${articlePath}/management`:
            await policyGate;
            return route.fulfill({ json: policy });
          case `${articlePath}/images`:
            return route.fulfill({
              json: {
                article_id: article.id,
                images_revision: 1,
                primary_image_id: imageId,
                storage,
                items: [
                  {
                    ...image,
                    // Metadata URLs are data: the browser constructs the scoped owner route.
                    content_url:
                      'https://unused.invalid/cannot-receive-scoped-headers',
                    ...(viewport.name === 'desktop'
                      ? {
                          thumbnail: {
                            url: 'https://unused.invalid/thumbnail',
                          },
                        }
                      : {}),
                  },
                ],
              },
            });
          case `${imagePath}/thumbnail`:
          case `${imagePath}/content`:
            return route.fulfill({
              body: motorImage,
              contentType: 'image/png',
            });
          default:
            throw new Error(`Unexpected scoped fixture GET: ${url.pathname}`);
        }
      },
      [{ ...automationScope, permissions: [read] }],
    );
    await openProductsPage(page);
    await page.getByRole('link', { name: article.sku }).press('Enter');
    const main = page.getByRole('main');
    await expect(
      main.getByRole('heading', { name: article.name }),
    ).toBeVisible();
    await openManagementSection(page);
    const summary = main.getByText('Lifecycle, standard part and successors', {
      exact: true,
    });
    await summary.press('Enter');
    const policyRegion = main.getByRole('region', {
      name: 'Lifecycle and company policy',
    });
    try {
      await expect(policyRegion.getByRole('status')).toContainText(
        'Request in progress',
      );
    } finally {
      releasePolicy();
    }
    await expect(policyRegion).toContainText('Phase-out');
    await expect(policyRegion).toContainText('Not preferred');
    await expect(policyRegion).toContainText('DIN 933');
    await expect(policyRegion).toContainText('Discouraged');
    const preview = main.getByRole('img', { name: 'Motor housing side view' });
    await expect(preview).toHaveJSProperty('naturalWidth', 144);
    expect(reads).toContain(
      `${imagePath}/${viewport.name === 'desktop' ? 'thumbnail' : 'content'}`,
    );
    await expect(summary).toBeFocused();
    await (
      viewport.name === 'desktop' ? policyRegion : preview
    ).scrollIntoViewIfNeeded();
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
    const footer = page.getByRole('contentinfo');
    if (viewport.name === 'mobile') {
      await footer.scrollIntoViewIfNeeded();
    }
    await expect(footer).toBeInViewport({
      ratio: viewport.name === 'mobile' ? 0.99 : 1,
    });
    await chooseScope(page, { value: '1' });
    await expect(policyRegion).toHaveCount(0);
    await expect(preview).toHaveCount(0);
    await expect(main).toContainText('This link belongs to another company');
    expect(unexpected).toEqual([]);
  });
}

for (const scenario of [
  {
    status: 404,
    imageGrant: false,
    policy: 'These details of the article could not be loaded',
    image: 'Access to article images is denied',
  },
  {
    status: 403,
    imageGrant: true,
    policy: 'You may not see these details of the article',
    image: 'No primary image is recorded',
  },
  {
    status: 200,
    imageGrant: true,
    policy: 'The article was changed meanwhile',
    image: 'Article image storage is unavailable',
  },
]) {
  test(`fixture: optional PIM facts remain explicit when policy returns ${scenario.status}`, async ({
    page,
    baseURL,
  }) => {
    let imageReads = 0;
    await openFixtureWorkspace(
      page,
      baseURL,
      scenario.imageGrant ? [read, imageRead] : [read],
      (route, url) => {
        switch (url.pathname) {
          case '/v1/articles:catalog':
            return route.fulfill({
              json: catalog,
            });
          case articlePath:
            return route.fulfill({ json: article });
          case `${articlePath}/management`:
            return route.fulfill({
              status: scenario.status,
              json: { ...policy, article_revision: article.revision + 1 },
            });
          case `${articlePath}/images`:
            imageReads++;
            return route.fulfill({
              json: {
                article_id: article.id,
                images_revision: 0,
                primary_image_id: null,
                items: [],
                storage: { ...storage, configured: scenario.status !== 200 },
              },
            });
          default:
            return undefined;
        }
      },
    );
    await openProductsPage(page);
    await page.getByRole('link', { name: article.sku }).click();
    const main = page.getByRole('main');
    await openManagementSection(page);
    await main
      .getByText('Lifecycle, standard part and successors', { exact: true })
      .press('Enter');
    await expect(
      main.getByRole('region', { name: 'Lifecycle and company policy' }),
    ).toContainText(scenario.policy);
    await expect(
      main.getByRole('region', { name: 'Article images' }),
    ).toContainText(scenario.image);
    await expect(main.getByText('Not preferred')).toHaveCount(0);
    await expect(
      main.getByRole('heading', { name: article.name }),
    ).toBeVisible();
    expect(imageReads).toBe(scenario.imageGrant ? 1 : 0);
    expect(page.url()).toContain(`tenant=${scope.tenant_id}`);
  });
}

test('fixture: gallery changes are read back after an outage or conflict', async ({
  page,
  baseURL,
}) => {
  let revision = 0;
  let items: (typeof image)[] = [];
  let writes = 0;
  let rejectPreview = true;
  let conflict = true;
  await openFixtureWorkspace(
    page,
    baseURL,
    [read, imageRead, imageWrite],
    async (route, url) => {
      const request = route.request();
      const gallery = () => ({
        article_id: article.id,
        images_revision: revision,
        storage,
        items,
        primary_image_id: items[0]?.id ?? null,
      });
      if (url.pathname === '/v1/articles:catalog')
        return route.fulfill({ json: catalog });
      if (url.pathname === articlePath) return route.fulfill({ json: article });
      if (url.pathname === `${articlePath}/management`)
        return route.fulfill({ json: policy });
      // The picture next to the key facts.
      if (url.pathname === `${imagePath}/thumbnail`)
        return route.fulfill({ body: motorImage, contentType: 'image/png' });
      if (url.pathname === `${imagePath}/content`) {
        if (rejectPreview) return route.fulfill({ status: 503 });
        return route.fulfill({ body: motorImage, contentType: 'image/png' });
      }
      if (url.pathname === `${articlePath}/images`) {
        if (request.method() === 'GET')
          return route.fulfill({ json: gallery() });
        writes++;
        expect(request.method()).toBe('POST');
        expect(request.headers()['content-type']).toBe('image/png');
        expect(request.postDataBuffer()).toEqual(motorImage);
        expect(url.searchParams.get('alt_text')).toBe(image.alt_text);
        expect(url.searchParams.get('expected_images_revision')).toBe('0');
        revision++;
        items = [image];
        return route.fulfill({ status: 201, json: gallery() });
      }
      if (url.pathname === imagePath) {
        writes++;
        expect(request.method()).toBe('DELETE');
        expect(url.searchParams.get('expected_images_revision')).toBe(
          String(revision),
        );
        revision++;
        if (conflict) {
          items = [{ ...image, alt_text: 'Updated by another steward' }];
          conflict = false;
          return route.fulfill({ status: 409 });
        }
        items = [];
        return route.fulfill({ json: gallery() });
      }
      throw new Error(`Unexpected gallery request: ${url.pathname}`);
    },
  );
  await openProductsPage(page);
  await page.getByRole('link', { name: article.sku }).click();
  await openManagementSection(page);
  await page
    .getByText('Lifecycle, standard part and successors', { exact: true })
    .press('Enter');
  const gallery = page.getByRole('region', { name: 'Article images' });
  const prepareUpload = async () => {
    await gallery.getByRole('button', { name: 'Upload image' }).click();
    await gallery.getByLabel('Image file', { exact: false }).setInputFiles({
      name: 'motor.png',
      mimeType: 'image/png',
      buffer: motorImage,
    });
    await gallery.getByLabel('Alternative text').fill(image.alt_text);
  };
  await prepareUpload();
  await gallery.getByRole('button', { name: 'Cancel' }).press('Enter');
  expect(writes).toBe(0);
  await prepareUpload();
  await expect(gallery).toContainText('Image file, maximum 5.2 MB');
  await gallery.getByRole('button', { name: 'Upload image' }).press('Enter');
  await expect(gallery).toContainText('Change saved.');
  await expect(gallery).toContainText('The article image could not be read.');
  rejectPreview = false;
  await gallery.getByRole('button', { name: 'Retry' }).click();
  await expect(
    gallery.getByRole('img', { name: image.alt_text }),
  ).toHaveJSProperty('naturalWidth', 144);
  await gallery.getByRole('button', { name: 'Remove image' }).click();
  await gallery.getByRole('button', { name: 'Confirm change' }).click();
  await expect(gallery).toContainText('Someone else changed this article.');
  await expect(
    gallery.getByRole('img', { name: 'Updated by another steward' }),
  ).toBeVisible();
  await gallery.getByRole('button', { name: 'Remove image' }).click();
  await gallery.getByRole('button', { name: 'Confirm change' }).click();
  await expect(gallery).toContainText('No primary image is recorded');
  expect(writes).toBe(3);
});

test('fixture: a policy change is saved at once, obsolete asks first', async ({
  page,
  baseURL,
}) => {
  let facts = {
    ...policy,
    lifecycle: 'active',
    lifecycle_reason: undefined as string | undefined,
    new_document_use: 'allowed',
    standard_kind: 'regular',
    standard_references: [] as string[],
  };
  const writes: string[] = [];
  await openFixtureWorkspace(
    page,
    baseURL,
    [
      read,
      'master-data.article-policy.write',
      'master-data.article-lifecycle.write',
    ],
    (route, url) => {
      const request = route.request();
      if (url.pathname === '/v1/articles:catalog')
        return route.fulfill({ json: catalog });
      if (request.method() === 'POST') {
        const { reason, expected_revision, ...change } = request.postDataJSON();
        writes.push(url.pathname);
        expect(expected_revision).toBe(facts.article_revision);
        facts = {
          ...facts,
          ...change,
          lifecycle_reason: reason,
          article_revision: expected_revision + 1,
        };
        return route.fulfill({ json: {} });
      }
      const current = { ...article, revision: facts.article_revision };
      switch (url.pathname) {
        case '/v1/articles':
          return route.fulfill({
            json: { items: [current], next_after: null },
          });
        case articlePath:
          return route.fulfill({ json: current });
        case `${articlePath}/management`:
          return route.fulfill({ json: facts });
        default:
          return undefined;
      }
    },
  );
  await openProductsPage(page);
  await page.getByRole('link', { name: article.sku }).click();
  await page
    .getByText('Lifecycle, standard part and successors', { exact: true })
    .click();
  const region = page.getByRole('region', {
    name: 'Lifecycle and company policy',
  });
  await region.getByRole('button', { name: 'Edit company policy' }).click();
  await region.getByLabel('Part standard').selectOption('standard_part');
  await region.getByLabel('Standard references').fill('DIN 912');
  await region.getByRole('button', { name: 'Save' }).click();
  await expect(region).toContainText('DIN 912');
  expect(writes).toEqual([`${articlePath}/set-policy`]);

  await region.getByRole('button', { name: 'Change lifecycle' }).click();
  await region.getByLabel('Lifecycle').selectOption('obsolete');
  await region.getByLabel('Reason').fill('No longer made');
  await region.getByRole('button', { name: 'Save' }).click();
  await expect(region).toContainText('Obsolete is permanent.');
  expect(writes).toHaveLength(1);
  await region.getByRole('button', { name: 'Confirm change' }).click();
  await expect(region.getByText('Obsolete', { exact: true })).toBeVisible();
  expect(writes).toHaveLength(2);
});
