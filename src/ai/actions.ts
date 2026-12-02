import { executeCommand, type Progress } from '../game/progress';
import { compactMemory, DOCUMENTS, hint, storyAction, storyObjective, type DocumentId, type StoryOperation } from '../game/story';
import { t } from '../i18n';

export const ACTION_NAMES = ['inspect', 'activate', 'deactivate', 'transfer_energy', 'open_door', 'query_status', 'calibrate', 'verify_archive', 'record_decision', 'choose_protocol', 'request_hint'] as const;
export const ENTITIES = ['cell', 'relay', 'reactor', 'door', 'echo', 'facility', 'lab', 'archive', 'protocol', 'document'] as const;
export type ActionName = typeof ACTION_NAMES[number];
export type Entity = typeof ENTITIES[number];
export type Action = { name: ActionName; target: Entity; source: 'none' | 'cell' | 'relay'; destination: 'none' | 'relay' | 'reactor'; value?: string };
export type Plan = { reply: string; actions: Action[] };
export type ActionResult = { ok: boolean; progress: Progress; text: string };

const VALUE_ACTIONS = ['calibrate', 'verify_archive', 'record_decision', 'choose_protocol'] as const;
const ARCHIVE_ORDERS = ['copy,quarantine,cut', 'copy,cut,quarantine', 'quarantine,copy,cut', 'quarantine,cut,copy', 'cut,copy,quarantine', 'cut,quarantine,copy'];
const actionProperties = {
  target: { type: 'string', enum: ENTITIES.filter(target => target !== 'document') },
  source: { type: 'string', enum: ['none', 'cell', 'relay'] },
  destination: { type: 'string', enum: ['none', 'relay', 'reactor'] },
} as const;
const valuedAction = (name: ActionName, target: Entity, values: string[]) => ({
  type: 'object', additionalProperties: false, required: ['name', 'target', 'source', 'destination', 'value'], properties: {
    name: { type: 'string', enum: [name] }, target: { type: 'string', enum: [target] },
    source: { type: 'string', enum: ['none'] }, destination: { type: 'string', enum: ['none'] }, value: { type: 'string', enum: values },
  },
});
export const PLAN_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['reply', 'actions'], properties: {
    reply: { type: 'string', maxLength: 480 },
    actions: { type: 'array', maxItems: 1, items: { anyOf: [
      { type: 'object', additionalProperties: false, required: ['name', 'target', 'source', 'destination'], properties: {
        name: { type: 'string', enum: ACTION_NAMES.filter(name => !VALUE_ACTIONS.includes(name as typeof VALUE_ACTIONS[number])) }, ...actionProperties,
      } },
      valuedAction('calibrate', 'lab', Array.from({ length: 125 }, (_, i) => i.toString(5).padStart(3, '0'))),
      valuedAction('verify_archive', 'archive', ARCHIVE_ORDERS),
      valuedAction('record_decision', 'echo', ['trust', 'confront']),
      valuedAction('choose_protocol', 'protocol', ['preserve', 'erase']),
      valuedAction('inspect', 'document', Object.keys(DOCUMENTS)),
    ] } },
  },
} as const;

function exactKeys(value: Record<string, unknown>, expected: string[]) {
  return Object.keys(value).length === expected.length && expected.every(key => Object.hasOwn(value, key));
}

