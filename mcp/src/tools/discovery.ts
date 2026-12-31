/**
 * Discovery tools: what classes, items, monsters, skills and bonus keys exist.
 * All read-only and cheap — no solve.
 *
 * Schemas and static payloads live at module scope, not inside the register calls:
 * a fresh McpServer is built per HTTP POST, so anything constructed in there is
 * rebuilt on every request.
 */
import { z } from 'zod';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { bonusKeyLabel, decodeStructuredBonusKey } from 'src/app/core/bonus-key-label';
import { createBonusNameList } from 'src/app/utils';
import { resolveSkillById, resolveSkillMeta } from 'src/app/skills';
import { EQUIPMENT_SLOTS } from 'src/app/app-config/equipment-slots';
import { elementPtBr } from 'src/app/constants/monster-i18n';
import { itemAutoCastScripts, itemBonusScriptEntries } from 'src/app/models/item.model';
import { config } from '../config';
import { Dataset } from '../data/dataset';
import { ItemRow, SearchFilters } from '../data/item-index';
import { MonsterRow } from '../data/monster-index';
import { SLOT_TAGS } from '../data/slot-classifier';
import { foldAccents, plainItemDesc } from '../data/text';
import { offerOf } from '../engine/legality';
import { isRosClass } from 'src/app/ros/ros-rules';
import { isRosFreeSkill, ROS_TAB_POINTS, ROS_TOTAL_POINTS, rosCastableSkills, RosSkillAccess } from 'src/app/ros/ros-runtime';
import { compact, json, paged, registerJsonTool } from './helpers';

const slotEnum = z.enum(SLOT_TAGS);
const rosFlag = z.boolean().optional().describe('true = regras do modo ROS (RO Stars): só o que a loja do torneio vende, com preço e limite de compra.');

/**
 * Factories rather than consts: this module is evaluated by the dynamic `import()` in the
 * Worker, which runs before `initConfig`, so a const would capture the default limit and
 * a MAX_SEARCH_RESULTS var would silently do nothing.
 */
const searchItemsSchema = () => ({
  query: z.string().optional().describe('Texto livre; acentos são ignorados ("pocao magica" acha "Poção Mágica").'),
  slot: slotEnum.optional(),
  classId: z.number().int().optional().describe('Só itens equipáveis por esta classe.'),
  bonus: z.array(z.string()).optional().describe('Chaves de bônus (veja list_bonus_keys).'),
  bonusMode: z.enum(['all', 'any']).optional().default('all'),
  skill: z.string().optional().describe('Nome ou id da habilidade: acha bônus de dano, recarga e conjuração dela.'),
  mvpCards: z.boolean().optional().describe('false deixa de fora as cartas de MVP; true traz só elas.'),
  minSlots: z.number().int().optional(),
  maxLevel: z.number().int().optional().describe('Nível necessário no máximo N.'),
  inCalcDb: z.boolean().optional().describe('true = só itens do calculador; false = só os que faltam cadastrar.'),
  latamOnly: z.boolean().optional().default(true),
  ros: rosFlag,
  limit: z.number().int().min(1).max(config.limits.maxSearchResults).optional().default(20),
  offset: z.number().int().min(0).optional().default(0),
});

const searchMonstersSchema = () => ({
  query: z.string().optional().describe('Nome ou id; se nenhum monstro tiver o nome, vale como mapa.'),
  map: z.string().optional().describe('Código ou nome do mapa, ex.: "amicitia1", "Glastheim Antiga".'),
  minLevel: z.number().int().optional(),
  maxLevel: z.number().int().optional(),
  race: z.string().optional().describe('Chave em inglês: Formless, Undead, Brute, Plant, Insect, Fish, Demon, DemiHuman, Angel, Dragon.'),
  element: z.string().optional().describe('Chave em inglês: Neutral, Water, Earth, Fire, Wind, Poison, Holy, Dark, Ghost, Undead.'),
  size: z.string().optional().describe('Small, Medium ou Large.'),
  boss: z.boolean().optional(),
  hasStats: z.boolean().optional().default(true),
  limit: z.number().int().min(1).max(config.limits.maxSearchResults).optional().default(20),
  offset: z.number().int().min(0).optional().default(0),
});

const idSchema = { id: z.number().int() };
const itemSchema = { ...idSchema, ros: rosFlag };

/** Compact row: ~25-35 tokens. Full records only ever come from get_item. */
const toItemRow = (r: ItemRow) =>
  compact({
    id: r.id,
    name: r.name,
    slots: r.slots,
    db: r.inCalcDb,
    ...(r.inCalcDb
      ? { slot: r.slotTags?.[0], lv: r.reqLv || undefined, atk: r.atk || undefined, def: r.def || undefined, mvpCard: r.mvpCard }
      : { note: 'sem dados no calculador' }),
  });

