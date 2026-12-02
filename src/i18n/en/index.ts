import type { es } from '../es';
import { ai } from './ai';
import { rules } from './rules';
import { tech } from './tech';
import { ui } from './ui';
import { world } from './world';

export const en: typeof es = {
  description: 'ECHO: THE AWAKENING. Wake up in an abandoned facility. Restore the power. Find out who is still there.',
  ai, rules, tech, ui, world,
};
