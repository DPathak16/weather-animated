import { precipKind } from './insights';
import { Units, formatTemp } from './units';
import type { ForecastResponse } from './weather.models';
import { currentHourIndex } from './weather-theme-util';

export interface WearAdvice {
  /** The main layer, such as "Warm coat, hat and gloves". */
  main: string;
  /** Extras such as "Umbrella" or "Sunscreen". */
  extras: string[];
}

/** The hours worth planning for: the rest of today's daylight, or tomorrow's once it's evening. */
function planningHours(f: ForecastResponse): number[] {
  const h = f.hourly;
  const start = currentHourIndex(f);
  const end = Math.min(start + 24, h.time.length);
  const daylight: number[] = [];
  for (let i = start; i < end; i++) {
    if (h.is_day[i]) daylight.push(i);
    else if (daylight.length) break;
  }
  if (daylight.length) return daylight;
  // Polar night: the next 12 hours.
  return Array.from({ length: Math.min(12, end - start) }, (_, k) => start + k);
}

const feels = (f: ForecastResponse, i: number) => f.hourly.apparent_temperature?.[i] ?? f.hourly.temperature_2m[i];

/** What to wear for the coming daylight hours, from how cold it feels, rain, snow, wind and sun. */
export function whatToWear(f: ForecastResponse): WearAdvice {
  const hours = planningHours(f);
  const h = f.hourly;
  const feelsNow = f.current.apparent_temperature;
  const feelsList = [feelsNow, ...hours.map((i) => feels(f, i))];
  const coldest = Math.min(...feelsList);
  const warmest = Math.max(...feelsList);

  let main: string;
  if (coldest <= -10) main = 'Heavy winter coat, hat, gloves and a scarf';
  else if (coldest <= 0) main = 'Warm coat, hat and gloves';
  else if (coldest <= 8) main = 'Coat or warm jacket';
  else if (coldest <= 15) main = 'Light jacket or a sweater';
  else if (coldest <= 22) main = 'Long sleeves or a light layer';
  else if (warmest <= 28) main = 'T-shirt weather';
  else main = 'Light, breathable clothes';

  const extras: string[] = [];
  const wet = hours.filter((i) => (h.precipitation_probability[i] ?? 0) >= 40 && precipKind(h.weather_code[i]));
  const kinds = new Set(wet.map((i) => precipKind(h.weather_code[i])));
  if (kinds.has('rain') || kinds.has('drizzle') || kinds.has('storms') || precipKind(f.current.weather_code) === 'rain') extras.push('Umbrella');
  if (kinds.has('snow') || precipKind(f.current.weather_code) === 'snow') extras.push('Waterproof boots');
  const uvMax = Math.max(0, ...hours.map((i) => h.uv_index?.[i] ?? 0));
  if (uvMax >= 3) extras.push('Sunscreen');
  const sunny = hours.filter((i) => h.weather_code[i] <= 1 && h.is_day[i]).length;
  if (sunny >= 2 && uvMax >= 2) extras.push('Sunglasses');
  const wind = Math.max(f.current.wind_speed_10m, ...hours.map((i) => h.wind_speed_10m?.[i] ?? 0));
  if (wind >= 30 && coldest <= 22) extras.push('Windproof layer');
  if (warmest - coldest >= 10) extras.push('Layers you can take off');
  return { main, extras };
}

export type Rating = 'Great' | 'Good' | 'Fair' | 'Poor';

export interface Activity {
  name: 'Running' | 'Cycling' | 'Beach' | 'Stargazing';
  rating: Rating;
  /** The main reason, such as "Rain likely" or "Clear and dark". */
  why: string;
}

const ratingOf = (score: number): Rating => (score >= 80 ? 'Great' : score >= 60 ? 'Good' : score >= 40 ? 'Fair' : 'Poor');

/**
 * How good the coming hours are for running, cycling, the beach and (tonight) stargazing.
 * Each starts at 100 and loses points for rain, cold or heat, wind, poor air, cloud or moonlight;
 * the biggest loss is given as the reason.
 */
