import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { workingTime } from '../scripts/mock/working-time.mjs';
import { workloadScenario } from '../scripts/mock/workload.mjs';
import { twoLineOrder } from '../scripts/mock/two-line-order.mjs';
import { openFixtureWorkspace, scope } from './support/fixture';

const order = {
  kind: 'sales_order',
  id: '5c9d7f62-1c0e-4b0c-9f63-0d1c7b9e4a11',
  number: 'SO-00000012',
  label: 'Northwind Machines',
};
const record = 'registry.working-time.record';

async function open(
  page: Page,
  origin: string | undefined,
  permissions: string[],
  work = workingTime([order]),
  plan?: ReturnType<typeof workloadScenario>,
) {
  await openFixtureWorkspace(page, origin, permissions, (route, url) => {
    const request = route.request();
    const [method, body] = [
      request.method(),
      request.postDataJSON() as unknown,
    ];
    const answer =
      work.handle(method, url.pathname, url.searchParams, body, {
        permissions,
      }) ?? plan?.handle(method, url.pathname, body, { permissions });
    return answer
      ? route.fulfill({ status: answer.status, json: answer.json })
      : undefined;
  });
  return work;
}

test('fixture: one thing runs until the person says something else', async ({
  page,
  baseURL,
}) => {
  await page.clock.install({ time: new Date('2026-12-16T09:00:00Z') });
  const work = workingTime([order]);
  await open(page, baseURL, [record], work);
  const header = page.getByRole('banner');
  await header
    .getByRole('button', { name: 'What are you working on?' })
    .click();
  const box = page.getByRole('dialog', { name: 'Working time' });
  await box.getByLabel('What are you working on?').fill('so-12');
  await box.getByRole('button', { name: 'Start', exact: true }).click();
  const chip = header.getByRole('button', { name: /^Working on/ });
  await expect(chip).toHaveText(/SO-12\s*0:00/);

  // Words that are no record start nothing.
  await chip.click();
  await expect(box).toContainText('Northwind Machines');
  await box.getByLabel('What are you working on?').fill('Tidy the workshop');
  await page.keyboard.press('Enter');
  await expect(box).toContainText('Time belongs to an order');

  // A number nobody knows is said, and nothing changes.
  await box.getByLabel('What are you working on?').fill('SO-99');
  await page.keyboard.press('Enter');
  await expect(box).toContainText('There is nothing with this number');
  await box.getByRole('button', { name: 'Stop' }).click();
  await expect(
    header.getByRole('button', { name: 'What are you working on?' }),
  ).toBeVisible();
});

test('fixture: times are added, corrected and removed on one page', async ({
  page,
  baseURL,
}) => {
  const work = workingTime([order]);
  work.book(order, 0, 90, 'Wiring');
  // Ran on overnight: somebody has to say how long it took.
  work.book({ kind: 'other', label: 'Workshop' }, 0, null);
  await open(page, baseURL, [record], work);
  await page
    .getByRole('navigation', { name: 'Modules' })
    .getByRole('link', { name: 'Working time' })
    .click();
  const main = page.getByRole('main');
  await expect(main).toContainText('Total 1:30 h');
  // The other view of the same times, with a link to every record.
  await main.getByRole('button', { name: 'List', exact: true }).click();
  await expect(main.getByRole('link', { name: 'SO-00000012' })).toHaveAttribute(
    'href',
    new RegExp(`^/sales/orders/${order.id}`),
  );
  // Without the right nobody sees that others exist.
  await expect(main.getByLabel('Show everybody')).toHaveCount(0);

  await main.getByRole('button', { name: /^How long\? Workshop on/ }).click();
  const form = page.getByRole('dialog');
  await expect(form).toContainText('Say how long it really took');
  await form.getByLabel('Duration').fill('a while');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form).toContainText('Check the day and the duration');
  await form.getByLabel('Duration').fill('45 min');
  await expect(form).toContainText('45 min');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form).toHaveCount(0);
  await expect(main).toContainText('Total 2:15 h');

  // Beside the week: found by its number, recorded with other minutes.
  await main.getByRole('button', { name: 'Week', exact: true }).click();
  await main.getByLabel('What did you work on?').fill('SO-12');
  await page.keyboard.press('Enter');
  await form.getByLabel(/^Other duration/).fill('1,5');
  await form.getByRole('button', { name: '1:30 h' }).click();
  await expect(main).toContainText('Total 3:45 h');

  await main.getByRole('button', { name: /^Workshop.*Correct$/ }).click();
  await form.getByRole('button', { name: 'Remove' }).click();
  await expect(main).toContainText('Total 3:00 h');
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test('fixture: an administrator switches it on; without it nothing shows', async ({
  page,
  baseURL,
}) => {
  const work = workingTime([order]);
  work.functions.working_time = false;
  await open(page, baseURL, [record, 'registry.functions.manage'], work);
  const menu = page.getByRole('navigation', { name: 'Modules' });
  const idle = page.getByRole('button', { name: 'What are you working on?' });
  await menu.getByRole('link', { name: 'Administration', exact: true }).click();
  await menu.getByRole('link', { name: 'Companies', exact: true }).click();
  const choice = page.getByRole('checkbox', { name: /^Record working time/ });
  await expect(choice).not.toBeChecked();
  await expect(idle).toHaveCount(0);
  await expect(menu.getByRole('link', { name: 'Working time' })).toHaveCount(0);
  await choice.click();
  await expect(page.getByRole('main')).toContainText('Saved.');
  await expect(idle).toBeVisible();
  await expect(menu.getByRole('link', { name: 'Working time' })).toBeVisible();
  expect(work.functions).toEqual({
    revision: 2,
    working_time: true,
    bank_statement: true,
    workload: true,
    works_alone: false,
    warehouse: true,
  });
});

