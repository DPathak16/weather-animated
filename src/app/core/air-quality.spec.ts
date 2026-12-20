import { makeAirQuality } from '../testing/forecast-fixture';
import { aqiLevel, buildAirView, pollenLevel } from './air-quality';
import { SettingsService } from './settings.service';

describe('air quality', () => {
  it('uses the US AQI bands', () => {
    expect(aqiLevel(0).label).toBe('Good');
    expect(aqiLevel(50).label).toBe('Good');
    expect(aqiLevel(51).label).toBe('Moderate');
    expect(aqiLevel(101).label).toBe('Unhealthy for sensitive groups');
    expect(aqiLevel(151).label).toBe('Unhealthy');
    expect(aqiLevel(250).label).toBe('Very unhealthy');
    expect(aqiLevel(420).label).toBe('Hazardous');
  });

  it('rates pollen counts', () => {
    expect(pollenLevel(0)).toBe('None');
    expect(pollenLevel(5)).toBe('Low');
    expect(pollenLevel(35)).toBe('Moderate');
    expect(pollenLevel(120)).toBe('High');
    expect(pollenLevel(400)).toBe('Very high');
  });

  it('builds the panel, with the marker on a 0–300 scale', () => {
    const view = buildAirView(makeAirQuality({ aqi: 150 }))!;
    expect(view.aqi).toBe(150);
    expect(view.marker).toBe(50);
    expect(view.pollutants.map((p) => `${p.name} ${p.value}`)).toEqual(['PM2.5 8', 'PM10 12', 'Ozone 54', 'NO₂ 10']);
    expect(view.peak).toBe('');
    expect(view.pollen).toBeNull();
    expect(buildAirView(makeAirQuality({ aqi: 900 }))!.marker).toBe(100);
  });

  it('only warns about later hours that are in a worse band', () => {
    expect(buildAirView(makeAirQuality({ aqi: 30, laterAqi: 45 }))!.peak).toBe('');
    expect(buildAirView(makeAirQuality({ aqi: 30, laterAqi: 80 }))!.peak).toBe('Getting worse later: 80 (moderate) around 4 PM.');
  });

  it('has no panel when there is no AQI, and an empty pollen list in a quiet European winter', () => {
    expect(buildAirView(makeAirQuality({ aqi: null }))).toBeNull();
    const winter = makeAirQuality({ pollen: true });
    winter.current.birch_pollen = 0;
    winter.current.grass_pollen = 0;
    expect(buildAirView(winter)!.pollen).toEqual([]);
  });
});

describe('SettingsService saved cities', () => {
  const toronto = { name: 'Toronto', subtitle: 'Ontario, Canada', lat: 43.7, lon: -79.4 };

  beforeEach(() => localStorage.removeItem('wa.favorites'));
  afterEach(() => localStorage.removeItem('wa.favorites'));

  it('saves and un-saves a city, matching nearby coordinates as the same place', () => {
    const settings = new SettingsService();
    expect(settings.toggleFavorite(toronto)).toBeTrue();
    expect(settings.isFavorite({ ...toronto, lat: 43.704, lon: -79.404 })).toBeTrue();
    expect(new SettingsService().favorites().length).toBe(1);
    expect(settings.toggleFavorite(toronto)).toBeFalse();
    expect(settings.favorites()).toEqual([]);
  });

  it('keeps at most 8 saved cities, dropping the oldest', () => {
    const settings = new SettingsService();
    for (let i = 0; i < 10; i++) settings.toggleFavorite({ name: `City ${i}`, subtitle: '', lat: i, lon: i });
    expect(settings.favorites().length).toBe(8);
    expect(settings.favorites()[0].name).toBe('City 2');
  });

  it('ignores damaged saved data', () => {
    localStorage.setItem('wa.favorites', '{"not":"a list"}');
    expect(new SettingsService().favorites()).toEqual([]);
  });
});