export function parsePlan(raw: string): Plan {
  if (raw.length > 8192) throw new Error(t().ai.errors.tooLong);
  const value: unknown = JSON.parse(raw);
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(t().ai.errors.format);
  const p = value as Record<string, unknown>;
  if (!exactKeys(p, ['reply', 'actions']) || typeof p.reply !== 'string' || p.reply.length > 480 || !Array.isArray(p.actions) || p.actions.length > 1) throw new Error(t().ai.errors.schema);
  for (const value of p.actions) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(t().ai.errors.action);
    const a = value as Record<string, unknown>;
    if (!exactKeys(a, ['name', 'target', 'source', 'destination', ...(Object.hasOwn(a, 'value') ? ['value'] : [])]) || !ACTION_NAMES.includes(a.name as ActionName) || !ENTITIES.includes(a.target as Entity) || !['none', 'cell', 'relay'].includes(a.source as string) || !['none', 'relay', 'reactor'].includes(a.destination as string)) throw new Error(t().ai.errors.args);
    if (Object.hasOwn(a, 'value') && (typeof a.value !== 'string' || a.value.length > 48)) throw new Error(t().ai.errors.valueBudget);
    const storyTarget = { calibrate: 'lab', verify_archive: 'archive', record_decision: 'echo', choose_protocol: 'protocol', request_hint: 'facility' } as Record<string, string>;
    if (storyTarget[a.name as string] && a.target !== storyTarget[a.name as string]) throw new Error(t().ai.errors.target);
    if (['calibrate', 'verify_archive', 'record_decision', 'choose_protocol'].includes(a.name as string) && typeof a.value !== 'string') throw new Error(t().ai.errors.missingValue);
    if (a.name === 'verify_archive' && !ARCHIVE_ORDERS.includes(a.value as string)) throw new Error(t().ai.errors.chronology);
    if (a.name === 'calibrate' && !/^[0-4]{3}$/.test(a.value as string)) throw new Error(t().ai.errors.calibration);
    if (a.name === 'record_decision' && !['trust', 'confront'].includes(a.value as string)) throw new Error(t().ai.errors.decision);
    if (a.name === 'choose_protocol' && !['preserve', 'erase'].includes(a.value as string)) throw new Error(t().ai.errors.protocol);
    if (a.name === 'inspect' && a.target === 'document' && !Object.hasOwn(DOCUMENTS, a.value as string)) throw new Error(t().ai.errors.document);
    if (Object.hasOwn(a, 'value') && !['calibrate', 'verify_archive', 'record_decision', 'choose_protocol'].includes(a.name as string) && !(a.name === 'inspect' && a.target === 'document')) throw new Error(t().ai.errors.noValue);
    if (a.name !== 'transfer_energy' && (a.source !== 'none' || a.destination !== 'none')) throw new Error(t().ai.errors.noTransfer);
  }
  return p as Plan;
}

export function statusText(p: Progress) {
  return t().ai.status(p.installed ? 'installed' : p.cell ? 'held' : 'pedestal', p.power, p.door, storyObjective(p) ?? '');
}

