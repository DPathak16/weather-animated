import { getMoonIllumination, getMoonPosition } from 'suncalc';

import type { ForecastResponse } from './weather.models';

/** The moon as it really looks from one place at one moment. */
export interface MoonView {
  /** How much of the disc is lit: 0 at new moon, 1 at full moon. */
  fraction: number;
  /** 0 new, 0.25 first quarter, 0.5 full, 0.75 last quarter, back to 1. */
  phase: number;
  /**
   * Which way the lit side faces on screen, in radians, measured like canvas angles
   * (0 to the right, π/2 straight down). A crescent after sunset faces the set sun.
   */
  litAngle: number;
  /** How far the moon's face is turned on screen, radians clockwise (0: lunar north at the top). */
  faceAngle: number;
  /** Progress across its own path through the sky: 0 rising, 0.5 highest, 1 setting. */
  arc: number;
  /** Height above the horizon in degrees; below 0 the moon is down. */
  altitude: number;
}

const RAD = Math.PI / 180;

/**
 * The moment a forecast's local time (such as "2026-12-20T07:00") stands for, using the
 * place's offset from UTC. Null when the forecast doesn't say its offset.
 */
export function forecastInstant(f: Pick<ForecastResponse, 'utc_offset_seconds'>, localTime: string): Date | null {
  const asUtc = Date.parse(`${localTime.slice(0, 16)}Z`);
  const offset = f.utc_offset_seconds;
  if (offset == null || !Number.isFinite(asUtc)) return null;
  return new Date(asUtc - offset * 1000);
}

/**
 * Where the moon is and how it looks from (lat, lon) at `date`: the lit fraction, the tilt of the
 * lit side as seen from there (a crescent "lies on its back" near the equator and is mirrored
 * south of it), and its place on its path across the sky. Without a place, it gives the
 * textbook view: upright, high in the sky.
 */
export function moonView(date: Date, lat?: number | null, lon?: number | null): MoonView {
  const light = getMoonIllumination(date);
  const fraction = light.fraction;
  const phase = light.phase;
  if (lat == null || lon == null || !Number.isFinite(lat) || !Number.isFinite(lon)) {
    return { fraction, phase, litAngle: light.waxing ? 0 : Math.PI, faceAngle: 0, arc: 0.5, altitude: 45 };
  }

  const pos = getMoonPosition(date, lat, lon);
  // SunCalc: the bright limb's angle from straight up, anticlockwise, is angle − parallactic angle.
  const fromZenith = (light.angle - pos.parallacticAngle) * RAD;
  return {
    fraction,
    phase,
    litAngle: Math.atan2(-Math.cos(fromZenith), -Math.sin(fromZenith)),
    faceAngle: pos.parallacticAngle * RAD,
    arc: arcAcrossSky(pos.altitude, pos.azimuth, lat),
    altitude: pos.altitude,
  };
}

/**
 * How far along its path from rising to setting a body is (0 to 1; outside that it's below the
 * horizon), from its altitude and azimuth (degrees, azimuth clockwise from north). This is the
 * same idea as the sun's path in the scene, so the moon rises and sets on the same sides.
 */
export function arcAcrossSky(altitude: number, azimuth: number, lat: number): number {
  const h = altitude * RAD;
  const a = (azimuth - 180) * RAD; // measured from south, positive toward west
  const phi = lat * RAD;
  // Back from the horizon to the sky's own coordinates: hour angle and declination.
  const hourAngle = Math.atan2(Math.sin(a), Math.cos(a) * Math.sin(phi) + Math.tan(h) * Math.cos(phi));
  const dec = Math.asin(Math.sin(phi) * Math.sin(h) - Math.cos(phi) * Math.cos(h) * Math.cos(a));
  // Half the time it spends above the horizon, as an hour angle.
  const cosHalf = -Math.tan(phi) * Math.tan(dec);
  if (cosHalf >= 1) return -1; // never rises today
  const half = cosHalf <= -1 ? Math.PI : Math.acos(cosHalf);
  return (hourAngle + half) / (2 * half);
}

/** The moon over the forecast's place at one of its local times, if the forecast says where. */
export function moonAt(f: ForecastResponse, localTime: string): MoonView | null {
  const when = forecastInstant(f, localTime);
  if (!when || f.latitude == null || f.longitude == null) return null;
  return moonView(when, f.latitude, f.longitude);
}

