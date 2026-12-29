import { expect, test, type Page } from '@playwright/test';
import {
  materialNeeds,
  materialNeedsPath,
} from '../scripts/mock/material-needs.mjs';
import { openCatalogArticle } from './support/article-navigation';
import { openFixtureWorkspace, scope } from './support/fixture';

// The article page shows an assembly's bill of materials as a tree, where a
// part is used, and the article's files with kind, version and uploader.
const date = '2026-12-13T16:30:00Z';
const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const articles = {
  'REF-STATION': { id: id(1), name: 'Reference station' },
  'REF-DRIVE': { id: id(2), name: 'Reference drive' },
  'REF-MOTOR': { id: id(3), name: 'Reference motor' },
  'REF-GEAR': { id: id(4), name: 'Reference gearbox' },
  'REF-BEARING': { id: id(5), name: 'Reference bearing' },
  'REF-SENSOR': { id: id(6), name: 'Reference sensor' },
} as const;
type Sku = keyof typeof articles;
const article = (sku: Sku) => ({ ...articles[sku], sku, revision: 1 });
const permissions = [
  'master-data.article.read',
  'manufacturing.plan.read',
  'documents.document.read',
  'documents.directory.read',
  'inventory.reservation.read',
  'master-data.partner.read',
  'procurement.purchase-order.read',
];

function node(
  sku: Sku,
  parent: string,
  level: number,
  pieces: number,
  quantity: number,
  children: object[] = [],
) {
  const assembly = children.length > 0;
  const path = `${parent}>${sku}${assembly ? '/A' : ''}`;
  return {
    sku,
    name: articles[sku].name,
    ...(assembly ? { revision: 'A' } : {}),
    kind: assembly ? 'assembly' : 'component',
    quantity: String(quantity),
    unit: 'EA',
    path,
    level,
    pieces_per_parent: pieces,
    quantity_per_parent: { value: String(pieces), unit: 'EA' },
    children,
  };
}

const root = 'REF-STATION/A';
const drivePath = `${root}>REF-DRIVE/A`;
const gearPath = `${drivePath}>REF-GEAR/A`;
const tree = [
  node('REF-DRIVE', root, 1, 2, 2, [
    node('REF-MOTOR', drivePath, 2, 1, 2),
    node('REF-GEAR', drivePath, 2, 1, 2, [
      node('REF-BEARING', gearPath, 3, 2, 4),
    ]),
  ]),
  node('REF-SENSOR', root, 1, 4, 4),
];
const reference = (sku: Sku) => ({
  sku,
  revision: 'A',
  identifier: `${sku}/A`,
  name: articles[sku].name,
});
const drawing = {
  document_id: id(90),
  title: 'Gearbox drawing',
  description: null,
  category: 'drawing',
  revision: 2,
  current: {
    version: 2,
    file_name: 'gear-v2.pdf',
    media_type: 'application/pdf',
    size_bytes: 2048,
    released_at: date,
    released_by: id(77),
    released_by_name: 'Jonas Becker',
  },
  references: [
    { kind: 'article', id: articles['REF-GEAR'].id, linked_at: date },
  ],
  created_at: date,
  updated_at: date,
};

type Revision = {
  revision: string;
  status: 'released' | 'draft';
  effective: boolean;
};
const releasedA: Revision = {
  revision: 'A',
  status: 'released',
  effective: true,
};
const revisions: Partial<Record<Sku, Revision[]>> = {
  'REF-STATION': [releasedA],
  'REF-DRIVE': [releasedA],
  'REF-GEAR': [releasedA],
};
const trees: Partial<Record<Sku, object[]>> = {
  'REF-STATION': tree,
  'REF-DRIVE': [
    node('REF-MOTOR', 'REF-DRIVE/A', 1, 1, 1),
    node('REF-GEAR', 'REF-DRIVE/A', 1, 1, 1, [
      node('REF-BEARING', 'REF-DRIVE/A>REF-GEAR/A', 2, 2, 2),
    ]),
  ],
};
const usage: Partial<Record<Sku, Sku[][]>> = {
  'REF-MOTOR': [['REF-STATION', 'REF-DRIVE'], ['REF-GEAR']],
  'REF-DRIVE': [['REF-STATION']],
};

