import { create } from 'zustand';
import { chime } from '../game/audio';
import { useGame } from '../game/store';
import { type Progress } from '../game/progress';
import { applyAction, deterministicPlan, parsePlan, type Action, type ActionResult, type Plan } from './actions';
import { beginTrace, clearTraces, stateChanges, traceStep } from '../game/telemetry';
import { checkCapabilities, useCapabilities } from './capabilities';
import { increment } from '../game/story';
import { getLocale, onLocaleChange, t } from '../i18n';
import { INFERENCE_TIMEOUT_MS, LOAD_TIMEOUT_MS, MAX_HISTORY_TURNS, MAX_INPUT_CHARS } from './model';
import type { MemoryTurn, WorkerRequest, WorkerResponse } from './protocol';

type Status = 'off' | 'loading' | 'ready' | 'generating' | 'error' | 'unsupported' | 'clearing';
export type Diagnostic = { origin: 'llm' | 'deterministic'; input: string; raw: string; actions: Action[]; context: Progress; outcome: string; elapsedMs?: number; tokens?: number };
export type Interpretation = { traceId?: number; origin: Diagnostic['origin']; plan: Plan; result?: ActionResult; proposal?: Action };
type AiState = { status: Status; progress: number; cached: boolean | null; message: string; history: MemoryTurn[]; diagnostics: Diagnostic[] };
export const useEchoAi = create<AiState>(() => ({ status: 'off', progress: 0, cached: null, message: t().ai.controller.idle, history: [], diagnostics: [] }));
export const aiIsBusy = (state: AiState) => ['loading', 'generating', 'clearing'].includes(state.status);

let worker: Worker | undefined;
let sequence = 0, session = 0;
let activeTrace: number | undefined;
let proposal: { action: string; traceId: number } | undefined;
function discardProposal(message: string) {
  if (proposal) {
    traceStep(proposal.traceId, 'cancelled', message);
    useEchoAi.setState(s => ({ diagnostics: s.diagnostics.map((d, i) => i === s.diagnostics.length - 1 ? { ...d, outcome: message } : d) }));
  }
  proposal = undefined;
}
let pending: { id: number; resolve: (value: WorkerResponse) => void; reject: (reason: Error) => void; timer: ReturnType<typeof setTimeout> } | undefined;
function endPending(error: Error) {
  if (pending) { clearTimeout(pending.timer); pending.reject(error); pending = undefined; }
}
function stop(message = t().ai.controller.stopped) {
  if (activeTrace !== undefined) traceStep(activeTrace, 'cancelled', t().ai.controller.cancelledTrace);
  activeTrace = undefined; discardProposal(t().ai.controller.discardedRelease);
  session++; worker?.terminate(); worker = undefined;
  endPending(new DOMException(t().ai.controller.cancelled, 'AbortError'));
  useEchoAi.setState({ status: 'off', progress: 0, message });
}

function rpc(request: Omit<Extract<WorkerRequest, { type: 'generate' }>, 'id' | 'locale'> | { type: 'load' | 'clear' }, timeout: number) {
  if (pending) return Promise.reject(new Error(t().ai.controller.busy));
  if (!worker) {
    worker = new Worker(new URL('./echo.worker.ts', import.meta.url), { type: 'module', name: 'echo-local-inference' });
    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const response = event.data;
      if (!pending || response.id !== pending.id) return;
      if (response.type === 'progress') { useEchoAi.setState({ progress: response.progress, ...(response.message ? { message: response.message } : {}), ...(response.cached !== undefined ? { cached: response.cached } : {}) }); return; }
      if (response.type === 'error') {
        const error = new Error(response.message); error.name = response.unsupported ? 'UnsupportedError' : 'Error'; endPending(error); return;
      }
      const current = pending; pending = undefined; clearTimeout(current.timer); current.resolve(response);
    };
    worker.onerror = event => { event.preventDefault(); endPending(new Error(t().ai.controller.workerCrash)); };
    worker.onmessageerror = () => endPending(new Error(t().ai.controller.unreadable));
  }
  return new Promise<WorkerResponse>((resolve, reject) => {
    const id = ++sequence;
    pending = { id, resolve, reject, timer: setTimeout(() => {
      worker?.terminate(); worker = undefined;
      endPending(new Error(t().ai.controller.timeout));
    }, timeout) };
    try { worker!.postMessage({ ...request, id, locale: getLocale() }); }
    catch { endPending(new Error(t().ai.controller.sendFailed)); }
  });
}

