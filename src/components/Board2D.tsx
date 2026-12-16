import { useEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent } from 'react';
import { FACE_NET, cellToEntity, faceAtNetSlot } from '../game/topology';
import { SPHERE_FACES, type Board, type Dir, type GameState, type Move } from '../game/types';

interface Board2DProps {
  board: Board;
  state: GameState;
  legalMoves: Move[];
  onMove: (dir: Dir) => void;
  onInvalid?: () => void;
  readOnly?: boolean;
}

interface LayoutInfo {
  sphere: boolean;
  cell: number;
  /** 完全适应可用空间时的格子尺寸（不缩放）。 */
  fitCell: number;
  /** 当前是否处于放大查看状态。 */
  zoomActive: boolean;
  /** 当前棋盘是否因为太密而提供“放大”按钮。 */
  canZoom: boolean;
  cols: number;
  rows: number;
  cssW: number;
  cssH: number;
  /** 网格（非六面）棋盘的外侧幽灵边宽度（格数）。 */
  padL: number;
  padR: number;
  padT: number;
  padB: number;
  /** 六面展开图四周留白（格数）。 */
  marginCells: number;
  netCols: number;
  netRows: number;
  faceSize: number;
}

interface TabRect {
  move: Move;
  x: number;
  y: number;
  w: number;
  h: number;
}

const PIXEL = 16;
const SPHERE_MARGIN = 0.85;
const TAB_FRACTION = 0.6;
/** 格子小于这个尺寸时提供放大按钮，方便触屏点选。 */
const ZOOM_THRESHOLD = 34;
/** 放大模式下使用的格子尺寸（CSS 像素）。 */
const ZOOM_CELL = 42;

const COLORS = {
  floorA: '#2a2349',
  floorB: '#2e2750',
  floorEdge: 'rgba(9, 6, 23, 0.42)',
  floorHi: 'rgba(255, 255, 255, 0.045)',
  wallDark: '#171229',
  wallBody: '#4e4777',
  wallLight: '#8178ad',
  wallShadow: '#332d54',
  goalDark: '#3a2b12',
  goalGold: '#ffd166',
  goalHi: '#fff3bf',
  boxBorder: '#3b1f13',
  boxBody: '#c9853d',
  boxLight: '#f2bc70',
  boxDark: '#8a5428',
  boxDoneBorder: '#0f3b35',
  boxDoneBody: '#4fb89a',
  boxDoneLight: '#a7f7dc',
  boxDoneDark: '#2c7d69',
  playerCap: '#ff7d5c',
  playerSkin: '#ffe7c2',
  playerBody: '#38bdf8',
  playerBodyDark: '#0e84b8',
  playerScarf: '#ffd166',
  playerFoot: '#1a2740',
  markerMove: '#ffd166',
  markerPush: '#6fffe0',
  markerBg: 'rgba(17, 13, 35, 0.86)',
};

function wrapMod(value: number, mod: number): number {
  return ((value % mod) + mod) % mod;
}

function getWrap(board: Board): { wrapX: boolean; wrapY: boolean } {
  const topo = board.topology;
  if (topo.kind === 'cylinder') return { wrapX: topo.wrapX === true, wrapY: topo.wrapY === true };
  if (topo.kind === 'torus') return { wrapX: true, wrapY: true };
  return { wrapX: false, wrapY: false };
}

