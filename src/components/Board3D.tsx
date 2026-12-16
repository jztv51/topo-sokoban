import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { FACE_BASIS, gridWrap, sphereCellCenter, type Vec3 } from '../game/topology';
import { SPHERE_FACES, type Board, type GameState, type SphereShape } from '../game/types';

interface Board3DProps {
  board: Board;
  state: GameState;
  shape: SphereShape;
}

interface Placement {
  position: THREE.Vector3;
  normal: THREE.Vector3;
  quaternion: THREE.Quaternion;
  tileW: number;
  tileH: number;
  alt: boolean;
}

interface SceneData {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  controls: OrbitControls;
  contentGroup: THREE.Group;
  materials: {
    floorA: THREE.MeshStandardMaterial;
    floorB: THREE.MeshStandardMaterial;
    wall: THREE.MeshStandardMaterial;
    goal: THREE.MeshStandardMaterial;
    box: THREE.MeshStandardMaterial;
    boxDone: THREE.MeshStandardMaterial;
    playerBody: THREE.MeshStandardMaterial;
    playerHead: THREE.MeshStandardMaterial;
    playerCap: THREE.MeshStandardMaterial;
    playerScarf: THREE.MeshStandardMaterial;
    backdrop: THREE.MeshStandardMaterial;
    twistedBackdrop: THREE.MeshStandardMaterial;
    edge: THREE.LineBasicMaterial;
  };
  radius: number;
}

const v3 = (v: Vec3): THREE.Vector3 => new THREE.Vector3(v[0], v[1], v[2]);

const TWO_PI = Math.PI * 2;

// ---------------------------------------------------------------------------
// 莫比乌斯带：一条绕一圈后翻面的带子
// ---------------------------------------------------------------------------

interface MobiusFrame {
  R: number;
  half: number;
}

function mobiusFrame(board: Board): MobiusFrame {
  // R 取足够大，让带子不会穿过自己；格子沿环绕方向的物理宽度会随 R 拉伸。
  return { R: Math.max(board.width / TWO_PI, board.height * 0.55), half: board.height / 2 };
}

function mobiusPoint(R: number, u: number, v: number): THREE.Vector3 {
  const cu = Math.cos(u);
  const su = Math.sin(u);
  const c2 = Math.cos(u / 2);
  const s2 = Math.sin(u / 2);
  const radial = R + v * c2;
  return new THREE.Vector3(radial * cu, v * s2, radial * su);
}

function mobiusTou(R: number, u: number, v: number): THREE.Vector3 {
  const cu = Math.cos(u);
  const su = Math.sin(u);
  const c2 = Math.cos(u / 2);
  const s2 = Math.sin(u / 2);
  const radial = R + v * c2;
  const dRadial = -v * s2 * 0.5;
  return new THREE.Vector3(dRadial * cu - radial * su, v * c2 * 0.5, dRadial * su + radial * cu);
}

function mobiusTov(u: number): THREE.Vector3 {
  const cu = Math.cos(u);
  const su = Math.sin(u);
  return new THREE.Vector3(Math.cos(u / 2) * cu, Math.sin(u / 2), Math.cos(u / 2) * su);
}

function mobiusNormal(R: number, u: number, v: number): THREE.Vector3 {
  return new THREE.Vector3().crossVectors(mobiusTou(R, u, v), mobiusTov(u)).normalize();
}

// ---------------------------------------------------------------------------
// 克莱因瓶：8 字形浸入，两个方向都首尾相接，其中一个方向扭转
// ---------------------------------------------------------------------------

function kleinPoint(R: number, u: number, v: number): THREE.Vector3 {
  const cu = Math.cos(u);
  const su = Math.sin(u);
  const c2 = Math.cos(u / 2);
  const s2 = Math.sin(u / 2);
  const radial = R + c2 * Math.sin(v) - s2 * Math.sin(2 * v);
  const height = s2 * Math.sin(v) + c2 * Math.sin(2 * v);
  return new THREE.Vector3(radial * cu, height, radial * su);
}

