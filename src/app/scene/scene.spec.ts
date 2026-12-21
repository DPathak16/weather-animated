import { MoonView, moonView } from '../core/moon';
import type { ForecastResponse, WeatherTheme } from '../core/weather.models';
import { soundMix } from './ambient-sound.service';
import { Moon, Sun } from './celestial';
import { CUMULUS, CloudStyle, Clouds, deckSprite, heapPuffs, heapSprite } from './clouds';
import { SceneEngine } from './scene-engine';
import { DEFAULT_SCENE, addMinutes, cloudCover, precipitationLevel, sceneParamsAt, sceneParamsFrom, skyArc, timelapseScene, timelapseTime } from './scene-params';
import { SceneParams } from './scene-types';
import { horizonGlow, skyPalette } from './sky';
import { makeForecast } from '../testing/forecast-fixture';

function forecastAt(time: string, isDay: number, code = 0, tempC = 5): ForecastResponse {
  const f = makeForecast({ time, isDay, code, tempC });
  f.daily.sunrise = ['2026-12-19T08:00', '2026-12-20T08:00', '2026-12-21T08:00'];
  f.daily.sunset = ['2026-12-19T16:00', '2026-12-20T16:00', '2026-12-21T16:00'];
  f.current.wind_speed_10m = 12;
  return f;
}

