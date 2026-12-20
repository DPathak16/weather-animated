import { t } from './i18n';
import { HourForecast } from './weather.models';

type Kind = 'rain' | 'snow' | 'drizzle' | 'storms' | null;

/** What is falling for a WMO code, if anything. */
export function precipKind(code: number): Kind {
  if ([51, 53, 55, 56, 57].includes(code)) return 'drizzle';
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return 'rain';
  if ([71, 73, 75, 77, 85, 86].includes(code)) return 'snow';
  if ([95, 96, 99].includes(code)) return 'storms';
  return null;
}

const NOUN: Record<Exclude<Kind, null>, string> = {
  rain: 'Rain',
  snow: 'Snow',
  drizzle: 'Drizzle',
  storms: 'Thunderstorms',
};

export interface Insight {
  /** Icon from the Meteocons set. */
  icon: string;
  text: string;
}

/** A one-line look at the next 24 hours: when rain or snow starts or stops. */
export function precipInsight(hours: HourForecast[]): Insight {
  if (!hours.length) return { icon: 'icons/umbrella.svg', text: t('No hourly forecast available.') };
  const now = precipKind(hours[0].code);
  if (now) {
    const stop = hours.findIndex((h, i) => i > 0 && !precipKind(h.code) && h.precip < 40);
    const noun = NOUN[now];
    return {
      icon: now === 'snow' ? 'icons/snowflake.svg' : 'icons/umbrella.svg',
      text:
        stop > 0
          ? t(`${noun} easing around {time}.`, { time: hours[stop].label })
          : t(`${noun} for the next 24 hours.`),
    };
  }
  const start = hours.findIndex((h) => !!precipKind(h.code) && h.precip >= 40);
  if (start > 0) {
    const kind = precipKind(hours[start].code)!;
    return {
      icon: kind === 'snow' ? 'icons/snowflake.svg' : 'icons/umbrella.svg',
      text: t(`${NOUN[kind]} likely around {time} ({chance}% chance).`, { time: hours[start].label, chance: hours[start].precip }),
    };
  }
  const maxChance = Math.max(...hours.map((h) => h.precip));
  return {
    icon: 'icons/clear-day.svg',
    text: maxChance >= 20 ? t('Mostly dry; at most a {chance}% chance of showers.', { chance: maxChance }) : t('Dry for the next 24 hours.'),
  };
}

export interface Sparkline {
  line: string;
  area: string;
  points: { x: number; y: number; c: number }[];
  width: number;
  height: number;
}

/**
 * A smooth temperature curve through one point per column, as SVG path data.
 * `top` leaves room above the highest point for its label.
 */
export function sparkline(temps: number[], colWidth: number, height: number, top = 18, bottom = 8): Sparkline {
  const width = temps.length * colWidth;
  if (!temps.length) return { line: '', area: '', points: [], width, height };
  const min = Math.min(...temps);
  const max = Math.max(...temps);
  const span = max - min || 1;
  const points = temps.map((c, i) => ({
    x: i * colWidth + colWidth / 2,
    y: top + (1 - (c - min) / span) * (height - top - bottom),
    c,
  }));

  // Catmull-Rom through the points, turned into cubic Béziers.
  let line = `M${points[0].x.toFixed(1)},${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    line += ` C${c1x.toFixed(1)},${c1y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
  }
  const last = points[points.length - 1];
  const area = `${line} L${last.x.toFixed(1)},${height} L${points[0].x.toFixed(1)},${height} Z`;
  return { line, area, points, width, height };
}

/** Minutes since midnight from a local time such as "2026-12-20T07:47". */
export function minutesOfDay(isoLocal: string | undefined): number | null {
  const match = /T(\d{2}):(\d{2})/.exec(isoLocal ?? '');
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

export interface SunInfo {
  /** How far the sun is through the day, 0 at sunrise to 1 at sunset; null when it's down. */
  progress: number | null;
  daylight: string;
}

export function sunInfo(nowIso: string, sunrise?: string, sunset?: string): SunInfo | null {
  const now = minutesOfDay(nowIso);
  const rise = minutesOfDay(sunrise);
  const set = minutesOfDay(sunset);
  if (now == null || rise == null || set == null || set <= rise) return null;
  const length = set - rise;
  const progress = now >= rise && now <= set ? (now - rise) / length : null;
  return { progress, daylight: t('{h}h {m}m of daylight', { h: Math.floor(length / 60), m: length % 60 }) };
}

/** Hue stops by temperature in °C: deep blue when freezing, teal when cool, yellow when warm, red when hot. */
const TEMP_HUES: [number, number][] = [
  [-10, 225],
  [0, 200],
  [10, 165],
  [20, 55],
  [30, 25],
  [40, 0],
];

/** A colour for a temperature in °C. */
export function tempColor(celsius: number): string {
  let hue = TEMP_HUES[TEMP_HUES.length - 1][1];
  if (celsius <= TEMP_HUES[0][0]) hue = TEMP_HUES[0][1];
  for (let i = 0; i < TEMP_HUES.length - 1; i++) {
    const [c0, h0] = TEMP_HUES[i];
    const [c1, h1] = TEMP_HUES[i + 1];
    if (celsius > c0 && celsius <= c1) hue = h0 + ((celsius - c0) / (c1 - c0)) * (h1 - h0);
  }
  return `hsl(${hue.toFixed(0)} 85% 65%)`;
}