function kleinTou(R: number, u: number, v: number): THREE.Vector3 {
  const eps = 0.001;
  return kleinPoint(R, u + eps, v)
    .sub(kleinPoint(R, u - eps, v))
    .multiplyScalar(1 / (2 * eps));
}

function kleinTov(R: number, u: number, v: number): THREE.Vector3 {
  const eps = 0.001;
  return kleinPoint(R, u, v + eps)
    .sub(kleinPoint(R, u, v - eps))
    .multiplyScalar(1 / (2 * eps));
}

function kleinNormal(R: number, u: number, v: number): THREE.Vector3 {
  return new THREE.Vector3().crossVectors(kleinTou(R, u, v), kleinTov(R, u, v)).normalize();
}

function kleinLoopInfo(board: Board): { twistX: boolean; R: number; loopCount: number; crossCount: number } {
  const twistX = board.topology.kind === 'klein' && board.topology.twist === 'x';
  const loopCount = twistX ? board.width : board.height;
  const crossCount = twistX ? board.height : board.width;
  // 环形半径要明显大于 8 字形截面的尺寸，否则整个瓶子会缩成一团、瓦片互相遮挡。
  const R = Math.max(3.2, loopCount * 0.5);
  return { twistX, R, loopCount, crossCount };
}

function makeQuaternion(normal: THREE.Vector3, faceRight: THREE.Vector3): THREE.Quaternion {
  // 局部 x → 表面向右，局部 z → 外法线；局部 y = normal × right（向上）。
  const right = faceRight.clone().addScaledVector(normal, -faceRight.dot(normal));
  if (right.lengthSq() < 1e-8) right.set(1, 0, 0);
  right.normalize();
  const up = normal.clone().cross(right).normalize();
  const m = new THREE.Matrix4().makeBasis(right, up, normal);
  return new THREE.Quaternion().setFromRotationMatrix(m);
}

