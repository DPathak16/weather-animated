/** An official weather warning, from either country's weather service, in one shape. */
export interface WeatherAlert {
  /** "Snowfall warning", "Winter Weather Advisory". */
  title: string;
  severity: 'extreme' | 'severe' | 'moderate' | 'minor';
  /** Where it applies, such as "City of Toronto". */
  area: string;
  /** When it ends, as a moment (ms), if given. */
  until: number | null;
  /** The full text. */
  text: string;
  source: 'US National Weather Service' | 'Environment Canada';
}

/** The US National Weather Service: alerts active at a point (api.weather.gov). */
export interface NwsResponse {
  features?: {
    properties: {
      event: string;
      severity?: string;
      areaDesc?: string;
      ends?: string | null;
      expires?: string | null;
      description?: string | null;
      instruction?: string | null;
      status?: string;
      messageType?: string;
    };
  }[];
}

/** Environment and Climate Change Canada's alerts (api.weather.gc.ca, weather-alerts). */
export interface EcccResponse {
  features?: {
    properties: {
      alert_name_en: string;
      alert_type: 'warning' | 'watch' | 'advisory' | 'statement' | string;
      alert_text_en?: string;
      feature_name_en?: string;
      status_en?: string;
      event_end_datetime?: string | null;
      expiration_datetime?: string | null;
      risk_colour_en?: string;
    };
  }[];
}

/** Rough boxes around each country; points in both (near the border) ask both services. */
export const inUsArea = (lat: number, lon: number) => lat >= 17.5 && lat <= 72 && lon >= -180 && lon <= -64.5;
export const inCanadaArea = (lat: number, lon: number) => lat >= 41.6 && lat <= 84 && lon >= -141.1 && lon <= -52.5;

/** The US and the territories the National Weather Service issues warnings for. */
const NWS_COUNTRIES = new Set(['US', 'PR', 'GU', 'VI', 'AS', 'MP']);

/**
 * Which warning services cover a place. With its country known, just that country's;
 * otherwise ("My location", places saved before countries were kept) by the rough map
 * boxes, which overlap along the border, so both get asked there.
 */
export function alertServices(lat: number, lon: number, country?: string): { nws: boolean; eccc: boolean } {
  if (country) return { nws: NWS_COUNTRIES.has(country), eccc: country === 'CA' };
  return { nws: inUsArea(lat, lon), eccc: inCanadaArea(lat, lon) };
}

const RANK: Record<WeatherAlert['severity'], number> = { extreme: 0, severe: 1, moderate: 2, minor: 3 };

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function fromNws(res: NwsResponse | null): WeatherAlert[] {
  return (res?.features ?? [])
    .map((f) => f.properties)
    .filter((p) => p.status !== 'Test' && p.messageType !== 'Cancel' && !!p.event)
    .map((p) => {
      const sev = (p.severity ?? '').toLowerCase();
      const end = Date.parse(p.ends ?? p.expires ?? '');
      return {
        title: p.event,
        severity: sev === 'extreme' ? 'extreme' : sev === 'severe' ? 'severe' : sev === 'moderate' ? 'moderate' : 'minor',
        area: p.areaDesc ?? '',
        until: Number.isFinite(end) ? end : null,
        text: [p.description, p.instruction].filter(Boolean).join('\n\n').trim(),
        source: 'US National Weather Service',
      } satisfies WeatherAlert;
    });
}

export function fromEccc(res: EcccResponse | null): WeatherAlert[] {
  const out: WeatherAlert[] = [];
  for (const f of res?.features ?? []) {
    const p = f.properties;
    if (!p?.alert_name_en || p.status_en === 'ended') continue;
    // The same alert comes once per forecast region it covers; keep one of each.
    if (out.some((a) => a.title.toLowerCase() === p.alert_name_en.toLowerCase())) continue;
    const red = p.risk_colour_en === 'red';
    const severity: WeatherAlert['severity'] =
      p.alert_type === 'warning' ? (red ? 'extreme' : 'severe') : p.alert_type === 'statement' ? 'minor' : 'moderate';
    const end = Date.parse(p.event_end_datetime ?? p.expiration_datetime ?? '');
    out.push({
      title: capitalise(p.alert_name_en),
      severity,
      area: p.feature_name_en ?? '',
      until: Number.isFinite(end) ? end : null,
      text: (p.alert_text_en ?? '').trim(),
      source: 'Environment Canada',
    });
  }
  return out;
}

/** Most serious first. */
export function sortAlerts(list: WeatherAlert[]): WeatherAlert[] {
  return [...list].sort((a, b) => RANK[a.severity] - RANK[b.severity]);
}