function computeLayout(board: Board, availableW: number, availableH: number, zoomed: boolean): LayoutInfo {
  const sphere = board.kind === 'sphere';
  const isGridWrap = getWrap(board);
  const padL = !sphere && isGridWrap.wrapX ? 1 : 0;
  const padR = !sphere && isGridWrap.wrapX ? 1 : 0;
  const padT = !sphere && isGridWrap.wrapY ? 1 : 0;
  const padB = !sphere && isGridWrap.wrapY ? 1 : 0;
  const faceSize = board.faceSize;
  const netCols = sphere ? faceSize * 4 : 0;
  const netRows = sphere ? faceSize * 3 : 0;
  const cols = sphere ? netCols + SPHERE_MARGIN * 2 : board.width + padL + padR;
  const rows = sphere ? netRows + SPHERE_MARGIN * 2 : board.height + padT + padB;

  const usableW = Math.max(80, availableW - 4);
  const usableH = Math.max(80, availableH - 4);
  const fit = Math.min(usableW / cols, usableH / rows);
  const maxCell = sphere ? 64 : 108;
  const fitCell = Math.max(12, Math.min(maxCell, Math.floor(fit)));
  const canZoom = fitCell < ZOOM_THRESHOLD;
  const zoomActive = zoomed && canZoom;
  const cell = zoomActive ? Math.max(fitCell, ZOOM_CELL) : fitCell;
  return {
    sphere,
    cell,
    fitCell,
    zoomActive,
    canZoom,
    cols,
    rows,
    cssW: Math.ceil(cols * cell),
    cssH: Math.ceil(rows * cell),
    padL,
    padR,
    padT,
    padB,
    marginCells: SPHERE_MARGIN,
    netCols,
    netRows,
    faceSize,
  };
}

// ---------------------------------------------------------------------------
// 2D 像素绘制
// ---------------------------------------------------------------------------

function rect(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  unit: number,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
): void {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(ox + x * unit), Math.round(oy + y * unit), Math.ceil(w * unit), Math.ceil(h * unit));
}

function drawFloor(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, shade: string): void {
  ctx.fillStyle = shade;
  ctx.fillRect(x, y, size, size);
  const u = size / PIXEL;
  // 细小的像素边线与顶部高光，让地板有棋盘格质感
  rect(ctx, x, y, u, 1, 1, 14, 1, COLORS.floorHi);
  rect(ctx, x, y, u, 0, 0, 16, 0.7, COLORS.floorEdge);
  rect(ctx, x, y, u, 0, 15.3, 16, 0.7, COLORS.floorEdge);
  rect(ctx, x, y, u, 0, 0, 0.7, 16, COLORS.floorEdge);
  rect(ctx, x, y, u, 15.3, 0, 0.7, 16, COLORS.floorEdge);
  // 中心的小暗纹
  rect(ctx, x, y, u, 7, 7, 2, 2, 'rgba(8, 6, 20, 0.22)');
}

function drawWall(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  const u = size / PIXEL;
  rect(ctx, x, y, u, 0, 0, 16, 16, COLORS.wallDark);
  rect(ctx, x, y, u, 1, 1, 14, 14, COLORS.wallBody);
  rect(ctx, x, y, u, 1, 1, 14, 2, COLORS.wallLight);
  rect(ctx, x, y, u, 1, 13, 14, 2, COLORS.wallShadow);
  rect(ctx, x, y, u, 13, 3, 2, 10, COLORS.wallShadow);
  // 砖块缝隙
  rect(ctx, x, y, u, 1, 5, 14, 0.8, COLORS.wallDark);
  rect(ctx, x, y, u, 1, 9, 14, 0.8, COLORS.wallDark);
  rect(ctx, x, y, u, 5, 1, 0.8, 4, COLORS.wallDark);
  rect(ctx, x, y, u, 10, 5, 0.8, 4, COLORS.wallDark);
  rect(ctx, x, y, u, 4, 9, 0.8, 4, COLORS.wallDark);
  rect(ctx, x, y, u, 11, 9, 0.8, 4, COLORS.wallDark);
}

function drawGoal(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  const u = size / PIXEL;
  // 像素菱形的目标点
  rect(ctx, x, y, u, 7, 2, 2, 12, COLORS.goalDark);
  rect(ctx, x, y, u, 6, 3, 4, 10, COLORS.goalDark);
  rect(ctx, x, y, u, 4, 5, 8, 6, COLORS.goalDark);
  rect(ctx, x, y, u, 2, 7, 12, 2, COLORS.goalDark);

  rect(ctx, x, y, u, 7, 4, 2, 8, COLORS.goalGold);
  rect(ctx, x, y, u, 5, 6, 6, 4, COLORS.goalGold);
  rect(ctx, x, y, u, 6, 5, 4, 6, COLORS.goalGold);
  rect(ctx, x, y, u, 7, 7, 2, 2, COLORS.goalHi);
}

