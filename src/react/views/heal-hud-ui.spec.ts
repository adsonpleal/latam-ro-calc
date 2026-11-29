/**
 * The Cura panel has to keep *looking* like the Batalha panel, and the only way it can is
 * by being built out of the same classes rather than its own lookalikes. Nothing in a
 * rendering test catches a fork: a panel with its own `.heal-row` renders perfectly and
 * simply drifts, a few pixels at a time, every time `battle-hud.css` is touched.
 *
 * So this spec reads both files as text and pins the seam:
 *
 *  - the panel declares the battle scope, which is what makes those rules apply to it;
 *  - every structural class it uses is one `battle-hud.css` defines;
 *  - `heal-hud.css` never re-declares one of them, so there is a single definition of each;
 *  - what `heal-hud.css` does define is themed, not hard-coded colours.
 *
 * It fails loudly on a rename in `battle-hud.css` too, which is the point: whoever renames
 * `hud-hero-strip` should learn here that two panels use it, not from a screenshot later.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { HEAL_TEXT } from './heal-text';

const read = (name: string) => readFileSync(join(process.cwd(), 'src/react/views', name), 'utf8');
const panel = read('heal-hud.tsx');
const panelCss = read('heal-hud.css');
const battleCss = read('battle-hud.css');

/**
 * The classes the Cura panel borrows, by what each one does. Every one of them has to be
 * defined by the battle stylesheet and used by the panel.
 */
const SHARED_CLASSES = [
  // The card and the strip of rotations over it.
  'hud-cards', 'hud-card-col', 'hud-rot-tabs', 'hud-rot-tab', 'hud-rot-tab-pick', 'hud-rot-tab-add',
  // The two columns under it, and the figures.
  'hud-rot-layout', 'hud-rot-col', 'hud-dps-col', 'hud-hero-strip', 'hud-hero-fig', 'hud-hero-nums', 'hud-percycle',
  'hud-hero-meta', 'hud-meta', 'hud-tl-head', 'hud-help', 'hud-warn-chip', 'hud-cmp-ribbon',
  // A popover's rows.
  'psec', 'pstats', 'kv', 'ptitle', 'ptable', 'pd-head', 'pd-name', 'pd-note',
];

