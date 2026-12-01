/// <reference lib="webworker" />
import { MLCEngine, hasModelInCache, deleteModelAllInfoInCache, type ChatCompletionMessageParam } from '@mlc-ai/web-llm';
import { compactMemory } from '../game/story';
import { restoreSave, type Progress } from '../game/progress';
import { PLAN_SCHEMA } from './actions';
import { applyLocale, t } from '../i18n';
import { APP_CONFIG, CONTEXT_TOKENS, MAX_HISTORY_TURNS, MAX_INPUT_CHARS, MAX_OUTPUT_TOKENS, MODEL_BASE, MODEL_ID, WEIGHT_BYTES } from './model';
import type { WorkerRequest, WorkerResponse } from './protocol';

const scope = self as unknown as DedicatedWorkerGlobalScope;
let engine: MLCEngine | undefined;
let busy = false;
const send = (message: WorkerResponse) => scope.postMessage(message);
function storySystem(p: Progress) {
  const prompt = t().ai.prompt;
  if (p.story.zone === 'containment') return prompt.system;
  const examples = p.story.zone === 'lab' ? prompt.lab : prompt.core;
  const decisions = `
For confronting ECHO use record_decision target=echo value=confront; trust uses value=trust. Chronology value is 3 event IDs separated by commas: copy,quarantine,cut in the requested order. Calibrate value is 3 digits (C,R,A), each0..4. Preserving/burning requires verified archive and ethics document; the game enforces it.`;
  const clues = `${p.story.documents.includes('manual') ? ' Cooling=2*Containment. Analysis=Containment+1.' : ''}${p.story.documents.includes('measurements') ? ' Total=9.' : ''}${p.story.documents.includes('evacuation') ? ' cut04:17, emergency controls failed before cut.' : ''}${p.story.documents.includes('copy') ? ' copy04:14, lot C17 completed without consent.' : ''}${p.story.documents.includes('quarantine') ? ' Closure clock overwritten; closure signed with completed C17 hash.' : ''}${p.story.escape.waferRead ? ' Independent reader: closure confirmation used carrier destroyed by cut. These are dependencies, not evidence of consciousness.' : ''}`;
  return prompt.story + examples + decisions + '\nKnown evidence:' + clues;
}

scope.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const request = event.data;
  if (busy) { send({ id: request.id, type: 'error', message: t().ai.worker.busy }); return; }
  busy = true;
  applyLocale(request.locale);
  try {
    if (request.type === 'clear') {
      await engine?.unload(); engine = undefined;
      await deleteModelAllInfoInCache(MODEL_ID, APP_CONFIG);
      await scope.caches.delete('echo-ai-manifest-v1');
      send({ id: request.id, type: 'cleared' });
    } else if (request.type === 'load') {
      if (!scope.navigator.gpu) { send({ id: request.id, type: 'error', message: t().ai.worker.noWebGpu, unsupported: true }); return; }
      const adapter = await scope.navigator.gpu.requestAdapter();
      if (!adapter || !adapter.features.has('shader-f16') || adapter.limits.maxStorageBufferBindingSize < 128 * 1024 * 1024) {
        send({ id: request.id, type: 'error', message: t().ai.worker.gpuRequirements, unsupported: true }); return;
      }
      const memory = (scope.navigator as WorkerNavigator & { deviceMemory?: number }).deviceMemory;
      if (memory !== undefined && memory < 4) { send({ id: request.id, type: 'error', message: t().ai.worker.lowRam, unsupported: true }); return; }
      if (!scope.caches) throw new Error(t().ai.worker.cacheBlocked);
      const cached = await hasModelInCache(MODEL_ID, APP_CONFIG);
      const storage = await scope.navigator.storage?.estimate();
      if (!cached && storage?.quota && storage.quota - (storage.usage ?? 0) < 360 * 1024 * 1024) throw new Error(t().ai.worker.noSpace);
      send({ id: request.id, type: 'progress', progress: 0, cached });
      const manifestCache = await scope.caches.open('echo-ai-manifest-v1');
      const manifestUrl = `${MODEL_BASE}tensor-cache.json`;
      const manifestResponse = await manifestCache.match(manifestUrl) ?? await fetch(manifestUrl);
      if (!manifestResponse.ok) throw new Error(t().ai.worker.manifest);
      await manifestCache.put(manifestUrl, manifestResponse.clone());
      const manifest = await manifestResponse.json();
      if (manifest.metadata?.ParamBytes !== WEIGHT_BYTES || !Array.isArray(manifest.records) || manifest.records.length !== 8 || manifest.records.some((r: { dataPath: string; nbytes: number }, i: number) => r.dataPath !== `params_shard_${i}.bin` || !Number.isSafeInteger(r.nbytes) || r.nbytes <= 0) || manifest.records.reduce((sum: number, r: { nbytes: number }) => sum + r.nbytes, 0) !== WEIGHT_BYTES) throw new Error(t().ai.worker.manifestBudget);
      engine = new MLCEngine({ appConfig: APP_CONFIG, logLevel: 'WARN', initProgressCallback: report => send({ id: request.id, type: 'progress', progress: Math.max(0, Math.min(1, report.progress)) }) });
      await engine.reload(MODEL_ID, { context_window_size: CONTEXT_TOKENS });
      send({ id: request.id, type: 'progress', progress: 1, message: t().ai.worker.compiling });
      // Compile the cached grammar/GPU paths during preparation, outside the user-request timeout.
      // This one-token warm-up is discarded and never interpreted as a game action or conversation.
      await engine.chat.completions.create({ messages: [{ role: 'user', content: 'Return an empty JSON object.' }], temperature: 0, max_tokens: 1, response_format: { type: 'json_object', schema: JSON.stringify(PLAN_SCHEMA) } });
      await engine.resetChat();
      send({ id: request.id, type: 'ready' });
    } else if (request.type === 'generate') {
      if (!engine) throw new Error(t().ai.worker.notLoaded);
      if (typeof request.input !== 'string' || !request.input.trim() || request.input.length > MAX_INPUT_CHARS || request.history.length > MAX_HISTORY_TURNS) throw new Error(t().ai.worker.contextBudget);
      const context = restoreSave(JSON.stringify(request.context));
      const flags = { cell: context.cell, installed: context.installed, power: context.power, door: context.door };
      const messages: ChatCompletionMessageParam[] = [{ role: 'system', content: `${storySystem(context)}\n${t().ai.prompt.state(JSON.stringify(flags), compactMemory(context))}` }];
      for (const turn of request.history) {
        messages.push({ role: 'user', content: turn.user.slice(0, 120) }, { role: 'assistant', content: turn.assistant.slice(0, 100) });
      }
      messages.push({ role: 'user', content: request.input });
      await engine.resetChat();
      const started = performance.now();
      const response = await engine.chat.completions.create({ messages, temperature: 0, max_tokens: MAX_OUTPUT_TOKENS, response_format: { type: 'json_object', schema: JSON.stringify(PLAN_SCHEMA) } });
      const choice = response.choices[0];
      send({ id: request.id, type: 'result', raw: choice?.message.content ?? '', elapsedMs: performance.now() - started, finishReason: choice?.finish_reason ?? 'unknown', tokens: response.usage?.completion_tokens ?? 0 });
    }
  } catch (error) {
    send({ id: request.id, type: 'error', message: error instanceof Error ? error.message.slice(0, 400) : t().ai.worker.runtime });
  } finally { busy = false; }
};
