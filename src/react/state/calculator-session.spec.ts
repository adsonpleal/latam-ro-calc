import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CalculatorSession, localizeItemNames } from './calculator-session';
import { CalculatorData, CalculatorLayout, ItemShop, SlotColorPreferences } from '../services/calculator-services';
import { DataClient } from '../services/data-client';
import { CustomItems } from '../services/custom-items';
import { Confirmations, Messages } from '../services/notifications';
import { DataKey, DataManifest, manifestPath } from '../../app/core/data-manifest';
import { SKILL_DESC_BY_ID, SKILL_ID_BY_NAME } from '../../app/skills';
import { previewBuffsForClass } from '../../app/skills/preview-275';
import { ClassName } from '../../app/jobs/_class-name';
import { Shinkiro } from '../../app/jobs/Shinkiro';
import { Shiranui } from '../../app/jobs/Shiranui';
import { ItemTypeEnum } from '../../app/constants/item-type.enum';
import { ItemOptionNumber } from '../../app/constants/item-option-number.enum';
import { translate } from '../../app/core/i18n';
import { LocalePreferences } from '../services/locale';
import { DEFAULT_CATALOG } from '../../app/i18n';
import { decodeShared, encodeBuild } from '../../app/core/share-codec';
import { readShareToken } from '../../app/core/share-path';
import uriFixtures from '../../app/core/uri-compression.fixtures.json';
import { CustomItemDefinition } from '../../app/core/custom-items';

// `storedLocale` is seeded before the store is built, because that is when a returning
// reader's choice is read — a test that set it afterwards would always boot Portuguese.
function makeSession(overrides: Partial<Record<DataKey, Promise<unknown>>> = {}, storedLocale?: string) {
  const values = new Map<string, string>();
  if (storedLocale) values.set('ro-locale', storedLocale);
  const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); }, removeItem: (key: string) => { values.delete(key); } };
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('window', { location: new URL('https://calc.test/#/') });
  vi.stubGlobal('location', new URL('https://calc.test/#/'));
  vi.stubGlobal('history', { state: null, replaceState: vi.fn() });
  vi.stubGlobal('document', { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], documentElement: { classList: { remove: vi.fn() } } });
  vi.stubGlobal('requestAnimationFrame', (callback: () => void) => setTimeout(callback, 0));
  const artifacts: Partial<Record<DataKey, Promise<unknown>>> = {};
  const manifest = JSON.parse(readFileSync('src/assets/data-manifest.json', 'utf8')) as DataManifest;
  for (const key of ['itemsCore', 'monsters', 'hpsp', 'classes', 'itemViews', 'itemsDesc', 'skillDescriptions',
    'itemNamesEn', 'itemsDescEn'] as const) {
    artifacts[key] = Promise.resolve(JSON.parse(readFileSync(join('src', manifestPath(manifest, key)), 'utf8')));
  }
  Object.assign(artifacts, overrides);
  const data = new DataClient({ inFlight: artifacts });
  const layout = new CalculatorLayout(storage);
  // The real store, so a test that switches language exercises the same subscription
  // the app does; its only outside effect is `<html lang>`, which is stubbed away.
  const locale = new LocalePreferences(storage, { setDocumentLanguage: () => undefined });
  const messages = new Messages();
  const confirmations = new Confirmations();
  const session = new CalculatorSession(new CalculatorData(data), messages, confirmations, new ItemShop(),
    data.descriptions, new SlotColorPreferences(), layout, new CustomItems(storage),
    (key, params) => translate(DEFAULT_CATALOG, key, params), locale);
  return { session, storage, data, layout, locale, messages, confirmations };
}
describe('localizeItemNames', () => {
  const core = {
    1101: { id: 1101, name: 'Espada', enName: 'Sword' },
    1102: { id: 1102, name: 'Katana' },
  } as never;

  it('returns the very same map when there is nothing to lay over it', () => {
    expect(localizeItemNames(core, {})).toBe(core);
  });

  it('takes the name from the overlay', () => {
    const out = localizeItemNames(core, { 1101: 'Sword' });
    expect(out[1101].name).toBe('Sword');
  });

  it('keeps the name the set scripts match on when an item had none of its own', () => {
    // `matchName` reads `enName ?? name`, so an item whose two languages agreed carried
    // no enName at all. Renaming `name` without pinning it there would unmatch every
    // combo that names this item as a partner.
    const out = localizeItemNames(core, { 1102: 'Katana ES' });
    expect(out[1102]).toMatchObject({ name: 'Katana ES', enName: 'Katana' });
  });

  it('leaves an item the client spells the same way untouched', () => {
    const out = localizeItemNames(core, { 1102: 'Katana' });
    expect(out[1102]).toBe(core[1102]);
  });

  it('ignores an overlay key the item table does not have', () => {
    expect(() => localizeItemNames(core, { 9999: 'Ghost' })).not.toThrow();
    expect(localizeItemNames(core, { 9999: 'Ghost' })[9999]).toBeUndefined();
  });

  it('does not touch the map it was given', () => {
    localizeItemNames(core, { 1101: 'Sword', 1102: 'Katana ES' });
    expect(core[1101].name).toBe('Espada');
    expect(core[1102]).not.toHaveProperty('enName');
  });

  it('translates from the same starting point every time, never from the last language', () => {
    const spanish = localizeItemNames(core, { 1102: 'Katana ES' });
    const english = localizeItemNames(core, { 1102: 'Katana EN' });
    expect(spanish[1102]).toMatchObject({ name: 'Katana ES', enName: 'Katana' });
    expect(english[1102]).toMatchObject({ name: 'Katana EN', enName: 'Katana' });
  });
});

