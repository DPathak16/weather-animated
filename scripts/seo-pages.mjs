// Builds the pages search engines read, after `ng build` (npm run build runs both):
//
//   weather/<slug>.html   a page for each city in src/seo/cities.json, with its own title,
//                         description, canonical address, link preview, structured data and a
//                         short text version of the page; the app replaces that text when it starts
//   weather/place.html    the page for any other place (/weather/<name>-<id>, see vercel.json)
//   404.html              the not-found page
//   sitemap.xml, robots.txt
//
// The home page's tags live in src/index.html (between the seo:start and seo:end markers). This
// checks they match src/seo/site.json, and `--update-index` rewrites them. The built index.html
// itself is never changed: the service worker checks it against a hash taken during the build.
//
// Titles and descriptions follow the same templates as src/app/core/seo.ts, which sets them in the app.

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SITE = JSON.parse(await readFile(join(root, 'src/seo/site.json'), 'utf8'));
const CITIES = JSON.parse(await readFile(join(root, 'src/seo/cities.json'), 'utf8'));
const OUT = join(root, 'dist/weather-animated/browser');
const MARKERS = /<!-- seo:start -->[\s\S]*?<!-- seo:end -->/;

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
/** JSON for a <script> tag: "<" escaped so text can't close the tag. */
const ldJson = (data) => JSON.stringify(data).replace(/</g, '\\u003c');
const abs = (path) => SITE.url + path;

const homeTitle = `${SITE.name} · ${SITE.tagline}`;
const cityHeading = (c) => SITE.cityHeading.replace('{city}', c.name);
const cityTitle = (c) => `${cityHeading(c)} · ${SITE.name}`;
/** "Toronto, Ontario, Canada", without repeats such as "Singapore, Singapore" (as whereOf() in seo.ts). */
const whereOf = (c) => [c.name, c.admin1, c.country].filter(Boolean).filter((p, i, all) => p !== all[i - 1]).join(', ');
const cityDescription = (c) => SITE.cityDescription.replace('{where}', whereOf(c));

function distanceKm(a, b) {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
/** The nearest other cities, in the same country first (as nearbyCities() in seo.ts). */
const nearby = (city, count = 12) =>
  CITIES.filter((c) => c !== city)
    .map((c) => ({ c, rank: (c.cc === city.cc ? 0 : 1e6) + distanceKm(c, city) }))
    .sort((a, b) => a.rank - b.rank)
    .slice(0, count)
    .map((x) => x.c);
const featured = SITE.featured.map((slug) => CITIES.find((c) => c.slug === slug)).filter(Boolean);

/** The tags between the seo markers. */
function tags({ title, description, path, data }) {
  const lines = [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(description)}">`,
    ...(path ? [`<link rel="canonical" href="${esc(abs(path))}">`] : []),
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="${esc(SITE.name)}">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(description)}">`,
    ...(path ? [`<meta property="og:url" content="${esc(abs(path))}">`] : []),
    `<meta property="og:image" content="${esc(abs(SITE.ogImage))}">`,
    `<meta property="og:image:width" content="1200">`,
    `<meta property="og:image:height" content="630">`,
    `<meta property="og:image:alt" content="${esc(SITE.ogImageAlt)}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    ...(data ? [`<script type="application/ld+json">${ldJson(data)}</script>`] : []),
  ];
  return `<!-- seo:start -->\n${lines.map((l) => `  ${l}`).join('\n')}\n  <!-- seo:end -->`;
}

const homeTags = () =>
  tags({
    title: homeTitle,
    description: SITE.homeDescription,
    path: '/',
    data: {
      '@context': 'https://schema.org',
      '@graph': [
        { '@type': 'WebSite', '@id': abs('/#website'), url: abs('/'), name: SITE.name, description: SITE.homeDescription, inLanguage: 'en' },
        {
          '@type': 'WebApplication',
          '@id': abs('/#app'),
          name: SITE.name,
          url: abs('/'),
          description: SITE.homeDescription,
          applicationCategory: 'UtilitiesApplication',
          operatingSystem: 'Any',
          browserRequirements: 'Requires JavaScript',
          isAccessibleForFree: true,
          offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
          image: abs(SITE.ogImage),
          inLanguage: ['en', 'es', 'fr', 'hi'],
        },
      ],
    },
  });

function cityTags(c) {
  const path = `/weather/${c.slug}`;
  return tags({
    title: cityTitle(c),
    description: cityDescription(c),
    path,
    data: {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebPage',
          '@id': abs(path),
          url: abs(path),
          name: cityTitle(c),
          description: cityDescription(c),
          inLanguage: 'en',
          isPartOf: { '@id': abs('/#website') },
          breadcrumb: { '@id': abs(`${path}#breadcrumb`) },
          about: {
            '@type': 'City',
            name: c.name,
            address: { '@type': 'PostalAddress', ...(c.admin1 ? { addressRegion: c.admin1 } : {}), addressCountry: c.cc },
            geo: { '@type': 'GeoCoordinates', latitude: c.lat, longitude: c.lon },
          },
        },
        {
          '@type': 'BreadcrumbList',
          '@id': abs(`${path}#breadcrumb`),
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: SITE.name, item: abs('/') },
            { '@type': 'ListItem', position: 2, name: `${c.name} weather`, item: abs(path) },
          ],
        },
      ],
    },
  });
}

