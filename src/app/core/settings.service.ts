import { Injectable, signal } from '@angular/core';

import { Units } from './units';
import { Suggestion } from './weather.models';

const UNITS_KEY = 'wa.units';
const RECENTS_KEY = 'wa.recents';
const MAX_RECENTS = 5;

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

const samePlace = (a: Suggestion, b: Suggestion) =>
  Math.abs(a.lat - b.lat) < 0.01 && Math.abs(a.lon - b.lon) < 0.01;

/** Preferences kept in the browser between visits: units and recently viewed places. */
@Injectable({ providedIn: 'root' })
export class SettingsService {
  readonly units = signal<Units>(read<Units>(UNITS_KEY, 'metric') === 'imperial' ? 'imperial' : 'metric');
  readonly recents = signal<Suggestion[]>(this.validRecents(read<unknown>(RECENTS_KEY, [])));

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

  private validRecents(value: unknown): Suggestion[] {
    if (!Array.isArray(value)) return [];
    return value
      .filter(
        (p): p is Suggestion =>
          !!p && typeof p.name === 'string' && typeof p.lat === 'number' && typeof p.lon === 'number',
      )
      .map((p) => ({ name: p.name, subtitle: typeof p.subtitle === 'string' ? p.subtitle : '', lat: p.lat, lon: p.lon }))
      .slice(0, MAX_RECENTS);
  }
}
