import raw from './official-levels.json';
import type { LevelData } from '../game/types';

/** 官方关卡（构建时静态打包，不发起任何网络请求）。 */
export const OFFICIAL_LEVELS: readonly LevelData[] = raw as unknown as LevelData[];

export const LEVEL_BY_ID: ReadonlyMap<string, LevelData> = new Map(
  OFFICIAL_LEVELS.map((level) => [level.id, level]),
);
