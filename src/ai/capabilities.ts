import { create } from 'zustand';
import { onLocaleChange, t } from '../i18n';

export type Capability = { status: 'unchecked' | 'checking' | 'available' | 'unavailable'; reason: string; ramGB?: number; freeBytes?: number };
export const useCapabilities = create<Capability>(() => ({ status: 'unchecked', reason: t().ai.capability.pending }));
type Environment = { secure: boolean; worker: boolean; cache: boolean; navigator: Pick<Navigator, 'gpu' | 'storage'> & { deviceMemory?: number } };
export async function detectCapabilities(env: Environment): Promise<Capability> {
  const unavailable = (reason: string): Capability => ({ status: 'unavailable', reason });
  if (!env.secure) return unavailable(t().ai.capability.insecure);
  if (!env.worker || !env.cache) return unavailable(t().ai.capability.noWorker);
  if (!env.navigator.gpu) return unavailable(t().ai.capability.noGpu);
  if (env.navigator.deviceMemory !== undefined && env.navigator.deviceMemory < 4) return unavailable(t().ai.capability.lowRam);
  const adapter = await env.navigator.gpu.requestAdapter();
  if (!adapter?.features.has('shader-f16') || adapter.limits.maxStorageBufferBindingSize < 128 * 1024 * 1024) return unavailable(t().ai.capability.noF16);
  const storage = await env.navigator.storage?.estimate();
  const freeBytes = storage?.quota === undefined ? undefined : storage.quota - (storage.usage ?? 0);
  // The Worker checks download space after determining whether the model is already cached.
  return { status: 'available', reason: t().ai.capability.available, ramGB: env.navigator.deviceMemory, freeBytes };
}
let checking: Promise<void> | undefined;
export function checkCapabilities() {
  if (checking) return checking;
  useCapabilities.setState({ status: 'checking', reason: t().ai.capability.checking });
  checking = (async () => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const result = await Promise.race([detectCapabilities({ secure: window.isSecureContext, worker: typeof Worker !== 'undefined', cache: typeof caches !== 'undefined', navigator }), new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(t().ai.capability.timeout)), 5000); })]);
      useCapabilities.setState(result);
    } catch (error) { useCapabilities.setState({ status: 'unavailable', reason: error instanceof Error ? error.message : t().ai.capability.failed }); }
    finally { clearTimeout(timer); checking = undefined; }
  })();
  return checking;
}
onLocaleChange(() => {
  const checked = useCapabilities.getState().status !== 'unchecked';
  useCapabilities.setState({ status: 'unchecked', reason: t().ai.capability.pending, ramGB: undefined, freeBytes: undefined });
  if (checked && typeof window !== 'undefined') void checkCapabilities();
});
