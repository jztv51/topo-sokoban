import type { Board, Dir, SolveResult } from './types';
import { buildBoard, pushDestination } from './topology';
import type { LevelData } from './types';
import { validateLevel } from './validate';

export const SOLVER_DEFAULT_BUDGET_MS = 10_000;

export interface SolveOptions {
  /** 单次求解时间预算，默认 10 秒。超时返回 unknown。 */
  budgetMs?: number;
  /** 计时函数，测试可注入。 */
  now?: () => number;
  /**
   * 是否同时重建最优移动序列。默认 true。
   * 只用最优值做校验/关卡流水线时可以设为 false 以节省内存。
   */
  includeSolution?: boolean;
}

interface SearchNode {
  player: number;
  boxes: number[];
  moves: number;
  pushes: number;
}

function stateKey(player: number, boxes: readonly number[]): string {
  return `${player}|${boxes.join(',')}`;
}

function goalReached(board: Board, boxes: readonly number[]): boolean {
  let covered = 0;
  for (const b of boxes) {
    if (board.goalFlags[b]) covered++;
  }
  return covered === board.goalCells.length;
}

/** 小顶堆：按 (moves, pushes) 字典序优先，保证先弹出步数最少、再推动最少的状态。 */
class SearchHeap {
  private items: SearchNode[] = [];

  get size(): number {
    return this.items.length;
  }

  private less(a: SearchNode, b: SearchNode): boolean {
    return a.moves < b.moves || (a.moves === b.moves && a.pushes < b.pushes);
  }

  push(node: SearchNode): void {
    const items = this.items;
    items.push(node);
    let i = items.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (!this.less(items[i], items[parent])) break;
      [items[i], items[parent]] = [items[parent], items[i]];
      i = parent;
    }
  }

  pop(): SearchNode | undefined {
    const items = this.items;
    if (items.length === 0) return undefined;
    const top = items[0];
    const last = items.pop()!;
    if (items.length > 0) {
      items[0] = last;
      let i = 0;
      for (;;) {
        const left = i * 2 + 1;
        const right = left + 1;
        let smallest = i;
        if (left < items.length && this.less(items[left], items[smallest])) smallest = left;
        if (right < items.length && this.less(items[right], items[smallest])) smallest = right;
        if (smallest === i) break;
        [items[i], items[smallest]] = [items[smallest], items[i]];
        i = smallest;
      }
    }
    return top;
  }
}

