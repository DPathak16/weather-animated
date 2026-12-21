// Builds src/seo/cities.json: the cities that get their own page (/weather/<slug>), built in
// advance so search engines can read them. Each is looked up on Open-Meteo's geocoding service,
// the same one the app's search uses, so its ID and coordinates match what a search finds.
//
// Run it again after editing the list:  node scripts/make-cities.mjs
// It needs the internet; the site's build doesn't (it only reads the JSON this writes).

import { writeFile } from 'node:fs/promises';

/** [search name, country code, region it must be in (optional), page address (optional)] */
const LIST = [
  // Canada
  ['Toronto', 'CA'], ['Montreal', 'CA'], ['Vancouver', 'CA'], ['Calgary', 'CA'], ['Edmonton', 'CA'],
  ['Ottawa', 'CA'], ['Winnipeg', 'CA'], ['Québec', 'CA', 'Quebec', 'quebec-city'], ['Hamilton', 'CA', 'Ontario'],
  ['Kitchener', 'CA'], ['Waterloo', 'CA', 'Ontario'], ['London', 'CA', 'Ontario', 'london-ontario'],
  ['Halifax', 'CA'], ['Victoria', 'CA', 'British Columbia', 'victoria-bc'], ['Mississauga', 'CA'],
  ['Saskatoon', 'CA'], ['Regina', 'CA'], ["St. John's", 'CA', 'Newfoundland and Labrador', 'st-johns'],
  // United States
  ['New York', 'US', 'New York'], ['Los Angeles', 'US'], ['Chicago', 'US'], ['Houston', 'US'], ['Phoenix', 'US'],
  ['Philadelphia', 'US'], ['San Antonio', 'US'], ['San Diego', 'US'], ['Dallas', 'US'], ['San Francisco', 'US'],
  ['Seattle', 'US'], ['Boston', 'US'], ['Miami', 'US'], ['Atlanta', 'US'], ['Denver', 'US'], ['Las Vegas', 'US'],
  ['Washington', 'US', 'District of Columbia', 'washington-dc'], ['Austin', 'US', 'Texas'], ['Nashville', 'US'],
  ['Portland', 'US', 'Oregon'], ['Orlando', 'US'], ['Minneapolis', 'US'], ['Detroit', 'US'], ['New Orleans', 'US'],
  ['Honolulu', 'US'], ['Salt Lake City', 'US'], ['Charlotte', 'US'], ['Anchorage', 'US'],
  // Latin America and the Caribbean
  ['Mexico City', 'MX'], ['Guadalajara', 'MX'], ['Monterrey', 'MX'], ['Cancún', 'MX'], ['Bogotá', 'CO'],
  ['Medellín', 'CO'], ['Lima', 'PE'], ['Santiago', 'CL'], ['Buenos Aires', 'AR'], ['São Paulo', 'BR'],
  ['Rio de Janeiro', 'BR'], ['Havana', 'CU'], ['Quito', 'EC'], ['Montevideo', 'UY'], ['Panama City', 'PA', '', 'panama-city'],
  ['San Juan', 'PR'], ['Santo Domingo', 'DO'],
  // United Kingdom and Ireland
  ['London', 'GB'], ['Manchester', 'GB'], ['Birmingham', 'GB'], ['Edinburgh', 'GB'], ['Glasgow', 'GB'],
  ['Liverpool', 'GB'], ['Bristol', 'GB'], ['Leeds', 'GB'], ['Cardiff', 'GB'], ['Belfast', 'GB'], ['Dublin', 'IE'],
  // Rest of Europe
  ['Paris', 'FR'], ['Lyon', 'FR'], ['Marseille', 'FR'], ['Nice', 'FR'], ['Toulouse', 'FR'], ['Bordeaux', 'FR'],
  ['Madrid', 'ES'], ['Barcelona', 'ES'], ['Valencia', 'ES'], ['Seville', 'ES'], ['Málaga', 'ES'], ['Lisbon', 'PT'],
  ['Porto', 'PT'], ['Rome', 'IT'], ['Milan', 'IT'], ['Naples', 'IT'], ['Florence', 'IT'], ['Venice', 'IT'],
  ['Berlin', 'DE'], ['Munich', 'DE'], ['Hamburg', 'DE'], ['Frankfurt am Main', 'DE', '', 'frankfurt'], ['Cologne', 'DE'],
  ['Amsterdam', 'NL'], ['Brussels', 'BE'], ['Vienna', 'AT'], ['Zurich', 'CH'], ['Geneva', 'CH'], ['Prague', 'CZ'],
  ['Budapest', 'HU'], ['Warsaw', 'PL'], ['Kraków', 'PL'], ['Copenhagen', 'DK'], ['Stockholm', 'SE'], ['Oslo', 'NO'],
  ['Helsinki', 'FI'], ['Reykjavík', 'IS'], ['Athens', 'GR'], ['Istanbul', 'TR'], ['Kyiv', 'UA'], ['Bucharest', 'RO'],
  ['Moscow', 'RU'],
  // India
  ['Mumbai', 'IN'], ['Delhi', 'IN'], ['Bengaluru', 'IN'], ['Hyderabad', 'IN'], ['Chennai', 'IN'], ['Kolkata', 'IN'],
  ['Pune', 'IN'], ['Ahmedabad', 'IN'], ['Jaipur', 'IN'], ['Lucknow', 'IN'], ['Surat', 'IN'], ['Chandigarh', 'IN'],
  ['Kochi', 'IN'], ['Indore', 'IN'], ['Bhopal', 'IN'], ['Patna', 'IN'], ['Varanasi', 'IN'], ['Agra', 'IN'], ['Amritsar', 'IN'],
  // Rest of Asia
  ['Tokyo', 'JP'], ['Osaka', 'JP'], ['Kyoto', 'JP'], ['Seoul', 'KR'], ['Beijing', 'CN'], ['Shanghai', 'CN'],
  ['Hong Kong', 'HK'], ['Taipei', 'TW'], ['Singapore', 'SG'], ['Bangkok', 'TH'], ['Kuala Lumpur', 'MY'],
  ['Jakarta', 'ID'], ['Manila', 'PH'], ['Ho Chi Minh City', 'VN'], ['Hanoi', 'VN'], ['Dhaka', 'BD'], ['Karachi', 'PK'],
  ['Lahore', 'PK'], ['Kathmandu', 'NP'], ['Colombo', 'LK'],
  // Middle East
  ['Dubai', 'AE'], ['Abu Dhabi', 'AE'], ['Doha', 'QA'], ['Riyadh', 'SA'], ['Tel Aviv', 'IL'], ['Amman', 'JO'],
  ['Tehran', 'IR'], ['Kuwait City', 'KW'], ['Muscat', 'OM'],
  // Africa
  ['Cairo', 'EG'], ['Lagos', 'NG'], ['Nairobi', 'KE'], ['Johannesburg', 'ZA'], ['Cape Town', 'ZA'], ['Casablanca', 'MA'],
  ['Marrakesh', 'MA'], ['Accra', 'GH'], ['Addis Ababa', 'ET'], ['Dakar', 'SN'], ['Tunis', 'TN'],
  // Oceania
  ['Sydney', 'AU'], ['Melbourne', 'AU'], ['Brisbane', 'AU'], ['Perth', 'AU'], ['Adelaide', 'AU'], ['Auckland', 'NZ'],
  ['Wellington', 'NZ'],
];

