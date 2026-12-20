import { t as tr } from './i18n';
import { localIso } from './almanac';
import { clockTime } from './weather-theme-util';

/** RainViewer's list of radar pictures (https://api.rainviewer.com/public/weather-maps.json). */
export interface RainViewerMaps {
  host: string;
  radar?: { past?: RadarFrame[]; nowcast?: RadarFrame[] };
}

export interface RadarFrame {
  /** Seconds since 1970. */
  time: number;
  path: string;
}

/** The free radar stops at zoom 7; beyond that it's stretched. */
export const RADAR_MAX_ZOOM = 7;

/** The frames in time order, past then any forecast ones. */
export function radarFrames(maps: RainViewerMaps | null): RadarFrame[] {
  const all = [...(maps?.radar?.past ?? []), ...(maps?.radar?.nowcast ?? [])];
  return all.filter((f) => Number.isFinite(f.time) && !!f.path).sort((a, b) => a.time - b.time);
}

/** A frame's tiles: colour scheme 2 (blue), smoothed, with snow shown in its own colours. */
export function radarTiles(host: string, frame: RadarFrame): string {
  return `${host}${frame.path}/256/{z}/{x}/{y}/2/1_1.png`;
}

/** "10:30 AM · 40 min ago", in the place's own time. */
export function radarLabel(frame: RadarFrame, offsetSec: number, now: number): string {
  const t = frame.time * 1000;
  const mins = Math.round((now - t) / 60_000);
  const ago =
    mins <= 5
      ? tr('now')
      : mins < 60
        ? tr('{m} min ago', { m: mins })
        : tr('{h} h {m} min ago', { h: Math.floor(mins / 60), m: mins % 60 });
  return `${clockTime(localIso(t, offsetSec))} · ${ago}`;
}