const links = (cities) => cities.map((c) => `<li><a href="/weather/${c.slug}">${esc(c.name)}</a></li>`).join('');

/** What a city page says before the app starts. The app replaces it with the real page. */
const cityText = (c) =>
  `<main class="seo-static"><h1>${esc(cityHeading(c))}</h1><p>${esc(cityDescription(c))}</p>` +
  `<p>The current conditions, the next 24 hours, the 7-day forecast and the animated sky load with JavaScript.</p>` +
  `<h2>Weather nearby</h2><ul>${links(nearby(c))}</ul>` +
  `<h2>Weather around the world</h2><ul>${links(featured.filter((f) => f !== c))}</ul>` +
  `<p><a href="/">${esc(SITE.name)}</a></p></main>`;

/** Replaces exactly one occurrence, and fails loudly if the page doesn't look as expected. */
function replaceOnce(html, find, replacement, what) {
  const count = typeof find === 'string' ? html.split(find).length - 1 : (html.match(new RegExp(find, 'g')) ?? []).length;
  if (count !== 1) throw new Error(`seo-pages: expected one ${what} in index.html, found ${count}`);
  return html.replace(find, () => replacement);
}

function notFoundPage() {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Page not found · ${esc(SITE.name)}</title>
  <meta name="robots" content="noindex">
  <meta name="theme-color" content="#0c1024">
  <link rel="icon" href="/favicon.ico" sizes="32x32">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <style>
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; color: #fff; text-align: center;
      font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      background: radial-gradient(60% 45% at 50% 38%, rgba(96, 142, 230, 0.35), transparent 70%), linear-gradient(180deg, #0c1024 0%, #15204a 45%, #2b4486 100%); }
    main { padding: 2rem 1.5rem; max-width: 36rem; }
    img { width: 96px; height: 96px; }
    h1 { margin: 16px 0 8px; font-size: 26px; }
    p { margin: 0 0 20px; color: rgba(255, 255, 255, 0.78); }
    .home { display: inline-block; padding: 10px 20px; border-radius: 999px; background: #fff; color: #0f172a; font-weight: 600; text-decoration: none; }
    h2 { margin: 32px 0 8px; font-size: 12px; text-transform: uppercase; letter-spacing: 0.08em; color: rgba(255, 255, 255, 0.7); }
    ul { display: flex; flex-wrap: wrap; justify-content: center; gap: 4px 14px; margin: 0; padding: 0; list-style: none; }
    ul a { color: rgba(255, 255, 255, 0.85); }
  </style>
</head>
<body>
  <main>
    <img src="/favicon.svg" alt="">
    <h1>This page isn’t on the map</h1>
    <p>The address may be mistyped, or the page has moved. Search for any city from the home page.</p>
    <a class="home" href="/">Go to ${esc(SITE.name)}</a>
    <h2>Weather around the world</h2>
    <ul>${links(featured)}</ul>
  </main>
</body>
</html>
`;
}

// ─── Run ──────────────────────────────────────────────────────────────────────

if (process.argv.includes('--update-index')) {
  const file = join(root, 'src/index.html');
  const src = await readFile(file, 'utf8');
  await writeFile(file, replaceOnce(src, MARKERS, homeTags(), 'seo:start/seo:end block'));
  console.log('seo-pages: updated the home page tags in src/index.html');
  process.exit(0);
}

const index = await readFile(join(OUT, 'index.html'), 'utf8');
const block = index.match(MARKERS)?.[0];
const squash = (s) => s.replace(/\s+/g, ' ').trim();
if (!block || squash(block) !== squash(homeTags())) {
  throw new Error('seo-pages: the home page tags in src/index.html are out of date. Run: node scripts/seo-pages.mjs --update-index');
}

await mkdir(join(OUT, 'weather'), { recursive: true });
for (const c of CITIES) {
  let html = replaceOnce(index, MARKERS, cityTags(c), 'seo:start/seo:end block');
  html = replaceOnce(html, '<div id="splash">', `<div id="splash" data-city="${esc(c.name)}">`, '<div id="splash">');
  html = replaceOnce(html, '<app-root></app-root>', `<app-root>${cityText(c)}</app-root>`, '<app-root></app-root>');
  await writeFile(join(OUT, 'weather', `${c.slug}.html`), html);
}

// Any other place: the app reads the place's ID from the address and fills in the tags itself.
const place = replaceOnce(
  index,
  MARKERS,
  tags({ title: `Weather forecast · ${SITE.name}`, description: SITE.homeDescription, path: null, data: null }),
  'seo:start/seo:end block',
);
await writeFile(join(OUT, 'weather', 'place.html'), place);

await writeFile(join(OUT, '404.html'), notFoundPage());

const urls = ['/', ...CITIES.map((c) => `/weather/${c.slug}`)];
await writeFile(
  join(OUT, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    urls.map((u) => `  <url><loc>${esc(abs(u))}</loc></url>`).join('\n') +
    `\n</urlset>\n`,
);
await writeFile(join(OUT, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${abs('/sitemap.xml')}\n`);

console.log(`seo-pages: wrote ${CITIES.length} city pages, weather/place.html, 404.html, sitemap.xml (${urls.length} addresses) and robots.txt`);
