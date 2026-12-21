import { samePlace } from './settings.service';
import { CITIES, SITE, cityDescription, cityFor, cityPlace, cityTitle, nearbyCities, parsePath, placePath, slugify, whereOf } from './seo';

const KITCHENER = { name: 'Kitchener', subtitle: 'Ontario, Canada', lat: 43.42537, lon: -80.5112, country: 'CA', id: 5992996 };

describe('page addresses', () => {
  it('makes plain, readable addresses from place names', () => {
    expect(slugify('São Paulo')).toBe('sao-paulo');
    expect(slugify('Kraków')).toBe('krakow');
    expect(slugify('Łódź')).toBe('lodz');
    expect(slugify("St. John's")).toBe('st-john-s');
    expect(slugify('  Ho Chi Minh City ')).toBe('ho-chi-minh-city');
    expect(slugify('दिल्ली')).toBe('');
  });

  it('has a valid, unique address for every listed city', () => {
    expect(CITIES.length).toBeGreaterThan(150);
    const slugs = new Set(CITIES.map((c) => c.slug));
    expect(slugs.size).toBe(CITIES.length);
    for (const c of CITIES) {
      expect(c.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      // Addresses ending in a number are for places looked up by ID.
      expect(c.slug).not.toMatch(/-\d+$/);
      expect(Math.abs(c.lat)).toBeLessThanOrEqual(90);
      expect(Math.abs(c.lon)).toBeLessThanOrEqual(180);
    }
    expect(SITE.featured.every((slug) => slugs.has(slug))).toBeTrue();
  });

  it('gives listed cities a short address, matched by ID or by name and position', () => {
    expect(placePath(KITCHENER)).toBe('/weather/kitchener');
    // Saved before IDs were kept, and spelled with an accent.
    expect(placePath({ name: 'Reykjavík', subtitle: 'Iceland', lat: 64.13548, lon: -21.89541, country: 'IS' })).toBe('/weather/reykjavik');
    // Same name, different place.
    expect(cityFor({ name: 'Toronto', subtitle: 'Ohio, United States', lat: 40.46, lon: -80.6, id: 5174095 })).toBeUndefined();
    expect(placePath(cityPlace(CITIES.find((c) => c.slug === 'london-ontario')!))).toBe('/weather/london-ontario');
  });

  it('gives any other place an address with its ID, and your location none', () => {
    expect(placePath({ name: 'Toronto', subtitle: 'Ohio, United States', lat: 40.46, lon: -80.6, id: 5174095 })).toBe(
      '/weather/toronto-ohio-united-states-5174095',
    );
    expect(placePath({ name: 'दिल्ली', subtitle: 'भारत', lat: 28.6, lon: 77.2, id: 1 })).toBe('/weather/place-1');
    const long = placePath({ name: 'Llanfairpwllgwyngyll', subtitle: 'Wales, United Kingdom of Great Britain and Northern Ireland', lat: 53.2, lon: -4.2, id: 7 })!;
    expect(long.length).toBeLessThan(85);
    expect(long).toMatch(/^\/weather\/llanfairpwllgwyngyll-wales-[a-z-]+[a-z]-7$/);
    expect(placePath({ name: 'My location', subtitle: '', lat: 1, lon: 2 })).toBeNull();
    expect(placePath({ name: 'Nowhere', subtitle: '', lat: 1, lon: 2 })).toBeNull();
  });

  it('treats a saved city and the same listed city as one place', () => {
    const listed = cityPlace(CITIES.find((c) => c.slug === 'toronto')!);
    const savedEarlier = { name: 'Toronto', subtitle: 'Ontario, Canada', lat: 43.70011, lon: -79.4163, country: 'CA' };
    expect(samePlace(savedEarlier, listed)).toBeTrue();
    expect(samePlace({ ...savedEarlier, lat: 50, lon: 50, id: 6167865 }, listed)).toBeTrue();
    expect(samePlace(savedEarlier, { name: 'Toronto', subtitle: 'Ohio, United States', lat: 40.46, lon: -80.6, id: 5174095 })).toBeFalse();
  });

  it('reads addresses back', () => {
    expect(parsePath('')).toEqual({ kind: 'home' });
    expect(parsePath('/')).toEqual({ kind: 'home' });
    expect(parsePath('/weather/toronto')).toEqual({ kind: 'city', city: CITIES.find((c) => c.slug === 'toronto')! });
    expect(parsePath('/weather/Toronto/?utm_source=x')).toEqual(jasmine.objectContaining({ kind: 'city' }));
    expect(parsePath('/weather/toronto-ohio-united-states-5174095')).toEqual({ kind: 'place', id: 5174095 });
    expect(parsePath('/weather/nowhere')).toEqual({ kind: 'missing' });
    expect(parsePath('/weather/%E0%A4')).toEqual({ kind: 'missing' });
    expect(parsePath('/weather/a/b')).toEqual({ kind: 'other' });
    expect(parsePath('/about')).toEqual({ kind: 'other' });
  });

  it('writes the same titles and descriptions as the pages built in advance', () => {
    expect(cityTitle('Toronto')).toBe('Toronto weather: hourly and 7-day forecast · What Is My Weather');
    expect(cityDescription(KITCHENER)).toContain('Live weather for Kitchener, Ontario, Canada:');
    expect(whereOf(cityPlace(CITIES.find((c) => c.slug === 'singapore')!))).toBe('Singapore');
  });

  it('links to nearby cities, in the same country first, or to well-known ones', () => {
    const near = nearbyCities(KITCHENER);
    expect(near.length).toBe(12);
    expect(near.map((c) => c.slug)).not.toContain('kitchener');
    expect(near[0].slug).toBe('waterloo');
    expect(near.slice(0, 10).every((c) => c.cc === 'CA')).toBeTrue();
    expect(nearbyCities(null).map((c) => c.slug)).toEqual(SITE.featured.slice(0, 12));
  });
});