export function applyAction(a: Action, p: Progress): ActionResult {
  const result = (ok: boolean, text: string, progress = p): ActionResult => ({ ok, text, progress });
  const text = t().ai.apply;
  try { parsePlan(JSON.stringify({ reply: '', actions: [a] })); }
  catch { return result(false, text.invalid); }
  if (p.complete && !['inspect', 'query_status'].includes(a.name)) return result(false, text.completed);
  if (['calibrate', 'verify_archive', 'record_decision', 'choose_protocol', 'request_hint'].includes(a.name)) return storyAction(a.name as StoryOperation, a.value ?? '', p);
  if (a.name === 'query_status') return result(true, statusText(p));
  if (a.name === 'inspect') {
    if (a.target === 'document') {
      const id = a.value as DocumentId;
      return id && Object.hasOwn(DOCUMENTS, id) && p.story.documents.includes(id) ? result(true, t().world.documents[id].text) : result(false, text.undiscovered);
    }
    const descriptions: Partial<Record<Entity, string>> = {
      lab: hint(p), archive: compactMemory(p), protocol: p.story.protocol === 'none' ? text.protocolOpen : text.protocolFixed(p.story.protocol),
      facility: text.facility(statusText(p)),
      cell: p.installed ? text.cellInstalled : p.cell ? text.cellHeld : text.cellPedestal,
      relay: p.installed ? text.relayInstalled(p.power) : text.relayEmpty,
      reactor: p.power ? text.reactorOn : text.reactorOff,
      door: p.door ? text.doorOpen : p.power ? text.doorPowered : text.doorBlocked,
      echo: p.story.stance === 'confront' ? text.echoConfront : p.story.documents.includes('copy') ? text.echoCopy : text.echo,
    };
    return result(true, descriptions[a.target] ?? statusText(p));
  }
  if (a.name === 'open_door') {
    if (a.target !== 'door') return result(false, text.doorOnly);
    const response = executeCommand('unlock', p);
    return result(p.power, response.text, response.progress);
  }
  if (!['relay', 'reactor'].includes(a.target)) return result(false, text.unsupported);
  if (a.name === 'deactivate') {
    if (p.door) return result(false, text.doorLock);
    if (!p.installed) return result(false, text.noCell);
    return result(true, text.deactivated, { ...p, power: false });
  }
  if (a.name === 'transfer_energy') {
    const valid = (a.source === 'cell' && a.destination === 'relay' && a.target === 'relay') || (a.source === 'relay' && a.destination === 'reactor' && a.target === 'reactor');
    if (!valid) return result(false, text.route);
  }
  if (!p.installed || !p.story.escape.powerRouted) return result(false, text.installFirst);
  return result(true, a.name === 'transfer_energy' ? text.transferred : text.activated, { ...p, power: true });
}

export function deterministicPlan(input: string): Plan {
  const text = input.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\u2019/g, "'").toLowerCase();
  // Only the active language is matched: mixing vocabularies would turn ordinary words into commands.
  const words = t().ai.interpreter;
  const target: Entity = words.door.test(text) ? 'door' : words.cell.test(text) ? 'cell' : words.relay.test(text) ? 'relay' : words.reactor.test(text) ? 'reactor' : words.echo.test(text) ? 'echo' : 'facility';
  const story = (name: ActionName, target: Entity, value?: string): Plan => ({ reply: words.reply, actions: [{ name, target, source: 'none', destination: 'none', ...(value !== undefined ? { value } : {}) }] });
  const action = (name: ActionName, target: Entity, source: Action['source'] = 'none', destination: Action['destination'] = 'none'): Plan => ({ reply: words.reply, actions: [{ name, target, source, destination }] });
  if (words.negation.test(text)) return { reply: words.negatedReply, actions: [] };
  if (words.hint.test(text)) return story('request_hint', 'facility');
  if (words.calibrate.test(text)) { const digits = text.match(/\b([0-4])[ ,/]*([0-4])[ ,/]*([0-4])\b/); if (digits) return story('calibrate', 'lab', digits.slice(1).join('')); }
  if (words.trust.test(text)) return story('record_decision', 'echo', 'trust');
  if (words.confront.test(text)) return story('record_decision', 'echo', 'confront');
  if (words.preserve.test(text) && words.archive.test(text)) return story('choose_protocol', 'protocol', 'preserve');
  if (words.erase.test(text) && words.archive.test(text)) return story('choose_protocol', 'protocol', 'erase');
  if (words.chronology.test(text)) {
    const found = [...text.matchAll(words.eventWords)].map(([word]) => words.copyEvent.test(word) ? 'copy' : words.cutEvent.test(word) ? 'cut' : 'quarantine');
    if (found.length === 3) return story('verify_archive', 'archive', found.join(','));
  }
  if (words.inspect.test(text)) return action('inspect', target);
  if (words.deactivate.test(text)) return action('deactivate', target);
  if (words.transfer.test(text)) return words.cell.test(text) ? action('transfer_energy', 'relay', 'cell', 'relay') : action('transfer_energy', 'reactor', 'relay', 'reactor');
  if (words.open.test(text) && target === 'door') return action('open_door', 'door');
  if (words.activate.test(text)) return action('activate', target);
  return action('query_status', target);
}
