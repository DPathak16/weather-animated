/**
 * Page addresses and search-engine text. Every city has a page at /weather/<slug>: the cities in
 * src/seo/cities.json get short addresses (/weather/toronto) and are built in advance by
 * scripts/seo-pages.mjs; any other place uses its Open-Meteo ID (/weather/kitchener-ontario-canada-5992996).
 *
 * scripts/seo-pages.mjs writes the same titles and descriptions into the pages it builds, from the
 * same settings (src/seo/site.json), so what search engines read first matches what the app shows.
 */
import citiesData from '../../seo/cities.json';
import site from '../../seo/site.json';
import type { Suggestion } from './weather.models';

export interface City {
  slug: string;
  name: string;
  admin1?: string;
  country: string;
  /** Two-letter country code. */
  cc: string;
  lat: number;
  lon: number;
  /** Open-Meteo's (GeoNames) place ID. */
  id: number;
}

export const SITE = site;
export const CITIES: readonly City[] = citiesData as City[];

const BY_SLUG = new Map(CITIES.map((c) => [c.slug, c]));
const BY_ID = new Map(CITIES.map((c) => [c.id, c]));

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** "São Paulo" → "sao-paulo". Letters with no plain form (ł, ø, ß…) are spelled out; anything else non-Latin is dropped. */
export function slugify(s: string): string {
  const latin = s.replace(/[łŁ]/g, 'l').replace(/[øØ]/g, 'o').replace(/[æÆ]/g, 'ae').replace(/ß/g, 'ss').replace(/[đĐ]/g, 'd').replace(/ı/g, 'i');
  return fold(latin)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function distanceKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

/** A city from the list as the app's place. */
export function cityPlace(c: City): Suggestion {
  return { name: c.name, subtitle: [c.admin1, c.country].filter(Boolean).join(', '), lat: c.lat, lon: c.lon, country: c.cc, id: c.id };
}

/** The listed city a place is, matched by ID or, for places saved before IDs were kept, by name and position. */
export function cityFor(place: Suggestion): City | undefined {
  const byId = place.id != null ? BY_ID.get(place.id) : undefined;
  if (byId) return byId;
  const name = fold(place.name);
  return CITIES.find((c) => fold(c.name) === name && distanceKm(c, place) < 30);
}

/** A place's page address, or null for one that has none (your location). */
export function placePath(place: Suggestion): string | null {
  const city = cityFor(place);
  if (city) return `/weather/${city.slug}`;
  if (place.id == null || place.name === 'My location') return null;
  let words = slugify(`${place.name} ${place.subtitle}`);
  // Long names are cut at a whole word.
  if (words.length > 60) words = words.slice(0, 61).replace(/-[^-]*$/, '');
  return `/weather/${words || 'place'}-${place.id}`;
}

export type Route =
  | { kind: 'home' }
  | { kind: 'city'; city: City }
  | { kind: 'place'; id: number }
  /** A /weather/ address that isn't a city we know. */
  | { kind: 'missing' }
  /** Any other address. */
  | { kind: 'other' };

/** What an address asks for. */
export function parsePath(path: string): Route {
  const p = path.split(/[?#]/)[0].replace(/\/+$/, '');
  if (p === '' || p === '/index.html') return { kind: 'home' };
  const m = /^\/weather\/([^/]+)$/.exec(p);
  if (!m) return { kind: 'other' };
  let slug: string;
  try {
    slug = decodeURIComponent(m[1]).toLowerCase();
  } catch {
    return { kind: 'missing' };
  }
  const city = BY_SLUG.get(slug);
  if (city) return { kind: 'city', city };
  const id = /-(\d{1,10})$/.exec(slug);
  return id ? { kind: 'place', id: Number(id[1]) } : { kind: 'missing' };
}

/** "Toronto, Ontario, Canada", without repeats such as "Singapore, Singapore". */
export function whereOf(place: Suggestion): string {
  const parts = [place.name, ...place.subtitle.split(', ')].filter(Boolean);
  return parts.filter((part, i) => part !== parts[i - 1]).join(', ');
}

export const homeTitle = () => `${SITE.name} · ${SITE.tagline}`;
export const cityHeading = (name: string) => SITE.cityHeading.replace('{city}', name);
export const cityTitle = (name: string) => `${cityHeading(name)} · ${SITE.name}`;
export const cityDescription = (place: Suggestion) => SITE.cityDescription.replace('{where}', whereOf(place));
/** The full address of a page, for links that leave the site (canonical tags, shared links). */
export const absoluteUrl = (path: string) => SITE.url + path;

/**
 * Other cities to link to from a page: the nearest ones, in the same country first. With no place,
 * the best-known cities around the world.
 */
export function nearbyCities(place: Suggestion | null | undefined, count = 12): City[] {
  if (!place) return SITE.featured.map((slug) => BY_SLUG.get(slug)).filter((c): c is City => !!c).slice(0, count);
  const here = cityFor(place);
  const cc = here?.cc ?? place.country;
  return CITIES.filter((c) => c !== here)
    .map((c) => ({ c, rank: (c.cc === cc ? 0 : 1e6) + distanceKm(c, place) }))
    .sort((a, b) => a.rank - b.rank)
    .slice(0, count)
    .map((x) => x.c);
}
