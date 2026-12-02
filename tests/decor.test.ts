import { describe, expect, it } from 'vitest';
import { INITIAL } from '../src/game/progress';
import { canMove, HALL_PROPS } from '../src/game/world';
import {
  decalGeometry, doorBeacons, doorGlowDecals, haloDecals, HALL, junctionBoxes, occlusionDecals, paintDecals, PAINT, pipeFittings,
  poolDecals, stacks, stripDecals, wallFrames, type Decal,
} from '../src/scene/decor';

const decals: Record<string, Decal[]> = {
  strips: stripDecals(), occlusion: occlusionDecals(), paint: paintDecals(), pools: poolDecals(), halos: haloDecals(), doorGlow: doorGlowDecals(),
};
const half = (decal: Decal) => Math.max(...decal.size) / 2;

describe('Containment surface detail', () => {
  it('keeps every decal inside the hall', () => {
    for (const [name, list] of Object.entries(decals)) for (const decal of list) {
      const [x, y, z] = decal.position;
      expect(Math.abs(x), name).toBeLessThanOrEqual(HALL.wall);
      expect(y, name).toBeGreaterThan(0); expect(y, name).toBeLessThan(HALL.ceiling);
      expect(z, name).toBeGreaterThanOrEqual(HALL.front - 0.05); expect(z, name).toBeLessThanOrEqual(HALL.back);
    }
  });
  it('lays floor paint down without reaching the walls or covering the reactor and terminal', () => {
    const floor = decals.paint.filter(decal => decal.rotation[0] !== 0 && decal.position[1] < 0.05);
    expect(floor.length).toBeGreaterThanOrEqual(10);
    for (const decal of floor) {
      const [x, , z] = decal.position;
      expect(Math.abs(x) + half(decal)).toBeLessThanOrEqual(HALL.wall);
      if (decal.uv === PAINT.stain) {
        expect(Math.abs(x) < 3.6 && z > -3.4 && z < 4, 'reactor pedestal').toBe(false);
        expect(Math.abs(x) < 1.9 && z > -5.6 && z < -3.4, 'terminal').toBe(false);
      }
    }
  });
  it('is deterministic and merges each list into one quad per decal', () => {
    expect(paintDecals()).toEqual(paintDecals());
    for (const [name, list] of Object.entries(decals)) expect(decalGeometry(list).getAttribute('position').count, name).toBe(list.length * 4);
    expect(decalGeometry([]).getAttribute('position')).toBeUndefined();
  });
  it('keeps atlas decals inside their cell', () => {
    const uv = decalGeometry(decals.paint).getAttribute('uv');
    for (let i = 0; i < uv.count; i++) { expect(uv.getX(i)).toBeGreaterThanOrEqual(0); expect(uv.getX(i)).toBeLessThanOrEqual(1); expect(uv.getY(i)).toBeGreaterThanOrEqual(0); expect(uv.getY(i)).toBeLessThanOrEqual(1); }
  });
  it('bounds the instanced detail', () => {
    expect(wallFrames()).toHaveLength(64);
    expect(junctionBoxes().boxes).toHaveLength(12);
    const { flanges, hangers } = pipeFittings();
    expect(flanges.length).toBe(hangers.length);
    expect(flanges.length).toBeGreaterThan(20); expect(flanges.length).toBeLessThanOrEqual(48);
    expect(doorBeacons().lamps).toHaveLength(2);
    for (const item of [...wallFrames(), ...junctionBoxes().boxes, ...flanges, ...hangers]) {
      expect(Math.abs(item.position[0])).toBeLessThanOrEqual(HALL.wall); expect(item.position[1]).toBeLessThan(HALL.ceiling + 0.01);
    }
  });
});

describe('cargo stacks', () => {
  const { crates, drums } = stacks();
  const within = (box: readonly number[], x: number, z: number, reachX: number, reachZ: number) =>
    x - reachX >= box[0] && x + reachX <= box[1] && z - reachZ >= box[2] && z + reachZ <= box[3];
  it('sit inside the footprints that block movement', () => {
    for (const crate of crates) {
      const [x, , z] = crate.position, yaw = crate.rotation?.[1] ?? 0, reach = crate.size[0] / 2 * (Math.cos(yaw) + Math.abs(Math.sin(yaw)));
      expect(within(HALL_PROPS.crates, x, z, reach, reach), `crate at ${x},${z}`).toBe(true);
      expect(canMove(x, z, INITIAL)).toBe(false);
    }
    for (const drum of drums) {
      const [x, , z] = drum.position;
      expect(within(HALL_PROPS.barrels, x, z, drum.size[0], drum.size[0]), `drum at ${x},${z}`).toBe(true);
      expect(canMove(x, z, INITIAL)).toBe(false);
    }
  });
  it('leave the working areas of the hall reachable', () => {
    for (const [x, z] of [[0, 10], [-4.2, 1.5], [5.8, 0], [0, -3.2], [0, -10], [-5.5, 4], [6, 4.6], [-6.4, -5.2], [6.7, 5.2]]) expect(canMove(x, z, INITIAL), `${x},${z}`).toBe(true);
  });
});
