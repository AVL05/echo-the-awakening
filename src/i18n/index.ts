// Framework-free so the inference worker can import it. React components use ./react.
import { createStore } from 'zustand/vanilla';
import { es } from './es/index';
import { en } from './en/index';

export const LOCALES = ['es', 'en'] as const;
export type Locale = typeof LOCALES[number];
export type LocaleChoice = Locale | 'auto';
export type Messages = typeof es;
/** Spanish is the base language and the fallback for unsupported browser preferences. */
export const BASE_LOCALE: Locale = 'es';
/** Kept apart from the game save: restarting the chapter must not change the language. */
export const LOCALE_KEY = 'echo.locale';
export const LOCALE_NAMES: Record<Locale, string> = { es: 'Español', en: 'English' };
export const DICTIONARIES: Record<Locale, Messages> = { es, en };

export const isLocale = (value: unknown): value is Locale => LOCALES.includes(value as Locale);

export function detectLocale(languages: readonly string[]): Locale {
  for (const tag of languages) {
    const primary = String(tag).toLowerCase().split('-')[0];
    if (isLocale(primary)) return primary;
  }
  return BASE_LOCALE;
}

function browserLanguages(): readonly string[] {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return [];
  return navigator.languages?.length ? navigator.languages : navigator.language ? [navigator.language] : [];
}

export function readChoice(storage: () => Pick<Storage, 'getItem'> = () => localStorage): LocaleChoice {
  try { const saved = storage().getItem(LOCALE_KEY); return isLocale(saved) ? saved : 'auto'; }
  catch { return 'auto'; }
}

const resolve = (choice: LocaleChoice) => choice === 'auto' ? detectLocale(browserLanguages()) : choice;
const initialChoice: LocaleChoice = typeof window === 'undefined' ? 'auto' : readChoice();
export const localeStore = createStore<{ choice: LocaleChoice; locale: Locale }>(() => ({ choice: initialChoice, locale: resolve(initialChoice) }));

export const getLocale = () => localeStore.getState().locale;
/** Current dictionary. Read it when the text is produced, never at module load. */
export const t = () => DICTIONARIES[getLocale()];

export function onLocaleChange(listener: () => void) {
  return localeStore.subscribe((next, previous) => { if (next.locale !== previous.locale) listener(); });
}

export function setLocaleChoice(choice: LocaleChoice) {
  try {
    if (choice === 'auto') localStorage.removeItem(LOCALE_KEY);
    else localStorage.setItem(LOCALE_KEY, choice);
  } catch { /* The choice still applies to this session. */ }
  localeStore.setState({ choice, locale: resolve(choice) });
}

/** The worker has no storage or preference of its own: each request carries the page's language. */
export function applyLocale(locale: unknown) {
  localeStore.setState({ locale: isLocale(locale) ? locale : BASE_LOCALE });
}

if (typeof window !== 'undefined') window.addEventListener?.('languagechange', () => {
  const { choice } = localeStore.getState();
  if (choice === 'auto') localeStore.setState({ locale: resolve(choice) });
});