function defaultNow(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

/**
 * 确定性求解器（不是游戏内 AI）。
 *
 * 主目标：最少步数（每次移动到相邻格计 1 步，推箱也计 1 步）。
 * 次目标：在最少步数的解中，推动次数最少。
 * 返回三态：
 *   - solvable：找到最优解；
 *   - unsolvable：搜索空间已穷尽且无解；
 *   - unknown：预算内未完成搜索（绝不能当作 unsolvable）。
 */
export function solveBoard(board: Board, options: SolveOptions = {}): SolveResult {
  const budgetMs = Math.max(0, options.budgetMs ?? SOLVER_DEFAULT_BUDGET_MS);
  const now = options.now ?? defaultNow;
  const includeSolution = options.includeSolution !== false;
  const startedAt = now();

  const { initialPlayer, initialBoxes, goalFlags, passable, neighbors, nextDir } = board;
  const goalCount = board.goalCells.length;

  if (goalCount === 0) {
    return { status: 'unsolvable', parMoves: null, parPushes: null, elapsedMs: now() - startedAt, explored: 0 };
  }
  // 只依赖地形的“死格”是严格证明：箱子若在非目标死格上，可直接判定不可解。
  for (const b of initialBoxes) {
    if (!goalFlags[b] && !board.boxReachable[b]) {
      return { status: 'unsolvable', parMoves: null, parPushes: null, elapsedMs: now() - startedAt, explored: 0 };
    }
  }
  if (goalReached(board, initialBoxes)) {
    return {
      status: 'solvable',
      parMoves: 0,
      parPushes: 0,
      solution: includeSolution ? [] : undefined,
      elapsedMs: now() - startedAt,
      explored: 1,
    };
  }

  const start: SearchNode = { player: initialPlayer, boxes: [...initialBoxes], moves: 0, pushes: 0 };
  const dist = new Map<string, number>(); // key -> cost 编码，低位比较用
  const parent = includeSolution ? new Map<string, { prev: string; dir: Dir }>() : null;
  const heap = new SearchHeap();
  const startKey = stateKey(start.player, start.boxes);
  // cost = moves * SCALE + pushes；在合理范围内与字典序等价。
  const SCALE = 1_000_000_000;
  const pack = (moves: number, pushes: number) => moves * SCALE + pushes;
  dist.set(startKey, pack(0, 0));
  heap.push(start);
  let explored = 0;

  while (heap.size > 0) {
    if ((explored & 255) === 0 && now() - startedAt > budgetMs) {
      return {
        status: 'unknown',
        parMoves: null,
        parPushes: null,
        elapsedMs: now() - startedAt,
        explored,
      };
    }
    const node = heap.pop()!;
    explored++;
    const key = stateKey(node.player, node.boxes);
    const best = dist.get(key);
    if (best === undefined || best < pack(node.moves, node.pushes)) continue;
    if (goalReached(board, node.boxes)) {
      let solution: Dir[] | undefined;
      if (parent) {
        solution = [];
        let cur = key;
        while (cur !== startKey) {
          const link = parent.get(cur);
          if (!link) {
            solution = undefined;
            break;
          }
          solution.push(link.dir);
          cur = link.prev;
        }
        if (solution) solution.reverse();
      }
      return {
        status: 'solvable',
        parMoves: node.moves,
        parPushes: node.pushes,
        solution,
        elapsedMs: now() - startedAt,
        explored,
      };
    }

    const occupied = new Uint8Array(board.cellCount);
    for (const b of node.boxes) occupied[b] = 1;

    for (let dir = 0 as Dir; dir < 4; dir = (dir + 1) as Dir) {
      const target = neighbors[node.player * 4 + dir];
      if (target < 0 || !passable[target]) continue;

      let boxes = node.boxes;
      let pushes = node.pushes;
      if (occupied[target]) {
        const continueDir = nextDir[node.player * 4 + dir];
        if (continueDir < 0) continue;
        const dest = neighbors[target * 4 + continueDir];
        if (dest < 0 || !passable[dest] || occupied[dest]) continue;
        if (!goalFlags[dest] && !board.boxReachable[dest]) continue;
        boxes = node.boxes.slice();
        const bi = boxes.indexOf(target);
        boxes[bi] = dest;
        boxes.sort((a, b) => a - b);
        pushes++;
      }
      const nextMoves = node.moves + 1;
      const nextKey = stateKey(target, boxes);
      const nextCost = pack(nextMoves, pushes);
      const prev = dist.get(nextKey);
      if (prev !== undefined && prev <= nextCost) continue;
      dist.set(nextKey, nextCost);
      if (parent) parent.set(nextKey, { prev: key, dir });
      heap.push({ player: target, boxes, moves: nextMoves, pushes });
    }
  }

  return {
    status: 'unsolvable',
    parMoves: null,
    parPushes: null,
    elapsedMs: now() - startedAt,
    explored,
  };
}

/** 先校验合法性，再构建棋盘并求解。 */
export function solveLevelData(level: unknown, options: SolveOptions = {}): SolveResult & { errors?: string[] } {
  const validation = validateLevel(level);
  if (!validation.valid) {
    return {
      status: 'unknown',
      parMoves: null,
      parPushes: null,
      elapsedMs: 0,
      explored: 0,
      errors: validation.errors,
    };
  }
  const board = buildBoard(level as LevelData);
  return solveBoard(board, options);
}