describe('scene parameters', () => {
  it('rates how hard it rains or snows', () => {
    expect(precipitationLevel(0)).toBe(0);
    expect(precipitationLevel(3)).toBe(0);
    expect(precipitationLevel(61)).toBe(1);
    expect(precipitationLevel(63)).toBe(2);
    expect(precipitationLevel(65)).toBe(3);
    expect(precipitationLevel(75)).toBe(3);
    expect(precipitationLevel(99)).toBe(3);
  });

  it('gives more cloud for cloudier codes', () => {
    expect(cloudCover(0)).toBeLessThan(cloudCover(1));
    expect(cloudCover(1)).toBeLessThan(cloudCover(2));
    expect(cloudCover(2)).toBeLessThan(cloudCover(3));
  });

  it('places the sun along its arc from sunrise to sunset', () => {
    expect(skyArc(forecastAt('2026-12-19T08:00', 1))).toBeCloseTo(0, 5);
    expect(skyArc(forecastAt('2026-12-19T12:00', 1))).toBeCloseTo(0.5, 5);
    expect(skyArc(forecastAt('2026-12-19T16:00', 1))).toBeCloseTo(1, 5);
  });

  it('tracks how far through the night it is', () => {
    // 16 h of night from 16:00: 20:00 is a quarter through, 04:00 three quarters.
    expect(skyArc(forecastAt('2026-12-19T20:00', 0))).toBeCloseTo(0.25, 5);
    expect(skyArc(forecastAt('2026-12-19T04:00', 0))).toBeCloseTo(0.75, 5);
  });

  it('falls back to a sensible arc without sunrise and sunset times', () => {
    const f = forecastAt('2026-12-19T12:00', 1);
    delete f.daily.sunrise;
    expect(skyArc(f)).toBe(DEFAULT_SCENE.arc);
  });

  it('builds scene parameters from a forecast, with the real moon over the place', () => {
    const now = new Date('2026-12-20T01:00Z');
    const p = sceneParamsFrom(forecastAt('2026-12-19T20:00', 0, 63, 7), now);
    expect(p).toEqual(jasmine.objectContaining({ theme: 'rain', isNight: true, code: 63, windKmh: 12, tempC: 7 }));
    expect(p.moon).toEqual(moonView(now, 43.7, -79.4));
    expect(p.mirrored).toBeFalse();
  });

  it('draws the scene the other way round south of the equator', () => {
    const f = forecastAt('2026-12-19T20:00', 0);
    f.latitude = -33.87;
    f.longitude = 151.2;
    expect(sceneParamsFrom(f).mirrored).toBeTrue();
  });

  it('without the place’s coordinates, the moon follows the night', () => {
    const f = forecastAt('2026-12-19T20:00', 0);
    delete f.latitude;
    delete f.longitude;
    const p = sceneParamsFrom(f, new Date('2026-12-20T01:00Z'));
    expect(p.moon.arc).toBeCloseTo(0.25, 5);
    expect(p.moon.fraction).toBeCloseTo(moonView(new Date('2026-12-20T01:00Z')).fraction, 5);
  });

  it('builds the scene for any hour of the forecast, using that day’s sunrise and sunset', () => {
    const f = makeForecast({ time: '2026-12-19T22:45', code: 3, hourlyCodes: (i) => (i >= 30 ? 73 : 3) });
    // Hour 36 is noon on Dec 20 (sunrise 07:47, sunset 16:44), snowing.
    const noon = sceneParamsAt(f, 36);
    expect(noon).toEqual(jasmine.objectContaining({ theme: 'snow', isNight: false, code: 73, windKmh: 10 }));
    expect(noon.arc).toBeCloseTo((12 * 60 - (7 * 60 + 47)) / (16 * 60 + 44 - (7 * 60 + 47)), 2);
    // Hour 26 is 2 AM: night, still overcast.
    expect(sceneParamsAt(f, 26)).toEqual(jasmine.objectContaining({ theme: 'cloudy', isNight: true, code: 3 }));
    // Out-of-range indexes are clamped.
    expect(sceneParamsAt(f, 999).code).toBe(73);
  });

  it('shows the moon as it will be at that hour', () => {
    const f = makeForecast({ time: '2026-12-19T22:45', code: 0 });
    // Hour 22 is 10 PM in Toronto (UTC−5), and 22.5 half past.
    expect(sceneParamsAt(f, 22).moon).toEqual(moonView(new Date('2026-12-20T03:00Z'), 43.7, -79.4));
    expect(sceneParamsAt(f, 22.5).moon).toEqual(moonView(new Date('2026-12-20T03:30Z'), 43.7, -79.4));
    // By 5 AM the moon has set.
    expect(sceneParamsAt(f, 29).moon.altitude).toBeLessThan(0);
  });

  it('glides between hours: the sun moves on, temperature and wind blend', () => {
    const f = makeForecast({ time: '2026-12-19T22:45', code: 3, hourlyCodes: (i) => (i >= 41 ? 61 : 3) });
    const h = f.hourly;
    // Between 1 PM and 2 PM on Dec 20 (hours 37 and 38).
    const a = sceneParamsAt(f, 37);
    const mid = sceneParamsAt(f, 37.25);
    const b = sceneParamsAt(f, 38);
    expect(mid.arc).toBeGreaterThan(a.arc);
    expect(mid.arc).toBeLessThan(b.arc);
    expect(mid.tempC).toBeCloseTo(h.temperature_2m[37] * 0.75 + h.temperature_2m[38] * 0.25, 5);
    expect(mid.windKmh).toBeCloseTo(h.wind_speed_10m[37] * 0.75 + h.wind_speed_10m[38] * 0.25, 5);
    // The weather is the nearest hour's: rain from 5 PM (hour 41) shows from 4:30.
    expect(sceneParamsAt(f, 40.4).code).toBe(3);
    expect(sceneParamsAt(f, 40.6).code).toBe(61);
  });

  it('turns day into night at the real sunset, not on the hour', () => {
    const f = makeForecast({ time: '2026-12-19T22:45', code: 0 });
    // Sunset on Dec 20 is 16:44; the hourly flags still say day for the 4 PM hour.
    expect(sceneParamsAt(f, 40.5).isNight).toBeFalse(); // 4:30 PM
    expect(sceneParamsAt(f, 40.9).isNight).toBeTrue(); // 4:54 PM
  });

  it('runs the time-lapse from now through the next hour and on', () => {
    const f = makeForecast({ time: '2026-12-19T22:45', code: 3, hourlyCodes: (i) => (i >= 23 ? 0 : 3) });
    const start = 22; // 10 PM
    const now = new Date('2026-12-20T03:45Z');
    expect(timelapseScene(f, start, 0, now)).toEqual(sceneParamsFrom(f, now));
    expect(timelapseTime(f, start, 0)).toBe('2026-12-19T22:45');
    // From 10:45 PM now to 11 PM: a quarter of the way is about 10:49.
    expect(timelapseTime(f, start, 0.25)).toBe('2026-12-19T22:49');
    expect(timelapseScene(f, start, 0.25, now).code).toBe(3); // still the current weather
    expect(timelapseScene(f, start, 0.75, now).code).toBe(0); // the next hour's
    expect(timelapseScene(f, start, 1, now)).toEqual(sceneParamsAt(f, 23, now));
    expect(timelapseTime(f, start, 3.5)).toBe('2026-12-20T01:30');
  });

  it('adds minutes to local times', () => {
    expect(addMinutes('2026-12-19T23:50', 20)).toBe('2026-12-20T00:10');
    expect(addMinutes('2026-12-20T07:00', 0)).toBe('2026-12-20T07:00');
  });

  it('warms the sky near sunrise and sunset only', () => {
    expect(horizonGlow(0, 0.12)).toBe(1);
    expect(horizonGlow(0.5, 0.12)).toBe(0);
    const noon = skyPalette({ ...DEFAULT_SCENE, arc: 0.5 });
    const dawn = skyPalette({ ...DEFAULT_SCENE, arc: 0.01 });
    // The horizon is redder at dawn than at noon.
    expect(dawn[2][0] - dawn[2][2]).toBeGreaterThan(noon[2][0] - noon[2][2]);
  });
});

