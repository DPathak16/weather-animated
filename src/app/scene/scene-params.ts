import { getPosition } from 'suncalc';

import { MoonView, forecastInstant, moonView } from '../core/moon';
import type { ForecastResponse } from '../core/weather.models';
import { themeFromOpenMeteo } from '../core/weather-theme-util';
import { SceneParams, clamp, lerp } from './scene-types';

/** Before any place is chosen there is no moon in the sky. */
const NO_MOON: MoonView = { fraction: 0.75, phase: 0.35, litAngle: 0, faceAngle: 0, arc: -1, altitude: -10 };

/** The scene shown before any city is chosen: a mild, mostly clear morning. */
export const DEFAULT_SCENE: SceneParams = {
  theme: 'clear',
  isNight: false,
  code: 1,
  windKmh: 10,
  tempC: 18,
  arc: 0.35,
  moon: NO_MOON,
  mirrored: false,
};

/** How hard it rains or snows for a WMO code: 0 none, 1 light, 2 moderate, 3 heavy. */
export function precipitationLevel(code: number): 0 | 1 | 2 | 3 {
  if ([51, 56, 61, 66, 71, 77, 80, 85].includes(code)) return 1;
  if ([53, 63, 73, 81, 95].includes(code)) return 2;
  if ([55, 57, 65, 67, 75, 82, 86, 96, 99].includes(code)) return 3;
  return 0;
}

/** Roughly how much of the sky is cloud for a WMO code, from 0 to 1. */
export function cloudCover(code: number): number {
  if (code === 0) return 0.08;
  if (code === 1) return 0.25;
  if (code === 2) return 0.5;
  if (code === 3) return 1;
  if (code === 45 || code === 48) return 0.6;
  return 0.9;
}

/**
 * The real moon over the forecast's place at `date`. Without the place's coordinates it's the
 * textbook moon, following the night's arc like the sun follows the day's.
 */
export function moonFor(f: ForecastResponse, date: Date, nightArc: number): MoonView {
  const view = moonView(date, f.latitude, f.longitude);
  if (f.latitude == null || f.longitude == null) return { ...view, arc: nightArc };
  return view;
}

/**
 * How far through its day (sunrise to sunset) or night (sunset to sunrise) the place is, 0 to 1.
 * Open-Meteo gives local times without an offset; they are all read the same way, so the
 * differences between them are right.
 */
export function skyArc(f: ForecastResponse): number {
  return skyArcAt(f.current.time, f.current.is_day !== 0, f.daily);
}

/** The same, for any local time in the forecast, using that day's sunrise and sunset. */
export function skyArcAt(time: string, isDay: boolean, daily: ForecastResponse['daily']): number {
  const day = Math.max(0, daily.time.indexOf(time.slice(0, 10)));
  const now = Date.parse(time);
  const rise = Date.parse(daily.sunrise?.[day] ?? '');
  const set = Date.parse(daily.sunset?.[day] ?? '');
  if (![now, rise, set].every(Number.isFinite) || set <= rise) return DEFAULT_SCENE.arc;

  const dayLength = set - rise;
  if (isDay) return clamp((now - rise) / dayLength, 0, 1);

  const nightLength = 86_400_000 - dayLength;
  if (now >= set) return clamp((now - set) / nightLength, 0, 1);
  return clamp(1 - (rise - now) / nightLength, 0, 1);
}

/** Rain or showers that a rainbow can come from (not snow, freezing rain or storms). */
const RAIN_CODES = [51, 53, 55, 61, 63, 65, 80, 81, 82];

/**
 * How likely a rainbow is, 0 to 1: the sun out after rain in the last two hours, or sunny
 * showers, by day with the sun between 2° and 42° up (above 42° the bow is below the horizon).
 */
export function rainbowAt(f: ForecastResponse, time: string, code: number, isDay: boolean, moment: Date): number {
  if (!isDay || f.latitude == null || f.longitude == null) return 0;
  const h = f.hourly;
  const i = h.time.indexOf(`${time.slice(0, 13)}:00`);
  const rainedJustNow = i > 0 && [1, 2].some((k) => i - k >= 0 && RAIN_CODES.includes(h.weather_code[i - k]));
  const sunnyShowers = code === 80 || code === 81;
  if (!sunnyShowers && !(code <= 2 && rainedJustNow)) return 0;
  const alt = getPosition(moment, f.latitude, f.longitude).altitude;
  if (alt < 2 || alt > 42) return 0;
  return clamp((42 - alt) / 8, 0, 1) * clamp((alt - 2) / 3, 0, 1) * (sunnyShowers ? 0.75 : 1);
}

export function sceneParamsFrom(f: ForecastResponse, now = new Date()): SceneParams {
  const isDay = f.current.is_day !== 0;
  const arc = skyArc(f);
  const moment = forecastInstant(f, f.current.time) ?? now;
  return {
    theme: themeFromOpenMeteo(f.current.weather_code, isDay),
    isNight: !isDay,
    code: f.current.weather_code,
    windKmh: f.current.wind_speed_10m,
    tempC: f.current.temperature_2m,
    arc,
    moon: moonFor(f, now, arc),
    mirrored: (f.latitude ?? 0) < 0,
    rainbow: rainbowAt(f, f.current.time, f.current.weather_code, isDay, moment),
    at: moment.getTime(),
  };
}