describe('plain calculator session', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
  // Board card EaFyaPWUTldpRPFX7YMs: the stat-food picker holds a set of ids, so one stat's
  // control must write its own two foods and leave every other stat's alone.
  it('keeps a stat’s stick and dish together without disturbing the other stats', () => {
    const { session } = makeSession();
    session.model.consumables2 = [12431];  // Carne ao Vinho, the VIT dish
    session.setStatFoodSelection(0, [14616, 12429]);  // Palitos de FOR + Churrasco de Selvagem
    expect(session.statFoodSelection(0)).toEqual([14616, 12429]);
    expect(session.model.consumables2).toEqual([12431, 14616, 12429]);

    session.setStatFoodSelection(0, [12429]);
    expect(session.statFoodSelection(0)).toEqual([12429]);
    expect(session.model.consumables2).toEqual([12431, 12429]);

    session.setStatFoodSelection(0, []);
    expect(session.statFoodSelection(0)).toEqual([]);
    expect(session.model.consumables2).toEqual([12431]);
    expect(session.statFoodSelection(2)).toEqual([12431]);
  });

  it('restores Algoz with base 99, every job through 70 and named Sonic Blow controls', async () => {
    const { session, storage } = makeSession();
    storage.setItem('ro-set', JSON.stringify({ class: 4013, level: 200, jobLevel: 68, str: 130, pow: 50, weapon: 1250,
      selectedAtkSkill: 'Sonic Blow==10', activeSkillMap: { 'Assassin Spirit': 1 }, passiveSkillMap: { 'Sonic Acceleration': 1 } }));
    session.start();
    await vi.advanceTimersByTimeAsync(1500);
    expect(session.selectedCharacter.className).toBe(ClassName.AssassinCross);
    expect(session.model).toMatchObject({ class: 4013, level: 99, jobLevel: 68, str: 99, pow: 0, selectedAtkSkill: 'Sonic Blow==10' });
    expect(session.levelList.at(-1).value).toBe(99);
    expect(session.mainStatusList.at(-1).value).toBe(99);
    expect(session.jobList.map(row => row.value)).toEqual(Array.from({ length: 70 }, (_, i) => i + 1));
    expect(session.isAllowLeftWeaponByClass).toBe(true);
    expect(session.isAllowTraitStat).toBe(false);
    expect(session.activeSkills.some(s => s.name === 'Venom Impression')).toBe(false);
    expect(session.model.activeSkills[session.activeSkills.findIndex(s => s.name === 'Assassin Spirit')]).toBe(1);
    expect(session.model.passiveSkills[session.passiveSkills.findIndex(s => s.name === 'Sonic Acceleration')]).toBe(1);

    session.model.class = 5;
    session.onClassChange();
    session.confirmClassSwitch(true);
    await vi.advanceTimersByTimeAsync(1500);
    expect(session.mainStatusList.at(-1).value).toBe(130);
    expect(session.levelList.at(-1).value).toBe(200);
    expect(session.model.activeSkills[session.activeSkills.findIndex(s => s.name === 'Assassin Spirit')]).toBe(1);
    session.model.level = 200;
    session.model.class = 4013;
    session.onClassChange();
    session.confirmClassSwitch(true);
    await vi.advanceTimersByTimeAsync(1500);
    expect(session.model.level).toBe(99);
    expect(session.mainStatusList.at(-1).value).toBe(99);
    session.dispose();
  });
  it.each([
    [315757, 20773], [315758, 21386], [315759, 20801], [315760, 20612],
  ])('keeps %i target bonuses visible and marks them inactive outside their target list', async (enchant, target) => {
    const { session, storage } = makeSession();
    storage.setItem('monster', '1038');
    storage.setItem('ro-set', JSON.stringify({ class: 4256, level: 200, jobLevel: 1,
      garment: 480956, garmentRefine: 10, garmentEnchant1: enchant }));
    session.start();
    await vi.advanceTimersByTimeAsync(1500);
    session.selectedItemDesc = ItemTypeEnum.garmentEnchant1;
    session.onSelectItemDescription();
    const targetRows = () => session.itemBonusRows.filter(row => /monstros específicos/.test(row.label));
    expect(targetRows()).toHaveLength(3);
    expect(targetRows().every(row => row.display === '+25%' && row.note?.startsWith('Inativo para o alvo selecionado.'))).toBe(true);
    expect(session.totalSummary?.['p_monster'] ?? 0).toBe(0);
    expect(session.itemBonus['p_monster'] ?? 0).toBe(0);
    session.selectedMonster = target;
    session.onMonsterChange();
    await vi.advanceTimersByTimeAsync(1000);
    expect(targetRows()).toHaveLength(3);
    expect(targetRows().every(row => row.display === '+25%' && !row.note)).toBe(true);
    expect(session.totalSummary?.['p_monster']).toBe(25);
    session.selectedMonster = 1038;
    session.onMonsterChange();
    await vi.advanceTimersByTimeAsync(1000);
    expect(targetRows().every(row => row.note?.startsWith('Inativo para o alvo selecionado.'))).toBe(true);
    expect(session.totalSummary?.['p_monster'] ?? 0).toBe(0);
    session.dispose();
  });

  it.each([[0, 5], [7, 10], [8, 10], [9, 25]])('uses Motor refine +%i for inactive target bonuses', async (refine, expected) => {
    const { session, storage } = makeSession();
    storage.setItem('monster', '1038');
    storage.setItem('ro-set', JSON.stringify({ class: 4256, level: 200, jobLevel: 1,
      garment: 480956, garmentRefine: refine, garmentEnchant1: 315760 }));
    session.start();
    await vi.advanceTimersByTimeAsync(1500);
    session.selectedItemDesc = ItemTypeEnum.garmentEnchant1;
    session.onSelectItemDescription();
    const rows = session.itemBonusRows.filter(row => /monstros específicos/.test(row.label));
    expect(rows).toHaveLength(3);
    expect(rows.every(row => row.display === `+${expected}%` && !!row.note)).toBe(true);
    session.dispose();
  });

  it('uses the compared Motor refine for its inactive Q bonuses', async () => {
    const { session, storage } = makeSession();
    storage.setItem('monster', '1038');
    storage.setItem('ro-set', JSON.stringify({ class: 4256, level: 200, jobLevel: 1,
      garment: 480956, garmentRefine: 10, garmentEnchant1: 315760 }));
    session.start();
    await vi.advanceTimersByTimeAsync(1500);
    session.isEnableCompare = true;
    session.compareItemNames = [ItemTypeEnum.garment];
    session.model2 = { rawOptionTxts: [], garment: 480956, garmentRefine: 7, garmentEnchant1: 315759 };
    session.onCompareItemChange();
    await vi.advanceTimersByTimeAsync(1000);
    session.selectedCompareItemDesc = ItemTypeEnum.garmentEnchant1;
    session.onSelectItemDescription(true);
    expect(session.itemId).toBe(315759);
    const rows = session.itemBonusRows.filter(row => /monstros específicos/.test(row.label));
    expect(rows).toHaveLength(3);
    expect(rows.every(row => row.display === '+10%' && !!row.note)).toBe(true);
    expect(session.totalSummary2?.['p_monster'] ?? 0).toBe(0);
    session.dispose();
  });

  /**
   * Card `9lvALhlAS6Njj6z2pp6Q` (iukkeN): com um cajado de duas mãos na build principal, a
   * linha do escudo sumia da tela e não havia onde pôr o escudo da build comparada. Quem
   * responde pela linha agora é cada build; o `Calculator` só sabe da principal.
   */
  it('opens the shield row for the compared build alone, and keeps its shield in the numbers', async () => {
    const { session, storage } = makeSession();
    storage.setItem('ro-set', JSON.stringify({ class: 4255, level: 200, jobLevel: 1, weapon: 2019 }));
    session.start();
    await vi.advanceTimersByTimeAsync(1500);
    expect(session.hiddenMap.shield).toBe(true);
    expect(session.isCompareShieldShown).toBe(false);

    session.isEnableCompare = true;
    session.compareItemNames = [ItemTypeEnum.weapon, ItemTypeEnum.shield];
    session.model2 = { rawOptionTxts: [], weapon: 1623, shield: 2101 };
    expect(session.isCompareShieldShown).toBe(true);

    session.onCompareItemChange();
    await vi.advanceTimersByTimeAsync(1000);
    expect(session.model2[ItemTypeEnum.shield]).toBe(2101);

    // Uma arma de duas mãos dos dois lados fecha a linha de novo.
    session.model2 = { rawOptionTxts: [], weapon: 2019 };
    expect(session.isCompareShieldShown).toBe(false);
    session.dispose();
  });

  /**
   * Card `JyzsGnX6LBTsVMnCW4d2`: "falta colocar o escudo". The slot was there all along —
   * it was the empty main hand that hid it, because the row asked for a weapon before it
   * would grant the hand. A shield needs no weapon: `isAllowShield()` has always said yes
   * to a build with nothing equipped, and the engine counts a shield worn on one. The
   * off-hand *weapon* keeps that term, because a second weapon does need a first.
   */
  it('offers the shield with no weapon equipped, and still asks the off-hand weapon for one', async () => {
    const { session, storage } = makeSession();
    // 4254 is the Shadow Cross: a class that dual wields, so both rows are in play.
    storage.setItem('ro-set', JSON.stringify({ class: 4254, level: 200, jobLevel: 1 }));
    session.start();
    await vi.advanceTimersByTimeAsync(1500);

    expect(session.model.weapon).toBeFalsy();
    expect(session.hiddenMap.shield).toBe(false);
    expect(session.isShieldShown).toBe(true);
    expect(session.isLeftWeaponShown).toBe(false);
    session.dispose();
  });

  /**
   * The class rule and the weapon rule are separate: a Shadow Cross may put a weapon in
   * the off hand, and a katar still takes both of its hands.
   */
  it('denies the shield to a dual-wielding class holding a katar', async () => {
    const KATAR = 1250, SHIELD = 2101;
    const { session, storage } = makeSession();
    storage.setItem('monster', '1038');
    storage.setItem('ro-set', JSON.stringify({ class: 4254, level: 200, jobLevel: 1, weapon: KATAR, shield: SHIELD }));
    session.start();
    await vi.advanceTimersByTimeAsync(1500);

    expect(session.isAllowLeftWeaponByClass).toBe(true);
    expect(session.hiddenMap.shield).toBe(true);
    expect(session.isShieldShown).toBe(false);
    // Rule three of the card: the shield does not quietly stay on a two-handed build.
    expect(session.model.shield).toBeFalsy();
    session.dispose();
  });

  /**
   * Every firearm takes both hands, the Revólver included — the one the board's screenshot
   * caught still offering a shield. rAthena files all five as `Both_Hand` in
   * `db/re/item_db_equip.yml`.
   */
  it.each([
    ['revólver', 13100],
    ['rifle', 13150],
    ['metralhadora', 28225],
    ['espingarda', 13154],
    ['lança-granadas', 28226],
  ] as const)('denies the Insurgente’s shield with a %s', async (_name, weapon) => {
    const { session, storage } = makeSession();
    storage.setItem('monster', '1038');
    storage.setItem('ro-set', JSON.stringify({ class: 4215, level: 200, jobLevel: 1, weapon, shield: 2101 }));
    session.start();
    await vi.advanceTimersByTimeAsync(1500);

    expect(session.hiddenMap.shield).toBe(true);
    expect(session.isShieldShown).toBe(false);
    expect(session.model.shield).toBeFalsy();
    session.dispose();
  });
  /**
   * A arma da mão esquerda tinha a mesma limitação do escudo, pelo mesmo motivo: a linha era
   * só da build principal. Com um katar (duas mãos) na principal, "duas mãos contra uma mão
   * + adaga na esquerda" não dava para montar — e a adaga comparada ainda era despejada da
   * conta, porque `resolveOffHandEviction` recebia a resposta da build errada.
   */
  it('opens the off-hand weapon row for the compared build alone, and keeps its dagger in the numbers', async () => {
    const KATAR = 1299, DAGGER = 13083, OFF_HAND_DAGGER = 13068;
    const { session, storage } = makeSession();
    storage.setItem('ro-set', JSON.stringify({ class: 4254, level: 200, jobLevel: 1, weapon: KATAR }));
    session.start();
    await vi.advanceTimersByTimeAsync(1500);
    expect(session.isAllowLeftWeaponByClass).toBe(true);
    expect(session.isLeftWeaponShown).toBe(false);
    expect(session.isLeftWeaponOffered).toBe(false);

    session.isEnableCompare = true;
    session.compareItemNames = [ItemTypeEnum.weapon, ItemTypeEnum.leftWeapon];
    session.model2 = { rawOptionTxts: [], weapon: DAGGER, leftWeapon: OFF_HAND_DAGGER };
    expect(session.isCompareLeftWeaponShown).toBe(true);
    expect(session.isLeftWeaponOffered).toBe(true);

    session.onCompareItemChange();
    await vi.advanceTimersByTimeAsync(1000);
    // Oferecida na tela e contada no motor: as duas respostas são a mesma.
    expect(session.showCompareItemMap.leftWeapon).toBe(true);
    expect(session.model2[ItemTypeEnum.leftWeapon]).toBe(OFF_HAND_DAGGER);

    // Um katar na build comparada também fecha a linha: ele ocupa as duas mãos.
    session.model2 = { rawOptionTxts: [], weapon: KATAR };
    expect(session.isCompareLeftWeaponShown).toBe(false);
    session.dispose();
  });

  it('boots the real datasets, completes the solve and persists the existing autosave format', async () => {
    const { session, storage } = makeSession();
    session.start();
    await vi.advanceTimersByTimeAsync(1500);
    session.viewReady();
    await vi.advanceTimersByTimeAsync(300);
    expect(session.isInProcessingPreset).toBe(false);
    expect(session.isCalculating).toBe(false);
    expect(session.totalSummary?.calc?.totalAspd).toBeGreaterThan(0);
    expect(session.modelSummary).toBeDefined();
    expect(JSON.parse(storage.getItem('ro-set')!)).toHaveProperty('class', session.model.class);
    expect(session.getSnapshot()).toBeGreaterThan(0);
    session.dispose();
  });
  it('disposes pending initialization and does not publish late data', async () => {
    const { session } = makeSession();
    session.start(); session.dispose();
    const snapshot = session.getSnapshot();
    await vi.advanceTimersByTimeAsync(1500);
    expect(session.getSnapshot()).toBe(snapshot);
    expect(session.totalSummary).toBeUndefined();
  });

  it.each(['pre-rebalance', 'rebalance-2026-02'] as const)('hides preview catalogs and resets %s without shifting skill indices', async version => {
    const { session, storage, layout } = makeSession();
    storage.setItem('ro-set', JSON.stringify({ class: 4304, level: 250, jobLevel: 1,
      selectedAtkSkill: 'Shadow Torrent==10', rotation: ['Shadow Torrent==10'], activeSkillMap: { Surge: 5 }, skillFormulaVersion: version }));
    session.start();
    await vi.advanceTimersByTimeAsync(1500);
    const surge = session.activeSkills.findIndex(skill => skill.name === 'Surge');
    const names = session.activeSkills.map(skill => skill.name);
    const latamSkills = session.activeSkills.filter(skill => !skill.preview).map(skill => session.model.activeSkills[names.indexOf(skill.name)]);
    const previewItem = session.equipableItems.find(row => session.items[row.id]?.preRelease)!;
    expect(previewItem).toBeDefined();
    expect(session.model.activeSkills[surge]).toBe(5);
    layout.previews.set(false);
    await vi.advanceTimersByTimeAsync(1000);
    expect(session.model.skillFormulaVersion).toBe('current');
    expect(session.model.activeSkills[surge]).toBe(0);
    expect(session.activeSkills.map(skill => skill.name)).toEqual(names);
    expect(session.activeSkills.filter(skill => !skill.preview).map(skill => session.model.activeSkills[names.indexOf(skill.name)])).toEqual(latamSkills);
    expect(session.atkSkills.every(skill => !skill.preview)).toBe(true);
    expect(session.equipableItems.every(row => !session.items[row.id]?.preRelease)).toBe(true);
    expect(session.enchants.every(row => !session.items[Number(row.value)]?.preRelease)).toBe(true);
    expect(session.model.rotation).not.toContain('Shadow Torrent==10');
    expect(JSON.parse(storage.getItem('ro-set')!).activeSkillMap.Surge).toBe(0);
    layout.previews.set(true);
    expect(session.equipableItems.some(row => row.id === previewItem.id)).toBe(true);
    expect(session.atkSkills.some(skill => skill.name === 'Shadow Torrent')).toBe(true);
    expect(session.model.skillFormulaVersion).toBe('current');
    session.dispose();
  });

  it.each(['pre-rebalance', 'rebalance-2026-02'] as const)('keeps LATAM when importing %s with previews already off', async version => {
    const { session, storage, layout } = makeSession();
    layout.previews.set(false);
    storage.setItem('ro-set', JSON.stringify({ class: 4304, level: 250, jobLevel: 1,
      selectedAtkSkill: 'Shadow Torrent==10', rotation: ['Shadow Torrent==10'], activeSkillMap: { Surge: 5 }, skillFormulaVersion: version }));
    session.start();
    await vi.advanceTimersByTimeAsync(1500);
    expect(session.model.skillFormulaVersion).toBe('current');
    expect(session.model.rotation).not.toContain('Shadow Torrent==10');
    const surge = session.activeSkills.findIndex(skill => skill.name === 'Surge');
    expect(session.model.activeSkills[surge]).toBe(0);
    expect(session.atkSkills.every(skill => !skill.preview)).toBe(true);
    session.onSkillFormulaVersionChange(version);
    expect(session.model.skillFormulaVersion).toBe('current');
    session.dispose();
  });

  /** Both mounts of the selector read and write the version through `CalculatorLayout`. */
  it('mirrors the build version onto the layout and takes a write back from it', async () => {
    const { session, layout } = makeSession();
    session.start();
    await vi.advanceTimersByTimeAsync(1500);
    expect(layout.skillFormula.getSnapshot()).toBe('current');

    layout.setSkillFormula('rebalance-2026-02');
    await vi.advanceTimersByTimeAsync(1000);
    expect(session.model.skillFormulaVersion).toBe('rebalance-2026-02');
    expect(layout.skillFormula.getSnapshot()).toBe('rebalance-2026-02');

    // Turning previews off forces the baseline back, and the layout has to follow it
    // there: nothing in that path goes through the selector.
    layout.previews.set(false);
    await vi.advanceTimersByTimeAsync(1000);
    expect(session.model.skillFormulaVersion).toBe('current');
    expect(layout.skillFormula.getSnapshot()).toBe('current');
    session.dispose();
  });

  it('replaces cached skill fallbacks when deferred descriptions arrive', async () => {
    const id = 999_998;
    const { session, data } = makeSession({ skillDescriptions: Promise.resolve({ [id]: 'Descrição completa da habilidade' }) });
    const skill = { name: 'delayed-skill', label: 'Habilidade', icon: id, dropdown: [] };
    try {
      expect(session.buffTooltip(skill)).not.toContain('Descrição completa');
      expect(session.skillTooltip(skill)).not.toContain('Descrição completa');
      await data.loadSkillDescriptions();
      expect(session.buffTooltip(skill)).toContain('Descrição completa da habilidade');
      expect(session.skillTooltip(skill)).toContain('Descrição completa da habilidade');
    } finally {
      delete SKILL_DESC_BY_ID[id];
      session.dispose();
    }
  });

  it('uses English preview skill and buff descriptions while keeping condition summaries', () => {
    const { session } = makeSession();
    try {
      expect(session.skillTooltip({ name: 'Abyss Flame', icon: 6515, preview: true })).toContain('5 hits around the target and 3 around the caster');
      const crisis = previewBuffsForClass(ClassName.HyperNovice)[0];
      const html = session.buffTooltip(crisis);
      expect(html).toContain('Costs 50 AP and lasts 300 seconds.');
      expect(html).toContain('Max HP +75000, P.Atk +15, S.Matk +15');
      expect(html).toContain('The activation heal is not simulated.');
      expect(html).toContain('Preview kRO 275/60.');
      const chasing = previewBuffsForClass(ClassName.AbyssChaser)[0];
      expect(session.buffTooltip({ ...chasing, icon: 6512 })).toContain('Adds 2500% per skill level to Unlucky Rush');
      expect(session.buffTooltip({ ...chasing, icon: 6512 })).not.toContain('retreats');
    } finally {
      session.dispose();
    }
  });

  it('dá a cada classe o balão do seu próprio aplicador de [Pesadelo]', () => {
    const { session } = makeSession();
    try {
      const toggleOf = (job: Shinkiro | Shiranui) => job.activeSkills.find((s) => s.name === '_Nightmare_target')!;

      // O marcador tem o mesmo nome nas duas classes e só o ícone muda. Uma chave de cache
      // sem o ícone serviria a descrição da primeira classe aberta pelo resto da sessão —
      // a ordem das duas linhas abaixo é o teste.
      expect(session.buffTooltip(toggleOf(new Shinkiro()))).toContain('Kunai Distorcida');
      expect(session.buffTooltip(toggleOf(new Shiranui()))).toContain('Mahou da Escuridão');
    } finally {
      session.dispose();
    }
  });

  it('uses the chosen Betelgeuse HP in both builds without changing the database or other targets', async () => {
    const { session, storage } = makeSession();
    session.start();
    await vi.advanceTimersByTimeAsync(1500);
    session.selectedMonster = 20994;
    session.onMonsterChange();
    session.toggleStatsCompare();
    for (const hp of [500_000_000, 800_000_000, 1_100_000_000, 1_400_000_000, 1_700_000_000, 2_000_000_000]) {
      session.betelgeuseHp = hp;
      session.onBetelgeuseHpChange();
      await vi.advanceTimersByTimeAsync(1500);
      expect(session.totalSummary.monster.hp).toBe(hp);
      expect(session.totalSummary2.monster.hp).toBe(hp);
      expect(storage.getItem('betelgeuseHp')).toBe(String(hp));
    }
    expect(session.monsterDataMap[20994].stats.health).toBe(2_000_000_000);
    session.betelgeuseHp = 500_000_000;
    session.selectedMonster = 21067;
    session.onMonsterChange();
    await vi.advanceTimersByTimeAsync(1500);
    expect(session.totalSummary.monster.hp).toBe(session.monsterDataMap[21067].stats.health);
    session.dispose();
  });

  // A link is how somebody shows a number to somebody else, and the target, its Aliviar
  // level and the ticked Efeitos all move that number while living outside the build.
  it('opens a share link on the sender’s target, Aliviar level and Efeitos, and hands them on', async () => {
    const posted = readFileSync('src/app/replay/__tests__/fixtures/se-betelgeuse-firmamento-build.txt', 'utf8').trim();
    const battle = { monster: 20994, relieveLevel: 5, betelgeuseHp: 500_000_000, effects: ['Carta Jitterbug'] };
    const link = `https://calc.test/s/${encodeBuild(decodeShared(posted)!.preset, null, undefined, battle)}/`;

    const { session, storage } = makeSession();
    vi.stubGlobal('window', { location: new URL(link), history: { state: null, replaceState: vi.fn() } });
    session.start();
    await vi.advanceTimersByTimeAsync(3000);
    session.viewReady();
    await vi.advanceTimersByTimeAsync(1500);

    expect(session.selectedMonster).toBe(20994);
    expect(session.relieveLevel).toBe(5);
    expect(session.betelgeuseHp).toBe(500_000_000);
    expect(session.totalSummary.monster.hp).toBe(500_000_000);
    expect(session.chanceList.map((chance) => chance.name)).toEqual(expect.arrayContaining(['Carta Jitterbug', 'FOR Ancestral']));
    expect(session.selectedChances).toEqual(['Carta Jitterbug']);
    // The proc is in the number, not just ticked: the transform is worth about ×2.
    const { skillMaxDamage, effectedSkillDamageMax } = session.totalSummary.dmg;
    expect(effectedSkillDamageMax / skillMaxDamage).toBeGreaterThan(1.9);
    // Kept the way a pick in the target card is, so a refresh finds build and target together.
    expect(storage.getItem('monster')).toBe('20994');
    expect(storage.getItem('monsterRelieve')).toBe('5');

    session.openShareDialog();
    const again = decodeShared(readShareToken(session.shareUrl));
    expect(again?.battle).toEqual(battle);
    expect(again?.preset.class).toBe(session.model.class);
    session.dispose();
  });

  it('leaves this browser’s own target alone for a link minted before the target travelled', async () => {
    const posted = readFileSync('src/app/replay/__tests__/fixtures/se-betelgeuse-firmamento-build.txt', 'utf8').trim();
    const { session } = makeSession();
    session.selectedMonster = 20994;
    session.onMonsterChange();
    session.relieveLevel = 3;
    session.onRelieveLevelChange();
    vi.stubGlobal('window', { location: new URL(`https://calc.test/s/${posted}/`), history: { state: null, replaceState: vi.fn() } });
    session.start();
    await vi.advanceTimersByTimeAsync(3000);

    expect(session.model.class).toBe(decodeShared(posted)!.preset.class);
    expect(session.selectedMonster).toBe(20994);
    expect(session.relieveLevel).toBe(3);
    expect(session.selectedChances).toEqual([]);
    session.dispose();
  });

  it('offers Freyja Aliviar 0–8, resets a saved higher level and retains other targets’ 0–10', () => {
    const { session, storage } = makeSession();
    session.selectedMonster = 20994;
    session.relieveLevel = 10;
    expect(session.relieveLevelOptions.map((option) => option.value)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    session.selectedMonster = 21361;
    session.onMonsterChange();
    expect(session.isRelieveTarget).toBe(true);
    expect(session.relieveLevelOptions.map((option) => option.value)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(session.relieveLevelOptions.at(-1)?.label).toContain('80%');
    expect(session.relieveLevel).toBe(0);
    expect(storage.getItem('monster')).toBe('21361');
    session.dispose();
  });
  it.each(['success', 'offline'])('publishes the completed share link when shortening is %s', async (outcome) => {
    const { session } = makeSession();
    session.start();
    await vi.advanceTimersByTimeAsync(1500);
    const shortUrl = 'https://short.latam-tools.com.br/test12';
    vi.stubGlobal('fetch', outcome === 'success'
      ? vi.fn().mockResolvedValue(new Response(JSON.stringify({ short_url: shortUrl }), { status: 201 }))
      : vi.fn().mockRejectedValue(new Error('offline')));
    const rendered: { url: string; shortening: boolean }[] = [];
    const stop = session.subscribe(() => rendered.push({ url: session.shareUrl, shortening: session.shareShortening }));

    session.action(() => session.openShareDialog());
    const longUrl = session.shareUrl;
    expect(rendered.at(-1)?.shortening).toBe(true);
    await vi.advanceTimersByTimeAsync(0);

    expect(rendered.at(-1)).toEqual({ url: outcome === 'success' ? shortUrl : longUrl, shortening: false });
    stop();
    session.dispose();
  });
});

describe('item text follows the chosen language', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  // 28254 is 'Retalhadora Ilusional' in Portuguese and 'Illusion Butcher' in English —
  // a weapon whose two names share nothing, so a stale overlay cannot pass for a fresh one.
  const ILLUSION_BUTCHER = 28254;

  it('opens in Portuguese when that is what was chosen', async () => {
    const { session } = makeSession();
    session.start();
    await vi.advanceTimersByTimeAsync(1500);
    expect(session.items[ILLUSION_BUTCHER].name).toBe('Retalhadora Ilusional');
  });

  it('opens already in English for a reader who chose it', async () => {
    const { session, locale } = makeSession({}, 'en');
    // The entry awaits this before it renders anything, so the calculator never starts
    // against a language that is about to change (see mountApplication).
    await locale.ready;
    session.start();
    await vi.advanceTimersByTimeAsync(1500);
    expect(session.items[ILLUSION_BUTCHER].name).toBe('Illusion Butcher');
  });

  it('relabels the master map when the language changes', async () => {
    const { session, locale } = makeSession();
    session.start();
    await vi.advanceTimersByTimeAsync(1500);
    await locale.select('en');
    await vi.advanceTimersByTimeAsync(1500);
    expect(session.items[ILLUSION_BUTCHER].name).toBe('Illusion Butcher');
  });

  it('keeps the name the set scripts match on through a switch', async () => {
    const { session, locale } = makeSession();
    session.start();
    await vi.advanceTimersByTimeAsync(1500);
    const before = session.items[ILLUSION_BUTCHER].enName ?? session.items[ILLUSION_BUTCHER].name;
    await locale.select('en');
    await vi.advanceTimersByTimeAsync(1500);
    expect(session.items[ILLUSION_BUTCHER].enName).toBe(before);
  });

  it('reconciles a language chosen while the calculator was still booting', async () => {
    // What the first-run dialog does: it is answered over a calculator that is already
    // loading, so the names fetched at the start of initData are the wrong ones.
    const { session, locale } = makeSession();
    session.start();
    void locale.select('en');
    await vi.advanceTimersByTimeAsync(1500);
    expect(session.items[ILLUSION_BUTCHER].name).toBe('Illusion Butcher');
  });
});

