import { freshStory, restoreStory, storyObjective, type Story } from './story';
import { t } from '../i18n';
export type Progress = { cell: boolean; installed: boolean; power: boolean; door: boolean; complete: boolean; story: Story };
export type Command = 'diagnose' | 'restore' | 'unlock';
export type CommandResponse = { progress: Progress; text: string };
export const INITIAL: Progress = { cell: false, installed: false, power: false, door: false, complete: false, story: freshStory() };
export const SAVE_KEY = 'echo.awakening.v1';

export function restoreSave(raw: string | null): Progress {
  try {
    if (raw && raw.length > 65536) return { ...INITIAL };
    const value: unknown = JSON.parse(raw ?? 'null');
    if (!value || typeof value !== 'object') return { ...INITIAL };
    const p = value as Record<string, unknown>;
    const cell = p.cell === true;
    let installed = cell && (p.installed === true || p.power === true);
    let power = installed && p.power === true;
    let door = power && p.door === true;
    let story = restoreStory(p.story, door, cell, installed);
    if (installed && !story.escape.powerRouted) {
      installed = power = door = false;
      story = restoreStory(p.story, door, cell, installed);
    }
    return { cell, installed, power, door, story, complete: door && story.protocol !== 'none' && p.complete === true };
  } catch { return { ...INITIAL }; }
}

export function executeCommand(command: Command, progress: Progress): CommandResponse {
  const text = t().rules.commands;
  switch (command) {
    case 'diagnose': return { progress, text: progress.power ? text.diagnoseStable : text.diagnoseDown };
    case 'restore': return progress.cell && progress.story.escape.powerRouted
      ? { progress: { ...progress, installed: true, power: true }, text: text.restored }
      : { progress, text: text.restoreBlocked };
    case 'unlock': return progress.power
      ? { progress: { ...progress, door: true }, text: text.unlocked }
      : { progress, text: text.unlockBlocked };
  }
}

export function objective(p: Progress): string {
  const text = t().rules.objective;
  if (p.complete) return text.complete;
  const next = storyObjective(p);
  if (next) return next;
  if (p.power) return text.authorise;
  if (p.installed) return text.reactivate;
  if (p.cell) return text.connect;
  return text.findCell;
}

export function checkpointMessage(p: Progress): string {
  const text = t().rules.checkpoint;
  if (p.story.protocol === 'erase') return text.erased;
  if (!p.cell && !p.story.escape.inventory.includes('badge')) return text.awake;
  return text.recovered(objective(p));
}
