/* eslint-disable no-console */
/**
 * 官方关卡生成流水线（开发期脚本，不进入游戏运行时）。
 *
 * 流程：
 *   1. 手工设计 5 个教学关；
 *   2. 对每个常规关卡模板，从“已通关”状态做随机逆向拉箱/走动，
 *      得到必然可解的开局；
 *   3. 用求解器计算最少步数与推动数，只保留在预算内可解且满足难度区间的候选；
 *   4. 输出 src/data/official-levels.json。
 *
 * 运行：npm run generate:levels
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { solveBoard } from '../src/game/solver';
import { buildBoard, cellToEntity } from '../src/game/topology';
import {
  OPPOSITE_DIR,
  SPHERE_FACES,
  type Dir,
  type EntityPos,
  type LevelData,
  type SphereFace,
  type TopologySpec,
} from '../src/game/types';
import { validateLevel } from '../src/game/validate';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const OUT_FILE = path.join(ROOT, 'src', 'data', 'official-levels.json');

/** 确定性伪随机数生成器。 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function shuffle<T>(arr: T[], rng: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

type TerrainSource =
  | { kind: 'grid'; rows: string[] }
  | { kind: 'faces'; faces: Record<SphereFace, string[]> };

interface BaseSpec {
  title: string;
  boxes: number;
  steps: number;
  attempts: number;
  pullChance: number;
  minPulls: number;
  parMin: number;
  parMax: number;
  pushMin: number;
  solveBudgetMs: number;
}

type RegularSpec = BaseSpec &
  (
    | { topology: Exclude<TopologySpec, { kind: 'sphere' }>; terrain: { kind: 'grid'; rows: string[] } }
    | { topology: Extract<TopologySpec, { kind: 'sphere' }>; terrain: { kind: 'faces'; faces: Record<SphereFace, string[]> } }
  );

function floorPositions(spec: RegularSpec): EntityPos[] {
  const result: EntityPos[] = [];
  if (spec.terrain.kind === 'grid') {
    spec.terrain.rows.forEach((row, y) => {
      [...row].forEach((ch, x) => {
        if (ch === '.') result.push({ x, y });
      });
    });
  } else {
    for (const face of SPHERE_FACES) {
      spec.terrain.faces[face].forEach((row, y) => {
        [...row].forEach((ch, x) => {
          if (ch === '.') result.push({ face, x, y });
        });
      });
    }
  }
  return result;
}

function shellLevel(spec: RegularSpec): LevelData {
  const floors = floorPositions(spec);
  if (floors.length < 3) throw new Error(`${spec.title} 地板太少`);
  const base = {
    schemaVersion: '1.0' as const,
    id: 'shell',
    title: spec.title,
    topology: spec.topology,
    entities: {
      player: floors[0],
      boxes: [floors[1]],
      goals: [floors[2]],
    },
    meta: { isTutorial: false, solvable: true, parMoves: 0, parPushes: 0 },
  };
  if (spec.terrain.kind === 'grid') {
    return {
      ...base,
      grid: {
        width: spec.terrain.rows[0].length,
        height: spec.terrain.rows.length,
        terrain: spec.terrain.rows,
      },
    };
  }
  return { ...base, faces: spec.terrain.faces };
}

function makeLevelFromState(
  spec: RegularSpec,
  title: string,
  id: string,
  player: number,
  boxes: number[],
  goals: number[],
  cellsToPos: (cell: number) => EntityPos,
): LevelData {
  const base = {
    schemaVersion: '1.0' as const,
    id,
    title,
    topology: spec.topology,
    entities: {
      player: cellsToPos(player),
      boxes: [...boxes].sort((a, b) => a - b).map(cellsToPos),
      goals: [...goals].sort((a, b) => a - b).map(cellsToPos),
    },
    meta: {
      isTutorial: false,
      solvable: true,
      parMoves: 0,
      parPushes: 0,
      solverStatus: 'solvable' as const,
    },
  };
  if (spec.terrain.kind === 'grid') {
    return {
      ...base,
      grid: {
        width: spec.terrain.rows[0].length,
        height: spec.terrain.rows.length,
        terrain: spec.terrain.rows,
      },
    };
  }
  return { ...base, faces: spec.terrain.faces };
}

interface Candidate {
  level: LevelData;
  parMoves: number;
  parPushes: number;
  elapsedMs: number;
}

interface CandidateStats {
  attempts: number;
  solved: number;
  unsolvable: number;
  unknown: number;
  parLow: number;
  parHigh: number;
  pushLow: number;
  earlyRejects: number;
  lowPulls: number;
  alreadySolved: number;
  invalidLevel: number;
  maxElapsed: number;
}

function newCandidateStats(): CandidateStats {
  return {
    attempts: 0,
    solved: 0,
    unsolvable: 0,
    unknown: 0,
    parLow: 0,
    parHigh: 0,
    pushLow: 0,
    earlyRejects: 0,
    lowPulls: 0,
    alreadySolved: 0,
    invalidLevel: 0,
    maxElapsed: 0,
  };
}

function generateCandidate(
  spec: RegularSpec,
  id: string,
  rng: () => number,
  stats: CandidateStats,
): Candidate | null {
  stats.attempts++;
  // 逆向随机游走中主动提高拉箱频率、拉长步数，避免目标点附近太早“无事可做”。
  const pullChance = Math.max(spec.pullChance, 0.8);
  const totalSteps = spec.steps + 40;
  const shell = shellLevel(spec);
  const board = buildBoard(shell);
  const floors: number[] = [];
  for (let c = 0; c < board.cellCount; c++) if (board.passable[c]) floors.push(c);
  if (floors.length < spec.boxes + 1) {
    stats.earlyRejects++;
    return null;
  }

  const sampled = shuffle(floors, rng);
  const goalCells = sampled.slice(0, spec.boxes);
  const boxes = new Set<number>(goalCells);
  let player = sampled[spec.boxes];
  let pulls = 0;

  const occupancy = () => {
    const occ = new Uint8Array(board.cellCount);
    for (const b of boxes) occ[b] = 1;
    return occ;
  };

  for (let step = 0; step < totalSteps; step++) {
    const occ = occupancy();
    type Action =
      | { type: 'move'; dir: Dir; target: number }
      | { type: 'pull'; dir: Dir; boxAt: number; behind: number };
    const moves: Action[] = [];
    const pullActions: Action[] = [];
    for (let dir = 0 as Dir; dir < 4; dir = (dir + 1) as Dir) {
      const target = board.neighbors[player * 4 + dir];
      if (target >= 0 && board.passable[target] && !occ[target]) {
        moves.push({ type: 'move', dir, target });
      }
      if (target >= 0 && board.passable[target] && occ[target]) {
        const behind = board.neighbors[player * 4 + OPPOSITE_DIR[dir]];
        if (behind >= 0 && board.passable[behind] && !occ[behind]) {
          pullActions.push({ type: 'pull', dir, boxAt: target, behind });
        }
      }
    }
    if (moves.length === 0 && pullActions.length === 0) break;
    let pool: Action[];
    if (pullActions.length > 0 && (moves.length === 0 || rng() < pullChance)) {
      pool = pullActions;
    } else if (moves.length > 0) {
      pool = moves;
    } else {
      pool = pullActions;
    }
    const action = pool[Math.floor(rng() * pool.length)];
    if (action.type === 'move') {
      player = action.target;
    } else {
      boxes.delete(action.boxAt);
      boxes.add(player);
      player = action.behind;
      pulls++;
    }
  }
  if (pulls < spec.minPulls) {
    stats.earlyRejects++;
    stats.lowPulls++;
    return null;
  }

  const boxArr = [...boxes].sort((a, b) => a - b);
  const goalSet = new Set(goalCells);
  if (boxArr.length === goalSet.size && boxArr.every((b) => goalSet.has(b))) {
    stats.earlyRejects++;
    stats.alreadySolved++;
    return null; // 开局已通关
  }

  const cellsToPos = (cell: number) => cellToEntity(board, cell);
  const level = makeLevelFromState(spec, spec.title, id, player, boxArr, goalCells, cellsToPos);
  const validation = validateLevel(level);
  if (!validation.valid) {
    stats.earlyRejects++;
    stats.invalidLevel++;
    if (process.env.DEBUG_LEVELS && validation.errors.length) {
      console.log(`  校验失败 ${id}:`, validation.errors.slice(0, 2).join(' | '));
    }
    return null;
  }

  const candidateBoard = buildBoard(level);
  const solved = solveBoard(candidateBoard, {
    budgetMs: spec.solveBudgetMs,
    includeSolution: false,
  });
  stats.maxElapsed = Math.max(stats.maxElapsed, solved.elapsedMs);
  if (solved.status === 'unsolvable') {
    stats.unsolvable++;
    return null;
  }
  if (solved.status === 'unknown') {
    stats.unknown++;
    return null;
  }
  if (solved.parMoves === null || solved.parPushes === null) {
    stats.unsolvable++;
    return null;
  }
  stats.solved++;
  if (solved.parMoves < spec.parMin) {
    stats.parLow++;
    return null;
  }
  if (solved.parMoves > spec.parMax) {
    stats.parHigh++;
    return null;
  }
  if (solved.parPushes < spec.pushMin) {
    stats.pushLow++;
    return null;
  }
  return {
    level: {
      ...level,
      meta: {
        isTutorial: false,
        solvable: true,
        parMoves: solved.parMoves,
        parPushes: solved.parPushes,
        solverStatus: 'solvable',
      },
    },
    parMoves: solved.parMoves,
    parPushes: solved.parPushes,
    elapsedMs: solved.elapsedMs,
  };
}

function generateRegular(spec: RegularSpec, id: string, title: string): LevelData {
  let best: Candidate | null = null;
  const stats = newCandidateStats();
  const debug = (process.env.DEBUG_LEVELS ?? '').split(',').includes(id) || (process.env.DEBUG_LEVELS ?? '') === '*';
  for (let attempt = 0; attempt < Math.max(spec.attempts, 36); attempt++) {
    const rng = mulberry32(hashString(`${id}:${attempt}:${spec.title}`));
    const candidate = generateCandidate(spec, id, rng, stats);
    if (!candidate) continue;
    if (
      !best ||
      candidate.parMoves > best.parMoves ||
      (candidate.parMoves === best.parMoves && candidate.parPushes > best.parPushes)
    ) {
      best = candidate;
    }
  }
  if (!best) {
    if (debug) console.log(`  诊断 ${id}:`, JSON.stringify(stats));
    throw new Error(`无法为 ${id} ${title} 生成满足条件的关卡；请调整模板或难度区间`);
  }
  return { ...best.level, title };
}

// ---------------------------------------------------------------------------
// 教学关（手工设计，求解器验证元数据）
// ---------------------------------------------------------------------------

const TUTORIALS: LevelData[] = [
  {
    schemaVersion: '1.0',
    id: 'official-001',
    title: '初次推动',
    topology: { kind: 'plane', wrapX: false, wrapY: false },
    grid: {
      width: 5,
      height: 5,
      terrain: ['#####', '#...#', '#...#', '#...#', '#####'],
    },
    entities: {
      player: { x: 1, y: 3 },
      boxes: [{ x: 1, y: 2 }],
      goals: [{ x: 1, y: 1 }],
    },
    meta: { isTutorial: true, solvable: true, parMoves: 0, parPushes: 0, solverStatus: 'solvable' },
  },
  {
    schemaVersion: '1.0',
    id: 'official-002',
    title: '两只箱子',
    topology: { kind: 'plane', wrapX: false, wrapY: false },
    grid: {
      width: 7,
      height: 7,
      terrain: ['#######', '#.....#', '#.....#', '#.....#', '#.....#', '#.....#', '#######'],
    },
    entities: {
      player: { x: 3, y: 5 },
      boxes: [
        { x: 2, y: 2 },
        { x: 4, y: 2 },
      ],
      goals: [
        { x: 2, y: 4 },
        { x: 4, y: 4 },
      ],
    },
    meta: { isTutorial: true, solvable: true, parMoves: 0, parPushes: 0, solverStatus: 'solvable' },
  },
  {
    schemaVersion: '1.0',
    id: 'official-003',
    title: '绕到那边',
    topology: { kind: 'cylinder', wrapX: true, wrapY: false },
    grid: {
      width: 7,
      height: 5,
      terrain: ['#######', '.......', '.......', '.......', '#######'],
    },
    entities: {
      player: { x: 1, y: 2 },
      boxes: [{ x: 0, y: 2 }],
      goals: [{ x: 5, y: 2 }],
    },
    meta: { isTutorial: true, solvable: true, parMoves: 0, parPushes: 0, solverStatus: 'solvable' },
  },
  {
    schemaVersion: '1.0',
    id: 'official-004',
    title: '四面八方',
    topology: { kind: 'torus', wrapX: true, wrapY: true },
    grid: {
      width: 6,
      height: 6,
      terrain: ['......', '......', '......', '......', '......', '......'],
    },
    entities: {
      player: { x: 1, y: 5 },
      boxes: [{ x: 1, y: 0 }],
      goals: [{ x: 1, y: 1 }],
    },
    meta: { isTutorial: true, solvable: true, parMoves: 0, parPushes: 0, solverStatus: 'solvable' },
  },
  {
    schemaVersion: '1.0',
    id: 'official-005',
    title: '拐个弯',
    topology: { kind: 'sphere', faceSize: 3, shape: 'cube' },
    faces: {
      U: ['...', '...', '...'],
      F: ['...', '...', '...'],
      R: ['...', '...', '...'],
      B: ['...', '...', '...'],
      L: ['...', '...', '...'],
      D: ['...', '...', '...'],
    },
    entities: {
      player: { face: 'F', x: 1, y: 2 },
      boxes: [{ face: 'D', x: 1, y: 0 }],
      goals: [{ face: 'D', x: 1, y: 1 }],
    },
    meta: { isTutorial: true, solvable: true, parMoves: 0, parPushes: 0, solverStatus: 'solvable' },
  },
];

// ---------------------------------------------------------------------------
// 常规关卡模板
// ---------------------------------------------------------------------------

const REGULAR_SPECS: RegularSpec[] = [
  // ---------------- 平面 (official-006 ~ 011) ----------------
  {
    title: '小小转角',
    topology: { kind: 'plane', wrapX: false, wrapY: false },
    terrain: { kind: 'grid', rows: ['#######', '#.....#', '#..#..#', '#.....#', '#.....#', '#######'] },
    boxes: 2,
    steps: 26,
    attempts: 24,
    pullChance: 0.55,
    minPulls: 4,
    parMin: 4,
    parMax: 14,
    pushMin: 4,
    solveBudgetMs: 1200,
  },
  {
    title: '对称的墙',
    topology: { kind: 'plane', wrapX: false, wrapY: false },
    terrain: {
      kind: 'grid',
      rows: ['########', '#......#', '#..##..#', '#..##..#', '#......#', '#......#', '########'],
    },
    boxes: 2,
    steps: 34,
    attempts: 24,
    pullChance: 0.55,
    minPulls: 5,
    parMin: 6,
    parMax: 18,
    pushMin: 5,
    solveBudgetMs: 1500,
  },
  {
    title: '方寸之间',
    topology: { kind: 'plane', wrapX: false, wrapY: false },
    terrain: {
      kind: 'grid',
      rows: ['#########', '#.......#', '#..###..#', '#.......#', '#..#....#', '#.......#', '#########'],
    },
    boxes: 3,
    steps: 42,
    attempts: 24,
    pullChance: 0.55,
    minPulls: 6,
    parMin: 8,
    parMax: 22,
    pushMin: 6,
    solveBudgetMs: 1500,
  },
  {
    title: '分道扬镳',
    topology: { kind: 'plane', wrapX: false, wrapY: false },
    terrain: {
      kind: 'grid',
      rows: [
        '##########',
        '#........#',
        '#..##....#',
        '#..#.....#',
        '#.....##.#',
        '#.....#..#',
        '#........#',
        '##########',
      ],
    },
    boxes: 3,
    steps: 48,
    attempts: 20,
    pullChance: 0.5,
    minPulls: 6,
    parMin: 10,
    parMax: 26,
    pushMin: 6,
    solveBudgetMs: 1800,
  },
  {
    title: '留一条路',
    topology: { kind: 'plane', wrapX: false, wrapY: false },
    terrain: {
      kind: 'grid',
      rows: [
        '########',
        '#......#',
        '#.####.#',
        '#......#',
        '#......#',
        '#.####.#',
        '#......#',
        '########',
      ],
    },
    boxes: 2,
    steps: 38,
    attempts: 24,
    pullChance: 0.55,
    minPulls: 5,
    parMin: 8,
    parMax: 22,
    pushMin: 5,
    solveBudgetMs: 1500,
  },
  {
    title: '四角归位',
    topology: { kind: 'plane', wrapX: false, wrapY: false },
    terrain: {
      kind: 'grid',
      rows: [
        '#########',
        '#.......#',
        '#.#..#..#',
        '#....#..#',
        '#..#....#',
        '#..#.#..#',
        '#.......#',
        '#########',
      ],
    },
    boxes: 3,
    steps: 46,
    attempts: 20,
    pullChance: 0.5,
    minPulls: 6,
    parMin: 10,
    parMax: 28,
    pushMin: 6,
    solveBudgetMs: 1800,
  },

  // ---------------- 左右环绕 (official-012 ~ 015) ----------------
  {
    title: '绕一圈',
    topology: { kind: 'cylinder', wrapX: true, wrapY: false },
    terrain: {
      kind: 'grid',
      rows: ['#######', '.......', '..#.#..', '.......', '..#.#..', '#######'],
    },
    boxes: 2,
    steps: 28,
    attempts: 24,
    pullChance: 0.55,
    minPulls: 4,
    parMin: 4,
    parMax: 14,
    pushMin: 4,
    solveBudgetMs: 1200,
  },
  {
    title: '左顾右盼',
    topology: { kind: 'cylinder', wrapX: true, wrapY: false },
    terrain: {
      kind: 'grid',
      rows: ['########', '........', '..#..#..', '........', '.#.#.#..', '........', '########'],
    },
    boxes: 3,
    steps: 40,
    attempts: 24,
    pullChance: 0.55,
    minPulls: 6,
    parMin: 8,
    parMax: 22,
    pushMin: 6,
    solveBudgetMs: 1500,
  },
  {
    title: '绕过挡板',
    topology: { kind: 'cylinder', wrapX: true, wrapY: false },
    terrain: {
      kind: 'grid',
      rows: ['#########', '.........', '..#...#..', '.........', '.#..#..#.', '.........', '#########'],
    },
    boxes: 3,
    steps: 46,
    attempts: 22,
    pullChance: 0.5,
    minPulls: 6,
    parMin: 10,
    parMax: 26,
    pushMin: 6,
    solveBudgetMs: 1800,
  },
  {
    title: '两头相会',
    topology: { kind: 'cylinder', wrapX: true, wrapY: false },
    terrain: {
      kind: 'grid',
      rows: [
        '########',
        '........',
        '.#....#.',
        '...#....',
        '....#...',
        '.#....#.',
        '........',
        '########',
      ],
    },
    boxes: 3,
    steps: 110,
    attempts: 30,
    pullChance: 0.8,
    minPulls: 6,
    parMin: 10,
    parMax: 28,
    pushMin: 6,
    solveBudgetMs: 1800,
  },

  // ---------------- 上下环绕 (official-016 ~ 019) ----------------
  {
    title: '上下之间',
    topology: { kind: 'cylinder', wrapX: false, wrapY: true },
    terrain: {
      kind: 'grid',
      rows: ['#....#', '#....#', '..##..', '#....#', '..##..', '#....#', '#....#'],
    },
    boxes: 2,
    steps: 28,
    attempts: 24,
    pullChance: 0.55,
    minPulls: 4,
    parMin: 4,
    parMax: 14,
    pushMin: 4,
    solveBudgetMs: 1200,
  },
  {
    title: '翻过山脊',
    topology: { kind: 'cylinder', wrapX: false, wrapY: true },
    terrain: {
      kind: 'grid',
      rows: [
        '#.....#',
        '#.....#',
        '..#.#..',
        '#.....#',
        '.#.#...',
        '#.....#',
        '..#.#..',
        '#.....#',
      ],
    },
    boxes: 3,
    steps: 40,
    attempts: 24,
    pullChance: 0.55,
    minPulls: 6,
    parMin: 8,
    parMax: 22,
    pushMin: 6,
    solveBudgetMs: 1500,
  },
  {
    title: '一条竖缝',
    topology: { kind: 'cylinder', wrapX: false, wrapY: true },
    terrain: {
      kind: 'grid',
      rows: ['#......#', '#..##..#', '#......#', '...#...#', '#......#', '#..##..#', '#......#'],
    },
    boxes: 3,
    steps: 46,
    attempts: 22,
    pullChance: 0.5,
    minPulls: 6,
    parMin: 10,
    parMax: 26,
    pushMin: 6,
    solveBudgetMs: 1800,
  },
  {
    title: '从容折返',
    topology: { kind: 'cylinder', wrapX: false, wrapY: true },
    terrain: {
      kind: 'grid',
      rows: [
        '#.....#',
        '.#...#.',
        '#.....#',
        '...#...',
        '#.....#',
        '.#...#.',
        '#.....#',
        '#.....#',
      ],
    },
    boxes: 3,
    steps: 48,
    attempts: 20,
    pullChance: 0.5,
    minPulls: 7,
    parMin: 10,
    parMax: 28,
    pushMin: 7,
    solveBudgetMs: 1800,
  },

  // ---------------- 环面 (official-020 ~ 023) ----------------
  {
    title: '四面来风',
    topology: { kind: 'torus', wrapX: true, wrapY: true },
    terrain: {
      kind: 'grid',
      rows: ['.......', '.......', '..#.#..', '.......', '..#.#..', '.......', '.......'],
    },
    boxes: 2,
    steps: 28,
    attempts: 24,
    pullChance: 0.55,
    minPulls: 4,
    parMin: 4,
    parMax: 14,
    pushMin: 4,
    solveBudgetMs: 1200,
  },
  {
    title: '兜兜转转',
    topology: { kind: 'torus', wrapX: true, wrapY: true },
    terrain: {
      kind: 'grid',
      rows: [
        '...##...',
        '........',
        '.#....#.',
        '........',
        '...#....',
        '..#..#..',
        '........',
      ],
    },
    boxes: 2,
    steps: 38,
    attempts: 24,
    pullChance: 0.55,
    minPulls: 5,
    parMin: 6,
    parMax: 18,
    pushMin: 5,
    solveBudgetMs: 1500,
  },
  {
    title: '周而复始',
    topology: { kind: 'torus', wrapX: true, wrapY: true },
    terrain: {
      kind: 'grid',
      rows: [
        '.........',
        '..#...#..',
        '.........',
        '...#.....',
        '.#.....#.',
        '.........',
        '....#....',
        '.........',
      ],
    },
    boxes: 3,
    steps: 42,
    attempts: 20,
    pullChance: 0.5,
    minPulls: 6,
    parMin: 8,
    parMax: 24,
    pushMin: 6,
    solveBudgetMs: 1800,
  },
  {
    title: '网中的箱子',
    topology: { kind: 'torus', wrapX: true, wrapY: true },
    terrain: {
      kind: 'grid',
      rows: [
        '..##....',
        '........',
        '.#..#...',
        '.....#..',
        '..#.....',
        '.....#..',
        '.#..#...',
        '........',
      ],
    },
    boxes: 3,
    steps: 48,
    attempts: 20,
    pullChance: 0.5,
    minPulls: 7,
    parMin: 10,
    parMax: 28,
    pushMin: 7,
    solveBudgetMs: 1800,
  },

  // ---------------- 六面体 (official-024 ~ 027) ----------------
  {
    title: '穿过折线',
    topology: { kind: 'sphere', faceSize: 3, shape: 'cube' },
    terrain: {
      kind: 'faces',
      faces: {
        U: ['...', '.#.', '...'],
        F: ['...', '...', '...'],
        R: ['...', '.#.', '...'],
        B: ['...', '...', '...'],
        L: ['...', '.~.', '...'],
        D: ['...', '...', '...'],
      },
    },
    boxes: 2,
    steps: 34,
    attempts: 24,
    pullChance: 0.55,
    minPulls: 5,
    parMin: 6,
    parMax: 18,
    pushMin: 5,
    solveBudgetMs: 1500,
  },
  {
    title: '屋顶与墙角',
    topology: { kind: 'sphere', faceSize: 4, shape: 'roundedCube' },
    terrain: {
      kind: 'faces',
      faces: {
        U: ['....', '.##.', '.##.', '....'],
        F: ['....', '....', '..#.', '....'],
        R: ['....', '....', '....', '....'],
        B: ['....', '.##.', '....', '....'],
        L: ['....', '.~~.', '.~~.', '....'],
        D: ['....', '....', '....', '....'],
      },
    },
    boxes: 3,
    steps: 40,
    attempts: 20,
    pullChance: 0.5,
    minPulls: 6,
    parMin: 8,
    parMax: 22,
    pushMin: 6,
    solveBudgetMs: 1800,
  },
  {
    title: '玲珑心',
    topology: { kind: 'sphere', faceSize: 3, shape: 'cube' },
    terrain: {
      kind: 'faces',
      faces: {
        U: ['.~.', '...', '.~.'],
        F: ['...', '.#.', '...'],
        R: ['...', '...', '.#.'],
        B: ['.#.', '...', '...'],
        L: ['...', '.#.', '...'],
        D: ['...', '...', '.#.'],
      },
    },
    boxes: 3,
    steps: 44,
    attempts: 20,
    pullChance: 0.5,
    minPulls: 6,
    parMin: 8,
    parMax: 24,
    pushMin: 6,
    solveBudgetMs: 1800,
  },
  {
    title: '方块的背面',
    topology: { kind: 'sphere', faceSize: 4, shape: 'roundedCube' },
    terrain: {
      kind: 'faces',
      faces: {
        U: ['~..~', '....', '....', '~..~'],
        F: ['....', '.##.', '....', '....'],
        R: ['....', '....', '..#.', '....'],
        B: ['....', '....', '....', '....'],
        L: ['....', '~..~', '....', '....'],
        D: ['....', '....', '.##.', '....'],
      },
    },
    boxes: 3,
    steps: 46,
    attempts: 18,
    pullChance: 0.5,
    minPulls: 6,
    parMin: 10,
    parMax: 26,
    pushMin: 6,
    solveBudgetMs: 1800,
  },

  // ---------------- 莫比乌斯带 (official-028 ~ 030) ----------------
  {
    title: '翻面之后',
    topology: { kind: 'mobius', wrapX: true, wrapY: false },
    terrain: {
      kind: 'grid',
      rows: ['#######', '.......', '..#.#..', '.......', '..#.#..', '#######'],
    },
    boxes: 2,
    steps: 30,
    attempts: 20,
    pullChance: 0.55,
    minPulls: 4,
    parMin: 4,
    parMax: 16,
    pushMin: 4,
    solveBudgetMs: 1200,
  },
  {
    title: '绕回背面',
    topology: { kind: 'mobius', wrapX: true, wrapY: false },
    terrain: {
      kind: 'grid',
      rows: [
        '########',
        '........',
        '..#..#..',
        '........',
        '.#....#.',
        '........',
        '########',
      ],
    },
    boxes: 3,
    steps: 42,
    attempts: 18,
    pullChance: 0.55,
    minPulls: 6,
    parMin: 8,
    parMax: 24,
    pushMin: 6,
    solveBudgetMs: 1500,
  },
  {
    title: '上下颠倒',
    topology: { kind: 'mobius', wrapX: false, wrapY: true },
    terrain: {
      kind: 'grid',
      rows: [
        '#....#',
        '#....#',
        '..##..',
        '#....#',
        '.#..#.',
        '#....#',
        '..##..',
        '#....#',
      ],
    },
    boxes: 2,
    steps: 32,
    attempts: 20,
    pullChance: 0.55,
    minPulls: 4,
    parMin: 4,
    parMax: 16,
    pushMin: 4,
    solveBudgetMs: 1200,
  },

  // ---------------- 克莱因瓶 (official-031 ~ 032) ----------------
  {
    title: '里外之间',
    topology: { kind: 'klein', wrapX: true, wrapY: true, twist: 'x' },
    terrain: {
      kind: 'grid',
      rows: [
        '.......',
        '..#.#..',
        '.......',
        '...#...',
        '.......',
        '..#.#..',
        '.......',
      ],
    },
    boxes: 2,
    steps: 30,
    attempts: 20,
    pullChance: 0.55,
    minPulls: 4,
    parMin: 4,
    parMax: 16,
    pushMin: 4,
    solveBudgetMs: 1200,
  },
  {
    title: '交叉小径',
    topology: { kind: 'klein', wrapX: true, wrapY: true, twist: 'y' },
    terrain: {
      kind: 'grid',
      rows: [
        '...##...',
        '........',
        '.#....#.',
        '........',
        '...#....',
        '..#..#..',
        '........',
      ],
    },
    boxes: 3,
    steps: 42,
    attempts: 18,
    pullChance: 0.55,
    minPulls: 6,
    parMin: 8,
    parMax: 24,
    pushMin: 6,
    solveBudgetMs: 1500,
  },
];

function main(): void {
  const levels: LevelData[] = [];

  // 教学关
  for (const tutorial of TUTORIALS) {
    const validation = validateLevel(tutorial);
    if (!validation.valid) throw new Error(`教学关不合法: ${validation.errors.join('; ')}`);
    const solved = solveBoard(buildBoard(tutorial));
    if (solved.status !== 'solvable' || solved.parMoves === null || solved.parPushes === null) {
      throw new Error(`教学关 ${tutorial.id} 求解失败: ${solved.status}`);
    }
    levels.push({
      ...tutorial,
      meta: {
        isTutorial: true,
        solvable: true,
        parMoves: solved.parMoves,
        parPushes: solved.parPushes,
        solverStatus: 'solvable',
      },
    });
    console.log(
      `✓ ${tutorial.id} ${tutorial.title} [教学] 步数 ${solved.parMoves} 推动 ${solved.parPushes} (${solved.elapsedMs.toFixed(1)}ms)`,
    );
  }

  // 常规关
  let index = TUTORIALS.length + 1;
  for (const spec of REGULAR_SPECS) {
    const id = `official-${String(index).padStart(3, '0')}`;
    const level = generateRegular(spec, id, spec.title);
    const validation = validateLevel(level);
    if (!validation.valid) throw new Error(`生成的关卡不合法: ${validation.errors.join('; ')}`);
    levels.push(level);
    console.log(
      `✓ ${id} ${level.title} [${level.topology.kind}${
        level.topology.kind === 'cylinder' || level.topology.kind === 'mobius'
          ? level.topology.wrapX
            ? ' wrapX'
            : ' wrapY'
          : level.topology.kind === 'klein'
            ? ` twist${level.topology.twist.toUpperCase()}`
            : ''
      }] 步数 ${level.meta.parMoves} 推动 ${level.meta.parPushes}`,
    );
    index++;
  }

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, JSON.stringify(levels, null, 2) + '\n', 'utf8');
  console.log(`\n共 ${levels.length} 关，已写入 ${path.relative(ROOT, OUT_FILE)}`);
}

main();
