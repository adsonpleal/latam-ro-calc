/**
 * The tools that actually run the engine, plus the share-link bridge.
 *
 * Every one of these accepts a share link inline via `build.share`, so "here is my
 * build, what's the best boots?" is a single call rather than parse-then-calculate.
 *
 * Schemas live at module scope: a fresh McpServer is built per HTTP POST, so a
 * schema declared inside the register call is rebuilt on every request.
 */
import { z } from 'zod';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { BETELGEUSE_ID, withBetelgeuseHp } from 'src/app/constants/betelgeuse-hp';
import { MAX_RELIEVE_LEVEL, normalizeMonsterRelieveLevel } from 'src/app/constants/monster-relieve';
import { CompareState } from 'src/app/core/compare-state';
import { CRAFTING_SKILLS, craftingSkillsForClass } from 'src/app/core/crafting-catalog';
import { chanceMidpoint, craftFor, isYieldSkill } from 'src/app/core/crafting';
import { PlayerTargetProfile } from 'src/app/core/pvp';
import { ShareBattle } from 'src/app/core/share-codec';
import { round } from 'src/app/utils';
import { config } from '../config';
import { Dataset } from '../data/dataset';
import { SLOT_TAGS } from '../data/slot-classifier';
import { plainItemDesc } from '../data/text';
import { BuildInput, buildInputSchema, ITEM_ID_KEYS, MAIN_ITEM_SLOTS, relatedItemKeys, ResolvedBuild, resolveBuild } from '../engine/build-input';
import { buildProblems, FIELD_INFO, MAX_REFINE, pointBudget } from '../engine/legality';
import { projectResult, skillNumbers, solvedDamage } from '../engine/project';
import { buildShareUrl, parseShare, resolveIfShort, Shortener, shortenShareUrl, toPreset } from '../engine/share';
import { buffWindows, hasUnconfirmedRate, numberNotes } from '../engine/number-notes';
import { rosDetails, rosOpponent, rosSummary } from '../engine/ros-report';
import { solve } from '../engine/solve';
import { cutsAgainst, defenseSheet, Duel, duel } from '../engine/survival';
import { compact, json, registerJsonTool, rosFlag } from './helpers';
import { listCandidates, openSockets, swapGear } from './slot-candidates';

const targetSchema = z
  .strictObject({
    monsterId: z.number().int().optional().describe('Id do monstro alvo. Veja search_monsters. Sem ele, vale o alvo que o link da build trouxer.'),
    relieveLevel: z.number().int().min(0).max(MAX_RELIEVE_LEVEL).optional()
      .describe('Nível de Aliviar sob o qual o alvo está (0 = desligado). Só os chefes que lançam a habilidade o aceitam.'),
    player: z.string().optional().describe('Só no modo ROS: link da build do oponente, também do modo ROS. O dano sai já com a redução do torneio e com as defesas dele (Aura Sagrada, chance de bloqueio, propriedade da armadura). Sem isso, vale o oponente que o link da build trouxer.'),
  })
  .optional();

type TargetArg = z.infer<typeof targetSchema>;

/** Percentage delta of `value` against `base`, to two decimals. */
const deltaPct = (value: number, base: number): number | null => (base ? round(((value - base) / base) * 100, 2) : null);

/** Resolve a short link before decoding, since that is the form the app hands out. */
const normalizeShare = async (input: BuildInput, shortener?: Shortener): Promise<BuildInput> =>
  input.share ? { ...input, share: await resolveIfShort(input.share, config.shortenerUrl, shortener) } : input;

/** The same for the opponent's link. */
const normalizeTarget = async (target: TargetArg, shortener?: Shortener): Promise<TargetArg> =>
  target?.player ? { ...target, player: await resolveIfShort(target.player, config.shortenerUrl, shortener) } : target;

/** Whether the caller said who to aim at, instead of leaving it to the link or the default. */
const namesTarget = (target?: TargetArg): boolean => target?.monsterId !== undefined || target?.player !== undefined;

function resolveTarget(dataset: Dataset, monsterId?: number) {
  const id = monsterId ?? config.defaultTargetId;
  const monster = dataset.monsters[id];
  if (!monster) throw new Error(`Monstro ${id} não tem bloco de atributos no calculador e não pode ser alvo. Use search_monsters.`);
  return { id, monster };
}

interface Battle {
  id: number;
  name: string;
  monster: any;
  /** A player instead of the monster, with the build and the name a link carries it by. */
  player?: PlayerTargetProfile;
  opponent?: Record<string, any>;
  opponentName?: string;
  relieveLevel: number;
  betelgeuseHp?: number;
  effects: string[];
}

/**
 * What a calculation runs against: what the caller asked for, then what the build's own
 * link was shared with. The link's Aliviar level and Betelgeuse HP describe the link's
 * target, so they are dropped when the caller points the build at another monster.
 */