function drawBox(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, onGoal: boolean): void {
  const u = size / PIXEL;
  const border = onGoal ? COLORS.boxDoneBorder : COLORS.boxBorder;
  const body = onGoal ? COLORS.boxDoneBody : COLORS.boxBody;
  const light = onGoal ? COLORS.boxDoneLight : COLORS.boxLight;
  const dark = onGoal ? COLORS.boxDoneDark : COLORS.boxDark;

  rect(ctx, x, y, u, 1, 1, 14, 14, border);
  rect(ctx, x, y, u, 2, 2, 12, 12, body);
  rect(ctx, x, y, u, 2, 2, 12, 2, light);
  rect(ctx, x, y, u, 2, 12, 12, 2, dark);
  rect(ctx, x, y, u, 2, 2, 2, 12, light);
  rect(ctx, x, y, u, 12, 4, 2, 10, dark);
  // 交叉木板
  rect(ctx, x, y, u, 4, 5, 8, 1.4, dark);
  rect(ctx, x, y, u, 4, 9.6, 8, 1.4, dark);
  rect(ctx, x, y, u, 7.2, 4, 1.6, 8, dark);
  // 金属角
  rect(ctx, x, y, u, 2, 2, 2.2, 2.2, light);
  rect(ctx, x, y, u, 11.8, 2, 2.2, 2.2, light);
  rect(ctx, x, y, u, 2, 11.8, 2.2, 2.2, dark);
  rect(ctx, x, y, u, 11.8, 11.8, 2.2, 2.2, dark);
}

function drawPlayer(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, facing: Dir | null): void {
  const u = size / PIXEL;
  // 脚下阴影
  rect(ctx, x, y, u, 3, 14, 10, 1.2, 'rgba(6, 4, 18, 0.5)');
  // 脚
  rect(ctx, x, y, u, 4, 12.2, 3, 2.4, COLORS.playerFoot);
  rect(ctx, x, y, u, 9, 12.2, 3, 2.4, COLORS.playerFoot);
  // 身体
  rect(ctx, x, y, u, 4, 8, 8, 5, COLORS.playerBody);
  rect(ctx, x, y, u, 3, 9, 1, 3, COLORS.playerBodyDark);
  rect(ctx, x, y, u, 12, 9, 1, 3, COLORS.playerBodyDark);
  rect(ctx, x, y, u, 4, 8, 8, 1.2, COLORS.playerScarf);
  // 头
  rect(ctx, x, y, u, 4, 3.2, 8, 5, COLORS.playerSkin);
  // 帽子
  rect(ctx, x, y, u, 3, 1.4, 10, 2.4, COLORS.playerCap);
  rect(ctx, x, y, u, 3, 3.2, 2, 1.2, COLORS.playerCap);
  rect(ctx, x, y, u, 11, 3.2, 2, 1.2, COLORS.playerCap);
  // 眼睛（随最近移动方向轻微偏移）
  const eyeShift = facing === 1 ? 1 : facing === 3 ? -1 : 0;
  rect(ctx, x, y, u, 6 + eyeShift, 5.6, 1.2, 1.6, '#241936');
  rect(ctx, x, y, u, 9.2 + eyeShift, 5.6, 1.2, 1.6, '#241936');
}

function markerAngle(dir: Dir): number {
  // 默认箭头朝上，按方向旋转
  return (dir * Math.PI) / 2;
}

