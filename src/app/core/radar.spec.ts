import { radarFrames, radarLabel, radarTiles } from './radar';

describe('rain radar', () => {
  it('lists the frames in time order, past then forecast', () => {
    const frames = radarFrames({
      host: 'https://tilecache.rainviewer.com',
      radar: {
        past: [
          { time: 200, path: '/v2/radar/b' },
          { time: 100, path: '/v2/radar/a' },
        ],
        nowcast: [{ time: 300, path: '/v2/radar/c' }],
      },
    });
    expect(frames.map((f) => f.path)).toEqual(['/v2/radar/a', '/v2/radar/b', '/v2/radar/c']);
    expect(radarFrames(null)).toEqual([]);
  });

  it('builds the tile address for a frame', () => {
    expect(radarTiles('https://tilecache.rainviewer.com', { time: 1, path: '/v2/radar/abc' })).toBe(
      'https://tilecache.rainviewer.com/v2/radar/abc/256/{z}/{x}/{y}/2/1_1.png',
    );
  });

  it('labels a frame in the place’s time, and how long ago it was', () => {
    const t = Date.parse('2026-12-20T15:30:00Z') / 1000;
    const now = Date.parse('2026-12-20T16:10:00Z');
    // Toronto is UTC-5.
    expect(radarLabel({ time: t, path: '' }, -18_000, now)).toBe('10:30 AM · 40 min ago');
    expect(radarLabel({ time: t, path: '' }, -18_000, t * 1000 + 3 * 60_000)).toBe('10:30 AM · now');
    expect(radarLabel({ time: t, path: '' }, -18_000, t * 1000 + 100 * 60_000)).toBe('10:30 AM · 1 h 40 min ago');
  });
});
