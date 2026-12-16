import { describe, expect, it } from 'vitest';
import { validateLevel } from '../src/game/validate';
import { openPlane, planeLevel, sphereLevel } from './helpers';

describe('关卡合法性校验', () => {
  it('合法平面关卡通过校验', () => {
    const level = planeLevel({
      terrain: openPlane(5, 5),
      player: [2, 3],
      boxes: [[2, 2]],
      goals: [[2, 1]],
    });
    expect(validateLevel(level)).toEqual({ valid: true, errors: [] });
  });

  it('唯一玩家、箱子数不少于 1，实体必须在可走地板上', () => {
    const level = planeLevel({
      terrain: openPlane(5, 5),
      player: [2, 3],
      boxes: [[2, 2]],
      goals: [[2, 1]],
    });
    level.entities.player = { x: 0, y: 0 };
    const res = validateLevel(level);
    expect(res.valid).toBe(false);
    expect(res.errors.join('\n')).toContain('可走地板');
  });

  it('箱子与目标数量必须相等', () => {
    const level = planeLevel({
      terrain: openPlane(5, 5),
      player: [2, 3],
      boxes: [[2, 2]],
      goals: [[2, 1]],
    });
    level.entities.goals.push({ x: 3, y: 1 });
    const res = validateLevel(level);
    expect(res.valid).toBe(false);
    expect(res.errors.join('\n')).toContain('目标点数量');
  });

  it('箱子超过 6 个不合法', () => {
    const level = planeLevel({
      terrain: openPlane(6, 6),
      player: [4, 4],
      boxes: [
        [1, 1],
        [2, 1],
        [3, 1],
        [1, 2],
        [2, 2],
        [3, 2],
        [1, 3],
      ],
      goals: [
        [1, 4],
        [2, 4],
        [3, 4],
        [4, 4],
        [4, 3],
        [4, 2],
        [4, 1],
      ],
    });
    const res = validateLevel(level);
    expect(res.valid).toBe(false);
    expect(res.errors.join('\n')).toContain('箱子数量');
  });

  it('平面不允许空洞，尺寸不得超过 15', () => {
    const level = planeLevel({
      terrain: openPlane(5, 5),
      player: [2, 3],
      boxes: [[2, 2]],
      goals: [[2, 1]],
    });
    level.grid!.terrain[2] = '#.~..#';
    expect(validateLevel(level).errors.join('\n')).toContain('空洞只允许');
    level.grid = {
      width: 16,
      height: 5,
      terrain: ['#'.repeat(16), ...Array.from({ length: 3 }, () => '#' + '.'.repeat(14) + '#'), '#'.repeat(16)],
    };
    expect(validateLevel(level).errors.join('\n')).toContain('宽度');
  });

  it('圆柱必须恰有一个环绕方向，环面必须双环绕', () => {
    const base = planeLevel({
      terrain: ['...', '...', '...'],
      player: [1, 1],
      boxes: [[0, 0]],
      goals: [[2, 2]],
      topology: { kind: 'cylinder', wrapX: true, wrapY: false },
    });
    expect(validateLevel(base).valid).toBe(true);
    base.topology = { kind: 'cylinder', wrapX: true, wrapY: true };
    expect(validateLevel(base).valid).toBe(false);
    base.topology = { kind: 'cylinder', wrapX: false, wrapY: false };
    expect(validateLevel(base).valid).toBe(false);
    base.topology = { kind: 'torus', wrapX: true, wrapY: false };
    expect(validateLevel(base).valid).toBe(false);
    base.topology = { kind: 'torus', wrapX: true, wrapY: true };
    expect(validateLevel(base).valid).toBe(true);
  });

  it('环绕轴尺寸至少为 3', () => {
    const level = planeLevel({
      terrain: ['..', '..', '..'],
      player: [0, 1],
      boxes: [[1, 0]],
      goals: [[1, 2]],
      topology: { kind: 'cylinder', wrapX: true, wrapY: false },
    });
    expect(validateLevel(level).errors.join('\n')).toContain('至少为 3');
  });

  it('莫比乌斯带必须恰有一个环绕方向，克莱因瓶必须双环绕并声明 twist', () => {
    const base = planeLevel({
      terrain: ['...', '...', '...'],
      player: [1, 1],
      boxes: [[0, 0]],
      goals: [[2, 2]],
      topology: { kind: 'mobius', wrapX: true, wrapY: false },
    });
    expect(validateLevel(base).valid).toBe(true);
    base.topology = { kind: 'mobius', wrapX: true, wrapY: true };
    expect(validateLevel(base).valid).toBe(false);
    base.topology = { kind: 'mobius', wrapX: false, wrapY: false };
    expect(validateLevel(base).valid).toBe(false);
    base.topology = { kind: 'mobius', wrapX: false, wrapY: true };
    expect(validateLevel(base).valid).toBe(true);

    base.topology = { kind: 'klein', wrapX: true, wrapY: true, twist: 'x' };
    expect(validateLevel(base).valid).toBe(true);
    base.topology = { kind: 'klein', wrapX: true, wrapY: false, twist: 'x' } as unknown as typeof base.topology;
    expect(validateLevel(base).valid).toBe(false);
    base.topology = { kind: 'klein', wrapX: true, wrapY: true, twist: 'z' as 'x' };
    expect(validateLevel(base).errors.join('\n')).toContain('twist');
  });

  it('六面地图必须有六个面、faceSize ≤ 6、实体带 face', () => {
    const level = sphereLevel({
      faceSize: 3,
      player: ['F', 1, 1],
      boxes: [['D', 1, 1]],
      goals: [['D', 1, 2]],
    });
    expect(validateLevel(level).valid).toBe(true);

    const missingFace = JSON.parse(JSON.stringify(level));
    delete missingFace.faces.B;
    expect(validateLevel(missingFace).errors.join('\n')).toContain('faces.B');

    const noFace = JSON.parse(JSON.stringify(level));
    delete noFace.entities.player.face;
    expect(validateLevel(noFace).errors.join('\n')).toContain('face');

    const tooBig = sphereLevel({
      faceSize: 7,
      player: ['F', 1, 1],
      boxes: [['D', 1, 1]],
      goals: [['D', 1, 2]],
    });
    expect(validateLevel(tooBig).valid).toBe(false);
  });

  it('六面地图允许空洞，实体不能放在空洞上', () => {
    const level = sphereLevel({
      faceSize: 3,
      faces: { F: ['...', '.~.', '...'] },
      player: ['F', 1, 1],
      boxes: [['D', 1, 1]],
      goals: [['D', 1, 2]],
    });
    const res = validateLevel(level);
    expect(res.valid).toBe(false);
    expect(res.errors.join('\n')).toContain('可走地板');
  });

  it('已验证的关卡必须有最优值', () => {
    const level = planeLevel({
      terrain: openPlane(5, 5),
      player: [2, 3],
      boxes: [[2, 2]],
      goals: [[2, 1]],
    });
    level.meta.parMoves = null;
    level.meta.parPushes = null;
    expect(validateLevel(level).valid).toBe(false);
  });
});
