import {
  OPPOSITE_DIR,
  SPHERE_FACES,
  type Board,
  type Dir,
  type EntityPos,
  type LevelData,
  type SphereFace,
  type SphereTopology,
  type Terrain,
  type TopologySpec,
} from './types';

export type Vec3 = readonly [number, number, number];

/** 矩形网格棋盘的四条边如何与对侧连接；twistX/twistY 表示跨缝时翻转另一坐标。 */
export interface GridWrap {
  wrapX: boolean;
  wrapY: boolean;
  twistX: boolean;
  twistY: boolean;
}

/** 读取矩形网格拓扑的环绕与扭转信息。平面/圆柱/环面无扭转。 */
export function gridWrap(topo: TopologySpec): GridWrap {
  switch (topo.kind) {
    case 'cylinder':
      return { wrapX: topo.wrapX === true, wrapY: topo.wrapY === true, twistX: false, twistY: false };
    case 'torus':
      return { wrapX: true, wrapY: true, twistX: false, twistY: false };
    case 'mobius':
      return {
        wrapX: topo.wrapX === true,
        wrapY: topo.wrapY === true,
        twistX: topo.wrapX === true,
        twistY: topo.wrapY === true,
      };
    case 'klein':
      return { wrapX: true, wrapY: true, twistX: topo.twist === 'x', twistY: topo.twist === 'y' };
    case 'sphere':
    case 'plane':
      return { wrapX: false, wrapY: false, twistX: false, twistY: false };
  }
}

export interface FaceBasis {
  /** 面的外法线。 */
  n: Vec3;
  /** 展开图中向右的方向。 */
  r: Vec3;
  /** 展开图中向下的方向。 */
  d: Vec3;
}

/**
 * 六个面的三维基向量（y 向上、z 朝向观察者）。
 * 展开图为固定布局：
 *
 *        U
 *    L   F   R   B
 *        D
 */
export const FACE_BASIS: Record<SphereFace, FaceBasis> = {
  U: { n: [0, 1, 0], r: [1, 0, 0], d: [0, 0, 1] },
  F: { n: [0, 0, 1], r: [1, 0, 0], d: [0, -1, 0] },
  R: { n: [1, 0, 0], r: [0, 0, -1], d: [0, -1, 0] },
  B: { n: [0, 0, -1], r: [-1, 0, 0], d: [0, -1, 0] },
  L: { n: [-1, 0, 0], r: [0, 0, 1], d: [0, -1, 0] },
  D: { n: [0, -1, 0], r: [1, 0, 0], d: [0, 0, -1] },
};

/** 固定立方体展开布局（以面为单位的列、行）。 */
export const FACE_NET: Record<SphereFace, { col: number; row: number }> = {
  U: { col: 1, row: 0 },
  L: { col: 0, row: 1 },
  F: { col: 1, row: 1 },
  R: { col: 2, row: 1 },
  B: { col: 3, row: 1 },
  D: { col: 1, row: 2 },
};

const FACE_BY_NORMAL: Record<string, SphereFace> = {};
for (const face of SPHERE_FACES) {
  FACE_BY_NORMAL[FACE_BASIS[face].n.join(',')] = face;
}

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const length = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);
export const normalize = (a: Vec3): Vec3 => {
  const len = length(a);
  return len === 0 ? [0, 0, 0] : [a[0] / len, a[1] / len, a[2] / len];
};

/** 球面本地四方向对应的三维切向量。 */
export function sphereDirVector(face: SphereFace, dir: Dir): Vec3 {
  const { r, d } = FACE_BASIS[face];
  switch (dir) {
    case 0:
      return scale(d, -1);
    case 1:
      return r;
    case 2:
      return d;
    case 3:
      return scale(r, -1);
  }
}

/** 某面某格中心的三维坐标；scale=1 时立方体半棱长为 1。 */
export function sphereCellCenter(
  face: SphereFace,
  x: number,
  y: number,
  faceSize: number,
  cubeHalfEdge = 1,
): Vec3 {
  const { n, r, d } = FACE_BASIS[face];
  const u = -1 + (2 * x + 1) / faceSize;
  const v = -1 + (2 * y + 1) / faceSize;
  const p = add(add(n, scale(r, u)), scale(d, v));
  return scale(p, cubeHalfEdge);
}

/** 通过给定 [col,row] 与方向返回展开图中视觉相邻的面（若有）。 */
export function faceAtNetSlot(col: number, row: number): SphereFace | null {
  for (const face of SPHERE_FACES) {
    const slot = FACE_NET[face];
    if (slot.col === col && slot.row === row) return face;
  }
  return null;
}

