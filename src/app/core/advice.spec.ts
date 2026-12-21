import { makeForecast } from '../testing/forecast-fixture';
import { goodDayFor, whatToWear } from './advice';
import { normalFor, versusNormal } from './normals';

describe('what to wear', () => {
  it('bundles up for a cold day', () => {
    expect(whatToWear(makeForecast({ tempC: -2 })).main).toBe('Warm coat, hat and gloves');
  });

  it('says T-shirt weather on a warm day, with sunscreen and sunglasses when it’s sunny', () => {
    const f = makeForecast({ tempC: 24, code: 0, time: '2026-12-19T09:00', isDay: 1 });
    f.current.apparent_temperature = 25;
    f.hourly.uv_index = f.hourly.uv_index.map(() => 6);
    const w = whatToWear(f);
    expect(w.main).toBe('T-shirt weather');
    expect(w.extras).toContain('Sunscreen');
    expect(w.extras).toContain('Sunglasses');
  });

  it('adds an umbrella when rain is likely, boots for snow', () => {
    const rain = makeForecast({ time: '2026-12-19T09:00', isDay: 1, hourlyCodes: () => 63, hourlyPrecip: () => 80 });
    expect(whatToWear(rain).extras).toContain('Umbrella');
    const snow = makeForecast({ time: '2026-12-19T09:00', isDay: 1, hourlyCodes: () => 73, hourlyPrecip: () => 80 });
    expect(whatToWear(snow).extras).toContain('Waterproof boots');
  });
});

describe('good day for', () => {
  it('rates a mild dry day well for running, and a rainy one poorly', () => {
    const fine = makeForecast({ tempC: 14, code: 1, time: '2026-12-19T09:00', isDay: 1 });
    fine.current.apparent_temperature = 14;
    const [run] = goodDayFor(fine, 'metric');
    expect(run).toEqual({ name: 'Running', rating: 'Great', why: 'Comfortable conditions' });

    const wet = makeForecast({ tempC: 14, time: '2026-12-19T09:00', isDay: 1, hourlyCodes: () => 63, hourlyPrecip: () => 90 });
    expect(goodDayFor(wet, 'metric')[0]).toEqual(jasmine.objectContaining({ rating: 'Fair', why: 'Rain likely' }));
  });

  it('marks a cold day too cool for the beach, in the units shown', () => {
    const beach = goodDayFor(makeForecast({ tempC: 2 }), 'imperial')[2];
    expect(beach.rating).toBe('Poor');
    expect(beach.why).toMatch(/^Too cool: up to \d+°F$/);
  });

  it('wants a clear, dark night for stargazing', () => {
    const clear = goodDayFor(makeForecast({ code: 0 }), 'metric', { moonLit: 5, moonUp: false })[3];
    expect(clear).toEqual({ name: 'Stargazing', rating: 'Great', why: 'Clear and dark' });
    const moonlit = goodDayFor(makeForecast({ code: 0 }), 'metric', { moonLit: 90, moonUp: true })[3];
    expect(moonlit.rating).toBe('Good');
    expect(moonlit.why).toBe('Bright moon washes out faint stars');
    expect(goodDayFor(makeForecast({ code: 3 }), 'metric')[3].why).toBe('Cloudy');
  });
});

describe('compared with normal', () => {
  const archive = {
    daily: {
      time: ['2024-12-18', '2024-12-20', '2025-12-21', '2025-06-20'],
      temperature_2m_max: [0, 2, 1, 28],
      temperature_2m_min: [-6, -4, -5, 15],
    },
  };

  it('averages the days within a week of the date, across years', () => {
    expect(normalFor(archive, '2026-12-20')).toEqual({ hiC: 1, loC: -5, years: 2 });
    // Across the new year: Jan 3 is within a week of Dec 30.
    const newYear = { daily: { time: ['2025-01-03'], temperature_2m_max: [3], temperature_2m_min: [-3] } };
    expect(normalFor(newYear, '2026-12-30')).toEqual({ hiC: 3, loC: -3, years: 1 });
    expect(normalFor({ daily: { time: [], temperature_2m_max: [], temperature_2m_min: [] } }, '2026-12-20')).toBeNull();
  });

  it('says how today compares', () => {
    const n = { hiC: 1, loC: -5, years: 10 };
    expect(versusNormal(5, n, 'metric')).toBe('4° warmer than usual for this time of year.');
    expect(versusNormal(-3, n, 'metric')).toBe('4° colder than usual for this time of year.');
    expect(versusNormal(1.6, n, 'metric')).toBe('About average for this time of year.');
    expect(versusNormal(5, null, 'metric')).toBe('');
  });
});