/** An Open-Meteo local time such as "2026-12-20T07:00", moved on by some minutes. */
export function addMinutes(time: string, minutes: number): string {
  return new Date(Date.parse(`${time.slice(0, 16)}Z`) + Math.round(minutes) * 60_000).toISOString().slice(0, 16);
}

const minutesBetween = (from: string, to: string) => (Date.parse(`${to.slice(0, 16)}Z`) - Date.parse(`${from.slice(0, 16)}Z`)) / 60_000;

/** Whether it's daytime at a local time, by that day's sunrise and sunset; null if they're missing. */
function daylightAt(time: string, daily: ForecastResponse['daily']): boolean | null {
  const day = daily.time.indexOf(time.slice(0, 10));
  const now = Date.parse(time);
  const rise = Date.parse(daily.sunrise?.[day] ?? '');
  const set = Date.parse(daily.sunset?.[day] ?? '');
  if (day < 0 || ![now, rise, set].every(Number.isFinite)) return null;
  return now >= rise && now < set;
}

interface Moment {
  /** Local time, such as "2026-12-20T19:40". */
  time: string;
  code: number;
  tempC: number;
  windKmh: number;
  /** Day or night by the forecast's hourly flag, if sunrise and sunset aren't known. */
  isDayFallback: boolean;
}

/** The scene at one local time, with day and night turning over at the real sunrise and sunset. */
function sceneAt(f: ForecastResponse, m: Moment, now: Date): SceneParams {
  const isDay = daylightAt(m.time, f.daily) ?? m.isDayFallback;
  const arc = skyArcAt(m.time, isDay, f.daily);
  // The real moment that time stands for; without the place's UTC offset, counted on from now.
  const hoursAhead = minutesBetween(f.current.time, m.time) / 60;
  const moment = forecastInstant(f, m.time) ?? new Date(now.getTime() + (Number.isFinite(hoursAhead) ? hoursAhead : 0) * 3_600_000);
  return {
    theme: themeFromOpenMeteo(m.code, isDay),
    isNight: !isDay,
    code: m.code,
    windKmh: m.windKmh,
    tempC: m.tempC,
    arc,
    moon: moonFor(f, moment, arc),
    mirrored: (f.latitude ?? 0) < 0,
    rainbow: rainbowAt(f, m.time, m.code, isDay, moment),
    at: moment.getTime(),
  };
}

/**
 * The scene at any point of the hourly forecast: `index` is a position in the hourly arrays, and
 * can fall between hours. The sun and moon move on minute by minute and the temperature and wind
 * blend from one hour to the next, while the weather is that of the nearest hour.
 */
export function sceneParamsAt(f: ForecastResponse, index: number, now = new Date()): SceneParams {
  const h = f.hourly;
  const last = h.time.length - 1;
  const p = clamp(index, 0, last);
  const i = Math.floor(p);
  const j = Math.min(i + 1, last);
  const along = p - i;
  const near = Math.round(p);
  const wind = (k: number) => h.wind_speed_10m?.[k] ?? f.current.wind_speed_10m;
  return sceneAt(
    f,
    {
      time: addMinutes(h.time[i], along * 60),
      code: h.weather_code[near],
      tempC: lerp(h.temperature_2m[i], h.temperature_2m[j], along),
      windKmh: lerp(wind(i), wind(j), along),
      isDayFallback: h.is_day[near] !== 0,
    },
    now,
  );
}

/** The local time `offset` hours along the 24-hour strip that starts at hourly index `start`. */
export function timelapseTime(f: ForecastResponse, start: number, offset: number): string {
  const next = Math.min(start + 1, f.hourly.time.length - 1);
  if (offset <= 0) return f.current.time;
  if (offset < 1) return addMinutes(f.current.time, minutesBetween(f.current.time, f.hourly.time[next]) * offset);
  return addMinutes(f.hourly.time[start], offset * 60);
}

/**
 * The time-lapse scene `offset` hours along the 24-hour strip that starts at hourly index
 * `start`: 0 is now, 1 the next hour's column and so on, gliding smoothly in between. From now
 * to the next hour it blends from the current conditions.
 */
export function timelapseScene(f: ForecastResponse, start: number, offset: number, now = new Date()): SceneParams {
  if (offset <= 0) return sceneParamsFrom(f, now);
  if (offset >= 1) return sceneParamsAt(f, start + offset, now);
  const h = f.hourly;
  const c = f.current;
  const next = Math.min(start + 1, h.time.length - 1);
  const ahead = offset >= 0.5;
  return sceneAt(
    f,
    {
      time: timelapseTime(f, start, offset),
      code: ahead ? h.weather_code[next] : c.weather_code,
      tempC: lerp(c.temperature_2m, h.temperature_2m[next], offset),
      windKmh: lerp(c.wind_speed_10m, h.wind_speed_10m?.[next] ?? c.wind_speed_10m, offset),
      isDayFallback: ahead ? h.is_day[next] !== 0 : c.is_day !== 0,
    },
    now,
  );
}