/**
 * The comparison strip, through the real session: the panel's "+" and the tab buttons
 * only ever call these three, and what matters is that each tab keeps the rotation the
 * user left in it while everything outside the strip stays put.
 */
describe('rotation tabs', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  async function booted(saved?: Record<string, unknown>) {
    const made = makeSession();
    if (saved) made.storage.setItem('ro-set', JSON.stringify(saved));
    made.session.start();
    await vi.advanceTimersByTimeAsync(1500);
    made.session.viewReady();
    await vi.advanceTimersByTimeAsync(300);
    // Two real skills of whatever class booted, so the rotations below are castable and
    // survive the class pruning the same way a rotation the user built by hand does.
    const skills = made.session.atkSkills.filter(skill => !skill.isUtility).map(skill => skill.value);
    return { ...made, first: [skills[0], '__basic'], second: [skills[1]] };
  }

  it('starts on a single rotation, which costs the saved build nothing', async () => {
    const { session, storage } = await booted();

    expect(session.rotationTabCount).toBe(1);
    expect(session.activeRotationTab).toBe(0);
    expect(session.canAddRotationTab).toBe(true);
    expect(JSON.parse(storage.getItem('ro-set')!).rotationTabs).toEqual([]);

    session.dispose();
  });

  it('adds a second rotation, switches between them and keeps each one', async () => {
    const { session, first, second } = await booted();
    session.onRotationChange({ rotation: first, stacks: [] });

    session.onAddRotationTab();
    expect(session.rotationTabCount).toBe(2);
    expect(session.activeRotationTab).toBe(1);
    // A fresh tab starts empty, so the panel shows its "add a skill" state.
    expect(session.model.rotation).toEqual([]);

    session.onRotationChange({ rotation: second, stacks: [] });

    session.onSelectRotationTab(0);
    expect(session.activeRotationTab).toBe(0);
    expect(session.model.rotation).toEqual(first);

    session.onSelectRotationTab(1);
    expect(session.model.rotation).toEqual(second);

    session.dispose();
  });

  it('solves the rotation the open tab holds', async () => {
    const { session, first, second } = await booted();
    session.onRotationChange({ rotation: first, stacks: [] });
    await vi.advanceTimersByTimeAsync(600);
    expect(session.rotationView?.entries).toHaveLength(2);

    session.onAddRotationTab();
    session.onRotationChange({ rotation: second, stacks: [] });
    await vi.advanceTimersByTimeAsync(600);
    expect(session.rotationView?.entries.map(entry => entry.value)).toEqual(second);

    session.onSelectRotationTab(0);
    await vi.advanceTimersByTimeAsync(600);
    expect(session.rotationView?.entries).toHaveLength(2);

    session.dispose();
  });

  // The strip is a comparison, so the wait is the whole point of the complaint: the build
  // has not moved, only which rotation is on screen, and both were solvable before the
  // click. The switch therefore recalculates in the click's own tick and never raises the
  // "calculando" flag the debounced item pipeline raises on the way in.
  it('switches with no wait and no loading flag', async () => {
    const { session, first, second } = await booted();
    session.onRotationChange({ rotation: first, stacks: [] });
    session.onAddRotationTab();
    session.onRotationChange({ rotation: second, stacks: [] });
    await vi.advanceTimersByTimeAsync(1000);
    expect(session.isCalculating).toBe(false);

    session.onSelectRotationTab(0);

    // No timer advanced: the panel is already showing the other rotation's numbers.
    expect(session.isCalculating).toBe(false);
    expect(session.rotationView?.entries.map(entry => entry.value)).toEqual(first);
    const dps = session.rotationView?.cycle?.sustainedDps;

    session.onSelectRotationTab(1);
    expect(session.isCalculating).toBe(false);
    expect(session.rotationView?.entries.map(entry => entry.value)).toEqual(second);
    expect(session.rotationView?.cycle?.sustainedDps).not.toBe(dps);

    // And the same for the "+" and the "x", which also change which rotation is open.
    session.onAddRotationTab();
    expect(session.isCalculating).toBe(false);
    expect(session.rotationView?.entries ?? []).toHaveLength(0);

    session.onRemoveRotationTab(2);
    expect(session.isCalculating).toBe(false);
    expect(session.rotationView?.entries.map(entry => entry.value)).toEqual(second);

    session.dispose();
  });

  it('carries the whole strip through the autosave and reopens on the same tab', async () => {
    const { session, storage, first, second } = await booted();
    session.onRotationChange({ rotation: first, stacks: [] });
    session.onAddRotationTab();
    session.onRotationChange({ rotation: second, stacks: [] });
    await vi.advanceTimersByTimeAsync(1000);
    const saved = JSON.parse(storage.getItem('ro-set')!);
    session.dispose();

    expect(saved.rotationTab).toBe(1);
    expect(saved.rotationTabs.map((tab: { rotation: string[] }) => tab.rotation)).toEqual([first, second]);

    const reopened = await booted(saved);
    expect(reopened.session.rotationTabCount).toBe(2);
    expect(reopened.session.activeRotationTab).toBe(1);
    expect(reopened.session.model.rotation).toEqual(second);
    reopened.session.onSelectRotationTab(0);
    expect(reopened.session.model.rotation).toEqual(first);
    reopened.session.dispose();
  });

  it('closing the last extra rotation leaves the build as it started', async () => {
    const { session, first, second } = await booted();
    session.onRotationChange({ rotation: first, stacks: [] });
    session.onAddRotationTab();
    session.onRotationChange({ rotation: second, stacks: [] });

    session.onRemoveRotationTab(1);

    expect(session.rotationTabCount).toBe(1);
    expect(session.model.rotation).toEqual(first);
    expect(session.model.rotationTabs).toEqual([]);

    session.dispose();
  });
});

