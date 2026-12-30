import { expect, Page, test } from '@playwright/test';

/**
 * RO Stars mode, end to end: the tournament build is priced, refined, given a skill tree,
 * reloaded and shared, and the reader's own build is where it was when the mode goes off.
 * The rules themselves are covered beside `src/app/ros`; this is what only a browser answers.
 */
async function ready(page: Page) {
  await expect(page.locator('#ro-splash')).toHaveCount(0, { timeout: 40_000 });
  await page.getByRole('button', { name: 'Importar', exact: true }).waitFor();
}

async function boot(page: Page) {
  await page.goto('/');
  await ready(page);
}

const modeButton = (page: Page) => page.getByRole('button', { name: 'Modo ROS', exact: true });
const dock = (page: Page) => page.locator('.ros-dock');

async function enterRos(page: Page) {
  await modeButton(page).click();
  await expect(dock(page)).toBeVisible({ timeout: 30_000 });
  await expect(modeButton(page)).toHaveAttribute('aria-pressed', 'true');
}

/** Equip through the slot's own chip, the way a reader does. */
async function equip(page: Page, chip: string, name: string) {
  await page.locator('app-equipment-slot-card').getByRole('button', { name: chip, exact: true }).first().click();
  const row = page.locator('.picker__row').filter({ hasText: name }).first();
  await expect(row.locator('.picker__price')).toBeVisible();
  await row.click();
}

const stored = (page: Page, key: string) => page.evaluate((name) => localStorage.getItem(name), key);

