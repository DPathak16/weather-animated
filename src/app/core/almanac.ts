import { t as tr } from './i18n';
import { getMoonIllumination, getMoonPosition, getPosition } from 'suncalc';

import { MoonView, moonView } from './moon';
import type { ForecastResponse } from './weather.models';
import { clockTime, longDate } from './weather-theme-util';

const MINUTE = 60_000;
const DAY = 86_400_000;
/** The moon's centre is on the horizon (with refraction and parallax) at about +0.13°. */
const MOON_HORIZON = 0.133;

/** The local time "2026-12-20T07:47" of an instant, at a place's offset from UTC. */
export function localIso(t: number, offsetSec: number): string {
  return new Date(t + offsetSec * 1000).toISOString().slice(0, 16);
}

/** The instant of local midnight at the start of the place's day that contains `t`. */
export function localMidnight(t: number, offsetSec: number): number {
  const local = t + offsetSec * 1000;
  return local - (((local % DAY) + DAY) % DAY) - offsetSec * 1000;
}

/** "7:15–8:20 AM", or "11:30 AM–12:40 PM" when the range crosses noon. */
export function clockRange(fromIso: string, toIso: string): string {
  const a = clockTime(fromIso);
  const b = clockTime(toIso);
  const [ta, pa] = a.split(' ');
  const [tb, pb] = b.split(' ');
  return pa === pb ? `${ta}–${tb} ${pb}` : `${a}–${b}`;
}

/** Times when `alt(t)` crosses `level`, found every `step` and then narrowed down. */
function crossings(alt: (t: number) => number, start: number, end: number, level: number, step: number) {
  const out: { t: number; rising: boolean }[] = [];
  let t0 = start;
  let a0 = alt(t0) - level;
  for (let t1 = start + step; t1 <= end; t1 += step) {
    const a1 = alt(t1) - level;
    if (a0 < 0 !== a1 < 0) {
      let lo = t0;
      let hi = t1;
      let alo = a0;
      for (let k = 0; k < 18; k++) {
        const mid = (lo + hi) / 2;
        const am = alt(mid) - level;
        if (am < 0 === alo < 0) {
          lo = mid;
          alo = am;
        } else hi = mid;
      }
      out.push({ t: (lo + hi) / 2, rising: a1 > a0 });
    }
    t0 = t1;
    a0 = a1;
  }
  return out;
}

const PHASES: [number, string][] = [
  [0.0339, 'New moon'],
  [0.216, 'Waxing crescent'],
  [0.284, 'First quarter'],
  [0.466, 'Waxing gibbous'],
  [0.534, 'Full moon'],
  [0.716, 'Waning gibbous'],
  [0.784, 'Last quarter'],
  [0.966, 'Waning crescent'],
  [1.01, 'New moon'],
];

/** The everyday name of a moon phase (0 new, 0.25 first quarter, 0.5 full, 0.75 last quarter). */
export function phaseName(phase: number): string {
  return tr(PHASES.find(([end]) => phase < end)![1]);
}

/** The next moment the moon is full, searched up to 31 days ahead. */
export function nextFullMoon(from: Date): Date {
  const phase = (t: number) => getMoonIllumination(new Date(t)).phase;
  const step = 3 * 3_600_000;
  let t0 = from.getTime();
  let p0 = phase(t0);
  for (let t1 = t0 + step; t1 < t0 + 31 * DAY; t1 += step) {
    const p1 = phase(t1);
    if (p0 < 0.5 && p1 >= 0.5) {
      let lo = t1 - step;
      let hi = t1;
      for (let k = 0; k < 16; k++) {
        const mid = (lo + hi) / 2;
        if (phase(mid) < 0.5) lo = mid;
        else hi = mid;
      }
      return new Date((lo + hi) / 2);
    }
    p0 = p1;
  }
  return new Date(t0 + 29.53 * DAY);
}