/**
 * The Acertos a rotation row keeps, through the real session.
 *
 * A catalog entry's `name` is the engine's key and several entries can share it, told
 * apart only by `value`: Chuva de Meteoritos ships as two rows, and the explosion's value
 * is "Meteor Storm Buster (Explosão)==10" on an entry whose `name` is plain "Meteor Storm
 * Buster". Resolving that row by the name in front of `==` found nothing, and finding
 * nothing is indistinguishable from "this skill has no counter", so the picker offered
 * 1..6 and then dropped every pick above 1 — card ArW4NZ4HUERKHTYBeksi, reported by
 * Frimel. Both rows are checked, so the next by-name shortcut fails on the one that
 * already worked too.
 */
describe('the Acertos a rotation row keeps', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  /** Hiperaprendiz (4307) with one Chuva de Meteoritos row, at the level asked for. */
  async function booted(value: string) {
    const made = makeSession();
    made.storage.setItem('ro-set', JSON.stringify({ class: 4307, level: 250, jobLevel: 50,
      selectedAtkSkill: value, rotation: [value] }));
    made.session.start();
    await vi.advanceTimersByTimeAsync(1500);
    made.session.viewReady();
    await vi.advanceTimersByTimeAsync(300);
    return made;
  }

  const ROWS = [
    { row: 'queda', skill: 'Meteor Storm Buster' },
    { row: 'explosão', skill: 'Meteor Storm Buster (Explosão)' },
  ];

  // Nv10 offers six meteoritos and Nv4 four, so the pick is exercised at two different
  // ceilings rather than only at the top one. Both are written out rather than computed:
  // restating the engine's own rule here would make this spec follow a wrong rule instead
  // of catching it, and the ceiling has its own pin against the client's table in
  // scattered-hits.spec.ts.
  describe.each(ROWS)('$row', ({ skill }) => {
    it.each([[10, 3, [1, 2, 3, 4, 5, 6]], [4, 2, [1, 2, 3, 4]]] as const)(
      'keeps the pick the player made at Nv%i', async (level, pick, offered) => {
        const { session } = await booted(`${skill}==${level}`);

        expect(session.rotationView?.entries[0].stackOptions.map(option => option.value)).toEqual([...offered]);

        session.onSkillStackChange({ index: 0, stack: pick });
        await vi.advanceTimersByTimeAsync(300);

        expect(session.model.rotationStacks?.[0]).toBe(pick);
        expect(session.rotationView?.entries[0].stackCount).toBe(pick);

        session.dispose();
      });

    it('prices every meteorito the player picked, not just the first', async () => {
      const { session } = await booted(`${skill}==10`);
      const one = session.rotationView!.entries[0].damage;

      session.onSkillStackChange({ index: 0, stack: 3 });
      await vi.advanceTimersByTimeAsync(300);

      // Each meteorito is its own packet against the target's DEFM, so three of them are
      // three times one — the picker is worth nothing if the damage does not follow it.
      expect(one).toBeGreaterThan(0);
      expect(session.rotationView!.entries[0].damage).toBe(one * 3);

      session.dispose();
    });
  });
});