test('a tournament build is priced, kept, shared and leaves the normal build alone', async ({ page, browser }) => {
  await boot(page);
  const className = await page.locator('.char_class').innerText();
  const normal = await stored(page, 'ro-set');

  await enterRos(page);
  await expect(page.getByRole('button', { name: 'Batalha', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'WOE', exact: true })).toHaveCount(0);
  await expect(dock(page)).toContainText('Restam 20.000.000 z');

  await equip(page, 'Arma', 'Gungnir [2]');
  await expect(dock(page).locator('.ros-dock__total')).toHaveText('90.000 z');
  const weapon = page.locator('app-equipment-slot-card').first();
  await weapon.getByText('+ 0', { exact: true }).click();
  await page.locator('.picker__row').last().click();
  await expect(weapon).toContainText('+ 4');
  await expect(dock(page).locator('.ros-dock__total')).toHaveText('110.000 z');

  await dock(page).getByRole('button', { name: /Árvore de habilidades/ }).click();
  const tree = page.getByRole('dialog', { name: /Árvore de habilidades/ });
  const bash = tree.getByRole('button', { name: /^Golpe Fulminante, nível/ });
  await bash.click({ modifiers: ['Shift'] });
  await expect(bash).toHaveAccessibleName('Golpe Fulminante, nível 10 de 10');
  await bash.click({ button: 'right' });
  await expect(bash).toHaveAccessibleName('Golpe Fulminante, nível 9 de 10');
  // The tab already open stays open when it is pressed again.
  await tree.getByRole('button', { name: /^1ª classe/ }).click();
  await expect(bash).toBeVisible();
  // The third class opens after 118 points.
  await tree.getByRole('button', { name: /^3ª classe/ }).click();
  await expect(tree).toContainText('Pontos que faltam nas abas anteriores: 109.');
  await tree.getByRole('button', { name: 'Concluir', exact: true }).click();
  await expect(dock(page)).toContainText('9/177');
  expect(await stored(page, 'ro-set')).toBe(normal);

  await page.reload();
  await ready(page);
  await expect(dock(page)).toContainText('110.000 z');
  await expect(dock(page)).toContainText('9/177');

  // No shortener: the dialog falls back to the whole link, and the test calls no live service.
  await page.route('https://short.latam-tools.com.br/**', (route) => route.abort());
  await page.getByRole('button', { name: 'Link', exact: true }).click();
  const shared = page.getByRole('dialog', { name: 'Compartilhar simulação' }).locator('input').first();
  await expect(shared).toHaveValue(/\/s\//);
  const link = await shared.inputValue();
  await page.keyboard.press('Escape');

  // Somebody else opens it: it lands in the mode, and their own build stays put.
  const visitor = await browser.newContext({ storageState: { cookies: [], origins: [{
    origin: new URL(page.url()).origin, localStorage: [{ name: 'ro-locale', value: 'pt-BR' }, { name: 'ro-set', value: normal! }] }] } });
  const other = await visitor.newPage();
  // The dev server answers a token in the query; the published site also takes it as a path.
  const token = /\/s\/([^/]+)/.exec(link)![1];
  await other.goto(`${new URL(page.url()).origin}/#/?b=${token}`);
  await ready(other);
  await expect(dock(other)).toContainText('110.000 z');
  await expect(dock(other)).toContainText('9/177');
  expect(await stored(other, 'ro-set')).toBe(normal);
  await visitor.close();

  await modeButton(page).click();
  await expect(dock(page)).toHaveCount(0);
  await expect(page.locator('.char_class')).toHaveText(className);
  expect(JSON.parse((await stored(page, 'ro-set'))!).weapon).toBe(JSON.parse(normal!).weapon);
  await expect(page.getByRole('button', { name: 'Batalha', exact: true })).toBeVisible();
});

test('the cart takes spare gear, keeps to purchase limits and says how far over the budget it is', async ({ page }) => {
  await boot(page);
  await enterRos(page);
  await dock(page).getByRole('button', { name: /Carrinho/ }).click();
  const cart = page.getByRole('dialog', { name: 'Carrinho do RO Stars' });
  const add = async (name: string, refine?: string) => {
    await cart.locator('#ros-add-item').click();
    await page.locator('.ui-dropdown-filter').fill(name);
    await page.locator('.ros-option').filter({ hasText: name }).first().click();
    if (refine) {
      await cart.getByRole('combobox', { name: 'Refino' }).click();
      await page.getByRole('option', { name: refine, exact: true }).click();
    }
    await cart.getByRole('button', { name: 'Adicionar', exact: true }).click();
  };

  await add('Gungnir', '+3');
  await expect(cart).toContainText('3× Oridecon');
  await expect(dock(page).locator('.ros-dock__total')).toHaveText('105.000 z');

  await add('Luxanima');
  await cart.getByRole('spinbutton', { name: /Luxanima/ }).fill('50');
  await page.keyboard.press('Tab');
  await expect(cart.getByRole('spinbutton', { name: /Luxanima/ })).toHaveValue('2');

  await cart.getByRole('spinbutton', { name: /Gungnir/ }).fill('300');
  await page.keyboard.press('Tab');
  await expect(cart.locator('.ros-money--over')).toContainText(/z acima do limite/);
});

test('a phone keeps the total in sight and builds the tree by touch', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'pt-BR',
    storageState: { cookies: [], origins: [{ origin: new URL(baseURL!).origin, localStorage: [{ name: 'ro-locale', value: 'pt-BR' }] }] } });
  const page = await context.newPage();
  await page.goto(baseURL!);
  await ready(page);
  await page.locator('.topbar-ros').tap();
  await expect(dock(page)).toBeInViewport({ timeout: 30_000 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

  await dock(page).locator('.ros-dock__tree').tap();
  const tree = page.getByRole('dialog', { name: /Árvore de habilidades/ });
  await tree.getByRole('button', { name: /^Provocar, nível/ }).tap();
  await tree.getByRole('button', { name: /^Provocar.*máximo/i }).tap();
  await expect(tree.getByRole('button', { name: 'Provocar, nível 10 de 10' })).toBeVisible();
  await tree.getByRole('button', { name: 'Concluir', exact: true }).tap();
  await expect(dock(page)).toContainText('10/177');
  await context.close();
});
