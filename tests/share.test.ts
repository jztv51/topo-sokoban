import { describe, expect, it } from 'vitest';
import { compressToEncodedURIComponent } from 'lz-string';
import {
  ShareError,
  createShareLink,
  decodeLevel,
  encodeLevel,
  extractShareParam,
  MAX_SHARE_URL_LENGTH,
} from '../src/game/share';
import { openPlane, planeLevel, sphereLevel } from './helpers';

function sampleLevel() {
  return planeLevel({
    terrain: openPlane(7, 6),
    player: [3, 4],
    boxes: [[3, 2]],
    goals: [[4, 2]],
    id: 'official-test',
  });
}

function sphereSample() {
  return sphereLevel({
    faceSize: 3,
    player: ['F', 1, 1],
    boxes: [['D', 1, 0]],
    goals: [['D', 1, 1]],
  });
}

describe('分享编码', () => {
  it('平面与六面关卡可往返编解码', () => {
    for (const level of [sampleLevel(), sphereSample()]) {
      const encoded = encodeLevel(level);
      expect(encoded).toBeTruthy();
      expect(decodeLevel(encoded)).toEqual(level);
    }
  });

  it('分享链接是自包含的并用 hash 路由', () => {
    const level = sampleLevel();
    const link = createShareLink(level, 'https://example.com/game/?x=1#/levels');
    expect(link.startsWith('https://example.com/game/?x=1#/play?d=')).toBe(true);
    expect(link.length).toBeLessThan(MAX_SHARE_URL_LENGTH);
    const hash = link.slice(link.indexOf('#'));
    const param = extractShareParam(hash);
    expect(param).toBeTruthy();
    expect(decodeLevel(param!)).toEqual(level);
  });

  it('提取参数不会被 + 号影响', () => {
    expect(extractShareParam('#/play?foo=1&d=abc+def-ghi$jkl')).toBe('abc+def-ghi$jkl');
    expect(extractShareParam('#/levels')).toBeNull();
  });

  it('校验失败或数据被篡改时抛出明确错误', () => {
    const level = sampleLevel();
    const payload = { v: 1, schemaVersion: '1.0', level, checksum: '00000000' };
    const badChecksum = compressToEncodedURIComponent(JSON.stringify(payload));
    expect(() => decodeLevel(badChecksum)).toThrowError(ShareError);
    try {
      decodeLevel(badChecksum);
    } catch (e) {
      expect((e as ShareError).code).toBe('checksum');
    }

    const encoded = encodeLevel(level);
    const tampered = encoded.slice(0, -2) + (encoded.endsWith('A') ? 'BB' : 'AA');
    expect(() => decodeLevel(tampered)).toThrowError(ShareError);

    const wrongVersion = compressToEncodedURIComponent(
      JSON.stringify({ v: 2, schemaVersion: '2.0', level, checksum: 'x' }),
    );
    try {
      decodeLevel(wrongVersion);
      throw new Error('应当抛出');
    } catch (e) {
      expect((e as ShareError).code).toBe('version');
    }
  });

  it('空数据与不通顺数据给出错误', () => {
    expect(() => decodeLevel('')).toThrowError(ShareError);
    expect(() => decodeLevel('这不是数据')).toThrowError(ShareError);
  });

  it('非法关卡不允许编码', () => {
    const level = sampleLevel();
    level.entities.goals = [];
    expect(() => encodeLevel(level)).toThrowError(ShareError);
  });
});