const toMonsterRow = (index: Dataset['monsterIndex']) => (m: MonsterRow) =>
  compact({
    id: m.id,
    name: m.name,
    level: m.level,
    hp: m.hp,
    ...index.labels(m, m.element),
    mvp: m.mvp,
    map: m.map,
    hasStats: m.hasStats ? undefined : false,
  });

/** The `<prefix>__<skill id>` families an item script uses. */
const SKILL_BONUS_PREFIX: Record<string, string> = {
  '': 'Dano de',
  chance__: 'Dano (por chance) de',
  cd__: 'Recarga de',
  acd__: 'Pós-conjuração de',
  vct__: 'Conjuração variável de',
  fix_vct__: 'Conjuração variável (segundos) de',
  fct__: 'Conjuração fixa de',
  fctPercent__: 'Conjuração fixa % de',
  enable_skill__: 'Habilita',
};

/** The key's label, with the skill's name where the key only carries its id. */
const itemBonusLabel = (key: string): string => {
  const [, prefix = '', id] = key.match(/^([a-zA-Z_]*?__)?(\d+)$/) ?? [];
  const skill = id && resolveSkillById(Number(id))?.name;
  return skill && SKILL_BONUS_PREFIX[prefix] ? `${SKILL_BONUS_PREFIX[prefix]} ${skill}` : bonusKeyLabel(key);
};

/** What the tournament store asks for an item, and how many of it one account may buy. */
const storeInfo = (dataset: Dataset, id: number) => {
  const row = dataset.ros().catalog.sourceOf(id);
  return compact({ price: row?.price, limit: row?.limit, onlyClass: row?.class, soldAs: row && row.id !== id ? row.id : undefined });
};

/** The tree as `build.skillTree` is written: ids, how far each goes and what it stands on. */
function describeTree(dataset: Dataset, classId: number) {
  const tree = dataset.ros().treeOf(classId)!;
  return {
    points: { total: ROS_TOTAL_POINTS, perTab: ROS_TAB_POINTS },
    rules: 'A aba 2 abre com 49 pontos na aba 1; a aba 3, com 118 nas duas primeiras. `free` já vem aprendida e não vai em skillTree; `blocked` pode ser aprendida, mas não usada no torneio.',
    tabs: tree.tabs.map((skills) => skills.map((skill) => compact({
      id: skill.id, name: skill.label, max: skill.maxLevel,
      requires: skill.requires.length ? skill.requires.map(({ id, level }) => `${tree.byId.get(id)?.label} (${id}) ${level}`).join(', ') : undefined,
      free: isRosFreeSkill(skill) || undefined, blocked: skill.blocked || undefined,
    }))),
  };
}

/** Static for the process lifetime — the bonus tree has no dataset dependency. */
let flatBonusKeys: { key: string; label: string }[] | undefined;
function bonusKeys(): { key: string; label: string }[] {
  if (flatBonusKeys) return flatBonusKeys;
  const flat: { key: string; label: string }[] = [];
  const walk = (nodes: any[]) => {
    for (const node of nodes ?? []) {
      if (node.children?.length) walk(node.children);
      else if (node.value) flat.push({ key: String(node.value), label: node.label ?? bonusKeyLabel(String(node.value)) });
    }
  };
  walk(createBonusNameList() as any[]);
  flatBonusKeys = flat;
  return flat;
}

