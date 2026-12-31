import { expect, Page, test } from '@playwright/test';
import { encodeBuild } from '../src/app/core/share-codec';
import { readShareToken } from '../src/app/core/share-path';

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

test('the target of a link is edited in another tab and offered back in the first', async ({ page, context }) => {
  // With its job bonuses, as every build the app writes has them.
  const target = {
    class: 11, rosMode: 1, level: 170, jobLevel: 60, vit: 120, shield: 2153, passiveSkillMap: { 'Auto Guard': 10 },
    jobStr: 7, jobAgi: 3, jobVit: 7, jobInt: 10, jobDex: 7, jobLuk: 3,
  };
  const own = { class: 11, rosMode: 1, level: 170, jobLevel: 60, str: 120, weapon: 1418 };
  await page.goto(`/#/?b=${encodeBuild(own, null, undefined, { opponent: target, opponentName: 'Tanque' })}`);
  await ready(page);
  const card = page.locator('app-battle-monster-card');
  await expect(card.locator('.np-name')).toHaveText('Tanque (do link)');
  const hp = await card.locator('.hud-hp-line').innerText();
  const pencil = page.getByRole('link', { name: 'Editar o alvo Tanque (do link) em outra aba' });
  await pencil.hover();
  await expect(page.getByRole('tooltip')).toContainText('Abre a build do alvo em outra aba');

  // The dev server answers a share path with the app but not its files, so the link is read
  // in its query form, which the app takes as the same thing.
  const token = readShareToken(await pencil.getAttribute('href'));
  const popup = context.waitForEvent('page');
  await pencil.click();
  await (await popup).close();
  const editor = await context.newPage();
  await editor.goto(`/#/?b=${token}`);
  await ready(editor);
  await expect(editor.locator('app-battle-monster-card')).toHaveCount(0);
  await editor.getByRole('button', { name: 'Salvar', exact: true }).first().click();
  const dialog = editor.getByRole('dialog');
  await dialog.getByRole('textbox').fill('Tanque novo');
  await dialog.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect.poll(() => stored(editor, 'ro-saves')).toContain('Tanque novo');

  await page.bringToFront();
  await expect(card.locator('.np-name')).toHaveText('Tanque (do link)');
  await page.locator('#pvpTargetHud').click();
  await page.getByRole('option', { name: 'Tanque novo', exact: true }).click();
  await expect(card.locator('.np-name')).toHaveText('Tanque novo');
  await expect(card.locator('.hud-hp-line')).toHaveText(hp);

  // The editor autosaved the target's build; this tab's own is what a refresh finds here.
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.reload();
  await ready(page);
  await expect(card.locator('.np-name')).toHaveText('Tanque novo');
  expect(JSON.parse((await stored(page, 'ro-set-ros'))!)).toMatchObject({ str: 120, weapon: 1418 });
});

test('a link opened in a tab that already has the simulator opens, in the mode of its build', async ({ page, context }) => {
  const build = { class: 11, rosMode: 1, level: 170, jobLevel: 60, str: 120, weapon: 1418 };
  const ros = `/#/?b=${encodeBuild(build, null, undefined, { opponent: build, opponentName: 'Tanque' })}`;
  await boot(page);
  // Only the fragment changes here, which the browser does not load anything for.
  await page.goto(ros);
  await expect(dock(page)).toBeVisible({ timeout: 30_000 });
  await ready(page);
  await expect(page.locator('app-battle-monster-card .np-name')).toHaveText('Tanque (do link)');
  await page.goto(`/#/?b=${encodeBuild({ class: 11, level: 200, jobLevel: 50, str: 99, weapon: 1418 })}`);
  await expect(dock(page)).toHaveCount(0, { timeout: 30_000 });
  await ready(page);
  expect(JSON.parse((await stored(page, 'ro-set'))!).str).toBe(99);
  expect(JSON.parse((await stored(page, 'ro-set-ros'))!).str).toBe(120);

  // The same link in another tab leaves this one in its own mode.
  const other = await context.newPage();
  await other.goto(ros);
  await ready(other);
  await expect(dock(other)).toBeVisible();
  await page.bringToFront();
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.reload();
  await ready(page);
  await expect(dock(page)).toHaveCount(0);
});

test('a long target name stays on one line beside its pencil, and is whole on hover', async ({ page }) => {
  const name = 'Tanque Guardião Real com Escudo Compressor e todas as reduções';
  const build = { class: 11, rosMode: 1, level: 170, jobLevel: 60, str: 120, weapon: 1418 };
  await page.goto(`/#/?b=${encodeBuild(build, null, undefined, { opponent: build, opponentName: name })}`);
  await ready(page);
  const card = page.locator('app-battle-monster-card');
  const [text, pencil] = [card.locator('.np-name-text'), card.locator('.np-edit')];
  for (const width of [1920, 1366, 820, 390]) {
    await page.setViewportSize({ width, height: 900 });
    // On a narrow screen the battle stands behind a tab of its own.
    const pane = page.locator('.calc-panes__tab--result');
    if (await pane.isVisible()) await pane.click();
    await expect(text).toBeVisible();
    await expect(text).toHaveCSS('text-overflow', 'ellipsis');
    const [textBox, pencilBox, cardBox] = [await text.boundingBox(), await pencil.boundingBox(), await card.boundingBox()];
    expect(textBox!.height, String(width)).toBeLessThan(30);
    expect(Math.abs(textBox!.y + textBox!.height / 2 - pencilBox!.y - pencilBox!.height / 2), String(width)).toBeLessThan(3);
    expect(pencilBox!.x, String(width)).toBeGreaterThanOrEqual(textBox!.x + textBox!.width);
    expect(pencilBox!.x + pencilBox!.width, String(width)).toBeLessThanOrEqual(cardBox!.x + cardBox!.width);
  }
  expect(await text.evaluate((node) => node.scrollWidth > node.clientWidth)).toBe(true);
  await page.setViewportSize({ width: 1366, height: 900 });
  await text.hover();
  await expect(page.getByRole('tooltip')).toHaveText(`${name} (do link)`);
});

