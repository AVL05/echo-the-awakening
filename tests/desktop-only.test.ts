import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Root, { TOUCH_ONLY_QUERY } from '../src/Root';

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

describe('desktop-only access', () => {
  it('decides from the primary pointer and hover, not from touch support or the user agent', () => {
    expect(TOUCH_ONLY_QUERY).toBe('(hover: none) and (pointer: coarse)');
  });
  it('shows phones and tablets the Spanish notice instead of the game or the local model', () => {
    const asked: string[] = [];
    vi.stubGlobal('location', { host: 'echo.test', pathname: '/' });
    vi.stubGlobal('matchMedia', (query: string) => { asked.push(query); return { matches: query === TOUCH_ONLY_QUERY }; });
    const html = renderToStaticMarkup(createElement(Root));
    expect(asked).toEqual([TOUCH_ONLY_QUERY]);
    expect(html).toContain('Necesitas un ordenador para jugar.');
    for (const requirement of ['Teclado', 'Ratón', 'GPU capaz', 'echo.test', 'Behind the System']) expect(html).toContain(requirement);
    expect(html).not.toMatch(/boot-screen|title-screen|START EXPERIENCE|300 MB/);
  });
  it('writes the notice in the language of the browser, falling back to Spanish', async () => {
    for (const [languages, locale] of [[['en-US'], 'en'], [['es-ES'], 'es'], [['fr-FR'], 'es']] as const) {
      vi.stubGlobal('window', {});
      vi.stubGlobal('navigator', { languages });
      vi.stubGlobal('location', { host: 'echo.test', pathname: '/' });
      vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === TOUCH_ONLY_QUERY }));
      // A fresh module registry picks the language exactly as a first visit does.
      vi.resetModules();
      const { default: FreshRoot } = await import('../src/Root');
      const { DICTIONARIES } = await import('../src/i18n');
      const html = renderToStaticMarkup(createElement(FreshRoot));
      const { desktopOnly, app } = DICTIONARIES[locale].ui;
      expect(html).toContain(desktopOnly.title);
      expect(html).toContain(app.explore);
      for (const { name } of desktopOnly.requirements) expect(html).toContain(name);
      expect(html).not.toMatch(/boot-screen|title-screen|START EXPERIENCE|300 MB/);
      vi.unstubAllGlobals();
    }
  });
});
