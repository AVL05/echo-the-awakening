// Layout and textures for the Containment hall's surface detail. The layout functions are pure so tests can
// check bounds and collisions; only the texture builders touch the DOM.
import { BufferGeometry, CanvasTexture, Euler, Matrix4, PlaneGeometry, Quaternion, RepeatWrapping, SRGBColorSpace, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { BoxInstance } from './Industrial';
import { HALL_PROPS } from '../game/world';

export type V3 = [number, number, number];
export type Decal = { position: V3; rotation: V3; size: [number, number]; uv?: readonly [number, number, number, number]; repeat?: number; flipV?: boolean };

export const HALF_PI = Math.PI / 2;
const SIDES = [-1, 1] as const;
/** Inner wall faces, panel faces, ceiling underside and the end walls of the hall, in metres. */
export const HALL = { wall: 8.75, panelFace: 8.59, ceiling: 7.75, front: -11.65, back: 12.8, bays: [-10, -6, -2, 2, 6, 10] } as const;
const LENGTH = HALL.back - HALL.front, MIDDLE = (HALL.back + HALL.front) / 2;
/** The wall around the exit door: two slabs either side of the 3.9 m opening, facing the player. */
const DOOR_WALL = { z: -11.66, center: 5.275, width: 6.65, panels: [3.5, 6.9] } as const;

/** Cells of the paint atlas as [u0, v0, u1, v1]; v grows upward. */
export const PAINT = { number: [0, 0.5, 0.5, 1], arrow: [0.5, 0.5, 1, 1], streak: [0, 0, 0.5, 0.5], stain: [0.5, 0, 1, 0.5] } as const;
/** Rows of the strip sheet: hazard stripes on top, a dashed lane line below. */
export const STRIPS = { hazard: [0, 0.5, 1, 1], dash: [0, 0, 1, 0.5] } as const;

export function seeded(seed: number) {
  let state = seed >>> 0;
  return () => { state = (state * 1664525 + 1013904223) >>> 0; return state / 4294967296; };
}

export function decalGeometry(decals: readonly Decal[]): BufferGeometry {
  if (!decals.length) return new BufferGeometry();
  const parts = decals.map(decal => {
    const geometry = new PlaneGeometry(decal.size[0], decal.size[1]);
    const uv = geometry.getAttribute('uv');
    const [u0, v0, u1, v1] = decal.uv ?? [0, 0, 1, 1];
    for (let i = 0; i < uv.count; i++) {
      const v = decal.flipV ? 1 - uv.getY(i) : uv.getY(i);
      uv.setXY(i, u0 + uv.getX(i) * (decal.repeat ?? 1) * (u1 - u0), v0 + v * (v1 - v0));
    }
    geometry.applyMatrix4(new Matrix4().compose(new Vector3(...decal.position), new Quaternion().setFromEuler(new Euler(...decal.rotation)), new Vector3(1, 1, 1)));
    return geometry;
  });
  const merged = mergeGeometries(parts, false);
  parts.forEach(part => part.dispose());
  if (!merged) throw new Error('Decal geometry could not be merged.');
  return merged;
}

/** Painted hazard skirting along the side walls and dashed lane lines on the floor. */
export function stripDecals(): Decal[] {
  return SIDES.flatMap<Decal>(side => [
    { position: [side * (HALL.wall - 0.01), 0.17, MIDDLE], rotation: [0, -side * HALF_PI, 0], size: [LENGTH, 0.3], uv: STRIPS.hazard, repeat: LENGTH / 0.6 },
    { position: [side * 5.6, 0.012, 0.4], rotation: [-HALF_PI, 0, HALF_PI], size: [21.2, 0.12], uv: STRIPS.dash, repeat: 21.2 },
    { position: [side * DOOR_WALL.center, 0.17, DOOR_WALL.z], rotation: [0, 0, 0], size: [DOOR_WALL.width, 0.3], uv: STRIPS.hazard, repeat: DOOR_WALL.width / 0.6 },
  ]);
}

/** Dark gradients where walls meet the floor and the ceiling: contact shading that costs no lights. */
export function occlusionDecals(): Decal[] {
  const ceilingEdge = HALL.ceiling - 0.7;
  return [
    ...SIDES.flatMap<Decal>(side => [
      { position: [side * (HALL.wall - 0.012), 1.02, MIDDLE], rotation: [0, -side * HALF_PI, 0], size: [LENGTH, 1.4] },
      { position: [side * (HALL.wall - 0.012), ceilingEdge, MIDDLE], rotation: [0, -side * HALF_PI, 0], size: [LENGTH, 1.4], flipV: true },
    ]),
    { position: [0, 1.02, HALL.back - 0.012], rotation: [0, Math.PI, 0], size: [2 * HALL.wall, 1.4] },
    { position: [0, ceilingEdge, HALL.back - 0.012], rotation: [0, Math.PI, 0], size: [2 * HALL.wall, 1.4], flipV: true },
    ...SIDES.flatMap<Decal>(side => [
      { position: [side * DOOR_WALL.center, 1.02, DOOR_WALL.z + 0.004], rotation: [0, 0, 0], size: [DOOR_WALL.width, 1.4] },
      { position: [side * DOOR_WALL.center, ceilingEdge, DOOR_WALL.z + 0.004], rotation: [0, 0, 0], size: [DOOR_WALL.width, 1.4], flipV: true },
    ]),
  ];
}

/** Stencils, arrows, oil stains and rust streaks, all from one atlas. */
export function paintDecals(): Decal[] {
  const random = seeded(7);
  const decals: Decal[] = [
    { position: [2.6, 0.013, 7.3], rotation: [-HALF_PI, 0, 0.06], size: [2.4, 2.4], uv: PAINT.number },
    ...[-7.3, -8.5, -9.7].map<Decal>(z => ({ position: [0, 0.013, z], rotation: [-HALF_PI, 0, 0], size: [1.5, 1.5], uv: PAINT.arrow })),
  ];
  // Oil stains avoid the reactor pedestal and the terminal.
  for (let placed = 0, tries = 0; placed < 7 && tries < 80; tries++) {
    const x = (random() - 0.5) * 12, z = -9.5 + random() * 19.5;
    if ((Math.abs(x) < 3.6 && z > -3.4 && z < 4) || (Math.abs(x) < 1.9 && z > -5.6 && z < -3.4)) continue;
    const size = 1.3 + random() * 1.4;
    decals.push({ position: [x, 0.012, z], rotation: [-HALF_PI, 0, random() * 6.28], size: [size, size * (0.7 + random() * 0.4)], uv: PAINT.stain });
    placed++;
  }
  for (const side of SIDES) for (const bay of HALL.bays) {
    decals.push({ position: [side * (HALL.panelFace - 0.008), 2.7 + (random() - 0.5) * 0.5, bay + (random() - 0.5) * 2.4], rotation: [0, -side * HALF_PI, 0], size: [0.5 + random() * 0.5, 1.8 + random() * 1.2], uv: PAINT.streak });
  }
  return decals;
}

/** Light pools under the ceiling fixtures. */
export function poolDecals(): Decal[] {
  return SIDES.map<Decal>(side => ({ position: [side * 5, 0.02, 2], rotation: [-HALF_PI, 0, 0], size: [3.8, 7.6] }));
}

/** Halos around the emissive strips on the structural columns. */
export function haloDecals(): Decal[] {
  return SIDES.flatMap(side => [-10, -5, 0, 5, 10].map<Decal>(z => ({ position: [side * 8.25, 3.3, z + 0.42], rotation: [0, 0, 0], size: [1.3, 2.5] })));
}

/** Rails and stiles that frame each wall panel, on the side walls and either side of the exit door. */
export function wallFrames(): BoxInstance[] {
  const sideWalls = SIDES.flatMap(side => HALL.bays.flatMap<BoxInstance>(bay => {
    const x = side * 8.6;
    return [
      { position: [x, 4.325, bay], size: [0.06, 0.07, 3.74] }, { position: [x, 0.675, bay], size: [0.06, 0.07, 3.74] },
      { position: [x, 2.5, bay - 1.86], size: [0.06, 3.7, 0.07] }, { position: [x, 2.5, bay + 1.86], size: [0.06, 3.7, 0.07] },
    ];
  }));
  const doorWall = SIDES.flatMap(side => DOOR_WALL.panels.flatMap<BoxInstance>(centre => {
    const x = side * centre, z = DOOR_WALL.z + 0.03, width = 3.06;
    return [
      { position: [x, 4.3, z], size: [width, 0.07, 0.06] }, { position: [x, 0.75, z], size: [width, 0.07, 0.06] },
      { position: [x - width / 2, 2.52, z], size: [0.07, 3.6, 0.06] }, { position: [x + width / 2, 2.52, z], size: [0.07, 3.6, 0.06] },
    ];
  }));
  return [...sideWalls, ...doorWall];
}

/** Warning beacons above the exit door, as cylinders along z. */
export function doorBeacons(): { housings: BoxInstance[]; lamps: BoxInstance[] } {
  const at = SIDES.map(side => side * 2.9);
  return {
    housings: at.map(x => ({ position: [x, 4.7, DOOR_WALL.z + 0.06], size: [0.26, 0.16, 0.26], rotation: [HALF_PI, 0, 0] })),
    lamps: at.map(x => ({ position: [x, 4.7, DOOR_WALL.z + 0.15], size: [0.17, 0.08, 0.17], rotation: [HALF_PI, 0, 0] })),
  };
}

/** Glow around the beacons and the two light strips of the door frame; coloured by the door state. */
export function doorGlowDecals(): Decal[] {
  return SIDES.flatMap<Decal>(side => [
    { position: [side * 2.9, 4.7, DOOR_WALL.z + 0.22], rotation: [0, 0, 0], size: [1.9, 1.9] },
    { position: [side * 1.78, 2.1, -11.3], rotation: [0, 0, 0], size: [0.95, 4.7] },
  ]);
}

export function junctionBoxes(): { boxes: BoxInstance[]; leds: BoxInstance[] } {
  const spots = SIDES.flatMap(side => HALL.bays.map(bay => ({ side, z: bay + 1.55 })));
  return {
    boxes: spots.map(({ side, z }) => ({ position: [side * 8.52, 0.95, z], size: [0.16, 0.4, 0.3] })),
    leds: spots.map(({ side, z }) => ({ position: [side * 8.43, 1.05, z], size: [0.02, 0.05, 0.05] })),
  };
}

/** Flanges and hangers along the three ceiling pipes on each side, skipping the roof beams. */
export function pipeFittings(): { flanges: BoxInstance[]; hangers: BoxInstance[] } {
  const flanges: BoxInstance[] = [], hangers: BoxInstance[] = [];
  for (const side of SIDES) for (let pipe = 0; pipe < 3; pipe++) {
    const x = side * (6.5 + pipe * 0.45), radius = 0.12 + pipe * 0.04, top = 7 + radius;
    for (let k = 0; k < 8; k++) {
      const z = -11 + k * 3.2;
      const beamGap = ((z + 10) % 5 + 5) % 5;
      if (Math.min(beamGap, 5 - beamGap) < 0.5) continue;
      flanges.push({ position: [x, 7, z], size: [radius * 1.5, 0.1, radius * 1.5], rotation: [HALF_PI, 0, 0] });
      hangers.push({ position: [x, (top + HALL.ceiling) / 2, z], size: [0.07, HALL.ceiling - top, 0.16] });
    }
  }
  return { flanges, hangers };
}

/** Cargo stacks and drums against the side walls; their footprints are the collision boxes in world.ts. */
export function stacks(): { crates: BoxInstance[]; drums: BoxInstance[]; bands: BoxInstance[] } {
  const crates: BoxInstance[] = [
    { position: [-7.85, 0.5, 3.2], size: [1, 1, 1], rotation: [0, 0.1, 0] },
    { position: [-7.85, 0.5, 4.4], size: [1, 1, 1], rotation: [0, -0.08, 0] },
    { position: [-7.9, 1.45, 3.75], size: [0.9, 0.9, 0.9], rotation: [0, 0.25, 0] },
  ];
  const drums: BoxInstance[] = [[7.95, 2.9], [7.35, 3.35], [7.95, 3.9]].map(([x, z]) => ({ position: [x, 0.475, z], size: [0.38, 0.95, 0.38] }));
  const bands = drums.flatMap<BoxInstance>(drum => [0.22, 0.72].map(y => ({ position: [drum.position[0], y, drum.position[2]], size: [0.4, 0.07, 0.4] })));
  return { crates, drums, bands };
}

/** Everything that blocks movement must sit inside these footprints. */
export function stackFootprints() { return [HALL_PROPS.crates, HALL_PROPS.barrels]; }

function paintCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
  return { canvas, ctx: canvas.getContext('2d')! };
}
function finish(canvas: HTMLCanvasElement, repeatU = false) {
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace; texture.anisotropy = 8;
  if (repeatU) texture.wrapS = RepeatWrapping;
  return texture;
}
function wear(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, random: () => number, amount: number) {
  ctx.save(); ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < amount; i++) { ctx.fillStyle = `rgba(0,0,0,${0.25 + random() * 0.6})`; ctx.fillRect(x + random() * width, y + random() * height, 1 + random() * 6, 1 + random() * 3); }
  ctx.restore();
}