function resolveBattle(dataset: Dataset, rb: ResolvedBuild, target?: TargetArg, effects?: string[]): Battle {
  const linked = rb.battle;
  const asked = target?.player;
  if (asked !== undefined && !rb.model.rosMode) throw new Error('target.player só vale para uma build do modo ROS (`ros: true`).');
  if (asked !== undefined && target.monsterId !== undefined) throw new Error('Informe target.player ou target.monsterId, não os dois.');
  const useLinked = asked === undefined && target?.monsterId === undefined && rb.model.rosMode && !!linked?.opponent;
  if (asked !== undefined || useLinked) {
    const opponent = resolveBuild(useLinked ? { preset: linked.opponent } : { share: asked }, dataset);
    const opponentName = useLinked ? linked.opponentName : undefined;
    const defenses = rosOpponent(opponent, dataset);
    const player = { ...defenses, name: opponentName ?? defenses.name };
    return { ...resolveTarget(dataset), name: player.name, player, opponent: toPreset(opponent.model, opponent.char), opponentName, relieveLevel: 0, effects: effects ?? linked?.effects ?? [] };
  }
  const linkedId = linked?.monster !== undefined && dataset.monsters[linked.monster] ? linked.monster : undefined;
  const { id, monster } = resolveTarget(dataset, target?.monsterId ?? linkedId);
  const sameTarget = id === linkedId;
  const relieveLevel = normalizeMonsterRelieveLevel(id, target?.relieveLevel ?? (sameTarget ? linked?.relieveLevel ?? 0 : 0));
  const betelgeuseHp = sameTarget && id === BETELGEUSE_ID ? linked?.betelgeuseHp : undefined;

  return {
    id,
    name: monster.name,
    monster: betelgeuseHp ? withBetelgeuseHp(monster, betelgeuseHp) : monster,
    relieveLevel,
    betelgeuseHp,
    effects: effects ?? linked?.effects ?? [],
  };
}

/** Which target a link names, to tell two of them apart; undefined when it names none. */
const targetKeyOf = (battle?: ShareBattle | null): string | undefined => (battle?.opponent ? JSON.stringify(battle.opponent) : battle?.monster?.toString());

/** `warnings` is not optional: a link that had to leave its opponent out has to say so. */
const shareOf = (rb: ResolvedBuild, battle: ShareBattle, warnings: string[], compare?: CompareState | null) =>
  buildShareUrl(toPreset(rb.model, rb.char), config.appOrigin, compare, rb.customItems, battle, warnings);

const seconds = (value: number): number | null => (Number.isFinite(value) ? round(value, 2) : null);

/** A duel as the tools print it: `null` where nothing gets through. */
const duelRow = ({ dps, perUse, usesPerSec, accuracy, blockChance, usesToDie, secondsToDie }: Duel) => compact({
  dps: round(dps, 2), perUse: round(perUse, 2), usesPerSec: round(usesPerSec, 3), accuracy: round(accuracy, 2),
  blockChance: blockChance || undefined, usesToKill: seconds(usesToDie), secondsToKill: seconds(secondsToDie),
});

/** How the attack of `rb` fares against a player, with every cut it takes on the way. */
function exchange(calc: any, rb: ResolvedBuild, player: PlayerTargetProfile, effects: string[], retargeted = false) {
  const dmg = solvedDamage(calc, rb, effects, retargeted);
  return { ...duelRow(duel(dmg, player.hp)), cuts: cutsAgainst(dmg, rb.model.selectedAtkSkill, player) };
}

/** The whole answer for one build in one battle: solved, linked and projected. */
function answerFor(rb: ResolvedBuild, dataset: Dataset, battle: Battle, problems: string[], include?: ('bonuses' | 'tables')[]) {
  const calc = solveAgainst(rb, dataset, battle);
  // The link opens on the same target with the same procs ticked — by name, and only
  // the ones this build really offers.
  const effects = tickedEffects(calc, battle, problems);
  const share = shareOf(rb, battleOf(battle, effects), problems);
  const result = projectResult(calc, rb, {
    include, share, effects, targetId: battle.player ? undefined : battle.id, duel: !!battle.player, relieveLevel: battle.relieveLevel,
    problems: [...problems, ...numberNotes(rb)], ros: rosSummary(rb, dataset),
  });
  return battle.player ? { ...result, exchange: exchange(calc, rb, battle.player, effects) } : result;
}

/** What each attacker does to the build: the other half of the duel, for somebody building to survive. */
function survivalOf(dataset: Dataset, rb: ResolvedBuild, attackers: string[], warnings: string[]) {
  const player = rosOpponent(rb, dataset);
  const solved = attackers.map((share) => {
    const attacker = resolveBuild({ share }, dataset);
    if (!attacker.model.rosMode) throw new Error('attackers: um dos links não é do modo ROS.');
    const effects = attacker.battle?.effects ?? [];
    const calc = solve(attacker, dataset, resolveTarget(dataset).monster, effects, 0, player);
    const row = compact({ name: attacker.classInfo?.name, skill: attacker.model.selectedAtkSkill, ...exchange(calc, attacker, player, effects), rateUnconfirmed: hasUnconfirmedRate(attacker) || undefined });
    return { share, attacker, effects, row };
  });
  const worst = solved.reduce((a, b) => (b.row.dps > a.row.dps ? b : a));
  return {
    worst: worst.share,
    report: {
      defenses: defenseSheet(player),
      attackers: solved.map(({ row }) => row),
      share: shareOf(worst.attacker, { opponent: toPreset(rb.model, rb.char), effects: worst.effects }, warnings),
    },
  };
}