test('a tournament build is priced, kept, shared and leaves the normal build alone', async ({ page, browser }) => {
  await boot(page);
  const className = await page.locator('.char_class').innerText();
  const normal = await stored(page, 'ro-set');

  await enterRos(page);
  await expect(page.getByRole('button', { name: 'Batalha', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'WOE', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'PVP ROS', exact: true })).toBeVisible();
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
  // What the tree gave is the level the bonus is paid at, and it is not picked twice.
  await page.getByRole('button', { name: 'Habilidades', exact: true }).click();
  const passives = page.locator('.calc-panel-section', { hasText: 'Aprenda para ganhar bônus' });
  await expect(passives.locator('.skill-control-row')).toHaveText([/Golpe Fulminante.*Nv 9/s]);
  await expect(passives.getByRole('combobox')).toBeDisabled();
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

test('the cart counts gear by itself, takes supplies up to their limits and says how far over the budget it is', async ({ page }) => {
  await boot(page);
  await enterRos(page);
  await equip(page, 'Arma', 'Gungnir [2]');
  await dock(page).getByRole('button', { name: /Carrinho/ }).click();
  const cart = page.getByRole('dialog', { name: 'Carrinho do RO Stars' });

  await expect(cart).toContainText('Gungnir [2]');
  await expect(cart.getByRole('spinbutton')).toHaveCount(0);

  // The whole line opens the description, its price as much as its name.
  const line = cart.locator('.ros-line', { hasText: 'Gungnir' });
  const description = page.locator('.item_desc_tooltip');
  for (const part of ['.ros-line__icon', '.ros-line__subtotal']) {
    await line.locator(part).hover();
    await expect(description).toContainText('Gungnir');
    await page.mouse.move(2, 2);
    await expect(description).toHaveCount(0);
  }

  // The lines scroll out to the edge of the dialog, and are padded inside it.
  const room = await cart.locator('.ros-cart__list').evaluate((list) => {
    const edge = list.getBoundingClientRect().right;
    return { outside: list.closest('.ui-dialog')!.getBoundingClientRect().right - edge,
      inside: edge - list.querySelector('.ros-line__subtotal')!.getBoundingClientRect().right };
  });
  expect(room.outside).toBeLessThanOrEqual(1);
  expect(room.inside).toBeGreaterThan(15);
  await cart.locator('#ros-add-item').click();
  await page.locator('.ui-dropdown-filter').fill('Gungnir');
  await expect(page.locator('.ros-option')).toHaveCount(0);

  // Two searches in a row without leaving the keyboard.
  await page.locator('.ui-dropdown-filter').fill('');
  await page.keyboard.type('Luxanima');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Emperium');
  await expect(page.locator('.ui-dropdown-filter')).toHaveValue('Emperium');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Space');
  await expect(cart.getByRole('spinbutton')).toHaveCount(2);
  await page.keyboard.press('Escape');

  await cart.getByRole('spinbutton', { name: /Luxanima/ }).fill('50');
  await page.keyboard.press('Tab');
  await expect(cart.getByRole('spinbutton', { name: /Luxanima/ })).toHaveValue('2');

  await cart.getByRole('spinbutton', { name: /Emperium/ }).fill('999');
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
  // Only the skills scroll: the tabs, the picked skill and the buttons stay where they are.
  await tree.getByRole('button', { name: /^2ª classe/ }).tap();
  await tree.locator('.ros-skill__pick').first().tap();
  const fixed = [tree.locator('.ros-tree__head'), tree.locator('.ros-panel'), tree.getByRole('button', { name: 'Concluir', exact: true })];
  const places = () => Promise.all(fixed.map((part) => part.boundingBox()));
  const before = await places();
  const scrolled = await tree.locator('.ros-grid').evaluate((grid) => { grid.scrollTop = grid.scrollHeight; return grid.scrollTop; });
  expect(scrolled).toBeGreaterThan(0);
  expect(await tree.locator('.ui-dialog-content').evaluate((content) => content.scrollHeight - content.clientHeight)).toBeLessThanOrEqual(1);
  expect(await places()).toEqual(before);
  await tree.getByRole('button', { name: 'Concluir', exact: true }).tap();
  await expect(dock(page)).toContainText('10/177');
  // Provocar gives no bonus of its own, which leaves that section with nothing under its heading.
  await page.locator('.calc-panes__tab--result').tap();
  await page.getByRole('button', { name: 'Habilidades', exact: true }).tap();
  await expect(page.locator('.skill-panel')).toBeVisible();
  await expect(page.getByText('Aprenda para ganhar bônus')).toBeHidden();
  await context.close();
});