function placementsForBoard(board: Board, shape: SphereShape): Placement[] {
  const placements: Placement[] = [];
  if (board.kind === 'sphere') {
    const n = board.faceSize;
    const halfEdge = n / 2;
    const roundedRadius = halfEdge * 1.32;
    for (let cell = 0; cell < board.cellCount; cell++) {
      const fi = Math.floor(cell / board.cellsPerFace);
      const local = cell - fi * board.cellsPerFace;
      const x = local % n;
      const y = Math.floor(local / n);
      const face = SPHERE_FACES[fi];
      const basis = FACE_BASIS[face];
      const cubePos = v3(sphereCellCenter(face, x, y, n, halfEdge));
      const faceRight = v3(basis.r);
      let position: THREE.Vector3;
      let normal: THREE.Vector3;
      let tile = 1;
      if (shape === 'cube') {
        position = cubePos;
        normal = v3(basis.n);
      } else {
        normal = cubePos.clone().normalize();
        position = normal.clone().multiplyScalar(roundedRadius);
        tile = 0.97;
      }
      placements.push({
        position,
        normal,
        quaternion: makeQuaternion(normal, faceRight),
        tileW: tile,
        tileH: tile,
        alt: (x + y) % 2 === 0,
      });
    }
    return placements;
  }

  if (board.kind === 'mobius') {
    const { R, half } = mobiusFrame(board);
    for (let y = 0; y < board.height; y++) {
      for (let x = 0; x < board.width; x++) {
        const u = (TWO_PI * (x + 0.5)) / board.width;
        const v = half - (y + 0.5);
        const position = mobiusPoint(R, u, v);
        const normal = mobiusNormal(R, u, v);
        const tu = mobiusTou(R, u, v);
        const tv = mobiusTov(u);
        placements.push({
          position,
          normal,
          quaternion: makeQuaternion(normal, tu.clone().normalize()),
          tileW: tu.length() * (TWO_PI / board.width),
          tileH: tv.length(),
          alt: (x + y) % 2 === 0,
        });
      }
    }
    return placements;
  }

  if (board.kind === 'klein') {
    const { twistX, R, loopCount, crossCount } = kleinLoopInfo(board);
    for (let y = 0; y < board.height; y++) {
      for (let x = 0; x < board.width; x++) {
        const u = twistX
          ? (TWO_PI * (x + 0.5)) / board.width
          : (TWO_PI * (y + 0.5)) / board.height;
        const v = twistX
          ? (TWO_PI * (y + 0.5)) / board.height
          : (TWO_PI * (x + 0.5)) / board.width;
        const position = kleinPoint(R, u, v);
        const tou = kleinTou(R, u, v);
        const tov = kleinTov(R, u, v);
        const tangentX = (twistX ? tou : tov).clone().multiplyScalar(TWO_PI / (twistX ? loopCount : crossCount));
        const tangentY = (twistX ? tov : tou).clone().multiplyScalar(TWO_PI / (twistX ? crossCount : loopCount));
        const normal = new THREE.Vector3().crossVectors(tangentX, tangentY).normalize();
        placements.push({
          position,
          normal,
          quaternion: makeQuaternion(normal, tangentX.clone().normalize()),
          tileW: tangentX.length(),
          tileH: tangentY.length(),
          alt: (x + y) % 2 === 0,
        });
      }
    }
    return placements;
  }

  const width = board.width;
  const height = board.height;
  const { wrapX, wrapY } = gridWrap(board.topology);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let position: THREE.Vector3;
      let normal: THREE.Vector3;
      let faceRight: THREE.Vector3;
      let tileW = 1;
      let tileH = 1;

      if (board.kind === 'torus') {
        const twoPi = Math.PI * 2;
        const R = Math.max(width / twoPi, 1.35 * (height / twoPi));
        const r = Math.min((height / twoPi) * 0.62, R * 0.5);
        const alpha = (twoPi * (x + 0.5)) / width;
        const beta = (twoPi * (y + 0.5)) / height;
        const radial = R + r * Math.cos(beta);
        position = new THREE.Vector3(radial * Math.cos(alpha), r * Math.sin(beta), radial * Math.sin(alpha));
        normal = new THREE.Vector3(
          Math.cos(beta) * Math.cos(alpha),
          Math.sin(beta),
          Math.cos(beta) * Math.sin(alpha),
        );
        faceRight = new THREE.Vector3(-Math.sin(alpha), 0, Math.cos(alpha));
        tileW = (twoPi * R) / width;
        tileH = (twoPi * r) / height;
      } else if (board.kind === 'cylinder' && wrapY) {
        const twoPi = Math.PI * 2;
        const R = height / twoPi;
        const phi = (twoPi * (y + 0.5)) / height;
        position = new THREE.Vector3(x + 0.5 - width / 2, R * Math.cos(phi), R * Math.sin(phi));
        normal = new THREE.Vector3(0, Math.cos(phi), Math.sin(phi));
        faceRight = new THREE.Vector3(1, 0, 0);
        tileW = 1;
        tileH = 1;
      } else if (board.kind === 'cylinder' && wrapX) {
        const twoPi = Math.PI * 2;
        const R = width / twoPi;
        const theta = -(twoPi * (x + 0.5)) / width;
        position = new THREE.Vector3(R * Math.cos(theta), height / 2 - (y + 0.5), R * Math.sin(theta));
        normal = new THREE.Vector3(Math.cos(theta), 0, Math.sin(theta));
        faceRight = new THREE.Vector3(Math.sin(theta), 0, -Math.cos(theta));
        tileW = 1;
        tileH = 1;
      } else {
        // 平面（也包含平面拓扑的 3D 预览）
        position = new THREE.Vector3(x + 0.5 - width / 2, 0, y + 0.5 - height / 2);
        normal = new THREE.Vector3(0, 1, 0);
        faceRight = new THREE.Vector3(1, 0, 0);
        tileW = 1;
        tileH = 1;
      }

      placements.push({
        position,
        normal,
        quaternion: makeQuaternion(normal, faceRight),
        tileW,
        tileH,
        alt: (x + y) % 2 === 0,
      });
    }
  }
  return placements;
}