/** The DPS while each short buff is down, and the mean of a long fight. */
function uptimeRows(dataset: Dataset, rb: ResolvedBuild, battle: Battle, dps: number) {
  const rows = buffWindows(rb).map(({ name: _name, label, level, duration, cooldown, share, without }) => {
    const down = skillNumbers(solveAgainst(without, dataset, battle), without, battle.effects).dps ?? 0;
    return { buff: label, level, durationSec: duration, cooldownSec: cooldown, uptimePct: round(share * 100, 1), dpsWithout: down, dpsMean: round(dps * share + down * (1 - share), 2) };
  });
  return rows.length ? rows : undefined;
}

/** The procs of `battle` this build really offers, and a warning for each one it does not. */
function tickedEffects(calc: any, battle: Battle, warnings: string[]): string[] {
  const offered: string[] = calc.chanceList.map((chance: any) => chance.name);
  for (const name of battle.effects) {
    if (!offered.includes(name)) warnings.push(`Efeito "${name}" não existe nesta build e foi ignorado. Disponíveis: ${offered.join(', ') || 'nenhum'}.`);
  }
  return offered.filter((name) => battle.effects.includes(name));
}

/** The battle as a link carries it, so the number and the link never disagree. */
const battleOf = (battle: Battle, effects: string[] = battle.effects): ShareBattle => ({
  monster: battle.player ? undefined : battle.id,
  opponent: battle.opponent,
  opponentName: battle.opponentName,
  relieveLevel: battle.relieveLevel,
  betelgeuseHp: battle.betelgeuseHp,
  effects,
});

const solveAgainst = (rb: ResolvedBuild, dataset: Dataset, battle: Battle) => solve(rb, dataset, battle.monster, battle.effects, battle.relieveLevel, battle.player);

const targetRow = (battle: Battle) => compact({ id: battle.player ? undefined : battle.id, name: battle.name, player: battle.player ? true : undefined, relieveLevel: battle.relieveLevel || undefined });

const effectsSchema = z.array(z.string()).optional().describe('Efeitos de proc a ativar (veja `availableEffects` de calculate). Sem isso, valem os do link.');

