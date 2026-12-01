import { ai } from './ai';
import { rules } from './rules';
import { tech } from './tech';
import { ui } from './ui';
import { world } from './world';

/** Base dictionary: its shape is the contract every other language must satisfy. */
export const es = {
  description: 'ECHO: THE AWAKENING. Despierta en una instalación abandonada. Restaura la energía. Descubre quién sigue ahí.',
  ai, rules, tech, ui, world,
};
