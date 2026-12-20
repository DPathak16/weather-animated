import { MoonView, forecastInstant, moonView } from '../core/moon';
import type { ForecastResponse } from '../core/weather.models';
import { themeFromOpenMeteo } from '../core/weather-theme-util';
import { SceneParams, clamp } from './scene-types';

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

export function sceneParamsFrom(f: ForecastResponse, now = new Date()): SceneParams {
  const isDay = f.current.is_day !== 0;
  const arc = skyArc(f);
  return {
    theme: themeFromOpenMeteo(f.current.weather_code, isDay),
    isNight: !isDay,
    code: f.current.weather_code,
    windKmh: f.current.wind_speed_10m,
    tempC: f.current.temperature_2m,
    arc,
    moon: moonFor(f, now, arc),
    mirrored: (f.latitude ?? 0) < 0,
  };
}

/**
 * The scene for one hour of the hourly forecast (by its index in the hourly arrays), for the
 * time-lapse. Uses the middle of the hour so the sun and moon sit between the hour marks.
 */
export function sceneParamsAt(f: ForecastResponse, index: number, now = new Date()): SceneParams {
  const h = f.hourly;
  const i = clamp(Math.round(index), 0, h.time.length - 1);
  const time = h.time[i].slice(0, 13) + ':30';
  const isDay = h.is_day[i] !== 0;
  const code = h.weather_code[i];
  // The real moment that hour stands for; without the place's UTC offset, counted on from now.
  const hoursAhead = (Date.parse(time) - Date.parse(f.current.time)) / 3_600_000;
  const moment =
    forecastInstant(f, time) ?? new Date(now.getTime() + (Number.isFinite(hoursAhead) ? hoursAhead : 0) * 3_600_000);
  const arc = skyArcAt(time, isDay, f.daily);
  return {
    theme: themeFromOpenMeteo(code, isDay),
    isNight: !isDay,
    code,
    windKmh: h.wind_speed_10m?.[i] ?? f.current.wind_speed_10m,
    tempC: h.temperature_2m[i],
    arc,
    moon: moonFor(f, moment, arc),
    mirrored: (f.latitude ?? 0) < 0,
  };
}