/**
 * The moon's seas, as circles on a moon of radius 1 seen with its north at the top (the same
 * layout the animated sky uses), for the icon.
 */
const ICON_MARIA: ReadonlyArray<[number, number, number]> = [
  [-0.3, -0.42, 0.3],
  [0.13, -0.4, 0.2],
  [0.24, -0.12, 0.22],
  [0.67, -0.3, 0.14],
  [0.52, 0.2, 0.17],
  [-0.56, -0.06, 0.3],
  [-0.47, 0.24, 0.24],
  [-0.18, 0.4, 0.2],
];

/** Four-pointed stars [x, y, size] for the clear-night icon while the moon is down. */
const ICON_STARS: ReadonlyArray<[number, number, number]> = [
  [40, 42, 15],
  [68, 30, 8],
  [66, 66, 11],
  [30, 72, 6],
  [52, 18, 5],
];

/** A clear night with the moon down: a few softly twinkling stars, as an image URL. */
export const STARS_ICON = (() => {
  const stars = ICON_STARS.map(
    ([x, y, s], i) =>
      `<path class="s" style="animation-delay:${(-i * 0.7).toFixed(1)}s;transform-origin:${x}px ${y}px" ` +
      `d="M${x} ${y - s}Q${x} ${y} ${x + s} ${y}Q${x} ${y} ${x} ${y + s}Q${x} ${y} ${x - s} ${y}Q${x} ${y} ${x} ${y - s}Z"/>`,
  ).join('');
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' +
    '<style>@keyframes t{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.45;transform:scale(.8)}}' +
    '.s{animation:t 3.2s ease-in-out infinite}' +
    '@media (prefers-reduced-motion:reduce){.s{animation:none}}</style>' +
    `<g fill="#f1f5f9">${stars}</g>` +
    '</svg>';
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
})();

const deg = (radians: number) => ((radians * 180) / Math.PI).toFixed(1);

/**
 * An icon of the moon exactly as it looks: the real lit fraction, turned the way the lit side
 * really faces from the place (so it's mirrored south of the equator), with its seas. Returned as
 * an image URL.
 */
export function moonIcon(view: Pick<MoonView, 'fraction' | 'litAngle' | 'faceAngle'>): string {
  const r = 30;
  const k = 1 - 2 * Math.min(1, Math.max(0, view.fraction)); // 1 new, 0 half, -1 full
  // Lit side to the right: down the right edge, then back up along the terminator, an ellipse
  // that cuts into that half for a crescent and bulges past it for a gibbous moon.
  const lit = `M50 ${50 - r}A${r} ${r} 0 0 1 50 ${50 + r}A${(r * Math.abs(k)).toFixed(2)} ${r} 0 0 ${k > 0 ? 0 : 1} 50 ${50 - r}Z`;
  const seas = ICON_MARIA.map(([x, y, s]) => `<circle cx="${50 + x * r}" cy="${50 + y * r}" r="${s * r}"/>`).join('');
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' +
    '<defs>' +
    '<radialGradient id="face"><stop offset="0" stop-color="#fbf8f0"/><stop offset=".7" stop-color="#eeeadf"/><stop offset="1" stop-color="#cdc8bc"/></radialGradient>' +
    '<radialGradient id="glow"><stop offset=".6" stop-color="#dbe4ff" stop-opacity=".35"/><stop offset="1" stop-color="#dbe4ff" stop-opacity="0"/></radialGradient>' +
    '<filter id="soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2"/></filter>' +
    `<clipPath id="lit"><path transform="rotate(${deg(view.litAngle)} 50 50)" d="${lit}"/></clipPath>` +
    '</defs>' +
    `<circle cx="50" cy="50" r="${r + 16}" fill="url(#glow)" opacity="${(0.3 + 0.7 * view.fraction).toFixed(2)}"/>` +
    // The dark part, faintly lit by earthshine, with a fine rim so even a new moon shows.
    `<circle cx="50" cy="50" r="${r}" fill="#64748b" fill-opacity=".28" stroke="#e2e8f0" stroke-opacity=".3" stroke-width="1"/>` +
    '<g clip-path="url(#lit)">' +
    `<circle cx="50" cy="50" r="${r}" fill="url(#face)"/>` +
    `<g filter="url(#soft)" fill="#767c90" fill-opacity=".3" transform="rotate(${deg(view.faceAngle)} 50 50)">${seas}</g>` +
    '</g>' +
    '</svg>';
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
