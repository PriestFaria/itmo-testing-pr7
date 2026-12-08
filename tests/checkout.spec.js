const { randomUUID } = require('node:crypto');
const { test, expect } = require('@playwright/test');

const product = 'Apple Juice (1000ml)';
const fullName = 'Demo Buyer';
const city = 'Springfield';

function cents(text) {
  return Math.round(Number(text.match(/\d+(?:\.\d+)?(?=\s*¤)/)[0]) * 100);
}

test.beforeEach(async ({ page }) => {
  const email = 'checkout-' + randomUUID() + '@example.test';
  const password = 'DemoCheckout123';

  await test.step('Создать демонстрационный аккаунт и войти', async () => {
    await page.goto('/#/register');
    await page.getByRole('button', { name: 'Close Welcome Banner' }).click();
    await page.getByRole('button', { name: 'dismiss cookie message' }).click();
    await page.locator('#emailControl').fill(email);
    await page.locator('#passwordControl').fill(password);
    await page.locator('#repeatPasswordControl').fill(password);
    await page.getByRole('combobox').click();
    await page.getByRole('option').first().click();
    await page.locator('#securityAnswerControl').fill('Demo answer');
    await page.locator('#registerButton').click();
    await expect(page).toHaveURL(/#\/login$/);
    await page.getByLabel('Text field for the login email').fill(email);
    await page.getByLabel('Text field for the login password').fill(password);
    await page.getByRole('button', { name: 'Login', exact: true }).click();

    await expect(page).toHaveURL(/#\/search$/);
  });
});

async function openBasketWithProduct(page, reviewProduct = false) {
  const card = page.locator('mat-card').filter({ hasText: product });
  if (reviewProduct) {
    await test.step('Открыть карточку и сверить название, изображение и цену', async () => {
      const catalogPrice = await card.locator('.price').innerText();
      await card.getByRole('button', { name: /more information about the product/i }).click();
      const details = page.getByRole('dialog');
      await expect(details.getByRole('heading', { name: product, exact: true })).toBeVisible();
      await expect(details.getByRole('img', { name: product })).toBeVisible();
      await expect(details.locator('.item-price')).toHaveText(catalogPrice);
      await details.getByRole('button', { name: 'Close Dialog' }).click();
    });
  }
  await card.getByRole('button', { name: /add to basket/i }).click();
  await page.getByRole('button', { name: 'Show the shopping cart' }).click();
  await expect(page).toHaveURL(/#\/basket$/);
  await expect(basketRow(page)).toBeVisible();
}

function basketRow(page) {
  return page.locator('app-purchase-basket mat-row').filter({ hasText: product });
}

async function openNewAddress(page) {
  await page.locator('#checkoutButton').click();
  await expect(page).toHaveURL(/#\/address\/select$/);
  await page.getByRole('button', { name: 'Add a new address' }).click();
  await expect(page).toHaveURL(/#\/address\/create/);
  for (const [placeholder, value] of [
    ['Please provide a name.', fullName],
    ['Please provide a country.', 'United States'],
    ['Please provide a mobile number.', '2025550142'],
    ['Please provide a ZIP code.', '12345'],
    ['Please provide an address.', '100 Demo Street']
  ]) {
    await page.getByPlaceholder(placeholder).fill(value);
  }
}

async function saveAddress(page) {
  await page.getByPlaceholder('Please provide a city.').fill(city);
  await page.locator('#submitButton').click();
  await expect(page).toHaveURL(/#\/address\/select$/);
  const address = page.getByRole('row').filter({ hasText: fullName });
  await expect(address).toContainText(city);
  return address;
}

test('ORD-01 Товар, количество и сумма в корзине', async ({ page }) => {
  await openBasketWithProduct(page, true);
  const row = basketRow(page);
  const quantity = row.locator('.mat-column-quantity > span.cell-initial-font');
  await expect(quantity).toHaveText('1');
  const unitPrice = cents(await row.locator('.mat-column-price').innerText());
  expect(unitPrice).toBeGreaterThan(0);
  await expect.poll(async () => cents(await page.locator('#price').innerText())).toBe(unitPrice);
  await row.getByRole('button').filter({ has: page.locator('.fa-plus-square') }).click();
  await expect(quantity).toHaveText('2');
  await expect.poll(async () => cents(await page.locator('#price').innerText())).toBe(unitPrice * 2);
});

test('ORD-02 Обязательный город и сохранение адреса', async ({ page }) => {
  await openBasketWithProduct(page);
  await openNewAddress(page);
  const input = page.getByPlaceholder('Please provide a city.');
  await input.focus();
  await input.blur();
  await expect(page.locator('mat-error')).toHaveText('Please provide a city.');
  await expect(page.locator('#submitButton')).toBeDisabled();
  await saveAddress(page);
});

test('ORD-03 Доставка, итог и подтверждение заказа', async ({ page }) => {
  await openBasketWithProduct(page);
  const unitPrice = cents(await basketRow(page).locator('.mat-column-price').innerText());
  await openNewAddress(page);
  const address = await saveAddress(page);
  await address.getByRole('radio').check();
  await page.getByRole('button', { name: 'Proceed to payment selection' }).click();

  await expect(page).toHaveURL(/#\/delivery-method$/);
  await expect(page.getByText(fullName, { exact: true })).toBeVisible();
  const next = page.getByRole('button', { name: 'Proceed to delivery method selection' });
  await expect(next).toBeDisabled();
  const standard = page.locator('mat-row').filter({ hasText: 'Standard Delivery' });
  await standard.getByRole('radio').check();
  const delivery = cents(await standard.innerText());
  await next.click();

  await expect(page).toHaveURL(/#\/payment\/shop$/);
  await page.getByRole('button', { name: /add new card/i }).click();
  await page.getByLabel('Name', { exact: true }).fill(fullName);
  await page.getByLabel('Card Number', { exact: true }).fill('4242424242424242');
  await page.getByLabel('Expiry Month').selectOption('12');
  await page.getByLabel('Expiry Year').selectOption({ index: 2 });
  await page.locator('#submitButton').click();
  await page.getByRole('row').filter({ hasText: fullName }).getByRole('radio').check();
  await page.getByRole('button', { name: 'Proceed to review' }).click();

  await expect(page).toHaveURL(/#\/order-summary$/);
  await expect(page.getByText(fullName, { exact: true })).toBeVisible();
  await expect(basketRow(page)).toBeVisible();
  const amounts = page.locator('table tr .price');
  await expect(amounts).toHaveCount(4);
  await expect.poll(async () => (await amounts.allInnerTexts()).map(cents))
    .toEqual([unitPrice, delivery, 0, unitPrice + delivery]);

  await page.getByRole('button', { name: 'Complete your purchase' }).click();
  await expect(page).toHaveURL(/#\/order-completion\/[^/?#]+$/);
  await expect(page.getByRole('heading', { name: 'Thank you for your purchase!' })).toBeVisible();
  await expect(page.locator('mat-row').filter({ hasText: product })).toBeVisible();
});
