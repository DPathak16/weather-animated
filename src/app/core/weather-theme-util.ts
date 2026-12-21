import { dateLocale, formatClock, formatHour, t } from './i18n';
import { MoonView, STARS_ICON, moonAt, moonIcon } from './moon';
import type { DayForecast, ForecastResponse, HourForecast, WeatherTheme } from './weather.models';

/** The animated scene for a WMO weather code, ignoring the time of day. */
function sceneForCode(code: number): Exclude<WeatherTheme, 'night'> {
  if (code === 0) return 'clear';
  if ([1, 2, 3].includes(code)) return 'cloudy';
  if ([45, 48].includes(code)) return 'fog';

  // drizzle, rain and showers, including freezing drizzle and freezing rain (they fall as rain)
  if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return 'rain';

  // snowfall, snow grains and snow showers
  if ([71, 73, 75, 77, 85, 86].includes(code)) return 'snow';

  // thunderstorms
  if ([95, 96, 99].includes(code)) return 'thunder';

  return 'cloudy';
}

/**
 * Picks the animated scene. At night a clear or mostly clear sky shows the moon and stars;
 * overcast skies, fog, rain, snow and storms keep their own scene, which the `is-night`
 * host class then darkens.
 */
export function themeFromOpenMeteo(code: number, isDay: boolean): WeatherTheme {
  if (!isDay && [0, 1, 2].includes(code)) return 'night';
  return sceneForCode(code);
}

export function weatherLabel(code: number): string {
  const map: Record<number, string> = {
    0: 'Clear sky',
    1: 'Mainly clear',
    2: 'Partly cloudy',
    3: 'Overcast',
    45: 'Fog',
    48: 'Rime fog',
    51: 'Light drizzle',
    53: 'Drizzle',
    55: 'Heavy drizzle',
    56: 'Freezing drizzle',
    57: 'Heavy freezing drizzle',
    61: 'Light rain',
    63: 'Rain',
    65: 'Heavy rain',
    66: 'Freezing rain',
    67: 'Heavy freezing rain',
    71: 'Light snow',
    73: 'Snow',
    75: 'Heavy snow',
    77: 'Snow grains',
    80: 'Light showers',
    81: 'Showers',
    82: 'Heavy showers',
    85: 'Snow showers',
    86: 'Heavy snow showers',
    95: 'Thunderstorm',
    96: 'Thunderstorm + hail',
    99: 'Thunderstorm + heavy hail',
  };
  return t(map[code] ?? 'Unknown');
}

/** The animated Meteocons icon for a WMO weather code, by day or by night. */
export function weatherIcon(code: number, isDay = true, moon?: MoonView | null): string {
  // A clear night shows the real moon as it looks, or just stars while the moon is down.
  if (code === 0 && !isDay && moon) return moon.altitude > 0 ? moonIcon(moon) : STARS_ICON;
  const dn = isDay ? 'day' : 'night';
  let name: string;
  if (code === 0) name = `clear-${dn}`;
  else if (code === 1 || code === 2) name = `partly-cloudy-${dn}`;
  else if (code === 3) name = `overcast-${dn}`;
  else if (code === 45 || code === 48) name = `fog-${dn}`;
  else if (code === 51) name = `partly-cloudy-${dn}-drizzle`;
  else if (code === 53 || code === 55) name = 'drizzle';
  else if ([56, 57, 66, 67].includes(code)) name = 'sleet';
  else if (code === 61 || code === 63 || code === 65) name = 'rain';
  else if ([71, 73, 75].includes(code)) name = 'snow';
  else if (code === 77) name = 'snowflake';
  else if (code >= 80 && code <= 82) name = `partly-cloudy-${dn}-rain`;
  else if (code === 85 || code === 86) name = `partly-cloudy-${dn}-snow`;
  else if (code === 95) name = `thunderstorms-${dn}-rain`;
  else if (code === 96 || code === 99) name = 'hail';
  else name = 'not-available';
  return `icons/${name}.svg`;
}

/**
 * Reads an Open-Meteo date such as "2026-12-20" as a local calendar date.
 * `new Date("2026-12-20")` would mean midnight UTC, which shows as the previous day
 * for anyone west of Greenwich.
 */
