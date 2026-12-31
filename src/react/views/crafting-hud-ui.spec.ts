/**
 * The Criação panel has to keep *looking* like the Batalha panel, and the only way it can
 * is by being built out of the same classes rather than its own lookalikes. Nothing in a
 * rendering test catches a fork: a panel with its own `.craft-row` renders perfectly and
 * drifts a few pixels at a time, every time `battle-hud.css` or `rotation-list.css` is
 * touched. Adson asked for exactly this ("não crie novos elementos de UI, se inspire na
 * seção batalha"), so the seam is pinned here as text:
 *
 *  - the panel declares the two scopes, which is what makes those rules reach it;
 *  - every structural class it uses is one of those two stylesheets defines;
 *  - `crafting-hud.css` never re-declares one of them, so each has a single definition;
 *  - what it does define is themed, scoped, and small.
 *
 * It fails loudly on a rename in either shared stylesheet too, which is the point: whoever
 * renames `hud-hero-strip` learns here that three panels use it, not from a screenshot.
 *
 * This file is the Cura panel's `heal-hud-ui.spec.ts` with the same intent; the two are
 * deliberately alike, because the two panels borrow from the same place.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CRAFTING_TEXT } from './crafting-text';

const read = (name: string) => readFileSync(join(process.cwd(), 'src/react', name), 'utf8');
const panel = read('views/crafting-hud.tsx');
const panelCss = read('views/crafting-hud.css');

/** The stylesheets the panel borrows from, each already in the startup graph. */
const SHARED_SHEETS = ['views/battle-hud.css', 'views/rotation-list.css', 'ui/skill-formula-selector.css'];

/**
 * The classes the Criação panel borrows, by what each one does. Every one of them has to be
 * defined by one of the shared stylesheets and used by the panel.
 */
const SHARED_CLASSES = [
  // The panel block and its card column.
  'hud', 'hud-cards', 'hud-card-col', 'hud-card-col--skill', 'hud-rot-layout', 'hud-rot-col',
  // The strip of figures beside the list.
  'hud-dps-col', 'hud-dps-col--empty', 'hud-hero-strip', 'hud-hero-fig', 'hud-hero-nums',
  'hud-hero-divider', 'hud-hero-meta', 'hud-percycle', 'hud-meta', 'pnum', 'pdelta', 'cap2', 'cap2--plain',
  // The compact list of crafts, which is the rotation list's own row.
  'rot', 'rot-head', 'rot-head-actions', 'rot-rows', 'rot-row', 'rot-body', 'rot-icon', 'rot-line1',
  'rot-line2', 'rot-name', 'rot-dmg', 'rot-dmg-val', 'rot-remove', 'rot-add',
  'rot-addline', 'rot-clear', 'rot-pct', 'rot-sep',
  // The field the item list hangs from, which is the rotation's own.
  'rot-add-dd', 'rot-add-dd-panel',
  // Not `rot-row--adding`: it draws a bordered line with a green outline around the field
  // that is waiting for a choice. Here the list opens under the "Adicionar item" button and
  // the field itself is hidden, so that outline was a green rule between the two.
  // Not `rot-empty` / `rot-empty-text`: that dashed box holds the rotation's own add
  // button, and here the button sits outside every container, so the box was left
  // framing a lone sentence that read as a drop target.
  // Not `rot-full-note` either: `responsive.css` hides it everywhere but a touch device,
  // where it pairs with a tooltip. It is the only message this panel has when a container
  // already lists every item its skill makes, so it has to be visible on a desktop too.
  // Not `rot-level--static`, `skill-formula-selector` or `skill-formula-field`: the level
  // used to be a chip on every row, set by a pair of fields in the head that could only
  // describe one skill. It is now the container's own, next to the skill it belongs to,
  // so a row says what it makes and the head says nothing twice.
  // Not `mut-note`: it styled the line naming the sources, which the panel no longer
  // prints — a popover answers how a figure is reached, not where the formula was read.
  // A popover's rows.
  'ptitle', 'psec', 'pstats', 'kv', 'teal', 'total', 'tight', 'one', 'clickable',
];

/** The design-system components the panel draws its controls with, rather than markup. */
const SHARED_VIEWS = [
  ["'../ui/select'", 'every dropdown: the skill, the level, the item being added'],
  ["'../../app/utils/create-number-dropdown-list'", "the levels a select offers"],
  ["'../ui/primitives'", 'the buttons and the number fields'],
  ["'../ui/popover'", 'the chance and recipe explanations'],
  ["'../ui/dialog'", 'the Configurações modal the card asks for'],
];

/** Strip comments so a class named in prose is not mistaken for a declaration. */
const withoutComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');

