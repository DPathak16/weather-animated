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

/** A place. `country` is its ISO code ("CA") when known: search results have it, "My location" doesn't. */
/** A place: from a search, a saved city or a city page. `id` is Open-Meteo's (GeoNames) place ID. */
export type Suggestion = { name: string; subtitle: string; lat: number; lon: number; country?: string; id?: number };

/** Just enough current weather for a saved-city chip. */
export interface BriefWeather {
  tempC: number;
  code: number;
  isDay: boolean;
}

/** Open-Meteo's answer when asked for the current weather at one or several places. */
export interface CurrentOnlyResponse {
  current: { temperature_2m: number; weather_code: number; is_day: number };
}

/** From Open-Meteo's air quality API. Pollen is only forecast for Europe; elsewhere it's null. */
export interface AirQualityResponse {
  current: {
    time: string;
    us_aqi: number | null;
    /** All in µg/m³. */
    pm2_5: number | null;
    pm10: number | null;
    ozone: number | null;
    nitrogen_dioxide: number | null;
    /** All in grains/m³. */
    alder_pollen: number | null;
    birch_pollen: number | null;
    grass_pollen: number | null;
    mugwort_pollen: number | null;
    olive_pollen: number | null;
    ragweed_pollen: number | null;
  };
  hourly: {
    time: string[];
    us_aqi: (number | null)[];
  };
}

export interface GeoResult {
  results?: Array<GeoPlace>;
}

/** One place from Open-Meteo's geocoding service. */
export interface GeoPlace {
  id?: number;
  name: string;
  country?: string;
  country_code?: string;
  admin1?: string;
  latitude: number;
  longitude: number;
}

export interface ForecastResponse {
  /** Where the forecast is for (Open-Meteo snaps to its grid, so close to the place asked for). */
  latitude?: number;
  longitude?: number;
  timezone: string;
  /** The place's offset from UTC, which turns its local times into real moments. */
  utc_offset_seconds?: number;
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
    /** "Feels like" temperature; older cached forecasts may not have it. */
    apparent_temperature?: number[];
    precipitation_probability: number[];
    weather_code: number[];
    is_day: number[];
    wind_speed_10m: number[];
    uv_index: number[];
    /** In metres. */
    visibility: number[];
  };
  /** Rain and snow quarter hour by quarter hour for the next 2 hours (interpolated outside Europe and North America). */
  minutely_15?: {
    time: string[];
    /** mm in each quarter hour. */
    precipitation: number[];
    weather_code?: number[];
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
