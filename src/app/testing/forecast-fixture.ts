import type { AirQualityResponse, ForecastResponse } from '../core/weather.models';

export interface FixtureOptions {
  /** Local time of the "current" reading, such as "2026-12-19T22:45". */
  time?: string;
  isDay?: number;
  code?: number;
  tempC?: number;
  /** Weather code for each of the 48 hours, starting at midnight of the first day. Defaults to `code`. */
  hourlyCodes?: (hour: number) => number;
  /** Precipitation chance for each of the 48 hours. Defaults to 0. */
  hourlyPrecip?: (hour: number) => number;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** A complete Open-Meteo forecast for Toronto on Dec 19–21, 2026, for tests. */
export function makeForecast(o: FixtureOptions = {}): ForecastResponse {
  const time = o.time ?? '2026-12-19T22:45';
  const code = o.code ?? 3;
  const tempC = o.tempC ?? 0.4;
  const [y, m, d] = time.slice(0, 10).split('-').map(Number);
  const hourly = Array.from({ length: 48 }, (_, i) => {
    const t = new Date(Date.UTC(y, m - 1, d, i));
    return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}T${pad(t.getUTCHours())}:00`;
  });
  const hourOf = (i: number) => i % 24;

  return {
    latitude: 43.7,
    longitude: -79.4,
    timezone: 'America/Toronto',
    utc_offset_seconds: -18_000,
    current: {
      time,
      temperature_2m: tempC,
      apparent_temperature: tempC - 5,
      relative_humidity_2m: 82,
      precipitation: 0,
      weather_code: code,
      wind_speed_10m: 19.8,
      wind_gusts_10m: 41,
      wind_direction_10m: 225,
      surface_pressure: 1012.6,
      is_day: o.isDay ?? 0,
    },
    hourly: {
      time: hourly,
      temperature_2m: hourly.map((_, i) => tempC + Math.sin((hourOf(i) - 9) / 3.8) * 3),
      precipitation_probability: hourly.map((_, i) => o.hourlyPrecip?.(i) ?? 0),
      weather_code: hourly.map((_, i) => o.hourlyCodes?.(i) ?? code),
      is_day: hourly.map((_, i) => (hourOf(i) >= 8 && hourOf(i) < 17 ? 1 : 0)),
      wind_speed_10m: hourly.map((_, i) => 10 + (i % 6)),
      uv_index: hourly.map((_, i) => (hourOf(i) >= 10 && hourOf(i) <= 14 ? 1.2 : 0)),
      visibility: hourly.map(() => 24_000),
    },
    daily: {
      time: ['2026-12-19', '2026-12-20', '2026-12-21'],
      temperature_2m_max: [1.2, 6.6, 4.1],
      temperature_2m_min: [-4.3, 0.8, -0.2],
      weather_code: [3, 61, 0],
      precipitation_probability_max: [10, 80, 0],
      uv_index_max: [1.2, 0.8, 1.5],
      sunrise: ['2026-12-19T07:46', '2026-12-20T07:47', '2026-12-21T07:47'],
      sunset: ['2026-12-19T16:43', '2026-12-20T16:44', '2026-12-21T16:44'],
    },
  };
}

/** An air quality reading for 22:00 on Dec 19, 2026, with the hourly AQI from midnight. */
export function makeAirQuality(o: { aqi?: number | null; laterAqi?: number; pollen?: boolean } = {}): AirQualityResponse {
  const aqi = o.aqi === undefined ? 42 : o.aqi;
  const time = Array.from({ length: 48 }, (_, i) => {
    const t = new Date(Date.UTC(2026, 11, 19, i));
    return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}T${pad(t.getUTCHours())}:00`;
  });
  const pollen = o.pollen ? 0 : null;
  return {
    current: {
      time: '2026-12-19T22:00',
      us_aqi: aqi,
      pm2_5: 8.4,
      pm10: 12.1,
      ozone: 54,
      nitrogen_dioxide: 9.6,
      alder_pollen: pollen,
      birch_pollen: o.pollen ? 35 : null,
      grass_pollen: o.pollen ? 4 : null,
      mugwort_pollen: pollen,
      olive_pollen: pollen,
      ragweed_pollen: pollen,
    },
    hourly: {
      time,
      // Hour 40 is 4 PM the next day.
      us_aqi: time.map((_, i) => (i === 40 && o.laterAqi != null ? o.laterAqi : aqi)),
    },
  };
}
