import { describe, expect, it } from 'vitest';
import { OFFICIAL_LEVELS } from '../src/data/officialLevels';
import { buildBoard } from '../src/game/topology';
import { solveBoard } from '../src/game/solver';
import { Game } from '../src/game/engine';
import { createShareLink } from '../src/game/share';
import { validateLevel } from '../src/game/validate';
import { MAX_SHARE_URL_LENGTH } from '../src/game/share';

describe('官方关卡', () => {
  it('数量、教学关数量与拓扑覆盖符合需求', () => {
    expect(OFFICIAL_LEVELS.length).toBeGreaterThanOrEqual(20);
    expect(OFFICIAL_LEVELS.length).toBeLessThanOrEqual(50);
    const tutorials = OFFICIAL_LEVELS.filter((l) => l.meta.isTutorial);
    expect(tutorials.length).toBeGreaterThanOrEqual(3);
    expect(tutorials.length).toBeLessThanOrEqual(5);
    const kinds = new Set(OFFICIAL_LEVELS.map((l) => l.topology.kind));
    expect(kinds.has('plane')).toBe(true);
    expect(kinds.has('cylinder')).toBe(true);
    expect(kinds.has('torus')).toBe(true);
    expect(kinds.has('sphere')).toBe(true);
    expect(kinds.has('mobius')).toBe(true);
    expect(kinds.has('klein')).toBe(true);
    expect(OFFICIAL_LEVELS.some((l) => l.topology.kind === 'cylinder' && l.topology.wrapX)).toBe(true);
    expect(OFFICIAL_LEVELS.some((l) => l.topology.kind === 'cylinder' && l.topology.wrapY)).toBe(true);
    expect(OFFICIAL_LEVELS.some((l) => l.topology.kind === 'mobius' && l.topology.wrapX)).toBe(true);
    expect(OFFICIAL_LEVELS.some((l) => l.topology.kind === 'mobius' && l.topology.wrapY)).toBe(true);
    expect(OFFICIAL_LEVELS.some((l) => l.topology.kind === 'klein' && l.topology.twist === 'x')).toBe(true);
    expect(OFFICIAL_LEVELS.some((l) => l.topology.kind === 'klein' && l.topology.twist === 'y')).toBe(true);
  });

  it('全部通过合法性校验并带已验证元数据', () => {
    for (const level of OFFICIAL_LEVELS) {
      const res = validateLevel(level);
      expect(res.errors, level.id).toEqual([]);
      expect(level.meta.solvable, level.id).toBe(true);
      expect(Number.isInteger(level.meta.parMoves), level.id).toBe(true);
      expect(Number.isInteger(level.meta.parPushes), level.id).toBe(true);
      expect(level.meta.parMoves!, level.id).toBeGreaterThanOrEqual(1);
    }
  });

  it('全部可由求解器在预算内解决，且最优值与记录一致', () => {
    for (const level of OFFICIAL_LEVELS) {
      const solved = solveBoard(buildBoard(level), { budgetMs: 5000 });
      expect(solved.status, level.id).toBe('solvable');
      expect(solved.parMoves, level.id).toBe(level.meta.parMoves);
      expect(solved.parPushes, level.id).toBe(level.meta.parPushes);
      expect(Array.isArray(solved.solution), level.id).toBe(true);
      const game = new Game(buildBoard(level));
      for (const dir of solved.solution!) {
        expect(game.move(dir).ok, level.id).toBe(true);
      }
      expect(game.getState().solved, level.id).toBe(true);
      expect(game.getState().moves, level.id).toBe(solved.parMoves);
      expect(game.getState().pushes, level.id).toBe(solved.parPushes);
    }
  }, 60000);

  it('每关都能生成不超过长度上限的自包含分享链接', () => {
    for (const level of OFFICIAL_LEVELS) {
      const link = createShareLink(level, 'https://example.com/topo-sokoban/');
      expect(link.length, level.id).toBeLessThanOrEqual(MAX_SHARE_URL_LENGTH);
      expect(link, level.id).toContain('#/play?d=');
    }
  });

  it('标题不包含玩家界面禁用的拓扑术语', () => {
    const banned = ['环面', '球面', '柱面', '圆柱', '拓扑', '图论', '莫比乌斯', '克莱因'];
    for (const level of OFFICIAL_LEVELS) {
      for (const term of banned) {
        expect(level.title.includes(term), `${level.id} ${level.title}`).toBe(false);
      }
    }
  });
});
