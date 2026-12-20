import type { ForecastResponse, WeatherTheme } from '../core/weather.models';
import { soundMix } from './ambient-sound.service';
import { SceneEngine } from './scene-engine';
import { DEFAULT_SCENE, cloudCover, moonPhase, precipitationLevel, sceneParamsAt, sceneParamsFrom, skyArc } from './scene-params';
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

  it('works out the moon phase', () => {
    // New moon on 11 Jan 2024 11:57 UTC; full moon on 25 Jan 2024 17:54 UTC.
    const atNew = moonPhase(new Date(Date.UTC(2024, 0, 11, 11, 57)));
    expect(Math.min(atNew, 1 - atNew)).toBeLessThan(0.03);
    expect(moonPhase(new Date(Date.UTC(2024, 0, 25, 17, 54)))).toBeCloseTo(0.5, 1);
  });

  it('places the sun along its arc from sunrise to sunset', () => {
    expect(skyArc(forecastAt('2026-12-19T08:00', 1))).toBeCloseTo(0, 5);
    expect(skyArc(forecastAt('2026-12-19T12:00', 1))).toBeCloseTo(0.5, 5);
    expect(skyArc(forecastAt('2026-12-19T16:00', 1))).toBeCloseTo(1, 5);
  });

  it('places the moon along its arc through the night', () => {
    // 16 h of night from 16:00: 20:00 is a quarter through, 04:00 three quarters.
    expect(skyArc(forecastAt('2026-12-19T20:00', 0))).toBeCloseTo(0.25, 5);
    expect(skyArc(forecastAt('2026-12-19T04:00', 0))).toBeCloseTo(0.75, 5);
  });

  it('falls back to a sensible arc without sunrise and sunset times', () => {
    const f = forecastAt('2026-12-19T12:00', 1);
    delete f.daily.sunrise;
    expect(skyArc(f)).toBe(DEFAULT_SCENE.arc);
  });

  it('builds scene parameters from a forecast', () => {
    const p = sceneParamsFrom(forecastAt('2026-12-19T20:00', 0, 63, 7), new Date(Date.UTC(2024, 0, 25, 17, 54)));
    expect(p).toEqual(jasmine.objectContaining({ theme: 'rain', isNight: true, code: 63, windKmh: 12, tempC: 7 }));
    expect(p.moonPhase).toBeCloseTo(0.5, 1);
  });

  it('builds the scene for any hour of the forecast, using that day’s sunrise and sunset', () => {
    const f = makeForecast({ time: '2026-12-19T22:45', code: 3, hourlyCodes: (i) => (i >= 30 ? 73 : 3) });
    // Hour 36 is noon on Dec 20 (sunrise 07:47, sunset 16:44), snowing.
    const noon = sceneParamsAt(f, 36);
    expect(noon).toEqual(jasmine.objectContaining({ theme: 'snow', isNight: false, code: 73, windKmh: 10 }));
    expect(noon.arc).toBeCloseTo((12.5 * 60 - (7 * 60 + 47)) / (16 * 60 + 44 - (7 * 60 + 47)), 2);
    // Hour 26 is 2 AM: night, still overcast.
    expect(sceneParamsAt(f, 26)).toEqual(jasmine.objectContaining({ theme: 'cloudy', isNight: true, code: 3 }));
    // Out-of-range indexes are clamped.
    expect(sceneParamsAt(f, 999).code).toBe(73);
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
