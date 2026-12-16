import { describe, expect, it } from 'vitest';
import { buildBoard, cellToEntity, entityToCell } from '../src/game/topology';
import { OPPOSITE_DIR, type Dir } from '../src/game/types';
import { openPlane, planeLevel, sphereLevel } from './helpers';

describe('平面邻居', () => {
  it('边界不可越过，内部四向相邻', () => {
    const level = planeLevel({
      terrain: openPlane(5, 5),
      player: [2, 2],
      boxes: [[1, 1]],
      goals: [[3, 3]],
    });
    const board = buildBoard(level);
    const cell = entityToCell(level, { x: 1, y: 2 }, board.width, board.height, 0);
    expect(board.neighbors[cell * 4 + 0]).toBe(entityToCell(level, { x: 1, y: 1 }, 5, 5, 0));
    expect(board.neighbors[cell * 4 + 2]).toBe(entityToCell(level, { x: 1, y: 3 }, 5, 5, 0));
    expect(board.neighbors[cell * 4 + 1]).toBe(entityToCell(level, { x: 2, y: 2 }, 5, 5, 0));
    expect(board.neighbors[cell * 4 + 3]).toBe(entityToCell(level, { x: 0, y: 2 }, 5, 5, 0));
    expect(board.neighbors[0]).toBe(-1);
    expect(board.nextDir[cell * 4 + 1]).toBe(1);
  });
});

describe('圆柱邻居', () => {
  const terrain = ['...', '...', '...'];
  it('wrapX 只左右首尾相接', () => {
    const level = planeLevel({
      terrain,
      player: [1, 1],
      boxes: [[0, 0]],
      goals: [[2, 2]],
      topology: { kind: 'cylinder', wrapX: true, wrapY: false },
    });
    const board = buildBoard(level);
    const left = entityToCell(level, { x: 0, y: 1 }, 3, 3, 0);
    const right = entityToCell(level, { x: 2, y: 1 }, 3, 3, 0);
    expect(board.neighbors[left * 4 + 3]).toBe(right);
    expect(board.neighbors[right * 4 + 1]).toBe(left);
    const top = entityToCell(level, { x: 1, y: 0 }, 3, 3, 0);
    expect(board.neighbors[top * 4 + 0]).toBe(-1);
  });

  it('wrapY 只上下首尾相接', () => {
    const level = planeLevel({
      terrain,
      player: [1, 1],
      boxes: [[0, 0]],
      goals: [[2, 2]],
      topology: { kind: 'cylinder', wrapX: false, wrapY: true },
    });
    const board = buildBoard(level);
    const top = entityToCell(level, { x: 1, y: 0 }, 3, 3, 0);
    const bottom = entityToCell(level, { x: 1, y: 2 }, 3, 3, 0);
    expect(board.neighbors[top * 4 + 0]).toBe(bottom);
    expect(board.neighbors[bottom * 4 + 2]).toBe(top);
    const left = entityToCell(level, { x: 0, y: 1 }, 3, 3, 0);
    expect(board.neighbors[left * 4 + 3]).toBe(-1);
  });
});

describe('环面邻居', () => {
  it('两个方向都环绕', () => {
    const level = planeLevel({
      terrain: ['...', '...', '...'],
      player: [1, 1],
      boxes: [[0, 0]],
      goals: [[2, 2]],
      topology: { kind: 'torus', wrapX: true, wrapY: true },
    });
    const board = buildBoard(level);
    const cell = entityToCell(level, { x: 0, y: 0 }, 3, 3, 0);
    expect(board.neighbors[cell * 4 + 0]).toBe(entityToCell(level, { x: 0, y: 2 }, 3, 3, 0));
    expect(board.neighbors[cell * 4 + 3]).toBe(entityToCell(level, { x: 2, y: 0 }, 3, 3, 0));
  });
});

describe('六面体邻居', () => {
  const N = 3;
  const level = sphereLevel({
    faceSize: N,
    player: ['F', 0, 0],
    boxes: [['F', 1, 1]],
    goals: [['B', 1, 1]],
  });
  const board = buildBoard(level);

  it('每个格恰有四个邻居，且邻居关系可逆、方向可运输', () => {
    for (let c = 0; c < board.cellCount; c++) {
      for (let d = 0 as Dir; d < 4; d = (d + 1) as Dir) {
        const t = board.neighbors[c * 4 + d];
        expect(t).toBeGreaterThanOrEqual(0);
        const nd = board.nextDir[c * 4 + d];
        expect(nd).toBeGreaterThanOrEqual(0);
        const back = board.neighbors[t * 4 + OPPOSITE_DIR[nd]];
        expect(back).toBe(c);
      }
    }
  });

  it('面的边界映射符合固定展开方向', () => {
    const cellId = (face: 'U' | 'F' | 'R' | 'B' | 'L' | 'D', x: number, y: number) => {
      const pos = { face, x, y };
      return entityToCell(level, pos, 0, 0, N);
    };
    // F 上边 → U 下边，同一列
    const fTop = cellId('F', 1, 0);
    expect(cellToEntity(board, board.neighbors[fTop * 4 + 0])).toEqual({ face: 'U', x: 1, y: 2 });
    expect(board.nextDir[fTop * 4 + 0]).toBe(0);

    // F 右边 → R 左边，同一行
    const fRight = cellId('F', 2, 1);
    expect(cellToEntity(board, board.neighbors[fRight * 4 + 1])).toEqual({ face: 'R', x: 0, y: 1 });
    expect(board.nextDir[fRight * 4 + 1]).toBe(1);

    // F 下边 → D 上边
    const fBottom = cellId('F', 1, 2);
    expect(cellToEntity(board, board.neighbors[fBottom * 4 + 2])).toEqual({ face: 'D', x: 1, y: 0 });
    expect(board.nextDir[fBottom * 4 + 2]).toBe(2);

    // F 左边 → L 右边
    const fLeft = cellId('F', 0, 1);
    expect(cellToEntity(board, board.neighbors[fLeft * 4 + 3])).toEqual({ face: 'L', x: 2, y: 1 });

    // U 左边 → L 上边，方向旋转为“下”
    const uLeft = cellId('U', 0, 1);
    expect(cellToEntity(board, board.neighbors[uLeft * 4 + 3])).toEqual({ face: 'L', x: 1, y: 0 });
    expect(board.nextDir[uLeft * 4 + 3]).toBe(2);

    // U 上边 → B 上边（x 镜像），方向旋转为“下”
    const uTop = cellId('U', 0, 0);
    expect(cellToEntity(board, board.neighbors[uTop * 4 + 0])).toEqual({ face: 'B', x: 2, y: 0 });
    expect(board.nextDir[uTop * 4 + 0]).toBe(2);

    // 展开图中视觉相邻的 R 右边与 B 左边保持同一行
    const rRight = cellId('R', 2, 1);
    expect(cellToEntity(board, board.neighbors[rRight * 4 + 1])).toEqual({ face: 'B', x: 0, y: 1 });
  });
});