function drawMarker(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  dir: Dir,
  push: boolean,
): void {
  const color = push ? COLORS.markerPush : COLORS.markerMove;
  const radius = size * 0.36;
  ctx.save();
  ctx.translate(cx, cy);
  // 深色八边形底
  ctx.beginPath();
  const r = radius;
  const cut = r * 0.38;
  ctx.moveTo(-r + cut, -r);
  ctx.lineTo(r - cut, -r);
  ctx.lineTo(r, -r + cut);
  ctx.lineTo(r, r - cut);
  ctx.lineTo(r - cut, r);
  ctx.lineTo(-r + cut, r);
  ctx.lineTo(-r, r - cut);
  ctx.lineTo(-r, -r + cut);
  ctx.closePath();
  ctx.fillStyle = COLORS.markerBg;
  ctx.fill();
  ctx.lineWidth = Math.max(1.5, size * 0.055);
  ctx.strokeStyle = color;
  ctx.stroke();

  // 箭头
  ctx.rotate(markerAngle(dir));
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.66);
  ctx.lineTo(r * 0.5, -r * 0.1);
  ctx.lineTo(r * 0.2, -r * 0.1);
  ctx.lineTo(r * 0.2, r * 0.58);
  ctx.lineTo(-r * 0.2, r * 0.58);
  ctx.lineTo(-r * 0.2, -r * 0.1);
  ctx.lineTo(-r * 0.5, -r * 0.1);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = Math.max(1, size * 0.03);
  ctx.strokeStyle = 'rgba(18, 13, 35, 0.55)';
  ctx.stroke();
  ctx.restore();
}

// ---------------------------------------------------------------------------
// 视觉模型计算
// ---------------------------------------------------------------------------

function gridContentMap(state: GameState): { byCell: (logicalCell: number) => { player: boolean; box: boolean } } {
  const boxes = new Set(state.boxes);
  return {
    byCell: (logicalCell) => ({
      player: logicalCell === state.player,
      box: boxes.has(logicalCell),
    }),
  };
}

/**
 * 六面展开图中，哪些合法下一步需要“边缘跳板”：
 * 目标面在当前面的固定展开图中不相邻，玩家无法一眼从当前面附近看到目标格，
 * 因此在当前面边缘外再画一个可点击的跳板。
 */
function computeSphereTabs(board: Board, state: GameState, moves: Move[], layout: LayoutInfo): TabRect[] {
  if (board.kind !== 'sphere') return [];
  const player = cellToEntity(board, state.player);
  const pFace = player.face!;
  const pSlot = FACE_NET[pFace];
  const cell = layout.cell;
  const tabs: TabRect[] = [];
  const tabSize = cell * TAB_FRACTION;
  const originX = layout.marginCells * cell;
  const originY = layout.marginCells * cell;

  for (const move of moves) {
    const target = cellToEntity(board, move.target);
    if (target.face === pFace) continue;
    let dc = 0;
    let dr = 0;
    if (move.dir === 3) dc = -1;
    else if (move.dir === 1) dc = 1;
    else if (move.dir === 0) dr = -1;
    else dr = 1;
    const adjacentFace = faceAtNetSlot(pSlot.col + dc, pSlot.row + dr);
    if (adjacentFace === target.face) continue;

    const cellLeft = originX + (pSlot.col * layout.faceSize + player.x) * cell;
    const cellTop = originY + (pSlot.row * layout.faceSize + player.y) * cell;
    let x = cellLeft;
    let y = cellTop;
    let w = cell;
    let h = cell;
    if (move.dir === 3) {
      x = cellLeft - tabSize;
      w = tabSize;
    } else if (move.dir === 1) {
      x = cellLeft + cell;
      w = tabSize;
    } else if (move.dir === 0) {
      y = cellTop - tabSize;
      h = tabSize;
    } else {
      y = cellTop + cell;
      h = tabSize;
    }
    tabs.push({ move, x, y, w, h });
  }
  return tabs;
}

