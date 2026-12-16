import { describe, expect, it } from 'vitest';
import { Game, getLegalMoves } from '../src/game/engine';
import { buildBoard, entityToCell } from '../src/game/topology';
import { detectSuspectDeadlock } from '../src/game/deadlock';
import { openPlane, planeLevel, sphereLevel } from './helpers';

describe('推箱规则引擎', () => {
  it('移动、推箱、通关计数', () => {
    const level = planeLevel({
      terrain: openPlane(5, 6),
      player: [2, 4],
      boxes: [[2, 3]],
      goals: [[2, 1]],
    });
    const board = buildBoard(level);
    const game = new Game(board);
    expect(game.getState().solved).toBe(false);

    expect(game.move(2).ok).toBe(false); // 下方是墙
    expect(game.move(0).ok).toBe(true); // 推箱一格
    expect(game.getState()).toMatchObject({ moves: 1, pushes: 1, solved: false });
    expect(game.move(0).ok).toBe(true); // 再推一格到目标
    expect(game.getState()).toMatchObject({ moves: 2, pushes: 2, solved: true });
    expect(game.legalMoves()).toHaveLength(0);
    expect(game.move(1).ok).toBe(false);
  });

  it('撤销、重做、重开同步恢复计数', () => {
    const level = planeLevel({
      terrain: openPlane(6, 6),
      player: [2, 4],
      boxes: [[2, 3]],
      goals: [[3, 1]],
    });
    const board = buildBoard(level);
    const game = new Game(board);
    expect(game.move(2).ok).toBe(false); // 下方是墙
    expect(game.move(0).ok).toBe(true);
    expect(game.canUndo).toBe(true);
    expect(game.move(1).ok).toBe(true);
    expect(game.getState()).toMatchObject({ moves: 2, pushes: 1 });
    expect(game.undo()).toBe(true);
    expect(game.getState()).toMatchObject({ moves: 1, pushes: 1 });
    expect(game.undo()).toBe(true);
    expect(game.getState()).toMatchObject({ moves: 0, pushes: 0 });
    expect(game.canUndo).toBe(false);
    expect(game.redo()).toBe(true);
    expect(game.getState()).toMatchObject({ moves: 1, pushes: 1 });
    game.restart();
    expect(game.getState()).toMatchObject({ moves: 0, pushes: 0 });
    expect(game.canUndo).toBe(false);
    expect(game.canRedo).toBe(false);
  });

  it('新移动会清空重做栈', () => {
    const level = planeLevel({
      terrain: openPlane(7, 5),
      player: [2, 2],
      boxes: [[1, 1]],
      goals: [[4, 3]],
    });
    const game = new Game(buildBoard(level));
    expect(game.move(1).ok).toBe(true);
    expect(game.undo()).toBe(true);
    expect(game.canRedo).toBe(true);
    expect(game.move(2).ok).toBe(true);
    expect(game.canRedo).toBe(false);
  });

  it('不能同时推动两个箱子，箱子不能推入墙', () => {
    const level = planeLevel({
      terrain: openPlane(6, 5),
      player: [2, 2],
      boxes: [
        [2, 1],
        [2, 0],
      ],
      goals: [
        [4, 3],
        [4, 2],
      ],
    });
    // 收窄地图让第二只箱子理论上在玩家上方，但第一只在中间
    level.grid!.terrain = ['######', '#....#', '#....#', '#....#', '######'];
    level.entities.boxes = [
      { x: 3, y: 2 },
      { x: 4, y: 2 },
    ];
    const game = new Game(buildBoard(level));
    const moves = getLegalMoves(game.board, game.getState().player, game.getState().boxes);
    expect(moves.some((m) => m.dir === 1)).toBe(false);
  });

  it('撤销通关后重新可操作，重做再次通关', () => {
    const level = planeLevel({
      terrain: openPlane(5, 5),
      player: [2, 3],
      boxes: [[2, 2]],
      goals: [[2, 1]],
    });
    const game = new Game(buildBoard(level));
    game.move(0);
    game.move(0);
    expect(game.getState().solved).toBe(true);
    expect(game.undo()).toBe(true);
    expect(game.getState().solved).toBe(false);
    expect(game.legalMoves().length).toBeGreaterThan(0);
    expect(game.redo()).toBe(true);
    expect(game.getState().solved).toBe(true);
  });
});