/** 将实体坐标转换到格子编号；非法坐标返回 -1。 */
export function entityToCell(level: LevelData, pos: EntityPos, width: number, height: number, faceSize: number): number {
  const topo = level.topology;
  if (topo.kind === 'sphere') {
    if (!pos.face || !SPHERE_FACES.includes(pos.face)) return -1;
    if (!Number.isInteger(pos.x) || !Number.isInteger(pos.y)) return -1;
    if (pos.x < 0 || pos.y < 0 || pos.x >= faceSize || pos.y >= faceSize) return -1;
    const fi = SPHERE_FACES.indexOf(pos.face);
    return fi * faceSize * faceSize + pos.y * faceSize + pos.x;
  }
  if (!Number.isInteger(pos.x) || !Number.isInteger(pos.y)) return -1;
  if (pos.x < 0 || pos.y < 0 || pos.x >= width || pos.y >= height) return -1;
  return pos.y * width + pos.x;
}

/** 格子编号反解出坐标（face 仅球面有）。 */
export function cellToEntity(board: Board, cell: number): { face?: SphereFace; x: number; y: number } {
  if (board.kind === 'sphere') {
    const faceIdx = Math.floor(cell / board.cellsPerFace);
    const local = cell - faceIdx * board.cellsPerFace;
    return {
      face: board.faceIds[faceIdx],
      x: local % board.faceSize,
      y: Math.floor(local / board.faceSize),
    };
  }
  return { x: cell % board.width, y: Math.floor(cell / board.width) };
}

/**
 * 把 2D 可视棋盘（含环绕幽灵格）上的格子坐标映射回逻辑格编号。
 * 支持平面、圆柱、环面、莫比乌斯带和克莱因瓶；越界且不环绕时返回 -1。
 */
export function visualGridToCell(board: Board, vx: number, vy: number): number {
  if (!Number.isInteger(vx) || !Number.isInteger(vy)) return -1;
  if (board.kind === 'sphere') return -1;
  const { wrapX, wrapY, twistX, twistY } = gridWrap(board.topology);
  const width = board.width;
  const height = board.height;
  let qx = 0;
  let qy = 0;
  let x = vx;
  let y = vy;
  if (wrapX) {
    qx = Math.floor(x / width);
    x -= qx * width;
  } else if (x < 0 || x >= width) {
    return -1;
  }
  if (wrapY) {
    qy = Math.floor(y / height);
    y -= qy * height;
  } else if (y < 0 || y >= height) {
    return -1;
  }
  // 每跨越一次接缝就翻转一次另一坐标；支持的拓扑至多只有一个扭转轴。
  if (twistX && Math.abs(qx) % 2 === 1) y = height - 1 - y;
  if (twistY && Math.abs(qy) % 2 === 1) x = width - 1 - x;
  return y * width + x;
}

/** 根据关卡数据编译逻辑棋盘。调用前应先通过 validateLevel。 */
export function buildBoard(level: LevelData): Board {
  const topo = level.topology;
  if (topo.kind === 'sphere') return buildSphereBoard(level, topo);

  const grid = level.grid;
  if (!grid) throw new Error('关卡缺少 grid');
  const width = grid.width;
  const height = grid.height;
  const cellCount = width * height;
  const cellsPerFace = cellCount;
  const { wrapX, wrapY, twistX, twistY } = gridWrap(topo);

  const terrain: Terrain[] = new Array(cellCount);
  for (let y = 0; y < height; y++) {
    const row = grid.terrain[y] ?? '';
    for (let x = 0; x < width; x++) {
      const ch = row[x];
      terrain[y * width + x] = ch === '#' ? 'wall' : ch === '~' ? 'void' : 'floor';
    }
  }
  const passable = terrain.map((t) => t === 'floor');

  const neighbors = new Int16Array(cellCount * 4).fill(-1);
  const nextDir = new Int8Array(cellCount * 4).fill(-1);
  const faceOfCell = new Int16Array(cellCount);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const cell = y * width + x;
      faceOfCell[cell] = 0;
      for (let dir = 0 as Dir; dir < 4; dir = (dir + 1) as Dir) {
        let nx = x;
        let ny = y;
        if (dir === 0) ny -= 1;
        else if (dir === 1) nx += 1;
        else if (dir === 2) ny += 1;
        else nx -= 1;

        let crossedX = false;
        let crossedY = false;
        if (nx < 0) {
          if (wrapX) nx += width;
          else continue;
          crossedX = true;
        } else if (nx >= width) {
          if (wrapX) nx -= width;
          else continue;
          crossedX = true;
        }
        if (ny < 0) {
          if (wrapY) ny += height;
          else continue;
          crossedY = true;
        } else if (ny >= height) {
          if (wrapY) ny -= height;
          else continue;
          crossedY = true;
        }
        // 跨越扭转接缝时，另一坐标镜像翻转。一次移动只会跨一个方向的接缝。
        if (crossedX && twistX) ny = height - 1 - ny;
        if (crossedY && twistY) nx = width - 1 - nx;
        const target = ny * width + nx;
        neighbors[cell * 4 + dir] = target;
        nextDir[cell * 4 + dir] = dir;
      }
    }
  }

  const initialPlayer = entityToCell(level, level.entities.player, width, height, 0);
  const initialBoxes = level.entities.boxes
    .map((p) => entityToCell(level, p, width, height, 0))
    .sort((a, b) => a - b);
  const goalCells = [...new Set(level.entities.goals.map((p) => entityToCell(level, p, width, height, 0)))].sort(
    (a, b) => a - b,
  );
  if (initialPlayer < 0 || initialBoxes.some((c) => c < 0) || goalCells.some((c) => c < 0)) {
    throw new Error('关卡实体坐标越界');
  }

  const board: Board = {
    level,
    topology: topo,
    kind: topo.kind,
    width,
    height,
    faceSize: 0,
    faceCount: 1,
    faceIds: [],
    cellsPerFace,
    cellCount,
    terrain,
    passable,
    neighbors,
    nextDir,
    faceOfCell,
    goalCells,
    goalFlags: new Uint8Array(cellCount),
    initialBoxes,
    initialPlayer,
    boxReachable: new Uint8Array(cellCount),
  };
  for (const g of goalCells) board.goalFlags[g] = 1;
  board.boxReachable = computeBoxReachable(board);
  return board;
}