function drawGridBoard(
  ctx: CanvasRenderingContext2D,
  board: Board,
  state: GameState,
  moves: Move[],
  layout: LayoutInfo,
): void {
  const cell = layout.cell;
  const wrap = getWrap(board);
  const padL = layout.padL;
  const padT = layout.padT;
  const content = gridContentMap(state);

  // 所有可见格（含幽灵边框）
  for (let vy = 0; vy < layout.rows; vy++) {
    for (let vx = 0; vx < layout.cols; vx++) {
      const isGhost =
        vx < padL || vx >= padL + board.width || vy < padT || vy >= padT + board.height;
      const logicalX = wrapMod(vx - padL, board.width);
      const logicalY = wrapMod(vy - padT, board.height);
      const logicalCell = logicalY * board.width + logicalX;
      const terrain = board.terrain[logicalCell];
      const c = content.byCell(logicalCell);
      const px = vx * cell;
      const py = vy * cell;
      ctx.save();
      ctx.globalAlpha = isGhost ? 0.42 : 1;
      if (terrain === 'floor') {
        drawFloor(ctx, px, py, cell, (logicalX + logicalY) % 2 === 0 ? COLORS.floorA : COLORS.floorB);
        if (board.goalFlags[logicalCell]) drawGoal(ctx, px, py, cell);
        if (c.box) drawBox(ctx, px, py, cell, board.goalFlags[logicalCell] === 1);
        if (c.player) drawPlayer(ctx, px, py, cell, state.facing);
      } else if (terrain === 'wall') {
        drawWall(ctx, px, py, cell);
      }
      ctx.restore();
    }
  }

  // 主棋盘上的合法目标标记
  for (const m of moves) {
    const t = cellToEntity(board, m.target);
    const gx = padL + t.x;
    const gy = padT + t.y;
    drawMarker(ctx, (gx + 0.5) * cell, (gy + 0.5) * cell, cell, m.dir, m.push);
  }

  // 跨接缝时，在玩家旁边的幽灵格上也画一个明亮的标记
  const p = cellToEntity(board, state.player);
  const pvx = padL + p.x;
  const pvy = padT + p.y;
  for (const m of moves) {
    let ddx = 0;
    let ddy = 0;
    if (m.dir === 0) ddy = -1;
    else if (m.dir === 1) ddx = 1;
    else if (m.dir === 2) ddy = 1;
    else ddx = -1;
    const tvx = pvx + ddx;
    const tvy = pvy + ddy;
    const wraps = tvx < padL || tvx >= padL + board.width || tvy < padT || tvy >= padT + board.height;
    if (wraps && tvx >= 0 && tvx < layout.cols && tvy >= 0 && tvy < layout.rows) {
      drawMarker(ctx, (tvx + 0.5) * cell, (tvy + 0.5) * cell, cell, m.dir, m.push);
    }
  }

}