/** Every rule's selector, with comments and declaration bodies dropped. */
const selectors = (css: string) => withoutComments(css)
  .split('}')
  .map(block => block.split('{')[0].trim())
  .filter(selector => selector && !selector.startsWith('@'));

/** True when the stylesheet has a rule whose selector names this class. */
const declares = (css: string, className: string) =>
  selectors(css).some(selector => new RegExp('\\.' + className + '(?![\\w-])').test(selector));

describe('the Criação panel is built out of the Batalha panel', () => {
  it('declares both scopes, which is what makes those rules reach it', () => {
    expect(panel).toContain('ui-scope-app-battle-hud');
    expect(panel).toContain('ui-scope-app-rotation-list');
    // The scope classes are the ones each stylesheet writes its own rules against.
    expect(read('views/battle-hud.css')).toContain('.ui-scope-app-battle-hud');
    expect(read('views/rotation-list.css')).toContain('.ui-scope-app-rotation-list');
  });

  it('leaves its stylesheet to the aggregator, and imports none itself', () => {
    // The view is loaded on demand and `build-web.mjs` links exactly two stylesheets — the
    // styles entry and the main bundle. A sheet imported from this module would be emitted
    // as a chunk's own CSS file that nothing ever links, so the panel would render
    // unstyled in production while looking fine in a unit test.
    const imports = panel.split(/\r?\n/).filter(line => line.startsWith('import'));
    expect(imports.join('|'), 'A stylesheet imported by a lazy view is never served.')
      .not.toContain('.css');
    const aggregator = read('views/calculator-styles.ts');
    for (const sheet of ['battle-hud.css', 'rotation-list.css', 'crafting-hud.css']) {
      expect(aggregator, 'calculator-styles.ts no longer loads ' + sheet + ', so the Criação panel is unstyled.')
        .toContain("import './" + sheet + "'");
    }
  });

  it('loads on demand rather than from the startup bundle everyone waits on', () => {
    // Only two class lines ever see this panel, and it brings a catalog and a stylesheet
    // of its own, so it is worth splitting out of the bundle every build waits on.
    const render = read('views/render.tsx');
    expect(render).toContain("lazy(() => import('./crafting-hud')");
    expect(render, 'A lazy view needs a Suspense boundary or React throws on first render.')
      .toContain('<Suspense');
    expect(render, 'A static import would pull the panel back into the startup bundle.')
      .not.toContain("from './crafting-hud'");
  });

  it.each(SHARED_CLASSES)('uses the shared %s instead of one of its own', (className) => {
    expect(panel, className + ' is no longer used by the Criação panel — it has grown its own markup.')
      .toContain(className);
    const owner = SHARED_SHEETS.filter(sheet => declares(read(sheet), className));
    expect(owner, className + ' is declared by no shared stylesheet any more. Renamed? '
      + 'The Criação panel uses it too.').not.toEqual([]);
  });

  it.each(SHARED_VIEWS)('draws with %s — %s', (reference) => {
    expect(panel).toContain(reference);
  });

  it('names a shared class only to outrank it, and only inside this panel', () => {
    // A shared rule is `:is(app-rotation-list, .ui-scope-app-rotation-list) .rot-row`: a
    // class and a class, which beats `app-crafting-hud .craft-row` — an element and a
    // class. A panel rule that competes with one has to name both the borrowed class and
    // this panel's own, under `app-crafting-hud`: then it wins, and it still reaches
    // nothing outside this panel. Anything else either restyles another panel or, worse,
    // quietly never applies — which is how the rows lost their layout for a week.
    const offenders = selectors(panelCss)
      .filter(selector => SHARED_CLASSES.some(className => declares(selector + '{}', className)))
      .filter(selector => !(selector.startsWith('app-crafting-hud ') && /\.craft-[\w-]+/.test(selector)));
    expect(offenders, 'Write it as `app-crafting-hud .<shared>.<craft-…>`.').toEqual([]);
  });

  it('scopes every one of its own rules, so it can never restyle another panel', () => {
    const unscoped = selectors(panelCss)
      .filter(selector => selector !== 'app-crafting-hud')
      .filter(selector => !selector.includes('app-crafting-hud') && !selector.includes('.craft-'));
    expect(unscoped, 'Scope the rule to `app-crafting-hud` or name it `craft-…`: as written '
      + 'it reaches the other panels too.').toEqual([]);
  });

  it('holds no card of its own, which would draw a box Batalha does not have', () => {
    // Batalha's column wraps its contents in a `hud-card` and then strips that card to
    // nothing. The stripping rule only outranks the rule that gives a card its border when
    // it matches the `app-battle-hud` element: borrowing the scope through
    // `.ui-scope-app-battle-hud` makes them equally specific, and three later sheets
    // re-emit the border rule, so the later one wins. A card here is an extra border.
    expect(panel, 'The `hud-card` wrapper draws an outer border in a borrowed scope.')
      .not.toMatch(/["'\s]hud-card["'\s]/);
    for (const stripper of ['battle-skill-details.css', 'battle-damage-popovers.css', 'auto-cast-hud.css']) {
      expect(read('views/' + stripper), stripper + ' no longer re-emits the rule this guards '
        + 'against; check whether the Criação panel may hold a card again.')
        .toContain('.ui-scope-app-battle-hud .hud-card.ui-card');
    }
  });

  it('explains with the custom tooltip and popovers, never a native title', () => {
    expect(panel).not.toMatch(/\btitle=/);
  });

  it('themes every colour it does define', () => {
    const hardCoded = withoutComments(panelCss)
      .split('\n')
      .filter(line => /(color|background|border)[^:]*:/.test(line))
      .filter(line => !line.includes('var(--'))
      .filter(line => !/:\s*(none|0|transparent|inherit|unset)\b/.test(line))
      .map(line => line.trim());
    expect(hardCoded, 'Use the theme tokens the Batalha panel uses, so both follow the theme.')
      .toEqual([]);
  });

  it('keeps its own stylesheet to a fraction of the ones it borrows', () => {
    // A guard on size rather than content: a panel that writes its own look is not borrowing
    // one. It is a proportion and not a number, because a number is something to raise every
    // time the file grows — this one was raised twice before it was written this way, which
    // is how a guard stops guarding. If a new rule trips it, the question to answer is
    // whether that rule belongs in the shared sheet instead.
    const rules = (css: string) => withoutComments(css).split('{').length - 1;
    const shared = SHARED_SHEETS.reduce((total, sheet) => total + rules(read(sheet)), 0);
    expect(rules(panelCss), 'Would the shared sheet not do?').toBeLessThan(shared * 0.08);
  });

  it('keeps the prices out of the build, where they would travel in a share link', () => {
    // A price is one person's reading of their own market. The whole plan is stored by
    // `CalcStorage`, so opening somebody's build never overwrites the reader's prices and
    // never publishes the writer's — see the note in `crafting-plan.ts`.
    expect(panel, 'The panel writes the plan back through its own callback, not the model.')
      .toContain('onChange?.({ ...plan');
    const storage = readFileSync(join(process.cwd(), 'src/app/core/calc-storage.ts'), 'utf8');
    expect(storage).toContain('readCraftingPlan');
    expect(storage).toContain('writeCraftingPlan');
  });
});

/**
 * The panel's own sentences live beside it, outside the shared catalog, so the checks
 * `catalog-coverage.spec.ts` runs over the shared one are repeated here for them.
 */
describe("the Criação panel's own words", () => {
  const locales = Object.keys(CRAFTING_TEXT) as (keyof typeof CRAFTING_TEXT)[];
  const source = CRAFTING_TEXT['pt-BR'];
  const keys = Object.keys(source) as (keyof typeof source)[];
  const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();

  it('are published in the three languages', () => {
    expect(locales).toEqual(['pt-BR', 'es', 'en']);
  });

  it.each(locales)('%s holds every key, and none of its own', (locale) => {
    expect(Object.keys(CRAFTING_TEXT[locale]).sort()).toEqual([...keys].sort());
  });

  it.each(locales)('%s fills the same placeholders as the source', (locale) => {
    for (const key of keys) {
      expect(placeholders(CRAFTING_TEXT[locale][key]), key).toEqual(placeholders(source[key]));
    }
  });

  it.each(locales)('%s leaves no entry empty', (locale) => {
    for (const key of keys) expect(CRAFTING_TEXT[locale][key].trim(), key).not.toBe('');
  });

  it('holds nothing the panel does not say', () => {
    // One set of keys is reached by key rather than spelled out: a support passive's name
    // is `c(passive.key)`, and the catalog is where those keys are written. Everything
    // else has to appear in the panel's own source, which is what catches a dead entry.
    const catalog = readFileSync(join(process.cwd(), 'src/app/core/crafting-catalog.ts'), 'utf8');
    const byKey = [...catalog.matchAll(/key: '(\w+)', id: \d+/g)].map((match) => match[1]);
    expect(byKey.length, 'the support passives moved — this test is reading nothing').toBeGreaterThan(0);
    const unused = keys.filter(key => !panel.includes("'" + key + "'") && !byKey.includes(key));
    expect(unused).toEqual([]);
  });

  it('the shared catalog keeps only the tab header, which the accordion reads at startup', () => {
    const catalog = readFileSync(join(process.cwd(), 'src/app/i18n/pt-br.ts'), 'utf8');
    expect(catalog).toContain("'calc.crafting'");
    expect(catalog).not.toMatch(/'craft\.\w+'/);
  });
});
