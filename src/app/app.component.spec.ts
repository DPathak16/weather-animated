import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AppComponent } from './app.component';
import { SettingsService } from './core/settings.service';
import { AmbientSoundService } from './scene/ambient-sound.service';
import { makeForecast } from './testing/forecast-fixture';

const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const TORONTO = { name: 'Toronto', subtitle: 'Ontario, Canada', lat: 43.7, lon: -79.4 };

describe('AppComponent', () => {
  let fixture: ComponentFixture<AppComponent>;
  let app: AppComponent;
  let http: HttpTestingController;
  let sound: AmbientSoundService;

  function create() {
    fixture = TestBed.createComponent(AppComponent);
    app = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);
    sound = TestBed.inject(AmbientSoundService);
  }

  beforeEach(async () => {
    localStorage.removeItem('wa.units');
    localStorage.removeItem('wa.recents');
    await TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
  });

  afterEach(() => {
    http.verify();
    localStorage.removeItem('wa.units');
    localStorage.removeItem('wa.recents');
  });

  const el = () => fixture.nativeElement as HTMLElement;

  function loadToronto(code: number, isDay: number) {
    app.choose(TORONTO);
    const req = http.expectOne((r) => r.url === FORECAST_URL);
    expect(req.request.params.get('current')).toContain('is_day');
    expect(req.request.params.get('hourly')).toContain('precipitation_probability');
    expect(req.request.params.get('daily')).toContain('sunrise');
    req.flush(makeForecast({ code, isDay }));
    fixture.detectChanges();
  }

  it('welcomes you with quick picks, the animated sky and a sound button that starts off', () => {
    create();
    fixture.detectChanges();
    expect(el().textContent).toContain('What Is My Weather');
    expect(el().querySelector('h1')?.textContent).toContain('The weather, brought to life');
    expect(el().querySelector('app-weather-scene canvas')).not.toBeNull();
    expect(el().querySelector('button[aria-label="Weather sounds"]')?.getAttribute('aria-pressed')).toBe('false');
    const picks = Array.from(el().querySelectorAll('main button')).map((b) => b.textContent?.trim());
    expect(picks).toContain('Tokyo');
  });

  it('shows the city, the temperature and the condition', () => {
    create();
    loadToronto(3, 1);
    expect(el().querySelector('h1')?.textContent).toContain('Toronto');
    expect(el().textContent).toContain('Overcast');
    expect(el().textContent).toContain('0°');
    expect(el().textContent).toContain('Feels like -5°');
  });

  it('shows the moon-and-stars scene on a clear night, and the rain scene at night when it rains', () => {
    create();
    const setScene = spyOn(sound, 'setScene').and.callThrough();
    loadToronto(0, 0);
    expect(app.scene.theme).toBe('night');
    loadToronto(63, 0);
    expect(app.scene.theme).toBe('rain');
    expect(app.scene.isNight).toBeTrue();
    expect(setScene).toHaveBeenCalledWith(app.scene);
  });

  it('lists 24 hours and a row per forecast day', () => {
    create();
    loadToronto(3, 1);
    const hourly = el().querySelector('[aria-labelledby="hourly-title"]')!;
    expect(hourly.querySelectorAll('svg text').length).toBe(24);
    expect(hourly.textContent).toContain('Now');
    const rows = Array.from(el().querySelectorAll('[aria-labelledby="days-title"] li'));
    expect(rows.length).toBe(3);
    expect(rows[0].textContent).toContain('Today');
    expect(rows[1].textContent).toContain('Sun');
    expect(rows[1].textContent).toContain('80%');
    expect(rows[1].querySelector('img')?.getAttribute('alt')).toBe('Light rain');
  });

  it('switches every temperature and speed to °F and mph, and remembers it', () => {
    create();
    loadToronto(3, 1);
    const fahrenheit = Array.from(el().querySelectorAll('button')).find((b) => b.textContent?.trim() === '°F')!;
    fahrenheit.click();
    fixture.detectChanges();
    expect(el().textContent).toContain('33°'); // 0.4 °C
    expect(el().textContent).toContain('12 mph'); // 19.8 km/h
    expect(localStorage.getItem('wa.units')).toBe('"imperial"');
  });

  it('remembers recent cities and opens the last one on the next visit', () => {
    create();
    loadToronto(3, 1);
    expect(TestBed.inject(SettingsService).recents()[0].name).toBe('Toronto');

    // A fresh start, as on the next visit.
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    create();
    const req = http.expectOne((r) => r.url === FORECAST_URL);
    expect(req.request.params.get('latitude')).toBe('43.7');
    req.flush(makeForecast());
    expect(app.selectedPlace?.name).toBe('Toronto');
  });

  it('settles snow on the panels while it snows', () => {
    create();
    loadToronto(73, 1);
    expect(el().querySelectorAll('.snow-cap').length).toBeGreaterThan(0);
    loadToronto(63, 1);
    expect(el().querySelectorAll('.snow-cap').length).toBe(0);
  });

  it('picks suggestions with the arrow keys and Enter', () => {
    create();
    fixture.detectChanges();
    app.searchFocused = true;
    app.cityQuery = '';
    const input = el().querySelector('input')!;
    // With an empty box the list shows popular places.
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    const req = http.expectOne((r) => r.url === FORECAST_URL);
    expect(req.request.params.get('latitude')).toBe(String(app.popular[1].lat));
    req.flush(makeForecast());
  });

  it('shows a message when the weather fails to load', () => {
    create();
    app.choose(TORONTO);
    http.expectOne((r) => r.url === FORECAST_URL).flush('down', { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(el().querySelector('[role="alert"]')?.textContent).toContain('Couldn’t load the weather');
  });

  it('turns sound on and off from the speaker button', async () => {
    create();
    const enable = spyOn(sound, 'enable').and.callFake(async () => {
      (sound as unknown as { on: boolean }).on = true;
    });
    const disable = spyOn(sound, 'disable').and.callFake(() => {
      (sound as unknown as { on: boolean }).on = false;
    });

    await app.toggleSound();
    expect(enable).toHaveBeenCalled();
    expect(app.soundOn).toBeTrue();

    await app.toggleSound();
    expect(disable).toHaveBeenCalled();
    expect(app.soundOn).toBeFalse();
  });

  it('says so when the browser has no sound', async () => {
    create();
    spyOn(sound, 'enable').and.rejectWith(new Error('no Web Audio'));
    await app.toggleSound();
    expect(app.soundOn).toBeFalse();
    expect(app.error).toContain('Sound isn’t available');
  });
});
