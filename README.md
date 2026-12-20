# What Is My Weather

Current weather and a 7-day forecast for any city, on an animated background that changes with the sky.

**Live:** https://weather-animated.vercel.app

## Features

- **City search** with suggestions as you type, or **Use my location** to use the browser's location.
- **Current conditions:** temperature, what it feels like, wind speed and the local time zone.
- **7-day forecast:** a card for each day with the weekday, an icon, the condition, and the high and low.
- **An animated sky drawn on a canvas** that follows the real weather:
  - Puffy, shaded clouds that drift with the wind, more of them on cloudier days.
  - Slanted rain with splashes, drifting snow, and rain or snow that gets heavier when the forecast says so.
  - Branching lightning with a sky flash, and layers of rolling fog.
  - The sun moves across the sky from sunrise to sunset. The sky and clouds turn warm near dawn and dusk.
  - At night there are stars, the odd shooting star, and the moon in its actual phase. Rain, snow, storms and fog keep their animation after dark.
  - The weather cross-fades when you pick another city.
  - With "reduce motion" turned on in your system settings, the sky is still.
- **Weather sounds** (speaker button, off until you turn it on): rain and dripping, wind that rises with wind speed, thunder that follows each lightning strike (sooner and louder when it's close), birds on dry days, crickets on warm nights and an owl on cooler ones. All of it is made in the browser with the Web Audio API: there are no audio files.
- **Real day and night:** the app goes by the place's actual sunrise and sunset, not fixed hours.

## Tech

- [Angular 19](https://angular.dev) (standalone components), TypeScript and SCSS
- Canvas 2D for the animated sky, and the Web Audio API for sound: no extra libraries
- [Open-Meteo](https://open-meteo.com) for the forecast and city search: free, no API key needed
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

The production build goes to `dist/weather-animated/browser`.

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
src/app/
  app.component.*                  Page layout, search and the sound button
  core/weather.service.ts          Open-Meteo forecast and city search calls
  core/weather.models.ts           API response and view types
  core/weather-theme-util.ts       Weather codes → scene, label, icon; forecast cards
  scene/weather-scene.component.ts The canvas behind the page and its animation loop
  scene/scene-engine.ts            Puts the layers together and fades between weathers
  scene/sky.ts, celestial.ts       Sky colours; sun, moon (with phase) and stars
  scene/clouds.ts, precipitation.ts, lightning.ts, fog.ts
                                   The weather layers
  scene/scene-params.ts            Forecast → scene: sun/moon position, moon phase, rain strength
  scene/ambient-sound.service.ts   The generated weather sounds
```
