import { auroraStrength, geomagneticLatitude, kpAt } from './aurora';

describe('northern lights', () => {
  it('works out geomagnetic latitude', () => {
    expect(geomagneticLatitude(43.7, -79.4)).toBeCloseTo(52.8, 0); // Toronto
    expect(geomagneticLatitude(64.84, -147.7)).toBeCloseTo(65.7, 0); // Fairbanks
    expect(geomagneticLatitude(-42.88, 147.33)).toBeLessThan(-45); // Hobart: the southern lights
  });

  it('shows the lights far north on a quiet night, and only reaches Toronto in a big storm', () => {
    expect(auroraStrength(69.65, 18.96, 2)).toBeGreaterThan(0.5); // Tromsø
    expect(auroraStrength(43.7, -79.4, 2)).toBe(0);
    expect(auroraStrength(43.7, -79.4, 5)).toBe(0);
    expect(auroraStrength(43.7, -79.4, 8)).toBeGreaterThan(0.3);
    expect(auroraStrength(19.07, 72.88, 9)).toBe(0); // Mumbai, never
  });

  it('reads the Kp for a moment from NOAA’s 3-hour slots', () => {
    const list = [
      { time_tag: '2026-12-20T00:00:00', kp: 2.33 },
      { time_tag: '2026-12-20T03:00:00', kp: 5.67 },
      { time_tag: '2026-12-20T06:00:00', kp: 4 },
    ];
    expect(kpAt(list, Date.parse('2026-12-20T04:30Z'))).toBe(5.67);
    expect(kpAt(list, Date.parse('2026-12-21T12:00Z'))).toBe(4);
    expect(kpAt([], Date.now())).toBeNull();
  });
});
