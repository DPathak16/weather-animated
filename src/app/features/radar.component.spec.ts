import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { RadarComponent } from './radar.component';

const MAPS_URL = 'https://api.rainviewer.com/public/weather-maps.json';

/** Waits (for real) until a condition holds: Leaflet loads in its own chunk. */
async function waitFor(check: () => boolean, ms = 4000) {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error('Timed out');
    await new Promise((r) => setTimeout(r, 20));
  }
}

describe('RadarComponent', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [RadarComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
  });

  function create() {
    const fixture = TestBed.createComponent(RadarComponent);
    fixture.componentRef.setInput('lat', 43.7);
    fixture.componentRef.setInput('lon', -79.4);
    fixture.componentRef.setInput('name', 'Toronto');
    fixture.componentRef.setInput('offset', -18_000);
    fixture.detectChanges();
    return fixture;
  }

  /** Waits for the radar's request for frames, which goes out once Leaflet has loaded. */
  async function framesRequest(): Promise<TestRequest> {
    let req: TestRequest | undefined;
    await waitFor(() => {
      req = http.match(MAPS_URL)[0];
      return !!req;
    });
    return req!;
  }

  it('draws the map, loads the radar frames and shows the latest', async () => {
    const fixture = create();
    const el = fixture.nativeElement as HTMLElement;
    const req = await framesRequest();
    expect(el.querySelector('.leaflet-container')).not.toBeNull();
    const now = Math.floor(Date.now() / 1000);
    req.flush({
      host: 'https://tilecache.rainviewer.com',
      radar: {
        past: [0, 1, 2].map((i) => ({ time: now - (2 - i) * 600, path: `/v2/radar/f${i}` })),
      },
    });
    const app = fixture.componentInstance;
    await waitFor(() => app.frames.length === 3);
    expect(app.index).toBe(2);
    expect(app.label).toContain('now');
    const slider = el.querySelector<HTMLInputElement>('input[aria-label="Radar time"]')!;
    expect(slider.max).toBe('2');
    // Credit for the map and the radar.
    const credit = el.querySelector('.leaflet-control-attribution')!.textContent!;
    expect(credit).toContain('RainViewer');
    expect(credit).toContain('OpenStreetMap');

    slider.value = '0';
    slider.dispatchEvent(new Event('input'));
    expect(app.index).toBe(0);
    expect(app.playing).toBeFalse();
    expect(app.label).toContain('20 min ago');
    fixture.destroy();
  });

  it('says so when the radar can’t be loaded', async () => {
    const fixture = create();
    const req = await framesRequest();
    req.flush('down', { status: 503, statusText: 'Service Unavailable' });
    const el = fixture.nativeElement as HTMLElement;
    await waitFor(() => !!fixture.componentInstance.status);
    expect(el.textContent).toContain('The radar isn’t available right now.');
    expect(el.querySelector('input[aria-label="Radar time"]')).toBeNull();
    fixture.destroy();
  });
});
