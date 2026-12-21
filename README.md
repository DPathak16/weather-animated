# What Is My Weather

The weather for any city, on an animated sky that matches it: rain when it's raining, snow when it's snowing, storms, fog, sunrise and starry nights.

**Live:** https://weather-animated.vercel.app

## Features

- **City search** with suggestions as you type (arrow keys and Enter work too), **recent places**, popular picks, and **Use my location**.
- **Saved cities:** tap the star next to a city's name to pin it. Your saved cities sit in a row under the search box with their current temperature and weather, loaded together in one request, and one tap switches to them.
- **Remembers you:** the last city opens again on your next visit, along with your choice of °C or °F, language and sound settings.
- **Languages:** English, Spanish, French and Hindi. Everything switches, including dates, times, compass points and the names city search returns. A first visit uses your browser's language when it's one of these.
- **Installable:** add it to your phone's home screen or install it from the browser, and the last forecasts you looked at still open when you're offline.
- **Current weather:** the local date and time, temperature, condition, today's high and low, and what it feels like.
- **A heads-up on rain and snow**, such as "Rain likely around 4 PM (70% chance)" or "Snow easing around 1 AM", and how tomorrow compares with today.
- **Rain in the next 2 hours**, in 15-minute steps: "Rain starting in about 25 minutes (4:15 PM)".
- **Compared with normal:** "4° warmer than usual for this time of year", from the last 10 years at that spot.
- **Official weather warnings** in the US (National Weather Service) and Canada (Environment Canada), most serious first, with the full text a tap away.
- **Next 24 hours:** an animated icon, the chance of rain and a temperature curve for each hour.
- **Sky time-lapse:** drag the slider, tap an hour or press **Play the day**, and the animated sky glides through the coming hours: rain arriving, the sun setting at the real sunset, the moon rising, the stars coming out. Between hours the sun and moon keep moving and the temperature and wind blend, with a playhead gliding across the strip. Arrow keys step an hour at a time. The sounds follow along.
- **7-day forecast** with a coloured bar for each day's temperature range and a marker for right now. **Tap a day** to see its hours and play its sky, or **play the whole week**.
- **Full-screen sky:** just the animated sky, a large clock and the temperature, for a spare tablet or second screen. It keeps the screen awake where the browser allows.
- **Details:** feels like, humidity, wind (with a compass and gusts), UV index, visibility, pressure, and sunrise and sunset with the sun's position on its arc, plus golden hour and blue hour for photos.
- **Moon:** tonight's phase and how much is lit, moonrise and moonset, and the next full moon.
- **What to wear** and **good day for** running, cycling, the beach or stargazing.
- **Air quality:** the US Air Quality Index on a colour scale with what it means for you, fine dust (PM2.5, PM10), ozone and NO₂, a warning if the air gets worse later in the day, and pollen levels where there's a pollen forecast (Europe).
- **°C / °F toggle** that switches temperatures, wind speed and distances.
- **Compare two cities** side by side: now, today, rain, wind, air, sunset and the time difference.
- **Share** a picture of the current sky and forecast, and the **temperature in the browser tab** ("2° Toronto").
- **Refreshes itself** every 15 minutes while the page is open.
- **An animated sky drawn on a canvas** that follows the real weather:
  - **Rain** slants with the wind, sweeps across in sheets, splashes with little ripples, and beads up on the "window" in front of you; big drops run down the glass and collect smaller ones.
  - **Snow** falls as soft flakes and six-armed crystals that spin and swirl in gusts, with big out-of-focus flakes up close. It slowly piles up along the bottom of the screen, frost creeps in from the edges, and snow settles on top of the panels.
  - **Freezing rain** falls as rain with ice pellets mixed in.
  - **Thunderstorms** have branching lightning that lights up the clouds from inside, with a sky flash.
  - Puffy, shaded **clouds** drift with the wind, and **fog** rolls past in layers.
  - The **sun** is a round, glowing disc that moves from sunrise to sunset, and the sky turns warm near dawn and dusk. At **night** there are stars and the odd shooting star.
  - The **moon** is the real one over the city you picked: its exact phase, tilted the way it really looks from there (a crescent lies on its back near the equator, and the lit side is on the other side south of the equator), rising, crossing and setting at its real times. It's only there while it's above the horizon, faintly shows its dark side by earthshine, and can appear pale in the daytime sky. South of the equator the sun and moon cross from right to left, as they do when you face north.
  - On a **clear night** the weather icons show that same moon, or just stars while it's down.
  - **Rainbows** after rain when the sun comes out, **northern lights** on clear nights in the far north when the geomagnetic forecast is high enough, **heat shimmer** on hot days, and **hail** that bounces.
  - The sky shifts slightly with your mouse or as you tilt your phone. (iPhone asks for permission for tilt, so there it stays still.)
  - The weather cross-fades when you pick another city. With "reduce motion" turned on in your system settings, the sky stays still.
- **Weather sounds** (speaker button, off until you turn it on): rain, wind that rises with wind speed, thunder after each lightning strike, birds by day, crickets or an owl at night. All made in the browser with the Web Audio API, with no audio files. The arrow next to it has a volume slider and a switch for each sound.

## Tech

