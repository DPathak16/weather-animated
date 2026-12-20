import type { WeatherTheme } from '../core/weather.models';

/** Everything the animated background and the ambient sound need to know about the weather. */
export interface SceneParams {
  theme: WeatherTheme;
  isNight: boolean;
  /** WMO weather code: sets cloud cover and how hard it rains or snows. */
  code: number;
  windKmh: number;
  tempC: number;
  /** How far the sun (by day) or moon (by night) has moved across the sky: 0 rising, 1 setting. */
  arc: number;
  /** Moon phase: 0 new, 0.5 full, back to 1. */
  moonPhase: number;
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
