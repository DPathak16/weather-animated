/** NOAA's planetary K-index list: [{ time_tag, kp, observed: "observed" | "estimated" | "predicted" }]. */
export interface KpEntry {
  time_tag: string;
  kp: number;
}

/** The north geomagnetic pole (2025). Aurora visibility follows geomagnetic, not geographic, latitude. */
const POLE_LAT = 80.8;
const POLE_LON = -72.8;
const RAD = Math.PI / 180;

/** A place's geomagnetic latitude in degrees (dipole model): Toronto is about 53°, Reykjavík about 64°. */
export function geomagneticLatitude(lat: number, lon: number): number {
  const s =
    Math.sin(lat * RAD) * Math.sin(POLE_LAT * RAD) +
    Math.cos(lat * RAD) * Math.cos(POLE_LAT * RAD) * Math.cos((lon - POLE_LON) * RAD);
  return Math.asin(Math.max(-1, Math.min(1, s))) / RAD;
}

/** Kp, read from NOAA's list: the 3-hour slot that contains `at`, or the nearest one. */
export function kpAt(list: KpEntry[], at: number): number | null {
  let best: number | null = null;
  let bestDist = Infinity;
  for (const e of list) {
    const t = Date.parse(`${e.time_tag.replace(' ', 'T').slice(0, 19)}Z`);
    if (!Number.isFinite(t) || typeof e.kp !== 'number') continue;
    const dist = at >= t && at < t + 3 * 3_600_000 ? 0 : Math.abs(at - t);
    if (dist < bestDist) {
      bestDist = dist;
      best = e.kp;
    }
  }
  return best;
}

/**
 * How strong the northern or southern lights look from a place, 0 to 1. The lights reach about
 * 66 − 2·Kp degrees of geomagnetic latitude (Kp 3: 60°, Kp 5: 56°, Kp 7: 52°); the further
 * poleward of that line, the brighter and higher in the sky. Cloud and daylight are left to the scene.
 */
export function auroraStrength(lat: number, lon: number, kp: number | null): number {
  const mlat = Math.abs(geomagneticLatitude(lat, lon));
  const line = 66 - 2 * (kp ?? 2);
  const s = (mlat - line + 2) / 8;
  // Right under the auroral oval, not deep inside the polar cap.
  const cap = mlat > 78 ? Math.max(0, 1 - (mlat - 78) / 8) : 1;
  // Quiet nights are faint; storms are bright.
  const intensity = Math.max(0.4, Math.min(1, 0.4 + 0.12 * (kp ?? 2)));
  return Math.max(0, Math.min(1, s)) * cap * intensity;
}
