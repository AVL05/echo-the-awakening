import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Root, { TOUCH_ONLY_QUERY } from '../src/Root';

afterEach(() => vi.unstubAllGlobals());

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
});