export interface MoonPanel {
  /** "Waxing gibbous". */
  name: string;
  /** Lit part of the disc, 0–100 %. */
  lit: number;
  /** Moonrise and moonset today, such as "1:12 PM"; null when the moon doesn't rise or set today. */
  rise: string | null;
  set: string | null;
  /** "Full moon today", or "Next full moon Thu, Dec 24 (in 4 days)". */
  fullNote: string;
  /** How the moon looks from the place now, for the picture. */
  view: MoonView;
}

/** Tonight's moon for the forecast's place: phase, rise and set, and the next full moon. */
export function moonPanel(f: ForecastResponse, now = new Date()): MoonPanel | null {
  const { latitude: lat, longitude: lon, utc_offset_seconds: offset } = f;
  if (lat == null || lon == null || offset == null) return null;
  const t = now.getTime();
  const start = localMidnight(t, offset);
  const moonAlt = (x: number) => getMoonPosition(new Date(x), lat, lon).altitude;
  const cross = crossings(moonAlt, start, start + DAY, MOON_HORIZON, 10 * MINUTE);
  const rise = cross.find((c) => c.rising);
  const set = cross.find((c) => !c.rising);
  const illum = getMoonIllumination(now);
  const full = nextFullMoon(now);
  let last = nextFullMoon(new Date(t - 31 * DAY));
  if (last.getTime() < t - 25 * DAY) last = nextFullMoon(new Date(last.getTime() + DAY));
  const days = (full.getTime() - t) / DAY;
  const fullDay = localIso(full.getTime(), offset);
  const dayOf = (x: number) => localIso(x, offset).slice(0, 10);
  const today = dayOf(t);
  let fullNote: string;
  if (dayOf(full.getTime()) === today || (last.getTime() <= t && dayOf(last.getTime()) === today)) fullNote = tr('Full moon today');
  else if (last.getTime() <= t && dayOf(last.getTime()) === dayOf(t - DAY)) fullNote = tr('Full moon was last night');
  else {
    const n = Math.max(1, Math.round(days));
    fullNote = tr(n === 1 ? 'Next full moon {date} (in 1 day)' : 'Next full moon {date} (in {n} days)', { date: longDate(fullDay), n });
  }
  return {
    name: phaseName(illum.phase),
    lit: Math.round(illum.fraction * 100),
    rise: rise ? clockTime(localIso(rise.t, offset)) : null,
    set: set ? clockTime(localIso(set.t, offset)) : null,
    fullNote,
    view: moonView(now, lat, lon),
  };
}

export interface LightWindow {
  kind: 'golden' | 'blue';
  /** "7:15–8:20 AM". */
  range: string;
  morning: boolean;
}

/**
 * Today's golden hours (sun between 4° below and 6° above the horizon: warm, soft light) and blue
 * hours (4° to 6° below: deep blue twilight), in order through the day.
 */
export function lightWindows(f: ForecastResponse, now = new Date()): LightWindow[] {
  const { latitude: lat, longitude: lon, utc_offset_seconds: offset } = f;
  if (lat == null || lon == null || offset == null) return [];
  const start = localMidnight(now.getTime(), offset);
  const step = 2 * MINUTE;
  const kindAt = (t: number): LightWindow['kind'] | null => {
    const a = getPosition(new Date(t), lat, lon).altitude;
    if (a >= -4 && a <= 6) return 'golden';
    if (a >= -6 && a < -4) return 'blue';
    return null;
  };
  const windows: LightWindow[] = [];
  let runKind = kindAt(start);
  let runStart = start;
  for (let t = start + step; t <= start + DAY; t += step) {
    const k = t >= start + DAY ? null : kindAt(t);
    if (k !== runKind) {
      if (runKind && t - runStart >= 4 * MINUTE) {
        const from = localIso(runStart, offset);
        const to = localIso(t, offset);
        const mid = localIso((runStart + t) / 2, offset);
        windows.push({ kind: runKind, range: clockRange(from, to), morning: Number(mid.slice(11, 13)) < 12 });
      }
      runKind = k;
      runStart = t;
    }
  }
  return windows;
}