describe('soundMix', () => {
  const at = (overrides: Partial<SceneParams>): SceneParams => ({ ...DEFAULT_SCENE, ...overrides });

  it('plays rain by how hard it rains, and none when it snows', () => {
    expect(soundMix(at({ theme: 'rain', code: 61 })).rain).toBeLessThan(soundMix(at({ theme: 'rain', code: 65 })).rain);
    expect(soundMix(at({ theme: 'snow', code: 75 })).rain).toBe(0);
  });

  it('has birds on dry days and none at night or in the rain', () => {
    expect(soundMix(at({ code: 0 })).birds).toBeGreaterThan(0);
    expect(soundMix(at({ theme: 'rain', code: 63 })).birds).toBe(0);
    expect(soundMix(at({ theme: 'night', isNight: true, code: 0 })).birds).toBe(0);
  });

  it('has crickets on warm dry nights and an owl on cool ones', () => {
    const warm = soundMix(at({ theme: 'night', isNight: true, code: 0, tempC: 18 }));
    const cool = soundMix(at({ theme: 'night', isNight: true, code: 0, tempC: 2 }));
    expect(warm.crickets).toBeGreaterThan(0);
    expect(warm.owl).toBe(0);
    expect(cool.crickets).toBe(0);
    expect(cool.owl).toBeGreaterThan(0);
  });

  it('blows harder with more wind', () => {
    expect(soundMix(at({ windKmh: 40 })).wind).toBeGreaterThan(soundMix(at({ windKmh: 5 })).wind);
  });
});

