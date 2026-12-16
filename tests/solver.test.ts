import { describe, expect, it } from 'vitest';
import { solveBoard, solveLevelData } from '../src/game/solver';
import { buildBoard } from '../src/game/topology';
import { Game } from '../src/game/engine';
import { openPlane, planeLevel, sphereLevel } from './helpers';

describe('求解器', () => {
  it('给出最少步数与最少推动数', () => {
    const level = planeLevel({
      terrain: openPlane(5, 6),
      player: [2, 4],
      boxes: [[2, 3]],
      goals: [[2, 1]],
    });
    const result = solveBoard(buildBoard(level));
    expect(result.status).toBe('solvable');
    expect(result.parMoves).toBe(2);
    expect(result.parPushes).toBe(2);
    expect(result.solution).toHaveLength(2);
    const game = new Game(buildBoard(level));
    for (const dir of result.solution!) expect(game.move(dir).ok).toBe(true);
    expect(game.getState()).toMatchObject({ moves: 2, pushes: 2, solved: true });
  });

  it('六面体跨棱推箱可被求解', () => {
    const level = sphereLevel({
      faceSize: 3,
      player: ['F', 1, 2],
      boxes: [['D', 1, 0]],
      goals: [['D', 1, 1]],
    });
    const result = solveLevelData(level);
    expect(result.status).toBe('solvable');
    expect(result.parMoves).toBe(1);
    expect(result.parPushes).toBe(1);
  });

  it('明确不可解（地形死格）返回 unsolvable', () => {
    const level = planeLevel({
      terrain: openPlane(5, 5),
      player: [3, 3],
      boxes: [[1, 1]],
      goals: [[3, 3]],
    });
    const result = solveBoard(buildBoard(level));
    expect(result.status).toBe('unsolvable');
    expect(result.parMoves).toBeNull();
  });

  it('预算耗尽返回 unknown，不把未知当不可解', () => {
    const level = planeLevel({
      terrain: openPlane(7, 7),
      player: [2, 4],
      boxes: [
        [2, 2],
        [4, 2],
      ],
      goals: [
        [2, 1],
        [4, 1],
      ],
    });
    let tick = 0;
    const now = () => {
      tick += 100;
      return tick;
    };
    const result = solveBoard(buildBoard(level), { budgetMs: 50, now });
    expect(result.status).toBe('unknown');
    expect(result.parMoves).toBeNull();
    expect(result.solution).toBeUndefined();
  });

  it('简单关卡在预算内可解', () => {
    const level = planeLevel({
      terrain: openPlane(5, 5),
      player: [2, 2],
      boxes: [[1, 2]],
      goals: [[1, 1]],
    });
    const result = solveBoard(buildBoard(level), { budgetMs: 5000 });
    expect(result.status).toBe('solvable');
  });

  it('非法关卡不会被当成可解', () => {
    const level = planeLevel({
      terrain: openPlane(5, 5),
      player: [2, 3],
      boxes: [[2, 2]],
      goals: [[2, 1]],
    });
    level.entities.goals = [];
    const result = solveLevelData(level);
    expect(result.status).toBe('unknown');
    expect(result.errors && result.errors.length).toBeGreaterThan(0);
  });

  it('初始已在目标上的箱子允许 0 步解', () => {
    const level = planeLevel({
      terrain: openPlane(5, 5),
      player: [3, 3],
      boxes: [[2, 2]],
      goals: [[2, 2]],
    });
    const result = solveBoard(buildBoard(level));
    expect(result.status).toBe('solvable');
    expect(result.parMoves).toBe(0);
  });
});

describe('死格检测', () => {
  it('箱子的静态可达集合包含所有目标点', () => {
    const level = planeLevel({
      terrain: openPlane(6, 6),
      player: [2, 4],
      boxes: [[2, 2]],
      goals: [[3, 1]],
    });
    const board = buildBoard(level);
    for (const g of board.goalCells) expect(board.boxReachable[g]).toBe(1);
    // 角落 (1,1) 不能到达目标
    const corner = 1 * 6 + 1;
    expect(board.boxReachable[corner]).toBe(0);
  });
});