/**
 * Saving, through the real session. "Salvar" forks into substituir / nova simulação once
 * there is something to write over; substituir reuses the Simulações grid as a picker.
 */
describe('save dialog — the substituir / nova simulação fork', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  async function booted() {
    const made = makeSession();
    made.session.start();
    await vi.advanceTimersByTimeAsync(1500);
    made.session.viewReady();
    await vi.advanceTimersByTimeAsync(300);
    return made;
  }

  /** Answers the one confirmation an overwrite raises. */
  async function confirmed(confirmations: Confirmations, run: () => Promise<void>, accept = true) {
    const done = run();
    await vi.advanceTimersByTimeAsync(0);
    confirmations.resolve(accept);
    await done;
  }

  const saves = (storage: { getItem: (key: string) => string | null }) =>
    JSON.parse(storage.getItem('ro-saves') ?? '[]') as { id: string; name: string; preset: { level: number } }[];

  /** The first save, made the only way available before there is anything to replace. */
  async function withOneSave(level: number) {
    const made = await booted();
    made.session.openSaveDialog();
    made.session.saveName = 'Build do Batuta';
    made.session.model.level = level;
    await made.session.confirmSave();
    return { ...made, first: saves(made.storage)[0] };
  }

  it('goes straight to the name dialog while there is nothing to write over', async () => {
    const { session, storage } = await booted();

    session.openSaveDialog();
    expect(session.showSaveChoiceDialog).toBe(false);
    expect(session.showSaveDialog).toBe(true);

    session.saveName = 'Primeira';
    await session.confirmSave();

    expect(saves(storage).map(s => s.name)).toEqual(['Primeira']);
    expect(session.showSaveDialog).toBe(false);

    session.dispose();
  });

  it('asks which of the two once a save exists, and opens neither dialog by itself', async () => {
    const { session } = await withOneSave(150);

    session.openSaveDialog();

    expect(session.showSaveChoiceDialog).toBe(true);
    expect(session.showSaveDialog).toBe(false);
    expect(session.showSavesDialog).toBe(false);

    session.dispose();
  });

  it('"nova simulação" on the fork is the name dialog, prefilled as it always was', async () => {
    const { session } = await withOneSave(150);
    session.openSaveDialog();

    session.chooseNewSim();

    expect(session.showSaveChoiceDialog).toBe(false);
    expect(session.showSaveDialog).toBe(true);
    expect(session.saveName).toBe(translate(DEFAULT_CATALOG, 'cs.saveNameDefault',
      { label: session.classLabel(session.model.class), level: session.model.level }));

    session.dispose();
  });

  it('"substituir" on the fork opens the Simulações grid as a picker', async () => {
    const { session } = await withOneSave(150);
    session.openSaveDialog();

    session.chooseReplaceSim();

    expect(session.showSaveChoiceDialog).toBe(false);
    expect(session.showSavesDialog).toBe(true);
    expect(session.isReplacingSim).toBe(true);

    session.dispose();
  });

  it('opening Simulações on its own is the ordinary dialog, not the picker', async () => {
    const { session } = await withOneSave(150);
    session.openSaveDialog();
    session.chooseReplaceSim();

    session.openSavesDialog();

    expect(session.isReplacingSim).toBe(false);

    session.dispose();
  });

  it('writes the build over the picked card, keeping its name and leaving no second save', async () => {
    const { session, storage, confirmations, first } = await withOneSave(150);
    expect(first.preset.level).toBe(150);

    session.openSaveDialog();
    session.chooseReplaceSim();
    session.model.level = 200;
    // Nothing is typed in this mode, and the prefill must not leak into the save.
    session.saveName = '';
    await confirmed(confirmations, () => session.replaceSavedSim(session.savedSims[0]));

    const after = saves(storage);
    expect(after).toHaveLength(1);
    expect(after[0]).toMatchObject({ id: first.id, name: 'Build do Batuta' });
    expect(after[0].preset.level).toBe(200);
    expect(session.showSavesDialog).toBe(false);

    session.dispose();
  });

  it('keeps the save as it was when the overwrite is refused', async () => {
    const { session, storage, confirmations, first } = await withOneSave(150);

    session.openSaveDialog();
    session.chooseReplaceSim();
    session.model.level = 200;
    await confirmed(confirmations, () => session.replaceSavedSim(session.savedSims[0]), false);

    expect(saves(storage)[0].preset.level).toBe(150);
    expect(saves(storage)[0].id).toBe(first.id);
    expect(session.showSavesDialog).toBe(true);

    session.dispose();
  });

  it('says the save is gone instead of recreating it when it vanished mid-pick', async () => {
    const { session, storage, messages, confirmations } = await withOneSave(150);

    session.openSaveDialog();
    session.chooseReplaceSim();
    const picked = session.savedSims[0];
    // What another tab deleting it looks like from here: the card is still on screen.
    storage.setItem('ro-saves', '[]');
    await confirmed(confirmations, () => session.replaceSavedSim(picked));

    expect(saves(storage)).toHaveLength(0);
    expect(messages.getSnapshot().at(-1)).toMatchObject({ severity: 'error', summary: translate(DEFAULT_CATALOG, 'cs.replaceGone') });

    session.dispose();
  });

  it('repaints once the overwrite lands, so the picker does not sit over a written save', async () => {
    const { session, confirmations } = await withOneSave(150);

    session.openSaveDialog();
    session.chooseReplaceSim();
    const before = session.getSnapshot();
    await confirmed(confirmations, () => session.replaceSavedSim(session.savedSims[0]));

    // The template drops the promise this returns, so the session has to publish the
    // change itself; without it ro-saves holds the new content behind an open dialog.
    expect(session.getSnapshot()).toBeGreaterThan(before);

    session.dispose();
  });
});

describe('comparing a saved simulation', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  /** A named save as `SavedSimulationStore.upsert` writes it. */
  const savedSim = (name: string, classId: number, preset: Record<string, unknown>) =>
    ({ id: name, name, classId, savedAt: 1, preset: { class: classId, level: 250, jobLevel: 55, ...preset } });

  async function booted(saves: unknown[], current: Record<string, unknown>) {
    const made = makeSession();
    made.storage.setItem('ro-saves', JSON.stringify(saves));
    made.storage.setItem('ro-set', JSON.stringify(current));
    made.session.start();
    await vi.advanceTimersByTimeAsync(1500);
    made.session.openSavesDialog();
    return made;
  }

  it('brings the save in as the comparison and leaves the build on screen alone', async () => {
    const { session } = await booted(
      [savedSim('Comparada', 4252, { weapon: 1291, weaponRefine: 12, str: 130 })],
      { class: 4252, level: 250, jobLevel: 55, weapon: 1250, weaponRefine: 0, str: 90 });

    session.compareSavedSim(session.savedSims[0]);
    await vi.advanceTimersByTimeAsync(1500);

    expect(session.isEnableCompare).toBe(true);
    expect(session.model2).toMatchObject({ weapon: 1291, weaponRefine: 12, str: 130 });
    // The build on screen keeps its own weapon and stats: this is a comparison, not a load.
    expect(session.model).toMatchObject({ weapon: 1250, str: 90 });
    // And the dialog closes, so the comparison it just applied is visible.
    expect(session.showSavesDialog).toBe(false);

    session.dispose();
  });

  it('refuses a save of another class, and the card icon reads the same gate', async () => {
    const { session } = await booted(
      [savedSim('Outra classe', 4257, { weapon: 1291 })],
      { class: 4252, level: 250, jobLevel: 55, weapon: 1250 });

    expect(session.canCompareSavedSim(session.savedSims[0])).toBe(false);
    session.compareSavedSim(session.savedSims[0]);
    await vi.advanceTimersByTimeAsync(1500);

    expect(session.isEnableCompare).toBe(false);
    // The dialog stays open: nothing happened, so there is nothing to go and look at.
    expect(session.showSavesDialog).toBe(true);

    session.dispose();
  });

  it('replaces the comparison that was already up instead of merging into it', async () => {
    const { session } = await booted(
      [savedSim('Nova', 4252, { weapon: 1291, weaponRefine: 12 }),
        savedSim('Antiga', 4252, { armor: 15000, armorRefine: 9 })],
      { class: 4252, level: 250, jobLevel: 55, weapon: 1250 });

    session.compareSavedSim(session.savedSims[1]);
    await vi.advanceTimersByTimeAsync(1500);
    expect(session.model2).toMatchObject({ armor: 15000, armorRefine: 9 });

    session.openSavesDialog();
    session.compareSavedSim(session.savedSims[0]);
    await vi.advanceTimersByTimeAsync(1500);
    expect(session.model2).toMatchObject({ weapon: 1291, weaponRefine: 12 });
    // Every comparable slot comes from the new save, so the old one's armour is gone.
    expect(session.model2['armor']).toBeNull();

    session.dispose();
  });

  it('keeps the comparison in the autosave, so a refresh still shows it', async () => {
    const { session, storage } = await booted(
      [savedSim('Comparada', 4252, { weapon: 1291, weaponRefine: 12 })],
      { class: 4252, level: 250, jobLevel: 55, weapon: 1250 });

    session.compareSavedSim(session.savedSims[0]);
    await vi.advanceTimersByTimeAsync(1500);

    expect(JSON.parse(storage.getItem('ro-set-compare')!).model2).toMatchObject({ weapon: 1291 });

    session.dispose();
  });

  it('does not offer the off-hand slot to a class that has no off hand', async () => {
    const { session } = await booted(
      [savedSim('Comparada', 4252, { weapon: 1291, leftWeapon: 1250 })],
      { class: 4252, level: 250, jobLevel: 55 });

    session.compareSavedSim(session.savedSims[0]);
    await vi.advanceTimersByTimeAsync(1500);

    expect(session.isAllowLeftWeaponByClass).toBe(false);
    expect(session.compareItemNames).not.toContain(ItemTypeEnum.leftWeapon);

    session.dispose();
  });
});

