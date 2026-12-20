import { makeForecast } from '../testing/forecast-fixture';
import { precipInsight, sparkline, sunInfo, tempColor } from './insights';
import { compassPoint, formatDistance, formatSpeed, formatTemp, uvLevel } from './units';
import { buildHours } from './weather-theme-util';

describe('precipInsight', () => {
  it('says when rain will start', () => {
    // Current time 22:45, so hour index 22 is "Now"; rain arrives at 02:00 (index 26).
    const f = makeForecast({
      code: 3,
      hourlyCodes: (i) => (i >= 26 && i < 30 ? 63 : 3),
      hourlyPrecip: (i) => (i >= 26 && i < 30 ? 70 : 5),
    });
    expect(precipInsight(buildHours(f)).text).toBe('Rain likely around 2 AM (70% chance).');
  });

  it('says when snow will ease', () => {
    const f = makeForecast({
      code: 73,
      hourlyCodes: (i) => (i < 25 ? 73 : 3),
      hourlyPrecip: (i) => (i < 25 ? 90 : 10),
    });
    const insight = precipInsight(buildHours(f));
    expect(insight.text).toBe('Snow easing around 1 AM.');
    expect(insight.icon).toBe('icons/snowflake.svg');
  });

  it('says it will stay dry', () => {
    expect(precipInsight(buildHours(makeForecast({ code: 1 }))).text).toBe('Dry for the next 24 hours.');
  });
});

describe('sparkline', () => {
  it('puts the warmest hour highest and spans every column', () => {
    const s = sparkline([0, 10, 5], 60, 64);
    expect(s.width).toBe(180);
    expect(s.points.map((p) => p.x)).toEqual([30, 90, 150]);
    expect(s.points[1].y).toBeLessThan(s.points[2].y);
    expect(s.points[2].y).toBeLessThan(s.points[0].y);
    expect(s.line.startsWith('M30.0,')).toBeTrue();
    expect(s.area.endsWith('Z')).toBeTrue();
  });

  it('copes with a flat or empty series', () => {
    expect(sparkline([3, 3], 60, 64).points.every((p) => Number.isFinite(p.y))).toBeTrue();
    expect(sparkline([], 60, 64).line).toBe('');
  });
});

describe('sunInfo', () => {
  it('tracks the sun through the day and gives the length of daylight', () => {
    const noonish = sunInfo('2026-12-19T12:14', '2026-12-19T07:46', '2026-12-19T16:43');
    expect(noonish?.progress).toBeCloseTo(0.5, 1);
    expect(noonish?.daylight).toBe('8h 57m of daylight');
    expect(sunInfo('2026-12-19T22:45', '2026-12-19T07:46', '2026-12-19T16:43')?.progress).toBeNull();
    expect(sunInfo('2026-12-19T12:00', undefined, undefined)).toBeNull();
  });
});

describe('units', () => {
  it('formats temperatures in °C or °F', () => {
    expect(formatTemp(-4.6, 'metric')).toBe('-5°');
    expect(formatTemp(20, 'imperial', true)).toBe('68°F');
    expect(formatTemp(null, 'metric')).toBe('–');
  });

  it('formats wind speed and distance', () => {
    expect(formatSpeed(19.8, 'metric')).toBe('20 km/h');
    expect(formatSpeed(19.8, 'imperial')).toBe('12 mph');
    expect(formatDistance(24_000, 'metric')).toBe('24 km');
    expect(formatDistance(800, 'metric')).toBe('0.8 km');
    expect(formatDistance(24_000, 'imperial')).toBe('15 mi');
  });

  it('names compass points and UV levels', () => {
    expect(compassPoint(0)).toBe('N');
    expect(compassPoint(225)).toBe('SW');
    expect(compassPoint(359)).toBe('N');
    expect(uvLevel(1).label).toBe('Low');
    expect(uvLevel(7).label).toBe('High');
    expect(uvLevel(12).label).toBe('Extreme');
  });

  it('colours cold temperatures blue and hot ones red', () => {
    expect(tempColor(-20)).toBe('hsl(225 85% 65%)');
    expect(tempColor(5)).toBe('hsl(183 85% 65%)');
    expect(tempColor(25)).toBe('hsl(40 85% 65%)');
    expect(tempColor(45)).toBe('hsl(0 85% 65%)');
  });
});