async function openArticle(
  page: Page,
  baseURL: string | undefined,
  sku: Sku,
  options: {
    held?: string[];
    known?: typeof revisions;
    list?: boolean;
    /** Free pieces per article; null when the owner cannot be read. */
    stock?: Partial<Record<Sku, number>> | null;
  } = {},
) {
  const {
    held = permissions,
    known = revisions,
    list = false,
    stock = { 'REF-BEARING': 1, 'REF-MOTOR': 5 },
  } = options;
  const asked: string[] = [];
  await openFixtureWorkspace(page, baseURL, held, async (route, url) => {
    const path = url.pathname;
    const query = url.searchParams;
    const json = (value: unknown) => route.fulfill({ json: value });
    const found = Object.entries(articles).find(
      ([, value]) => path === `/v1/articles/${value.id}`,
    );
    if (found) return json(article(found[0] as Sku));
    if (path === '/v1/articles:find-by-sku') {
      const wanted = query.get('sku') as Sku;
      return articles[wanted]
        ? json({ ...article(wanted), ...scope })
        : route.fulfill({ status: 404 });
    }
    if (path === '/v1/manufacturing/bom-articles') {
      asked.push(query.get('skus') ?? '');
      return json({
        items: (query.get('skus') ?? '').split(',').flatMap((entry) => {
          const found = known[entry as Sku];
          return found ? [{ sku: entry, revisions: found }] : [];
        }),
      });
    }
    if (path === '/v1/manufacturing/explosions') {
      const wanted = query.get('sku') as Sku;
      const revision = query.get('revision') ?? 'A';
      const found = trees[wanted];
      return found
        ? json({
            root: {
              ...reference(wanted),
              revision,
              identifier: `${wanted}/${revision}`,
            },
            basis: 'gross',
            tree: JSON.parse(
              JSON.stringify(found).replaceAll(
                `"path":"${wanted}/A`,
                `"path":"${wanted}/${revision}`,
              ),
            ),
            materials: [],
            assemblies: [],
            unit: 'EA',
            quantity: query.get('quantity'),
            depth: 3,
            edges: 5,
          })
        : route.fulfill({ status: 404 });
    }
    if (path.startsWith('/v1/manufacturing/where-used/')) {
      const component = path.split('/').at(-1) as Sku;
      return json({
        component,
        mode: 'paths',
        complete: true,
        next_after: null,
        items: (usage[component] ?? []).map((steps) => ({
          cursor: steps.join('>'),
          relation: steps.length > 1 ? 'indirect' : 'direct',
          top_level: reference(steps[0]),
          steps: steps.map((step) => ({
            ...reference(step),
            pieces: 1,
            quantity: { value: '1', unit: 'EA' },
          })),
          quantity_per_top_level_piece: '1',
          unit: 'EA',
        })),
      });
    }
    if (path === '/v1/documents')
      return json({
        items:
          query.get('category') === 'drawing' ||
          query.get('entity_id') === articles['REF-GEAR'].id
            ? [drawing]
            : [],
        next_cursor: null,
      });
    if (path === '/v1/documents/categories')
      return json([
        {
          code: 'data-sheet',
          name: 'Data sheet',
          description: null,
          created_at: date,
        },
        {
          code: 'drawing',
          name: 'Drawing',
          description: null,
          created_at: date,
        },
        {
          code: 'supplier-quote',
          name: 'Supplier quote',
          description: null,
          created_at: date,
        },
      ]);
    if (path === materialNeedsPath) {
      const wanted = query.get('sku') as Sku;
      return stock
        ? json(
            materialNeeds(
              {
                ...reference(wanted),
                revision: query.get('product_revision') ?? '',
              },
              trees[wanted] ?? [],
              Number(query.get('quantity')),
              (sku) => stock[sku as Sku] ?? 0,
            ),
          )
        : route.fulfill({ status: 503 });
    }
    return undefined;
  });
  if (!list) await openCatalogArticle(page, article(sku));
  return asked;
}

