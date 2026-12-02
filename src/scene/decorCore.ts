import { CanvasTexture, SRGBColorSpace } from 'three';
import { CORE_PROPS } from '../game/world';
import { decalGeometry, PAINT, type Decal } from './decor';
import type { BoxInstance } from './Industrial';

const HALF_PI = Math.PI / 2;
const SIDES = [-1, 1] as const;
export const CORE = { wall: 8.75, panelFace: 8.61, ceiling: 9.075, entry: -41.65, gate: -61, middle: -51, column: -49 } as const;
const LENGTH = CORE.entry - CORE.gate;
const MIDPOINT = (CORE.entry + CORE.gate) / 2;
const PANEL_COLUMNS = Array.from({ length: 10 }, (_, i) => CORE.middle - 8.8 + i * 1.9);
const FIXTURES = Array.from({ length: 6 }, (_, i) => CORE.middle - 5.25 + i * 2.1);
const floor = (x: number, z: number, size: Decal['size'], uv?: Decal['uv'], yaw = 0): Decal =>
  ({ position: [x, 0.008, z], rotation: [-HALF_PI, 0, yaw], size, uv });
const wall = (side: number, x: number, y: number, z: number, size: Decal['size']): Decal =>
  ({ position: [side * x, y, z], rotation: [0, -side * HALF_PI, 0], size });

export function coreContactDecals(): Decal[] {
  return SIDES.flatMap(side => [
    wall(side, CORE.wall - 0.012, 0.58, MIDPOINT, [LENGTH, 1.2]),
    { ...wall(side, CORE.wall - 0.012, CORE.ceiling - 0.6, MIDPOINT, [LENGTH, 1.2]), flipV: true },
    floor(side * (CORE.wall - 0.6), MIDPOINT, [LENGTH, 1.2], undefined, side * HALF_PI),
    { position: [side * 5.275, 0.58, -60.69], rotation: [0, 0, 0], size: [6.65, 1.2] },
  ]);
}

export function coreWearDecals(): Decal[] {
  return [
    ...SIDES.flatMap(side => PANEL_COLUMNS.map((z, i) => {
      const decal = wall(side, CORE.panelFace - 0.006, 1.1 + (i % 3) * 1.4, z + (i % 2 ? 0.36 : -0.29), [0.62, 1.17]);
      return { ...decal, uv: PAINT.streak };
    })),
    ...([[4.6, -45.3], [-5.7, -43.5], [-6.9, -49.6], [6.1, -51.9], [-4.7, -54.4], [2.4, -57.6]] as const)
      .map(([x, z], i) => floor(x, z, [1.5 + i % 3 * 0.3, 1.25], PAINT.stain, i * 1.38)),
  ];
}

const RINGS = [0, 0.25, 1, 1] as const;
const LANE = [0, 0, 1, 0.25] as const;
export function coreMarkingDecals(): Decal[] {
  return [
    floor(0, CORE.column, [8.4, 8.4], RINGS),
    ...SIDES.flatMap(side => Array.from({ length: 11 }, (_, i) =>
      floor(side * 4.1, -59.2 + i * 1.55, [0.29, 1.15], LANE))),
  ];
}