function disposeGeometry(group: THREE.Object3D): void {
  group.traverse((obj) => {
    const anyObj = obj as THREE.Mesh & { geometry?: THREE.BufferGeometry };
    if (anyObj.geometry) anyObj.geometry.dispose();
  });
}

function createSceneData(container: HTMLElement): SceneData {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.05, 300);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.domElement.className = 'preview-canvas';
  container.appendChild(renderer.domElement);

  scene.add(new THREE.HemisphereLight(0xe7ecff, 0x2a214d, 2.1));
  const dirLight = new THREE.DirectionalLight(0xfff4dd, 2.6);
  dirLight.position.set(5, 9, 6);
  scene.add(dirLight);
  const fillLight = new THREE.DirectionalLight(0x8aa4ff, 1.0);
  fillLight.position.set(-6, 3, -5);
  scene.add(fillLight);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.rotateSpeed = 0.9;
  controls.zoomSpeed = 0.9;
  controls.minPolarAngle = 0.08;
  controls.maxPolarAngle = Math.PI - 0.08;

  const materials = {
    floorA: new THREE.MeshStandardMaterial({ color: 0x443d7b, roughness: 0.96, metalness: 0 }),
    floorB: new THREE.MeshStandardMaterial({ color: 0x4e4688, roughness: 0.96, metalness: 0 }),
    wall: new THREE.MeshStandardMaterial({ color: 0x847ab3, roughness: 0.86, metalness: 0 }),
    goal: new THREE.MeshStandardMaterial({
      color: 0xffd166,
      emissive: 0x8a5a0b,
      emissiveIntensity: 0.9,
      roughness: 0.55,
    }),
    box: new THREE.MeshStandardMaterial({ color: 0xd6964b, roughness: 0.78, metalness: 0 }),
    boxDone: new THREE.MeshStandardMaterial({
      color: 0x58c9a9,
      emissive: 0x0b3a2f,
      emissiveIntensity: 0.9,
      roughness: 0.7,
    }),
    playerBody: new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.65 }),
    playerHead: new THREE.MeshStandardMaterial({ color: 0xffe7c2, roughness: 0.8 }),
    playerCap: new THREE.MeshStandardMaterial({ color: 0xff7d5c, roughness: 0.7 }),
    playerScarf: new THREE.MeshStandardMaterial({ color: 0xffd166, roughness: 0.65 }),
    backdrop: new THREE.MeshStandardMaterial({
      color: 0x1a1535,
      roughness: 1,
      metalness: 0,
      side: THREE.DoubleSide,
    }),
    twistedBackdrop: new THREE.MeshStandardMaterial({
      color: 0x2a2352,
      roughness: 1,
      metalness: 0,
      side: THREE.DoubleSide,
    }),
    edge: new THREE.LineBasicMaterial({ color: 0x1b1533 }),
  };

  const contentGroup = new THREE.Group();
  scene.add(contentGroup);

  return {
    scene,
    camera,
    renderer,
    controls,
    contentGroup,
    materials,
    radius: 3,
  };
}

function fitDistance(radius: number, camera: THREE.PerspectiveCamera): number {
  const vFov = THREE.MathUtils.degToRad(camera.fov);
  const aspect = Math.max(0.1, camera.aspect || 1);
  const effFov = 2 * Math.atan(Math.tan(vFov / 2) * Math.min(1, aspect));
  return (radius / Math.sin(effFov / 2)) * 1.03;
}

function viewDirection(board: Board): THREE.Vector3 {
  if (board.kind === 'plane') return new THREE.Vector3(0.8, 1.2, 1.35).normalize();
  if (board.kind === 'cylinder') {
    return board.topology.kind === 'cylinder' && board.topology.wrapX
      ? new THREE.Vector3(1.2, 0.65, 1.35).normalize()
      : new THREE.Vector3(0.9, 0.8, 1.4).normalize();
  }
  if (board.kind === 'torus') return new THREE.Vector3(1.05, 0.9, 1.45).normalize();
  if (board.kind === 'mobius') return new THREE.Vector3(1.0, 0.82, 1.42).normalize();
  if (board.kind === 'klein') return new THREE.Vector3(1.12, 0.6, 1.25).normalize();
  return new THREE.Vector3(1.0, 0.82, 1.45).normalize();
}

