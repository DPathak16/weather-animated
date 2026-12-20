import type { DayForecast, ForecastResponse, WeatherTheme } from './weather.models';

/** The animated scene for a WMO weather code, ignoring the time of day. */
function sceneForCode(code: number): Exclude<WeatherTheme, 'night'> {
  if (code === 0) return 'clear';
  if ([1, 2, 3].includes(code)) return 'cloudy';
  if ([45, 48].includes(code)) return 'fog';

  // drizzle/rain/showers
  if ([51, 53, 55, 61, 63, 65, 80, 81, 82].includes(code)) return 'rain';

  // freezing drizzle/rain + snow
  if ([56, 57, 66, 67, 71, 73, 75, 77, 85, 86].includes(code)) return 'snow';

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
  return map[code] ?? 'Unknown';
}

/** A small daytime icon for a WMO weather code, used on the forecast cards. */
export function weatherIcon(code: number): string {
  if (code === 0) return '☀️';
  if (code === 1) return '🌤️';
  if (code === 2) return '⛅';
  if (code === 3) return '☁️';
  if (code === 45 || code === 48) return '🌫️';
  if ((code >= 51 && code <= 57) || (code >= 80 && code <= 82)) return '🌦️';
  if (code >= 61 && code <= 67) return '🌧️';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return '🌨️';
  if (code >= 95 && code <= 99) return '⛈️';
  return '🌡️';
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
  if (index === 0) return 'Today';
  return parseCalendarDate(isoDate).toLocaleDateString('en-US', { weekday: 'short' });
}

/** A short date such as "Dec 20". */
export function shortDate(isoDate: string): string {
  return parseCalendarDate(isoDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function degrees(value: number | null | undefined): string {
  return value == null ? '–' : `${Math.round(value)}°`;
}

/** Turns Open-Meteo's daily arrays into one display-ready card per day. */
export function buildDays(daily: ForecastResponse['daily']): DayForecast[] {
  return daily.time.map((isoDate, i) => {
    const code = daily.weather_code[i];
    return {
      dayName: dayName(isoDate, i),
      date: shortDate(isoDate),
      icon: weatherIcon(code),
      label: weatherLabel(code),
      hi: degrees(daily.temperature_2m_max[i]),
      lo: degrees(daily.temperature_2m_min[i]),
    };
  });
}
