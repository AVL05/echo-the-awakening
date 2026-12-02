import type { Progress } from './progress';
import { t } from '../i18n';

// Names and descriptions live in the dictionaries, keyed by these IDs.
export const ITEMS = {
  badge: { zone: 'containment' },
  cell: { zone: 'containment' },
  fuse: { zone: 'containment' },
  crank: { zone: 'lab' },
  lens: { zone: 'lab' },
  wafer: { zone: 'core' },
} as const;
export type ItemId = keyof typeof ITEMS;
export const MECHANISMS = ['locker', 'relay', 'cabinet', 'optics', 'reader', 'continuity', 'clock', 'secret'] as const;
export type Mechanism = typeof MECHANISMS[number];
export type Incident = 'awakening' | 'blackout' | 'interference' | 'security';
export const INCIDENTS: Incident[] = ['awakening', 'blackout', 'interference', 'security'];
export type HintStage = 'locker' | 'power' | 'lab' | 'optics' | 'archive' | 'continuity';
export type EscapeState = {
  version: 2; inventory: ItemId[]; locker: boolean; cellDocked: boolean; fuseInstalled: boolean; powerRouted: boolean;
  cabinetOpen: boolean; lensInstalled: boolean; mirrors: string; opticsSolved: boolean; waferRead: boolean;
  finalRoute: 'none' | 'preserve' | 'erase'; secret: boolean; events: Incident[]; hints: Partial<Record<HintStage, number>>;
};
export function freshEscape(): EscapeState {
  return { version: 2, inventory: [], locker: false, cellDocked: false, fuseInstalled: false, powerRouted: false,
    cabinetOpen: false, lensInstalled: false, mirrors: '111', opticsSolved: false, waferRead: false, finalRoute: 'none', secret: false, events: [], hints: {} };
}
export function updateEscape(p: Progress, patch: Partial<EscapeState>): Progress {
  const e = p.story.escape;
  return { ...p, story: { ...p.story, escape: { ...e, ...patch, ...(e.opticsSolved ? { mirrors: e.mirrors } : {}) } } };
}

export function traceBeam(mirrors: string) {
  const path: [number, number][] = [[-1, 1]];
  let x = -1, y = 1, dx = 1, dy = 0;
  const visited = new Set<string>();
  for (let steps = 0; steps < 20; steps++) {
    x += dx; y += dy; path.push([x, y]);
    if (x < 0 || x > 2 || y < 0 || y > 2) return { path, human: x === 2 && y === 3 };
    const key = `${x},${y},${dx},${dy}`;
    if (visited.has(key)) break;
    visited.add(key);
    const index = x === 1 && y === 1 ? 0 : x === 1 && y === 0 ? 1 : x === 2 && y === 0 ? 2 : -1;
    if (index >= 0) [dx, dy] = mirrors[index] === '0' ? [-dy, -dx] : [dy, dx];
  }
  return { path, human: false };
}