describe('跨接缝与跨棱推箱', () => {
  it('圆柱左右环绕时可在接缝处推箱到目标', () => {
    const level = planeLevel({
      terrain: ['...', '...', '...'],
      player: [1, 1],
      boxes: [[0, 1]],
      goals: [[2, 1]],
      topology: { kind: 'cylinder', wrapX: true, wrapY: false },
    });
    const game = new Game(buildBoard(level));
    expect(game.getState().player).toBe(entityToCell(level, { x: 1, y: 1 }, 3, 3, 0));
    expect(game.move(3).ok).toBe(true); // 向左推，箱子从 0 绕到 2
    expect(game.getState().solved).toBe(true);
    expect(game.getState().pushes).toBe(1);
  });

  it('环面可沿上下方向跨越边界推箱', () => {
    const level = planeLevel({
      terrain: ['...', '...', '...'],
      player: [1, 1],
      boxes: [[1, 2]],
      goals: [[1, 0]],
      topology: { kind: 'torus', wrapX: true, wrapY: true },
    });
    const game = new Game(buildBoard(level));
    expect(game.move(2).ok).toBe(true); // 向下推，箱子从 2 绕到 0
    expect(game.getState().solved).toBe(true);
  });

  it('莫比乌斯带跨缝推箱会落到镜像的那一行', () => {
    const level = planeLevel({
      terrain: ['....', '....', '....', '....'],
      player: [2, 0],
      boxes: [[3, 0]],
      goals: [[0, 3]],
      topology: { kind: 'mobius', wrapX: true, wrapY: false },
    });
    const game = new Game(buildBoard(level));
    expect(game.move(1).ok).toBe(true);
    expect(game.getState().solved).toBe(true);
    expect(game.getState().pushes).toBe(1);
    expect(game.getState().boxes).toContain(entityToCell(level, { x: 0, y: 3 }, 4, 4, 0));
  });

  it('克莱因瓶上下跨缝推箱会落到镜像的那一列', () => {
    const level = planeLevel({
      terrain: ['....', '....', '....', '....'],
      player: [1, 2],
      boxes: [[1, 3]],
      goals: [[2, 0]],
      topology: { kind: 'klein', wrapX: true, wrapY: true, twist: 'y' },
    });
    const game = new Game(buildBoard(level));
    expect(game.move(2).ok).toBe(true);
    expect(game.getState().solved).toBe(true);
    expect(game.getState().boxes).toContain(entityToCell(level, { x: 2, y: 0 }, 4, 4, 0));
  });

  it('六面体跨棱推箱需要正确运输方向', () => {
    // 玩家在 F 下边，箱子在相邻的 D 上边，向下推后箱子应落到 D 的下一行。
    const level = sphereLevel({
      faceSize: 3,
      player: ['F', 1, 2],
      boxes: [['D', 1, 0]],
      goals: [['D', 1, 1]],
    });
    const board = buildBoard(level);
    const game = new Game(board);
    expect(game.move(2).ok).toBe(true);
    expect(game.getState()).toMatchObject({ moves: 1, pushes: 1, solved: true });
  });

  it('六面体旋转方向跨棱推箱', () => {
    // U 左边跨棱到 L 上边，继续方向在 L 上旋转为“下”。
    const level = sphereLevel({
      faceSize: 3,
      player: ['U', 0, 1],
      boxes: [['L', 1, 0]],
      goals: [['L', 1, 1]],
    });
    const game = new Game(buildBoard(level));
    expect(game.move(3).ok).toBe(true);
    expect(game.getState()).toMatchObject({ moves: 1, pushes: 1, solved: true });
  });
});

describe('疑似死局检测', () => {
  it('角落里的非目标箱子会被提示', () => {
    const level = planeLevel({
      terrain: openPlane(5, 5),
      player: [2, 2],
      boxes: [[1, 1]],
      goals: [[3, 3]],
    });
    const board = buildBoard(level);
    const info = detectSuspectDeadlock(board, [entityToCell(level, { x: 1, y: 1 }, 5, 5, 0)]);
    expect(info.dead).toBe(true);
  });

  it('可解的普通局面不会被误报', () => {
    const level = planeLevel({
      terrain: openPlane(5, 5),
      player: [2, 3],
      boxes: [[2, 2]],
      goals: [[2, 1]],
    });
    const board = buildBoard(level);
    expect(detectSuspectDeadlock(board, board.initialBoxes).dead).toBe(false);
  });
});
