import {
  OPPOSITE_DIR,
  type Board,
  type Dir,
  type GameState,
  type Move,
} from './types';
import { pushDestination } from './topology';

/** 某个局面下玩家所有合法的下一步（包括可推动的箱子）。 */
export function getLegalMoves(board: Board, player: number, boxes: readonly number[]): Move[] {
  const occupied = new Uint8Array(board.cellCount);
  for (const b of boxes) occupied[b] = 1;

  const moves: Move[] = [];
  for (let dir = 0 as Dir; dir < 4; dir = (dir + 1) as Dir) {
    const target = board.neighbors[player * 4 + dir];
    if (target < 0 || !board.passable[target]) continue;
    if (occupied[target]) {
      const dest = pushDestination(board, player, dir);
      if (dest < 0 || !board.passable[dest] || occupied[dest]) continue;
      moves.push({ dir, target, push: true, boxFrom: target, boxTo: dest });
    } else {
      moves.push({ dir, target, push: false });
    }
  }
  return moves;
}

export function isSolved(board: Board, boxes: readonly number[]): boolean {
  let covered = 0;
  for (const b of boxes) {
    if (board.goalFlags[b]) covered++;
  }
  return covered === board.goalCells.length;
}

export function createInitialState(board: Board): GameState {
  return {
    player: board.initialPlayer,
    boxes: [...board.initialBoxes],
    moves: 0,
    pushes: 0,
    solved: isSolved(board, board.initialBoxes),
    facing: null,
  };
}

export function applyMoveToState(board: Board, state: GameState, move: Move): GameState {
  const boxes = [...state.boxes];
  if (move.push && move.boxFrom !== undefined && move.boxTo !== undefined) {
    const idx = boxes.indexOf(move.boxFrom);
    if (idx >= 0) {
      boxes[idx] = move.boxTo;
      boxes.sort((a, b) => a - b);
    }
  }
  return {
    player: move.target,
    boxes,
    moves: state.moves + 1,
    pushes: state.pushes + (move.push ? 1 : 0),
    solved: isSolved(board, boxes),
    facing: move.dir,
  };
}

export interface MoveResult {
  ok: boolean;
  move?: Move;
  state: GameState;
}

/**
 * 推箱子规则引擎。纯确定性、无渲染依赖，可同时在游戏与求解测试中复用。
 * 通关后不再接受移动；撤销一次即可回到可操作状态。
 */
export class Game {
  readonly board: Board;
  private state: GameState;
  private past: GameState[] = [];
  private future: GameState[] = [];

  constructor(board: Board) {
    this.board = board;
    this.state = createInitialState(board);
  }

  getState(): GameState {
    return this.state;
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  get undoDepth(): number {
    return this.past.length;
  }

  get redoDepth(): number {
    return this.future.length;
  }

  legalMoves(): Move[] {
    if (this.state.solved) return [];
    return getLegalMoves(this.board, this.state.player, this.state.boxes);
  }

  move(dir: Dir): MoveResult {
    if (this.state.solved) return { ok: false, state: this.state };
    const move = this.legalMoves().find((m) => m.dir === dir);
    if (!move) return { ok: false, state: this.state };
    this.past.push(this.state);
    this.future = [];
    this.state = applyMoveToState(this.board, this.state, move);
    return { ok: true, move, state: this.state };
  }

  undo(): boolean {
    const prev = this.past.pop();
    if (!prev) return false;
    this.future.push(this.state);
    this.state = prev;
    return true;
  }

  redo(): boolean {
    const next = this.future.pop();
    if (!next) return false;
    this.past.push(this.state);
    this.state = next;
    return true;
  }

  restart(): void {
    this.past = [];
    this.future = [];
    this.state = createInitialState(this.board);
  }
}

/** 玩家“面向方向”的本地辅助：跨棱后给角色一个合理的朝向。 */
export function facingAfterStep(board: Board, fromCell: number, dir: Dir): Dir {
  return board.nextDir[fromCell * 4 + dir] >= 0 ? dir : (OPPOSITE_DIR[dir] as Dir);
}