function buildSphereBoard(level: LevelData, topo: SphereTopology): Board {
  const N = topo.faceSize;
  const faceCount = 6;
  const cellsPerFace = N * N;
  const cellCount = cellsPerFace * faceCount;
  const faces = level.faces;
  if (!faces) throw new Error('六面关卡缺少 faces');

  const terrain: Terrain[] = new Array(cellCount);
  for (let fi = 0; fi < faceCount; fi++) {
    const face = SPHERE_FACES[fi];
    const rows = faces[face];
    if (!rows) throw new Error(`缺少面 ${face}`);
    for (let y = 0; y < N; y++) {
      const row = rows[y] ?? '';
      for (let x = 0; x < N; x++) {
        const ch = row[x];
        terrain[fi * cellsPerFace + y * N + x] = ch === '#' ? 'wall' : ch === '~' ? 'void' : 'floor';
      }
    }
  }
  const passable = terrain.map((t) => t === 'floor');
  const neighbors = new Int16Array(cellCount * 4).fill(-1);
  const nextDir = new Int8Array(cellCount * 4).fill(-1);
  const faceOfCell = new Int16Array(cellCount);

  for (let fi = 0; fi < faceCount; fi++) {
    const face = SPHERE_FACES[fi];
    const basis = FACE_BASIS[face];
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const cell = fi * cellsPerFace + y * N + x;
        faceOfCell[cell] = fi;
        const p = sphereCellCenter(face, x, y, N);
        for (let dir = 0 as Dir; dir < 4; dir = (dir + 1) as Dir) {
          const inside =
            (dir === 0 && y > 0) ||
            (dir === 1 && x < N - 1) ||
            (dir === 2 && y < N - 1) ||
            (dir === 3 && x > 0);
          if (inside) {
            let tx = x;
            let ty = y;
            if (dir === 0) ty -= 1;
            else if (dir === 1) tx += 1;
            else if (dir === 2) ty += 1;
            else tx -= 1;
            neighbors[cell * 4 + dir] = fi * cellsPerFace + ty * N + tx;
            nextDir[cell * 4 + dir] = dir;
            continue;
          }

          // 跨棱：把当前格中心沿局部方向翻到相邻面。
          const dv = sphereDirVector(face, dir);
          const targetFaceName = FACE_BY_NORMAL[dv.join(',')];
          if (!targetFaceName) continue;
          const targetFaceIdx = SPHERE_FACES.indexOf(targetFaceName);
          const tb = FACE_BASIS[targetFaceName];

          // p = n + a*dv + b*e
          let a: number;
          let b: number;
          let e: Vec3;
          if (dir === 1 || dir === 3) {
            const u = -1 + (2 * x + 1) / N;
            const v = -1 + (2 * y + 1) / N;
            a = dir === 1 ? u : -u;
            b = v;
            e = basis.d;
          } else {
            const u = -1 + (2 * x + 1) / N;
            const v = -1 + (2 * y + 1) / N;
            a = dir === 2 ? v : -v;
            b = u;
            e = basis.r;
          }
          // 目标格中心 = dv + a*n + b*e（目标面法线即 dv）
          const targetPoint = add(add(dv, scale(basis.n, a)), scale(e, b));
          const tangent = sub(targetPoint, tb.n);
          const u2 = dot(tangent, tb.r);
          const v2 = dot(tangent, tb.d);
          const tx = Math.round(((u2 + 1) * N) / 2 - 0.5);
          const ty = Math.round(((v2 + 1) * N) / 2 - 0.5);
          if (tx < 0 || ty < 0 || tx >= N || ty >= N) continue;
          const targetCell = targetFaceIdx * cellsPerFace + ty * N + tx;
          neighbors[cell * 4 + dir] = targetCell;

          // 继续直行的本地方向：把 P→T 的位移投影到目标面切平面，取最贴近的本地轴。
          const T = sphereCellCenter(targetFaceName, tx, ty, N);
          const displacement = sub(T, p);
          const planar = sub(displacement, scale(tb.n, dot(displacement, tb.n)));
          let bestDir: Dir = 0;
          let bestDot = -Infinity;
          for (let nd = 0 as Dir; nd < 4; nd = (nd + 1) as Dir) {
            const val = dot(planar, sphereDirVector(targetFaceName, nd));
            if (val > bestDot) {
              bestDot = val;
              bestDir = nd;
            }
          }
          nextDir[cell * 4 + dir] = bestDir;
        }
      }
    }
  }

  const initialPlayer = entityToCell(level, level.entities.player, 0, 0, N);
  const initialBoxes = level.entities.boxes
    .map((p) => entityToCell(level, p, 0, 0, N))
    .sort((a, b) => a - b);
  const goalCells = [...new Set(level.entities.goals.map((p) => entityToCell(level, p, 0, 0, N)))].sort(
    (a, b) => a - b,
  );
  if (initialPlayer < 0 || initialBoxes.some((c) => c < 0) || goalCells.some((c) => c < 0)) {
    throw new Error('关卡实体坐标越界');
  }

  const board: Board = {
    level,
    topology: topo,
    kind: 'sphere',
    width: N,
    height: N,
    faceSize: N,
    faceCount,
    faceIds: SPHERE_FACES,
    cellsPerFace,
    cellCount,
    terrain,
    passable,
    neighbors,
    nextDir,
    faceOfCell,
    goalCells,
    goalFlags: new Uint8Array(cellCount),
    initialBoxes,
    initialPlayer,
    boxReachable: new Uint8Array(cellCount),
  };
  for (const g of goalCells) board.goalFlags[g] = 1;
  board.boxReachable = computeBoxReachable(board);
  return board;
}

