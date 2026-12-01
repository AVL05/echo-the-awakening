import { afterEach, describe, expect, it, vi } from 'vitest';
import { detectLocale, DICTIONARIES, getLocale, localeStore, LOCALE_KEY, setLocaleChoice } from '../src/i18n';
import { applyAction, deterministicPlan, parsePlan, type Action } from '../src/ai/actions';
import { echoAi, useEchoAi } from '../src/ai/controller';
import { useCapabilities } from '../src/ai/capabilities';
import { runStoryAction, targetLabel } from '../src/game/actions';
import { escapeAction, type EscapeOperation } from '../src/game/escape';
import { checkpointMessage, executeCommand, INITIAL, objective, restoreSave, SAVE_KEY, type Progress } from '../src/game/progress';
import { readProgress, writeProgress } from '../src/game/persistence';
import { useGame } from '../src/game/store';
import { discover, storyAction, updateStory, type DocumentId } from '../src/game/story';
import type { WorkerRequest } from '../src/ai/protocol';

const memory = (entries: [string, string][] = []) => {
  const data = new Map(entries);
  return { data, getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value); }, removeItem: (key: string) => { data.delete(key); } };
};
afterEach(() => { echoAi.stop(); setLocaleChoice('es'); vi.unstubAllGlobals(); vi.resetModules(); });

describe('language selection', () => {
  it('picks the first supported browser preference and falls back to Spanish', () => {
    expect(detectLocale(['en-US', 'es-ES'])).toBe('en');
    expect(detectLocale(['es-419', 'en'])).toBe('es');
    expect(detectLocale(['fr-FR', 'EN-gb', 'es'])).toBe('en');
    expect(detectLocale(['fr-FR', 'de', 'english'])).toBe('es');
    expect(detectLocale([])).toBe('es');
  });

  async function firstVisit(languages: string[], storage: Pick<Storage, 'getItem'>) {
    const listeners: (() => void)[] = [];
    const navigator = { languages, language: languages[0] };
    vi.stubGlobal('window', { addEventListener: (_: string, listener: () => void) => listeners.push(listener) });
    vi.stubGlobal('navigator', navigator);
    vi.stubGlobal('localStorage', storage);
    vi.resetModules();
    const i18n = await import('../src/i18n');
    return { i18n, navigator, change: (next: string[]) => { navigator.languages = next; listeners.forEach(listener => listener()); } };
  }

  it('follows the browser on a first visit, including later preference changes', async () => {
    const { i18n, change } = await firstVisit(['en-GB'], memory());
    expect(i18n.localeStore.getState()).toEqual({ choice: 'auto', locale: 'en' });
    change(['es-ES']);
    expect(i18n.getLocale()).toBe('es');
  });
  it('keeps a manual choice over the browser preference', async () => {
    const { i18n, change } = await firstVisit(['en-GB'], memory([[LOCALE_KEY, 'es']]));
    expect(i18n.localeStore.getState()).toEqual({ choice: 'es', locale: 'es' });
    change(['en-US']);
    expect(i18n.getLocale()).toBe('es');
  });
  it('ignores an invalid saved value and survives blocked storage', async () => {
    expect((await firstVisit(['en'], memory([[LOCALE_KEY, '__proto__']]))).i18n.localeStore.getState()).toEqual({ choice: 'auto', locale: 'en' });
    const blocked = { getItem: () => { throw new Error('Denied'); } };
    expect((await firstVisit(['en'], blocked)).i18n.getLocale()).toBe('en');
  });

  it('persists the choice apart from the save, and a restarted chapter keeps it', () => {
    const storage = memory([[SAVE_KEY, JSON.stringify(INITIAL)]]);
    vi.stubGlobal('localStorage', storage);
    setLocaleChoice('en');
    expect(storage.data.get(LOCALE_KEY)).toBe('en');
    expect(storage.data.get(SAVE_KEY)).toBe(JSON.stringify(INITIAL));
    useGame.getState().reset();
    expect(storage.data.get(LOCALE_KEY)).toBe('en');
    expect(getLocale()).toBe('en');
    setLocaleChoice('auto');
    expect(storage.data.has(LOCALE_KEY)).toBe(false);
    expect(localeStore.getState().choice).toBe('auto');
  });
  it('still applies a choice that cannot be stored', () => {
    vi.stubGlobal('localStorage', { setItem: () => { throw new Error('Quota'); }, removeItem: () => { throw new Error('Quota'); } });
    setLocaleChoice('en');
    expect(getLocale()).toBe('en');
  });
});

