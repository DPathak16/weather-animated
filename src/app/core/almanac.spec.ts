import { getMoonPosition } from 'suncalc';

import { clockRange, lightWindows, localIso, localMidnight, moonPanel, nextFullMoon, phaseName } from './almanac';

const TORONTO = { latitude: 43.7, longitude: -79.4, utc_offset_seconds: -18_000 } as never;
const TROMSO = { latitude: 69.65, longitude: 18.96, utc_offset_seconds: 3600 } as never;

describe('almanac', () => {
  it('names the phases', () => {
    expect(phaseName(0)).toBe('New moon');
    expect(phaseName(0.12)).toBe('Waxing crescent');
    expect(phaseName(0.25)).toBe('First quarter');
    expect(phaseName(0.4)).toBe('Waxing gibbous');
    expect(phaseName(0.5)).toBe('Full moon');
    expect(phaseName(0.75)).toBe('Last quarter');
    expect(phaseName(0.9)).toBe('Waning crescent');
    expect(phaseName(0.99)).toBe('New moon');
  });

  it('finds the next full moon: Dec 24, 2026 at 01:28 UTC', () => {
    const full = nextFullMoon(new Date('2026-12-20T17:00Z'));
    expect(Math.abs(full.getTime() - Date.parse('2026-12-24T01:28Z'))).toBeLessThan(15 * 60_000);
  });

  it('works out local midnight and local times at a place', () => {
    const t = Date.parse('2026-12-20T03:45Z'); // 10:45 PM on Dec 19 in Toronto
    expect(localIso(t, -18_000)).toBe('2026-12-19T22:45');
    expect(localIso(localMidnight(t, -18_000), -18_000)).toBe('2026-12-19T00:00');
    expect(clockRange('2026-12-20T07:12', '2026-12-20T07:26')).toBe('7:12–7:26 AM');
    expect(clockRange('2026-12-20T10:12', '2026-12-20T13:14')).toBe('10:12 AM–1:14 PM');
  });

  it('describes tonight’s moon in Toronto: waxing gibbous, rising in the afternoon', () => {
    const m = moonPanel(TORONTO, new Date('2026-12-20T17:00Z'))!;
    expect(m.name).toBe('Waxing gibbous');
    expect(m.lit).toBe(84);
    expect(m.rise).toBe('1:36 PM');
    expect(m.set).toBe('3:45 AM');
    // The full moon is on the evening of Dec 23 in Toronto (01:28 UTC on the 24th).
    expect(m.fullNote).toBe('Next full moon Wed, Dec 23 (in 3 days)');
    // At moonrise the moon really is on the horizon.
    const rise = Date.parse('2026-12-20T18:36Z');
    expect(Math.abs(getMoonPosition(new Date(rise), 43.7, -79.4).altitude)).toBeLessThan(0.5);
  });

  it('says when the full moon is today, or was last night', () => {
    expect(moonPanel(TORONTO, new Date('2026-12-23T23:00Z'))!.fullNote).toBe('Full moon today');
    // After the exact moment, still the same evening.
    expect(moonPanel(TORONTO, new Date('2026-12-24T02:30Z'))!.fullNote).toBe('Full moon today');
    expect(moonPanel(TORONTO, new Date('2026-12-24T17:00Z'))!.fullNote).toBe('Full moon was last night');
  });

  it('gives morning and evening golden and blue hours', () => {
    const w = lightWindows(TORONTO, new Date('2026-12-20T17:00Z'));
    expect(w).toEqual([
      { kind: 'blue', range: '7:12–7:26 AM', morning: true },
      { kind: 'golden', range: '7:26–8:34 AM', morning: true },
      { kind: 'golden', range: '3:58–5:08 PM', morning: false },
      { kind: 'blue', range: '5:08–5:20 PM', morning: false },
    ]);
  });

  it('in the polar night, the sun never rises: twilight and a long golden hour around noon', () => {
    const w = lightWindows(TROMSO, new Date('2026-12-20T11:00Z'));
    expect(w.map((x) => x.kind)).toEqual(['blue', 'golden', 'blue']);
    expect(w[1].range).toBe('10:12 AM–1:14 PM');
  });

  it('needs the place and its UTC offset', () => {
    expect(moonPanel({} as never)).toBeNull();
    expect(lightWindows({} as never)).toEqual([]);
  });
});