test('fixture: a lost answer and a second tab change nothing twice', async ({
  page,
  baseURL,
}) => {
  const work = workingTime([order]);
  await open(page, baseURL, [record], work);
  await page
    .getByRole('navigation', { name: 'Modules' })
    .getByRole('link', { name: 'Working time' })
    .click();
  const main = page.getByRole('main');
  await main.getByLabel('What did you work on?').fill('Auftrag 12');
  await page.keyboard.press('Enter');
  const form = page.getByRole('dialog');
  await form.getByLabel(/^Other duration/).fill('15');
  // The first request arrives, its answer does not.
  const path = '**/v1/workspace/working-time';
  await page.route(
    path,
    (route) => {
      work.handle(
        'POST',
        '/v1/workspace/working-time',
        new URLSearchParams(),
        route.request().postDataJSON() as unknown,
        { permissions: [record] },
      );
      return route.abort();
    },
    { times: 1 },
  );
  await form.getByRole('button', { name: '15 min' }).click();
  await expect(form).toContainText('nothing is recorded twice');
  await form.getByRole('button', { name: '15 min' }).dblclick();
  await expect(form).toHaveCount(0);
  await expect(main).toContainText('Total 0:15 h');

  // A bare number of two digits means minutes, of one digit hours.
  await main.getByRole('button', { name: /^SO-12.*Correct$/ }).click();
  await form.getByLabel('Duration').fill('8');
  await expect(form).toContainText('8:00 h');
  await form.getByLabel('Duration').fill('10');
  await expect(form).toContainText('10 min');
  // Four digits are a time without its colon, not 730 minutes.
  await form.getByLabel('Duration').fill('0730');
  await expect(form).toContainText('7:30 h');
  await form.getByLabel('Duration').fill('10');
  // Another tab corrects the same entry first: its time stays.
  const entry = work.entries()[0];
  work.handle(
    'POST',
    `/v1/workspace/working-time/${entry.id}/correct`,
    new URLSearchParams(),
    { minutes: 30 },
    { permissions: [record] },
  );
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form).toContainText('changed in the meantime');
  await form.getByRole('button', { name: 'Close' }).click();
  await expect(main).toContainText('Total 0:30 h');

  // Another tab went on with something else: this one stops nothing.
  await main.getByRole('button', { name: /^SO-12.*Record on/ }).click();
  await form.getByRole('button', { name: /^I am working on it/ }).click();
  const stop = main.getByRole('button', { name: 'Stop' });
  await expect(stop).toBeVisible();
  work.begin({ kind: 'other', label: 'Phone call' });
  await stop.click();
  await expect(page.getByText('Nothing was stopped')).toBeVisible();
  await expect(main).toContainText('Phone call');
});

