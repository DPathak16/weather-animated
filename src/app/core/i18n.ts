import { Pipe, PipeTransform } from '@angular/core';

export type Lang = 'en' | 'es' | 'fr' | 'hi';

/** The languages offered, each named in itself. */
export const LANGS: { code: Lang; name: string }[] = [
  { code: 'en', name: 'English' },
  { code: 'es', name: 'Español' },
  { code: 'fr', name: 'Français' },
  { code: 'hi', name: 'हिन्दी' },
];

/** Translations keyed by the English text; anything missing shows in English. Each loads when first chosen. */
const DICTS: Partial<Record<Lang, Record<string, string>>> = { en: {} };
const LOADERS: Record<Exclude<Lang, 'en'>, () => Promise<{ default: Record<string, string> }>> = {
  es: () => import('./i18n/es'),
  fr: () => import('./i18n/fr'),
  hi: () => import('./i18n/hi'),
};

/** Fetches a language's translations, once. */
export async function loadLang(lang: Lang): Promise<void> {
  if (!DICTS[lang]) DICTS[lang] = (await LOADERS[lang as Exclude<Lang, 'en'>]()).default;
}
const LOCALES: Record<Lang, string> = { en: 'en-US', es: 'es-ES', fr: 'fr-FR', hi: 'hi-IN' };

let current: Lang = 'en';

export const isLang = (v: unknown): v is Lang => LANGS.some((l) => l.code === v);

/** The browser's language, if it's one of ours. */
export function browserLang(): Lang {
  const code = (typeof navigator !== 'undefined' ? navigator.language : 'en').slice(0, 2).toLowerCase();
  return isLang(code) ? code : 'en';
}

/** Switches to a language whose translations are loaded (see loadLang). */
export function setLang(lang: Lang): void {
  current = DICTS[lang] ? lang : 'en';
  if (typeof document !== 'undefined') document.documentElement.lang = lang;
}

export function lang(): Lang {
  return current;
}

/** For dates and times: "en-US", "es-ES", "fr-FR" or "hi-IN". */
export function dateLocale(): string {
  return LOCALES[current];
}

/**
 * The text in the current language. Keys are the English text, with {name} placeholders:
 * t('Saved {city}.', { city: 'Toronto' }).
 */
export function t(key: string, params?: Record<string, string | number>): string {
  const text = DICTS[current]?.[key] ?? key;
  return params ? text.replace(/\{(\w+)\}/g, (all, k: string) => (params[k] != null ? String(params[k]) : all)) : text;
}

const fmt = (options: Intl.DateTimeFormatOptions, h: number, m = 0) =>
  new Intl.DateTimeFormat(dateLocale(), { ...options, timeZone: 'UTC' }).format(Date.UTC(2026, 0, 1, h, m));

/** A time of day as people write it: "7:05 PM", "19:05", "7:05 pm". */
export function formatClock(h: number, m: number): string {
  if (current === 'en') return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
  return fmt({ hour: 'numeric', minute: '2-digit' }, h, m);
}

/** An hour on its own: "7 PM", "19:00", "19 h", "7 pm". */
export function formatHour(h: number): string {
  if (current === 'en') return `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;
  if (current === 'es') return `${h}:00`;
  return fmt({ hour: 'numeric' }, h);
}

/** `{{ 'Text' | tr }}`, or with placeholders `{{ 'Saved {city}.' | tr: { city: name } }}`. */
@Pipe({ name: 'tr', standalone: true, pure: false })
export class TrPipe implements PipeTransform {
  transform(key: string | null | undefined, params?: Record<string, string | number>): string {
    return key ? t(key, params) : '';
  }
}
