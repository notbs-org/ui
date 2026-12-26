import { expect, test } from '@playwright/test';
import { openFixtureWorkspace } from './support/fixture';

// Manufacturing leaves the menu only when somebody switched own assembly off.
// A company that never chose must reach the page of its first bill of
// materials, or it could never release one.
for (const { name, settings, shown } of [
  {
    // Manufacturing reports the same for no BOM at all and for drafts only.
    name: 'a fresh company, or one with BOM drafts only, sees Manufacturing',
    settings: { revision: 0, assembly: false, released_boms: false },
    shown: true,
  },
  {
    name: 'a company with a released BOM sees it with assembly switched off',
    settings: { revision: 1, assembly: false, released_boms: true },
    shown: true,
  },
  {
    name: 'a company that switched assembly off without BOMs does not see it until it switches it on again',
    settings: { revision: 1, assembly: false, released_boms: false },
    shown: false,
  },
])
  test(`fixture: ${name}`, async ({ page, baseURL }) => {
    let current = settings;
    let refuse = false;
    await openFixtureWorkspace(
      page,
      baseURL,
      [
        'manufacturing.plan.read',
        'manufacturing.settings.write',
        'manufacturing.assembly-order.read',
      ],
      (route, url) => {
        if (url.pathname !== '/v1/manufacturing/settings') return undefined;
        if (route.request().method() === 'PUT') {
          if (refuse) return route.fulfill({ status: 503 });
          const put = route.request().postDataJSON() as {
            expected_revision: number;
            assembly: boolean;
          };
          expect(put.expected_revision).toBe(current.revision);
          current = {
            ...current,
            assembly: put.assembly,
            revision: current.revision + 1,
          };
        }
        return route.fulfill({ json: current });
      },
    );
    const menu = page.getByRole('navigation', { name: 'Modules' });
    const entry = menu.getByRole('link', { name: 'Manufacturing' });
    // The switch stays reachable either way.
    await menu
      .getByRole('link', { name: 'Administration', exact: true })
      .click();
    await menu.getByRole('link', { name: 'Companies', exact: true }).click();
    // Until somebody decides, Manufacturing is on like its menu entry.
    const own = page.getByRole('checkbox', { name: /^Manufacturing/ });
    await expect(own).toBeChecked({ checked: !settings.revision });
    await expect(entry).toHaveCount(shown ? 1 : 0);
    if (settings.released_boms) {
      await expect(page.getByRole('main')).toContainText('still released');
      return;
    }
    if (!settings.revision) {
      // An answer that fails puts the choice back.
      refuse = true;
      await own.click();
      await expect(page.getByRole('main')).toContainText('Not saved');
      await expect(own).toBeChecked();
      refuse = false;
      await own.click();
      await expect(own).not.toBeChecked();
      await expect(entry).toHaveCount(0);
    }
    await own.click();
    await expect(own).toBeChecked();
    await expect(entry).toHaveCount(1);
    await own.click();
    await expect(entry).toHaveCount(0);
  });

test('fixture: a company without a warehouse has none in the menu', async ({
  page,
  baseURL,
}) => {
  let functions = {
    revision: 1,
    warehouse: true,
    working_time: false,
    bank_statement: false,
    works_alone: false,
  };
  await openFixtureWorkspace(
    page,
    baseURL,
    ['registry.functions.manage', 'inventory.warehouse.read'],
    (route, url) => {
      if (url.pathname !== '/v1/registry/functions') return undefined;
      if (route.request().method() === 'PUT') {
        const { expected_revision, ...wanted } = route
          .request()
          .postDataJSON() as typeof functions & { expected_revision: number };
        expect(expected_revision).toBe(functions.revision);
        functions = { ...wanted, revision: functions.revision + 1 };
      }
      return route.fulfill({ json: functions });
    },
  );
  const menu = page.getByRole('navigation', { name: 'Modules' });
  const entry = menu.getByRole('link', { name: 'Warehouses', exact: true });
  await menu.getByRole('link', { name: 'Administration', exact: true }).click();
  await menu.getByRole('link', { name: 'Companies', exact: true }).click();
  const warehouse = page.getByRole('checkbox', { name: /^Warehouse/ });
  await expect(warehouse).toBeChecked();
  await expect(entry).toHaveCount(1);
  await warehouse.click();
  await expect(page.getByRole('main')).toContainText('Saved.');
  await expect(warehouse).not.toBeChecked();
  await expect(entry).toHaveCount(0);
});
