import { useEffect, useMemo } from 'react';
import { AdditiveBlending, DoubleSide, MeshBasicMaterial, MeshStandardMaterial, type Texture } from 'three';
import { GRAPHICS } from '../game/graphics';
import { useGame } from '../game/store';
import { BoxInstances, type BoxInstance } from './Industrial';
import { decalGeometry, glowTexture, occlusionTexture, paintTexture } from './decor';
import {
  coreContactDecals, coreDucts, coreFixtureGlow, coreJunctions, coreMarkingDecals,
  coreMarkingTexture, coreMemoryGlow, coreShaftGeometry, coreShaftMask, coreWallRelief, coreWearDecals,
} from './decorCore';

const ignore = () => {};
const offset = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 } as const;

export default function CoreDetail({ frames }: { frames: readonly BoxInstance[] }) {
  const tier = useGame(s => s.tier);
  const effects = useGame(s => s.effects);
  const protocol = useGame(s => s.progress.story.protocol);
  const active = protocol !== 'erase';
  const warm = protocol === 'preserve';
  const assets = useMemo(() => {
    const textures = {
      contact: occlusionTexture(), wear: paintTexture(), markings: coreMarkingTexture(), glow: glowTexture(), shaft: coreShaftMask(),
    };
    const paint = (map: Texture) => new MeshStandardMaterial({
      map, transparent: true, depthWrite: false, metalness: 0, roughness: 0.9, ...offset,
    });
    const glow = (color: string) => new MeshBasicMaterial({
      map: textures.glow, color, transparent: true, depthWrite: false, blending: AdditiveBlending, ...offset,
    });
    const materials = {
      contact: new MeshBasicMaterial({ map: textures.contact, transparent: true, depthWrite: false, ...offset }),
      wear: paint(textures.wear), markings: paint(textures.markings),
      fixtures: glow('#987e56'), memory: glow('#84c9b3'),
      shaft: new MeshBasicMaterial({
        alphaMap: textures.shaft, transparent: true, depthWrite: false, side: DoubleSide, forceSinglePass: true, blending: AdditiveBlending,
      }),
    };
    const geometries = {
      contact: decalGeometry(coreContactDecals()), wear: decalGeometry(coreWearDecals()),
      markings: decalGeometry(coreMarkingDecals()), fixtures: decalGeometry(coreFixtureGlow()),
      memory: decalGeometry(coreMemoryGlow(frames)), shaft: coreShaftGeometry(),
    };
    return { textures, materials, geometries };
  }, [frames]);
  useEffect(() => () => {
    Object.values(assets.textures).forEach(texture => texture.dispose());
    Object.values(assets.materials).forEach(material => material.dispose());
    Object.values(assets.geometries).forEach(geometry => geometry.dispose());
  }, [assets]);
  const layout = useMemo(() => ({ rails: coreWallRelief(), junctions: coreJunctions(), ducts: coreDucts() }), []);
  const { materials: m, geometries: g } = assets;
  useEffect(() => {
    m.fixtures.color.set(warm ? '#d9bc84' : active ? '#d2ac77' : '#637e7e');
    m.fixtures.opacity = warm ? 0.42 : active ? 0.29 : 0.10;
    m.memory.color.set(warm ? '#e2c692' : '#84c9b3');
    m.memory.opacity = warm ? 0.22 : 0.17;
    m.shaft.color.set(warm ? '#d9bc84' : '#90b8b3');
    m.shaft.opacity = warm ? 0.040 : 0.032;
  }, [m, warm, active]);
  const led = warm ? '#d9bc84' : '#987e56';
  return <group>
    <mesh geometry={g.contact} material={m.contact} renderOrder={1} raycast={ignore} dispose={null} />
    <mesh geometry={g.wear} material={m.wear} renderOrder={2} raycast={ignore} dispose={null} />
    <mesh geometry={g.markings} material={m.markings} renderOrder={3} raycast={ignore} dispose={null} />
    {tier !== 'low' && <>
      <hemisphereLight args={['#90b8b3', '#253239', active ? 0.18 : 0.05]} />
      <BoxInstances items={layout.rails} color="#687e78" metal={0.55} raycast={ignore} />
      <BoxInstances items={layout.junctions.boxes} color="#36434a" metal={0.55} raycast={ignore} />
      <BoxInstances items={layout.junctions.leds} color={active ? led : '#344443'} glow={active ? led : undefined} raycast={ignore} />
      <BoxInstances items={layout.ducts} color="#273b42" metal={0.6} raycast={ignore} />
      <mesh geometry={g.fixtures} material={m.fixtures} renderOrder={4} raycast={ignore} dispose={null} />
      {active && <mesh geometry={g.memory} material={m.memory} renderOrder={5} raycast={ignore} dispose={null} />}
      {active && effects && GRAPHICS[tier].beams &&
        <mesh geometry={g.shaft} material={m.shaft} renderOrder={6} raycast={ignore} dispose={null} />}
    </>}
  </group>;
}