export function stripTexture(paint = '#b8913d') {
  const { canvas, ctx } = paintCanvas(512, 256), random = seeded(21);
  ctx.fillStyle = '#1a1d1c'; ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = paint;
  for (let x = -128; x < 640; x += 128) { ctx.beginPath(); ctx.moveTo(x, 128); ctx.lineTo(x + 64, 128); ctx.lineTo(x + 192, 0); ctx.lineTo(x + 128, 0); ctx.fill(); }
  wear(ctx, 0, 0, 512, 128, random, 260);
  ctx.fillStyle = paint; ctx.fillRect(0, 150, 300, 56);
  wear(ctx, 0, 150, 300, 56, random, 120);
  return finish(canvas, true);
}

export function paintTexture(number = '07') {
  const { canvas, ctx } = paintCanvas(1024, 1024), random = seeded(33);
  const paint = '#cfae74';
  ctx.fillStyle = paint; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '700 400px Bahnschrift, "Arial Narrow", sans-serif';
  ctx.fillText(number, 256, 270); wear(ctx, 0, 0, 512, 512, random, 700);
  ctx.fillStyle = paint; ctx.beginPath();
  ctx.moveTo(768, 60); ctx.lineTo(940, 300); ctx.lineTo(830, 300); ctx.lineTo(768, 210); ctx.lineTo(706, 300); ctx.lineTo(596, 300); ctx.fill();
  ctx.beginPath(); ctx.moveTo(768, 250); ctx.lineTo(940, 490); ctx.lineTo(830, 490); ctx.lineTo(768, 400); ctx.lineTo(706, 490); ctx.lineTo(596, 490); ctx.fill();
  wear(ctx, 512, 0, 512, 512, random, 600);
  for (let i = 0; i < 9; i++) {
    const x = 30 + random() * 450, width = 6 + random() * 34, fade = ctx.createLinearGradient(0, 512, 0, 1024);
    fade.addColorStop(0, `rgba(12,17,18,${0.12 + random() * 0.2})`); fade.addColorStop(1, 'rgba(12,17,18,0)');
    ctx.fillStyle = fade; ctx.fillRect(x, 512, width, 512);
  }
  for (const [x, y, r, alpha] of [[768, 768, 230, 0.55], [700, 740, 130, 0.35], [840, 820, 110, 0.35]] as const) {
    const blob = ctx.createRadialGradient(x, y, 0, x, y, r); blob.addColorStop(0, `rgba(4,8,9,${alpha})`); blob.addColorStop(0.7, `rgba(4,8,9,${alpha * 0.4})`); blob.addColorStop(1, 'rgba(4,8,9,0)');
    ctx.fillStyle = blob; ctx.fillRect(512, 512, 512, 512);
  }
  return finish(canvas);
}

