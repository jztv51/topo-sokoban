import type { Board } from './types';

export interface DeadlockInfo {
  /** 始终使用“疑似死局”的保守语义。 */
  dead: boolean;
  boxCells: number[];
}

/**
 * 轻量、保守的死局检测。
 *
 * 只报告可以通过“死格”静态证明无解的情况：某个箱子不在目标点上，且即使忽略
 * 其他箱子，它所在的格子也无法被推到任何目标点。这里不考虑箱子之间的互相
 * 阻挡，因此可能漏报，但不会把仍然可解的局面误报为死局。
 *
 * 计算已经适配四类表面（包括跨接缝与跨棱推箱）。
 */
export function detectSuspectDeadlock(board: Board, boxes: readonly number[]): DeadlockInfo {
  const boxCells: number[] = [];
  for (const b of boxes) {
    if (!board.goalFlags[b] && !board.boxReachable[b]) {
      boxCells.push(b);
    }
  }
  return { dead: boxCells.length > 0, boxCells };
}