test('fixture: work is dragged onto a day and kept as a favourite', async ({
  page,
  baseURL,
}) => {
  // A Wednesday: Monday is over, Friday is still to come.
  await page.clock.install({ time: new Date('2026-12-16T09:00:00Z') });
  const work = workingTime([order]);
  work.begin(order);
  await open(page, baseURL, [record], work);
  await page
    .getByRole('navigation', { name: 'Modules' })
    .getByRole('link', { name: 'Working time' })
    .click();
  const main = page.getByRole('main');
  const cards = main.getByRole('complementary', { name: 'Work' });
  const card = cards.getByRole('button', { name: /^SO-12.*Record on/ });
  const star = cards.getByRole('button', { name: 'Favourite: SO-00000012' });
  await star.click();
  await expect(star).toHaveAttribute('aria-pressed', 'true');
  await expect(
    cards.getByRole('heading', { name: 'Favourites' }),
  ).toBeVisible();

  const drag = async (from: Locator, day: RegExp) => {
    const start = await from.boundingBox();
    const end = await main.getByRole('button', { name: day }).boundingBox();
    if (!start || !end) throw new Error('Nothing to drag');
    await page.mouse.move(start.x + 20, start.y + 8);
    await page.mouse.down();
    await page.mouse.move(start.x + 40, start.y + 20, { steps: 3 });
    await page.mouse.move(end.x + 40, end.y + 90, { steps: 40 });
    await page.mouse.up();
  };
  await drag(card, /^Mon/);
  const box = page.getByRole('dialog');
  await expect(box).toContainText('Monday');
  await box.getByRole('button', { name: '4 h' }).click();
  await expect(box).toHaveCount(0);
  const block = main.getByRole('button', { name: /^SO-12.*Correct$/ });
  await expect(main.getByRole('button', { name: /^Mon.*4:00/ })).toBeVisible();

  // What is recorded moves to another day the same way, but not into the future.
  await drag(block, /^Tue/);
  await expect(main.getByRole('button', { name: /^Tue.*4:00/ })).toBeVisible();
  await drag(block, /^Fri/);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await expect(main.getByRole('button', { name: /^Tue.*4:00/ })).toBeVisible();

  // A day is typed with digits alone; what is left out is this month or year.
  await block.click();
  const day = box.getByLabel('Day', { exact: true });
  for (const [typed, meant] of [
    ['14', '2026-12-14'],
    ['1215', '2026-12-15'],
    ['261214', '2026-12-14'],
    ['20261215', '2026-12-15'],
  ]) {
    await day.fill(typed);
    await day.press('Tab');
    await expect(day).toHaveValue(meant);
  }
  // Tomorrow is not worked yet, as when dragging.
  await day.fill('2026-12-18');
  await box.getByRole('button', { name: 'Save' }).click();
  await expect(box).toContainText('Choose today or an earlier day.');
  await expect(day).toBeFocused();
  const duration = box.getByLabel('Duration');
  const lasted = await duration.inputValue();
  await duration.fill('long');
  await box.getByRole('button', { name: 'Save' }).click();
  await expect(duration).toBeFocused();
  await duration.fill(lasted);
  await day.fill('1331');
  await day.press('Tab');
  await expect(box).toContainText('Write the date as');
  await day.fill('2026-02-31');
  await day.press('Tab');
  await expect(box).toContainText('The calendar has no such day.');
  await page.keyboard.press('Escape');

  // On a phone: choose the day, tap the work.
  await page.setViewportSize({ width: 390, height: 844 });
  await main.getByRole('button', { name: /^Mon/ }).click();
  await card.click();
  await box.getByRole('button', { name: '2 h' }).click();
  await expect(main.getByRole('button', { name: /^Mon.*2:00/ })).toBeVisible();
  await star.click();
  await expect(cards.getByRole('heading', { name: 'Favourites' })).toHaveCount(
    0,
  );
});

