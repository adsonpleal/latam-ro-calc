/**
 * The Criação panel in the running app — card uEik1SuGqvMlFbPEiPHH.
 *
 * `crafting.spec.ts` pins the arithmetic and `crafting-hud-ui.spec.ts` pins the markup; what
 * neither can see is whether the tab actually appears, whether the figures reach the screen,
 * and whether a price typed into Configurações is still there after a reload — which is the
 * one thing Adson asked for in so many words ("os valores dos preços devem ficar salvos para
 * próximas sessões").
 *
 * The money is pinned on Trabalhar Ferro rather than on Preparar Poção: its chance is a flat
 * figure per learned level and reads no attribute at all, so every number below follows from
 * the two prices the test types and nothing else. The brewing side is checked for the shape
 * of its answer — a range, and the formula behind it — and for its arithmetic in the unit
 * spec, where the attributes are given rather than totalled by the engine.
 */
import { expect, Page, test } from '@playwright/test';

/** A Criador, the Alquimista line's third class — Ferreiro and Alquimista are not classes here. */
const ALCHEMIST = { class: 4019, level: 250, jobLevel: 70, dex: 90, luk: 90, int: 80 };
/** A Mestre-Ferreiro, for the ore half of the panel. */
const BLACKSMITH = { class: 4011, level: 250, jobLevel: 70 };
/** A Biólogo: the 3rd class, where the two skills that yield a batch open. */
const BIOCHEMIST = { class: 4259, level: 250, jobLevel: 50, dex: 110, luk: 90, int: 110 };

async function boot(page: Page, set: Record<string, unknown>, crafting?: unknown) {
  await page.addInitScript(([seed, plan]) => {
    localStorage.setItem('ro-set', JSON.stringify(seed));
    localStorage.setItem('ro-right-accordion-active', '[]');
    if (plan) localStorage.setItem('ro-crafting', JSON.stringify(plan));
  }, [set, crafting] as const);
  await page.goto('/');
  await expect(page.locator('#ro-splash')).toHaveCount(0, { timeout: 40000 });
  if ((page.viewportSize()?.width ?? 1920) < 1120) {
    await page.getByRole('button', { name: 'Resultado', exact: true }).click();
  }
}

async function openCrafting(page: Page) {
  await page.getByRole('button', { name: 'Criação', exact: true }).click();
  return page.getByRole('region', { name: 'Criação', exact: true });
}