test('fixture: an assembly shows its bill of materials as a tree a keyboard can walk', async ({
  page,
  baseURL,
}) => {
  // An assembly opens on its tree; nobody has to find the tab first.
  await openArticle(page, baseURL, 'REF-STATION');
  const bom = page.getByRole('tree', {
    name: 'Bill of materials · REF-STATION',
  });
  const row = (path: string) => bom.locator(`[data-path="${path}"]`);
  await expect(page.getByText('Version A, released')).toBeVisible();
  // First-level assemblies start open; deeper levels wait.
  await expect(row(drivePath)).toHaveAttribute('aria-expanded', 'true');
  await expect(row(`${drivePath}>REF-MOTOR`)).toHaveAttribute(
    'aria-level',
    '2',
  );
  await expect(row(`${gearPath}>REF-BEARING`)).toHaveCount(0);
  // Stock against the total need; the drawing mark comes from Documents.
  await expect(row(`${drivePath}>REF-MOTOR`)).toContainText('In stock');
  await expect(row(`${root}>REF-SENSOR`)).toContainText('Short');
  await expect(
    row(gearPath).getByRole('link', {
      name: 'Drawing available, open the files of REF-GEAR',
    }),
  ).toBeVisible();

  // Arrow keys move and open like a file tree.
  await row(drivePath).focus();
  await page.keyboard.press('ArrowDown');
  await expect(row(`${drivePath}>REF-MOTOR`)).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(row(gearPath)).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(row(gearPath)).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('ArrowRight');
  await expect(row(`${gearPath}>REF-BEARING`)).toBeFocused();
  await expect(row(`${gearPath}>REF-BEARING`)).toContainText('Short');
  await page.keyboard.press('ArrowLeft');
  await expect(row(gearPath)).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(row(`${gearPath}>REF-BEARING`)).toHaveCount(0);

  await page.getByRole('button', { name: 'Collapse all' }).click();
  await expect(row(`${drivePath}>REF-MOTOR`)).toHaveCount(0);
  await page.getByRole('button', { name: 'Expand all' }).click();
  await expect(row(`${gearPath}>REF-BEARING`)).toBeVisible();

  // Quantities follow the number of pieces to build.
  await page.getByLabel('Pieces to build').fill('0');
  await page.getByRole('button', { name: 'Calculate' }).click();
  await expect(
    page.getByText('Enter a whole number from 1 to 1,000,000.'),
  ).toBeVisible();
  await expect(bom).toHaveCount(0);
  await page.getByLabel('Pieces to build').fill('1');
  await page.getByRole('button', { name: 'Calculate' }).click();
  await expect(bom).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(row(`${gearPath}>REF-BEARING`)).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBe(390);
});