describe('the buff rows a class is offered', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  const COMET_AMP = 'Comet Amp';
  const CONCENTRATION = 'Improve Concentration';
  const BRAGI = "Bragi's Poem";
  const WARLOCK = 6;
  const HIGH_WIZARD = 4010;
  const TROUBADOUR = 4263;
  const SOUL_REAPER = 3;
  const sharedRowOf = (session: CalculatorSession, name: string) => session.skillBuffs.find(buff => buff.name === name)!;
  const sharedRow = (session: CalculatorSession) => sharedRowOf(session, COMET_AMP);
  const indexOfShared = (session: CalculatorSession, name = COMET_AMP) => session.skillBuffs.findIndex(buff => buff.name === name);
  const indexOfActive = (session: CalculatorSession, name = COMET_AMP) => session.activeSkills.findIndex(skill => skill.name === name);
  const load = async (set: Record<string, unknown>) => {
    const { session, storage } = makeSession();
    storage.setItem('ro-set', JSON.stringify({ level: 200, jobLevel: 60, int: 130, ...set }));
    session.start();
    await vi.advanceTimersByTimeAsync(1500);

    return session;
  };

  it('hides the shared Cometa row for a Warlock, who has his own', async () => {
    const { session, storage } = makeSession();
    storage.setItem('ro-set', JSON.stringify({ class: WARLOCK, level: 200, jobLevel: 60, int: 130 }));
    session.start();
    await vi.advanceTimersByTimeAsync(1500);

    expect(session.supersededBuffs.has(COMET_AMP)).toBe(true);
    expect(session.isMonsterDebuffRow(sharedRow(session))).toBe(false);
    expect(session.activeSkills.filter(skill => skill.isDebuff && skill.name === COMET_AMP)).toHaveLength(1);

    session.dispose();
  });

  it('keeps it for a class that only receives the debuff', async () => {
    const { session, storage } = makeSession();
    storage.setItem('ro-set', JSON.stringify({ class: HIGH_WIZARD, level: 200, jobLevel: 60, int: 130 }));
    session.start();
    await vi.advanceTimersByTimeAsync(1500);

    expect(session.supersededBuffs.has(COMET_AMP)).toBe(false);
    expect(session.isMonsterDebuffRow(sharedRow(session))).toBe(true);
    expect(session.activeSkills.some(skill => skill.name === COMET_AMP)).toBe(false);

    session.dispose();
  });

  // A build saved while the shared row was the one on screen must not lose its 50%.
  it('moves a saved shared selection onto the class row that replaces it', async () => {
    const { session, storage } = makeSession();
    storage.setItem('ro-set', JSON.stringify({ class: WARLOCK, level: 200, jobLevel: 60, int: 130,
      skillBuffMap: { [COMET_AMP]: 1 } }));
    session.start();
    await vi.advanceTimersByTimeAsync(1500);

    expect(session.model.skillBuffs[indexOfShared(session)]).toBe(0);
    expect(session.model.activeSkills[indexOfActive(session)]).toBe(1);

    session.dispose();
  });

  it('leaves the class row alone when it is already on', async () => {
    const { session, storage } = makeSession();
    storage.setItem('ro-set', JSON.stringify({ class: WARLOCK, level: 200, jobLevel: 60, int: 130,
      skillBuffMap: { [COMET_AMP]: 1 }, activeSkillMap: { [COMET_AMP]: 1 } }));
    session.start();
    await vi.advanceTimersByTimeAsync(1500);

    expect(session.model.skillBuffs[indexOfShared(session)]).toBe(0);
    expect(session.model.activeSkills[indexOfActive(session)]).toBe(1);

    session.dispose();
  });

  /**
   * The card's own two examples, on the "Buffs" side of the same rule: the Maestro casts
   * Concentrar (down the Arqueiro line) and Poema de Bragi, so both belong under
   * "Habilidades e efeitos ativos" and neither may still be listed under "Buffs".
   */
  it('hides the shared Concentrar and Poema de Bragi rows for a Maestro, who casts both', async () => {
    const session = await load({ class: TROUBADOUR });

    for (const name of [CONCENTRATION, BRAGI]) {
      expect(session.supersededBuffs.has(name), name).toBe(true);
      expect(session.isSharedBuffRow(sharedRowOf(session, name)), name).toBe(false);
      expect(session.activeSkills.filter(skill => skill.name === name), name).toHaveLength(1);
    }

    session.dispose();
  });

  it('keeps Concentrar under "Buffs" for a class that only receives it', async () => {
    const session = await load({ class: HIGH_WIZARD });

    expect(session.supersededBuffs.has(CONCENTRATION)).toBe(false);
    expect(session.isSharedBuffRow(sharedRowOf(session, CONCENTRATION))).toBe(true);
    expect(session.activeSkills.some(skill => skill.name === CONCENTRATION)).toBe(false);

    session.dispose();
  });

  // Builds saved while Concentrar was a shared-only row (between PR #135 and this change)
  // name it under `skillBuffMap`; the level has to land on the class row that replaced it.
  it('moves a saved shared buff level onto the class row that replaces it', async () => {
    const session = await load({ class: TROUBADOUR, skillBuffMap: { [CONCENTRATION]: 7 } });

    expect(session.model.skillBuffs[indexOfShared(session, CONCENTRATION)]).toBe(0);
    expect(session.model.activeSkills[indexOfActive(session, CONCENTRATION)]).toBe(7);

    session.dispose();
  });

  // Older builds, saved while the Arqueiro line had its own row, name it under
  // `activeSkillMap` instead — and that is the row again, so the level is simply read.
  it('reads a saved class level straight back', async () => {
    const session = await load({ class: TROUBADOUR, activeSkillMap: { [CONCENTRATION]: 10 } });

    expect(session.model.activeSkills[indexOfActive(session, CONCENTRATION)]).toBe(10);
    expect(session.model.skillBuffs[indexOfShared(session, CONCENTRATION)]).toBe(0);

    session.dispose();
  });

  it('leaves a shared level alone for a class that has no row of its own', async () => {
    const session = await load({ class: HIGH_WIZARD, skillBuffMap: { [CONCENTRATION]: 7 } });

    expect(session.model.skillBuffs[indexOfShared(session, CONCENTRATION)]).toBe(7);

    session.dispose();
  });

  /**
   * Espírito da Fada is why the carry is written in terms of the bonus rather than the stored
   * number. The shared row is a yes/no whose "Sim" is stored as 1; the class row is a
   * ten-level ladder whose 1 is Nv 1 (MATK +10). Carrying the number across would read the
   * saved build as Nv 1 and quietly drop 40 MATK — what the two have in common is the bonus
   * the shared "Sim" grants, which on the class ladder is Nv 5.
   */
  it('carries a saved shared selection by what it grants, not by its stored number', async () => {
    const session = await load({ class: SOUL_REAPER, skillBuffMap: { 'Fairy Soul': 1 } });
    const classRow = session.activeSkills.find(skill => skill.name === 'Fairy Soul')!;
    const carried = session.model.activeSkills[indexOfActive(session, 'Fairy Soul')];

    expect(session.model.skillBuffs[indexOfShared(session, 'Fairy Soul')]).toBe(0);
    expect(classRow.dropdown.find(option => option.value === carried)!.bonus)
      .toEqual(sharedRowOf(session, 'Fairy Soul').dropdown.find(option => option.value === 1)!.bonus);
    expect(carried).toBe(5);

    session.dispose();
  });
});

/**
 * A Bônus Aleatório is not part of the item's script, so the per-slot bonus the
 * description panel reads never carried it — the engine keeps every roll under one
 * `extra` source. The player attaches a roll to a piece, though, and then looks for it on
 * that piece: "coloquei esses 8% da imagem, não aparecem nos detalhes do equip"
 * (issues.latam-tools.com.br/t/SSAkqqrzgSWYTsxCH711, by Desordeirando/Fabrino/Fanficno).
 */
