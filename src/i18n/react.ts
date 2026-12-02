import { useStore } from 'zustand';
import { DICTIONARIES, localeStore } from '.';

/** Re-renders the component, including 3D signs, when the language changes. */
export function useText() {
  return DICTIONARIES[useStore(localeStore, s => s.locale)];
}
export const useLocale = () => useStore(localeStore, s => s.locale);
export const useLocaleChoice = () => useStore(localeStore, s => s.choice);
