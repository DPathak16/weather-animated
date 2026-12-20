import { MoonView, forecastInstant, moonAt, moonIcon, moonView } from './moon';
import { makeForecast } from '../testing/forecast-fixture';

/** Which way the lit side faces on screen, as a unit vector (x right, y down). */
const litSide = (v: MoonView) => ({ x: Math.cos(v.litAngle), y: Math.sin(v.litAngle) });

describe('the real moon', () => {
  it('knows the phase on real dates', () => {
    // December 2026: new moon on the 9th, first quarter on the 17th, full moon on the 24th.
    expect(moonView(new Date('2026-12-09T01:00Z')).fraction).toBeLessThan(0.01);
    const quarter = moonView(new Date('2026-12-17T06:00Z'));
    expect(quarter.fraction).toBeCloseTo(0.5, 1);
    expect(quarter.phase).toBeCloseTo(0.25, 2);
    expect(moonView(new Date('2026-12-24T01:30Z')).fraction).toBeGreaterThan(0.99);
  });

  it('tilts an evening crescent the way it really looks from each place', () => {
    // 12 Dec 2026, a few days after new moon, just after sunset: the lit side faces the set sun.
    const newYork = moonView(new Date('2026-12-12T23:00Z'), 40.71, -74.0);
    expect(newYork.fraction).toBeLessThan(0.2);
    expect(litSide(newYork).x).toBeGreaterThan(0.5); // lower right
    expect(litSide(newYork).y).toBeGreaterThan(0.5);

    // South of the equator it's the other way round: lower left.
    const sydney = moonView(new Date('2026-12-12T09:30Z'), -33.87, 151.2);
    expect(litSide(sydney).x).toBeLessThan(-0.4);
    expect(litSide(sydney).y).toBeGreaterThan(0.5);

    // Near the equator it lies on its back, lit side down.
    const quito = moonView(new Date('2026-12-12T23:45Z'), -0.18, -78.47);
    expect(litSide(quito).y).toBeGreaterThan(0.95);
  });

  it('follows the moon from rising to setting', () => {
    // Toronto (UTC−5), the night of 19–20 Dec 2026: highest around 8:30 PM, sets just before 4 AM.
    const at = (localHour: number) => moonView(new Date(Date.UTC(2026, 11, 19, localHour + 5)), 43.7, -79.4);
    const arcs = [18, 20, 22, 24, 26].map((h) => at(h).arc);
    for (let i = 1; i < arcs.length; i++) expect(arcs[i]).toBeGreaterThan(arcs[i - 1]);
    expect(at(20).arc).toBeGreaterThan(0.4);
    expect(at(20).arc).toBeLessThan(0.55);
    expect(at(27).arc).toBeLessThan(1); // 3 AM: low, still up
    expect(at(28).arc).toBeGreaterThan(1); // 4 AM: just set
    expect(at(28).altitude).toBeLessThan(0);
  });

  it('is on its path exactly while it is above the horizon', () => {
    // Berlin, every hour for two days, skipping the moments right at the horizon.
    for (let h = 0; h < 48; h++) {
      const v = moonView(new Date(Date.UTC(2026, 11, 19, h)), 52.52, 13.4);
      if (Math.abs(v.altitude) < 1) continue;
      expect(v.arc > 0 && v.arc < 1).withContext(`hour ${h}, altitude ${v.altitude.toFixed(1)}`).toBe(v.altitude > 0);
    }
  });

  it('shows the textbook moon without a place: lit on the right while waxing', () => {
    expect(moonView(new Date('2026-12-13T12:00Z')).litAngle).toBe(0);
    expect(moonView(new Date('2026-12-31T12:00Z')).litAngle).toBe(Math.PI);
  });

  it('reads forecast local times as real moments', () => {
    expect(forecastInstant({ utc_offset_seconds: 3600 }, '2026-12-20T07:00')?.toISOString()).toBe('2026-12-20T06:00:00.000Z');
    expect(forecastInstant({ utc_offset_seconds: -18_000 }, '2026-12-19T22:45')?.toISOString()).toBe(
      '2026-12-20T03:45:00.000Z',
    );
    expect(forecastInstant({}, '2026-12-20T07:00')).toBeNull();
  });

  it('finds the moon over a forecast’s place, when the forecast says where', () => {
    const f = makeForecast();
    expect(moonAt(f, '2026-12-19T22:00')).toEqual(moonView(new Date('2026-12-20T03:00Z'), 43.7, -79.4));
    delete f.latitude;
    expect(moonAt(f, '2026-12-19T22:00')).toBeNull();
  });

  it('draws the icon with the real lit fraction and tilt', () => {
    const svg = (url: string) => decodeURIComponent(url.replace('data:image/svg+xml,', ''));
    // A crescent: the terminator, 30 × |1 − 2 × 0.15| = 21 wide, runs back through the lit side.
    expect(svg(moonIcon({ fraction: 0.15, litAngle: 0, faceAngle: 0 }))).toContain('A21.00 30 0 0 0 50 20Z');
    // A gibbous moon: it bulges out the other way.
    expect(svg(moonIcon({ fraction: 0.8, litAngle: 0, faceAngle: 0 }))).toContain('A18.00 30 0 0 1 50 20Z');
    // A half moon lit from below: a straight terminator, turned a quarter turn.
    const half = svg(moonIcon({ fraction: 0.5, litAngle: Math.PI / 2, faceAngle: 0 }));
    expect(half).toContain('A0.00 30');
    expect(half).toContain('rotate(90.0 50 50)');
  });

  it('renders the icon lit on the side the real moon is lit', async () => {
    const litShare = async (url: string) => {
      const img = new Image();
      img.src = url;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 100;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(img, 0, 0, 100, 100);
      const data = ctx.getImageData(0, 0, 100, 100).data;
      let left = 0;
      let right = 0;
      for (let i = 0; i < data.length; i += 4) {
        const bright = data[i + 3] > 200 && data[i] > 200;
        if (bright) (((i / 4) % 100) < 50 ? left++ : right++);
      }
      return { left, right };
    };
    // The evening crescent over New York is lit on the right, over Sydney on the left.
    const ny = await litShare(moonIcon(moonView(new Date('2026-12-12T23:00Z'), 40.71, -74.0)));
    expect(ny.right).toBeGreaterThan(ny.left * 5);
    const sydney = await litShare(moonIcon(moonView(new Date('2026-12-12T09:30Z'), -33.87, 151.2)));
    expect(sydney.left).toBeGreaterThan(sydney.right * 5);
  });
});
