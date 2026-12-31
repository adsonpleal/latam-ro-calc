import type { Locale } from '../core/i18n';
import type { CharacterBase } from '../jobs/_character-base.abstract';
import type { ItemModel } from '../models/item.model';
import type { RosBuildContext } from './normalize-ros-build';
import { RosCatalog, RosData } from './ros-data';
import { buildRosTree, RosClassTree, RosSkillTreeData } from './ros-skill-tree';

/**
 * The door to everything ROS mode needs beyond its fixed rules. The browser reaches this
 * file through a dynamic import, once a build is in the mode, so nothing exported here
 * weighs on a reader who never turns it on. The MCP server, with no page to load, imports
 * it directly.
 */
export * from './normalize-ros-build';
export * from './ros-cart';
export * from './ros-data';
export * from './ros-skill-access';
export * from './ros-skill-tree';

export interface RosContextSources {
  data: RosData;
  /** Absent until somebody needs a tree; a build with points in one must wait for it. */
  trees?: RosSkillTreeData;
  /** The item database of normal mode. Read, never written. */
  items: Record<number, ItemModel>;
  locale?: Locale;
  characterOf: (classId: number) => CharacterBase;
}

/** Put the published ROS files together with an item database into what the gate reads. */
export function createRosContext({ data, trees, items, locale = 'pt-BR', characterOf }: RosContextSources): RosBuildContext {
  const catalog = new RosCatalog(data);
  const built = new Map<number, RosClassTree>();

  return {
    catalog,
    items: catalog.itemsFor(items, locale),
    characterOf,
    treeOf: (classId) => {
      if (!trees) return undefined;
      if (!built.has(classId)) built.set(classId, buildRosTree(trees, classId));
      return built.get(classId);
    },
  };
}
