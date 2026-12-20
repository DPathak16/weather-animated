export type WeatherTheme =
  | 'clear'
  | 'cloudy'
  | 'rain'
  | 'snow'
  | 'thunder'
  | 'fog'
  | 'night';

/** One card in the "Next days" strip, ready for display. */
export interface DayForecast {
  /** "Today", then short weekday names such as "Sat". */
  dayName: string;
  /** Short date such as "Dec 20". */
  date: string;
  icon: string;
  label: string;
  hi: string;
  lo: string;
}

export type Suggestion ={ name: string; subtitle: string; lat: number; lon: number };

export interface GeoResult {
  results?: Array<{
    name: string;
    country?: string;
    admin1?: string;
    latitude: number;
    longitude: number;
  }>;
}

export interface ForecastResponse {
  timezone: string;
  current: {
    time: string;
    temperature_2m: number;
    apparent_temperature: number;
    wind_speed_10m: number;
    weather_code: number;
    /** 1 between local sunrise and sunset, 0 otherwise. */
    is_day: number;
  };
  daily: {
    time: string[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    weather_code: number[];
    /** Local times such as "2026-12-20T07:47"; can be missing near the poles. */
    sunrise?: string[];
    sunset?: string[];
  };
}