function addDiagnostic(entry: Diagnostic) {
  useEchoAi.setState(state => ({ diagnostics: [...state.diagnostics, entry].slice(-8) }));
}

async function load() {
  if (useGame.getState().phase !== 'terminal' || useGame.getState().progress.story.protocol === 'erase' || aiIsBusy(useEchoAi.getState()) || useEchoAi.getState().status === 'ready') return;
  if (useCapabilities.getState().status !== 'available') { void checkCapabilities(); useEchoAi.setState({ message: t().ai.controller.checkFirst }); return; }
  const current = session;
  discardProposal(t().ai.controller.discardedLoad);
  useEchoAi.setState({ status: 'loading', progress: 0, message: t().ai.controller.loading });
  try {
    const response = await rpc({ type: 'load' }, LOAD_TIMEOUT_MS);
    if (current !== session) return;
    if (response.type !== 'ready') throw new Error(t().ai.controller.notReady);
    useEchoAi.setState({ status: 'ready', progress: 1, cached: true, message: t().ai.controller.ready });
  } catch (error) {
    if (current !== session) return;
    worker?.terminate(); worker = undefined;
    useEchoAi.setState({ status: error instanceof Error && error.name === 'UnsupportedError' ? 'unsupported' : 'error', message: error instanceof Error ? error.message : t().ai.controller.loadFailed });
  }
}

async function clearCache() {
  if (useGame.getState().phase !== 'terminal') return;
  stop(); const current = session;
  useEchoAi.setState({ status: 'clearing', message: t().ai.controller.clearing });
  try {
    await rpc({ type: 'clear' }, 15000);
    if (current !== session) return;
    worker?.terminate(); worker = undefined;
    useEchoAi.setState({ status: 'off', cached: false, message: t().ai.controller.cleared });
  } catch {
    if (current !== session) return;
    worker?.terminate(); worker = undefined;
    useEchoAi.setState({ status: 'error', message: t().ai.controller.clearFailed });
  }
}

async function interpret(input: string): Promise<Interpretation | null> {
  if (useGame.getState().progress.story.protocol === 'erase') throw new Error(t().ai.controller.isolated);
  const text = input.trim();
  if (!text || text.length > MAX_INPUT_CHARS || useGame.getState().phase !== 'terminal') throw new Error(t().ai.controller.inputLength(MAX_INPUT_CHARS));
  if (aiIsBusy(useEchoAi.getState())) throw new Error(t().ai.controller.waitOrCancel);
  const current = session;
  discardProposal(t().ai.controller.replaced);
  const traceId = beginTrace(text, useEchoAi.getState().status === 'ready' ? 'llm' : 'deterministic');
  activeTrace = traceId;
  let origin: Diagnostic['origin'] = 'deterministic', plan: Plan, raw = '', elapsedMs: number | undefined, tokens: number | undefined;
  if (useEchoAi.getState().status === 'ready') {
    useEchoAi.setState({ status: 'generating', message: t().ai.controller.interpreting });
    try {
      const response = await rpc({ type: 'generate', input: text, context: { ...useGame.getState().progress }, history: useEchoAi.getState().history }, INFERENCE_TIMEOUT_MS);
      if (current !== session || useGame.getState().phase !== 'terminal') return null;
      if (response.type !== 'result') throw new Error(t().ai.controller.unexpected);
      raw = response.raw; elapsedMs = response.elapsedMs; tokens = response.tokens;
      if (response.finishReason !== 'stop') throw new Error(t().ai.controller.truncated);
      useGame.getState().save(increment(useGame.getState().progress, 'inferences'));
      plan = parsePlan(raw); origin = 'llm';
      useEchoAi.setState({ status: 'ready', message: t().ai.controller.completed });
    } catch (error) {
      if (current !== session || useGame.getState().phase !== 'terminal') return null;
      worker?.terminate(); worker = undefined;
      const message = error instanceof Error ? error.message : t().ai.controller.failed;
      useEchoAi.setState({ status: 'error', message: t().ai.controller.fallback(message) });
      traceStep(traceId, 'error', t().ai.controller.fallbackTrace(message));
      plan = deterministicPlan(text);
    }
  } else plan = deterministicPlan(text);
  if (current !== session || useGame.getState().phase !== 'terminal') return null;
  const context = { ...useGame.getState().progress }, action = plan.actions[0];
  const result = action ? applyAction(action, context) : undefined;
  traceStep(traceId, 'interpreted', origin === 'llm' ? t().ai.controller.llmTrace : t().ai.controller.rulesTrace, { origin, action });
  traceStep(traceId, result?.ok === false ? 'rejected' : 'validated', result?.text ?? t().ai.controller.noActions);
  if (result && !result.ok && result.progress !== context) useGame.getState().save(result.progress, traceId);
  activeTrace = undefined;
  const proposed = action && result?.ok && !['inspect', 'query_status'].includes(action.name) ? action : undefined;
  if (proposed) { proposal = { action: JSON.stringify(proposed), traceId }; traceStep(traceId, 'confirmation', t().ai.controller.confirmTrace); }
  else if (result?.ok) traceStep(traceId, 'executed', t().ai.controller.readOnly);
  const reply = `${plan.reply} ${proposed ? t().ai.controller.pendingReply : result?.text ?? ''}`;
  useEchoAi.setState(state => ({ history: [...state.history, { user: text, assistant: reply.slice(0, 160) }].slice(-MAX_HISTORY_TURNS) }));
  addDiagnostic({ origin, input: text, raw: raw.slice(0, 8192), actions: plan.actions, context, outcome: proposed ? t().ai.controller.pendingOutcome : result?.text ?? t().ai.controller.noOutcome, elapsedMs, tokens });
  return { traceId, origin, plan, result, proposal: proposed };
}

