/** Metric shows °C, km/h and km; imperial shows °F, mph and miles. */
export type Units = 'metric' | 'imperial';

export function toUnitTemp(celsius: number, units: Units): number {
  return units === 'imperial' ? (celsius * 9) / 5 + 32 : celsius;
}

/** "7°", or "7°C" / "45°F" with `withUnit`. A dash when there's no value. */
export function formatTemp(celsius: number | null | undefined, units: Units, withUnit = false): string {
  if (celsius == null || Number.isNaN(celsius)) return '–';
  const value = Math.round(toUnitTemp(celsius, units));
  return `${value}°${withUnit ? (units === 'imperial' ? 'F' : 'C') : ''}`;
}

export function formatSpeed(kmh: number | null | undefined, units: Units): string {
  if (kmh == null) return '–';
  return units === 'imperial' ? `${Math.round(kmh / 1.609344)} mph` : `${Math.round(kmh)} km/h`;
}

export function formatDistance(metres: number | null | undefined, units: Units): string {
  if (metres == null) return '–';
  if (units === 'imperial') {
    const miles = metres / 1609.344;
    return `${miles >= 10 ? Math.round(miles) : miles.toFixed(1)} mi`;
  }
  const km = metres / 1000;
  return `${km >= 10 ? Math.round(km) : km.toFixed(1)} km`;
}

const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];

/** The 16-point compass name for a direction in degrees: 0 → "N", 225 → "SW". */
export function compassPoint(degrees: number): string {
  return COMPASS[Math.round((((degrees % 360) + 360) % 360) / 22.5) % 16];
}

export interface UvLevel {
  label: 'Low' | 'Moderate' | 'High' | 'Very high' | 'Extreme';
  advice: string;
}

/** The WHO UV index bands. */
export function uvLevel(uv: number): UvLevel {
  if (uv < 3) return { label: 'Low', advice: 'No protection needed.' };
  if (uv < 6) return { label: 'Moderate', advice: 'Sunscreen if you’re out for long.' };
  if (uv < 8) return { label: 'High', advice: 'Sunscreen, hat and shade at midday.' };
  if (uv < 11) return { label: 'Very high', advice: 'Avoid the midday sun.' };
  return { label: 'Extreme', advice: 'Stay in the shade if you can.' };
}

export function humidityFeel(percent: number): string {
  if (percent < 30) return 'Dry air';
  if (percent < 60) return 'Comfortable';
  if (percent < 80) return 'A bit humid';
  return 'Very humid';
}

/** A short note on why "feels like" differs from the real temperature. */
export function feelsLikeNote(actualC: number, feelsC: number): string {
  const diff = feelsC - actualC;
  if (diff <= -2) return 'Wind makes it feel colder.';
  if (diff >= 2) return 'Humidity makes it feel warmer.';
  return 'Close to the actual temperature.';
}
