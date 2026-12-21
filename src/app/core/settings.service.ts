import { Injectable, signal } from '@angular/core';

import { ALL_SOUNDS, SoundParts } from '../scene/ambient-sound.service';
import { Lang, browserLang, isLang } from './i18n';
import { cityFor } from './seo';
import { Units } from './units';
import { Suggestion } from './weather.models';

const UNITS_KEY = 'wa.units';
const RECENTS_KEY = 'wa.recents';
const FAVORITES_KEY = 'wa.favorites';
const SOUND_KEY = 'wa.sound';
const LANG_KEY = 'wa.lang';

export interface SoundSettings {
  /** 0 to 1. */
  volume: number;
  parts: SoundParts;
}
const MAX_RECENTS = 5;
const MAX_FAVORITES = 8;

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private browsing or storage full: settings just won't be remembered.
  }
}

/**
 * Whether two places are the same: at the same spot, with the same ID, or the same city from the
 * list of cities (a city saved from a search can sit a few kilometres from the list's).
 */
export function samePlace(a: Suggestion, b: Suggestion): boolean {
  if (Math.abs(a.lat - b.lat) < 0.01 && Math.abs(a.lon - b.lon) < 0.01) return true;
  if (a.id != null && a.id === b.id) return true;
  const city = cityFor(a);
  return !!city && city === cityFor(b);
}

/** Preferences kept in the browser between visits: units, recent places and saved cities. */
@Injectable({ providedIn: 'root' })
export class SettingsService {
  readonly units = signal<Units>(read<Units>(UNITS_KEY, 'metric') === 'imperial' ? 'imperial' : 'metric');
  readonly recents = signal<Suggestion[]>(this.validPlaces(read<unknown>(RECENTS_KEY, []), MAX_RECENTS));
  readonly favorites = signal<Suggestion[]>(this.validPlaces(read<unknown>(FAVORITES_KEY, []), MAX_FAVORITES));
  readonly sound = signal<SoundSettings>(this.validSound(read<unknown>(SOUND_KEY, null)));
  /** The language chosen, or the browser's own when it's one we have. */
  readonly lang = signal<Lang>(((v) => (isLang(v) ? v : browserLang()))(read<unknown>(LANG_KEY, null)));

  setSound(sound: SoundSettings): void {
    this.sound.set(sound);
    write(SOUND_KEY, sound);
  }

  private validSound(value: unknown): SoundSettings {
    const v = (value ?? {}) as Partial<SoundSettings>;
    const volume = typeof v.volume === 'number' && v.volume >= 0 && v.volume <= 1 ? v.volume : 1;
    const parts = { ...ALL_SOUNDS };
    for (const k of Object.keys(parts) as (keyof SoundParts)[]) {
      if (typeof v.parts?.[k] === 'boolean') parts[k] = v.parts[k];
    }
    return { volume, parts };
  }

  setLang(lang: Lang): void {
    this.lang.set(lang);
    write(LANG_KEY, lang);
  }

  setUnits(units: Units): void {
    this.units.set(units);
    write(UNITS_KEY, units);
  }

  /** Puts a place at the front of the recent list (most recent first, no duplicates). */
  addRecent(place: Suggestion): void {
    const next = [place, ...this.recents().filter((p) => !samePlace(p, place))].slice(0, MAX_RECENTS);
    this.recents.set(next);
    write(RECENTS_KEY, next);
  }

  removeRecent(place: Suggestion): void {
    const next = this.recents().filter((p) => !samePlace(p, place));
    this.recents.set(next);
    write(RECENTS_KEY, next);
  }

  isFavorite(place: Suggestion): boolean {
    return this.favorites().some((p) => samePlace(p, place));
  }

  /** Saves a city, or un-saves it if it's already saved. Returns whether it's saved now. */
  toggleFavorite(place: Suggestion): boolean {
    const saved = this.isFavorite(place);
    const next = saved
      ? this.favorites().filter((p) => !samePlace(p, place))
      : [...this.favorites(), ...this.validPlaces([place], 1)].slice(-MAX_FAVORITES);
    this.favorites.set(next);
    write(FAVORITES_KEY, next);
    return !saved;
  }

  private validPlaces(value: unknown, max: number): Suggestion[] {
    if (!Array.isArray(value)) return [];
    return value
      .filter(
        (p): p is Suggestion =>
          !!p && typeof p.name === 'string' && typeof p.lat === 'number' && typeof p.lon === 'number',
      )
      .map((p) => ({
        name: p.name,
        subtitle: typeof p.subtitle === 'string' ? p.subtitle : '',
        lat: p.lat,
        lon: p.lon,
        ...(typeof p.country === 'string' && /^[A-Z]{2}$/.test(p.country) ? { country: p.country } : {}),
      }))
      .slice(0, max);
  }
}