describe('SceneEngine', () => {
  const themes: Array<[WeatherTheme, boolean, number]> = [
    ['clear', false, 0],
    ['cloudy', false, 2],
    ['cloudy', false, 3],
    ['rain', false, 63],
    ['rain', false, 66],
    ['snow', false, 73],
    ['thunder', false, 95],
    ['fog', false, 45],
    ['night', true, 0],
    ['rain', true, 65],
    ['snow', true, 71],
    ['thunder', true, 99],
  ];

  function engineOn(canvas: HTMLCanvasElement): SceneEngine {
    canvas.width = 320;
    canvas.height = 240;
    const engine = new SceneEngine(canvas.getContext('2d')!);
    engine.resize(320, 240, 1);
    return engine;
  }

  for (const [theme, isNight, code] of themes) {
    it(`draws a ${isNight ? 'night' : 'day'} ${theme} scene (code ${code})`, () => {
      const canvas = document.createElement('canvas');
      const engine = engineOn(canvas);
      engine.setParams({ ...DEFAULT_SCENE, theme, isNight, code, arc: 0.4 });
      // Two seconds of frames: long enough to fade the new weather in.
      for (let i = 0; i < 120; i++) engine.frame(1 / 60);
      const pixel = canvas.getContext('2d')!.getImageData(160, 120, 1, 1).data;
      expect(pixel[3]).toBe(255);
    });
  }

  it('puts raindrops on the glass only while it rains', () => {
    const engine = engineOn(document.createElement('canvas'));
    engine.setParams({ ...DEFAULT_SCENE, theme: 'rain', code: 63 });
    engine.snap();
    for (let i = 0; i < 60; i++) engine.frame(1 / 60);
    expect(engine.glass.count).toBeGreaterThan(0);

    engine.setParams({ ...DEFAULT_SCENE, theme: 'clear', code: 0 });
    engine.snap();
    expect(engine.glass.count).toBe(0);
  });

  it('builds up lying snow while it snows, and none in the rain', () => {
    const engine = engineOn(document.createElement('canvas'));
    engine.setParams({ ...DEFAULT_SCENE, theme: 'snow', code: 75 });
    engine.snap();
    expect(engine.snow.lying).toBeGreaterThan(5);

    engine.setParams({ ...DEFAULT_SCENE, theme: 'rain', code: 63 });
    engine.snap();
    expect(engine.snow.lying).toBe(0);
  });

  it('mixes a few ice pellets into freezing rain', () => {
    const engine = engineOn(document.createElement('canvas'));
    engine.setParams({ ...DEFAULT_SCENE, theme: 'rain', code: 66 });
    engine.snap();
    expect(engine.glass.count).toBeGreaterThan(0);
    expect(engine.snow.flakes).toBeGreaterThan(0);
    // Ice pellets bounce off; they don't pile up like snow.
    expect(engine.snow.lying).toBe(0);
  });

  it('reports lightning strikes so thunder can follow', () => {
    const engine = engineOn(document.createElement('canvas'));
    const strikes: number[] = [];
    engine.onLightning = (nearness) => strikes.push(nearness);
    engine.setParams({ ...DEFAULT_SCENE, theme: 'thunder', code: 95 });
    for (let i = 0; i < 60 * 15; i++) engine.frame(1 / 60);
    expect(strikes.length).toBeGreaterThan(0);
    expect(strikes.every((n) => n >= 0 && n <= 1)).toBeTrue();
  });
});

/** Pixels brighter than `threshold`, as offsets from (cx, cy). */
function brightPixels(draw: (ctx: CanvasRenderingContext2D) => void, cx: number, cy: number, threshold = 150) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 400;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, 400, 400);
  draw(ctx);
  const data = ctx.getImageData(0, 0, 400, 400).data;
  const points: { x: number; y: number }[] = [];
  for (let y = 0; y < 400; y++) {
    for (let x = 0; x < 400; x++) {
      const i = (y * 400 + x) * 4;
      if (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2] > threshold) points.push({ x: x + 0.5 - cx, y: y + 0.5 - cy });
    }
  }
  return points;
}

const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
const extent = (values: number[]) => Math.max(...values) - Math.min(...values) + 1;