export function coreMarkingTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.strokeStyle = ctx.fillStyle = '#cfae74';
  ctx.globalAlpha = 0.62;
  ctx.lineWidth = 2.2;
  ctx.save();
  ctx.translate(256, 192);
  ctx.scale(1, 0.75);
  for (const [radius, dash] of [[222, [40, 8, 4, 8]], [196, [5, 6]]] as const) {
    ctx.setLineDash([...dash]);
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.lineWidth = 3;
  for (let i = 0; i < 16; i++) {
    ctx.rotate(Math.PI / 8);
    ctx.beginPath();
    ctx.moveTo(222, 0);
    ctx.lineTo(239, 0);
    ctx.stroke();
  }
  ctx.restore();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 22px Bahnschrift, sans-serif';
  ctx.fillText('MNEMOSYNE / 17', 256, 337);
  ctx.save();
  ctx.translate(256, 47);
  ctx.rotate(Math.PI);
  ctx.fillText('MNEMOSYNE / 17', 0, 0);
  ctx.restore();
  ctx.fillRect(202, 414, 108, 68);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

export function coreWallRelief(): BoxInstance[] {
  return SIDES.flatMap(side => [
    ...[0.46, 1.8, 3.2, 4.55].map<BoxInstance>(y => ({ position: [side * 8.56, y, MIDPOINT], size: [0.09, 0.055, LENGTH - 0.42] })),
    ...PANEL_COLUMNS.map<BoxInstance>(z => ({ position: [side * 8.56, 2.5, z + 0.85], size: [0.09, 4.08, 0.06] })),
  ]);
}

export function coreJunctions(): { boxes: BoxInstance[]; leds: BoxInstance[] } {
  return {
    boxes: CORE_PROPS.junctions.map(([left, right, back, front]) => {
      const ledDepth = 0.018;
      return {
        position: [(left + right + Math.sign(left) * ledDepth) / 2, 1.37, (back + front) / 2],
        size: [right - left - ledDepth, 0.45, front - back],
      };
    }),
    leds: CORE_PROPS.junctions.map(([left, right, back, front]) => ({
      position: [left > 0 ? left + 0.009 : right - 0.009, 1.48, (back + front) / 2], size: [0.018, 0.045, 0.09],
    })),
  };
}

export function coreDucts(): BoxInstance[] {
  return SIDES.flatMap(side => {
    const x = side * 6.45;
    return [
      { position: [x, 8.38, MIDPOINT], size: [0.48, 0.28, LENGTH - 0.7] },
      ...FIXTURES.map<BoxInstance>(z => ({ position: [x, 8.38, z], size: [0.57, 0.36, 0.13] })),
      ...FIXTURES.map<BoxInstance>(z => ({ position: [x, 8.8, z], size: [0.09, 0.55, 0.13] })),
    ];
  });
}

export function coreFixtureGlow(): Decal[] {
  return SIDES.flatMap(side => [
    ...FIXTURES.map(z => floor(side * 5, z, [3.7, 3.5])),
    ...PANEL_COLUMNS.map(z => wall(side, 8.588, 0.5, z,
      [Math.min(3.25, 2 * (z - CORE.gate), 2 * (CORE.entry - z)), 0.8])),
    ...FIXTURES.map<Decal>(z => ({
      position: [side * 5, 7.962, z], rotation: [HALF_PI, 0, 0], size: [1.28, 2.35],
    })),
  ]);
}

export function coreMemoryGlow(frames: readonly Pick<BoxInstance, 'position' | 'rotation'>[]): Decal[] {
  return frames.flatMap(({ position, rotation }) => [0, HALF_PI].map<Decal>(turn => ({
    position, rotation: [0, (rotation?.[1] ?? 0) + turn, 0], size: [0.68, 5.45],
  })));
}

/** Crossed tapered planes keep the shaft in one draw and feather its silhouette from every angle. */
export function coreShaftGeometry() {
  const geometry = decalGeometry(Array.from({ length: 4 }, (_, i) => ({
    position: [0, 3.78, CORE.column], rotation: [0, i * Math.PI / 4, 0], size: [6.4, 6.6],
  })));
  const vertices = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < vertices.count; i++) {
    const taper = 1 - 0.25 * uv.getY(i);
    vertices.setXYZ(i, vertices.getX(i) * taper, vertices.getY(i), CORE.column + (vertices.getZ(i) - CORE.column) * taper);
  }
  return geometry;
}

export function coreShaftMask() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const edges = ctx.createLinearGradient(0, 0, canvas.width, 0);
  edges.addColorStop(0, '#000');
  edges.addColorStop(0.18, '#333');
  edges.addColorStop(0.5, '#fff');
  edges.addColorStop(0.82, '#333');
  edges.addColorStop(1, '#000');
  ctx.fillStyle = edges;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const height = ctx.createLinearGradient(0, 0, 0, canvas.height);
  height.addColorStop(0, '#0000');
  height.addColorStop(0.4, '#0007');
  height.addColorStop(1, '#000');
  ctx.fillStyle = height;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return new CanvasTexture(canvas);
}