/**
 * 忽略其他箱子，计算每个格子上的箱子是否能被推到至少一个目标点。
 * 做法：枚举所有合法“地形意义上的推箱” s → t（要求玩家在 s 的反方向、t 可走），
 * 从目标点沿反向边搜索。
 */
function computeBoxReachable(board: Board): Uint8Array {
  const { cellCount, passable, neighbors, goalFlags } = board;
  const reverseEdges: number[][] = Array.from({ length: cellCount }, () => []);
  for (let s = 0; s < cellCount; s++) {
    if (!passable[s]) continue;
    for (let d = 0 as Dir; d < 4; d = (d + 1) as Dir) {
      const t = neighbors[s * 4 + d];
      if (t < 0 || !passable[t]) continue;
      const playerBehind = neighbors[s * 4 + OPPOSITE_DIR[d]];
      if (playerBehind < 0 || !passable[playerBehind]) continue;
      reverseEdges[t].push(s);
    }
  }
  const reachable = new Uint8Array(cellCount);
  const queue: number[] = [];
  for (let i = 0; i < cellCount; i++) {
    if (goalFlags[i]) {
      reachable[i] = 1;
      queue.push(i);
    }
  }
  for (let head = 0; head < queue.length; head++) {
    const t = queue[head];
    for (const s of reverseEdges[t]) {
      if (!reachable[s]) {
        reachable[s] = 1;
        queue.push(s);
      }
    }
  }
  return reachable;
}

/** 某格沿 dir 的相邻格编号；不存在返回 -1。 */
export function neighborOf(board: Board, cell: number, dir: Dir): number {
  return board.neighbors[cell * 4 + dir];
}

/**
 * 从 cell 沿 dir 走一步；若该步会推动箱子，返回推到的目标格，
 * 否则返回 -1。不检查推动目标是否被其他箱子占用。
 */
export function pushDestination(board: Board, cell: number, dir: Dir): number {
  const target = board.neighbors[cell * 4 + dir];
  if (target < 0) return -1;
  const continueDir = board.nextDir[cell * 4 + dir];
  if (continueDir < 0) return -1;
  return board.neighbors[target * 4 + continueDir];
}