describe('drawing the sun and moon', () => {
  function drawMoon(view: Partial<MoonView>) {
    const moon = new Moon();
    moon.resize(400, 400);
    moon.setView({ fraction: 0.5, phase: 0.25, litAngle: 0, faceAngle: 0, arc: 0.5, altitude: 40, ...view });
    moon.target = 1;
    moon.snap();
    const { x, y, r } = moon.geometry();
    return { points: brightPixels((ctx) => moon.draw(ctx), x, y), r };
  }

  it('draws a crescent as a thin sliver on the lit side', () => {
    const { points, r } = drawMoon({ fraction: 0.15, litAngle: 0 });
    const disc = Math.PI * r * r;
    expect(points.length / disc).toBeGreaterThan(0.08);
    expect(points.length / disc).toBeLessThan(0.22);
    expect(mean(points.map((p) => p.x))).toBeGreaterThan(0.5 * r);
    expect(points.every((p) => p.x > -0.05 * r)).toBeTrue();
  });

  it('turns the crescent to face the way the lit side really faces', () => {
    const { points, r } = drawMoon({ fraction: 0.15, litAngle: Math.PI / 2 }); // lit side down
    expect(mean(points.map((p) => p.y))).toBeGreaterThan(0.5 * r);
    expect(Math.abs(mean(points.map((p) => p.x)))).toBeLessThan(0.1 * r);
  });

  it('draws a gibbous moon as most of the disc', () => {
    const { points, r } = drawMoon({ fraction: 0.8 });
    const share = points.length / (Math.PI * r * r);
    expect(share).toBeGreaterThan(0.68);
    expect(share).toBeLessThan(0.9);
  });

  it('draws the full moon as a round disc', () => {
    const { points, r } = drawMoon({ fraction: 1 });
    const w = extent(points.map((p) => p.x));
    const h = extent(points.map((p) => p.y));
    expect(Math.abs(w - h)).toBeLessThanOrEqual(1);
    expect(w).toBeGreaterThanOrEqual(2 * r - 2);
    expect(w).toBeLessThanOrEqual(2 * r + 1);
  });

  it('draws the sun as a round disc, with no rays', () => {
    const sun = new Sun();
    sun.resize(400, 400);
    sun.setArc(0.5, true);
    sun.target = 1;
    sun.snap();
    const { x, y, r } = sun.geometry();
    const points = brightPixels((ctx) => sun.draw(ctx), x, y, 235);
    const w = extent(points.map((p) => p.x));
    const h = extent(points.map((p) => p.y));
    expect(Math.abs(w - h)).toBeLessThanOrEqual(1);
    expect(w).toBeGreaterThan(1.5 * r);
    expect(w).toBeLessThan(2.6 * r);
    // Every bright pixel is within a circle: nothing sticks out.
    const radius = Math.max(...points.map((p) => Math.hypot(p.x, p.y)));
    expect(radius).toBeLessThan(w / 2 + 1.5);
  });

  it('keeps the moon out of the sky while it is below the horizon', () => {
    const engine = new SceneEngine(document.createElement('canvas').getContext('2d')!, DEFAULT_SCENE);
    const down = moonView(new Date('2026-12-20T10:00Z'), 43.7, -79.4); // 5 AM in Toronto: set
    engine.setParams({ ...DEFAULT_SCENE, isNight: true, theme: 'night', code: 0, moon: down });
    engine.snap();
    expect(engine.moon.visibility).toBe(0);
    const up = moonView(new Date('2026-12-20T03:00Z'), 43.7, -79.4); // 10 PM: high in the sky
    engine.setParams({ ...DEFAULT_SCENE, isNight: true, theme: 'night', code: 0, moon: up });
    engine.snap();
    expect(engine.moon.visibility).toBe(1);
  });
});

