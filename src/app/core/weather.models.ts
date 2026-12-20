export type WeatherTheme =
  | 'clear'
  | 'cloudy'
  | 'rain'
  | 'snow'
  | 'thunder'
  | 'fog'
  | 'night';

/** One row of the 7-day forecast, ready for display. Temperatures stay in °C until shown. */
export interface DayForecast {
  /** "Today", then short weekday names such as "Sat". */
  dayName: string;
  /** Short date such as "Dec 20". */
  date: string;
  code: number;
  icon: string;
  label: string;
  hiC: number | null;
  loC: number | null;
  /** Highest chance of precipitation that day, in %. */
  precip: number | null;
}

/** One column of the 24-hour forecast. */
export interface HourForecast {
  /** "Now", then times such as "3 PM". */
  label: string;
  code: number;
  icon: string;
  tempC: number;
  /** Chance of precipitation, in %. */
  precip: number;
}

export type Suggestion = { name: string; subtitle: string; lat: number; lon: number };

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
    /** Local time such as "2026-12-20T00:15". */
    time: string;
    temperature_2m: number;
    apparent_temperature: number;
    relative_humidity_2m: number;
    /** Precipitation in the last hour, in mm. */
    precipitation: number;
    weather_code: number;
    wind_speed_10m: number;
    wind_gusts_10m: number;
    /** Where the wind blows from, in degrees (0 = north). */
    wind_direction_10m: number;
    /** In hPa. */
    surface_pressure: number;
    /** 1 between local sunrise and sunset, 0 otherwise. */
    is_day: number;
  };
  hourly: {
    time: string[];
    temperature_2m: number[];
    precipitation_probability: number[];
    weather_code: number[];
    is_day: number[];
    uv_index: number[];
    /** In metres. */
    visibility: number[];
  };
  daily: {
    time: string[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    weather_code: number[];
    precipitation_probability_max: number[];
    uv_index_max: number[];
    /** Local times such as "2026-12-20T07:47"; can be missing near the poles. */
    sunrise?: string[];
    sunset?: string[];
  };
}
