import type { MoonView } from '../core/moon';
import type { WeatherTheme } from '../core/weather.models';

/** Everything the animated background and the ambient sound need to know about the weather. */
export interface SceneParams {
  theme: WeatherTheme;
  isNight: boolean;
  /** WMO weather code: sets cloud cover and how hard it rains or snows. */
  code: number;
  windKmh: number;
  tempC: number;
  /**
   * How far through its day (sunrise to sunset) or night (sunset to sunrise) the place is, 0 to 1.
   * Places the sun, and colours the sky at dawn and dusk.
   */
  arc: number;
  /** The real moon at that place and time: its shape, tilt and place in the sky. */
  moon: MoonView;
  /**
   * South of the equator: looking north at the sky, the sun and moon cross from right to left,
   * so the scene is drawn that way round.
   */
  mirrored: boolean;
  /** A rainbow, 0 to 1: sun out after rain, or sunny showers, with the sun low enough. */
  rainbow?: number;
  /** The northern or southern lights, 0 to 1, from the place and the geomagnetic activity. */
  aurora?: number;
  /** The real moment the scene shows (ms since 1970), when known. */
  at?: number;
}

export type RGB = [number, number, number];

export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
export const rand = (lo: number, hi: number): number => lo + Math.random() * (hi - lo);

export const mixRgb = (a: RGB, b: RGB, t: number): RGB => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t),
];

export const rgba = (c: RGB, a = 1): string =>
  `rgba(${Math.round(c[0])}, ${Math.round(c[1])}, ${Math.round(c[2])}, ${a})`;

export function hex(value: string): RGB {
  const n = parseInt(value.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** An offscreen canvas for pre-rendered sprites (clouds, fog). */
export function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(w));
  canvas.height = Math.max(1, Math.ceil(h));
  return [canvas, canvas.getContext('2d')!];
}
