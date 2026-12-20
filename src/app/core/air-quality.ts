import { t } from './i18n';
import { AirQualityResponse } from './weather.models';
import { hourLabel } from './weather-theme-util';

export interface AqiLevel {
  label: 'Good' | 'Moderate' | 'Unhealthy for sensitive groups' | 'Unhealthy' | 'Very unhealthy' | 'Hazardous';
  /** Text colour that reads well on the dark glass panels. */
  color: string;
  advice: string;
  /** 0 for Good up to 5 for Hazardous. */
  rank: number;
}

/** The US EPA Air Quality Index bands. */
export function aqiLevel(aqi: number): AqiLevel {
  if (aqi <= 50) return { rank: 0, label: 'Good', color: '#6ee7b7', advice: t('Great air today. Enjoy being outside.') };
  if (aqi <= 100)
    return { rank: 1, label: 'Moderate', color: '#fde047', advice: t('Fine for most people. If you’re very sensitive, take it a little easier outdoors.') };
  if (aqi <= 150)
    return {
      rank: 2,
      label: 'Unhealthy for sensitive groups',
      color: '#fdba74',
      advice: t('People with asthma or heart conditions, children and older adults should cut back on long outdoor exercise.'),
    };
  if (aqi <= 200)
    return { rank: 3, label: 'Unhealthy', color: '#fca5a5', advice: t('Everyone should cut back on long or hard outdoor exercise.') };
  if (aqi <= 300)
    return { rank: 4, label: 'Very unhealthy', color: '#d8b4fe', advice: t('Avoid long outdoor exercise. Sensitive groups should stay indoors.') };
  return { rank: 5, label: 'Hazardous', color: '#fda4af', advice: t('Health warning: everyone should avoid being active outdoors.') };
}

export type PollenLevelName = 'None' | 'Low' | 'Moderate' | 'High' | 'Very high';

/** Rough bands for pollen grains per m³ of air. */
export function pollenLevel(grains: number): PollenLevelName {
  if (grains < 1) return 'None';
  if (grains < 10) return 'Low';
  if (grains < 50) return 'Moderate';
  if (grains < 200) return 'High';
  return 'Very high';
}

export interface AirView {
  aqi: number;
  level: AqiLevel;
  /** Where the AQI sits on the 0–300 colour bar, in %. */
  marker: number;
  pollutants: { name: string; value: string }[];
  /** A note when the air gets worse later, such as "Worse later: 112 around 6 PM". */
  peak: string;
  /** Null when there's no pollen forecast for this place (outside Europe). */
  pollen: { name: string; level: PollenLevelName }[] | null;
}

const POLLEN_NAMES: [keyof AirQualityResponse['current'], string][] = [
  ['grass_pollen', 'Grass'],
  ['birch_pollen', 'Birch'],
  ['alder_pollen', 'Alder'],
  ['olive_pollen', 'Olive'],
  ['mugwort_pollen', 'Mugwort'],
  ['ragweed_pollen', 'Ragweed'],
];

function fmt(value: number | null): string {
  return value == null ? '–' : String(Math.round(value));
}

/** Turns the air quality response into what the panel shows. Null if there's no AQI for this place. */
export function buildAirView(aq: AirQualityResponse): AirView | null {
  const c = aq.current;
  if (c.us_aqi == null) return null;
  const aqi = Math.round(c.us_aqi);
  const level = aqiLevel(aqi);

  // The worst hour over the next 24, if it's in a worse band than now.
  let peak = '';
  const start = aq.hourly.time.findIndex((t) => t.slice(0, 13) === c.time.slice(0, 13));
  if (start >= 0) {
    let worst = -1;
    for (let i = start + 1; i < Math.min(aq.hourly.time.length, start + 25); i++) {
      const v = aq.hourly.us_aqi[i];
      if (v != null && (worst < 0 || v > (aq.hourly.us_aqi[worst] ?? -1))) worst = i;
    }
    const worstAqi = worst >= 0 ? aq.hourly.us_aqi[worst] : null;
    if (worstAqi != null && aqiLevel(worstAqi).rank > level.rank) {
      peak = t('Getting worse later: {aqi} ({level}) around {time}.', {
        aqi: Math.round(worstAqi),
        level: t(aqiLevel(worstAqi).label).toLowerCase(),
        time: hourLabel(aq.hourly.time[worst]),
      });
    }
  }

  const pollenValues = POLLEN_NAMES.map(([key, name]) => ({ name, grains: c[key] as number | null }));
  const hasPollen = pollenValues.some((p) => p.grains != null);

  return {
    aqi,
    level,
    marker: (Math.min(aqi, 300) / 300) * 100,
    pollutants: [
      { name: 'PM2.5', value: fmt(c.pm2_5) },
      { name: 'PM10', value: fmt(c.pm10) },
      { name: 'Ozone', value: fmt(c.ozone) },
      { name: 'NO₂', value: fmt(c.nitrogen_dioxide) },
    ],
    peak,
    pollen: hasPollen
      ? pollenValues
          .filter((p) => p.grains != null && p.grains >= 1)
          .sort((a, b) => (b.grains ?? 0) - (a.grains ?? 0))
          .map((p) => ({ name: p.name, level: pollenLevel(p.grains ?? 0) }))
      : null,
  };
}
