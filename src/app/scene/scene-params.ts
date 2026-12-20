import type { ForecastResponse } from '../core/weather.models';
import { themeFromOpenMeteo } from '../core/weather-theme-util';
import { SceneParams, clamp } from './scene-types';

/** The scene shown before any city is chosen: a mild, mostly clear morning. */
export const DEFAULT_SCENE: SceneParams = {
  theme: 'clear',
  isNight: false,
  code: 1,
  windKmh: 10,
  tempC: 18,
  arc: 0.35,
  moonPhase: 0.5,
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

/** Moon phase from 0 (new) through 0.5 (full) to 1, counted from a known new moon. */
export function moonPhase(date: Date): number {
  const knownNewMoon = Date.UTC(2000, 0, 6, 18, 14);
  const synodicMonthDays = 29.530588853;
  const days = (date.getTime() - knownNewMoon) / 86_400_000;
  return (((days / synodicMonthDays) % 1) + 1) % 1;
}

/**
 * How far through its day (sunrise to sunset) or night (sunset to sunrise) the place is, 0 to 1.
 * Open-Meteo gives local times without an offset; they are all read the same way, so the
 * differences between them are right.
 */
export function skyArc(f: ForecastResponse): number {
  const now = Date.parse(f.current.time);
  const rise = Date.parse(f.daily.sunrise?.[0] ?? '');
  const set = Date.parse(f.daily.sunset?.[0] ?? '');
  if (![now, rise, set].every(Number.isFinite) || set <= rise) return DEFAULT_SCENE.arc;

  const dayLength = set - rise;
  if (f.current.is_day !== 0) return clamp((now - rise) / dayLength, 0, 1);

  const nightLength = 86_400_000 - dayLength;
  if (now >= set) return clamp((now - set) / nightLength, 0, 1);
  return clamp(1 - (rise - now) / nightLength, 0, 1);
}

export function sceneParamsFrom(f: ForecastResponse, now = new Date()): SceneParams {
  const isDay = f.current.is_day !== 0;
  return {
    theme: themeFromOpenMeteo(f.current.weather_code, isDay),
    isNight: !isDay,
    code: f.current.weather_code,
    windKmh: f.current.wind_speed_10m,
    tempC: f.current.temperature_2m,
    arc: skyArc(f),
    moonPhase: moonPhase(now),
  };
}
