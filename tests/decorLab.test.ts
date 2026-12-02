import { describe, expect, it } from 'vitest';
import { INITIAL } from '../src/game/progress';

const unlocked = { ...INITIAL, door: true };
import { canMove, LAB_PROPS } from '../src/game/world';
import { decalGeometry, PAINT, type Decal } from '../src/scene/decor';
import {
  LAB, labCeiling, labCylinders, labEquipmentDetail, labOcclusionDecals, labPaintDecals, labStripDecals, labTankGlowDecals, labTubes, labWallLights, labWashDecals,
} from '../src/scene/decorLab';

const decals: Record<string, Decal[]> = {
  strips: labStripDecals(), occlusion: labOcclusionDecals(), paint: labPaintDecals(), wash: labWashDecals(), tanks: labTankGlowDecals(),
};

describe('Laboratory surface detail', () => {
  it('keeps every decal inside the room', () => {
    for (const [name, list] of Object.entries(decals)) for (const decal of list) {
      const [x, y, z] = decal.position;
      expect(Math.abs(x), name).toBeLessThanOrEqual(LAB.wall);
      expect(y, name).toBeGreaterThan(0); expect(y, name).toBeLessThan(LAB.ceiling);
      expect(z, name).toBeGreaterThanOrEqual(LAB.gate - 0.05); expect(z, name).toBeLessThanOrEqual(LAB.front + 0.05);
    }
  });
  it('keeps floor stains away from the culture bench and the walls', () => {
    const stains = decals.paint.filter(decal => decal.uv === PAINT.stain);
    expect(stains.length).toBeGreaterThanOrEqual(5);
    for (const { position: [x, , z], size } of stains) {
      expect(Math.abs(x) < 4.2 && z > -31.4 && z < -22.6, 'bench').toBe(false);
      expect(Math.abs(x) + Math.max(...size) / 2).toBeLessThanOrEqual(LAB.wall + 1.5);
    }
  });
  it('is deterministic and merges each list into one quad per decal', () => {
    expect(labPaintDecals()).toEqual(labPaintDecals());
    for (const [name, list] of Object.entries(decals)) expect(decalGeometry(list).getAttribute('position').count, name).toBe(list.length * 4);
  });
  it('bounds the instanced detail and keeps it inside the room', () => {
    const lights = labWallLights(), equipment = labEquipmentDetail(), ceiling = labCeiling();
    expect(lights.strips).toHaveLength(4); expect(lights.rails).toHaveLength(4);
    expect(equipment.screens).toHaveLength(24); expect(equipment.leds).toHaveLength(72);
    expect(ceiling.hangers.length).toBe(ceiling.flanges.length);
    expect(labTubes()).toHaveLength(3);
    for (const item of [...lights.strips, ...lights.rails, ...equipment.screens, ...ceiling.ducts, ...ceiling.hangers]) {
      expect(Math.abs(item.position[0])).toBeLessThanOrEqual(LAB.wall);
      expect(item.position[1]).toBeLessThanOrEqual(LAB.ceiling + 0.01);
      expect(item.position[2]).toBeGreaterThanOrEqual(LAB.gate); expect(item.position[2]).toBeLessThanOrEqual(LAB.front);
    }
  });
});

describe('gas cylinders', () => {
  it('sit inside the footprint that blocks movement', () => {
    const [x1, x2, z1, z2] = LAB_PROPS.cylinders;
    for (const { position: [x, , z], size } of labCylinders().bodies) {
      expect(x - size[0]).toBeGreaterThanOrEqual(x1); expect(x + size[0]).toBeLessThanOrEqual(x2);
      expect(z - size[2]).toBeGreaterThanOrEqual(z1); expect(z + size[2]).toBeLessThanOrEqual(z2);
      expect(canMove(x, z, unlocked)).toBe(false);
    }
    for (const [x, z] of [[-5, -35], [-6.5, -35.5], [0, -20], [4.5, -30]]) expect(canMove(x, z, unlocked), `${x},${z}`).toBe(true);
  });
});