describe('rainbows, northern lights, heat shimmer and hail', () => {
  function engineOn(canvas: HTMLCanvasElement, w = 400, h = 300): SceneEngine {
    canvas.width = w;
    canvas.height = h;
    const engine = new SceneEngine(canvas.getContext('2d')!);
    engine.resize(w, h, 1);
    return engine;
  }
  /** How many pixels in a region are clearly coloured (one channel well above the others). */
  function colourful(canvas: HTMLCanvasElement, x: number, y: number, w: number, h: number, test: (r: number, g: number, b: number) => boolean) {
    const d = canvas.getContext('2d')!.getImageData(x, y, w, h).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (test(d[i], d[i + 1], d[i + 2])) n++;
    return n;
  }
  const run = (engine: SceneEngine, seconds: number) => {
    for (let i = 0; i < seconds * 60; i++) engine.frame(1 / 60);
  };

  it('finds a rainbow when the sun comes out after rain, opposite a low sun', () => {
    // Toronto, Dec 20: rain until 1 PM, then sunny at 2 PM, with the sun about 16° up.
    const f = makeForecast({ time: '2026-12-20T14:00', code: 1, isDay: 1, hourlyCodes: (i) => (i < 37 ? 61 : 1) });
    const p = sceneParamsFrom(f);
    expect(p.rainbow!).toBeGreaterThan(0.5);
    // No rain before: no rainbow.
    expect(sceneParamsFrom(makeForecast({ time: '2026-12-20T14:00', code: 1, isDay: 1 })).rainbow).toBe(0);
    // Nor at night.
    expect(sceneParamsFrom(makeForecast({ time: '2026-12-20T22:00', code: 1, isDay: 0, hourlyCodes: () => 61 })).rainbow).toBe(0);
  });

  it('draws the rainbow’s bands on the side away from the sun', () => {
    const canvas = document.createElement('canvas');
    const engine = engineOn(canvas);
    const base = { ...DEFAULT_SCENE, code: 1, arc: 0.9 };
    engine.setParams(base);
    engine.snap();
    engine.render();
    const ctx = canvas.getContext('2d')!;
    const before = ctx.getImageData(0, 0, 400, 300).data;
    engine.setParams({ ...base, rainbow: 1 });
    engine.snap();
    engine.render();
    const after = ctx.getImageData(0, 0, 400, 300).data;
    /** Pixels where red rose clearly: the warm outer bands of the bow. */
    const warmer = (x0: number, x1: number) => {
      let n = 0;
      for (let y = 0; y < 300; y++) {
        for (let x = x0; x < x1; x++) {
          const i = (y * 400 + x) * 4;
          if (after[i] - before[i] > 10) n++;
        }
      }
      return n;
    };
    // The sun is low on the right, late in the day, so the bow is on the left.
    expect(warmer(0, 150)).toBeGreaterThan(1000);
    expect(warmer(0, 150)).toBeGreaterThan(warmer(270, 400) * 5);
  });

  it('draws the northern lights on a clear night, green', () => {
    const night = { ...DEFAULT_SCENE, theme: 'night' as const, isNight: true, code: 0, arc: 0.5 };
    // Several runs: the curtains start at a random point in their ripple.
    for (let run = 0; run < 3; run++) {
      const canvas = document.createElement('canvas');
      const engine = engineOn(canvas);
      engine.setParams(night);
      engine.snap();
      engine.render();
      const ctx = canvas.getContext('2d')!;
      const before = ctx.getImageData(0, 0, 400, 186).data;
      engine.setParams({ ...night, aurora: 1 });
      engine.snap();
      engine.render();
      const after = ctx.getImageData(0, 0, 400, 186).data;
      let greener = 0;
      for (let i = 0; i < after.length; i += 4) {
        const dg = after[i + 1] - before[i + 1];
        if (dg > 6 && dg > after[i] - before[i]) greener++;
      }
      // A good part of the upper sky turns green.
      expect(greener).toBeGreaterThan(400 * 186 * 0.15);
    }
  });

  it('makes the ground shimmer on a hot sunny day only', () => {
    const engine = engineOn(document.createElement('canvas'));
    engine.setParams({ ...DEFAULT_SCENE, code: 0, tempC: 36 });
    engine.snap();
    expect(engine.shimmer.target).toBeGreaterThan(0.8);
    engine.setParams({ ...DEFAULT_SCENE, code: 0, tempC: 22 });
    expect(engine.shimmer.target).toBe(0);
  });

  it('throws hailstones in a hailstorm, which bounce where they land', () => {
    const canvas = document.createElement('canvas');
    const engine = engineOn(canvas);
    engine.setParams({ ...DEFAULT_SCENE, theme: 'thunder', code: 99, arc: 0.5 });
    run(engine, 3);
    const stones = (engine.hail as unknown as { stones: { vy: number; bounces: number }[] }).stones;
    expect(stones.length).toBe(120);
    expect(stones.some((s) => s.bounces > 0)).toBeTrue();
  });

  it('leans nearer layers further with the depth effect, and settles back', () => {
    const engine = engineOn(document.createElement('canvas'));
    engine.setTilt(1, 0);
    run(engine, 2);
    expect((engine as unknown as { tilt: { x: number } }).tilt.x).toBeGreaterThan(0.9);
    engine.snap();
    expect((engine as unknown as { tilt: { x: number } }).tilt.x).toBe(0);
  });
});

