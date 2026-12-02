import { getLocale, onLocaleChange, t } from '.';

/** index.html ships in Spanish; keep the document metadata in step with the active language. */
export function syncDocument() {
  const apply = () => {
    document.documentElement.lang = getLocale();
    document.querySelector('meta[name="description"]')?.setAttribute('content', t().description);
  };
  apply();
  return onLocaleChange(apply);
}
