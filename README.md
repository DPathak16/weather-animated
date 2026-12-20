# What Is My Weather

The weather for any city, on an animated sky that matches it: rain when it's raining, snow when it's snowing, storms, fog, sunrise and starry nights.

**Live:** https://weather-animated.vercel.app

## Features

- **City search** with suggestions as you type (arrow keys and Enter work too), **recent places**, popular picks, and **Use my location**.
- **Saved cities:** tap the star next to a city's name to pin it. Your saved cities sit in a row under the search box with their current temperature and weather, loaded together in one request, and one tap switches to them.
- **Remembers you:** the last city opens again on your next visit, along with your choice of °C or °F.
- **Current weather:** the local date and time, temperature, condition, today's high and low, and what it feels like.
- **A heads-up on rain and snow**, such as "Rain likely around 4 PM (70% chance)" or "Snow easing around 1 AM", and how tomorrow compares with today.
- **Next 24 hours:** an animated icon, the chance of rain and a temperature curve for each hour.
- **Sky time-lapse:** drag the slider, tap an hour or press **Play the day**, and the animated sky glides through the coming hours: rain arriving, the sun setting at the real sunset, the moon rising, the stars coming out. Between hours the sun and moon keep moving and the temperature and wind blend, with a playhead gliding across the strip. Arrow keys step an hour at a time. The sounds follow along.
- **7-day forecast** with a coloured bar for each day's temperature range and a marker for right now.
- **Details:** feels like, humidity, wind (with a compass and gusts), UV index, visibility, pressure, and sunrise and sunset with the sun's position on its arc.
- **Air quality:** the US Air Quality Index on a colour scale with what it means for you, fine dust (PM2.5, PM10), ozone and NO₂, a warning if the air gets worse later in the day, and pollen levels where there's a pollen forecast (Europe).
- **°C / °F toggle** that switches temperatures, wind speed and distances.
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
  - The weather cross-fades when you pick another city. With "reduce motion" turned on in your system settings, the sky stays still.
- **Weather sounds** (speaker button, off until you turn it on): rain, wind that rises with wind speed, thunder after each lightning strike, birds by day, crickets or an owl at night. All made in the browser with the Web Audio API, with no audio files.

## Tech

- [Angular 19](https://angular.dev) (standalone components) and TypeScript
- [Tailwind CSS 4](https://tailwindcss.com) for the layout and the frosted-glass look
- [Meteocons](https://github.com/basmilius/weather-icons) animated weather icons (MIT)
- [SunCalc](https://github.com/mourner/suncalc) for the moon's phase, tilt and position (BSD-2-Clause)
- Canvas 2D for the animated sky and the Web Audio API for sound
- [Open-Meteo](https://open-meteo.com) for the forecast, air quality and city search: free, no API key needed
- Deployed on [Vercel](https://vercel.com)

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

## Tests

```bash
npm test
```

The tests run in Karma with Chrome. To use another Chromium-based browser, point `CHROME_BIN` at its executable, for example:

```bash
CHROME_BIN=/path/to/chromium npx ng test --watch=false --browsers=ChromeHeadless
```

## Project layout

```
src/
  styles.css                       Tailwind, the frosted-glass panels and the snow on top of them
  app/
    app.component.*                The page: search, current weather, hourly, 7 days, details
    core/weather.service.ts        Open-Meteo forecast and city search calls
    core/weather.models.ts         API response and view types
    core/weather-theme-util.ts     Weather codes → scene, label, icon; daily and hourly rows
    core/insights.ts               Rain and snow heads-up, temperature curve, sun position, colours
    core/moon.ts                   The real moon from a place and time; the clear-night moon and stars icons
    core/air-quality.ts            AQI bands and advice, pollen levels, the air quality panel
    core/units.ts                  °C/°F, km/h/mph, compass points, UV levels
    core/settings.service.ts       Units, recent places and saved cities, kept in the browser
    scene/weather-scene.component.ts  The canvas behind the page and its animation loop
    scene/scene-engine.ts          Puts the layers together and fades between weathers
    scene/sky.ts, celestial.ts     Sky colours; the sun, the moon (phase, tilt, seas, earthshine) and stars
    scene/clouds.ts, precipitation.ts, glass.ts, lightning.ts, fog.ts
                                   The weather layers
    scene/scene-params.ts          Forecast → scene for now or any hour: sun position, the real moon, rain strength
    scene/ambient-sound.service.ts The generated weather sounds
```

Weather data by [Open-Meteo.com](https://open-meteo.com/) (CC BY 4.0).