describe('Descrições dos Itens — the piece lists its own Bônus Aleatórios', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  /** The reporter's shadow gauntlet, and a Renegado to wear it. */
  const SHADOW_CHASER = 4;
  const MANOPLA_DO_DESEJO = 24527;
  // By name, not by number: the enum appends new positions to keep saved builds stable,
  // so a hardcoded 20 would keep passing while writing into some other slot.
  const rolls = (first?: string, second?: string) => {
    const list = Array(ItemOptionNumber.SD_Wp_2 + 1).fill(null);
    list[ItemOptionNumber.SD_Wp_1] = first ?? null;
    list[ItemOptionNumber.SD_Wp_2] = second ?? null;
    return list;
  };

  const rowsFor = async (rawOptionTxts: (string | null)[], customAttachments?: Record<string, unknown>) => {
    const { session, storage } = makeSession();
    storage.setItem('ro-set', JSON.stringify({
      class: SHADOW_CHASER, level: 200, jobLevel: 1,
      shadowWeapon: MANOPLA_DO_DESEJO, shadowWeaponRefine: 9, rawOptionTxts, customAttachments,
    }));
    session.start();
    await vi.advanceTimersByTimeAsync(1500);
    session.selectedItemDesc = ItemTypeEnum.shadowWeapon;
    session.onSelectItemDescription();
    const rows = session.itemBonusRows.filter(row => row.note === 'Bônus Aleatório desta peça.');
    session.dispose();

    return rows;
  };

  it('lists the reporter\'s Vel.Atq +5 % on the gauntlet it was rolled on', async () => {
    expect(await rowsFor(rolls('aspdPercent:5'))).toEqual([
      { label: 'Vel.Atq %', display: '+5%', isSkill: false, note: 'Bônus Aleatório desta peça.' },
    ]);
  });

  it('lists both of the slot\'s positions, the second one included', async () => {
    const rows = await rowsFor(rolls('aspdPercent:5', 'hp:120'));
    expect(rows.map(row => `${row.label} ${row.display}`)).toEqual(['Vel.Atq % +5%', 'HP máx. +120']);
  });

  it('lists the SP-cost roll, which is the one the picker writes with a sign', async () => {
    // See option-scripts.ts for why this one used to be dropped whole.
    const rows = await rowsFor(rolls('spCostPercent:-15'));
    expect(rows.map(row => `${row.label} ${row.display}`)).toEqual(['Custo de SP das habilidades -15%']);
  });

  it('reads the rolls of a Custom Item Studio piece, which keeps them elsewhere', async () => {
    // A studio piece stores its rolls in its attachment's `bas`, not in `rawOptionTxts`;
    // `customOptionScripts` is the engine's side of the same store.
    const rows = await rowsFor(rolls(), {
      shadowWeapon: { itemId: MANOPLA_DO_DESEJO, cards: [], enchants: [], bas: ['aspdPercent:7'] },
    });
    expect(rows.map(row => `${row.label} ${row.display}`)).toEqual(['Vel.Atq % +7%']);
  });

  it('says nothing on a piece with no roll on it', async () => {
    expect(await rowsFor(rolls())).toEqual([]);
  });
});

