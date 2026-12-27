import { expect, type Page } from '@playwright/test';

export function kanbanActions(page: Page) {
  const main = page.getByRole('main');
  const action = (name: string) =>
    main.getByRole('button', { name, exact: true });
  return { main, action };
}

export async function reviewKanbanSetup(
  page: Page,
  sku: string,
  source: { warehouse: string; bin: string },
  destination: { warehouse: string; bin: string },
) {
  const { main, action } = kanbanActions(page);
  await main
    .getByRole('link', { name: 'Set up a replenishment point' })
    .click();
  await main.getByLabel('Article number').fill(sku);
  await main.getByLabel('Material revision').fill('A');
  await main.getByLabel('Container size').fill('1000');
  await main
    .getByLabel('Source warehouse')
    .selectOption({ label: source.warehouse });
  await main
    .getByLabel('Destination warehouse')
    .selectOption({ label: destination.warehouse });
  // Each warehouse has one bin: it is taken without asking.
  for (const { bin } of [source, destination])
    await expect(main.getByText(`/ ${bin}`)).toBeVisible();
  await action('Review point settings').press('Enter');
}