/** 沿着参数曲面铺一层略微靠内的连续底衬，避免 3D 网格看起来是悬空碎片。 */
function addParametricBackdrop(
  group: THREE.Group,
  material: THREE.MeshStandardMaterial,
  uCount: number,
  vCount: number,
  sample: (u: number, v: number) => { position: THREE.Vector3; normal: THREE.Vector3 },
  uMax: number,
  vMin: number,
  vMax: number,
): void {
  const positions: number[] = [];
  const indices: number[] = [];
  const row = vCount + 1;
  for (let i = 0; i <= uCount; i++) {
    const u = (i / uCount) * uMax;
    for (let j = 0; j <= vCount; j++) {
      const v = vMin + (j / vCount) * (vMax - vMin);
      const { position, normal } = sample(u, v);
      const p = position.clone().addScaledVector(normal, -0.08);
      positions.push(p.x, p.y, p.z);
    }
  }
  for (let i = 0; i < uCount; i++) {
    for (let j = 0; j < vCount; j++) {
      const a = i * row + j;
      const b = a + 1;
      const c = a + row;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  group.add(new THREE.Mesh(geometry, material));
}

function buildContent(data: SceneData, board: Board, state: GameState, shape: SphereShape): void {
  const group = data.contentGroup;
  disposeGeometry(group);
  group.clear();
  const mats = data.materials;
  const placements = placementsForBoard(board, shape);
  const cellCount = Math.min(board.cellCount, placements.length);
  const twoPi = Math.PI * 2;

  // ---- 非六面棋盘的连续底衬：让 3D 网格看起来是完整曲面，而不是悬空碎片 ----
  if (board.kind === 'plane') {
    const width = board.width;
    const height = board.height;
    const baseGeo = new THREE.BoxGeometry(width + 0.04, 0.06, height + 0.04);
    const base = new THREE.Mesh(baseGeo, mats.backdrop);
    base.position.set(0, -0.1, 0);
    group.add(base);
  } else if (board.kind === 'cylinder') {
    const wrapX = board.topology.kind === 'cylinder' && board.topology.wrapX;
    if (wrapX) {
      const radius = board.width / twoPi;
      const geo = new THREE.CylinderGeometry(
        radius * 0.985,
        radius * 0.985,
        board.height,
        Math.max(24, board.width * 4),
        1,
        true,
      );
      group.add(new THREE.Mesh(geo, mats.backdrop));
    } else {
      const radius = board.height / twoPi;
      const geo = new THREE.CylinderGeometry(
        radius * 0.985,
        radius * 0.985,
        board.width,
        Math.max(24, board.height * 4),
        1,
        true,
      );
      const mesh = new THREE.Mesh(geo, mats.backdrop);
      mesh.rotation.z = Math.PI / 2;
      group.add(mesh);
    }
  } else if (board.kind === 'torus') {
    const R = Math.max(board.width / twoPi, 1.35 * (board.height / twoPi));
    const r = Math.min((board.height / twoPi) * 0.62, R * 0.5);
    const geo = new THREE.TorusGeometry(R, r * 0.975, 16, Math.max(48, board.width * 8));
    const mesh = new THREE.Mesh(geo, mats.backdrop);
    mesh.rotation.x = -Math.PI / 2;
    group.add(mesh);
  } else if (board.kind === 'mobius') {
    const { R, half } = mobiusFrame(board);
    addParametricBackdrop(
      group,
      mats.twistedBackdrop,
      Math.max(64, board.width * 10),
      4,
      (u, v) => ({ position: mobiusPoint(R, u, v), normal: mobiusNormal(R, u, v) }),
      TWO_PI,
      -half,
      half,
    );
  } else if (board.kind === 'klein') {
    const { R } = kleinLoopInfo(board);
    addParametricBackdrop(
      group,
      mats.twistedBackdrop,
      144,
      56,
      (u, v) => ({ position: kleinPoint(R, u, v), normal: kleinNormal(R, u, v) }),
      TWO_PI,
      0,
      TWO_PI,
    );
  }

  // ---- 地形与目标点 ----
  // 扭转曲面弯曲更大，瓦片之间留一点缝、露出连续底衬，比铺满更容易看清整体形状。
  const tileScale = board.kind === 'mobius' || board.kind === 'klein' ? 0.78 : 0.94;
  for (let cell = 0; cell < cellCount; cell++) {
    const terrain = board.terrain[cell];
    if (terrain === 'void') continue;
    const p = placements[cell];
    if (terrain === 'wall') {
      const geo = new THREE.BoxGeometry(p.tileW * tileScale, p.tileH * tileScale, 0.36);
      const mesh = new THREE.Mesh(geo, mats.wall);
      mesh.position.copy(p.position).addScaledVector(p.normal, 0.16);
      mesh.quaternion.copy(p.quaternion);
      group.add(mesh);
      const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), mats.edge);
      edges.position.copy(mesh.position);
      edges.quaternion.copy(mesh.quaternion);
      group.add(edges);
      continue;
    }

    const geo = new THREE.BoxGeometry(p.tileW * tileScale, p.tileH * tileScale, 0.08);
    const mesh = new THREE.Mesh(geo, p.alt ? mats.floorA : mats.floorB);
    mesh.position.copy(p.position).addScaledVector(p.normal, -0.04);
    mesh.quaternion.copy(p.quaternion);
    group.add(mesh);

    if (board.goalFlags[cell]) {
      const ringSize = Math.min(p.tileW, p.tileH);
      const ringGeo = new THREE.TorusGeometry(ringSize * 0.18, ringSize * 0.045, 4, 14);
      const ring = new THREE.Mesh(ringGeo, mats.goal);
      ring.position.copy(p.position).addScaledVector(p.normal, 0.025);
      ring.quaternion.copy(p.quaternion);
      group.add(ring);
    }
  }

  // ---- 箱子 ----
  for (const boxCell of state.boxes) {
    const p = placements[boxCell];
    if (!p) continue;
    const s = Math.min(p.tileW, p.tileH) * 0.64;
    const boxGroup = new THREE.Group();
    boxGroup.position.copy(p.position);
    boxGroup.quaternion.copy(p.quaternion);
    const onGoal = board.goalFlags[boxCell] === 1;
    const geo = new THREE.BoxGeometry(s, s, s * 0.95);
    const body = new THREE.Mesh(geo, onGoal ? mats.boxDone : mats.box);
    body.position.set(0, 0, 0.02 + s * 0.475);
    boxGroup.add(body);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), mats.edge);
    edges.position.copy(body.position);
    boxGroup.add(edges);
    // 箱子顶面的一条浅色带子，增加像素质感
    const bandGeo = new THREE.BoxGeometry(s * 0.78, s * 0.14, s * 0.97);
    const band = new THREE.Mesh(bandGeo, onGoal ? mats.playerScarf : mats.goal);
    band.position.set(0, s * 0.16, body.position.z);
    boxGroup.add(band);
    group.add(boxGroup);
  }

  // ---- 玩家 ----
  {
    const p = placements[state.player];
    if (p) {
      const s = Math.min(p.tileW, p.tileH) * 0.64;
      const playerGroup = new THREE.Group();
      playerGroup.position.copy(p.position);
      playerGroup.quaternion.copy(p.quaternion);

      const bodyGeo = new THREE.BoxGeometry(s * 0.58, s * 0.58, s * 0.5);
      const body = new THREE.Mesh(bodyGeo, mats.playerBody);
      body.position.set(0, 0, 0.02 + s * 0.25);
      playerGroup.add(body);
      const bodyEdges = new THREE.LineSegments(new THREE.EdgesGeometry(bodyGeo), mats.edge);
      bodyEdges.position.copy(body.position);
      playerGroup.add(bodyEdges);

      const scarfGeo = new THREE.BoxGeometry(s * 0.64, s * 0.64, s * 0.06);
      const scarf = new THREE.Mesh(scarfGeo, mats.playerScarf);
      scarf.position.set(0, 0, 0.02 + s * 0.53);
      playerGroup.add(scarf);

      const headGeo = new THREE.BoxGeometry(s * 0.44, s * 0.44, s * 0.34);
      const head = new THREE.Mesh(headGeo, mats.playerHead);
      head.position.set(0, 0, 0.02 + s * 0.73);
      playerGroup.add(head);
      const headEdges = new THREE.LineSegments(new THREE.EdgesGeometry(headGeo), mats.edge);
      headEdges.position.copy(head.position);
      playerGroup.add(headEdges);

      const capGeo = new THREE.BoxGeometry(s * 0.5, s * 0.5, s * 0.09);
      const cap = new THREE.Mesh(capGeo, mats.playerCap);
      cap.position.set(0, 0, 0.02 + s * 0.945);
      playerGroup.add(cap);

      group.add(playerGroup);
    }
  }
}