function confirm(action: Action): ActionResult {
  const s = useGame.getState();
  if (s.phase !== 'terminal') throw new Error(t().ai.controller.terminalOnly);
  if (!proposal || proposal.action !== JSON.stringify(action)) throw new Error(t().ai.controller.expired);
  const traceId = proposal.traceId; proposal = undefined;
  const checked = parsePlan(JSON.stringify({ reply: '', actions: [action] })).actions[0];
  const result = applyAction(checked, s.progress);
  traceStep(traceId, result.ok ? 'validated' : 'rejected', t().ai.controller.rechecked(result.text));
  if (result.ok) {
    traceStep(traceId, 'executed', result.text, { changes: stateChanges(s.progress, result.progress) });
    s.save(result.progress, traceId); s.set({ message: result.text });
    if (!s.progress.power && result.progress.power) chime('power');
    else if (!s.progress.door && result.progress.door) chime('door');
    else chime('terminal');
  } else {
    if (result.progress !== s.progress) s.save(result.progress, traceId);
    chime('denied');
  }
  useEchoAi.setState(state => ({ history: state.history.map((turn, i) => i === state.history.length - 1 ? { ...turn, assistant: result.text.slice(0, 160) } : turn), diagnostics: state.diagnostics.map((entry, i) => i === state.diagnostics.length - 1 ? { ...entry, outcome: result.ok ? t().ai.controller.executed(result.text) : t().ai.controller.rejected(result.text) } : entry) }));
  return result;
}

// A loaded model never keeps GPU memory while the player explores; no background downloads.
const unsubscribeGame = useGame.subscribe((next, previous) => {
  if (next.phase !== 'terminal' && previous.phase === 'terminal') stop();
  if (next.progress.story.protocol === 'erase' && previous.progress.story.protocol !== 'erase') stop(t().ai.controller.erasedStop);
  if (next.phase === 'intro' && previous.phase !== 'intro' && !next.progress.cell && next.progress.story.documents.length === 0) { useEchoAi.setState({ history: [], diagnostics: [] }); clearTraces(); }
});
const visibility = () => { if (document.hidden && ['loading', 'generating', 'ready'].includes(useEchoAi.getState().status)) stop(t().ai.controller.hiddenStop); };
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', visibility);
// A new language releases the model and drops its memory, so one conversation never mixes two languages.
const unsubscribeLocale = onLocaleChange(() => { stop(t().ai.controller.idle); useEchoAi.setState({ history: [] }); });
if (import.meta.hot) import.meta.hot.dispose(() => { unsubscribeGame(); unsubscribeLocale(); if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', visibility); stop(); });
export const echoAi = { load, stop, clearCache, interpret, confirm, discard: () => discardProposal(t().ai.controller.discarded) };