export function restoreEscape(value: unknown, earned: { cell: boolean; installed: boolean; labSolved: boolean; archiveVerified: boolean; protocol: string }): EscapeState {
  const e = freshEscape();
  if (value === undefined) {
    // Earlier chapters have already earned their open rooms and endings.
    e.locker = earned.cell || earned.installed; e.cellDocked = e.fuseInstalled = e.powerRouted = earned.installed;
    e.cabinetOpen = e.lensInstalled = e.opticsSolved = earned.labSolved; e.mirrors = earned.labSolved ? '001' : '111';
    e.waferRead = earned.archiveVerified;
    e.inventory = e.locker ? ['badge', ...(earned.installed ? [] : ['fuse' as const])] : [];
    if (earned.labSolved) e.inventory.push('crank', ...(earned.archiveVerified ? [] : ['wafer' as const]));
    e.finalRoute = earned.protocol === 'preserve' || earned.protocol === 'erase' ? earned.protocol : 'none';
    if (e.locker || earned.labSolved) e.events = [...INCIDENTS];
    return e;
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return e;
  const raw = value as Record<string, unknown>;
  e.inventory = Array.isArray(raw.inventory) ? [...new Set(raw.inventory.filter((id): id is ItemId => typeof id === 'string' && id !== 'cell' && Object.hasOwn(ITEMS, id)))] : [];
  e.locker = raw.locker === true && e.inventory.includes('badge');
  e.cellDocked = earned.cell && e.locker && raw.cellDocked === true;
  e.fuseInstalled = e.locker && raw.fuseInstalled === true;
  e.powerRouted = e.cellDocked && e.fuseInstalled && raw.powerRouted === true;
  e.cabinetOpen = earned.installed && raw.cabinetOpen === true && e.inventory.includes('crank');
  e.lensInstalled = e.cabinetOpen && raw.lensInstalled === true;
  e.mirrors = typeof raw.mirrors === 'string' && /^[01]{3}$/.test(raw.mirrors) ? raw.mirrors : '111';
  e.opticsSolved = e.lensInstalled && raw.opticsSolved === true && traceBeam(e.mirrors).human;
  e.waferRead = e.opticsSolved && raw.waferRead === true;
  e.inventory = e.inventory.filter(id => id === 'badge' || (id === 'crank' && earned.installed) || (id === 'fuse' && e.locker && !e.fuseInstalled) || (id === 'lens' && e.cabinetOpen && !e.lensInstalled) || (id === 'wafer' && e.opticsSolved && !e.waferRead));
  e.finalRoute = earned.archiveVerified && e.waferRead && (raw.finalRoute === 'preserve' || raw.finalRoute === 'erase') ? raw.finalRoute : 'none';
  e.secret = e.lensInstalled && raw.secret === true;
  e.events = Array.isArray(raw.events) ? [...new Set(raw.events.filter((id): id is Incident => INCIDENTS.includes(id as Incident)))] : [];
  if (raw.hints && typeof raw.hints === 'object') for (const stage of ['locker', 'power', 'lab', 'optics', 'archive', 'continuity'] as const) {
    const level = (raw.hints as Record<string, unknown>)[stage];
    if (typeof level === 'number' && Number.isInteger(level) && level >= 0 && level <= 2) e.hints[stage] = level;
  }
  return e;
}

export function escapeStage(p: Progress): HintStage {
  const e = p.story.escape;
  return !e.locker ? 'locker' : !p.door ? 'power' : !p.story.labSolved ? 'lab' : !e.opticsSolved ? 'optics' : !p.story.archiveVerified ? 'archive' : 'continuity';
}
export function escapeHint(p: Progress, stage = escapeStage(p)): string {
  const text = t().rules;
  if (stage === 'power' && p.story.escape.powerRouted && !p.power) return text.hintPowerOff;
  if (stage === 'power' && p.power && !p.door) return text.hintAuthorise;
  if (stage === 'continuity' && p.story.escape.finalRoute !== 'none') return text.hintConfirm;
  return text.hints[stage][p.story.escape.hints[stage] ?? 0];
}
export function requestEscapeHint(p: Progress, context = '') {
  const e = p.story.escape;
  const available: Record<HintStage, boolean> = { locker: !e.locker, power: e.locker && !p.door, lab: p.door && !p.story.labSolved, optics: p.door && !e.opticsSolved, archive: p.story.labSolved && e.opticsSolved && !p.story.archiveVerified, continuity: p.story.archiveVerified && p.story.protocol === 'none' };
  if (context && (!Object.hasOwn(available, context) || !available[context as HintStage])) return { text: t().rules.hintUnavailable, progress: p };
  const stage = context ? context as HintStage : escapeStage(p), text = escapeHint(p, stage);
  const next = updateEscape(p, { hints: { ...p.story.escape.hints, [stage]: Math.min(2, (p.story.escape.hints[stage] ?? 0) + 1) } });
  return { text, progress: { ...next, story: { ...next.story, stats: { ...next.story.stats, hints: next.story.stats.hints + 1 } } } };
}
export function escapeObjective(p: Progress): string {
  const e = p.story.escape, text = t().rules.objective;
  if (!e.locker) return e.inventory.includes('badge') ? text.badgeHeld : text.unknown;
  if (!p.cell) return text.cell;
  if (!p.power) return text.power;
  if (!p.door) return text.door;
  if (p.story.zone === 'containment' && !p.story.seenLab) return text.enterLab;
  if (!p.story.labSolved && !e.opticsSolved) return text.lab;
  if (!p.story.labSolved) return text.balance;
  if (!e.opticsSolved) return text.optics;
  if (p.story.zone === 'lab' && !p.story.seenCore) return text.enterCore;
  if (!e.waferRead) return text.wafer;
  if (!p.story.archiveVerified) return text.chronology;
  if (!p.story.documents.includes('consent')) return text.consent;
  if (p.story.stance === 'undecided') return text.stance;
  if (e.finalRoute === 'none') return text.route;
  return p.story.protocol === 'none' ? text.confirm : text.leave;
}
export function solvedPuzzles(p: Progress) { const e = p.story.escape; return [e.locker, e.powerRouted, p.story.labSolved, e.opticsSolved, p.story.archiveVerified, e.finalRoute !== 'none'].filter(Boolean).length; }
export function inventory(p: Progress): ItemId[] { return [...(p.cell && !p.story.escape.cellDocked && !p.installed ? ['cell' as const] : []), ...p.story.escape.inventory]; }
export function echoDialogue(topic: string, p: Progress): string {
  const text = t().rules.echo;
  if (p.story.protocol === 'erase') return text.isolated;
  if (topic === 'identity') return p.story.escape.secret ? text.identitySecret : text.identity;
  if (topic === 'incident') return p.story.archiveVerified ? text.incidentVerified : p.story.documents.includes('copy') ? text.incidentCopy : text.incident;
  if (topic === 'contradiction') return p.story.escape.waferRead ? text.contradictionWafer : p.story.documents.includes('copy') ? text.contradictionCopy : text.contradiction;
  return p.story.escape.finalRoute === 'preserve' ? text.outsidePreserve : p.story.escape.finalRoute === 'erase' ? text.outsideErase : text.outside;
}

export type EscapeOperation = 'take' | 'use' | 'locker' | 'power' | 'mirrors' | 'optics' | 'continuity' | 'secret';
export function escapeAction(name: EscapeOperation, value: string, p: Progress) {
  const e = p.story.escape, text = t().rules.escape;
  const result = (ok: boolean, text: string, progress = p) => ({ ok, text, progress });
  const wrong = (text: string) => result(false, text, { ...p, story: { ...p.story, stats: { ...p.story.stats, mistakes: p.story.stats.mistakes + 1 } } });
  if (p.complete || p.story.protocol !== 'none') return result(false, text.fixed);
  if (name === 'take') {
    if (value !== 'badge' && value !== 'crank') return result(false, text.takeElsewhere);
    if ((value === 'badge' && p.story.zone !== 'containment') || (value === 'crank' && p.story.zone !== 'lab')) return result(false, text.approach);
    if (e.inventory.includes(value)) return result(true, text.alreadyHeld);
    return result(true, t().world.items[value].detail, updateEscape(p, { inventory: [...e.inventory, value] }));
  }
  if (name === 'locker') {
    if (p.story.zone !== 'containment' || !e.inventory.includes('badge')) return result(false, text.needBadge);
    if (e.locker) return result(true, text.lockerAlready);
    if (!/^\d{4}$/.test(value)) return result(false, text.fourDigits);
    if (value !== '1704') return wrong(text.lockerWrong);
    return result(true, text.lockerOpen, updateEscape(p, { locker: true, inventory: [...e.inventory, 'fuse'] }));
  }
  if (name === 'use') {
    const [item, mechanism] = value.split(':');
    if (!Object.hasOwn(ITEMS, item) || !inventory(p).includes(item as ItemId)) return result(false, text.notInInventory);
    if (mechanism === 'relay' && p.story.zone === 'containment') {
      if (item === 'cell') return result(true, text.cellDocked, updateEscape(p, { cellDocked: true }));
      if (item === 'fuse') return result(true, text.fuseInstalled, updateEscape(p, { fuseInstalled: true, inventory: e.inventory.filter(id => id !== 'fuse') }));
    }
    if (item === 'crank' && mechanism === 'cabinet' && p.story.zone === 'lab') {
      if (e.cabinetOpen) return result(true, text.cabinetAlready);
      return result(true, text.cabinetOpen, updateEscape(p, { cabinetOpen: true, inventory: [...e.inventory, 'lens'] }));
    }
    if (item === 'lens' && mechanism === 'optics' && p.story.zone === 'lab') return result(true, text.lensInstalled, updateEscape(p, { lensInstalled: true, inventory: e.inventory.filter(id => id !== 'lens') }));
    if (item === 'wafer' && mechanism === 'reader' && p.story.zone === 'core' && e.opticsSolved) return result(true, text.waferRead, updateEscape(p, { waferRead: true, inventory: e.inventory.filter(id => id !== 'wafer') }));
    return result(false, text.wrongCoupling);
  }
  if (name === 'power') {
    if (p.story.zone !== 'containment' || !e.cellDocked || !e.fuseInstalled) return result(false, text.installFirst);
    if (e.powerRouted) return p.power ? result(true, text.bootProtected)
      : result(true, text.reconnected, { ...p, installed: true, power: true });
    if (!/^[01]{3}$/.test(value)) return result(false, text.invalidLines);
    if (value !== '101') return wrong(value[1] === '1' ? text.overload : text.incomplete);
    return result(true, text.powered, { ...updateEscape(p, { powerRouted: true }), installed: true, power: true });
  }
  if (name === 'mirrors' || name === 'optics') {
    if (p.story.zone !== 'lab' || !e.lensInstalled) return result(false, text.needLens);
    if (e.opticsSolved) return result(true, text.opticsFixed);
    if (name === 'mirrors') return /^[01]{3}$/.test(value) ? result(true, text.mirrorSet, updateEscape(p, { mirrors: value })) : result(false, text.mirrorInvalid);
    if (!traceBeam(e.mirrors).human) return wrong(text.beamMissed);
    return result(true, p.story.labSolved ? text.verifiedBalanced : text.verifiedUnbalanced, updateEscape(p, { opticsSolved: true, inventory: [...e.inventory, 'wafer'] }));
  }
  if (name === 'secret') {
    if (p.story.zone !== 'lab' || !e.lensInstalled) return result(false, text.hiddenInk);
    return result(true, text.inscription, updateEscape(p, { secret: true }));
  }
  if (p.story.zone !== 'core' || !p.story.archiveVerified || !p.story.documents.includes('consent') || p.story.stance === 'undecided') return result(false, text.continuityLocked);
  if (value === 'reset') return result(true, text.continuityReset, updateEscape(p, { finalRoute: 'none' }));
  const route = value === 'aux:human:aux' ? 'preserve' : value === 'off:none:aux' ? 'erase' : null;
  if (!route) return wrong(value.split(':')[2] !== 'aux' ? text.noExitPower : text.incompatible);
  return result(true, route === 'preserve' ? text.preservePrepared : text.erasePrepared, updateEscape(p, { finalRoute: route }));
}
