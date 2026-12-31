/**
 * The runtime dataset, assembled from sources that are already derived.
 *
 * Nothing here touches the filesystem. `tools/build-web-data.mjs` does the LATAM merge at
 * build time and emits the result to `src/assets/data/`, so both callers hand `buildDataset`
 * plain parsed objects: the Worker reads them through the ASSETS binding
 * (`worker/mcp/data.ts`), and the specs read the same files off disk (`dataset.node.ts`).
 *
 * Everything is shared across requests by reference: `Calculator.setMasterItems()` only
 * stores the map and `getItem()` only reads, so there is nothing to copy — which is what
 * keeps a multi-megabyte parse off the per-request path.
 */
import type { ItemModel } from 'src/app/models/item.model';
import { createRosContext, RosBuildContext, RosData, RosSkillTreeData } from 'src/app/ros/ros-runtime';
import { ClassRegistry } from './class-registry';
import { ItemIndex } from './item-index';
import { MonsterIndex } from './monster-index';
import { findMvpCards } from './mvp-cards';

/** item.json / monster.json as loaded: an object keyed by id, values untyped by design. */
export type ItemMap = Record<string, any>;

/**
 * A `latam-extra.json` record: one of the ~6,6k LATAM ids with no calculator record at
 * all. Name and slots only — there is nothing mechanical to carry.
 */
export interface LatamExtra {
  name: string;
  aegisName?: string;
  slots?: number;
}

/** The parsed artifacts `buildDataset` needs. Names match the data-manifest keys. */
export interface DatasetSources {
  /** items-core: item.json with the pt-BR overlay already applied. */
  items: ItemMap;
  latamExtra: Record<string, LatamExtra>;
  /** monsters: monster.json with the pt-BR names already applied. */
  monsters: ItemMap;
  /** latam-monsters: the full id -> pt-BR name map, incl. the mobs with no stat block. */
  latamMonsters: Record<string, string>;
  hpSpTable: any;
  classes: number[];
  /** ros-data and ros-skill-trees: what a build made in RO Stars mode is resolved with. */
  rosData: RosData;
  rosSkillTrees: RosSkillTreeData;
}

export interface Dataset {
  /** items-core, keyed as item.json is. Read-only — never mutate. */
  items: ItemMap;
  /** The LATAM ids with no calculator record. Read-only. */
  latamExtra: Record<string, LatamExtra>;
  monsters: ItemMap;
  hpSpTable: any;
  classes: ClassRegistry;
  itemIndex: ItemIndex;
  monsterIndex: MonsterIndex;
  /** The RO Stars rules over this dataset's items. Built on the first ROS build. */
  ros(): RosBuildContext;
  /** What the RO Stars store sells and nothing else, arrows included, under its own names. */
  rosIndex(): ItemIndex;
  /**
   * The best description available for an id: the pt-BR text when LATAM has one, the
   * item.json English text otherwise. Async because the map is ~7 MB and only two tools
   * need it, so both callers fetch it on first use rather than up front.
   */
  /** The LATAM client's text, or the RO Stars one's: when `ros` asks for it, and for what LATAM never described. */
  description(id: number, ros?: boolean): Promise<string | undefined>;
}

/**
 * @param loadDescriptions resolves the id -> description map. Called at most once — the
 * promise is memoized here, so neither caller needs a cache of its own.
 */
export function buildDataset(src: DatasetSources, loadDescriptions: () => Promise<Record<string, string>>): Dataset {
  let descriptions: Promise<Record<string, string>> | undefined;
  let ros: RosBuildContext | undefined;
  let rosIndex: ItemIndex | undefined;
  const classes = new ClassRegistry(src.classes);
  const mvpCards = findMvpCards(src.items, src.monsters, src.latamMonsters);
  const rosContext = () => (ros ??= createRosContext({
    data: src.rosData,
    trees: src.rosSkillTrees,
    items: src.items as Record<number, ItemModel>,
    characterOf: (classId) => classes.newInstance(classId),
  }));

  return {
    items: src.items,
    latamExtra: src.latamExtra,
    monsters: src.monsters,
    hpSpTable: src.hpSpTable,
    classes,
    itemIndex: new ItemIndex(src.items, src.latamExtra, mvpCards),
    monsterIndex: new MonsterIndex(src.monsters, src.latamMonsters),
    ros: rosContext,
    rosIndex: () => (rosIndex ??= storeIndex(rosContext(), src.latamExtra, mvpCards)),
    async description(id: number, ros = false): Promise<string | undefined> {
      descriptions ??= loadDescriptions();
      const latam = (await descriptions)[id];
      return ros || !latam ? rosContext().catalog.description(id, latam) : latam;
    },
  };
}

/** The store as a searchable index. A row the calculator has no record of is still there by name. */
function storeIndex({ catalog, items }: RosBuildContext, latamExtra: Record<string, LatamExtra>, mvpCards: ReadonlySet<number>): ItemIndex {
  const ids = catalog.store.flatMap(({ id, ammo }) => (ammo ? [id, ammo] : [id]));
  const known = Object.fromEntries(ids.filter((id) => items[id]).map((id) => [id, items[id]]));
  const named = Object.fromEntries(ids.filter((id) => !items[id]).map((id) => [id, { ...latamExtra[id], name: latamExtra[id]?.name ?? catalog.nameOf(id, items, 'pt-BR') }]));
  return new ItemIndex(known as ItemMap, named, mvpCards);
}