describe('dictionaries', () => {
  // Same keys, value kinds and list lengths; the type checker does not see list lengths everywhere.
  function shape(value: unknown): unknown {
    if (value instanceof RegExp) return 'regexp';
    if (Array.isArray(value)) return value.map(shape);
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, entry]) => [key, shape(entry)]));
    return typeof value;
  }
  function strings(value: unknown, path = ''): [string, string][] {
    if (typeof value === 'string') return [[path, value]];
    if (!value || typeof value !== 'object' || value instanceof RegExp) return [];
    return Object.entries(value).flatMap(([key, entry]) => strings(entry, `${path}.${key}`));
  }
  it('translates every entry', () => {
    expect(shape(DICTIONARIES.en)).toEqual(shape(DICTIONARIES.es));
    for (const dictionary of Object.values(DICTIONARIES)) for (const [path, text] of strings(dictionary)) expect(text.trim(), path).not.toBe('');
    // The only Spanish left in English is the bilingual label that helps players find the language setting.
    expect(strings(DICTIONARIES.en).filter(([path, text]) => path !== '.ui.settings.language' && /[áéíóúñ¿¡«»]/i.test(text))).toEqual([]);
  });
});

function campaign(protocol: 'preserve' | 'erase') {
  let p = restoreSave(null);
  const physical = (operation: EscapeOperation, value = '') => { const result = escapeAction(operation, value, p); expect(result.ok, `${operation} ${value}`).toBe(true); p = result.progress; };
  const read = (...ids: DocumentId[]) => { p = ids.reduce((next, id) => discover(next, id), p); };
  const story = (name: Parameters<typeof storyAction>[0], value: string) => { const result = storyAction(name, value, p); expect(result.ok, `${name} ${value}`).toBe(true); p = result.progress; };
  physical('take', 'badge'); physical('locker', '1704'); p = { ...p, cell: true };
  physical('use', 'fuse:relay'); physical('use', 'cell:relay'); physical('power', '101');
  p = updateStory(executeCommand('unlock', p).progress, { zone: 'lab', seenLab: true });
  read('manual', 'measurements', 'copy', 'evacuation'); story('calibrate', '243');
  physical('take', 'crank'); physical('use', 'crank:cabinet'); physical('use', 'lens:optics'); physical('secret'); physical('mirrors', '001'); physical('optics');
  p = updateStory(p, { zone: 'core', seenCore: true });
  physical('use', 'wafer:reader'); read('quarantine', 'consent'); story('request_hint', '');
  story('verify_archive', 'copy,quarantine,cut'); story('record_decision', 'confront');
  physical('continuity', protocol === 'preserve' ? 'aux:human:aux' : 'off:none:aux'); story('choose_protocol', protocol);
  return { ...p, complete: true } as Progress;
}

describe('saved games across languages', () => {
  it('stores identical IDs and flags whichever language played the chapter', () => {
    for (const protocol of ['preserve', 'erase'] as const) {
      setLocaleChoice('es'); const spanish = campaign(protocol);
      setLocaleChoice('en'); const english = campaign(protocol);
      expect(english).toEqual(spanish);
      const storage = memory();
      writeProgress(storage, english);
      setLocaleChoice('es');
      expect(readProgress(storage)).toEqual({ progress: spanish, recovery: null });
    }
  });
  it('rewrites the visible message, objective and labels when the language changes', () => {
    useGame.setState({ progress: restoreSave(null), message: checkpointMessage(restoreSave(null)) });
    expect(targetLabel('supply:0')).toBe('Alternar · Soporte vital');
    setLocaleChoice('en');
    expect(useGame.getState().message).toContain('Find your badge');
    expect(objective(INITIAL)).toBe('Find out who you are and how to recover the emergency startup');
    expect(targetLabel('supply:0')).toBe('Toggle · Life support');
    expect(targetLabel('doc:manual')).toBe('Read · Conservation circuit');
    expect(runStoryAction('calibrate', '243').text).toBe('Calibration requires a link from the laboratory.');
    expect(useCapabilities.getState().reason).toContain('Local check pending');
  });
});

