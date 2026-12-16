import { SPHERE_FACES, type SphereFace } from './types';

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

const ID_RE = /^[A-Za-z0-9._-]{1,64}$/;
const FACE_SET = new Set<string>(SPHERE_FACES);

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v);
}

interface Geometry {
  kind: 'plane' | 'cylinder' | 'torus' | 'sphere' | 'mobius' | 'klein';
  width: number;
  height: number;
  faceSize: number;
  wrapX: boolean;
  wrapY: boolean;
}

function isSphereFace(v: unknown): v is SphereFace {
  return typeof v === 'string' && FACE_SET.has(v);
}

/**
 * 检查关卡数据本身是否合法（不跑求解器）。
 * 规则：唯一玩家、1–6 箱、箱子数=目标数、实体都在可走地板上、尺寸上限、
 * 空洞仅用于六面关卡、拓扑元数据一致等。
 */
export function validateLevel(input: unknown): ValidationResult {
  const errors: string[] = [];
  const push = (msg: string) => errors.push(`[非法] ${msg}`);

  if (!isRecord(input)) {
    return { valid: false, errors: ['[非法] 关卡数据必须是一个 JSON 对象'] };
  }

  if (input.schemaVersion !== '1.0') push('schemaVersion 必须为 "1.0"');
  if (typeof input.id !== 'string' || !ID_RE.test(input.id)) {
    push('id 必须是 1–64 位的字母、数字、点、下划线或连字符');
  }
  if (typeof input.title !== 'string' || input.title.trim().length === 0) {
    push('title 不能为空');
  } else if (input.title.length > 80) {
    push('title 不能超过 80 个字符');
  }

  // ---------- 拓扑 ----------
  const topo = input.topology;
  let geometry: Geometry | null = null;
  if (!isRecord(topo)) {
    push('缺少 topology');
  } else {
    const kind = topo.kind;
    if (kind === 'plane') {
      if (topo.wrapX === true || topo.wrapY === true) {
        push('平面地图不能开启环绕');
      }
      geometry = {
        kind: 'plane',
        width: (input.grid as Record<string, unknown> | undefined)?.width as number,
        height: (input.grid as Record<string, unknown> | undefined)?.height as number,
        faceSize: 0,
        wrapX: false,
        wrapY: false,
      };
    } else if (kind === 'cylinder') {
      if (typeof topo.wrapX !== 'boolean' || typeof topo.wrapY !== 'boolean') {
        push('圆柱地图必须显式声明 wrapX / wrapY 布尔值');
      } else if (topo.wrapX === topo.wrapY) {
        push('圆柱地图必须且只能开启一个环绕方向');
      }
      geometry = {
        kind: 'cylinder',
        width: 0,
        height: 0,
        faceSize: 0,
        wrapX: topo.wrapX === true,
        wrapY: topo.wrapY === true,
      };
    } else if (kind === 'torus') {
      if (topo.wrapX !== true || topo.wrapY !== true) {
        push('环面地图必须同时开启 wrapX 与 wrapY');
      }
      geometry = {
        kind: 'torus',
        width: 0,
        height: 0,
        faceSize: 0,
        wrapX: true,
        wrapY: true,
      };
    } else if (kind === 'mobius') {
      if (typeof topo.wrapX !== 'boolean' || typeof topo.wrapY !== 'boolean') {
        push('莫比乌斯带地图必须显式声明 wrapX / wrapY 布尔值');
      } else if (topo.wrapX === topo.wrapY) {
        push('莫比乌斯带地图必须且只能开启一个环绕方向');
      }
      geometry = {
        kind: 'mobius',
        width: 0,
        height: 0,
        faceSize: 0,
        wrapX: topo.wrapX === true,
        wrapY: topo.wrapY === true,
      };
    } else if (kind === 'klein') {
      if (topo.wrapX !== true || topo.wrapY !== true) {
        push('克莱因瓶地图必须同时开启 wrapX 与 wrapY');
      }
      if (topo.twist !== 'x' && topo.twist !== 'y') {
        push('克莱因瓶地图的 twist 必须为 "x" 或 "y"');
      }
      geometry = {
        kind: 'klein',
        width: 0,
        height: 0,
        faceSize: 0,
        wrapX: true,
        wrapY: true,
      };
    } else if (kind === 'sphere') {
      if (!isInt(topo.faceSize) || topo.faceSize < 2 || topo.faceSize > 6) {
        push('六面地图的 faceSize 必须是 2–6 的整数');
      }
      if (topo.shape !== 'cube' && topo.shape !== 'roundedCube') {
        push('六面地图的 shape 必须为 "cube" 或 "roundedCube"');
      }
      geometry = {
        kind: 'sphere',
        width: 0,
        height: 0,
        faceSize: isInt(topo.faceSize) ? topo.faceSize : 0,
        wrapX: false,
        wrapY: false,
      };
    } else {
      push('topology.kind 必须是 plane、cylinder、torus、sphere、mobius 或 klein');
    }
  }

  // ---------- 地形 ----------
  let passableLookup: (pos: { face?: unknown; x: number; y: number }) => string | null = () => null;
  if (geometry && geometry.kind !== 'sphere') {
    const grid = input.grid;
    if (!isRecord(grid)) {
      push('缺少 grid');
    } else {
      const w = grid.width;
      const h = grid.height;
      if (!isInt(w) || w < 1 || w > 15) push('宽度必须是 1–15 的整数');
      if (!isInt(h) || h < 1 || h > 15) push('高度必须是 1–15 的整数');
      geometry.width = isInt(w) ? w : 0;
      geometry.height = isInt(h) ? h : 0;
      if (isInt(w) && isInt(h) && w >= 1 && h >= 1) {
        if (geometry.wrapX && w < 3) push('左右环绕的宽度至少为 3');
        if (geometry.wrapY && h < 3) push('上下环绕的高度至少为 3');
      }
      const terrain = grid.terrain;
      if (!Array.isArray(terrain)) {
        push('grid.terrain 必须是字符串数组');
      } else {
        if (terrain.length !== h) push(`terrain 行数必须等于高度 ${h}`);
        terrain.forEach((row, idx) => {
          if (typeof row !== 'string') {
            push(`terrain 第 ${idx + 1} 行必须是字符串`);
          } else {
            if (row.length !== w) push(`terrain 第 ${idx + 1} 行长度必须等于宽度 ${w}`);
            for (const ch of row) {
              if (ch === '~') push('空洞只允许出现在六面地图中');
              else if (ch !== '#' && ch !== '.') push(`terrain 含有非法字符 "${ch}"`);
            }
          }
        });
        passableLookup = (pos) => {
          if (
            !isInt(pos.x) ||
            !isInt(pos.y) ||
            pos.x < 0 ||
            pos.y < 0 ||
            pos.x >= geometry.width ||
            pos.y >= geometry.height
          ) {
            return null;
          }
          const row = terrain[pos.y];
          return typeof row === 'string' ? (row[pos.x] ?? null) : null;
        };
      }
    }
  } else if (geometry && geometry.kind === 'sphere') {
    const faces = input.faces;
    const n = geometry.faceSize;
    if (!isRecord(faces)) {
      push('六面地图缺少 faces');
    } else {
      for (const face of SPHERE_FACES) {
        const rows = faces[face];
        if (!Array.isArray(rows)) {
          push(`faces.${face} 必须是字符串数组`);
          continue;
        }
        if (rows.length !== n) push(`faces.${face} 必须有 ${n} 行`);
        rows.forEach((row, idx) => {
          if (typeof row !== 'string') {
            push(`faces.${face} 第 ${idx + 1} 行必须是字符串`);
          } else {
            if (row.length !== n) push(`faces.${face} 第 ${idx + 1} 行长度必须等于 ${n}`);
            for (const ch of row) {
              if (ch !== '#' && ch !== '.' && ch !== '~') {
                push(`faces.${face} 含有非法字符 "${ch}"`);
              }
            }
          }
        });
      }
      passableLookup = (pos) => {
        if (!isSphereFace(pos.face)) return null;
        if (!isInt(pos.x) || !isInt(pos.y) || pos.x < 0 || pos.y < 0 || pos.x >= n || pos.y >= n) return null;
        const rows = faces[pos.face];
        if (!Array.isArray(rows)) return null;
        const row = rows[pos.y];
        return typeof row === 'string' ? (row[pos.x] ?? null) : null;
      };
    }
  }
  // ---------- 实体 ----------
  const entities = input.entities;
  if (!isRecord(entities)) {
    push('缺少 entities');
  } else {
    const isSphere = geometry?.kind === 'sphere';
    const validatePos = (value: unknown, label: string, requireFace: boolean): { x: number; y: number; face?: unknown } | null => {
      if (!isRecord(value)) {
        push(`${label} 必须是坐标对象`);
        return null;
      }
      if (requireFace) {
        if (!isSphereFace(value.face)) {
          push(`${label} 必须带有合法的 face（U/F/R/B/L/D）`);
          return null;
        }
      } else if (value.face !== undefined) {
        push(`${label} 不应带有 face（仅六面地图需要）`);
        return null;
      }
      if (!isInt(value.x) || !isInt(value.y)) {
        push(`${label} 的 x、y 必须是整数`);
        return null;
      }
      return { x: value.x, y: value.y, face: value.face };
    };

    const player = validatePos(entities.player, '玩家起点', isSphere === true);
    const boxesRaw = entities.boxes;
    const goalsRaw = entities.goals;
    const boxes: { x: number; y: number; face?: unknown }[] = [];
    const goals: { x: number; y: number; face?: unknown }[] = [];

    if (!Array.isArray(boxesRaw)) {
      push('entities.boxes 必须是数组');
    } else {
      if (boxesRaw.length < 1 || boxesRaw.length > 6) push('箱子数量必须在 1–6 之间');
      boxesRaw.forEach((b, i) => {
        const p = validatePos(b, `箱子 #${i + 1}`, isSphere === true);
        if (p) boxes.push(p);
      });
    }
    if (!Array.isArray(goalsRaw)) {
      push('entities.goals 必须是数组');
    } else {
      goalsRaw.forEach((g, i) => {
        const p = validatePos(g, `目标点 #${i + 1}`, isSphere === true);
        if (p) goals.push(p);
      });
    }
    if (Array.isArray(boxesRaw) && Array.isArray(goalsRaw) && boxesRaw.length !== goalsRaw.length) {
      push('箱子数量必须等于目标点数量');
    }

    const posKey = (p: { x: number; y: number; face?: unknown }) =>
      `${p.face ?? ''}:${p.x}:${p.y}`;
    const checkUnique = (list: { x: number; y: number; face?: unknown }[], label: string) => {
      const seen = new Set<string>();
      for (const p of list) {
        const k = posKey(p);
        if (seen.has(k)) push(`${label}不能重叠`);
        seen.add(k);
      }
    };
    checkUnique(boxes, '箱子');
    checkUnique(goals, '目标点');

    const checkFloor = (p: { x: number; y: number; face?: unknown }, label: string) => {
      if (!geometry) return;
      const ch = passableLookup(p);
      if (ch === null) {
        push(`${label} 超出地图范围`);
      } else if (ch !== '.') {
        push(`${label} 必须放在可走地板上`);
      }
    };
    if (player) checkFloor(player, '玩家起点');
    boxes.forEach((b, i) => checkFloor(b, `箱子 #${i + 1}`));
    goals.forEach((g, i) => checkFloor(g, `目标点 #${i + 1}`));

    if (player) {
      for (const b of boxes) {
        if (posKey(player) === posKey(b)) push('玩家起点不能与箱子重叠');
      }
      // 玩家可以站在目标点上，这是合法状态；不报错。
    }
  }

  // ---------- 元数据 ----------
  const meta = input.meta;
  if (!isRecord(meta)) {
    push('缺少 meta');
  } else {
    if (typeof meta.isTutorial !== 'boolean') push('meta.isTutorial 必须是布尔值');
    if (typeof meta.solvable !== 'boolean') push('meta.solvable 必须是布尔值');
    const checkPar = (v: unknown, name: string) => {
      if (v === null) return;
      if (!isInt(v) || v < 0) push(`meta.${name} 必须是非负整数或 null`);
    };
    checkPar(meta.parMoves, 'parMoves');
    checkPar(meta.parPushes, 'parPushes');
    if (meta.solvable === true) {
      if (!isInt(meta.parMoves) || !isInt(meta.parPushes)) {
        push('已验证可解的关卡必须提供非负整数 parMoves 与 parPushes');
      }
    }
    if (meta.solvable === false) {
      if (meta.solverStatus === 'solvable') push('meta.solvable 与 solverStatus 矛盾');
    }
    if (
      meta.solverStatus !== undefined &&
      meta.solverStatus !== 'solvable' &&
      meta.solverStatus !== 'unsolvable' &&
      meta.solverStatus !== 'unknown'
    ) {
      push('meta.solverStatus 只能是 solvable、unsolvable 或 unknown');
    }
  }

  return { valid: errors.length === 0, errors };
}
