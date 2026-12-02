import type { Progress } from './progress';
import { echoDialogue, escapeHint, escapeObjective, freshEscape, requestEscapeHint, restoreEscape, type EscapeState } from './escape';
import { t } from '../i18n';

// Placement only. Titles, codes and bodies live in the dictionaries, keyed by these IDs.
export const DOCUMENTS = {
  evacuation: { zone: 'containment', position: [6.7, 1.25, 6.4] },
  shift: { zone: 'containment', position: [-6.4, 1.25, -6.5] },
  manual: { zone: 'lab', position: [-5.5, 1.25, -20.5] },
  measurements: { zone: 'lab', position: [5.6, 1.25, -24] },
  copy: { zone: 'lab', position: [5.6, 1.25, -29] },
  quarantine: { zone: 'core', position: [-6, 1.25, -47] },
  consent: { zone: 'core', position: [6, 1.25, -55.8] },
} as const;
export type DocumentId = keyof typeof DOCUMENTS;
export type Zone = 'containment' | 'lab' | 'core';
export type Stance = 'undecided' | 'trust' | 'confront';
export type Protocol = 'none' | 'preserve' | 'erase';
export const EVENTS = ['copy', 'quarantine', 'cut'] as const;
export type EventId = typeof EVENTS[number];
export type Story = {
  version: 1; zone: Zone; documents: DocumentId[]; dials: [number, number, number]; labSolved: boolean;
  order: (EventId | '')[]; archiveVerified: boolean; stance: Stance; protocol: Protocol;
  seenLab: boolean; seenCore: boolean; escape: EscapeState;
  stats: { seconds: number; distance: number; interactions: number; hints: number; mistakes: number; inferences: number };
};
export function freshStory(): Story {
  return { version: 1, zone: 'containment', documents: [], dials: [0, 0, 0], labSolved: false, order: [], archiveVerified: false, stance: 'undecided', protocol: 'none', seenLab: false, seenCore: false, escape: freshEscape(), stats: { seconds: 0, distance: 0, interactions: 0, hints: 0, mistakes: 0, inferences: 0 } };
}
const known = (id: unknown): id is DocumentId => typeof id === 'string' && Object.hasOwn(DOCUMENTS, id);
const integer = (v: unknown, max: number) => typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(max, Math.floor(v))) : 0;
export function restoreStory(value: unknown, door: boolean, cell = false, installed = false): Story {
  const s = freshStory();
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { ...s, zone: door ? 'lab' : 'containment', escape: restoreEscape(undefined, { cell, installed, labSolved: false, archiveVerified: false, protocol: 'none' }) };
  const p = value as Record<string, unknown>;
  s.documents = Array.isArray(p.documents) ? [...new Set(p.documents.filter(known))] : [];
  s.dials = Array.isArray(p.dials) && p.dials.length === 3 ? p.dials.map(v => integer(v, 4)) as Story['dials'] : [0, 0, 0];
  s.labSolved = door && p.labSolved === true && s.dials.join('') === '243';
  s.order = Array.isArray(p.order) ? p.order.slice(0, 3).map(v => EVENTS.includes(v as EventId) ? v as EventId : '') : [];
  s.archiveVerified = s.labSolved && p.archiveVerified === true && ['evacuation', 'copy', 'quarantine'].every(id => s.documents.includes(id as DocumentId)) && s.order.join(',') === EVENTS.join(',');
  s.stance = s.documents.includes('copy') && (p.stance === 'trust' || p.stance === 'confront') ? p.stance : 'undecided';
  s.protocol = s.archiveVerified && s.documents.includes('consent') && s.stance !== 'undecided' && (p.protocol === 'preserve' || p.protocol === 'erase') ? p.protocol : 'none';
  s.zone = door && p.zone === 'core' && s.labSolved ? 'core' : door && (p.zone === 'lab' || p.zone === 'core') ? 'lab' : 'containment';
  s.seenLab = door && p.seenLab === true; s.seenCore = s.labSolved && p.seenCore === true;
  s.escape = restoreEscape(p.escape, { cell, installed, labSolved: s.labSolved, archiveVerified: s.archiveVerified, protocol: s.protocol });
  s.archiveVerified = s.archiveVerified && s.escape.waferRead;
  s.protocol = s.protocol !== 'none' && s.escape.finalRoute === s.protocol ? s.protocol : 'none';
  if (s.zone === 'core' && !s.escape.opticsSolved) s.zone = 'lab';
  s.seenCore = s.seenCore && s.escape.opticsSolved;
  const stats = p.stats && typeof p.stats === 'object' ? p.stats as Record<string, unknown> : {};
  for (const key of Object.keys(s.stats) as (keyof Story['stats'])[]) s.stats[key] = integer(stats[key], key === 'seconds' ? 360000 : 1000000);
  return s;
}
export function updateStory(p: Progress, patch: Partial<Story>): Progress {
  return { ...p, story: { ...p.story, ...patch, ...(p.story.archiveVerified ? { order: p.story.order } : {}), ...(p.story.labSolved ? { dials: p.story.dials } : {}) } };
}
export function increment(p: Progress, key: keyof Story['stats'], amount = 1): Progress {
  return updateStory(p, { stats: { ...p.story.stats, [key]: p.story.stats[key] + amount } });
}
export function discover(p: Progress, id: DocumentId): Progress {
  return p.story.documents.includes(id) ? p : updateStory(p, { documents: [...p.story.documents, id] });
}
export function storyObjective(p: Progress): string { return escapeObjective(p); }
export function hint(p: Progress): string {
  return escapeHint(p);
}
export type StoryOperation = 'adjust_dial' | 'calibrate' | 'verify_archive' | 'record_decision' | 'choose_protocol' | 'request_hint';
export function storyAction(name: StoryOperation, value: string, p: Progress): { ok: boolean; progress: Progress; text: string } {
  const s = p.story, text = t().rules.story;
  const result = (ok: boolean, text: string, progress = p) => ({ ok, text, progress });
  const wrong = (text: string) => result(false, text, increment(p, 'mistakes'));
  if (p.complete || s.protocol !== 'none') return result(false, text.fixed);
  if (name === 'request_hint') { const help = requestEscapeHint(p, value); return result(true, help.text, help.progress); }
  if (name === 'adjust_dial') {
    if (!p.door || s.zone !== 'lab' || s.labSolved) return result(false, text.dialUnavailable);
    if (!/^[0-2]:[0-4]$/.test(value)) return result(false, text.dialInvalid);
    const [index, units] = value.split(':').map(Number);
    const dials = [...s.dials] as Story['dials']; dials[index] = units;
    return result(true, text.dialReading(dials.join(' / '), dials.reduce((sum, n) => sum + n, 0)), updateStory(p, { dials }));
  }
  if (name === 'calibrate') {
    if (s.labSolved) return result(true, text.alreadyBalanced);
    if (!p.door || s.zone !== 'lab') return result(false, text.calibrateElsewhere);
    if (!/^[0-4]{3}$/.test(value)) return result(false, text.calibrateInvalid);
    const dials = value.split('').map(Number) as Story['dials'];
    const staged = updateStory(p, { dials });
    if (value !== '243') return wrong(dials.reduce((sum, n) => sum + n, 0) !== 9 ? text.wrongTotal : dials[1] !== 2 * dials[0] ? text.wrongCooling : text.wrongAnalysis);
    return result(true, s.escape.opticsSolved ? text.balanced : text.balancedNeedsOptics, updateStory(staged, { labSolved: true }));
  }
  if (name === 'record_decision') {
    if (!s.documents.includes('copy')) return result(false, text.needCopy);
    if (value !== 'trust' && value !== 'confront') return result(false, text.unknownDecision);
    return result(true, value === 'trust' ? text.trusted : text.confronted, updateStory(p, { stance: value }));
  }
  if (name === 'verify_archive') {
    if (!s.labSolved || s.zone !== 'core') return result(false, text.needCoreTerminal);
    if (!s.escape.waferRead) return result(false, text.needWafer);
    if (!['evacuation', 'copy', 'quarantine'].every(id => s.documents.includes(id as DocumentId))) return result(false, text.missingRecords);
    const order = value.split(',');
    if (order.length !== 3 || new Set(order).size !== 3 || !order.every(id => EVENTS.includes(id as EventId))) return result(false, text.threeEvents);
    if (value !== 'copy,quarantine,cut') return wrong(text.wrongOrder);
    return result(true, text.verified, updateStory(p, { order: [...EVENTS], archiveVerified: true }));
  }
  if (!s.archiveVerified || !s.documents.includes('consent') || s.stance === 'undecided' || s.zone !== 'core') return result(false, text.protocolLocked);
  if (value !== 'preserve' && value !== 'erase') return result(false, text.unknownProtocol);
  if (s.escape.finalRoute !== value) return result(false, text.routeMismatch);
  return result(true, value === 'preserve' ? text.preserved : text.erased, updateStory(p, { protocol: value }));
}
export function compactMemory(p: Progress): string {
  const s = p.story;
  return t().rules.memory({ zone: s.zone, documents: s.documents.join('|'), circuit: s.labSolved ? null : s.dials.join(''), optics: s.escape.opticsSolved, wafer: s.escape.waferRead,
    custody: s.escape.finalRoute, stance: s.stance, protocol: s.protocol, copy: s.documents.includes('copy'), echo: echoDialogue('contradiction', p) });
}