export function registerCalculationTools(server: McpServer, dataset: Dataset, shortener?: Shortener): void {
  registerJsonTool<{ build: BuildInput; target?: TargetArg; attackers?: string[]; effects?: string[]; include?: ('bonuses' | 'tables')[] }>(
    server,
    'calculate',
    {
      title: 'Calcular dano',
      description:
        'Calcula o dano de uma build contra um alvo, com o mesmo motor do simulador web. Devolve dano da habilidade, dano básico, DPS, atributos finais, tempos de conjuração e um link para abrir a build no simulador. ' +
        'No modo ROS, contra `target.player`, `exchange` traz a média por uso, os usos e os segundos para derrotar o oponente e cada redução dele; com `attackers`, `survival` traz o mesmo do outro lado: quanto a build aguenta de cada um. ' +
        'Os dois links abrem no oponente: sem `target`, `share` abre no atacante mais perigoso, e `survival.share` abre esse atacante contra a build, onde o simulador mostra em quanto tempo ela morre. ' +
        '`buffUptime` aparece quando um buff ligado dura menos que a própria recarga: informe os dois números.',
      inputSchema: {
        build: buildInputSchema,
        target: targetSchema,
        attackers: z.array(z.string()).max(config.limits.maxCompareBuilds).optional().describe('Só no modo ROS: links de builds que atacam esta, com a habilidade, a flecha e o conversor de cada link.'),
        effects: z.array(z.string()).optional().describe('Efeitos de proc a ativar (veja `availableEffects` de uma chamada anterior).'),
        include: z.array(z.enum(['bonuses', 'tables'])).optional().describe('Seções pesadas opcionais.'),
      },
    },
    async ({ build, target, attackers, effects, include }) => {
      const [input, opponent, ...attackerLinks] = await Promise.all([
        normalizeShare(build, shortener), normalizeTarget(target, shortener),
        ...(attackers ?? []).map((link) => resolveIfShort(link, config.shortenerUrl, shortener)),
      ] as const);
      const rb = resolveBuild(input, dataset);
      if (attackerLinks.length && !rb.model.rosMode) throw new Error('attackers só vale para uma build do modo ROS (`ros: true`).');
      const problems = buildProblems(rb, dataset);
      const survival = attackerLinks.length ? survivalOf(dataset, rb, attackerLinks, problems) : undefined;
      const aimed = namesTarget(opponent) || !!rb.battle?.opponent;
      const battle = resolveBattle(dataset, rb, survival && !aimed ? { player: survival.worst } : opponent, effects);
      const result = answerFor(rb, dataset, battle, problems, include);
      return json(compact({
        ...result,
        survival: survival?.report,
        buffUptime: uptimeRows(dataset, rb, battle, result['damage'].skill.dps ?? 0),
      }));
    },
  );

  registerJsonTool<{ build: BuildInput; monsterIds?: number[]; players?: string[]; effects?: string[]; relieveLevel?: number }>(server, 'damage_table', {
    title: 'Dano contra vários alvos',
    description:
      `Calcula a mesma build contra até ${config.limits.maxTableMonsters} monstros de uma vez, ou, no modo ROS, contra até ${config.limits.maxCompareBuilds} oponentes (\`players\`). O link abre no primeiro alvo. ` +
      '`castsToKill` usa o menor dano e, enquanto a taxa crítica contra o monstro for menor que 100%, o golpe sem crítico; `castsToKillAllCrit` supõe que todos saiam críticos. Com `accuracy` abaixo de 100, parte dos golpes sem crítico erra.',
    inputSchema: {
      build: buildInputSchema,
      monsterIds: z.array(z.number().int()).min(1).max(config.limits.maxTableMonsters).optional(),
      players: z.array(z.string()).min(1).max(config.limits.maxCompareBuilds).optional().describe('Só no modo ROS: links das builds dos oponentes, no lugar de `monsterIds`.'),
      effects: effectsSchema,
      relieveLevel: z.number().int().min(0).max(MAX_RELIEVE_LEVEL).optional().describe('Nível de Aliviar, nos monstros que lançam a habilidade.'),
    },
  }, async ({ build, monsterIds, players, effects, relieveLevel }) => {
    if (!monsterIds === !players) throw new Error('Informe monsterIds ou, no modo ROS, players.');
    const [input, ...opponents] = await Promise.all([
      normalizeShare(build, shortener), ...(players ?? []).map((player) => normalizeTarget({ player }, shortener)),
    ] as const);
    const rb = resolveBuild(input, dataset);
    const problems = buildProblems(rb, dataset);
    const answer = (lead: Battle, effects: string[], rows: unknown[], notes: string[], own = {}) => {
      const warnings = [...rb.warnings, ...problems, ...notes];
      const share = shareOf(rb, battleOf(lead, effects), warnings);
      return json(compact({
        skill: rb.model.selectedAtkSkill, ...own, effects: effects.length ? effects : undefined, rows, share,
        warnings: warnings.length ? warnings : undefined,
      }));
    };

    // One full solve, then re-target cheaply — changing the target does not
    // invalidate the gear bonus pass, so runChain per target would be wasteful.
    if (players) {
      const battles = opponents.map((opponent) => resolveBattle(dataset, rb, opponent, effects));
      const calc = solveAgainst(rb, dataset, battles[0]);
      const ticked = tickedEffects(calc, battles[0], problems);
      const rows = battles.map((battle) => {
        calc.setPlayerTarget(battle.player!, 'ros').prepareAllItemBonus();
        return { ...targetRow(battle), hp: battle.player!.hp, ...exchange(calc, rb, battle.player!, ticked, true) };
      });
      return answer(battles[0], ticked, rows, numberNotes(rb));
    }

    // Seed the solve with the first id we actually have data for: the loop reports
    // unknown ids as per-row errors, so an unknown one in position 0 must not throw
    // away every other row.
    const seedId = monsterIds.find((id) => dataset.monsters[id]);
    if (seedId === undefined) throw new Error('Nenhum dos monstros informados tem bloco de atributos no calculador.');
    const battleFor = (monsterId: number) => resolveBattle(dataset, rb, { monsterId, relieveLevel }, effects);
    const seed = battleFor(seedId);

    const calc = solveAgainst(rb, dataset, seed);
    const ticked = tickedEffects(calc, seed, problems);
    const { hits, castsPerSec } = skillNumbers(calc, rb, ticked);

    const rows = monsterIds.map((id) => {
      if (!dataset.monsters[id]) return { id, error: 'sem bloco de atributos no calculador' };
      const { monster, relieveLevel: level } = battleFor(id);
      calc.setMonster(monster, level).prepareAllItemBonus();
      const { hits: _hits, castsPerSec: _casts, ...numbers } = skillNumbers(calc, rb, ticked, monster);
      return compact({ id, name: monster.name, level: monster.stats?.level, hp: monster.stats?.health, relieveLevel: level || undefined, ...numbers });
    });

    return answer(seed, ticked, rows, [], { hits, castsPerSec });
  });

  registerJsonTool<{ builds: BuildInput[]; target?: TargetArg; effects?: string[]; labels?: string[]; include?: 'details'[] }>(server, 'compare_builds', {
    title: 'Comparar builds',
    description: `Resolve de 2 a ${config.limits.maxCompareBuilds} builds contra o mesmo alvo e ordena por DPS. Sem \`target\`, vale o alvo do primeiro link que trouxer um.`,
    inputSchema: {
      builds: z.array(buildInputSchema).min(2).max(config.limits.maxCompareBuilds),
      target: targetSchema,
      effects: effectsSchema,
      labels: z.array(z.string()).optional().describe('Nomes para identificar cada build no resultado.'),
      include: z.array(z.enum(['details'])).optional().describe('"details" traz o resultado completo de cada build, como em calculate.'),
    },
  }, async ({ builds, target, effects, labels, include }) => {
    const inputs = await Promise.all(builds.map((build) => normalizeShare(build, shortener)));
    const resolved = inputs.map((input) => resolveBuild(input, dataset));
    const named = resolved.filter((rb) => targetKeyOf(rb.battle));
    const lead = resolveBattle(dataset, named[0] ?? resolved[0], await normalizeTarget(target, shortener), effects);
    const warnings: string[] = [];
    if (!namesTarget(target) && new Set(named.map((rb) => targetKeyOf(rb.battle))).size > 1) {
      warnings.push(`Os links foram feitos contra alvos diferentes; todos calculados contra ${lead.name}.`);
    }

    if (lead.player && resolved.some((rb) => !rb.model.rosMode)) throw new Error('Com target.player, todas as builds precisam ser do modo ROS (`ros: true`).');
    const results = resolved.map((rb, i) => {
      // One target for everyone; the procs are each build's own.
      const battle: Battle = { ...lead, effects: effects ?? rb.battle?.effects ?? [] };
      const result = answerFor(rb, dataset, battle, buildProblems(rb, dataset));
      return { label: labels?.[i] ?? `Build ${i + 1}`, dps: result['damage'].skill.dps ?? 0, result, points: pointBudget(rb) };
    });

    const ranked = [...results].sort((a, b) => b.dps - a.dps);
    const best = ranked[0];
    return json(compact({
      best: best.label,
      target: targetRow(lead),
      ranking: ranked.map(({ label, dps, result, points }) => {
        const { min, max, noCrit, critRate, accuracy, blockChance, castsPerSec, castsToKill, castsToKillAllCrit, requires } = result['damage'].skill;
        const { aspd, maxHp, hit, crit } = result['stats'];
        const { usesToKill, secondsToKill } = result['exchange'] ?? {};
        return compact({
          label,
          skill: result['build'].atkSkill,
          dps,
          deltaPct: deltaPct(dps, best.dps) ?? 0,
          min, max, noCrit, critRate, accuracy, blockChance, castsPerSec, castsToKill, castsToKillAllCrit, usesToKill, secondsToKill, requires,
          aspd, maxHp, hit, crit,
          statPointsLeft: points.statPoints.left,
          traitPointsLeft: points.traitPoints?.left,
          ros: result['ros'],
          warnings: result['warnings'],
          share: result['share'],
        });
      }),
      details: include?.includes('details') ? Object.fromEntries(results.map(({ label, result: { share, ...rest } }) => [label, rest])) : undefined,
      warnings: warnings.length ? warnings : undefined,
    }));
  });

  registerJsonTool<{
    build: BuildInput;
    slot: string;
    candidates?: number[];
    slotTag?: (typeof SLOT_TAGS)[number];
    query?: string;
    mvpCards?: boolean;
    refine?: number;
    grade?: 'A' | 'B' | 'C' | 'D';
    fill?: boolean;
    target?: TargetArg;
    effects?: string[];
    craft?: { skill: string; item: number; level?: number };
    limit?: number;
  }>(server, 'optimize_slot', {
    title: 'Otimizar um slot',
    description:
      'Testa os itens que cabem em um campo e ordena pelo ganho de DPS contra o alvo do link (ou `target`). Sem `candidates`, testa todos os que a classe pode usar no nível da build. Serve para peças (weapon, armor), cartas (weaponCard1) e encantes (armorEnchant3). ' +
      'A peça testada herda refino, grau, cartas e encantes da atual; o que não cabe nela sai e aparece em `dropped`. Com `fill`, os encaixes das melhores peças são preenchidos antes da ordem final. ' +
      'Com `craft`, ordena pela criação em vez do DPS: a chance de sucesso da receita (ou quantos itens saem por preparo), que sobe com DES, SOR, INT e nível de classe. '
      + 'O link devolvido já vem com a comparação armada (peça atual → peça sugerida), então o jogador abre o simulador e vê a diferença.',
    inputSchema: {
      build: buildInputSchema,
      slot: z.string().describe('Campo do equipamento a variar, ex.: "weapon", "armor", "boot", "accLeft", "weaponCard1", "armorEnchant3".'),
      candidates: z.array(z.number().int()).max(config.limits.maxOptimizeCandidates).optional().describe('Ids a testar. Sem isso, testa tudo o que cabe no campo.'),
      slotTag: z.enum(SLOT_TAGS).optional().describe('Troca a categoria buscada; por padrão é a do próprio campo.'),
      query: z.string().optional().describe('Filtra os candidatos automáticos por nome.'),
      mvpCards: z.boolean().optional().describe('false deixa de fora as cartas de MVP.'),
      refine: z.number().int().min(0).max(MAX_REFINE).optional().describe('Refino a supor em todos os candidatos. Por padrão, o da peça atual.'),
      grade: z.enum(['A', 'B', 'C', 'D']).optional().describe('Grau a supor nos candidatos que o aceitam. Por padrão, o da peça atual.'),
      fill: z.boolean().optional().default(false).describe(`Escolhe cartas e encantes para as ${config.limits.maxFilled} melhores peças. Mais lento e mais justo entre peças diferentes.`),
      target: targetSchema,
      effects: effectsSchema,
      craft: z.object({
        skill: z.enum(CRAFTING_SKILLS.map((entry) => entry.key) as [string, ...string[]])
          .describe('Habilidade de criação: ' + CRAFTING_SKILLS.map((entry) => entry.key).join(', ') + '.'),
        item: z.number().int().describe('Id do item fabricado, como aparece na receita.'),
        level: z.number().int().min(1).max(10).optional().describe('Nível da habilidade. Por padrão, o máximo dela.'),
      }).optional().describe('Ordena pela criação deste item em vez do DPS. As passivas de apoio vêm da árvore da build.'),
      limit: z.number().int().min(1).max(20).optional().default(10),
    },
  }, async ({ build, slot, candidates, slotTag, query, mvpCards, refine, grade, fill, target, effects, craft, limit = 10 }) => {
    const input = await normalizeShare(build, shortener);
    const baseRb = resolveBuild(input, dataset);
    const battle = resolveBattle(dataset, baseRb, await normalizeTarget(target, shortener), effects);
    const nameOf = (id: number) => baseRb.items[id]?.name ?? dataset.itemIndex.get(id)?.name ?? String(id);
    const { ids, available, explicit } = listCandidates(dataset, baseRb, slot, { candidates, slotTag, query, mvpCards });

    // A craft is scored instead of the damage, from the same solve: the chance reads DES,
    // SOR, INT and the job level *after* equipment, which is what the gear being tried
    // moves. `dps` stays the name of the score so the search below is the same search.
    const measure = (rb: ResolvedBuild) => {
      const calc = solveAgainst(rb, dataset, battle);
      if (craft) {
        const solved = craftFor(craft.skill, craft.item, calc.getCraftingInputs(), craft.level);
        if (!solved) throw new Error(`A receita de ${craft.item} não existe em ${craft.skill}.`);
        return { dps: chanceMidpoint(solved.chance), max: solved.chance.max };
      }
      const { dps = 0, max = 0 } = skillNumbers(calc, rb, battle.effects);
      return { dps, max };
    };
    const owned: string[] = craft ? craftingSkillsForClass(baseRb.char?.classNameSet).map((entry) => entry.key) : [];
    if (craft && !owned.includes(craft.skill)) {
      throw new Error(`Esta classe não tem ${craft.skill}. Tem: ${owned.join(', ') || 'nenhuma habilidade de criação'}.`);
    }
    // A yield skill answers with a batch of items, not a percentage: the figures below are
    // the same arithmetic either way, and only the unit changes.
    const baseYields = !!craft && isYieldSkill(CRAFTING_SKILLS.find((entry) => entry.key === craft.skill)!);
    const base = measure(baseRb);

    // Decode the share token once — resolveBuild would re-decompress it per candidate.
    const importedShare = input.share ? parseShare(input.share) : null;
    const perCandidate: BuildInput = { ...input, share: undefined, preset: importedShare?.preset ?? input.preset,
      customItems: [...(importedShare?.items ?? []).map((item) => ({ ...item })), ...(input.customItems ?? [])] };
    const wearing = (gear: NonNullable<BuildInput['gear']>) => resolveBuild({ ...perCandidate, gear: { ...(perCandidate.gear ?? {}), ...gear } }, dataset);

    const scored = ids.map((id) => {
      // Gear changes invalidate the bonus pass, so each candidate needs a full solve.
      const { gear, dropped } = swapGear(dataset, baseRb, slot, id, { refine, grade });
      return { id, gear, dropped, filled: undefined as string[] | undefined, ...measure(wearing(gear)) };
    });
    scored.sort((a, b) => b.dps - a.dps);

    if (fill) {
      for (const row of scored.slice(0, config.limits.maxFilled)) {
        // The second socket takes the same cards as the first, so only its leaders are worth a solve.
        const leaders = new Map<string, number[]>();
        for (const { field, ids: options } of openSockets(dataset, wearing(row.gear), slot, mvpCards)) {
          const before = row.gear;
          const list = options.join();
          const tried = (leaders.get(list) ?? options).map((id) => {
            const gear = { ...before, [field]: id };
            return { id, gear, ...measure(wearing(gear)) };
          }).sort((a, b) => b.dps - a.dps);
          if (!leaders.has(list)) leaders.set(list, tried.slice(0, 30).map((t) => t.id));
          if (tried[0]?.dps > row.dps) Object.assign(row, { gear: tried[0].gear, dps: tried[0].dps, max: tried[0].max });
          const picked = Number(row.gear[field]);
          if (picked && row.gear !== before) (row.filled ??= []).push(`${field}: ${nameOf(picked)} (${picked})`);
        }
      }
      scored.sort((a, b) => b.dps - a.dps);
    }

    const top = scored.slice(0, limit);
    const winner = top[0];
    const better = winner.dps > base.dps;
    const currentId = baseRb.model[slot];

    // Arm the comparison so the link opens on the app's current → simulado view.
    // The app rebuilds a compared slot's related fields from model2 alone and merges
    // the result over the main model, so any card/enchant left out here would come
    // back as null — and the simulated side would not match the DPS ranked above.
    // Only main slots can be compared; the picker has no row for a card slot. A worse
    // piece is shown only to the caller who asked about it by id.
    const compare: CompareState | null =
      MAIN_ITEM_SLOTS.includes(slot) && (better || explicit)
        ? {
            itemNames: [slot],
            model2: {
              [`${slot}Refine`]: baseRb.model[`${slot}Refine`] ?? 0,
              [`${slot}Grade`]: baseRb.model[`${slot}Grade`] ?? null,
              ...Object.fromEntries(relatedItemKeys(slot).map((k) => [k, baseRb.model[k] ?? null])),
              ...winner.gear,
            },
          }
        : null;

    const warnings = [...baseRb.warnings, ...buildProblems(baseRb, dataset)];
    return json(compact({
      slot,
      target: targetRow(battle),
      current: compact({ id: currentId || null, name: currentId ? nameOf(currentId) : null,
        dps: craft ? undefined : round(base.dps, 2), chance: craft ? round(base.dps, 2) : undefined }),
      assumed: FIELD_INFO.get(slot)?.kind === 'item'
        ? compact({ refine: refine ?? (Number(baseRb.model[`${slot}Refine`]) || 0), grade: grade ?? (baseRb.model[`${slot}Grade`] || undefined) })
        : undefined,
      ros: rosSummary(baseRb, dataset),
      available,
      tested: scored.length,
      untested: available - scored.length || undefined,
      craft: craft ? { ...craft, unit: baseYields ? 'itens por preparo' : '% de sucesso' } : undefined,
      ranking: top.map(({ id, dps, max, dropped, filled }) => compact({
        id,
        name: nameOf(id),
        price: baseRb.model.rosMode ? dataset.ros().catalog.priceOf(id) : undefined,
        dps: craft ? undefined : round(dps, 2),
        chance: craft ? round(dps, 2) : undefined,
        max,
        deltaDps: craft ? undefined : round(dps - base.dps, 2),
        delta: craft ? round(dps - base.dps, 2) : undefined,
        deltaPct: deltaPct(dps, base.dps),
        mvpCard: dataset.itemIndex.get(id)?.mvpCard,
        dropped: dropped.length ? dropped : undefined,
        filled,
      })),
      note: better ? undefined : 'Nenhum candidato supera o que já está equipado.',
      share: shareOf(baseRb, battleOf(battle), warnings, compare),
      warnings: warnings.length ? warnings : undefined,
    }));
  });

  registerJsonTool<{ build: BuildInput }>(server, 'validate_build', {
    title: 'Conferir se a build é possível',
    description:
      'Diz o que o jogo recusaria em uma build: pontos a mais, item de outra classe ou nível, carta ou encante que não cabe, refino, grau e bônus aleatório fora do limite, escudo com arma de duas mãos. Também conta os pontos de atributo e de talento que sobram e, no modo ROS, o carrinho, o zeny e os pontos da árvore. Não diz se um encante ou bônus é difícil de conseguir.',
    inputSchema: { build: buildInputSchema },
  }, async ({ build }) => {
    const rb = resolveBuild(await normalizeShare(build, shortener), dataset);
    const problems = [...rb.warnings, ...buildProblems(rb, dataset)];
    return json({ valid: !problems.length, problems, ...pointBudget(rb), ros: rosDetails(rb, dataset) });
  });
}

