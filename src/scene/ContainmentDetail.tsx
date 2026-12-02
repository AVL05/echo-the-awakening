import { useEffect, useMemo } from 'react';
import { AdditiveBlending, BackSide, CylinderGeometry, MeshBasicMaterial, MeshStandardMaterial, type Texture } from 'three';
import { useGame } from '../game/store';
import { GRAPHICS } from '../game/graphics';
import { BoxInstances } from './Industrial';
import { bevelBox } from './materials';
import {
  decalGeometry, glowTexture, haloDecals, junctionBoxes, occlusionDecals, occlusionTexture, paintDecals, paintTexture, pipeFittings,
  doorBeacons, doorGlowDecals, poolDecals, shaftMask, stacks, stripDecals, stripTexture, wallFrames,
} from './decor';

const ignore = () => {};
const offset = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 } as const;

/**
 * Surface detail for the Containment hall: painted markings, contact shading, glow and a few props.
 * Everything is merged into a handful of draw calls; the Low profile only gets the baked markings.
 */
export default function ContainmentDetail() {
  const tier = useGame(s => s.tier);
  const effects = useGame(s => s.effects);
  const power = useGame(s => s.progress.power);
  const open = useGame(s => s.progress.door);
  const full = tier !== 'low';
  const shafts = GRAPHICS[tier].beams && effects;
  const assets = useMemo(() => {
    const textures = { strips: stripTexture(), paint: paintTexture(), occlusion: occlusionTexture(), glow: glowTexture(), shaft: shaftMask() };
    const lit = (map: Texture) => new MeshStandardMaterial({ map, transparent: true, depthWrite: false, roughness: 0.85, metalness: 0, ...offset });
    const additive = (color: string, opacity: number) => new MeshBasicMaterial({ map: textures.glow, color, opacity, transparent: true, depthWrite: false, blending: AdditiveBlending, ...offset });
    const materials = {
      strips: lit(textures.strips), paint: lit(textures.paint),
      occlusion: new MeshBasicMaterial({ map: textures.occlusion, transparent: true, depthWrite: false, ...offset }),
      pool: additive('#c9a971', 0.2), halo: additive('#d1a06b', 0.42), door: additive('#d1a06b', 0.5),
      shaft: new MeshBasicMaterial({ color: '#cfbd91', alphaMap: textures.shaft, opacity: 0.075, transparent: true, depthWrite: false, side: BackSide, blending: AdditiveBlending }),
    };
    const geometries = {
      strips: decalGeometry(stripDecals()), paint: decalGeometry(paintDecals()), occlusion: decalGeometry(occlusionDecals()),
      pools: decalGeometry(poolDecals()), halos: decalGeometry(haloDecals()), doorGlow: decalGeometry(doorGlowDecals()),
      shaft: new CylinderGeometry(0.3, 2.4, 7, 32, 1, true), cylinder: new CylinderGeometry(1, 1, 1, 16),
    };
    return { textures, materials, geometries };
  }, []);
  useEffect(() => () => {
    Object.values(assets.textures).forEach(texture => texture.dispose());
    Object.values(assets.materials).forEach(material => material.dispose());
    Object.values(assets.geometries).forEach(geometry => geometry.dispose());
  }, [assets]);
  const layout = useMemo(() => ({ frames: wallFrames(), junctions: junctionBoxes(), fittings: pipeFittings(), stacks: stacks(), beacons: doorBeacons() }), []);
  useEffect(() => { assets.materials.door.color.set(open ? '#a0dfcc' : '#d1a06b'); }, [assets, open]);
  const { materials: m, geometries: g } = assets;
  const status = power ? '#7bdec5' : '#ab754b', lamp = open ? '#a0dfcc' : '#cb8f58';
  return <group>
    <mesh geometry={g.occlusion} material={m.occlusion} renderOrder={1} raycast={ignore} dispose={null} />
    <mesh geometry={g.paint} material={m.paint} renderOrder={2} raycast={ignore} dispose={null} />
    <mesh geometry={g.strips} material={m.strips} renderOrder={3} raycast={ignore} dispose={null} />
    {full && <>
      <mesh geometry={g.pools} material={m.pool} renderOrder={5} raycast={ignore} dispose={null} />
      <mesh geometry={g.halos} material={m.halo} renderOrder={6} raycast={ignore} dispose={null} />
      <mesh geometry={g.doorGlow} material={m.door} renderOrder={7} raycast={ignore} dispose={null} />
      <BoxInstances items={layout.beacons.housings} geometry={g.cylinder} color="#2b3638" metal={0.7} roughness={0.4} raycast={ignore} />
      <BoxInstances items={layout.beacons.lamps} geometry={g.cylinder} color={lamp} glow={lamp} raycast={ignore} />
      <BoxInstances items={layout.frames} color="#7f8c88" metal={0.55} roughness={0.38} raycast={ignore} />
      <BoxInstances items={layout.junctions.boxes} color="#2b3638" metal={0.6} roughness={0.5} raycast={ignore} />
      <BoxInstances items={layout.junctions.leds} color={status} glow={status} raycast={ignore} />
      <BoxInstances items={layout.fittings.flanges} geometry={g.cylinder} color="#6d7a73" metal={0.8} roughness={0.35} raycast={ignore} />
      <BoxInstances items={layout.fittings.hangers} color="#2e3a3c" metal={0.6} roughness={0.55} raycast={ignore} />
      <BoxInstances items={layout.stacks.crates} geometry={bevelBox(1, 1, 1)} color="#3d4a43" metal={0.35} roughness={0.7} shadow />
      <BoxInstances items={layout.stacks.drums} geometry={g.cylinder} color="#4a5a52" metal={0.55} roughness={0.5} shadow />
      <BoxInstances items={layout.stacks.bands} geometry={g.cylinder} color="#a8844f" metal={0.5} roughness={0.55} />
    </>}
    {shafts && [-5, 5].map(x => <mesh key={x} geometry={g.shaft} material={m.shaft} position={[x, 3.75, 2]} raycast={ignore} dispose={null} />)}
  </group>;
}
