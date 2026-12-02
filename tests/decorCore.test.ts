import { describe, expect, it } from 'vitest';
import { INITIAL } from '../src/game/progress';
import { canMove, CORE_PROPS } from '../src/game/world';
import { decalGeometry } from '../src/scene/decor';
import {
  CORE, coreContactDecals, coreDucts, coreFixtureGlow, coreJunctions, coreMarkingDecals, coreMemoryGlow, coreWallRelief,
  coreWearDecals,
} from '../src/scene/decorCore';

const unlocked = {
  ...INITIAL, door: true,
  story: { ...INITIAL.story, labSolved: true, escape: { ...INITIAL.story.escape, opticsSolved: true } },
};

describe('Memory Core surface detail', () => {
  it('batches the stationary decals and keeps their geometry inside the room', () => {
    for (const decals of [coreContactDecals(), coreWearDecals(), coreMarkingDecals(), coreFixtureGlow()]) {
      const geometry = decalGeometry(decals);
      geometry.computeBoundingBox();
      const { min, max } = geometry.boundingBox!;
      expect(geometry.index?.count).toBe(decals.length * 6);
      expect(min.x).toBeGreaterThanOrEqual(-CORE.wall - 0.001);
      expect(max.x).toBeLessThanOrEqual(CORE.wall + 0.001);
      expect(min.y).toBeGreaterThanOrEqual(-0.025);
      expect(max.y).toBeLessThanOrEqual(CORE.ceiling + 0.001);
      expect(min.z).toBeGreaterThanOrEqual(CORE.gate - 0.001);
      expect(max.z).toBeLessThanOrEqual(CORE.entry + 0.001);
      geometry.dispose();
    }
    expect(coreWearDecals()).toEqual(coreWearDecals());
  });

  it('centres two crossed halo quads on every memory frame', () => {
    const frames = Array.from({ length: 17 }, (_, i) => ({
      position: [Math.cos(i) * 1.8, 4.1, CORE.column + Math.sin(i) * 1.8] as [number, number, number],
    }));
    const halos = coreMemoryGlow(frames);
    expect(halos).toHaveLength(34);
    frames.forEach(({ position }, index) => {
      const [first, second] = halos.slice(index * 2, index * 2 + 2);
      expect(first.position).toEqual(position);
      expect(second.position).toEqual(position);
      expect(second.rotation[1] - first.rotation[1]).toBeCloseTo(Math.PI / 2);
    });
  });

  it('matches solid junctions to collision footprints and keeps rails and ducts out of the walkable volume', () => {
    const { boxes, leds } = coreJunctions();
    expect(boxes).toHaveLength(CORE_PROPS.junctions.length);
    expect(leds).toHaveLength(boxes.length);
    CORE_PROPS.junctions.forEach(([left, right, back, front], index) => {
      for (const { position: [x, , z], size: [width, , depth] } of [boxes[index], leds[index]]) {
        expect(x - width / 2).toBeGreaterThanOrEqual(left - 0.0001);
        expect(x + width / 2).toBeLessThanOrEqual(right + 0.0001);
        expect(z - depth / 2).toBeGreaterThanOrEqual(back - 0.0001);
        expect(z + depth / 2).toBeLessThanOrEqual(front + 0.0001);
      }
      const x = Math.sign(left) * 8.1;
      const z = (back + front) / 2;
      expect(canMove(x, z, unlocked)).toBe(false);
      expect(canMove(x, z + 0.75, unlocked)).toBe(true);
    });
    for (const { position, size } of coreWallRelief()) expect(Math.abs(position[0]) - size[0] / 2).toBeGreaterThan(8.4);
    for (const { position, size } of coreDucts()) expect(position[1] - size[1] / 2).toBeGreaterThan(7.5);
  });

  it.each(['none', 'preserve', 'erase'] as const)('leaves connected approaches to every interaction with protocol %s', protocol => {
    const progress = { ...unlocked, story: { ...unlocked.story, protocol } };
    const reachable = new Set<string>();
    const queue = [[0, -42]];
    for (let i = 0; i < queue.length; i++) {
      const [x, z] = queue[i], key = `${x},${z}`;
      if (reachable.has(key) || z > -41.75 || z < -61.5 || !canMove(x, z, progress)) continue;
      reachable.add(key);
      queue.push([x + 0.25, z], [x - 0.25, z], [x, z + 0.25], [x, z - 0.25]);
    }
    const approaches = [
      { target: [0, -44.5], from: [0, -43.25] },
      { target: [-2.3, -44.5], from: [-2.25, -43.5] },
      { target: [-6, -47], from: [-6, -46] },
      { target: [6, -55.8], from: [6, -54.75] },
      { target: [4.8, -58], from: [4.75, -57] },
      { target: [0, -61], from: [0, -59.75] },
    ];
    for (const { target: [x, z], from: [ax, az] } of approaches) {
      expect(Math.hypot(ax - x, az - z)).toBeLessThan(1.5);
      expect(reachable.has(`${ax},${az}`), `approach to (${x}, ${z})`).toBe(true);
    }
    expect(reachable.has('0,-61')).toBe(protocol !== 'none');
  });
});