export function registerBridgeTools(server: McpServer, dataset: Dataset, shortener?: Shortener): void {
  registerJsonTool<{ share: string }>(server, 'parse_share_link', {
    title: 'Ler link do simulador',
    description:
      'Lê um link de simulação (URL completa, encurtada, fragmento antigo #/?b=… ou token) e devolve a build resolvida: classe, níveis, atributos, cada peça equipada com refino/grau/cartas/encantes/bônus aleatórios, os pontos que sobram, habilidades, buffs, consumíveis e a comparação, se o link levar uma. Não calcula dano — para isso passe o mesmo link em `calculate`. O alvo vem em `battle`; o de um link do modo ROS é a build do oponente, e `battle.opponent.share` serve em `target.player`.',
    inputSchema: { share: z.string() },
  }, async ({ share }) => {
    const decoded = parseShare(await resolveIfShort(share, config.shortenerUrl, shortener));
    const rb = resolveBuild({ preset: decoded.preset, customItems: (decoded.items ?? []).map((item) => ({ ...item })) }, dataset);
    const model = rb.model;

    const nameOf = (id: number) => rb.items[id]?.name ?? dataset.itemIndex.get(id)?.name ?? `#${id} (desconhecido)`;
    // Only the keys that actually hold equipment — a numeric-key sweep would also
    // report `aspdPotion` and `pet` as equipped pieces.
    const gear: Record<string, any> = {};
    for (const key of ITEM_ID_KEYS) {
      const value = model[key];
      if (typeof value !== 'number' || value <= 0 || !rb.items[value]) continue;
      const info = FIELD_INFO.get(key);
      const numbers = info?.kind === 'item' ? info.descriptor?.optionIndexes ?? [] : [];
      const rolls = numbers.filter((n) => model.rawOptionTxts[n]).map((n) => [n, model.rawOptionTxts[n]]);
      gear[key] = compact({
        id: value,
        name: nameOf(value),
        refine: model[`${key}Refine`] || undefined,
        grade: model[`${key}Grade`] || undefined,
        options: rolls.length ? Object.fromEntries(rolls) : undefined,
      });
    }

    const compare = decoded.compare
      ? {
          slots: decoded.compare.itemNames,
          items: Object.fromEntries(
            Object.entries(decoded.compare.model2)
              .filter(([, v]) => typeof v === 'number' && (v as number) > 0 && rb.items[v as number])
              .map(([k, v]) => [k, { id: v, name: nameOf(v as number) }]),
          ),
        }
      : null;

    return json({
      summary: `${rb.classInfo?.name ?? model.class} nível ${model.level}/${model.jobLevel}${model.rosMode ? ' no modo ROS' : ''}, ${Object.keys(gear).length} peça(s) equipada(s)${compare ? `, comparando ${compare.slots.join(', ')}` : ''}.`,
      build: {
        class: model.class,
        className: rb.classInfo?.name,
        level: model.level,
        jobLevel: model.jobLevel,
        stats: { str: model.str, agi: model.agi, vit: model.vit, int: model.int, dex: model.dex, luk: model.luk, pow: model.pow, sta: model.sta, wis: model.wis, spl: model.spl, con: model.con, crt: model.crt },
        atkSkill: model.selectedAtkSkill,
        consumables: (model.consumables ?? []).filter(Boolean).map((id: number) => ({ id, name: nameOf(id) })),
      },
      ...pointBudget(rb),
      ros: rosDetails(rb, dataset),
      gear,
      compare,
      /** Re-emit this (with overrides) into any other tool. */
      buildInput: { preset: decoded.preset, customItems: (decoded.items ?? []).map((item) => ({ ...item })) },
      /** What the link was simulated against. `calculate` picks it up when handed the link itself. */
      ...(decoded.battle
        ? {
            battle: compact({
              target: decoded.battle.monster ? compact({ monsterId: decoded.battle.monster, name: dataset.monsters[decoded.battle.monster]?.name }) : undefined,
              opponent: decoded.battle.opponent ? { name: decoded.battle.opponentName, class: decoded.battle.opponent['class'], className: dataset.classes.get(Number(decoded.battle.opponent['class']))?.name, share: buildShareUrl(decoded.battle.opponent, config.appOrigin) } : undefined,
              relieveLevel: decoded.battle.relieveLevel,
              betelgeuseHp: decoded.battle.betelgeuseHp,
              effects: decoded.battle.effects,
              compareEffects: decoded.battle.compareEffects,
            }),
          }
        : {}),
      ...(rb.warnings.length ? { warnings: rb.warnings } : {}),
    });
  });

  registerJsonTool<{ build: BuildInput; target?: TargetArg; effects?: string[]; compare?: { slots: string[]; gear: Record<string, any> }; short?: boolean }>(server, 'share_link', {
    title: 'Gerar link do simulador',
    description: 'Transforma uma build em um link que abre o simulador web já preenchido, no alvo e com os efeitos de proc indicados. Opcionalmente com uma comparação armada e/ou encurtado. No modo ROS, o alvo é a build do oponente: `target.player`.',
    inputSchema: {
      build: buildInputSchema,
      target: targetSchema,
      effects: z.array(z.string()).optional().describe('Efeitos de proc que o link abre marcados (veja `availableEffects` de `calculate`).'),
      compare: z
        .strictObject({
          slots: z.array(z.string()).min(1).describe('Slots a comparar, ex.: ["weapon"].'),
          gear: z.record(z.string(), z.union([z.number().int(), z.string(), z.null()])).describe('Peças alternativas, mesmo formato de `build.gear`.'),
        })
        .optional()
        .describe('Abre o simulador na visão atual → simulado.'),
      short: z.boolean().optional().default(false).describe('Encurtar via short.latam-tools.com.br.'),
    },
  }, async ({ build, target, effects, compare, short }) => {
    const rb = resolveBuild(await normalizeShare(build, shortener), dataset);
    const state: CompareState | null = compare ? { itemNames: compare.slots, model2: compare.gear } : null;
    // Nothing is solved here, so there is no default target to state: the link carries a
    // battle context only when the caller, or the link the build came from, named one.
    const named = namesTarget(target) || !!targetKeyOf(rb.battle);
    const battle = named ? resolveBattle(dataset, rb, await normalizeTarget(target, shortener), effects) : null;
    const warnings = [...rb.warnings, ...buildProblems(rb, dataset)];
    const carried = battle ? battleOf(battle) : { effects: effects ?? rb.battle?.effects };
    const url = shareOf(rb, { ...carried, compareEffects: rb.battle?.compareEffects }, warnings, state);
    const finalUrl = short ? await shortenShareUrl(url, config.shortenerUrl, undefined, shortener) : url;
    return json(
      compact({
        url: finalUrl,
        note: short && finalUrl === url ? 'O encurtador não respondeu; devolvendo a URL longa.' : undefined,
        warnings: warnings.length ? warnings : undefined,
      }),
    );
  });

  registerJsonTool<{ id: number; ros?: boolean }>(server, 'item_description', {
    title: 'Descrição do item',
    description: 'Só a descrição pt-BR de um item, sem os campos estruturais. Útil quando a pergunta é "o que essa peça faz?".',
    inputSchema: { id: z.number().int(), ros: rosFlag },
  }, async ({ id, ros }) => {
    const desc = plainItemDesc(await dataset.description(id, ros));
    if (!desc) return json({ error: `Sem descrição para o item ${id}.` }, true);
    const row = (ros ? dataset.rosIndex().get(id) : undefined) ?? dataset.itemIndex.get(id) ?? dataset.rosIndex().get(id);
    return json({ id, name: row?.name, description: desc, inCalcDb: !!row?.inCalcDb });
  });
}
