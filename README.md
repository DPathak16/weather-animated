# What Is My Weather

Current weather and a 7-day forecast for any city, on an animated background that changes with the sky.

**Live:** https://weather-animated.vercel.app

## Features

- **City search** with suggestions as you type, or **Use my location** to use the browser's location.
- **Current conditions:** temperature, what it feels like, wind speed and the local time zone.
- **7-day forecast:** a card for each day with the weekday, an icon, the condition, and the high and low.
- **Animated scenes drawn in pure CSS** for clear, cloudy, rain, snow, thunderstorm and fog. A clear night shows the moon and stars. Other weather keeps its animation after dark under a darker sky.
- **Real day and night:** the app goes by the place's actual sunrise and sunset, not fixed hours.

## Tech

- [Angular 19](https://angular.dev) (a standalone component), TypeScript and SCSS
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
  app.component.*            Page layout, animated scenes and search
  core/weather.service.ts    Open-Meteo forecast and city search calls
  core/weather.models.ts     API response and view types
  core/weather-theme-util.ts Weather codes → scene, label, icon; forecast cards
```