describe('clouds', () => {
  const day: CloudStyle = { light: [255, 255, 255], shadow: [184, 198, 216] };

  function pixels(c: HTMLCanvasElement): { w: number; h: number; d: Uint8ClampedArray } {
    const g = c.getContext('2d')!;
    return { w: c.width, h: c.height, d: g.getImageData(0, 0, c.width, c.height).data };
  }

  const lum = (d: Uint8ClampedArray, o: number) => 0.3 * d[o] + 0.59 * d[o + 1] + 0.11 * d[o + 2];

  /** Average brightness of the solid parts of a sprite inside a box (fractions of its size). */
  function brightness(c: HTMLCanvasElement, x0: number, x1: number, y0: number, y1: number): number {
    const { w, h, d } = pixels(c);
    let sum = 0;
    let n = 0;
    for (let j = Math.floor(y0 * h); j < y1 * h; j++) {
      for (let i = Math.floor(x0 * w); i < x1 * w; i++) {
        const o = (j * w + i) * 4;
        if (d[o + 3] < 200) continue;
        sum += lum(d, o);
        n++;
      }
    }
    return sum / n;
  }

  const cumulus = (sunSide?: number) =>
    heapSprite(400, 400 * CUMULUS.aspect, { ...day, sunSide }, CUMULUS);

  it('lights a cumulus from above, with a darker base', () => {
    for (let k = 0; k < 3; k++) {
      const c = cumulus();
      expect(brightness(c, 0, 1, 0, 0.45)).toBeGreaterThan(brightness(c, 0, 1, 0.75, 1) + 10);
    }
  });

  it('gives a cumulus a level base under an uneven, heaped top', () => {
    for (let k = 0; k < 3; k++) {
      const { w, h, d } = pixels(cumulus());
      const tops: number[] = [];
      const bottoms: number[] = [];
      for (let i = Math.floor(w * 0.3); i < w * 0.7; i++) {
        let top = -1;
        let bottom = -1;
        for (let j = 0; j < h; j++) {
          if (d[(j * w + i) * 4 + 3] > 128) {
            if (top < 0) top = j;
            bottom = j;
          }
        }
        if (top >= 0) {
          tops.push(top);
          bottoms.push(bottom);
        }
      }
      const spread = (a: number[]) => (Math.max(...a) - Math.min(...a)) / h;
      expect(spread(bottoms)).toBeLessThan(0.06);
      expect(spread(tops)).toBeGreaterThan(spread(bottoms));
    }
  });

  it('builds each cumulus as one heap, never towers standing apart', () => {
    const tall = { ...CUMULUS, body: 2, climb: 1.45, aspect: 0.85 };
    for (let k = 0; k < 50; k++) {
      for (const shape of [CUMULUS, tall]) {
        const W = 300;
        const { body } = heapPuffs(W, W * shape.aspect, shape);
        for (let i = 1; i < body.length; i++) {
          const [a, b] = [body[i - 1], body[i]];
          // Neighbouring masses overlap well, not just touch.
          expect(Math.abs(b.x - a.x)).toBeLessThan((a.r + b.r) * 0.75);
        }
        // And the heap stays clear of the sprite's sides, leaving room for its soft edge.
        expect(Math.min(...body.map((p) => p.x - p.r))).toBeGreaterThan(0);
        expect(Math.max(...body.map((p) => p.x + p.r))).toBeLessThan(W);
      }
    }
  });

  it('lights a cumulus on the side the sun is on', () => {
    const tilt = (sunSide: number) => {
      let sum = 0;
      for (let k = 0; k < 4; k++) {
        const c = cumulus(sunSide);
        sum += brightness(c, 0, 0.4, 0, 1) - brightness(c, 0.6, 1, 0, 1);
      }
      return sum / 4;
    };
    expect(tilt(-1)).toBeGreaterThan(tilt(1) + 5);
  });

  it('joins an overcast layer up seamlessly where it wraps around', () => {
    const { w, h, d } = pixels(deckSprite(1200, 700, day));
    let seam = 0;
    let across = 0;
    for (let j = 0; j < h; j++) {
      seam += Math.abs(d[j * w * 4 + 3] - d[(j * w + w - 1) * 4 + 3]);
      across += Math.abs(d[j * w * 4 + 3] - d[(j * w + (w >> 1)) * 4 + 3]);
    }
    expect(seam / h).toBeLessThan(2);
    expect(seam).toBeLessThan(across);
  });

  it('lines the drifting overcast layer up on whole screen pixels, so its copies meet without a line', () => {
    const clouds = new Clouds();
    clouds.resize(375, 812);
    clouds.configure(1, day, 10);
    const canvas = document.createElement('canvas');
    const g = canvas.getContext('2d')!;
    let calls: number[][] = [];
    spyOn(g, 'drawImage').and.callFake(((...args: number[]) => calls.push(args.slice(1))) as never);
    // A screen with 1.5 or 2 pixels per point, shifted by the depth effect, with the layer
    // drifted part-way through a pixel. (Copies meeting part-way through a pixel each cover
    // it only partly, so the sky shows through as a faint line in a real browser.)
    for (const [scale, shift, drift] of [[2, 0.5, 100.3], [1.5, 0.2, 41.7], [2, 0, 7.25]]) {
      g.setTransform(scale, 0, 0, scale, shift, 0);
      (clouds as unknown as { deckX: number }).deckX = drift;
      calls = [];
      clouds.draw(g);
      // The first three are the layer's copies: x, y, width, height.
      const copies = calls.slice(0, 3);
      expect(copies.length).toBe(3);
      for (const [x, , w] of copies) {
        const left = x * scale + shift;
        expect(Math.abs(left - Math.round(left))).withContext(`left edge at ${left}`).toBeLessThan(1e-6);
        expect(Math.abs(w * scale - Math.round(w * scale))).toBeLessThan(1e-6);
      }
      // Each copy starts exactly where the one before ends.
      for (let k = 1; k < 3; k++) expect(copies[k][0]).toBeCloseTo(copies[k - 1][0] + copies[k - 1][2], 9);
    }
  });

  function coverage(cover: number): { top: number; all: number } {
    const clouds = new Clouds();
    clouds.resize(800, 600);
    clouds.configure(cover, day, 10);
    const canvas = document.createElement('canvas');
    canvas.width = 800;
    canvas.height = 600;
    const g = canvas.getContext('2d')!;
    clouds.draw(g);
    const d = g.getImageData(0, 0, 800, 600).data;
    let top = 0;
    let all = 0;
    for (let j = 0; j < 600; j++) {
      for (let i = 0; i < 800; i++) {
        const a = d[(j * 800 + i) * 4 + 3];
        all += a;
        if (j < 60) top += a;
      }
    }
    return { top: top / (800 * 60 * 255), all: all / (800 * 600 * 255) };
  }

  it('closes the sky over when it is overcast, and leaves it mostly clear on a fair day', () => {
    expect(coverage(1).top).toBeGreaterThan(0.9);
    expect(coverage(0.1).all).toBeLessThan(0.1);
  });
});