export function Board3D({ board, state, shape }: Board3DProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const dataRef = useRef<SceneData | null>(null);
  const previousBoardRef = useRef<Board | null>(null);
  const previousShapeRef = useRef<SphereShape | null>(null);
  const [webglError, setWebglError] = useState(false);

  // 场景、渲染器、控制器：只初始化一次
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;
    let data: SceneData;
    try {
      data = createSceneData(container);
    } catch {
      setWebglError(true);
      return;
    }
    dataRef.current = data;
    setWebglError(false);

    const updateSize = () => {
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      data.renderer.setSize(w, h, false);
      data.camera.aspect = w / h;
      data.camera.updateProjectionMatrix();
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(container);

    let raf = 0;
    const render = () => {
      raf = requestAnimationFrame(render);
      data.controls.update();
      data.renderer.render(data.scene, data.camera);
    };
    render();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      disposeGeometry(data.contentGroup);
      const mats = data.materials;
      Object.values(mats).forEach((m) => m.dispose());
      data.controls.dispose();
      data.renderer.dispose();
      if (data.renderer.domElement.parentElement === container) {
        container.removeChild(data.renderer.domElement);
      }
      dataRef.current = null;
      previousBoardRef.current = null;
      previousShapeRef.current = null;
    };
  }, []);

  // 重建内容；只有在棋盘或 3D 形状变化时才重置相机
  useEffect(() => {
    const data = dataRef.current;
    if (!data) return;
    buildContent(data, board, state, shape);
    const viewChanged = previousBoardRef.current !== board || previousShapeRef.current !== shape;
    previousBoardRef.current = board;
    previousShapeRef.current = shape;
    if (viewChanged) {
      const box = new THREE.Box3().setFromObject(data.contentGroup);
      const sphere = box.getBoundingSphere(new THREE.Sphere());
      const radius = Math.max(0.8, sphere.radius);
      data.radius = radius;
      data.controls.target.copy(sphere.center);
      data.camera.position.copy(sphere.center).addScaledVector(
        viewDirection(board),
        fitDistance(radius, data.camera),
      );
      data.controls.minDistance = radius * 0.85;
      data.controls.maxDistance = radius * 8;
      data.camera.near = Math.max(0.02, radius / 80);
      data.camera.far = radius * 20 + 50;
      data.camera.updateProjectionMatrix();
      data.controls.update();
    }
    // state 变化（撤销/重做/重开）只重建内容，不重置玩家已经调整的视角。
  }, [board, shape, state]);

  if (webglError) {
    return (
      <div className="board-3d-viewport board-3d-error">
        <p>当前浏览器无法显示 3D 预览。</p>
        <p className="muted">请切换回 2D 继续游戏。</p>
      </div>
    );
  }

  return <div className="board-3d-viewport" ref={mountRef} />;
}
