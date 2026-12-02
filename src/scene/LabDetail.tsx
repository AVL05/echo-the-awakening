import { useEffect, useMemo } from 'react';
import { AdditiveBlending, CylinderGeometry, MeshBasicMaterial, MeshStandardMaterial, type Texture } from 'three';
import { useGame } from '../game/store';
import { BoxInstances } from './Industrial';
import { decalGeometry, glowTexture, occlusionTexture, paintTexture, stripTexture } from './decor';
import {
  labCeiling, labCylinders, labEquipmentDetail, labOcclusionDecals, labPaintDecals, labStripDecals, labTankGlowDecals, labTubes, labWallLights, labWashDecals,
} from './decorLab';

const ignore = () => {};
const offset = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 } as const;

/**
 * Surface detail for the Laboratory, in the same spirit as the Containment hall: baked markings and contact
 * shading merged into a few draw calls, plus backlit wall gaps, equipment details and a few props.
 * The Low profile only gets the baked markings.
 */
export default function LabDetail() {
  const tier = useGame(s => s.tier);
  const solved = useGame(s => s.progress.story.labSolved);
  const full = tier !== 'low';
  const assets = useMemo(() => {
    const textures = { strips: stripTexture('#6fb5c2'), paint: paintTexture('08'), occlusion: occlusionTexture(), glow: glowTexture() };
    const lit = (map: Texture) => new MeshStandardMaterial({ map, transparent: true, depthWrite: false, roughness: 0.85, metalness: 0, ...offset });
    const additive = (color: string, opacity: number) => new MeshBasicMaterial({ map: textures.glow, color, opacity, transparent: true, depthWrite: false, blending: AdditiveBlending, ...offset });
    const materials = {
      strips: lit(textures.strips), paint: lit(textures.paint),
      occlusion: new MeshBasicMaterial({ map: textures.occlusion, transparent: true, depthWrite: false, ...offset }),
      wash: additive('#92c5d8', 0.3), tanks: additive('#7fd6a8', 0.22),
    };
    const geometries = {
      strips: decalGeometry(labStripDecals()), paint: decalGeometry(labPaintDecals()), occlusion: decalGeometry(labOcclusionDecals()),
      wash: decalGeometry(labWashDecals()), tanks: decalGeometry(labTankGlowDecals()), cylinder: new CylinderGeometry(1, 1, 1, 16),
    };
    return { textures, materials, geometries };
  }, []);
  useEffect(() => () => {
    Object.values(assets.textures).forEach(texture => texture.dispose());
    Object.values(assets.materials).forEach(material => material.dispose());
    Object.values(assets.geometries).forEach(geometry => geometry.dispose());
  }, [assets]);
  const accent = solved ? '#b3dbc7' : '#92c5d8', strip = solved ? '#7cc0a6' : '#5aa5bb';
  useEffect(() => { assets.materials.wash.color.set(accent); }, [assets, accent]);
  const layout = useMemo(() => ({ lights: labWallLights(), equipment: labEquipmentDetail(), ceiling: labCeiling(), tubes: labTubes(), cylinders: labCylinders() }), []);
  const { materials: m, geometries: g } = assets;
  return <group>
    <hemisphereLight args={['#8fb6c0', '#1c2124', 0.14]} />
    <mesh geometry={g.occlusion} material={m.occlusion} renderOrder={1} raycast={ignore} dispose={null} />
    <mesh geometry={g.paint} material={m.paint} renderOrder={2} raycast={ignore} dispose={null} />
    <mesh geometry={g.strips} material={m.strips} renderOrder={3} raycast={ignore} dispose={null} />
    {full && <>
      <mesh geometry={g.wash} material={m.wash} renderOrder={4} raycast={ignore} dispose={null} />
      <mesh geometry={g.tanks} material={m.tanks} renderOrder={5} raycast={ignore} dispose={null} />
      <BoxInstances items={layout.lights.strips} color={strip} glow={strip} raycast={ignore} />
      <BoxInstances items={layout.lights.rails} color="#7f9694" metal={0.55} roughness={0.38} raycast={ignore} />
      <BoxInstances items={layout.equipment.screens} color="#0f2a30" glow="#3f93a6" raycast={ignore} />
      <BoxInstances items={layout.equipment.leds} color="#e0b878" glow="#e0b878" raycast={ignore} />
      <BoxInstances items={layout.ceiling.ducts} color="#3b4f55" metal={0.55} roughness={0.45} raycast={ignore} />
      <BoxInstances items={layout.ceiling.hangers} color="#2a3b40" metal={0.6} roughness={0.5} raycast={ignore} />
      <BoxInstances items={layout.ceiling.flanges} geometry={g.cylinder} color="#82958f" metal={0.8} roughness={0.35} raycast={ignore} />
      <BoxInstances items={layout.tubes} geometry={g.cylinder} color="#a9c7c0" metal={0.4} roughness={0.3} raycast={ignore} />
      <BoxInstances items={layout.cylinders.bodies} geometry={g.cylinder} color="#4f6f72" metal={0.6} roughness={0.4} shadow />
      <BoxInstances items={layout.cylinders.caps} geometry={g.cylinder} color="#c0a46c" metal={0.7} roughness={0.35} />
    </>}
  </group>;
}