const fold = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** Same rules as slugify() in src/app/core/seo.ts. */
const slugify = (s) =>
  fold(s.replace(/[łŁ]/g, 'l').replace(/[øØ]/g, 'o').replace(/[æÆ]/g, 'ae').replace(/ß/g, 'ss').replace(/[đĐ]/g, 'd').replace(/ı/g, 'i'))
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const cities = [];
for (const [query, cc, region, slug] of LIST) {
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(query)}&count=20&language=en&format=json`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${query}: HTTP ${res.status}`);
  const found = ((await res.json()).results ?? []).find(
    (r) => r.country_code === cc && (!region || fold(r.admin1 ?? '') === fold(region)),
  );
  if (!found) throw new Error(`${query} (${cc}${region ? ', ' + region : ''}): not found`);
  cities.push({
    slug: slug || slugify(found.name),
    name: found.name,
    ...(found.admin1 && found.admin1 !== found.name ? { admin1: found.admin1 } : {}),
    country: found.country,
    cc,
    lat: Math.round(found.latitude * 1e4) / 1e4,
    lon: Math.round(found.longitude * 1e4) / 1e4,
    id: found.id,
  });
  console.log(`${cities.at(-1).slug.padEnd(20)} ${found.name}, ${found.admin1 ?? ''}, ${cc}  pop ${found.population ?? '?'}`);
  await new Promise((r) => setTimeout(r, 80));
}

const slugs = new Set(cities.map((c) => c.slug));
if (slugs.size !== cities.length) throw new Error('Two cities have the same page address');
await writeFile(new URL('../src/seo/cities.json', import.meta.url), JSON.stringify(cities, null, 1) + '\n');
console.log(`\nWrote ${cities.length} cities.`);