test('a flat-chance craft shows the whole money chain, failures included', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  // 1 Minério de Ferro at 300 plus the Mini-Fornalha at 1 000 is 1 300 an attempt, and
  // Trabalhar Ferro Nv.5 is 65%, so a Ferro costs 1 300 ÷ 0,65 = 2 000 and sells for 3 000.
  await boot(page, BLACKSMITH, {
    entries: [{ skill: 'iron', productId: 998, quantity: 1000 }],
    levels: { iron: 5 }, prices: { 1002: 300, 612: 1000 }, sale: { 998: 3000 },
  });
  const panel = await openCrafting(page);

  await expect(panel.getByText('Ferro', { exact: true })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Chance 65%', exact: true })).toBeVisible();
  // Cost per item on the row, its own profit, then the three figures over the list. The row
  // and the strip agree because there is one craft on the list, which is the point of both.
  await expect(panel.getByRole('button', { name: '2.000z', exact: true })).toBeVisible();
  await expect(panel.locator('.rot-dmg-val')).toHaveText('1.000.000z');
  await expect(panel.locator('.pnum')).toHaveText('1.000.000z');
  await expect(panel.getByText('1.000z por item', { exact: true })).toBeVisible();
  await expect(panel.locator('.hud-percycle').nth(0)).toHaveText('2.000.000z');
  await expect(panel.locator('.hud-percycle').nth(1)).toHaveText('3.000.000z');
  // 1 000 ÷ 0,65 = 1 538,46 attempts, which is the figure the materials are charged against.
  await expect(panel.getByText('1.538 tentativas', { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test('the recipe behind a craft opens on the row, with the cost of one attempt', async ({ page }) => {
  await boot(page, BLACKSMITH, {
    entries: [{ skill: 'steel', productId: 999, quantity: 10 }],
    levels: { steel: 5 }, prices: { 998: 2000, 1003: 500, 612: 1000 }, sale: { 999: 40000 },
  });
  const panel = await openCrafting(page);
  // 5 Ferro at 2 000 + 1 Carvão at 500 + the furnace at 1 000 = 11 500 an attempt.
  await panel.getByRole('button', { name: '20.909z', exact: true }).click();
  const popover = page.getByText('Receita e custo por tentativa');
  await expect(popover).toBeVisible();
  await expect(page.getByText('5× Ferro', { exact: true })).toBeVisible();
  await expect(page.getByText('1× Carvão', { exact: true })).toBeVisible();
  await expect(page.getByText('1× Mini-Fornalha', { exact: true })).toBeVisible();
});

test('brewing answers a range, and shows the formula it came from', async ({ page }) => {
  await boot(page, ALCHEMIST, {
    entries: [{ skill: 'pharmacy', productId: 504, quantity: 1000 }],
    levels: { pharmacy: 10, potionResearch: 10, instructionChange: 5 },
    prices: { 1093: 500, 509: 1200, 7134: 300 }, sale: { 504: 4000 },
  });
  const panel = await openCrafting(page);
  await expect(panel.getByText('Poção Branca', { exact: true })).toBeVisible();

  // Poção Branca's per-item term is published as +15~+25 and nothing narrows it, so the
  // panel answers a range rather than pretending to a figure.
  const chance = panel.getByRole('button', { name: /^Chance .+ ~ 100%$/ });
  await expect(chance).toBeVisible();
  await chance.click();
  await expect(page.getByText('Como a chance de sucesso é calculada', { exact: true })).toBeVisible();
  for (const row of ['Preparar Poção Nv10 (×3)', 'Pesquisa de Poções Nv10', 'Mudança de Planos Nv5',
    'Nv. de classe × 0,2', 'DES × 0,1', 'SOR × 0,1', 'INT × 0,05']) {
    await expect(page.getByText(row, { exact: true })).toBeVisible();
  }
});

/** Opens the skill picker from the empty state and returns its listbox. */
async function offeredSkills(page: Page) {
  const panel = await openCrafting(page);
  await panel.getByRole('button', { name: 'Adicionar habilidade', exact: true }).click();
  await panel.getByRole('combobox', { name: 'Escolha a habilidade', exact: true }).click();
  return page.getByRole('listbox');
}

test('each line is offered only its own skills', async ({ page }) => {
  await boot(page, BLACKSMITH);
  await expect((await offeredSkills(page)).getByRole('option')).toHaveCount(3);
  await expect(page.getByRole('option', { name: 'Preparar Poção', exact: true })).toHaveCount(0);
  await page.keyboard.press('Escape');

  // A Criador brews but is not a Bioquímico, so the two yield skills are not offered here.
  await boot(page, ALCHEMIST);
  await expect((await offeredSkills(page)).getByRole('option')).toHaveCount(1);
  await expect(page.getByRole('option', { name: 'Preparar Poção', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');

  // The 3rd class adds both: one container each, offered from the same picker.
  await boot(page, BIOCHEMIST);
  const listbox = await offeredSkills(page);
  await expect(listbox.getByRole('option')).toHaveCount(3);
  for (const name of ['Farmacologia Avançada', 'Culinária Avançada']) {
    await expect(page.getByRole('option', { name, exact: true })).toBeVisible();
  }
});

test('a skill that cannot fail shows a batch instead of a chance', async ({ page }) => {
  // Culinária Avançada hands back a quantity, so the row says how many come out of one
  // preparation. The cost per item follows from the batch rather than from a percentage:
  // 3 Sangue de Lobo at 400 plus 2 Gelo at 200 plus the Vasilha Melange at 2 500 is 4 100
  // an attempt, and the panel divides that by the batch it expects.
  await boot(page, BIOCHEMIST, {
    skills: ['mixedCooking'],
    entries: [{ skill: 'mixedCooking', productId: 12430, quantity: 500 }],
    levels: { mixedCooking: 2 }, prices: { 6252: 400, 6253: 200, 6248: 2500 }, sale: { 12430: 9000 },
  });
  const panel = await openCrafting(page);

  await expect(panel.getByText('Coquetel Uivante', { exact: true })).toBeVisible();
  // A batch and not a percentage: no "Chance" anywhere on the row.
  const batch = panel.getByRole('button', { name: /por preparo$/ });
  await expect(batch).toBeVisible();
  await expect(panel.getByRole('button', { name: /^Chance/ })).toHaveCount(0);

  // And the popover behind it explains the batch rather than breaking down a chance.
  await batch.click();
  await expect(page.getByText('Quantos saem por preparo').first()).toBeVisible();
});

test('the chance follows a support passive the build learns', async ({ page }) => {
  // The support levels come off the skill tree, not off the panel, so changing one in
  // "Aprenda para ganhar bônus" has to reach the list. It did not for a while: the solved
  // rows were memoised on a hand-written list of the fields the formulas read, and nobody
  // added the learned levels to it when they stopped being asked for. Pesquisa de Poções
  // pays Preparar Poção one point a level, so nine levels is nine points of chance.
  await boot(page, BIOCHEMIST, {
    skills: ['pharmacy'], entries: [{ skill: 'pharmacy', productId: 504, quantity: 100 }],
    levels: { pharmacy: 10 }, prices: {}, sale: {},
  });
  const panel = await openCrafting(page);
  await expect(panel.getByRole('button', { name: 'Chance 97,3% ~ 100%', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Habilidades', exact: true }).click();
  const label = page.getByText('Pesquisa de Poções', { exact: true }).first();
  await label.scrollIntoViewIfNeeded();
  await label.locator('xpath=following::*[@role="combobox"][1]').click();
  await page.getByRole('option', { name: 'Nv 1', exact: true }).first().click();

  await expect(panel.getByRole('button', { name: 'Chance 88,3% ~ 98,3%', exact: true })).toBeVisible();
});

test('a class with no crafting skill never sees the tab', async ({ page }) => {
  // Arcebispo — the class the Cura tab belongs to, so the accordion is otherwise the same.
  await boot(page, { class: 7, level: 250, jobLevel: 70 });
  await expect(page.getByRole('button', { name: 'Cura', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Criação', exact: true })).toHaveCount(0);
});

test('a price typed into Configurações is still there after a reload', async ({ page }) => {
  await boot(page, ALCHEMIST);
  let panel = await openCrafting(page);
  await expect(panel.getByText('Escolha uma habilidade e adicione os itens que você quer fabricar.')).toBeVisible();

  // The empty state picks a skill, which draws its container; the container picks an item.
  await panel.getByRole('button', { name: 'Adicionar habilidade', exact: true }).click();
  await panel.getByRole('combobox', { name: 'Escolha a habilidade', exact: true }).click();
  await page.getByRole('option', { name: 'Preparar Poção', exact: true }).click();
  await panel.getByRole('button', { name: 'Adicionar item', exact: true }).click();
  await panel.getByRole('combobox', { name: 'Escolha o item', exact: true }).click();
  await page.getByRole('option', { name: 'Poção Vermelha', exact: true }).click();
  await expect(panel.getByText('Poção Vermelha', { exact: true })).toBeVisible();

  const openSettings = async () => {
    await page.getByRole('region', { name: 'Criação', exact: true })
      .getByRole('button', { name: 'Configurações', exact: true }).click();
    return page.getByRole('dialog').filter({ hasText: 'Configurações de preços' });
  };
  let dialog = await openSettings();
  await dialog.getByRole('spinbutton', { name: 'Preço de Garrafa de Poção', exact: true }).fill('750');
  await dialog.getByRole('spinbutton', { name: 'Venda de Poção Vermelha', exact: true }).fill('2500');
  await dialog.getByRole('button', { name: 'Pronto', exact: true }).click();

  await page.reload();
  await expect(page.locator('#ro-splash')).toHaveCount(0, { timeout: 40000 });
  panel = await openCrafting(page);
  await expect(panel.getByText('Poção Vermelha', { exact: true })).toBeVisible();
  dialog = await openSettings();
  await expect(dialog.getByRole('spinbutton', { name: 'Preço de Garrafa de Poção', exact: true })).toHaveValue('750');
  await expect(dialog.getByRole('spinbutton', { name: 'Venda de Poção Vermelha', exact: true })).toHaveValue('2500');
});

test('on a phone the row keeps its name, and its figures go under it', async ({ page }) => {
  // Under 440px of the sections container `responsive.css` gives the rotation's `.rot-body`
  // `display: contents`, so a flex row can rewrap its two lines. This row is a grid: a
  // dissolved body handed it five items for four tracks, the name resolved to 0px wide and
  // the X wrapped onto a row of its own. Nothing in the suite set a viewport, so nothing saw
  // it. This test is that viewport.
  await page.setViewportSize({ width: 390, height: 844 });
  await boot(page, BLACKSMITH, {
    entries: [{ skill: 'iron', productId: 998, quantity: 1000 }],
    levels: { iron: 5 }, prices: { 1002: 300, 612: 1000 }, sale: { 998: 3000 },
  });
  const panel = await openCrafting(page);

  await expect(panel.locator('.rot-name').first()).toBeVisible();
  // The 1fr track the name and the chance share. It resolved to 0 when the body dissolved,
  // which is the measurement that says this layout is whole; the name itself is one word.
  const bodyBox = (await panel.locator('.rot-body').first().boundingBox())!;
  expect(bodyBox.width, 'The row is a grid being handed loose children: its 1fr track is gone.')
    .toBeGreaterThan(150);

  const rowBox = (await panel.locator('.craft-row').first().boundingBox())!;
  expect(rowBox.height, 'The row grew a column of its own parts.').toBeLessThan(120);

  // The profit is the row's answer, and it ends inside the panel rather than past its edge.
  const panelBox = (await panel.locator('app-crafting-hud').boundingBox())!;
  const profitBox = (await panel.locator('.craft-profit').first().boundingBox())!;
  expect(profitBox.x + profitBox.width).toBeLessThanOrEqual(panelBox.x + panelBox.width + 1);
  // And it starts after the field rather than on top of it: the figure is `nowrap`, so a
  // fixed column for it put a billion zeny over the digits the reader was typing.
  const qtyBox = (await panel.locator('.craft-qty-input').first().boundingBox())!;
  expect(profitBox.x, 'The profit is sitting on the quantity field.')
    .toBeGreaterThanOrEqual(qtyBox.x + qtyBox.width);
});