function parseCalendarDate(isoDate: string): Date {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** "Today" for the first forecast day, then short weekday names such as "Sat". */
export function dayName(isoDate: string, index: number): string {
  if (index === 0) return t('Today');
  return weekdayShort(isoDate);
}

/** A short weekday such as "Sat" (or "sáb", "sam.", "शनि"). */
export function weekdayShort(isoDate: string): string {
  return parseCalendarDate(isoDate.slice(0, 10)).toLocaleDateString(dateLocale(), { weekday: 'short' });
}

/** A short date such as "Dec 20". */
export function shortDate(isoDate: string): string {
  return parseCalendarDate(isoDate).toLocaleDateString(dateLocale(), { month: 'short', day: 'numeric' });
}

/** "7:47 AM" from a local time such as "2026-12-20T07:47", read as written (no time-zone shift). */
export function clockTime(isoLocal: string | undefined): string {
  const match = /T(\d{2}):(\d{2})/.exec(isoLocal ?? '');
  if (!match) return '–';
  return formatClock(Number(match[1]), Number(match[2]));
}

/** "Sat, Dec 20" from a local time such as "2026-12-20T00:15". */
export function longDate(isoLocal: string): string {
  return parseCalendarDate(isoLocal.slice(0, 10)).toLocaleDateString(dateLocale(), {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

/** Turns Open-Meteo's daily arrays into one display-ready row per day. */
export function buildDays(daily: ForecastResponse['daily']): DayForecast[] {
  return daily.time.map((isoDate, i) => {
    const code = daily.weather_code[i];
    return {
      dayName: dayName(isoDate, i),
      date: shortDate(isoDate),
      code,
      icon: weatherIcon(code),
      label: weatherLabel(code),
      hiC: daily.temperature_2m_max[i] ?? null,
      loC: daily.temperature_2m_min[i] ?? null,
      precip: daily.precipitation_probability_max?.[i] ?? null,
    };
  });
}

/** "3 PM" from a local time such as "2026-12-20T15:00". */
export function hourLabel(isoLocal: string): string {
  return formatHour(Number(isoLocal.slice(11, 13)));
}

/** Where the current hour sits in the hourly arrays (0 if it can't be found). */
export function currentHourIndex(f: ForecastResponse): number {
  const hour = f.current.time.slice(0, 13); // "2026-12-20T00"
  const i = f.hourly.time.findIndex((t) => t.startsWith(hour));
  return Math.max(i, 0);
}

/** The next 24 hours, starting with the current one. */
export function buildHours(f: ForecastResponse, count = 24): HourForecast[] {
  return hoursFrom(f, currentHourIndex(f), count, true);
}

/** Where a forecast day starts (its midnight) in the hourly arrays, or -1 if it isn't there. */
export function dayStartIndex(f: ForecastResponse, day: number): number {
  const date = f.daily.time[day];
  return date ? f.hourly.time.findIndex((t) => t.startsWith(date)) : -1;
}

/** One forecast day's hours, from midnight to 11 PM. */
export function buildDayHours(f: ForecastResponse, day: number): HourForecast[] {
  const start = dayStartIndex(f, day);
  return start < 0 ? [] : hoursFrom(f, start, 24, false);
}

/** "Monday, Dec 22" from a date such as "2026-12-22". */
export function longDayName(isoDate: string): string {
  return parseCalendarDate(isoDate).toLocaleDateString(dateLocale(), { weekday: 'long', month: 'short', day: 'numeric' });
}

function hoursFrom(f: ForecastResponse, start: number, count: number, firstIsNow: boolean): HourForecast[] {
  const h = f.hourly;
  return h.time.slice(start, start + count).map((time, j) => {
    const i = start + j;
    const code = h.weather_code[i];
    const isDay = h.is_day[i] !== 0;
    return {
      label: j === 0 && firstIsNow ? t('Now') : hourLabel(time),
      code,
      icon: weatherIcon(code, isDay, code === 0 && !isDay ? moonAt(f, time) : null),
      tempC: h.temperature_2m[i],
      precip: h.precipitation_probability[i] ?? 0,
    };
  });
}