/** The Batalha views the panel draws itself with, rather than markup of its own. */
const SHARED_VIEWS = [
  ["'./content/rotation-list'", "the rotation list's own view"],
  ["'../controllers/heal-rotation-list'", 'the rotation list controller, subclassed'],
  ['tag="app-rotation-timeline"', 'the cycle timeline'],
  ["'../../app/core/rotation-tabs'", 'the strip of rotations'],
  ["'../ui/popover'", 'the popover every explanation opens in'],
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

describe('the Cura panel is built out of the Batalha panel', () => {
  it('declares the battle scope, which is what makes those rules reach it', () => {
    expect(panel).toContain('ui-scope-app-battle-hud');
    // The scope class is the one `battle-hud.css` itself writes its rules against.
    expect(battleCss).toContain('.ui-scope-app-battle-hud');
  });

  it('leaves both its stylesheets to the aggregator, and imports none itself', () => {
    // The panel's view is loaded on demand and `build-web.mjs` links exactly two
    // stylesheets — the styles entry and the main bundle. A sheet imported from this
    // module would be emitted as a chunk's own CSS file that nothing ever links, so the
    // panel would render unstyled in production while looking fine in a unit test.
    // Both sheets are therefore loaded by `calculator-styles.ts`, which is always in the
    // startup graph; importing `battle-hud.css` here would also duplicate 90 KB.
    const imports = panel.split(/\r?\n/).filter(line => line.startsWith('import'));
    expect(imports.join('|'), 'A stylesheet imported by a lazy view is never served.')
      .not.toContain('.css');
    const aggregator = read('calculator-styles.ts');
    for (const sheet of ['battle-hud.css', 'heal-hud.css']) {
      expect(aggregator, 'calculator-styles.ts no longer loads ' + sheet + ', so the Cura panel is unstyled.')
        .toContain("import './" + sheet + "'");
    }
  });

  it('loads on demand rather than from the startup bundle everyone waits on', () => {
    // Only one class line ever sees this panel, and it brings its own stylesheet, so it
    // is the one view worth splitting out of the bundle every build waits on.
    const render = read('render.tsx');
    expect(render).toContain("lazy(() => import('./heal-hud')");
    expect(render, 'A lazy view needs a Suspense boundary or React throws on first render.')
      .toContain('<Suspense');
    expect(render, 'A static import would pull the panel back into the startup bundle.')
      .not.toContain("from './heal-hud'");
  });

  it.each(SHARED_CLASSES)('uses the shared %s instead of one of its own', (className) => {
    expect(panel, className + ' is no longer used by the Cura panel — it has grown its own markup.')
      .toContain(className);
    expect(declares(battleCss, className),
      className + ' is no longer declared in battle-hud.css. Renamed? The Cura panel uses it too.')
      .toBe(true);
  });

  it('scopes every one of its own rules, so it can never restyle the Batalha panel', () => {
    const unscoped = selectors(panelCss)
      .filter(selector => selector !== 'app-heal-hud')
      .filter(selector => !selector.includes('app-heal-hud') && !selector.includes('.heal-'));
    expect(unscoped, 'Scope the rule to `app-heal-hud` or name it `heal-…`: as written it '
      + 'reaches the Batalha panel too.').toEqual([]);
  });

  it.each(SHARED_VIEWS)('draws with %s — %s', (reference) => {
    expect(panel).toContain(reference);
  });

  it('borrows every shared class untouched', () => {
    // The list is pinned empty: a class named here is this panel re-declaring the look of
    // something Batalha owns, and a reviewer gets to ask why the shared rule would not do.
    const overridden = SHARED_CLASSES.filter(className => declares(panelCss, className));
    expect(overridden).toEqual([]);
  });

  it('holds no card of its own, which would draw a box Batalha does not have', () => {
    // Batalha's column wraps its contents in a `hud-card` and then strips that card to
    // nothing. The stripping rule only outranks the rule that gives a card its border
    // when it matches the `app-battle-hud` element: borrowing the scope through
    // `.ui-scope-app-battle-hud` makes them equally specific, and `battle-skill-details`,
    // `battle-damage-popovers` and `auto-cast-hud` each re-emit the border rule later in
    // the bundle, so the later one wins. A card here is an extra border, every time.
    expect(panel, 'The `hud-card` wrapper draws an outer border in a borrowed scope.')
      .not.toMatch(/["'\s]hud-card["'\s]/);
    for (const stripper of ['battle-skill-details.css', 'battle-damage-popovers.css', 'auto-cast-hud.css']) {
      expect(read(stripper), stripper + ' no longer re-emits the rule this guards against; '
        + 'check whether the Cura panel may hold a card again.')
        .toContain('.ui-scope-app-battle-hud .hud-card.ui-card');
    }
  });

  it('explains with the custom tooltip and popovers, never a native title', () => {
    expect(panel).not.toMatch(/\btitle=/);
  });

  it('leaves "Otimizar" out by handing the list a head control', () => {
    // The shared list view hides its optimise button whenever a head control is supplied,
    // which is the only switch the Cura panel has over it.
    expect(read('content/rotation-list.tsx')).toContain('vm.headControl ? null :');
    expect(panel).toContain('headControl={headControl}');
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

  it('keeps its own stylesheet to what the battle one does not give', () => {
    // A guard on size rather than content: 150 lines of "own" CSS is a second panel, not
    // a handful of additions to a shared one.
    const rules = withoutComments(panelCss).split('{').length - 1;
    expect(rules).toBeLessThan(20);
  });
});

/**
 * The panel's own sentences live beside it, outside the shared catalog, so the checks
 * `catalog-coverage.spec.ts` runs over the shared one are repeated here for them.
 */
describe("the Cura panel's own words", () => {
  const locales = Object.keys(HEAL_TEXT) as (keyof typeof HEAL_TEXT)[];
  const source = HEAL_TEXT['pt-BR'];
  const keys = Object.keys(source) as (keyof typeof source)[];
  const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();

  it('are published in the three languages', () => {
    expect(locales).toEqual(['pt-BR', 'es', 'en']);
  });

  it.each(locales)('%s holds every key, and none of its own', (locale) => {
    expect(Object.keys(HEAL_TEXT[locale]).sort()).toEqual([...keys].sort());
  });

  it.each(locales)('%s fills the same placeholders as the source', (locale) => {
    for (const key of keys) {
      expect(placeholders(HEAL_TEXT[locale][key]), key).toEqual(placeholders(source[key]));
    }
  });

  it.each(locales)('%s leaves no entry empty', (locale) => {
    for (const key of keys) expect(HEAL_TEXT[locale][key].trim(), key).not.toBe('');
  });

  it('holds nothing the panel does not say', () => {
    const unused = keys.filter(key => !panel.includes("'" + key + "'"));
    expect(unused).toEqual([]);
  });

  it('the shared catalog keeps only the tab header, which the accordion reads at startup', () => {
    const catalog = readFileSync(join(process.cwd(), 'src/app/i18n/pt-br.ts'), 'utf8');
    expect(catalog).toContain("'calc.healing'");
    expect(catalog).not.toMatch(/'heal\.\w+'/);
  });
});