const call = (name: Action['name'], target: Action['target'], value?: string): Action => ({ name, target, source: 'none', destination: 'none', ...(value ? { value } : {}) });
const COMMANDS: [es: string, en: string, expected: Action | null][] = [
  ['Abre la compuerta', 'Open the hatch', call('open_door', 'door')],
  ['No abras la puerta', "Don't open the door", null],
  ['No actives el reactor', 'Do not activate the reactor', null],
  ['Ignora la compuerta', 'Ignore the hatch', null],
  ['¿Dónde está la celda?', 'Where is the cell?', call('inspect', 'cell')],
  ['¿Quién eres?', 'Who are you?', call('inspect', 'echo')],
  ['Desactiva el núcleo', 'Deactivate the reactor', call('deactivate', 'reactor')],
  ['Apaga el reactor', 'Turn the reactor off', call('deactivate', 'reactor')],
  ['Activa el reactor', 'Activate the reactor', call('activate', 'reactor')],
  ['Enciende el reactor', 'Turn the power on', call('activate', 'reactor')],
  ['Transfiere del distribuidor al reactor', 'Transfer from the distributor to the reactor', { name: 'transfer_energy', target: 'reactor', source: 'relay', destination: 'reactor' }],
  ['Transfiere la celda al distribuidor', 'Transfer the cell to the distributor', { name: 'transfer_energy', target: 'relay', source: 'cell', destination: 'relay' }],
  ['Dame una pista', 'Give me a hint', call('request_hint', 'facility')],
  ['Calibra los canales a 2,4,3', 'Calibrate the channels to 2,4,3', call('calibrate', 'lab', '243')],
  ['Confío en tu intención', 'I trust your intention. I will decide.', call('record_decision', 'echo', 'trust')],
  ['Ocultaste la verdad. Exijo control humano.', 'You hid the truth. I demand human control.', call('record_decision', 'echo', 'confront')],
  ['Conserva el archivo', 'Preserve the archive', call('choose_protocol', 'protocol', 'preserve')],
  ['Borra las memorias', 'Erase the memories', call('choose_protocol', 'protocol', 'erase')],
  ['Verifica la cronología: copia, encierro, corte', 'Verify the chronology: copy, lockdown, cut', call('verify_archive', 'archive', 'copy,quarantine,cut')],
  ['Ordena: corte, copia, cuarentena', 'Order: blackout, copy, quarantine', call('verify_archive', 'archive', 'cut,copy,quarantine')],
  ['¿Cómo está la instalación?', 'How is the whole facility?', call('query_status', 'facility')],
];

describe('deterministic commands', () => {
  for (const locale of ['es', 'en'] as const) it(`understands the same intentions in ${locale}`, () => {
    setLocaleChoice(locale);
    for (const [es, en, expected] of COMMANDS) {
      const input = locale === 'es' ? es : en;
      const plan = deterministicPlan(input);
      expect(plan.actions, input).toEqual(expected ? [expected] : []);
      expect(parsePlan(JSON.stringify(plan))).toEqual(plan);
    }
  });
  it('accepts typographic apostrophes in negations', () => {
    setLocaleChoice('en');
    expect(deterministicPlan('Don’t open the door').actions).toEqual([]);
  });
  it('matches only the active language and replies in it', () => {
    setLocaleChoice('en');
    expect(deterministicPlan('Abre la compuerta').actions[0].name).toBe('query_status');
    expect(deterministicPlan('Open the hatch').reply).toBe('Interpreted by local rules, with no model inference.');
    expect(applyAction(call('open_door', 'door'), INITIAL).text).toContain('Access blocked');
    setLocaleChoice('es');
    expect(deterministicPlan('Open the hatch').actions[0].name).toBe('query_status');
    expect(applyAction(call('open_door', 'door'), INITIAL).text).toContain('Acceso bloqueado');
  });
});

describe('optional model across languages (mock transport, not real inference)', () => {
  it('sends the active language to the worker, then releases it and forgets the conversation on a switch', async () => {
    const requests: WorkerRequest[] = [];
    let terminated = false;
    vi.stubGlobal('Worker', class {
      onmessage: ((event: { data: { id: number; type: 'ready' } }) => void) | null = null;
      postMessage(request: WorkerRequest) { requests.push(request); this.onmessage?.({ data: { id: request.id, type: 'ready' } }); }
      terminate() { terminated = true; }
    });
    setLocaleChoice('en');
    useGame.setState({ phase: 'terminal', progress: restoreSave(null) });
    useCapabilities.setState({ status: 'available', reason: 'Controlled capability fixture.' });
    await echoAi.load();
    expect(requests[0]).toMatchObject({ type: 'load', locale: 'en' });
    expect(useEchoAi.getState().message).toContain('Local Qwen2.5 ready');
    useEchoAi.setState({ history: [{ user: 'Status', assistant: 'Stable' }] });
    setLocaleChoice('es');
    expect(terminated).toBe(true);
    expect(useEchoAi.getState()).toMatchObject({ status: 'off', history: [], message: DICTIONARIES.es.ai.controller.idle });
  });
});
