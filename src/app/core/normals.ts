import { t } from './i18n';
import { Units, toUnitTemp } from './units';

/** Open-Meteo's archive: one value per day for the last ten full years. */
export interface ArchiveResponse {
  daily: {
    time: string[];
    temperature_2m_max: (number | null)[];
    temperature_2m_min: (number | null)[];
  };
}

export interface Normal {
  /** The usual high and low for the date, in °C. */
  hiC: number;
  loC: number;
  /** How many years of data went in. */
  years: number;
}

const dayOfYear = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / 86_400_000);
};

/** The ten-year average high and low for a date, from the days within a week of it each year. */
export function normalFor(archive: ArchiveResponse, isoDate: string, window = 7): Normal | null {
  const target = dayOfYear(isoDate);
  const d = archive.daily;
  let hi = 0;
  let lo = 0;
  let n = 0;
  const years = new Set<string>();
  d.time.forEach((t, i) => {
    const diff = Math.abs(dayOfYear(t) - target);
    if (Math.min(diff, 365 - diff) > window) return;
    const max = d.temperature_2m_max[i];
    const min = d.temperature_2m_min[i];
    if (max == null || min == null) return;
    hi += max;
    lo += min;
    n++;
    years.add(t.slice(0, 4));
  });
  return n ? { hiC: hi / n, loC: lo / n, years: years.size } : null;
}

/** "4° warmer than usual for this time of year", in the units shown. */
export function versusNormal(todayHiC: number | null | undefined, normal: Normal | null, units: Units): string {
  if (todayHiC == null || !normal) return '';
  const diff = Math.round(toUnitTemp(todayHiC, units) - toUnitTemp(normal.hiC, units));
  if (Math.abs(diff) <= 1) return t('About average for this time of year.');
  return t(diff > 0 ? '{n}° warmer than usual for this time of year.' : '{n}° colder than usual for this time of year.', {
    n: Math.abs(diff),
  });
}