test('fixture: the name of a customer finds the order', async ({
  page,
  baseURL,
}) => {
  const work = workingTime([
    { ...order, id: twoLineOrder.id, number: twoLineOrder.order_number },
  ]);
  const customer = twoLineOrder.customer;
  const grants = [record, 'master-data.partner.read', 'sales.order.read'];
  await openFixtureWorkspace(page, baseURL, grants, (route, url) => {
    if (url.pathname === '/v1/partners') {
      expect(url.searchParams.get('query')).toBe('atlas');
      return route.fulfill({
        json: {
          items: [{ ...scope, ...customer, roles: ['customer'] }],
          next_after: null,
        },
      });
    }
    if (url.pathname === '/v1/sales/order-directory/combined') {
      if (!url.searchParams.has('customer_id'))
        return route.fulfill({ json: { items: [], next_after: null } });
      expect(url.searchParams.get('customer_id')).toBe(customer.id);
      return route.fulfill({
        json: {
          items: [
            {
              kind: 'legacy',
              late: false,
              order_number: twoLineOrder.order_number,
              order: twoLineOrder,
            },
          ],
          next_after: null,
        },
      });
    }
    const answer = work.handle(
      route.request().method(),
      url.pathname,
      url.searchParams,
      route.request().postDataJSON() as unknown,
      { permissions: grants },
    );
    return answer
      ? route.fulfill({ status: answer.status, json: answer.json })
      : undefined;
  });
  const header = page.getByRole('banner');
  await header
    .getByRole('button', { name: 'What are you working on?' })
    .click();
  const box = page.getByRole('dialog', { name: 'Working time' });
  await box.getByLabel('What are you working on?').fill('atlas');
  // Typed fast, the name still means the customer's only order.
  await page.keyboard.press('Enter');
  await expect(header.getByRole('button', { name: /^Working on/ })).toHaveText(
    /SO-272/,
  );
});

test('fixture: an assembly built beforehand is found by its name like an order', async ({
  page,
  baseURL,
}) => {
  const motor = {
    id: '00000000-0000-4000-8000-000000094001',
    tenant: scope.tenant_id,
    organization: scope.organization_id,
    sku: 'BG-4002',
    name: 'Drive unit',
    revision: 1,
    management: { lifecycle: 'active', preferred: false },
  };
  const bought = {
    ...motor,
    id: '00000000-0000-4000-8000-000000094002',
    sku: 'PRT-9001',
    name: 'Drive belt',
  };
  const work = workingTime([
    { kind: 'assembly', id: motor.id, number: motor.sku, label: motor.name },
  ]);
  await open(
    page,
    baseURL,
    [record, 'master-data.article.read', 'manufacturing.assembly-order.read'],
    work,
  );
  await page.route('**/v1/articles:catalog', (route) =>
    route.fulfill({
      json: { items: [motor, bought], next_after: null, truncated: false },
    }),
  );
  await page.route('**/v1/manufacturing/assemblable-articles?*', (route) =>
    route.fulfill({
      json: {
        items: [
          { sku: motor.sku, assemblable: true, revisions: ['v1.0'] },
          { sku: bought.sku, assemblable: false, revisions: [] },
        ],
      },
    }),
  );
  const header = page.getByRole('banner');
  await header
    .getByRole('button', { name: 'What are you working on?' })
    .click();
  const box = page.getByRole('dialog', { name: 'Working time' });
  await box.getByLabel('What are you working on?').fill('drive');
  await expect(box).toContainText('Drive unit');
  // What the company buys is no work of its own.
  await expect(box).not.toContainText('Drive belt');
  await page.keyboard.press('Enter');
  await expect(
    header.getByRole('button', { name: /^Working on/ }),
  ).toContainText('BG-4002');
});

test('fixture: a time is recorded on a work step, and corrected to the whole order', async ({
  page,
  baseURL,
}) => {
  const plan = workloadScenario([{ ...order, customer: order.label }]);
  const work = workingTime([order], null, plan.jobs);
  work.book(order, 0, 60);
  await open(
    page,
    baseURL,
    [record, 'manufacturing.workload.read'],
    work,
    plan,
  );
  await page
    .getByRole('navigation', { name: 'Modules' })
    .getByRole('link', { name: 'Working time' })
    .click();
  const main = page.getByRole('main');
  await main
    .getByRole('button', { name: /^SO-12.*Record on/ })
    .first()
    .click();
  const box = page.getByRole('dialog');
  await box.getByLabel(/^Work step/).selectOption('Turning');
  await box.getByRole('button', { name: '2 h', exact: true }).click();
  await expect(main).toContainText('Total 3:00 h');
  const booked = main.getByRole('button', {
    name: /Turning.*2:00 h.*Correct$/,
  });
  await booked.click();
  await expect(box.getByLabel(/^Work step/)).toHaveValue(
    plan.jobs()[0].steps[0].id,
  );
  await box.getByLabel(/^Work step/).selectOption('The whole order');
  await box.getByRole('button', { name: 'Save' }).click();
  await expect(box).toHaveCount(0);
  await expect(booked).toHaveCount(0);
  await expect(main).toContainText('Total 3:00 h');
});
