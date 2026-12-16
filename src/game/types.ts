/** 逻辑方向：0 上、1 右、2 下、3 左。 */
export type Dir = 0 | 1 | 2 | 3;

export const DIRS: readonly Dir[] = [0, 1, 2, 3];
export const OPPOSITE_DIR: readonly Dir[] = [2, 3, 0, 1];
export const DIR_NAMES = ['上', '右', '下', '左'] as const;

export type TopologyKind = 'plane' | 'cylinder' | 'torus' | 'sphere' | 'mobius' | 'klein';
export type SphereShape = 'cube' | 'roundedCube';
export type SphereFace = 'U' | 'F' | 'R' | 'B' | 'L' | 'D';
export const SPHERE_FACES: readonly SphereFace[] = ['U', 'F', 'R', 'B', 'L', 'D'];

export interface PlaneTopology {
  kind: 'plane';
  wrapX?: boolean;
  wrapY?: boolean;
}

export interface CylinderTopology {
  kind: 'cylinder';
  wrapX: boolean;
  wrapY: boolean;
}

export interface TorusTopology {
  kind: 'torus';
  wrapX: boolean;
  wrapY: boolean;
}

export interface SphereTopology {
  kind: 'sphere';
  faceSize: number;
  shape: SphereShape;
}

/**
 * 莫比乌斯带：只有一个方向首尾相接（wrapX 与 wrapY 恰有一个为 true）。
 * 跨越接缝时，另一个方向的坐标镜像翻转。
 */
export interface MobiusTopology {
  kind: 'mobius';
  wrapX: boolean;
  wrapY: boolean;
}

/**
 * 克莱因瓶：两个方向都首尾相接；twist 指定的环绕轴在跨缝时翻转另一个坐标。
 */
export interface KleinTopology {
  kind: 'klein';
  wrapX: true;
  wrapY: true;
  twist: 'x' | 'y';
}

export type TopologySpec =
  | PlaneTopology
  | CylinderTopology
  | TorusTopology
  | SphereTopology
  | MobiusTopology
  | KleinTopology;

export interface GridSpec {
  width: number;
  height: number;
  terrain: string[];
}

export type FacesSpec = Partial<Record<SphereFace, string[]>>;

export interface EntityPos {
  /** 仅六面体关卡使用。 */
  face?: SphereFace;
  x: number;
  y: number;
}

export interface LevelMeta {
  isTutorial: boolean;
  /** 是否已通过可解性验证。官方关卡必须为 true。 */
  solvable: boolean;
  /** 最少步数（最优解）。未验证时可为 null。 */
  parMoves: number | null;
  /** 在最少步数解中的最少推动次数。未验证时可为 null。 */
  parPushes: number | null;
  solverStatus?: 'solvable' | 'unsolvable' | 'unknown';
}

export interface LevelData {
  schemaVersion: '1.0';
  id: string;
  title: string;
  topology: TopologySpec;
  grid?: GridSpec;
  faces?: FacesSpec;
  entities: {
    player: EntityPos;
    boxes: EntityPos[];
    goals: EntityPos[];
  };
  meta: LevelMeta;
}

export type Terrain = 'floor' | 'wall' | 'void';

/** 由关卡数据编译出的只读逻辑棋盘。 */
export interface Board {
  level: LevelData;
  topology: TopologySpec;
  kind: TopologyKind;
  /** 非球面：棋盘列数；球面：每面边长。 */
  width: number;
  height: number;
  faceSize: number;
  faceCount: number;
  faceIds: readonly SphereFace[];
  cellsPerFace: number;
  cellCount: number;
  terrain: Terrain[];
  passable: boolean[];
  /** cellCount * 4，-1 表示该方向无相邻格（仅平面边界等）。 */
  neighbors: Int16Array;
  /**
   * cellCount * 4：从该格沿 dir 走到相邻格后，若继续沿曲面“直走”，
   * 在相邻格上应使用的本地面向。跨棱时方向会旋转。
   */
  nextDir: Int8Array;
  /** cellCount：每个格所属的面索引，非球面恒为 0。 */
  faceOfCell: Int16Array;
  goalCells: number[];
  goalFlags: Uint8Array;
  initialBoxes: number[];
  initialPlayer: number;
  /**
   * 忽略其他箱子时，箱子从该格出发能否被推到某个目标点。
   * 用于安全的死格检测与求解剪枝。
   */
  boxReachable: Uint8Array;
}

export interface Move {
  dir: Dir;
  target: number;
  push: boolean;
  boxFrom?: number;
  boxTo?: number;
}

export interface GameState {
  player: number;
  boxes: number[];
  moves: number;
  pushes: number;
  solved: boolean;
  /** 最近一次移动方向，仅用于绘制角色朝向。 */
  facing: Dir | null;
}

export interface SolveResult {
  status: 'solvable' | 'unsolvable' | 'unknown';
  parMoves: number | null;
  parPushes: number | null;
  /** 可解时给出的最优移动方向序列（主目标最少步数，次目标最少推动数）。 */
  solution?: Dir[];
  elapsedMs: number;
  explored: number;
}
