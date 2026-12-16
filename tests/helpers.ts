import type { EntityPos, LevelData, SphereFace, TopologySpec } from '../src/game/types';

interface PlaneArgs {
  terrain: string[];
  player: [number, number];
  boxes: [number, number][];
  goals: [number, number][];
  topology?: TopologySpec;
  id?: string;
}

export function planeLevel(args: PlaneArgs): LevelData {
  const width = args.terrain[0].length;
  const height = args.terrain.length;
  return {
    schemaVersion: '1.0',
    id: args.id ?? 'test-plane',
    title: '测试关卡',
    topology: args.topology ?? { kind: 'plane', wrapX: false, wrapY: false },
    grid: { width, height, terrain: args.terrain },
    entities: {
      player: { x: args.player[0], y: args.player[1] },
      boxes: args.boxes.map(([x, y]) => ({ x, y })),
      goals: args.goals.map(([x, y]) => ({ x, y })),
    },
    meta: { isTutorial: false, solvable: true, parMoves: 0, parPushes: 0 },
  };
}

interface SphereArgs {
  faceSize: number;
  /** 未给出的面默认铺满地板。 */
  faces?: Partial<Record<SphereFace, string[]>>;
  player: [SphereFace, number, number];
  boxes: [SphereFace, number, number][];
  goals: [SphereFace, number, number][];
  shape?: 'cube' | 'roundedCube';
}

function fillFace(n: number, rows?: string[]): string[] {
  if (rows) return rows;
  return Array.from({ length: n }, () => '.'.repeat(n));
}

export function sphereLevel(args: SphereArgs): LevelData {
  const n = args.faceSize;
  const faces: Record<SphereFace, string[]> = {
    U: fillFace(n, args.faces?.U),
    F: fillFace(n, args.faces?.F),
    R: fillFace(n, args.faces?.R),
    B: fillFace(n, args.faces?.B),
    L: fillFace(n, args.faces?.L),
    D: fillFace(n, args.faces?.D),
  };
  const p = (a: [SphereFace, number, number]): EntityPos => ({ face: a[0], x: a[1], y: a[2] });
  return {
    schemaVersion: '1.0',
    id: 'test-sphere',
    title: '测试六面关',
    topology: { kind: 'sphere', faceSize: n, shape: args.shape ?? 'cube' },
    faces,
    entities: {
      player: p(args.player),
      boxes: args.boxes.map(p),
      goals: args.goals.map(p),
    },
    meta: { isTutorial: false, solvable: true, parMoves: 0, parPushes: 0 },
  };
}

export function openPlane(width: number, height: number): string[] {
  // 仅四周墙、内部全地板（width/height 含墙）。
  return Array.from({ length: height }, (_, y) =>
    y === 0 || y === height - 1 ? '#'.repeat(width) : '#' + '.'.repeat(width - 2) + '#',
  );
}
