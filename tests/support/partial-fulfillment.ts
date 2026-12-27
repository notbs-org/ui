import { expect, type Page } from '@playwright/test';

export function fulfillmentRow(page: Page, sku: string) {
  return page.getByRole('row').filter({
    has: page.getByRole('button', { name: `${sku} / A`, exact: true }),
  });
}

export async function assertPosition(
  page: Page,
  sku: string,
  quantities: number[],
) {
  await expect(fulfillmentRow(page, sku).getByRole('cell')).toHaveText(
    quantities.map((value) => `${value} EA`),
  );
}

export async function allocateInitial(
  page: Page,
  sku: string,
  warehouse: string,
) {
  await fulfillmentRow(page, sku).getByRole('button').click();
  await page
    .getByRole('button', { name: 'Choose a warehouse for this line' })
    .click();
  const picker = page.getByLabel('Choose an active warehouse');
  const label = `${warehouse} · ${warehouse === 'SHIPPING' ? 'Shipping warehouse' : warehouse}`;
  for (let attempt = 0; attempt < 20; attempt++) {
    await expect(picker).toBeVisible();
    if (await picker.getByRole('option', { name: label, exact: true }).count())
      break;
    await page.getByRole('button', { name: 'Next page', exact: true }).click();
  }
  await picker.selectOption({ label });
  await page
    .getByRole('button', { name: 'Review warehouse allocation' })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Review warehouse allocation' }),
  ).toBeFocused();
  await page.getByRole('button', { name: 'Allocate available stock' }).click();
}

export async function reviewDispatch(page: Page, quantity: string) {
  await expect(page.getByLabel('Pieces to deliver')).toHaveValue(quantity);
  await page
    .getByRole('button', { name: 'Review delivery', exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: 'Review delivery', exact: true }),
  ).toBeFocused();
}

export async function replenish(page: Page, source: string) {
  const orderUrl = page.url();
  await page
    .getByRole('button', { name: 'Receive stock from another warehouse' })
    .click();
  const picker = page.getByLabel('Source warehouse');
  const label = `${source} · ${source === 'SOURCE' ? 'Replenishment warehouse' : source}`;
  for (let attempt = 0; attempt < 20; attempt++) {
    await expect(picker).toBeVisible();
    if (await picker.getByRole('option', { name: label, exact: true }).count())
      break;
    await page.getByRole('button', { name: 'Next page', exact: true }).click();
  }
  await picker.selectOption({ label });
  await page
    .getByLabel('Source bin')
    .selectOption({ label: source === 'SOURCE' ? 'A · Bin A' : 'A · A' });
  await page
    .getByRole('combobox', { name: /^Receiving bin/ })
    .selectOption({ label: source === 'SOURCE' ? 'A · Bin A' : 'A · A' });
  await expect(page.getByLabel('Pieces to receive')).toHaveValue('4');
  await page.getByRole('button', { name: 'Review internal receipt' }).click();
  await expect(
    page.getByRole('heading', { name: 'Review internal receipt' }),
  ).toBeFocused();
  await page.getByRole('button', { name: 'Post reviewed transfer' }).click();
  await expect(
    page.getByRole('heading', { name: 'Inventory receipt recorded · 4 EA' }),
  ).toBeVisible();
  await page
    .getByRole('region', { name: 'Receive stock from another warehouse' })
    .getByRole('link', { name: /^Inventory transfer journal entry/ })
    .click();
  const receipt = page.getByRole('region', {
    name: 'Inventory transfer journal entry: NM-1000',
  });
  await expect(receipt).toContainText('Inventory receipt recorded · 4 EA');
  await expect(receipt.getByRole('heading', { level: 2 })).toBeFocused();
  await receipt.getByRole('link', { name: 'Customer order' }).click();
  await expect(page).toHaveURL(orderUrl);
  await page.getByRole('button', { name: 'Return to this order line' }).click();
  await assertPosition(page, 'NM-1000', [10, 0, 6, 4, 4]);
  await page
    .getByRole('button', { name: 'Review allocation of backorder' })
    .click();
  await page.getByRole('button', { name: 'Allocate to backorder' }).click();
  await assertPosition(page, 'NM-1000', [10, 4, 6, 4, 0]);
}