function drawSphereBoard(
  ctx: CanvasRenderingContext2D,
  board: Board,
  state: GameState,
  moves: Move[],
  layout: LayoutInfo,
  tabs: TabRect[],
): void {
  const cell = layout.cell;
  const n = layout.faceSize;
  const margin = layout.marginCells;
  const content = gridContentMap(state);
  const cellsPerFace = board.cellsPerFace;

  for (let fi = 0; fi < SPHERE_FACES.length; fi++) {
    const face = SPHERE_FACES[fi];
    const slot = FACE_NET[face];
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const cellId = fi * cellsPerFace + y * n + x;
        const terrain = board.terrain[cellId];
        if (terrain === 'void') continue;
        const px = (margin + slot.col * n + x) * cell;
        const py = (margin + slot.row * n + y) * cell;
        if (terrain === 'wall') {
          drawWall(ctx, px, py, cell);
        } else {
          drawFloor(ctx, px, py, cell, (x + y) % 2 === 0 ? COLORS.floorA : COLORS.floorB);
          if (board.goalFlags[cellId]) drawGoal(ctx, px, py, cell);
          const c = content.byCell(cellId);
          if (c.box) drawBox(ctx, px, py, cell, board.goalFlags[cellId] === 1);
          if (c.player) drawPlayer(ctx, px, py, cell, state.facing);
        }
      }
    }
  }

  // 面的折线边界（细线，帮助看清展开图）
  ctx.save();
  ctx.strokeStyle = 'rgba(125, 113, 180, 0.45)';
  ctx.lineWidth = Math.max(1, cell * 0.035);
  for (const face of SPHERE_FACES) {
    const slot = FACE_NET[face];
    const px = (margin + slot.col * n) * cell;
    const py = (margin + slot.row * n) * cell;
    ctx.strokeRect(px + 0.5, py + 0.5, n * cell - 1, n * cell - 1);
  }
  ctx.restore();

  for (const m of moves) {
    const t = cellToEntity(board, m.target);
    const slot = FACE_NET[t.face!];
    const px = (margin + slot.col * n + t.x + 0.5) * cell;
    const py = (margin + slot.row * n + t.y + 0.5) * cell;
    drawMarker(ctx, px, py, cell, m.dir, m.push);
  }

  for (const tab of tabs) {
    // 跳板底色
    ctx.save();
    ctx.fillStyle = 'rgba(24, 19, 48, 0.96)';
    ctx.fillRect(Math.round(tab.x), Math.round(tab.y), Math.ceil(tab.w), Math.ceil(tab.h));
    ctx.strokeStyle = tab.move.push ? COLORS.markerPush : COLORS.markerMove;
    ctx.lineWidth = Math.max(1.5, cell * 0.055);
    ctx.strokeRect(
      Math.round(tab.x) + 0.75,
      Math.round(tab.y) + 0.75,
      Math.max(1, Math.ceil(tab.w) - 1.5),
      Math.max(1, Math.ceil(tab.h) - 1.5),
    );
    ctx.restore();
    drawMarker(
      ctx,
      tab.x + tab.w / 2,
      tab.y + tab.h / 2,
      Math.min(tab.w, tab.h),
      tab.move.dir,
      tab.move.push,
    );
  }
  // 玩家所在面边界高亮，帮助定位当前所在面
  const p = cellToEntity(board, state.player);
  if (p.face) {
    const slot = FACE_NET[p.face];
    ctx.save();
    ctx.strokeStyle = 'rgba(111, 255, 224, 0.5)';
    ctx.lineWidth = Math.max(2, cell * 0.06);
    ctx.strokeRect(
      (margin + slot.col * n) * cell + 1,
      (margin + slot.row * n) * cell + 1,
      n * cell - 2,
      n * cell - 2,
    );
    ctx.restore();
  }
}

// ---------------------------------------------------------------------------
// 组件
// ---------------------------------------------------------------------------

