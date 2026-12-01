import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Euler, Mesh, Raycaster, Vector2, Vector3, type Intersection } from 'three';
import { adjustRegulator, capturePointer, interact, openPanel } from '../game/actions';
import { useGame, type Target } from '../game/store';
import { canMove, INTERACT_DISTANCE, SPAWN } from '../game/world';
import { damp } from '../game/graphics';
import { interactionObjects } from './visibility';
import { schedulePreparation } from './preparation';
import { footstep } from '../game/audio';
import { controls, movementKeys } from '../game/input';
import { updateStory } from '../game/story';

const ray = new Raycaster();
const center = new Vector2();
const direction = new Vector3();
const rotation = new Euler(0, 0, 0, 'YXZ');
const upAxis = new Vector3(0, 1, 0);
const rayTargets: Mesh[] = [];
const rayHits: Intersection[] = [];
const WALK_SPEED = 3.15;
const SPRINT_SPEED = 4.9;
const MAX_PITCH = 1.3;
const TARGET_INTERVAL = 0.1;

export default function Player() {
  const { camera, gl, scene } = useThree();
  const yaw = useRef(0), pitch = useRef(0);
  const viewYaw = useRef(0), viewPitch = useRef(0);
  const velocity = useRef(new Vector3());
  const stride = useRef(0), bob = useRef(0), stepDistance = useRef(0), stepSide = useRef(false);
  const started = useRef(false);
  const rayTimer = useRef(0);
  const reduced = useRef(matchMedia('(prefers-reduced-motion: reduce)').matches);
  const sessionStats = useRef({ seconds: 0, distance: 0 });
  const pendingSave = useRef<(() => void) | null>(null);

  useEffect(() => {
    const cancel = () => { pendingSave.current?.(); pendingSave.current = null; };
    const unsubscribe = useGame.subscribe(s => { if (s.phase === 'intro') cancel(); });
    return () => { cancel(); unsubscribe(); };
  }, []);

  useEffect(() => {
    let dragPointer: number | null = null, lastX = 0, lastY = 0;
    const clear = () => {
      controls.keys.clear();
      controls.touch.clear();
      velocity.current.set(0, 0, 0);
      if (dragPointer !== null && gl.domElement.hasPointerCapture(dragPointer)) gl.domElement.releasePointerCapture(dragPointer);
      dragPointer = null;
    };
    const unsubscribe = useGame.subscribe((next, previous) => {
      if (next.phase === previous.phase) return;
      if (next.phase !== 'playing') clear();
      else rayTimer.current = TARGET_INTERVAL;
    });
    const down = (e: KeyboardEvent) => {
      const s = useGame.getState();
      if (s.phase !== 'playing' || e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.target instanceof HTMLElement && (e.target.isContentEditable || e.target.matches('input, select, textarea'))) return;
      if (movementKeys.has(e.code)) {
        e.preventDefault(); controls.keys.add(e.code);
      }
      if (e.code === 'KeyE' && !e.repeat) void interact();
      if (e.code === 'KeyR' && !e.repeat && s.target?.startsWith('valve:')) {
        const i = Number(s.target.at(-1)); adjustRegulator(i, (s.progress.story.dials[i] + 1) % 5);
      }
      if (e.code === 'KeyJ' && !e.repeat) openPanel('journal');
      if (e.code === 'KeyI' && !e.repeat) openPanel('inventory');
      if (e.code === 'Escape') {
        e.preventDefault(); s.set({ phase: 'paused' });
        if (document.pointerLockElement) document.exitPointerLock();
      }
    };
    const up = (e: KeyboardEvent) => { controls.keys.delete(e.code); };
    const lock = () => {
      const s = useGame.getState();
      const locked = document.pointerLockElement === gl.domElement;
      s.set({ locked });
      if (!locked && s.phase === 'playing' && s.inputMode === 'mouse') s.set({ phase: 'paused' });
    };
    const move = (e: PointerEvent) => {
      const s = useGame.getState();
      if (s.phase !== 'playing') return;
      let dx = 0, dy = 0;
      if (document.pointerLockElement === gl.domElement) { dx = e.movementX; dy = e.movementY; }
      else if (e.pointerId === dragPointer) { dx = e.clientX - lastX; dy = e.clientY - lastY; }
      else return;
      lastX = e.clientX; lastY = e.clientY;
      yaw.current -= dx * 0.0022;
      pitch.current = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, pitch.current - dy * 0.0022));
    };
    const dragStart = (e: PointerEvent) => {
      if (useGame.getState().phase !== 'playing' || dragPointer !== null || e.button !== 0 || document.pointerLockElement === gl.domElement) return;
      dragPointer = e.pointerId; lastX = e.clientX; lastY = e.clientY;
      gl.domElement.setPointerCapture(e.pointerId);
      capturePointer();
    };
    const dragEnd = (e: PointerEvent) => { if (e.pointerId === dragPointer) dragPointer = null; };
    const blur = () => {
      clear();
      const s = useGame.getState();
      if (s.phase === 'playing') s.set({ phase: 'paused' });
      if (document.pointerLockElement) document.exitPointerLock();
    };
    const visibility = () => { if (document.hidden) blur(); };
    document.addEventListener('keydown', down); document.addEventListener('keyup', up);
    document.addEventListener('pointerlockchange', lock);
    window.addEventListener('pointermove', move); window.addEventListener('blur', blur);
    document.addEventListener('visibilitychange', visibility);
    gl.domElement.addEventListener('pointerdown', dragStart);
    gl.domElement.addEventListener('lostpointercapture', dragEnd);
    window.addEventListener('pointerup', dragEnd); window.addEventListener('pointercancel', dragEnd);
    return () => {
      unsubscribe(); clear(); document.removeEventListener('keydown', down); document.removeEventListener('keyup', up);
      document.removeEventListener('pointerlockchange', lock);
      window.removeEventListener('pointermove', move); window.removeEventListener('blur', blur);
      document.removeEventListener('visibilitychange', visibility);
      gl.domElement.removeEventListener('pointerdown', dragStart);
      gl.domElement.removeEventListener('lostpointercapture', dragEnd);
      window.removeEventListener('pointerup', dragEnd); window.removeEventListener('pointercancel', dragEnd);
    };
  }, [gl]);

  useFrame(({ clock }, delta) => {
    const s = useGame.getState();
    const dt = Math.min(delta, 0.06);
    if (!['intro', 'paused', 'complete', 'technical'].includes(s.phase)) {
      sessionStats.current.seconds += Math.min(delta, 0.25);
      if (sessionStats.current.seconds > 5) {
        const stats = s.progress.story.stats;
        s.set({ progress: updateStory(s.progress, { stats: { ...stats, seconds: stats.seconds + sessionStats.current.seconds, distance: stats.distance + sessionStats.current.distance } }) });
        // Only periodic statistics wait for idle time; gameplay actions still save immediately.
        if (!pendingSave.current) pendingSave.current = schedulePreparation(() => {
          pendingSave.current = null;
          const current = useGame.getState(); current.save(current.progress);
        });
        sessionStats.current = { seconds: 0, distance: 0 };
      }
    }
    if (s.phase === 'intro') {
      started.current = false;
      sessionStats.current = { seconds: 0, distance: 0 };
      camera.position.set(6.6 + (reduced.current ? 0 : Math.sin(clock.elapsedTime * 0.065) * 0.35), 2.8, 10);
      camera.lookAt(-2.8, 2.5, -1.0);
      return;
    }
    if (!started.current) {
      camera.position.set(...SPAWN);
      if (s.progress.door) camera.position.set(0, 1.7, -7.8);
      if (s.progress.story.zone === 'lab') camera.position.set(0, 1.7, -18.7);
      if (s.progress.story.zone === 'core') camera.position.set(0, 1.7, -42.5);
      yaw.current = pitch.current = viewYaw.current = viewPitch.current = 0;
      velocity.current.set(0, 0, 0); bob.current = stride.current = stepDistance.current = 0; started.current = true;
    }
    if (s.phase !== 'playing') return;
    const k = controls.keys;
    yaw.current += ((k.has('ArrowLeft') ? 1 : 0) - (k.has('ArrowRight') ? 1 : 0)) * dt * 1.45;
    const tilt = (k.has('PageUp') ? 1 : 0) - (k.has('PageDown') ? 1 : 0);
    pitch.current = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, pitch.current + tilt * dt * 1.45));
    viewYaw.current = damp(viewYaw.current, yaw.current, 30, dt);
    viewPitch.current = damp(viewPitch.current, pitch.current, 30, dt);
    rotation.set(viewPitch.current, viewYaw.current, 0); camera.quaternion.setFromEuler(rotation);
    let x = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
    let z = (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0);
    for (const [touchX, touchZ] of controls.touch.values()) { x += touchX; z += touchZ; }
    const length = Math.hypot(x, z);
    if (length > 1) { x /= length; z /= length; }
    const sprinting = k.has('ShiftLeft') || k.has('ShiftRight');
    direction.set(x, 0, z).applyAxisAngle(upAxis, viewYaw.current).multiplyScalar(sprinting ? SPRINT_SPEED : WALK_SPEED);
    const response = length > 0 ? 12 : 22;
    velocity.current.x = damp(velocity.current.x, direction.x, response, dt);
    velocity.current.z = damp(velocity.current.z, direction.z, response, dt);
    direction.copy(velocity.current).multiplyScalar(dt);
    const beforeX = camera.position.x, beforeZ = camera.position.z;
    // Substeps prevent crossing thin geometry during a slow frame; separate axes let the player slide.
    for (let i = 0; i < 3; i++) {
      if (canMove(camera.position.x + direction.x / 3, camera.position.z, s.progress)) camera.position.x += direction.x / 3;
      else velocity.current.x = 0;
      const nextZ = camera.position.z + direction.z / 3;
      const prepared = (s.labReady || nextZ >= -11.35) && (s.coreReady || nextZ >= -36.35);
      if (prepared && canMove(camera.position.x, nextZ, s.progress)) camera.position.z = nextZ;
      else velocity.current.z = 0;
    }
    const traveled = Math.hypot(camera.position.x - beforeX, camera.position.z - beforeZ);
    sessionStats.current.distance += traveled;
    stride.current += traveled * 5.8;
    bob.current = damp(bob.current, traveled > 0.002 ? 0.018 : 0, 10, dt);
    camera.position.y = 1.7 + (!reduced.current ? Math.sin(stride.current) * bob.current : 0);
    stepDistance.current += traveled;
    if (stepDistance.current > 0.95) { footstep(stepSide.current); stepSide.current = !stepSide.current; stepDistance.current %= 0.95; }
    const zone = camera.position.z < -41.5 ? 'core' : camera.position.z < -17.5 ? 'lab' : 'containment';
    const p = useGame.getState().progress;
    if (zone !== p.story.zone) {
      const first = zone === 'lab' ? !p.story.seenLab : zone === 'core' ? !p.story.seenCore : false;
      s.save(updateStory(p, { zone, ...(zone === 'lab' ? { seenLab: true } : zone === 'core' ? { seenCore: true } : {}) }));
      s.set({ target: null, ...(first ? { phase: 'cinematic', cinematic: zone === 'lab' ? 'lab' : 'core', skipCinematic: false } : {}) });
      if (first && document.pointerLockElement) document.exitPointerLock();
      if (first) return;
    }
    if (p.story.protocol !== 'none' && camera.position.z < -64.2) {
      s.set({ phase: 'cinematic', cinematic: p.story.protocol, skipCinematic: false, target: null });
      if (document.pointerLockElement) document.exitPointerLock();
      return;
    }
    rayTimer.current += dt;
    if (rayTimer.current >= TARGET_INTERVAL) {
      rayTimer.current = 0;
      camera.updateMatrixWorld();
      ray.setFromCamera(center, camera); ray.far = INTERACT_DISTANCE;
      rayTargets.length = 0;
      interactionObjects(scene, rayTargets);
      rayHits.length = 0;
      ray.intersectObjects(rayTargets, false, rayHits);
      const hit = rayHits.find(h => {
        for (let parent = h.object.parent; parent; parent = parent.parent) if (!parent.visible) return false;
        if (h.object.userData.interact) return true;
        if (!(h.object instanceof Mesh) || !h.object.visible) return false;
        const mat = Array.isArray(h.object.material) ? h.object.material[0] : h.object.material;
        return !mat.transparent;
      });
      const target = (hit?.object.userData.interact ?? null) as Target | null;
      if (target !== s.target) s.set({ target });
    }
  });
  return null;
}