export function registerDiscoveryTools(server: McpServer, dataset: Dataset): void {
  registerJsonTool(server, 'list_classes', {
    title: 'Listar classes',
    description: 'Lista as classes jogáveis no RO LATAM, com id interno, nome pt-BR e limites de nível; `ros: true` marca as que jogam o modo ROS. O id é o que as outras ferramentas esperam em `build.class`.',
    inputSchema: {},
  }, () => json({ classes: dataset.classes.list().map((info) => (isRosClass(info.id) ? { ...info, ros: true } : info)) }));

  registerJsonTool<SearchFilters & { ros?: boolean }>(server, 'search_items', {
    title: 'Buscar itens',
    description:
      'Busca itens por nome (sem distinção de acentos) e/ou por filtros estruturais. Cobre TANTO o banco do calculador quanto o banco completo do LATAM: itens marcados com `db: false` existem no jogo mas ainda não foram cadastrados no calculador, então aparecem só com nome/descrição e não podem ser usados em builds. Qualquer filtro estrutural (slot, classId, bonus, skill, minSlots, maxLevel) implica `db: true`, porque esses itens não têm dados mecânicos.',
    inputSchema: searchItemsSchema(),
  }, ({ ros, ...filters }) => {
    const char = filters.classId !== undefined ? dataset.classes.newInstance(filters.classId) : undefined;
    if (ros) {
      const { catalog } = dataset.ros();
      const only = (row: ItemRow) => filters.classId === undefined || catalog.sells(row.id, filters.classId);
      const { total, rows } = dataset.rosIndex().search({ ...filters, latamOnly: false }, char, only);
      return json(paged('items', total, rows, filters.offset ?? 0, (row: ItemRow) => compact({ ...toItemRow(row), ...storeInfo(dataset, row.id) })));
    }
    const { total, rows } = dataset.itemIndex.search(filters, char);
    return json(paged('items', total, rows, filters.offset ?? 0, toItemRow));
  });

  registerJsonTool<{ id: number; ros?: boolean }>(server, 'get_item', {
    title: 'Detalhes do item',
    description: 'Ficha completa de um item: descrição pt-BR, campos estruturais, classes que podem usar e os bônus decodificados. Itens fora do banco do calculador voltam só com nome e descrição.',
    inputSchema: itemSchema,
  }, async ({ id, ros }) => {
    const index = ros ? dataset.rosIndex() : dataset.itemIndex;
    const row = index.get(id);
    if (!row && ros) return json({ error: `O item ${id} não está à venda na loja do modo ROS. Veja search_items com ros: true.` }, true);
    if (!row) return json({ error: `Item ${id} não encontrado nem no calculador nem no banco do LATAM.` }, true);

    // items-core carries no description at all — it is a separate artifact, fetched on
    // first use, so that a session which only calculates never downloads 7 MB of prose.
    const latamText = await dataset.description(id);
    const description = plainItemDesc(ros ? dataset.ros().catalog.description(id, latamText) : latamText);
    const store = ros ? storeInfo(dataset, id) : {};
    if (!row.inCalcDb) {
      return json({
        id,
        name: row.name,
        inCalcDb: false,
        ...store,
        description,
        note: 'Existe no LATAM mas ainda não foi cadastrado no calculador — não pode ser usado em builds.',
      });
    }

    const rec = index.record(id)!;
    return json(
      compact({
        id,
        name: rec.name,
        enName: rec.enName,
        aegisName: rec.aegisName,
        inCalcDb: true,
        presentInLatam: !!rec.presentInLatam,
        ...store,
        mvpCard: row.mvpCard,
        slots: rec.slots || 0,
        slotTags: row.slotTags ?? [],
        requiredLevel: rec.requiredLevel ?? undefined,
        weaponLevel: rec.itemLevel ?? undefined,
        attack: rec.attack ?? undefined,
        defense: rec.defense ?? undefined,
        usableClass: rec.usableClass,
        unusableClass: rec.unusableClass,
        description,
        autoCasts: itemAutoCastScripts(rec.script),
        bonuses: itemBonusScriptEntries(rec.script).map(([key, values]) => ({
          key,
          label: itemBonusLabel(key),
          structured: decodeStructuredBonusKey(key) ?? undefined,
          values,
        })),
      }),
    );
  });

  registerJsonTool<{ id: number; query?: string; ros?: boolean }>(server, 'item_options', {
    title: 'O que um item aceita',
    description:
      'Encaixes de carta, encantes possíveis em cada posição, limite de refino, graus e os números de bônus aleatório de um equipamento, com o nome de cada campo de `build.gear` e `build.options`. A tabela de encantes é a do simulador: não diz a chance, o custo nem quantas vezes o mesmo encante pode se repetir. Quais bônus aleatórios saem depende do combinador usado no jogo.',
    inputSchema: { id: z.number().int(), query: z.string().optional().describe('Filtra os encantes por nome.'), ros: rosFlag },
  }, ({ id, query, ros }) => {
    const index = ros ? dataset.rosIndex() : dataset.itemIndex;
    const item = index.record(id);
    if (!item) return json({ error: `Item ${id} não está ${ros ? 'à venda na loja do modo ROS' : 'no calculador'}.` }, true);
    const tags: string[] = index.get(id)!.slotTags ?? [];
    const wanted = foldAccents(query ?? '');
    const slots = EQUIPMENT_SLOTS.filter((d) => tags.includes(d.key)).map((descriptor) => {
      const offer = offerOf(descriptor, item, dataset, ros);
      const maxRefine = offer.refineList.at(-1)?.value;
      return compact({
        slot: descriptor.key,
        refine: maxRefine ? `${descriptor.key}Refine 0-${maxRefine}` : undefined,
        grades: offer.gradeList.length ? offer.gradeList.map((g) => g.value) : undefined,
        cards: offer.cardSlots ? descriptor.cardFields.slice(0, offer.cardSlots) : undefined,
        options: offer.optionSlots ? { numbers: descriptor.optionIndexes.slice(0, offer.optionSlots), format: 'chave:valor' } : undefined,
        enchants: descriptor.enchantFields.flatMap((field, i) => {
          const list = (offer.enchantLists[i] ?? []).filter((o) => foldAccents(o.label).includes(wanted));
          return field && list.length ? [{ field, items: list.map((o) => ({ id: o.value, name: o.label })) }] : [];
        }),
      });
    });
    return json({ id, name: item.name, slots, ...(slots.length ? {} : { note: 'Esse item não é um equipamento com encaixes.' }) });
  });

  registerJsonTool<Record<string, any>>(server, 'search_monsters', {
    title: 'Buscar monstros',
    description:
      'Busca monstros por nome (ou id), mapa e atributos. Por padrão devolve só os que têm bloco de atributos no calculador, que são os únicos utilizáveis como alvo em `calculate`.',
    inputSchema: searchMonstersSchema(),
  }, (args) => {
    const { total, rows } = dataset.monsterIndex.search(args);
    return json(paged('monsters', total, rows, args['offset'] ?? 0, toMonsterRow(dataset.monsterIndex)));
  });

  registerJsonTool<{ id: number }>(server, 'get_monster', {
    title: 'Detalhes do monstro',
    description: 'Bloco de atributos completo de um monstro.',
    inputSchema: idSchema,
  }, ({ id }) => {
    const detail = dataset.monsterIndex.detail(id);
    return detail ? json(detail) : json({ error: `Monstro ${id} não encontrado.` }, true);
  });

  registerJsonTool<{ classId: number; kind?: 'atk' | 'active' | 'passive' | 'tree'; ros?: boolean }>(server, 'list_skills', {
    title: 'Listar habilidades da classe',
    description:
      'Habilidades de uma classe. Para `kind: "atk"`, o campo `value` é exatamente o que `build.atkSkill` espera ("Nome==Nível"). Os multiplicadores das habilidades são funções do motor, não dados — para saber o dano de uma delas, chame `calculate`. `kind: "tree"` devolve a árvore do modo ROS, com os ids que `build.skillTree` espera.',
    inputSchema: {
      classId: z.number().int(),
      kind: z.enum(['atk', 'active', 'passive', 'tree']).optional().default('atk'),
      ros: z.boolean().optional().describe('true = só o que o modo ROS deixa usar.'),
    },
  }, ({ classId, kind, ros }) => {
    if (!dataset.classes.has(classId)) return json({ error: `Classe ${classId} não disponível. Veja list_classes.` }, true);
    if ((ros || kind === 'tree') && !isRosClass(classId)) return json({ error: `A classe ${classId} não joga o modo ROS. Veja \`ros\` em list_classes.` }, true);
    if (kind === 'tree') return json({ classId, ...describeTree(dataset, classId) });
    const char = dataset.classes.newInstance(classId).setRosMode(!!ros);
    const access = ros ? new RosSkillAccess(classId, {}, dataset.ros().treeOf(classId)) : undefined;

    if (kind === 'atk') {
      return json({
        classId,
        skills: (access ? rosCastableSkills(char, access) : char.atkSkills).map((s: any) => {
          const meta = resolveSkillMeta(s.name);
          return compact({
            value: s.value,
            name: s.name,
            label: meta?.label ?? s.label ?? s.name,
            id: meta?.id,
            // Entrada de rotação sem dano (Esconderijo, Infiltrar): ocupa uma ação do ciclo
            // e nunca pontua, então não serve para `calculate` sozinha.
            utility: s.isUtility || undefined,
            element: s.element ? elementPtBr(s.element) : undefined,
            magic: s.isMatk || undefined,
            hits: s.hit || undefined,
            levels: s.levelList?.length ? s.levelList.map((lv: any) => lv.value) : undefined,
          });
        }),
      });
    }

    const list = kind === 'active' ? char.activeSkills : char.passiveSkills;
    return json({
      classId,
      skills: (list as any[]).map((s) => {
        const dropdown: any[] = !access ? s.dropdown : kind === 'active' ? access.activeOptions(s) : access.passiveOptions(s);
        return {
          name: s.name,
          label: resolveSkillMeta(s.name)?.label ?? s.label ?? s.name,
          maxLevel: Math.max(0, ...dropdown.map((d) => Number(d.value) || 0)),
        };
      }).filter(({ maxLevel }) => !access || maxLevel > 0),
    });
  });

  registerJsonTool<{ query?: string }>(server, 'list_bonus_keys', {
    title: 'Listar chaves de bônus',
    description: 'Todas as chaves de bônus pesquisáveis, com rótulo pt-BR. Use-as no filtro `bonus` de search_items.',
    inputSchema: { query: z.string().optional().describe('Filtra por texto no rótulo ou na chave.') },
  }, ({ query }) => {
    const all = bonusKeys();
    const q = query?.toLowerCase();
    const rows = q ? all.filter((b) => b.key.toLowerCase().includes(q) || b.label.toLowerCase().includes(q)) : all;
    return json({ total: rows.length, keys: rows });
  });
}
