import { WeatherTheme } from './weather.models';

export function isNightNow(localIsoTime: string): boolean {
  const hour = new Date(localIsoTime).getHours();
  return hour >= 19 || hour <= 5;
}

export function themeFromOpenMeteo(code: number, night: boolean): WeatherTheme {
  if (night) return 'night';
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
