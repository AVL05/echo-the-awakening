// Layout for the Laboratory's surface detail. Pure like decor.ts, so tests can check bounds and collisions.
import type { BoxInstance } from './Industrial';
import { HALF_PI, PAINT, seeded, STRIPS, type Decal } from './decor';
import { LAB_PROPS } from '../game/world';

const SIDES = [-1, 1] as const;
/** Inner wall faces, panel faces, ceiling underside, entrance and gate wall faces, and the middle of the room, in metres. */
export const LAB = { wall: 8.75, panelFace: 8.61, ceiling: 6.575, front: -17.3, gate: -36.7, middle: -27, length: 19.4 } as const;
const END_WALL = { center: 5.275, width: 6.65 } as const;

/** Safety skirting along the side walls and a dashed walkway outline around the culture bench. */
export function labStripDecals(): Decal[] {
  const outline = (x: number, z: number, long: number, turn: number): Decal => ({ position: [x, 0.012, z], rotation: [-HALF_PI, 0, turn], size: [long, 0.1], uv: STRIPS.dash, repeat: long });
  return [
    ...SIDES.map<Decal>(side => ({ position: [side * (LAB.wall - 0.01), 0.17, LAB.middle], rotation: [0, -side * HALF_PI, 0], size: [LAB.length, 0.3], uv: STRIPS.hazard, repeat: LAB.length / 0.6 })),
    outline(0, LAB.middle - 3.2, 7, 0), outline(0, LAB.middle + 3.2, 7, 0), outline(-3.5, LAB.middle, 6.4, HALF_PI), outline(3.5, LAB.middle, 6.4, HALF_PI),
  ];
}

/** Contact shading where walls meet the floor and ceiling, and around the two end walls. */
export function labOcclusionDecals(): Decal[] {
  const ceilingEdge = LAB.ceiling - 0.7;
  return [
    ...SIDES.flatMap<Decal>(side => [
      { position: [side * (LAB.wall - 0.012), 1.02, LAB.middle], rotation: [0, -side * HALF_PI, 0], size: [LAB.length, 1.4] },
      { position: [side * (LAB.wall - 0.012), ceilingEdge, LAB.middle], rotation: [0, -side * HALF_PI, 0], size: [LAB.length, 1.4], flipV: true },
      { position: [side * END_WALL.center, 1.02, LAB.gate + 0.004], rotation: [0, 0, 0], size: [END_WALL.width, 1.4] },
      { position: [side * END_WALL.center, ceilingEdge, LAB.gate + 0.004], rotation: [0, 0, 0], size: [END_WALL.width, 1.4], flipV: true },
      { position: [side * END_WALL.center, 1.02, LAB.front - 0.004], rotation: [0, Math.PI, 0], size: [END_WALL.width, 1.4] },
      { position: [side * END_WALL.center, ceilingEdge, LAB.front - 0.004], rotation: [0, Math.PI, 0], size: [END_WALL.width, 1.4], flipV: true },
    ]),
  ];
}

/** Floor number, stains and streaks on the wall panels, from the shared paint atlas. */
export function labPaintDecals(): Decal[] {
  const random = seeded(11);
  const decals: Decal[] = [{ position: [2.7, 0.013, -21.2], rotation: [-HALF_PI, 0, -0.05], size: [2.2, 2.2], uv: PAINT.number }];
  for (let placed = 0, tries = 0; placed < 7 && tries < 80; tries++) {
    const x = (random() - 0.5) * 12, z = -36 + random() * 18;
    if (Math.abs(x) < 4.2 && z > -31.4 && z < -22.6) continue;
    const size = 1.2 + random() * 1.3;
    decals.push({ position: [x, 0.012, z], rotation: [-HALF_PI, 0, random() * 6.28], size: [size, size * (0.7 + random() * 0.4)], uv: PAINT.stain });
    placed++;
  }
  for (const side of SIDES) for (let i = 0; i < 6; i++) {
    decals.push({ position: [side * (LAB.panelFace - 0.008), 2.5 + (random() - 0.5) * 0.6, -35.5 + i * 3.4 + (random() - 0.5) * 1.6], rotation: [0, -side * HALF_PI, 0], size: [0.45 + random() * 0.5, 1.6 + random() * 1.2], uv: PAINT.streak });
  }
  return decals;
}

