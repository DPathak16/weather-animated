import { t } from './i18n';
import { precipKind } from './insights';
import type { ForecastResponse } from './weather.models';
import { clockTime } from './weather-theme-util';

/** Below this much per quarter hour it's dry, in mm. */
const WET_MM = 0.1;

export interface NowcastBar {
  /** "5:15 AM". */
  time: string;
  mm: number;
  snow: boolean;
  /** Bar height, 0–100 %. */
  height: number;
}

export interface Nowcast {
  text: string;
  bars: NowcastBar[];
  /** Whether anything falls in the next two hours; the bars only show then. */
  wet: boolean;
}

const minutesOf = (iso: string) => Date.parse(`${iso.slice(0, 16)}Z`) / 60_000;

/**
 * Rain or snow in the next two hours, quarter hour by quarter hour: when it starts or stops.
 * Null when the forecast has no quarter-hourly data.
 */
export function nowcast(f: ForecastResponse): Nowcast | null {
  const m = f.minutely_15;
  if (!m?.time?.length) return null;
  const nowMin = minutesOf(f.current.time);
  const slots = m.time
    .map((time, i) => ({ time, mm: m.precipitation[i] ?? 0, code: m.weather_code?.[i] ?? 0 }))
    .filter((s) => minutesOf(s.time) > nowMin - 15)
    .slice(0, 8);
  if (!slots.length) return null;

  const isSnow = (code: number) => precipKind(code) === 'snow';
  const bars = slots.map((s) => ({
    time: clockTime(s.time),
    mm: s.mm,
    snow: isSnow(s.code),
    // 2 mm in a quarter hour is a downpour: a full bar.
    height: s.mm < WET_MM ? 0 : Math.min(100, 12 + (s.mm / 2) * 88),
  }));
  const wetAt = slots.findIndex((s) => s.mm >= WET_MM);
  if (wetAt < 0) return { text: t('No rain or snow in the next 2 hours.'), bars, wet: false };

  const noun = (i: number) => {
    const kind = precipKind(slots[i].code);
    return kind === 'snow' ? 'Snow' : kind === 'drizzle' ? 'Drizzle' : 'Rain';
  };
  if (wetAt === 0) {
    const dryAt = slots.findIndex((s) => s.mm < WET_MM);
    const text =
      dryAt < 0
        ? t(`${noun(0)} for the next 2 hours.`)
        : t(`${noun(0)} easing around {time}.`, { time: clockTime(slots[dryAt].time) });
    return { text, bars, wet: true };
  }
  const inMin = Math.max(5, Math.round((minutesOf(slots[wetAt].time) - nowMin) / 5) * 5);
  return {
    text: t(`${noun(wetAt)} starting in about {min} minutes ({time}).`, { min: inMin, time: clockTime(slots[wetAt].time) }),
    bars,
    wet: true,
  };
}