test('fixture: finished subassemblies let the final assembly start', async ({
  page,
  baseURL,
}) => {
  await openArticle(page, baseURL, 'REF-STATION', {
    stock: { 'REF-STATION': 1, 'REF-DRIVE': 2, 'REF-SENSOR': 4 },
  });
  const bom = page.getByRole('tree', {
    name: 'Bill of materials · REF-STATION',
  });
  await expect(
    page.getByText('1 finished in stock', { exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Final assembly can start')).toBeVisible();
  await expect(page.getByText('2 of 2 assemblies ready.')).toBeVisible();
  // The parts of a finished drive are not asked for again.
  await expect(
    bom.locator(`[data-path="${drivePath}>REF-MOTOR"]`),
  ).toContainText('Already built in');
  await expect(page.getByText('Net: “Already built in” means')).toBeVisible();
  await expect(bom.getByText('Short')).toHaveCount(0);
});

test('fixture: stock that cannot be read is unknown, not missing', async ({
  page,
  baseURL,
}) => {
  await openArticle(page, baseURL, 'REF-STATION', { stock: null });
  await expect(page.getByText('Stock unknown')).toBeVisible();
  await expect(page.getByText('Net: “Already built in” means')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Check again' })).toBeVisible();
  await expect(page.getByRole('tree').getByText('Short')).toHaveCount(0);
});

test('fixture: a part opens on its overview and names what it is used in', async ({
  page,
  baseURL,
}) => {
  await openArticle(page, baseURL, 'REF-MOTOR');
  await expect(page.locator('#article-overview')).toBeVisible();
  await page
    .getByRole('navigation', { name: 'Article sections' })
    .getByRole('link', { name: 'Bill of materials', exact: true })
    .click();
  // Two ways up: through the drive of the station, and in the gearbox.
  await expect(page.getByRole('navigation', { name: 'Way up' })).toHaveCount(2);
  await expect(
    page.getByRole('link', { name: 'Reference gearbox' }),
  ).toBeVisible();
  await expect(page.getByRole('tree')).toHaveCount(0);
});

test('fixture: a subassembly opens its own tree, Back shows the first as it was left', async ({
  page,
  baseURL,
}) => {
  await openArticle(page, baseURL, 'REF-STATION');
  const station = page.getByRole('tree', {
    name: 'Bill of materials · REF-STATION',
  });
  await page.getByLabel('Pieces to build').fill('2');
  await page.getByRole('button', { name: 'Calculate' }).click();
  // The tree is drawn anew; a row focused before that is gone.
  await expect(page.getByText('Total for 2')).toBeVisible();
  await station.getByRole('treeitem', { name: 'REF-GEAR' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(station.getByText('REF-BEARING')).toBeVisible();

  await station.getByRole('link', { name: 'REF-DRIVE', exact: true }).click();
  await expect(
    page.getByRole('tree', { name: 'Bill of materials · REF-DRIVE' }),
  ).toBeVisible();
  await expect(page).toHaveURL(/#bom\/A$/);
  const up = page.getByRole('navigation', { name: 'Way up' }).first();
  await expect(up).toContainText('Reference station');
  await expect(up).toContainText('REF-DRIVE');

  await page.goBack();
  await expect(station.getByText('REF-BEARING')).toBeVisible();
  // The pieces asked for are still there, also on the way up.
  await expect(page.getByLabel('Pieces to build')).toHaveValue('2');
  await page.goForward();
  await up.getByRole('link', { name: 'Reference station' }).click();
  await expect(station.getByText('REF-BEARING')).toBeVisible();

  await expect(page.getByLabel('Pieces to build')).toHaveValue('2');

  // A bought part opens its article.
  await station.getByRole('link', { name: 'REF-SENSOR', exact: true }).click();
  await expect(page.locator('#article-overview')).toBeVisible();
});

test('fixture: drafts are marked and chosen by those who may read them', async ({
  page,
  baseURL,
}) => {
  await openArticle(page, baseURL, 'REF-STATION', {
    held: [...permissions, 'manufacturing.bom-revision.draft'],
    known: {
      'REF-STATION': [
        { revision: 'draft', status: 'draft', effective: true },
        { revision: 'v1.0', status: 'released', effective: true },
      ],
    },
  });
  await expect(page.getByRole('tree')).toBeVisible();
  await expect(page.getByText('It can still change.')).toBeVisible();
  const revision = page.getByLabel('Version', { exact: true });
  await expect(revision).toHaveValue('draft');
  await revision.selectOption('v1.0');
  await expect(page).toHaveURL(/#bom\/v1\.0$/);
  await expect(
    page.getByRole('link', { name: 'Change in the BOM editor' }),
  ).toHaveAttribute('href', /REF-STATION\/v1\.0/);
  await page.goBack();
  await expect(revision).toHaveValue('draft');
});

test('fixture: without the right to read drafts the page says so', async ({
  page,
  baseURL,
}) => {
  await openArticle(page, baseURL, 'REF-STATION', { known: {} });
  await expect(page.locator('#article-overview')).toBeVisible();
  await page
    .getByRole('navigation', { name: 'Article sections' })
    .getByRole('link', { name: 'Bill of materials', exact: true })
    .click();
  await expect(
    page.getByText('Drafts are shown only to people who edit'),
  ).toBeVisible();
});

test('fixture: article files show kind, version and who uploaded them', async ({
  page,
  baseURL,
}) => {
  await openArticle(page, baseURL, 'REF-GEAR');
  await page
    .getByRole('navigation', { name: 'Article sections' })
    .getByRole('link', { name: 'Files', exact: true })
    .click();
  const file = page.getByRole('row').filter({ hasText: 'Gearbox drawing' });
  await expect(file).toContainText('Drawing');
  await expect(file).toContainText('Jonas Becker');
  await expect(file.locator('[data-label="Version"]')).toHaveText('2');
  // Reading is allowed, uploading is not: no new version is offered.
  await expect(file.getByRole('button', { name: /^New version/ })).toHaveCount(
    0,
  );
  await expect(
    file.getByRole('button', { name: 'Gearbox drawing' }),
  ).toHaveAttribute('aria-haspopup', 'dialog');
});

test('fixture: the article list shows only assemblies or only single parts', async ({
  page,
  baseURL,
}) => {
  const filters: unknown[] = [];
  let assemblies = 503;
  const all = Object.keys(articles) as Sku[];
  await openFixtureWorkspace(page, baseURL, permissions, async (route, url) => {
    if (url.pathname === '/v1/manufacturing/assembly-skus')
      return assemblies === 200
        ? route.fulfill({
            json: { skus: ['REF-DRIVE', 'REF-STATION'], truncated: false },
          })
        : route.fulfill({ status: assemblies });
    if (url.pathname !== '/v1/articles:catalog') return undefined;
    const asked = route.request().postDataJSON().filters as {
      skus?: string[];
      without_skus?: string[];
    };
    filters.push(asked);
    return route.fulfill({
      json: {
        items: all
          .filter(
            (sku) =>
              (!asked.skus || asked.skus.includes(sku)) &&
              !asked.without_skus?.includes(sku),
          )
          .map((sku) => ({
            ...article(sku),
            management: { lifecycle: 'active', preferred: false },
          })),
        next_after: null,
        truncated: false,
      },
    });
  });
  await page
    .getByRole('navigation', { name: 'Modules' })
    .getByRole('link', { name: 'Master data' })
    .click();
  const row = (name: string) => page.getByRole('row').filter({ hasText: name });
  await expect(row('Reference sensor')).toBeVisible();
  const pick = (label: string) =>
    page.getByLabel('Assembly or part').selectOption({ label });
  // What Manufacturing cannot tell is said, and the list stays.
  await pick('Assemblies');
  await expect(
    page.getByText('The assemblies could not be read. Try again.'),
  ).toBeVisible();
  await expect(row('Reference sensor')).toBeVisible();
  assemblies = 200;
  await pick('Assemblies');
  await expect(row('Reference sensor')).toHaveCount(0);
  await expect(row('Reference drive')).toBeVisible();
  expect(filters.at(-1)).toEqual({ skus: ['REF-DRIVE', 'REF-STATION'] });
  if (process.env['SHOT'])
    await page.screenshot({ path: `${process.env['SHOT']}filter.png` });
  await pick('Single parts');
  await expect(row('Reference sensor')).toBeVisible();
  await expect(row('Reference drive')).toHaveCount(0);
  expect(filters.at(-1)).toEqual({
    without_skus: ['REF-DRIVE', 'REF-STATION'],
  });
});
