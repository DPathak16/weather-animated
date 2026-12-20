import { makeForecast } from '../testing/forecast-fixture';
import { nowcast } from './nowcast';

/** Quarter hours from 10:45 PM with the given mm and codes. */
function withQuarterHours(mm: number[], code = 61) {
  const f = makeForecast({ time: '2026-12-19T22:45' });
  const start = Date.parse('2026-12-19T22:45Z');
  f.minutely_15 = {
    time: mm.map((_, i) => new Date(start + i * 15 * 60_000).toISOString().slice(0, 16)),
    precipitation: mm,
    weather_code: mm.map((x) => (x > 0 ? code : 3)),
  };
  return f;
}

describe('nowcast', () => {
  it('has nothing to say without quarter-hourly data', () => {
    expect(nowcast(makeForecast())).toBeNull();
  });

  it('says when it stays dry', () => {
    const n = nowcast(withQuarterHours([0, 0, 0, 0, 0, 0, 0, 0]))!;
    expect(n.text).toBe('No rain or snow in the next 2 hours.');
    expect(n.wet).toBeFalse();
    expect(n.bars.length).toBe(8);
  });

  it('says when rain starts, in minutes and clock time', () => {
    const n = nowcast(withQuarterHours([0, 0, 0.3, 0.8, 1.2, 0.6, 0, 0]))!;
    expect(n.text).toBe('Rain starting in about 30 minutes (11:15 PM).');
    expect(n.wet).toBeTrue();
    expect(n.bars[0].height).toBe(0);
    expect(n.bars[4].height).toBeGreaterThan(n.bars[2].height);
  });

  it('says when falling snow eases', () => {
    const n = nowcast(withQuarterHours([0.5, 0.4, 0.2, 0, 0, 0, 0, 0], 73))!;
    expect(n.text).toBe('Snow easing around 11:30 PM.');
    expect(n.bars[0].snow).toBeTrue();
  });

  it('says when it keeps falling', () => {
    const n = nowcast(withQuarterHours([0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5], 53))!;
    expect(n.text).toBe('Drizzle for the next 2 hours.');
  });
});