/** Black with a vertical alpha ramp: opaque at the bottom, clear at the top. */
export function occlusionTexture() {
  const { canvas, ctx } = paintCanvas(4, 256), ramp = ctx.createLinearGradient(0, 0, 0, 256);
  ramp.addColorStop(0, 'rgba(0,0,0,0)'); ramp.addColorStop(1, 'rgba(0,0,0,0.6)');
  ctx.fillStyle = ramp; ctx.fillRect(0, 0, 4, 256);
  return finish(canvas);
}

export function glowTexture() {
  const { canvas, ctx } = paintCanvas(128, 128), glow = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  glow.addColorStop(0, '#ffffff'); glow.addColorStop(0.25, '#ffffffb0'); glow.addColorStop(0.6, '#ffffff30'); glow.addColorStop(1, '#ffffff00');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, 128, 128);
  return finish(canvas);
}

/** Bright at the top, clear at the bottom: alpha map for light shafts. */
export function shaftMask() {
  const { canvas, ctx } = paintCanvas(4, 128), ramp = ctx.createLinearGradient(0, 0, 0, 128);
  ramp.addColorStop(0, '#ffffff'); ramp.addColorStop(1, '#000000');
  ctx.fillStyle = ramp; ctx.fillRect(0, 0, 4, 128);
  return finish(canvas);
}
