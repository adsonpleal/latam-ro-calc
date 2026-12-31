import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DataKey, DataManifest, manifestPath } from '../../core/data-manifest';
import { CLASS_CTOR_BY_ID } from '../../jobs';
import type { CharacterBase } from '../../jobs/_character-base.abstract';
import type { ItemModel } from '../../models/item.model';
import type { MainModel } from '../../models/main.model';
import { createMainModel } from '../../utils/create-main-model';
import { ROS_CLASS_IDS } from '../ros-rules';
import { createRosContext, RosData, RosSkillTreeData } from '../ros-runtime';

/** The published artifacts, so a spec reads the same bytes the app fetches. */
const read = <T>(path: string): T => JSON.parse(readFileSync(join('src', path), 'utf8')) as T;
const manifest = read<DataManifest>('assets/data-manifest.json');
const artifact = <T>(key: DataKey): T => read<T>(manifestPath(manifest, key));

export const latamItems = artifact<Record<number, ItemModel>>('itemsCore');
/** Every item's pt-BR text. Read on demand: it is the largest file and one spec wants it. */
export const readItemDescriptions = () => artifact<Record<number, string>>('itemsDesc');
export const hpSpTable = artifact<unknown>('hpsp');
export const rosData = artifact<RosData>('rosData');
export const rosTrees = artifact<RosSkillTreeData>('rosSkillTrees');

export const characterOf = (classId: number): CharacterBase => new CLASS_CTOR_BY_ID[classId]();
export const rosContext = createRosContext({ data: rosData, trees: rosTrees, items: latamItems, characterOf });

/** Every class of the tournament, named for `it.each`. */
export const rosClasses = ROS_CLASS_IDS.map((id) => ({ id, name: characterOf(id).className }));

export const rosBuild = (overrides: Partial<MainModel> = {}): MainModel =>
  ({ ...createMainModel(), class: 12, rosMode: 1, ...overrides });