describe('RO Stars mode', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  const GUNGNIR = 1418;
  const rosArtifact = (key: DataKey) => {
    const manifest = JSON.parse(readFileSync('src/assets/data-manifest.json', 'utf8')) as DataManifest;
    return Promise.resolve(JSON.parse(readFileSync(join('src', manifestPath(manifest, key)), 'utf8')));
  };

  async function booted() {
    const made = makeSession({ rosData: rosArtifact('rosData'), rosSkillTrees: rosArtifact('rosSkillTrees'), rosSkillText: rosArtifact('rosSkillText') });
    made.session.start();
    await vi.advanceTimersByTimeAsync(1500);
    made.session.viewReady();
    await vi.advanceTimersByTimeAsync(300);
    return made;
  }
  type Made = Awaited<ReturnType<typeof booted>>;

  async function switchTo(session: Made['session'], ros: boolean) {
    const done = session.setRosMode(ros);
    // The first visit imports the rules, which no fake timer moves along.
    await vi.waitFor(async () => { await vi.advanceTimersByTimeAsync(50); expect(session.rosMode).toBe(ros); }, { timeout: 20_000 });
    await vi.advanceTimersByTimeAsync(1500);
    await done;
  }

  it('opens an empty build of the tournament, and gives the normal one back as it was', async () => {
    const { session, storage } = await booted();
    session.model.str = 77;
    // An empty rotation is given the class's first skill by any load, a refresh included.
    session.onRotationChange({ rotation: [session.model.selectedAtkSkill], stacks: [0] });
    session.updateItemEvent.next(1);
    await vi.advanceTimersByTimeAsync(500);
    const before = { build: storage.getItem('ro-set'), damage: JSON.stringify(session.totalSummary.dmg), classId: session.model.class };

    await switchTo(session, true);
    expect(session.model).toMatchObject({ rosMode: 1, level: 170, jobLevel: 60, str: 1, pow: 0 });
    session.model.str = 100;
    session.updateItemEvent.next(1);
    await vi.advanceTimersByTimeAsync(500);
    expect(storage.getItem('ro-set')).toBe(before.build);
    expect(JSON.parse(storage.getItem('ro-set-ros')!)).toMatchObject({ rosMode: 1, str: 100 });

    await switchTo(session, false);
    expect(session.model).toMatchObject({ class: before.classId, str: 77, rosMode: 0 });
    expect(storage.getItem('ro-set')).toBe(before.build);
    expect(JSON.stringify(session.totalSummary.dmg)).toBe(before.damage);

    await switchTo(session, true);
    expect(session.model.str).toBe(100);
    session.dispose();
  });

  it('prices what the build wears, and sells the class only what it can use', async () => {
    const { session } = await booted();
    await switchTo(session, true);
    const bill = session.ros.cart!.total;
    session.model.weapon = GUNGNIR;
    session.model.weaponRefine = 2;
    session.updateItemEvent.next(1);
    await vi.advanceTimersByTimeAsync(800);
    const { cart } = session.ros;
    expect(cart!.total - bill).toBe(cart!.shops.flatMap(({ lines }) => lines).find(({ id }) => id === GUNGNIR)!.subtotal + 2 * 5000);
    session.dispose();
  });

  it('sets the passives to the level the tree gave them, and lists only the learned ones', async () => {
    const { session } = await booted();
    await switchTo(session, true);
    const learned = () => session.passiveSkills
      .map((skill, i) => ({ skill, value: session.model.passiveSkills[i] }))
      .filter(({ skill }) => session.isSkillVisible(skill));
    const isFixed = () => learned().every(({ skill }) => (skill as { rosFixed?: boolean }).rosFixed);
    expect(learned().length).toBeGreaterThan(1);
    expect(isFixed()).toBe(false);

    await session.openRosTree();
    const tree = session.ros.treeOf(session.model.class)!;
    const passive = session.passiveSkills.map(({ name }) => tree.byId.get(SKILL_ID_BY_NAME[name]))
      .find((skill) => skill && skill.maxLevel >= 3 && !skill.requires.length && !skill.quest && !skill.blocked)!;
    session.onRosTreeChange({ [passive.id]: 3 });
    session.closeRosTree();
    expect(learned().map(({ skill, value }) => [SKILL_ID_BY_NAME[skill.name], value])).toEqual([[passive.id, 3]]);
    expect(isFixed()).toBe(true);

    session.onRosTreeChange({ [passive.id]: 2 });
    session.closeRosTree();
    expect(learned().map(({ value }) => value)).toEqual([2]);
    session.dispose();
  });

  it('opens a link on the opponent it was made against, without keeping either build of theirs', async () => {
    const opponent = { class: 11, rosMode: 1, level: 170, jobLevel: 60, vit: 120, shield: 2153, passiveSkillMap: { 'Auto Guard': 10 } };
    const link = `https://calc.test/s/${encodeBuild({ class: 2, rosMode: 1, level: 170, jobLevel: 60, dex: 120, weapon: 1719, ammo: 1750 }, null, undefined, { opponent })}/`;
    const made = makeSession({ rosData: rosArtifact('rosData'), rosSkillTrees: rosArtifact('rosSkillTrees'), rosSkillText: rosArtifact('rosSkillText') });
    const { session } = made;
    vi.stubGlobal('window', { location: new URL(link), history: { state: null, replaceState: vi.fn() } });
    session.start();
    await vi.waitFor(async () => { await vi.advanceTimersByTimeAsync(50); expect(session.pvpSummary).toBeTruthy(); }, { timeout: 20_000 });

    expect(session.pvpTargets.map(({ name }) => name)).toEqual([session.selectedPvpTarget!.name]);
    expect(session.pvpSummary.dmg.skillBlockChance).toBe(30);
    expect(session.savedSims).toEqual([]);

    session.openShareDialog();
    expect(decodeShared(readShareToken(session.shareUrl))?.battle?.opponent).toMatchObject({ class: 11, vit: 120 });
    session.selectedPvpTargetId = null;
    session.openShareDialog();
    expect(decodeShared(readShareToken(session.shareUrl))?.battle?.opponent).toBeUndefined();
    session.dispose();
  });

  const TARGET = { class: 11, rosMode: 1, level: 170, jobLevel: 60, vit: 120, shield: 2153, passiveSkillMap: { 'Auto Guard': 10 } };
  const ATTACKER = { class: 11, rosMode: 1, level: 170, jobLevel: 60, str: 120, weapon: GUNGNIR };
  /** A tab over `stored`, opened on `link` when given, with the events another tab would send it. */
  async function openTab(stored: Record<string, string>, link?: string, ros = true) {
    const made = makeSession({ rosData: rosArtifact('rosData'), rosSkillTrees: rosArtifact('rosSkillTrees'), rosSkillText: rosArtifact('rosSkillText') });
    for (const [key, value] of Object.entries(stored)) made.storage.setItem(key, value);
    const listeners = new Map<string, (event: any) => void>();
    vi.stubGlobal('window', {
      location: new URL(link ?? 'https://calc.test/#/'), history: { state: null, replaceState: vi.fn() },
      addEventListener: (type: string, listener: () => void) => listeners.set(type, listener), removeEventListener: (type: string) => listeners.delete(type),
    });
    made.session.start();
    await vi.waitFor(async () => { await vi.advanceTimersByTimeAsync(50); expect(made.session.totalSummary?.dmg).toBeTruthy(); expect(made.session.rosMode).toBe(ros); }, { timeout: 20_000 });
    await vi.advanceTimersByTimeAsync(1500);
    made.session.viewReady();
    await vi.advanceTimersByTimeAsync(300);
    return { ...made, listeners, dispatch: (type: string, event = {}) => listeners.get(type)!(event) };
  }
  const linkTo = (battle: Parameters<typeof encodeBuild>[3]) => `https://calc.test/s/${encodeBuild(ATTACKER, null, undefined, battle)}/`;
  const ROS_KEYS = ['ro-mode', 'ro-set', 'ro-set-ros', 'ro-set-compare-ros', 'ro-ros-target', 'ro-saves'];
  const storedIn = (storage: { getItem(key: string): string | null }) =>
    Object.fromEntries(ROS_KEYS.flatMap((key) => storage.getItem(key) === null ? [] : [[key, storage.getItem(key)!]]));
  const save = (id: string, preset: object, savedAt = 1) => ({ id, name: id, classId: 11, savedAt, preset });

  it('sends the saved target along with the build, by name', async () => {
    const { session } = await openTab({ 'ro-mode': 'ros', 'ro-set-ros': JSON.stringify(ATTACKER), 'ro-saves': JSON.stringify([save('Tanque', TARGET)]) });
    session.openShareDialog();
    expect(decodeShared(readShareToken(session.shareUrl))?.battle?.opponent).toBeUndefined();
    session.onPvpTargetChange('Tanque');
    session.openShareDialog();
    const shared = decodeShared(readShareToken(session.shareUrl))!;
    expect(shared.preset).toMatchObject({ str: 120, weapon: GUNGNIR });
    expect(shared.battle).toMatchObject({ opponentName: 'Tanque', opponent: { class: 11, vit: 120, shield: 2153 } });
    session.dispose();
  });

  it('keeps the target of a link across a refresh, until another link is opened', async () => {
    const first = await openTab({}, linkTo({ opponent: TARGET, opponentName: 'Tanque' }));
    expect(first.session.selectedPvpTarget!.name).toBe('Tanque (do link)');
    expect(first.session.savedSims).toEqual([]);
    const damage = JSON.stringify(first.session.pvpSummary.dmg);
    first.session.dispose();

    const refreshed = await openTab(storedIn(first.storage));
    expect(refreshed.session.selectedPvpTarget!.name).toBe('Tanque (do link)');
    expect(JSON.stringify(refreshed.session.pvpSummary.dmg)).toBe(damage);
    // Passed on under the name it came with, not the one it is listed under.
    refreshed.session.openShareDialog();
    expect(decodeShared(readShareToken(refreshed.session.shareUrl))?.battle?.opponentName).toBe('Tanque');
    refreshed.session.dispose();

    const other = await openTab(storedIn(refreshed.storage), linkTo(null));
    expect(other.session.pvpTargets).toEqual([]);
    expect(other.session.selectedPvpTargetId).toBeNull();
    expect(other.session.pvpSummary).toBeNull();
    other.session.dispose();
  });

  it('opens the target for editing as a build of its own', async () => {
    const { session } = await openTab({}, linkTo({ opponent: TARGET, opponentName: 'Tanque' }));
    const edit = decodeShared(readShareToken(session.pvpTargetEditUrl))!;
    expect(edit).toEqual({ preset: TARGET, compare: null, items: undefined, battle: null });
    session.onPvpTargetChange(null);
    expect(session.pvpTargetEditUrl).toBeNull();
    session.dispose();
  });

  it('lists what another tab saves without changing the target, and recalculates one written over', async () => {
    const { session, storage, dispatch } = await openTab({ 'ro-saves': JSON.stringify([save('Meu', TARGET)]) }, linkTo({ opponent: TARGET, opponentName: 'Tanque' }));
    const picked = session.selectedPvpTargetId;
    storage.setItem('ro-saves', JSON.stringify([save('Novo', { ...TARGET, vit: 1 }, 2), save('Meu', TARGET)]));
    dispatch('storage', { key: 'ro-saves' });
    expect(session.pvpTargets.map(({ name }) => name)).toEqual(['Tanque (do link)', 'Novo', 'Meu']);
    expect(session.selectedPvpTargetId).toBe(picked);

    session.onPvpTargetChange('Meu');
    const hp = session.pvpSummary.monster.hp;
    storage.setItem('ro-saves', JSON.stringify([save('Meu', { ...TARGET, vit: 1 }, 3)]));
    dispatch('storage', { key: 'ro-saves' });
    expect(session.selectedPvpTargetId).toBe('Meu');
    expect(session.pvpSummary.monster.hp).toBeLessThan(hp);
    storage.setItem('ro-saves', '[]');
    dispatch('storage', { key: 'ro-saves' });
    expect(session.pvpSummary).toBeNull();
    session.dispose();
  });

  it('puts its own build back for a refresh after the target was edited in another tab', async () => {
    const { session, storage, dispatch, listeners } = await openTab({}, linkTo({ opponent: TARGET, opponentName: 'Tanque' }));
    const own = storedIn(storage);
    dispatch('focus');
    expect(storedIn(storage)).toEqual(own);

    storage.setItem('ro-set-ros', JSON.stringify(TARGET));
    storage.setItem('ro-ros-target', '{}');
    dispatch('storage', { key: 'ro-set-ros' });
    expect(storage.getItem('ro-set-ros')).toBe(JSON.stringify(TARGET));
    dispatch('focus');
    expect(JSON.parse(storage.getItem('ro-set-ros')!)).toMatchObject({ str: 120, weapon: GUNGNIR });
    expect(storage.getItem('ro-ros-target')).toBe(own['ro-ros-target']);
    session.dispose();
    expect(listeners.size).toBe(0);
  });

  const NORMAL = { class: 11, level: 200, jobLevel: 50, str: 99, weapon: GUNGNIR };
  const TARGET_LINK = linkTo({ opponent: TARGET, opponentName: 'Tanque' });
  const NORMAL_LINK = `https://calc.test/s/${encodeBuild(NORMAL)}/`;
  /** A browser with a build of each mode, last left in the one asked for. */
  const browserIn = (mode: 'ros' | 'normal') => ({ 'ro-mode': mode, 'ro-set': JSON.stringify({ ...NORMAL, str: 55 }), 'ro-set-ros': JSON.stringify({ ...ATTACKER, str: 66 }) });
  const kept = (storage: { getItem(key: string): string | null }) => ['ro-set', 'ro-set-ros'].map((key) => JSON.parse(storage.getItem(key)!).str);

  async function importLink(session: Made['session'], link: string) {
    session.importLinkText = link;
    const done = session.importShareLink();
    await vi.waitFor(() => expect(session.pendingImport).toBeTruthy());
    session.pickImportMode('replace');
    await done;
    await vi.waitFor(async () => { await vi.advanceTimersByTimeAsync(50); expect(session.replayBusy).toBe(false); }, { timeout: 20_000 });
    await vi.advanceTimersByTimeAsync(1500);
  }

  describe.each(['ros', 'normal'] as const)('in a browser last left in %s mode', (mode) => {
    it.each([
      { ros: true, link: TARGET_LINK, builds: [55, 120] },
      { ros: false, link: NORMAL_LINK, builds: [99, 66] },
    ])('opens a link in the mode of its build (ROS: $ros), and a refresh stays there', async ({ ros, link, builds }) => {
      const { session, storage } = await openTab(browserIn(mode), link, ros);
      expect(kept(storage)).toEqual(builds);
      session.dispose();
      const refreshed = await openTab(storedIn(storage), undefined, ros);
      expect(refreshed.session.model.str).toBe(ros ? 120 : 99);
      refreshed.session.dispose();
    });

    it.each([
      { ros: true, link: TARGET_LINK, builds: [55, 120], target: 'Tanque (do link)' },
      { ros: false, link: NORMAL_LINK, builds: [99, 66], target: undefined },
    ])('imports a pasted link into the mode of its build (ROS: $ros)', async ({ ros, link, builds, target }) => {
      const { session, storage } = await openTab(browserIn(mode), undefined, mode === 'ros');
      await importLink(session, link);
      expect(session.rosMode).toBe(ros);
      expect(kept(storage)).toEqual(builds);
      expect(session.selectedPvpTarget?.name).toBe(target);
      session.dispose();
    });
  });

  it('opens a saved simulation in the mode it was saved in', async () => {
    const saves = [save('Torneio', ATTACKER), save('Normal', NORMAL)] as any[];
    const { session, confirmations } = await openTab({ ...browserIn('normal'), 'ro-saves': JSON.stringify(saves) }, undefined, false);
    for (const [sim, ros] of [[saves[0], true], [saves[1], false]] as const) {
      const done = session.loadSavedSim(sim);
      confirmations.resolve(true);
      await done;
      await vi.waitFor(async () => { await vi.advanceTimersByTimeAsync(50); expect(session.isInProcessingPreset).toBe(false); }, { timeout: 20_000 });
      expect(session.rosMode).toBe(ros);
      expect(session.model.str).toBe(sim.preset.str);
    }
    session.dispose();
  });

  it('imports a build with a custom item of its own over a tournament one', async () => {
    const items = uriFixtures.customBundle.items as unknown as CustomItemDefinition[];
    const { session } = await openTab(browserIn('ros'));
    await importLink(session, `https://calc.test/s/${encodeBuild({ ...NORMAL, armor: items[0].id }, null, items)}/`);
    expect(session.rosMode).toBe(false);
    expect(session.model.armor).toBe(items[0].id);
    expect(session.items[items[0].id].name).toBe(items[0].name);
    // Passed on whole, as the next reader does not have it either.
    session.openShareDialog();
    expect(decodeShared(readShareToken(session.shareUrl))?.items?.map(({ id }) => id)).toEqual([items[0].id]);
    session.dispose();
  });

  it('gives a normal tab its mode back after a tournament link was opened in another', async () => {
    const { session, storage, dispatch } = await openTab(browserIn('normal'), undefined, false);
    storage.setItem('ro-mode', 'ros');
    dispatch('storage', { key: 'ro-mode' });
    dispatch('focus');
    expect(storage.getItem('ro-mode')).toBe('normal');
    // Only the mode: what another normal tab autosaved is not written over.
    storage.setItem('ro-set', JSON.stringify(NORMAL));
    dispatch('storage', { key: 'ro-set' });
    dispatch('focus');
    expect(kept(storage)).toEqual([99, 66]);
    session.dispose();
  });

  it('is still the build of its own mode after the back button returns from a link of the other', async () => {
    const { session, storage, dispatch } = await openTab(browserIn('ros'));
    storage.setItem('ro-mode', 'normal');
    dispatch('pageshow', { persisted: false });
    expect(storage.getItem('ro-mode')).toBe('normal');
    dispatch('pageshow', { persisted: true });
    expect(storage.getItem('ro-mode')).toBe('ros');
    expect(kept(storage)).toEqual([55, 66]);
    session.dispose();
  });

  it('keeps saves of the two modes apart as targets and as something to write over', async () => {
    const { session } = await booted();
    session.saveName = 'Normal';
    await session.confirmSave();
    await switchTo(session, true);
    session.saveName = 'Torneio';
    await session.confirmSave();
    await vi.advanceTimersByTimeAsync(300);

    expect(session.replaceableSims.map(({ name }) => name)).toEqual(['Torneio']);
    expect(session.pvpTargets.map(({ name }) => name)).toEqual(['Torneio']);
    await switchTo(session, false);
    expect(session.replaceableSims.map(({ name }) => name)).toEqual(['Normal']);
    expect(session.pvpTargets.map(({ name }) => name)).toEqual(['Normal']);
    session.dispose();
  });
});