/** Wide glow bands over the backlit gaps between the wall panel rows. */
export function labWashDecals(): Decal[] {
  return SIDES.flatMap(side => [1.8, 3.2].map<Decal>(y => ({ position: [side * (LAB.panelFace - 0.012), y, LAB.middle], rotation: [0, -side * HALF_PI, 0], size: [LAB.length, 1.3] })));
}

/** Bioluminescent halos behind the three culture tanks. */
export function labTankGlowDecals(): Decal[] {
  return [-1.25, 0, 1.25].map<Decal>(x => ({ position: [x, 2.1, LAB.middle + 0.55], rotation: [0, 0, 0], size: [1.7, 2.1] }));
}

/** Backlight strips in the gaps between panel rows, and rails above and below the panel field. */
export function labWallLights(): { strips: BoxInstance[]; rails: BoxInstance[] } {
  return {
    strips: SIDES.flatMap(side => [1.8, 3.2].map<BoxInstance>(y => ({ position: [side * 8.64, y, LAB.middle], size: [0.04, 0.05, LAB.length - 0.4] }))),
    rails: SIDES.flatMap(side => [0.42, 4.58].map<BoxInstance>(y => ({ position: [side * 8.6, y, LAB.middle], size: [0.07, 0.08, LAB.length - 0.2] }))),
  };
}

/** Screens and status LEDs on the equipment stacks along the side walls (same grid as the stacks in StoryRooms). */
export function labEquipmentDetail(): { screens: BoxInstance[]; leds: BoxInstance[] } {
  const stacks = SIDES.flatMap(side => Array.from({ length: 12 }, (_, i) => ({ side, y: 0.5 + Math.floor(i / 4) * 0.7, z: -23 - (i % 4) * 2 })));
  return {
    screens: stacks.map(({ side, y, z }) => ({ position: [side * 7.39, y + 0.06, z], size: [0.02, 0.14, 0.46] })),
    leds: stacks.flatMap(({ side, y, z }) => [-0.5, -0.4, -0.3].map<BoxInstance>(dz => ({ position: [side * 7.39, y - 0.17, z + dz], size: [0.02, 0.04, 0.04] }))),
  };
}

/** Ducts, hangers and pipe flanges under the ceiling. */
export function labCeiling(): { ducts: BoxInstance[]; hangers: BoxInstance[]; flanges: BoxInstance[] } {
  const ducts = SIDES.map<BoxInstance>(side => ({ position: [side * 3.6, 6.15, LAB.middle], size: [0.85, 0.5, LAB.length - 0.4] }));
  const hangers: BoxInstance[] = [], flanges: BoxInstance[] = [];
  for (const side of SIDES) for (let k = 0; k < 6; k++) {
    const z = -35 + k * 3.4;
    hangers.push({ position: [side * 3.6, (6.4 + LAB.ceiling) / 2, z], size: [0.08, LAB.ceiling - 6.4, 0.2] });
    flanges.push({ position: [side * 3.6, 6.15, z + 0.9], size: [0.52, 0.06, 0.52], rotation: [HALF_PI, 0, 0] });
  }
  return { ducts, hangers, flanges };
}

/** Thin feed lines from the tank lids up to the beam above the bench. */
export function labTubes(): BoxInstance[] {
  return [-1.25, 0, 1.25].map<BoxInstance>(x => ({ position: [x, 3.55, LAB.middle], size: [0.03, 1.3, 0.03] }));
}

/** Gas cylinders against the gate wall; the footprint blocks movement in world.ts. */
export function labCylinders(): { bodies: BoxInstance[]; caps: BoxInstance[] } {
  const spots: [number, number][] = [[-7.9, -35.6], [-7.45, -35.1], [-7.45, -35.95]];
  return {
    bodies: spots.map(([x, z]) => ({ position: [x, 0.75, z], size: [0.22, 1.5, 0.22] })),
    caps: spots.map(([x, z]) => ({ position: [x, 1.52, z], size: [0.1, 0.1, 0.1] })),
  };
}

export function labFootprints() { return [LAB_PROPS.cylinders]; }