export function Board2D({ board, state, legalMoves, onMove, onInvalid, readOnly = false }: Board2DProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [containerSize, setContainerSize] = useState({ w: 0, h: 0 });
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      setContainerSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const layout = useMemo(
    () =>
      computeLayout(
        board,
        containerSize.w > 0 ? containerSize.w : 640,
        containerSize.h > 0 ? containerSize.h : 480,
        zoomed,
      ),
    [board, containerSize.w, containerSize.h, zoomed],
  );

  // 放大后把玩家滚到视口中央，避免棋盘被滚到看不见玩家的位置。
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    if (!layout.zoomActive) {
      el.scrollLeft = 0;
      el.scrollTop = 0;
      return;
    }
    const p = cellToEntity(board, state.player);
    let cx: number;
    let cy: number;
    if (board.kind === 'sphere') {
      const slot = FACE_NET[p.face!];
      cx = (layout.marginCells + slot.col * layout.faceSize + p.x + 0.5) * layout.cell;
      cy = (layout.marginCells + slot.row * layout.faceSize + p.y + 0.5) * layout.cell;
    } else {
      cx = (layout.padL + p.x + 0.5) * layout.cell;
      cy = (layout.padT + p.y + 0.5) * layout.cell;
    }
    el.scrollLeft = Math.max(0, cx - el.clientWidth / 2);
    el.scrollTop = Math.max(0, cy - el.clientHeight / 2);
  }, [layout, board, state.player]);

  const tabs = useMemo(
    () => (board.kind === 'sphere' ? computeSphereTabs(board, state, legalMoves, layout) : []),
    [board, state, legalMoves, layout],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2.5);
    const targetW = Math.round(layout.cssW * dpr);
    const targetH = Math.round(layout.cssH * dpr);
    if (canvas.width !== targetW) canvas.width = targetW;
    if (canvas.height !== targetH) canvas.height = targetH;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, layout.cssW, layout.cssH);
    ctx.imageSmoothingEnabled = false;
    if (board.kind === 'sphere') {
      drawSphereBoard(ctx, board, state, legalMoves, layout, tabs);
    } else {
      drawGridBoard(ctx, board, state, legalMoves, layout);
    }
  }, [board, state, legalMoves, layout, tabs]);

  const handleClick = (e: ReactMouseEvent<HTMLCanvasElement>) => {
    if (readOnly) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const x = ((e.clientX - rect.left) * layout.cssW) / rect.width;
    const y = ((e.clientY - rect.top) * layout.cssH) / rect.height;
    const cell = layout.cell;

    // 跳板优先检测
    const pad = Math.max(3, cell * 0.1);
    for (const tab of tabs) {
      if (x >= tab.x - pad && x <= tab.x + tab.w + pad && y >= tab.y - pad && y <= tab.y + tab.h + pad) {
        onMove(tab.move.dir);
        return;
      }
    }

    let logicalCell = -1;
    if (board.kind === 'sphere') {
      const xCell = x / cell - layout.marginCells;
      const yCell = y / cell - layout.marginCells;
      const col = Math.floor(xCell / layout.faceSize);
      const row = Math.floor(yCell / layout.faceSize);
      const face = faceAtNetSlot(col, row);
      if (face) {
        const lx = ((Math.floor(xCell) % layout.faceSize) + layout.faceSize) % layout.faceSize;
        const ly = ((Math.floor(yCell) % layout.faceSize) + layout.faceSize) % layout.faceSize;
        const fi = SPHERE_FACES.indexOf(face);
        logicalCell = fi * board.cellsPerFace + ly * layout.faceSize + lx;
      } else {
        // 点在留白或另一个面上，不当作非法移动
        return;
      }
    } else {
      const vx = Math.floor(x / cell);
      const vy = Math.floor(y / cell);
      if (vx < 0 || vy < 0 || vx >= layout.cols || vy >= layout.rows) return;
      const lx = wrapMod(vx - layout.padL, board.width);
      const ly = wrapMod(vy - layout.padT, board.height);
      logicalCell = ly * board.width + lx;
    }

    const move = legalMoves.find((m) => m.target === logicalCell);
    if (move) {
      onMove(move.dir);
    } else {
      onInvalid?.();
    }
  };

  return (
    <div className="board2d-root">
      <div
        className={`board-canvas-wrap${layout.zoomActive ? ' board-canvas-wrap--scroll' : ''}`}
        ref={wrapRef}
      >
        <canvas
          ref={canvasRef}
          className={`board-canvas${readOnly ? ' board-canvas--readonly' : ''}`}
          style={{ width: `${layout.cssW}px`, height: `${layout.cssH}px` }}
          onClick={handleClick}
          aria-label="二维棋盘：点击发亮的箭头来移动或推箱子"
          role="img"
        />
      </div>
      {!readOnly && layout.canZoom && (
        <button
          type="button"
          className={`mini-chip zoom-button${layout.zoomActive ? ' mini-chip--active' : ''}`}
          aria-pressed={layout.zoomActive}
          aria-label={layout.zoomActive ? '恢复适应屏幕' : '放大棋盘'}
          onClick={() => setZoomed((v) => !v)}
        >
          {layout.zoomActive ? '适应' : '放大'}
        </button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 仅用于首页装饰的静态示例
// ---------------------------------------------------------------------------