export function goodDayFor(
  f: ForecastResponse,
  units: Units,
  opts: { aqi?: number | null; moonLit?: number | null; moonUp?: boolean } = {},
): Activity[] {
  const h = f.hourly;
  const hours = planningHours(f);
  const rainy = hours.some((i) => (h.precipitation_probability[i] ?? 0) >= 50 && precipKind(h.weather_code[i]));
  const snowy = hours.some((i) => precipKind(h.weather_code[i]) === 'snow');
  const feelsList = hours.map((i) => feels(f, i));
  const lo = Math.min(...feelsList, f.current.apparent_temperature);
  const hi = Math.max(...feelsList, f.current.apparent_temperature);
  const wind = Math.max(...hours.map((i) => h.wind_speed_10m?.[i] ?? 0), f.current.wind_speed_10m);
  const aqi = opts.aqi ?? 0;
  const t = (c: number) => formatTemp(c, units, true);

  type Hit = [number, string];
  const judge = (name: Activity['name'], hits: Hit[]): Activity => {
    const score = 100 - hits.reduce((s, [p]) => s + p, 0);
    const worst = hits.filter(([p]) => p > 0).sort((a, b) => b[0] - a[0])[0];
    return { name, rating: ratingOf(score), why: worst ? worst[1] : 'Comfortable conditions' };
  };

  const common: Hit[] = [
    [rainy ? 50 : 0, snowy ? 'Snow on the way' : 'Rain likely'],
    [aqi > 150 ? 60 : aqi > 100 ? 35 : 0, 'Poor air quality'],
  ];
  const running = judge('Running', [
    ...common,
    [lo < -15 ? 55 : lo < -5 ? 30 : lo < 0 ? 12 : 0, `Cold: feels like ${t(lo)}`],
    [hi > 32 ? 55 : hi > 27 ? 30 : hi > 24 ? 10 : 0, `Hot: feels like ${t(hi)}`],
    [wind > 40 ? 35 : wind > 28 ? 15 : 0, 'Strong wind'],
  ]);
  const cycling = judge('Cycling', [
    ...common,
    [lo < -10 ? 50 : lo < -2 ? 30 : lo < 3 ? 12 : 0, lo < 1 && (rainy || snowy) ? 'Icy roads possible' : `Cold: feels like ${t(lo)}`],
    [hi > 33 ? 50 : hi > 28 ? 25 : 0, `Hot: feels like ${t(hi)}`],
    [wind > 35 ? 50 : wind > 22 ? 25 : wind > 15 ? 8 : 0, 'Windy'],
  ]);
  const temps = hours.map((i) => h.temperature_2m[i]);
  const warm = Math.max(...temps, f.current.temperature_2m);
  const uv = Math.max(0, ...hours.map((i) => h.uv_index?.[i] ?? 0));
  const cloudy = hours.filter((i) => h.weather_code[i] >= 3).length > hours.length / 2;
  const beach = judge('Beach', [
    [rainy ? 60 : 0, 'Rain likely'],
    [warm < 18 ? 70 : warm < 22 ? 45 : warm < 25 ? 20 : 0, `Too cool: up to ${t(warm)}`],
    [cloudy ? 20 : 0, 'Mostly cloudy'],
    [wind > 35 ? 30 : wind > 25 ? 12 : 0, 'Windy'],
    [uv >= 8 ? 10 : 0, 'Strong sun: take shade and sunscreen'],
  ]);

  // Stargazing: tonight's hours, from the next dark hour on.
  const start = currentHourIndex(f);
  const night: number[] = [];
  for (let i = start; i < Math.min(start + 24, h.time.length); i++) {
    if (!h.is_day[i]) night.push(i);
    else if (night.length) break;
  }
  const look = night.slice(0, 6);
  const codes = look.map((i) => h.weather_code[i]);
  const clear = codes.filter((c) => c <= 1).length;
  const partly = codes.filter((c) => c === 2).length;
  const foggy = codes.some((c) => c === 45 || c === 48);
  const skyHit: Hit = !look.length
    ? [100, 'No darkness tonight']
    : foggy
      ? [70, 'Fog']
      : clear >= look.length * 0.6
        ? [0, '']
        : clear + partly >= look.length * 0.6
          ? [25, 'Some cloud']
          : [65, 'Cloudy'];
  const lit = opts.moonLit ?? 0;
  const stars = judge('Stargazing', [
    skyHit,
    [opts.moonUp && lit >= 70 ? 25 : opts.moonUp && lit >= 40 ? 12 : 0, 'Bright moon washes out faint stars'],
    [rainy && look.some((i) => (h.precipitation_probability[i] ?? 0) >= 50) ? 40 : 0, 'Rain likely'],
  ]);
  if (stars.why === 'Comfortable conditions') stars.why = 'Clear and dark';
  return [running, cycling, beach, stars];
}
