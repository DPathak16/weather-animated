import type { WeatherTheme } from '../core/weather.models';
import { RGB, SceneParams, clamp, hex, mixRgb } from './scene-types';

/** Sky gradient colours: top, middle, horizon. */
export type Palette = [RGB, RGB, RGB];

const DAY: Record<Exclude<WeatherTheme, 'night'>, Palette> = {
  clear: [hex('#1d63c4'), hex('#4b95de'), hex('#8fc3ee')],
  cloudy: [hex('#4d6178'), hex('#71869c'), hex('#9fb0c1')],
  rain: [hex('#26323f'), hex('#3d4b5a'), hex('#5c6b7a')],
  snow: [hex('#5a6d84'), hex('#8296ad'), hex('#b0bfcf')],
  thunder: [hex('#0f131b'), hex('#1f2531'), hex('#343c4b')],
  fog: [hex('#66717c'), hex('#8c97a1'), hex('#b3bcc4')],
};

const NIGHT: Palette = [hex('#050816'), hex('#0d1433'), hex('#1f2a55')];
const SUNRISE: Palette = [hex('#2c3d78'), hex('#c9707a'), hex('#f6b26b')];
const TWILIGHT: Palette = [hex('#141b45'), hex('#4a3f78'), hex('#b5697a')];

export function mixPalette(a: Palette, b: Palette, t: number): Palette {
  return [mixRgb(a[0], b[0], t), mixRgb(a[1], b[1], t), mixRgb(a[2], b[2], t)];
}

/** 1 right at sunrise or sunset, falling to 0 once the sun (or night) is `width` of the way along. */
export function horizonGlow(arc: number, width: number): number {
  return clamp(1 - Math.min(arc, 1 - arc) / width, 0, 1);
}

export function skyPalette(p: SceneParams): Palette {
  if (p.isNight) {
    // A clear night uses the night sky; weather after dark is its daytime sky, much darker.
    const base = p.theme === 'night' ? NIGHT : mixPalette(DAY[p.theme], NIGHT, 0.72);
    return mixPalette(base, TWILIGHT, horizonGlow(p.arc, 0.08) * 0.45);
  }
  const day = DAY[p.theme as Exclude<WeatherTheme, 'night'>];
  const warmth = p.theme === 'clear' ? 1 : p.theme === 'cloudy' ? 0.5 : 0.25;
  return mixPalette(day, SUNRISE, horizonGlow(p.arc, 0.12) * warmth);
}

export function drawSky(ctx: CanvasRenderingContext2D, w: number, h: number, p: Palette): void {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, `rgb(${p[0].map(Math.round).join(',')})`);
  g.addColorStop(0.55, `rgb(${p[1].map(Math.round).join(',')})`);
  g.addColorStop(1, `rgb(${p[2].map(Math.round).join(',')})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

/** Darkens the top, bottom and edges a little so white text stays readable on any sky. */
export function makeShade(ctx: CanvasRenderingContext2D, w: number, h: number): CanvasGradient[] {
  const vertical = ctx.createLinearGradient(0, 0, 0, h);
  vertical.addColorStop(0, 'rgba(0, 0, 0, 0.22)');
  vertical.addColorStop(0.45, 'rgba(0, 0, 0, 0.1)');
  vertical.addColorStop(1, 'rgba(0, 0, 0, 0.26)');

  const edges = ctx.createRadialGradient(w / 2, h * 0.45, Math.min(w, h) * 0.3, w / 2, h * 0.45, Math.max(w, h) * 0.8);
  edges.addColorStop(0, 'rgba(0, 0, 0, 0)');
  edges.addColorStop(1, 'rgba(0, 0, 0, 0.32)');
  return [vertical, edges];
}
