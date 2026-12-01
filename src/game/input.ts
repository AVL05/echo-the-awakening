export const movementKeys = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD',
  'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown',
  'PageUp', 'PageDown', 'ShiftLeft', 'ShiftRight',
]);

export const controls = {
  keys: new Set<string>(),
  touch: new Map<number, readonly [x: number, z: number]>(),
};