- [Angular 19](https://angular.dev) (standalone components) and TypeScript
- [Tailwind CSS 4](https://tailwindcss.com) for the layout and the frosted-glass look
- [Meteocons](https://github.com/basmilius/weather-icons) animated weather icons (MIT)
- [SunCalc](https://github.com/mourner/suncalc) for the moon's phase, tilt and position (BSD-2-Clause)
- Angular's service worker for installing and offline use
- Canvas 2D for the animated sky and the Web Audio API for sound
- Deployed on [Vercel](https://vercel.com)

## Data sources

All free, with no API keys.

- [Open-Meteo](https://open-meteo.com): forecast, air quality, city search, and the 10-year history behind "compared with normal" (CC BY 4.0)
- [National Weather Service](https://www.weather.gov/documentation/services-web-api) (US) and [Environment Canada](https://api.weather.gc.ca/) (Canada): weather warnings. Other countries have no warnings in the app yet.
- [NOAA Space Weather Prediction Center](https://www.swpc.noaa.gov/): the geomagnetic (Kp) forecast for the northern lights

## Run it locally

Needs Node.js 20 or newer.

```bash
npm install
npm start
```

Then open http://localhost:4200. The page reloads when you save a file.

## Build

```bash
npm run build
```

The production build goes to `dist/weather-animated/browser`. The weather icons are copied from `node_modules` into `icons/` at build time.

After the Angular build, `scripts/seo-pages.mjs` adds what search engines read: a page for each city in `src/seo/cities.json` (with its own title, description, link preview and structured data, plus links to nearby cities), `404.html`, `sitemap.xml` and `robots.txt`. `vercel.json` tells Vercel to run `npm run build`, serve those pages at addresses like `/weather/toronto`, and send any other `/weather/<name>-<id>` address (a place found by search) to the app.

## Search engines

- **Site address and texts:** `src/seo/site.json`. If the site moves to its own domain, change `url` there, then run `node scripts/seo-pages.mjs --update-index` to update the home page's tags in `src/index.html`.
- **The list of cities:** edit the list in `scripts/make-cities.mjs` and run `node scripts/make-cities.mjs` (it looks each city up on Open-Meteo, so it needs the internet), then rebuild.
- **The link preview picture:** `public/og-image.jpg`, 1200×630.

## Translations

Texts are keyed by their English wording, with `{placeholders}`, in `src/app/core/i18n/{es,fr,hi}.ts`. Anything missing shows in English. A test checks each language has every text with the same placeholders. Each language's table loads only when it's picked.

## Tests

```bash
npm test
```

The tests run in Karma with Chrome. GitHub runs the build and tests on every pull request and every push to `Dev_Daksh` (`.github/workflows/ci.yml`). To use another Chromium-based browser locally, point `CHROME_BIN` at its executable, for example:

```bash
CHROME_BIN=/path/to/chromium npx ng test --watch=false --browsers=ChromeHeadless
```

## Project layout

```
src/
  styles.css                       Tailwind, the frosted-glass panels and the snow on top of them
  app/
    app.component.*                The page: search, current weather, hourly, 7 days, details, full-screen sky
    features/compare.component.ts  Compare two cities
    core/weather.service.ts        Forecast, city search, air quality, history, warnings and Kp calls
    core/weather.models.ts         API response and view types
    core/weather-theme-util.ts     Weather codes → scene, label, icon; daily and hourly rows
    core/insights.ts               Rain and snow heads-up, temperature curve, sun position, colours
    core/nowcast.ts, normals.ts    Rain in the next 2 hours; compared with normal
    core/advice.ts                 What to wear and good day for
    core/almanac.ts                Moon panel, golden and blue hours
    core/moon.ts                   The real moon from a place and time; the clear-night moon and stars icons
    core/aurora.ts                 Geomagnetic latitude and Kp → northern lights strength
    core/alerts.ts                 Weather warnings from the US and Canadian services
    core/air-quality.ts            AQI bands and advice, pollen levels, the air quality panel
    core/share-card.ts             The picture made by Share
    core/i18n.ts, i18n/*.ts        Languages: t(), the tr pipe, dates and times; the Spanish, French and Hindi texts
    core/units.ts                  °C/°F, km/h/mph, compass points, UV levels
    core/settings.service.ts       Units, language, sound, recent places and saved cities, kept in the browser
    core/seo.ts, seo.service.ts    Page addresses for cities and places; the page title, description and canonical link
    scene/weather-scene.component.ts  The canvas behind the page and its animation loop
    scene/scene-engine.ts          Puts the layers together and fades between weathers
    scene/sky.ts, celestial.ts     Sky colours; the sun, the moon (phase, tilt, seas, earthshine) and stars
    scene/clouds.ts, precipitation.ts, glass.ts, lightning.ts, fog.ts, effects.ts
                                   The weather layers; rainbow, northern lights, heat shimmer and hail
    scene/scene-params.ts          Forecast → scene for now or any hour: sun position, the real moon, rain strength
    scene/ambient-sound.service.ts The generated weather sounds
  seo/cities.json, site.json       The cities with their own pages; the site's address and texts
scripts/
  seo-pages.mjs                    Builds the city pages, 404 page, sitemap and robots.txt after ng build
  make-cities.mjs                  Looks up the list of cities on Open-Meteo and writes src/seo/cities.json
vercel.json                        Build command and page addresses on Vercel
```

Weather data by [Open-Meteo.com](https://open-meteo.com/) (CC BY 4.0).
