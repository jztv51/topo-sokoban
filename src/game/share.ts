import LZString from 'lz-string';
import type { LevelData } from './types';
import { validateLevel } from './validate';

const compressToEncodedURIComponent = LZString.compressToEncodedURIComponent;
const decompressFromEncodedURIComponent = LZString.decompressFromEncodedURIComponent;

/** 自包含分享链接的最大长度。超过时给出明确错误。 */
export const MAX_SHARE_URL_LENGTH = 2000;
export const SHARE_HASH_PREFIX = '#/play?d=';

export type ShareErrorCode = 'too-long' | 'empty' | 'corrupt' | 'version' | 'checksum' | 'invalid-level';

export class ShareError extends Error {
  readonly code: ShareErrorCode;

  constructor(code: ShareErrorCode, message: string) {
    super(message);
    this.name = 'ShareError';
    this.code = code;
  }
}

interface SharePayload {
  v: 1;
  schemaVersion: '1.0';
  level: LevelData;
  checksum: string;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return ((crc ^ 0xffffffff) >>> 0).toString(16).padStart(8, '0');
}

/**
 * 将关卡 JSON 编码成 URL 安全的字符串。
 * 载荷包含 schema 版本与 CRC32 校验信息。
 */
export function encodeLevel(level: unknown): string {
  if (typeof level !== 'object' || level === null) {
    throw new ShareError('invalid-level', '关卡数据无效，无法生成分享链接');
  }
  const validation = validateLevel(level);
  if (!validation.valid) {
    throw new ShareError('invalid-level', `关卡不合法：${validation.errors.join('；')}`);
  }
  const payload: SharePayload = {
    v: 1,
    schemaVersion: '1.0',
    level: level as LevelData,
    checksum: crc32(JSON.stringify(level)),
  };
  const encoded = compressToEncodedURIComponent(JSON.stringify(payload));
  if (!encoded) throw new ShareError('corrupt', '压缩关卡数据失败');
  return encoded;
}

/** 解码并校验分享链接中的关卡数据。任何失败都会抛出 ShareError。 */
export function decodeLevel(encoded: string): LevelData {
  if (!encoded) throw new ShareError('empty', '分享链接缺少关卡数据');
  if (encoded.length > 100_000) throw new ShareError('too-long', '分享数据过长，无法解析');

  let json: string | null;
  try {
    json = decompressFromEncodedURIComponent(encoded);
  } catch {
    json = null;
  }
  if (!json) throw new ShareError('corrupt', '分享链接已损坏，无法解压关卡数据');

  let payload: unknown;
  try {
    payload = JSON.parse(json);
  } catch {
    throw new ShareError('corrupt', '分享链接已损坏，无法读取关卡数据');
  }
  if (typeof payload !== 'object' || payload === null) {
    throw new ShareError('corrupt', '分享链接内容格式不正确');
  }
  const p = payload as Partial<SharePayload>;
  if (p.v !== 1 || p.schemaVersion !== '1.0') {
    throw new ShareError('version', '分享链接版本不受支持，请更新游戏后再打开');
  }
  if (typeof p.level !== 'object' || p.level === null) {
    throw new ShareError('corrupt', '分享链接中缺少关卡数据');
  }
  const expected = crc32(JSON.stringify(p.level));
  if (typeof p.checksum !== 'string' || p.checksum !== expected) {
    throw new ShareError('checksum', '分享链接校验失败，可能被截断或修改');
  }
  const validation = validateLevel(p.level);
  if (!validation.valid) {
    throw new ShareError('invalid-level', `分享的关卡不合法：${validation.errors.join('；')}`);
  }
  return p.level as LevelData;
}

/** 生成完整分享链接；baseUrl 可以是当前页面地址（hash 会被去掉）。 */
export function createShareLink(level: unknown, baseUrl: string): string {
  const encoded = encodeLevel(level);
  const base = baseUrl.split('#')[0];
  const url = `${base}${SHARE_HASH_PREFIX}${encoded}`;
  if (url.length > MAX_SHARE_URL_LENGTH) {
    throw new ShareError(
      'too-long',
      `分享链接过长（${url.length} 字符，上限 ${MAX_SHARE_URL_LENGTH}），请减少地图尺寸或箱子数量`,
    );
  }
  return url;
}

/** 从 hash 中取出 play 路由的 d 参数原始值。不是分享路由时返回 null。 */
export function extractShareParam(hash: string): string | null {
  if (!hash.startsWith('#/play?')) return null;
  const query = hash.slice('#/play?'.length);
  for (const part of query.split('&')) {
    if (part.startsWith('d=')) {
      const raw = part.slice(2);
      try {
        return decodeURIComponent(raw);
      } catch {
        return raw;
      }
    }
  }
  return null;
}
