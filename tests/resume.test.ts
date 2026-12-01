import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { capturePointer, resume } from '../src/game/actions';
import { restoreSave } from '../src/game/progress';
import { useGame } from '../src/game/store';

const lock = vi.fn();
beforeEach(() => {
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value), removeItem: (key: string) => data.delete(key) });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('document', { querySelector: () => ({ requestPointerLock: lock }) });
  useGame.getState().reset(); useGame.setState({ phase: 'paused', inputMode: 'mouse', cinematic: null, contextLost: false });
  lock.mockReset(); lock.mockResolvedValue(undefined);
});
afterEach(() => vi.unstubAllGlobals());

describe('returning from menus', () => {
  it('keeps mouse capture selected when the browser refuses one request', async () => {
    lock.mockRejectedValueOnce(new Error('SecurityError'));
    resume(); await Promise.resolve();
    expect(useGame.getState().inputMode).toBe('mouse');
    expect(useGame.getState().message).toContain('Haz clic en la escena');
    capturePointer();
    expect(lock).toHaveBeenCalledTimes(2);
  });
  it('only captures the pointer while exploring with mouse capture selected', () => {
    capturePointer();
    useGame.setState({ phase: 'playing', inputMode: 'drag' }); capturePointer();
    expect(lock).not.toHaveBeenCalled();
  });
  it('returns to an interrupted sequence instead of skipping it', () => {
    useGame.setState({ cinematic: 'lab' });
    resume();
    expect(useGame.getState().phase).toBe('cinematic');
    expect(lock).not.toHaveBeenCalled();
  });
  it('returns to the ending after settings are closed on a completed chapter', () => {
    useGame.setState({ progress: { ...restoreSave(null), complete: true } });
    resume();
    expect(useGame.getState().phase).toBe('complete');
    expect(lock).not.toHaveBeenCalled();
  });
});
