import { Location } from '@angular/common';
import { SpyLocation, provideLocationMocks } from '@angular/common/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed, discardPeriodicTasks, fakeAsync, tick } from '@angular/core/testing';

import { AppComponent, HOUR_COL, PLAY_MS_PER_HOUR, PLAY_WEEK_MS_PER_HOUR } from './app.component';
import { setLang } from './core/i18n';
import { SettingsService } from './core/settings.service';
import { AmbientSoundService } from './scene/ambient-sound.service';
import { FixtureOptions, makeAirQuality, makeForecast } from './testing/forecast-fixture';

const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const AIR_URL = 'https://air-quality-api.open-meteo.com/v1/air-quality';
const ARCHIVE_URL = 'https://archive-api.open-meteo.com/v1/archive';
/** Requests for extras (averages, warnings, space weather) that most tests leave unanswered. */
const isExtra = (url: string) =>
  url.startsWith(ARCHIVE_URL) || /weather\.gov|weather\.gc\.ca|swpc\.noaa\.gov/.test(url);
const TORONTO = { name: 'Toronto', subtitle: 'Ontario, Canada', lat: 43.7, lon: -79.4 };
const TOKYO = { name: 'Tokyo', subtitle: 'Japan', lat: 35.69, lon: 139.69 };
const KEYS = ['wa.units', 'wa.recents', 'wa.favorites', 'wa.sound', 'wa.lang'];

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
    KEYS.forEach((k) => localStorage.removeItem(k));
    await TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideLocationMocks()],
    }).compileComponents();
  });

  afterEach(() => {
    setLang('en');
    http.match((r) => isExtra(r.url));
    http.verify();
    KEYS.forEach((k) => localStorage.removeItem(k));
  });

  const el = () => fixture.nativeElement as HTMLElement;
  const forecastReq = () => http.expectOne((r) => r.url === FORECAST_URL && r.params.has('daily'));
  const airReq = () => http.expectOne((r) => r.url === AIR_URL);
  const savedReq = () => http.expectOne((r) => r.url === FORECAST_URL && !r.params.has('daily'));
  const button = (text: string) =>
    Array.from(el().querySelectorAll('button')).find((b) => b.textContent?.trim() === text) as HTMLButtonElement;

  /** Picks Toronto and answers the forecast and air quality requests. */
  function loadToronto(code: number, isDay: number, extra: FixtureOptions = {}, air = makeAirQuality()) {
    app.choose(TORONTO);
    const req = forecastReq();
    expect(req.request.params.get('current')).toContain('is_day');
    expect(req.request.params.get('hourly')).toContain('wind_speed_10m');
    expect(req.request.params.get('daily')).toContain('sunrise');
    req.flush(makeForecast({ code, isDay, ...extra }));
    airReq().flush(air);
    fixture.detectChanges();
  }

  it('welcomes you with quick picks, the animated sky and a sound button that starts off', () => {
    create();
    fixture.detectChanges();
    expect(el().textContent).toContain('What Is My Weather');
    expect(el().querySelector('h1')?.textContent).toContain('The weather, brought to life');
    expect(el().querySelector('app-weather-scene canvas')).not.toBeNull();
    expect(el().querySelector('button[aria-label="Weather sounds"]')?.getAttribute('aria-pressed')).toBe('false');
    const picks = Array.from(el().querySelectorAll('main a')).map((b) => b.textContent?.trim());
    expect(picks).toContain('Tokyo');
    expect(el().querySelector('nav[aria-label="Saved cities"]')).toBeNull();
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
    button('°F').click();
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
      providers: [provideHttpClient(), provideHttpClientTesting(), provideLocationMocks()],
    });
    create();
    const req = forecastReq();
    expect(req.request.params.get('latitude')).toBe('43.7');
    req.flush(makeForecast());
    airReq().flush(makeAirQuality());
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
    const req = forecastReq();
    expect(req.request.params.get('latitude')).toBe(String(app.popular[1].lat));
    req.flush(makeForecast());
    airReq().flush(makeAirQuality());
  });

  describe('the loading screen', () => {
    let splash: HTMLElement;

    beforeEach(() => {
      splash = document.createElement('div');
      splash.id = 'splash';
      document.body.appendChild(splash);
    });

    afterEach(() => splash.remove());

    const leaving = () => splash.dataset['leaving'] === '1';

    it('stays up while the last city loads, and fades out once its weather is in', () => {
      localStorage.setItem('wa.recents', JSON.stringify([TORONTO]));
      create();
      fixture.detectChanges();
      expect(leaving()).toBeFalse();
      forecastReq().flush(makeForecast());
      airReq().flush(makeAirQuality());
      fixture.detectChanges();
      expect(leaving()).toBeTrue();
    });

    it('fades out as soon as the welcome screen is drawn on a first visit', () => {
      create();
      fixture.detectChanges();
      expect(leaving()).toBeTrue();
    });

    it('fades out to show the message if the weather fails to load', () => {
      localStorage.setItem('wa.recents', JSON.stringify([TORONTO]));
      create();
      fixture.detectChanges();
      forecastReq().flush('down', { status: 503, statusText: 'Unavailable' });
      airReq().flush(makeAirQuality());
      fixture.detectChanges();
      expect(leaving()).toBeTrue();
      expect(el().querySelector('[role="alert"]')?.textContent).toContain('Couldn’t load the weather');
    });
  });

  it('shows a message when the weather fails to load', () => {
    create();
    app.choose(TORONTO);
    forecastReq().flush('down', { status: 503, statusText: 'Unavailable' });
    airReq().flush(makeAirQuality());
    fixture.detectChanges();
    expect(el().querySelector('[role="alert"]')?.textContent).toContain('Couldn’t load the weather');
    expect(el().querySelector('[aria-labelledby="air-title"]')).toBeNull();
  });

  // ─── Sky time-lapse ──────────────────────────────────────────────────────

  describe('sky time-lapse', () => {
    // Overcast now (22:45); rain from 2 AM (hour index 26, the 5th hour in the strip).
    const rainLater: FixtureOptions = { hourlyCodes: (i) => (i >= 26 ? 63 : 3), hourlyPrecip: (i) => (i >= 26 ? 80 : 5) };

    it('shows the sky for the hour you tap, and goes back to now', () => {
      create();
      loadToronto(3, 0, rainLater);
      expect(app.scene.theme).toBe('cloudy');

      const hours = el().querySelectorAll<HTMLButtonElement>('[aria-labelledby="hourly-title"] button[aria-label^="Show the sky"]');
      expect(hours.length).toBe(24);
      hours[4].click(); // 2 AM
      fixture.detectChanges();
      expect(app.previewIndex).toBe(4);
      expect(app.scene.theme).toBe('rain');
      expect(app.scene.isNight).toBeTrue();
      expect(hours[4].getAttribute('aria-pressed')).toBe('true');
      expect(el().textContent).toContain('The sky is showing 2 AM: Rain');

      button('Back to now').click();
      fixture.detectChanges();
      expect(app.previewIndex).toBeNull();
      expect(app.scene.theme).toBe('cloudy');
      expect(el().textContent).not.toContain('The sky is showing');
    });

    it('follows the slider and tells the sound', () => {
      create();
      loadToronto(3, 0, rainLater);
      const setScene = spyOn(sound, 'setScene').and.callThrough();
      const slider = el().querySelector<HTMLInputElement>('input[type="range"]')!;
      expect(slider.max).toBe('23');
      slider.value = '12'; // 10 AM tomorrow: daytime rain
      slider.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      expect(app.scene).toEqual(jasmine.objectContaining({ theme: 'rain', isNight: false, code: 63 }));
      expect(setScene).toHaveBeenCalledWith(app.scene);
      expect(slider.getAttribute('aria-valuetext')).toContain('10 AM: Rain');
    });

    it('glides between hours as you drag, with a playhead across the strip', () => {
      create();
      loadToronto(3, 0, rainLater);
      const slider = el().querySelector<HTMLInputElement>('input[type="range"]')!;
      slider.value = '4.5'; // half past 2 AM, as the rain sets in
      slider.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      expect(app.previewPos).toBe(4.5);
      // The temperature blends between 2 AM and 3 AM; the weather is the nearest hour's.
      const [two, three] = [app.hours[4].tempC, app.hours[5].tempC];
      expect(app.scene.tempC).toBeCloseTo((two + three) / 2, 5);
      expect(app.scene.theme).toBe('rain');
      expect(el().textContent).toContain('The sky is showing 2:30 AM: Rain');
      expect(slider.getAttribute('aria-valuetext')).toContain('2:30 AM: Rain');
      const playhead = el().querySelector<HTMLElement>('[aria-labelledby="hourly-title"] .pointer-events-none')!;
      expect(playhead.style.left).toBe(`${4.5 * HOUR_COL + HOUR_COL / 2}px`);
      // Nearest column is highlighted.
      expect(app.isShownHour(5)).toBeTrue();
    });

    it('blends from the current conditions to the next hour', () => {
      create();
      loadToronto(3, 0, rainLater);
      app.previewAt(0.25); // a quarter of the way from now (10:45 PM) to 11 PM
      fixture.detectChanges();
      expect(app.previewTime()).toBe('10:50 PM');
      expect(app.scene.code).toBe(3);
      expect(app.scene.tempC).toBeCloseTo(0.4 + (app.hours[1].tempC - 0.4) * 0.25, 5);
    });

    it('steps a whole hour at a time with the arrow keys', () => {
      create();
      loadToronto(3, 0, rainLater);
      const slider = el().querySelector<HTMLInputElement>('input[type="range"]')!;
      const press = (key: string) => {
        slider.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }));
        fixture.detectChanges();
      };
      app.previewAt(4.5);
      press('ArrowRight');
      expect(app.previewPos).toBe(5);
      press('ArrowLeft');
      press('ArrowLeft');
      expect(app.previewPos).toBe(3);
      press('End');
      expect(app.previewPos).toBe(23);
      press('Home');
      expect(app.previewPos).toBeNull();
    });

    it('plays through the day, gliding, and stops at the end', fakeAsync(() => {
      // The fake clock would otherwise also run thousands of frames of the sky animation.
      spyOn(window, 'requestAnimationFrame').and.returnValue(0);
      create();
      loadToronto(3, 0, rainLater);
      button('Play the day').click();
      fixture.detectChanges();
      expect(app.playing).toBeTrue();

      // It moves on in small steps, many times an hour, not in jumps.
      tick(PLAY_MS_PER_HOUR / 2);
      expect(app.previewPos).toBeCloseTo(0.5, 1);
      tick(PLAY_MS_PER_HOUR * 2.5);
      expect(app.previewPos).toBeCloseTo(3, 1);
      expect(app.previewIndex).toBe(3);

      tick(PLAY_MS_PER_HOUR * 30);
      expect(app.previewPos).toBe(23);
      expect(app.playing).toBeFalse();
      // Closing the page stops its clock and refresh timers, so the test ends with none pending.
      fixture.destroy();
      discardPeriodicTasks();
    }));

    it('shows a later day hour by hour when you tap it, then goes back to now', () => {
      create();
      loadToronto(3, 0, rainLater);
      const dayButtons = el().querySelectorAll<HTMLButtonElement>('[aria-labelledby="days-title"] li button');
      expect(dayButtons.length).toBe(3);
      dayButtons[1].click(); // Sunday, Dec 20
      fixture.detectChanges();
      expect(app.selectedDay).toBe(1);
      expect(dayButtons[1].getAttribute('aria-pressed')).toBe('true');
      expect(el().querySelector('#hourly-title')?.textContent).toContain('Sunday, Dec 20');
      expect(app.hours[0].label).toBe('12 AM');
      // The sky jumps to that day's midday: rain by then.
      expect(app.previewPos).toBe(12);
      expect(app.scene).toEqual(jasmine.objectContaining({ theme: 'rain', isNight: false }));
      expect(el().textContent).toContain('The sky is showing Sun 12 PM: Rain');

      button('Back to now').click();
      fixture.detectChanges();
      expect(app.selectedDay).toBe(0);
      expect(app.hours[0].label).toBe('Now');
      expect(app.previewPos).toBeNull();
      expect(app.scene.theme).toBe('cloudy');
    });

    it('plays the week from now, carrying on into the next day', fakeAsync(() => {
      spyOn(window, 'requestAnimationFrame').and.returnValue(0);
      create();
      loadToronto(3, 0, rainLater);
      app.selectDay(1);
      button('Play the week').click();
      fixture.detectChanges();
      // It starts from now, on the next 24 hours.
      expect(app.selectedDay).toBe(0);
      expect(app.playing).toBeTrue();
      expect(app.playMode).toBe('week');
      tick(PLAY_WEEK_MS_PER_HOUR * 3);
      expect(app.previewPos).toBeCloseTo(3, 0);
      // Past the end of the next 24 hours (9 PM tomorrow) it moves on to tomorrow's strip.
      tick(PLAY_WEEK_MS_PER_HOUR * 21);
      expect(app.selectedDay).toBe(1);
      expect(app.previewPos!).toBeGreaterThan(20);
      // The test forecast has hours for two days only, so it stops at the end of tomorrow.
      tick(PLAY_WEEK_MS_PER_HOUR * 10);
      expect(app.playing).toBeFalse();
      expect(app.previewPos).toBe(23);
      fixture.destroy();
      discardPeriodicTasks();
    }));

    it('starts back at now when you pick another city', () => {
      create();
      loadToronto(3, 0, rainLater);
      app.pickHour(6);
      loadToronto(0, 1);
      expect(app.previewIndex).toBeNull();
      expect(app.scene.theme).toBe('clear');
    });
  });

  // ─── Sun, moon and rain soon ─────────────────────────────────────────────

  it('shows the moon, golden and blue hours, and rain in the next two hours', () => {
    create();
    app.choose(TORONTO);
    const req = forecastReq();
    expect(req.request.params.get('minutely_15')).toBe('precipitation,weather_code');
    const f = makeForecast({ code: 3, isDay: 0 });
    const start = Date.parse('2026-12-19T22:45Z');
    f.minutely_15 = {
      time: Array.from({ length: 8 }, (_, i) => new Date(start + i * 900_000).toISOString().slice(0, 16)),
      precipitation: [0, 0, 0.4, 0.9, 0.9, 0.4, 0, 0],
      weather_code: [3, 3, 61, 61, 61, 61, 3, 3],
    };
    req.flush(f);
    airReq().flush(makeAirQuality());
    fixture.detectChanges();
    const text = el().textContent!;
    expect(text).toContain('Rain starting in about 30 minutes (11:15 PM).');
    expect(text).toContain('Golden hour');
    expect(text).toContain('Blue hour');
    const moon = el().querySelector('[aria-labelledby="moon-title"]')!;
    expect(moon.textContent).toContain('Waxing gibbous');
    expect(moon.textContent).toContain('Moonrise');
    expect(moon.textContent).toContain('Next full moon Wed, Dec 23');
    expect(moon.querySelector('img[alt$="lit"]')!.getAttribute('src')).toMatch(/^data:image\/svg\+xml/);
  });

  it('says when it’s offline and when the forecast on screen was made', () => {
    create();
    loadToronto(3, 0);
    app.onOffline();
    fixture.detectChanges();
    expect(el().textContent).toContain('You’re offline. Showing the forecast saved at 10:45 PM.');
    app.onOnline();
    // Back online, it fetches a fresh forecast straight away.
    forecastReq().flush(makeForecast({ code: 3 }));
    airReq().flush(makeAirQuality());
    fixture.detectChanges();
    expect(el().textContent).not.toContain('You’re offline');
  });

  it('compares today with the usual weather, and plans the day', () => {
    create();
    loadToronto(3, 0);
    const archive = http.expectOne((r) => r.url === ARCHIVE_URL);
    expect(archive.request.params.get('daily')).toBe('temperature_2m_max,temperature_2m_min');
    const days: string[] = [];
    for (let y = 2016; y <= 2025; y++) for (let d = 10; d <= 28; d++) days.push(`${y}-12-${d}`);
    archive.flush({
      daily: { time: days, temperature_2m_max: days.map(() => -2.4), temperature_2m_min: days.map(() => -8) },
    });
    fixture.detectChanges();
    // Today's high is 1.2°, the usual -2.4°.
    expect(el().textContent).toContain('4° warmer than usual for this time of year.');
    app.setUnits('imperial');
    fixture.detectChanges();
    expect(el().textContent).toContain('6° warmer than usual for this time of year.');
    app.setUnits('metric');
    fixture.detectChanges();

    const plan = el().querySelector('[aria-labelledby="plan-title"]')!;
    expect(plan.textContent).toContain('Warm coat, hat and gloves');
    const names = Array.from(plan.querySelectorAll('li p.font-medium')).map((p) => p.textContent);
    expect(names).toEqual(['Running', 'Cycling', 'Beach', 'Stargazing']);
    expect(plan.textContent).toContain('Too cool');
  });

  it('shows official warnings from both countries’ services near the border, most serious first', () => {
    create();
    loadToronto(71, 1);
    const nws = http.expectOne((r) => r.url.startsWith('https://api.weather.gov/alerts/active'));
    expect(nws.request.url).toContain('point=43.7000,-79.4000');
    const eccc = http.expectOne((r) => r.url.startsWith('https://api.weather.gc.ca/collections/weather-alerts/items'));
    expect(eccc.request.params.get('bbox')).toBe('-79.4200,43.6800,-79.3800,43.7200');
    nws.flush({ features: [] });
    eccc.flush({
      features: [
        { properties: { alert_name_en: 'special weather statement', alert_type: 'statement', feature_name_en: 'City of Toronto', status_en: 'issued', alert_text_en: 'Slippery roads.' } },
        {
          properties: {
            alert_name_en: 'snowfall warning',
            alert_type: 'warning',
            feature_name_en: 'City of Toronto',
            status_en: 'issued',
            alert_text_en: 'Heavy snow tonight.',
            // 6 PM in Toronto the next day: the forecast is for Saturday the 19th.
            event_end_datetime: '2026-12-20T23:00:00Z',
          },
        },
      ],
    });
    fixture.detectChanges();
    const alerts = Array.from(el().querySelectorAll('[aria-label="Weather warnings"] [role="alert"]'));
    expect(alerts.length).toBe(2);
    expect(alerts[0].textContent).toContain('Snowfall warning');
    expect(alerts[0].textContent).toContain('until Sun 6:00 PM');
    expect(alerts[0].textContent).toContain('City of Toronto · Environment Canada');
    expect(alerts[0].textContent).not.toContain('Heavy snow tonight.');
    alerts[0].querySelector('button')!.click();
    fixture.detectChanges();
    expect(el().querySelector('[aria-label="Weather warnings"]')!.textContent).toContain('Heavy snow tonight.');
  });

  it('asks only Canada’s service for a Canadian city found by search', () => {
    create();
    app.choose({ ...TORONTO, country: 'CA' });
    forecastReq().flush(makeForecast({ code: 0, isDay: 1 }));
    airReq().flush(makeAirQuality());
    expect(http.match((r) => r.url.startsWith('https://api.weather.gov')).length).toBe(0);
    http.expectOne((r) => r.url.startsWith('https://api.weather.gc.ca')).flush({ features: [] });
    // The country is kept with saved places.
    app.toggleSaved();
    expect(JSON.parse(localStorage.getItem('wa.favorites')!)[0].country).toBe('CA');
  });

  it('shows no warnings section where there are none', () => {
    create();
    loadToronto(0, 1);
    http.expectOne((r) => r.url.startsWith('https://api.weather.gov')).flush({ features: [] });
    http.expectOne((r) => r.url.startsWith('https://api.weather.gc.ca')).flush({ features: [] });
    fixture.detectChanges();
    expect(el().querySelector('[aria-label="Weather warnings"]')).toBeNull();
  });

  it('switches the whole page to another language, and remembers it', async () => {
    create();
    loadToronto(61, 1);
    const select = el().querySelector<HTMLSelectElement>('select')!;
    expect(Array.from(select.options).map((o) => o.textContent)).toEqual(['English', 'Español', 'Français', 'हिन्दी']);
    select.value = 'es';
    select.dispatchEvent(new Event('change'));
    // The Spanish translations load on their own.
    for (let i = 0; i < 100 && document.documentElement.lang !== 'es'; i++) await new Promise((r) => setTimeout(r, 20));
    fixture.detectChanges();
    expect(document.documentElement.lang).toBe('es');
    expect(localStorage.getItem('wa.lang')).toBe('"es"');
    const text = el().textContent!;
    expect(text).toContain('Lluvia ligera');
    expect(text).toContain('Sensación térmica');
    expect(text).toContain('Próximas 24 horas');
    expect(text).toContain('Calidad del aire');
    expect(app.status).toBe('Idioma: Español');
    // City search asks for names in Spanish.
    app.onQueryChange('Lon');
    await new Promise((r) => setTimeout(r, 300));
    const search = http.expectOne((r) => r.url.includes('geocoding'));
    expect(search.request.params.get('language')).toBe('es');
    search.flush({ results: [{ name: 'Londres', admin1: 'Inglaterra', country: 'Reino Unido', country_code: 'GB', latitude: 51.5, longitude: -0.13 }] });
    expect(app.suggestions).toEqual([{ name: 'Londres', subtitle: 'Inglaterra, Reino Unido', lat: 51.5, lon: -0.13, country: 'GB' }]);

    await app.setLanguage('en');
    fixture.detectChanges();
    expect(el().textContent).toContain('Light rain');
    expect(el().textContent).toContain('Feels like');
  });

  it('names the page in the tab, and shows the temperature while the tab is in the background', () => {
    create();
    fixture.detectChanges();
    expect(document.title).toBe('What Is My Weather · Live weather with an animated sky');
    loadToronto(3, 0);
    expect(document.title).toBe('Toronto weather: hourly and 7-day forecast · What Is My Weather');
    const hidden = spyOn(app, 'tabHidden').and.returnValue(true);
    app.onVisibilityChange();
    expect(document.title).toBe('0° Toronto · What Is My Weather');
    app.setUnits('imperial');
    expect(document.title).toBe('33° Toronto · What Is My Weather');
    hidden.and.returnValue(false);
    app.onVisibilityChange();
    expect(document.title).toBe('Toronto weather: hourly and 7-day forecast · What Is My Weather');
  });

  describe('page addresses', () => {
    const GEO_GET = 'https://geocoding-api.open-meteo.com/v1/get';
    const loc = () => TestBed.inject(Location) as SpyLocation;
    const head = (selector: string, attr: string) => document.head.querySelector(selector)?.getAttribute(attr) ?? null;
    /** Answers the forecast and air quality requests for whatever is loading. */
    function answer(): string | null {
      const req = forecastReq();
      req.flush(makeForecast());
      airReq().flush(makeAirQuality());
      fixture.detectChanges();
      return req.request.params.get('latitude');
    }

    beforeEach(() => document.head.querySelectorAll('meta[name="robots"], link[rel="canonical"]').forEach((n) => n.remove()));

    it('opens the city a page address names, rather than the last one, and describes it for search engines', () => {
      localStorage.setItem('wa.recents', JSON.stringify([TORONTO]));
      loc().go('/weather/tokyo');
      create();
      expect(document.title).toBe('Tokyo weather: hourly and 7-day forecast · What Is My Weather');
      expect(answer()).toBe('35.6895');
      expect(app.selectedPlace?.name).toBe('Tokyo');
      expect(loc().path()).toBe('/weather/tokyo');
      expect(head('link[rel="canonical"]', 'href')).toBe('https://weather-animated.vercel.app/weather/tokyo');
      expect(head('meta[property="og:url"]', 'content')).toBe('https://weather-animated.vercel.app/weather/tokyo');
      expect(head('meta[name="description"]', 'content')).toContain('Live weather for Tokyo, Japan:');
      expect(head('meta[name="robots"]', 'content')).toBeNull();
    });

    it('puts the city you pick in the address bar, and the back button goes back to the one before', () => {
      create();
      fixture.detectChanges();
      loadToronto(3, 1);
      expect(loc().path()).toBe('/weather/toronto');
      app.choose(TOKYO);
      answer();
      expect(loc().path()).toBe('/weather/tokyo');
      loc().back();
      expect(answer()).toBe('43.6533');
      expect(app.selectedPlace?.name).toBe('Toronto');
      expect(loc().path()).toBe('/weather/toronto');
    });

    it('goes back to the welcome screen from the first city picked', () => {
      create();
      fixture.detectChanges();
      loadToronto(3, 1);
      loc().back();
      fixture.detectChanges();
      expect(app.forecast).toBeUndefined();
      expect(el().querySelector('h1')?.textContent).toContain('The weather, brought to life');
      expect(head('link[rel="canonical"]', 'href')).toBe('https://weather-animated.vercel.app/');
    });

    it('gives the last city its address when the home page reopens it', () => {
      localStorage.setItem('wa.recents', JSON.stringify([TORONTO]));
      create();
      answer();
      expect(loc().path()).toBe('/weather/toronto');
    });

    it('looks up a place that isn’t on the list of cities by its ID', () => {
      loc().go('/weather/guelph-5967629');
      create();
      const geo = http.expectOne((r) => r.url === GEO_GET);
      expect(geo.request.params.get('id')).toBe('5967629');
      geo.flush({ id: 5967629, name: 'Guelph', admin1: 'Ontario', country: 'Canada', country_code: 'CA', latitude: 43.55, longitude: -80.25 });
      expect(answer()).toBe('43.55');
      expect(app.selectedPlace?.name).toBe('Guelph');
      // The address is tidied to the place's full name.
      expect(loc().path()).toBe('/weather/guelph-ontario-canada-5967629');
      expect(head('link[rel="canonical"]', 'href')).toBe('https://weather-animated.vercel.app/weather/guelph-ontario-canada-5967629');
    });

    it('says so when an address names no place, and keeps that page out of search results', () => {
      loc().go('/weather/nowhere');
      create();
      fixture.detectChanges();
      expect(el().querySelector('[role="alert"]')?.textContent).toContain('We couldn’t find that place');
      expect(head('meta[name="robots"]', 'content')).toBe('noindex');
      expect(head('link[rel="canonical"]', 'href')).toBeNull();
      // Picking a city puts it right.
      loadToronto(3, 1);
      expect(head('meta[name="robots"]', 'content')).toBeNull();
    });

    it('says so for an ID that matches no place', () => {
      loc().go('/weather/somewhere-999999999');
      create();
      http.expectOne((r) => r.url === GEO_GET).flush({ reason: 'Location ID not found.', error: true }, { status: 400, statusText: 'Bad Request' });
      fixture.detectChanges();
      expect(el().querySelector('[role="alert"]')?.textContent).toContain('We couldn’t find that place');
    });

    it('sends any other address to the home page', () => {
      loc().go('/somewhere/else');
      create();
      fixture.detectChanges();
      expect(loc().path()).toBe('/');
      expect(el().querySelector('h1')?.textContent).toContain('The weather, brought to life');
    });

    it('links to nearby cities’ pages, and opens them without reloading', () => {
      create();
      loadToronto(3, 1);
      const nav = el().querySelector('nav[aria-labelledby="city-links-title"]')!;
      expect(nav.querySelector('h2')?.textContent).toContain('Weather nearby');
      const links = Array.from(nav.querySelectorAll('a'));
      expect(links.length).toBe(12);
      expect(links[0].getAttribute('href')).toBe('/weather/mississauga');
      spyOn(window, 'scrollTo');
      const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
      links[0].dispatchEvent(click);
      expect(click.defaultPrevented).toBeTrue();
      answer();
      expect(app.selectedPlace?.name).toBe('Mississauga');
      expect(loc().path()).toBe('/weather/mississauga');
      // A click that opens a new tab is left to the browser (this listener runs after the app's, then
      // stops the test page itself from following the link).
      let leftToBrowser = false;
      links[1].addEventListener('click', (e) => ((leftToBrowser = !e.defaultPrevented), e.preventDefault()), { once: true });
      links[1].dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, metaKey: true }));
      expect(leftToBrowser).toBeTrue();
      http.expectNone((r) => r.url === FORECAST_URL && r.params.has('daily'));
    });

    it('links the welcome screen’s quick picks and well-known cities to their pages', () => {
      create();
      fixture.detectChanges();
      const picks = Array.from(el().querySelectorAll<HTMLAnchorElement>('main a')).map((a) => a.getAttribute('href'));
      expect(picks).toContain('/weather/toronto');
      expect(picks).toContain('/weather/reykjavik');
      const nav = el().querySelector('nav[aria-labelledby="city-links-title"]')!;
      expect(nav.querySelector('h2')?.textContent).toContain('Weather around the world');
      expect(nav.querySelectorAll('a').length).toBe(12);
    });
  });

  describe('share', () => {
    /**
     * Stands in for the browser's share sheet. Chrome has one on Mac and Windows but not
     * on Linux (where GitHub runs these tests), so the tests bring their own either way.
     */
    function fakeShareSheet(canShare: boolean, share: (d: ShareData) => Promise<void>) {
      const calls = { canShare: 0, shared: [] as ShareData[] };
      Object.defineProperty(navigator, 'canShare', {
        configurable: true,
        value: () => (calls.canShare++, canShare),
      });
      Object.defineProperty(navigator, 'share', {
        configurable: true,
        value: (d: ShareData) => (calls.shared.push(d), share(d)),
      });
      return calls;
    }

    afterEach(() => {
      // Back to the browser's own (or none).
      delete (navigator as unknown as Record<string, unknown>)['canShare'];
      delete (navigator as unknown as Record<string, unknown>)['share'];
    });

    function watchDownloads() {
      const clicks: string[] = [];
      spyOn(HTMLAnchorElement.prototype, 'click').and.callFake(function (this: HTMLAnchorElement) {
        clicks.push(this.download);
      });
      return clicks;
    }

    it('saves the picture where there’s no share sheet', async () => {
      create();
      loadToronto(0, 1);
      const calls = fakeShareSheet(false, () => Promise.resolve());
      const clicks = watchDownloads();
      await app.shareWeather();
      fixture.detectChanges();
      expect(calls.canShare).toBe(1);
      expect(calls.shared).toEqual([]);
      expect(clicks).toEqual(['weather-toronto.png']);
      expect(el().textContent).toContain('Picture saved');
    });

    it('opens the share sheet with the picture where there is one', async () => {
      create();
      loadToronto(0, 1);
      const calls = fakeShareSheet(true, () => Promise.resolve());
      const clicks = watchDownloads();
      await app.shareWeather();
      fixture.detectChanges();
      expect(calls.shared.length).toBe(1);
      const sent = calls.shared[0];
      expect(sent.files!.map((f) => f.name)).toEqual(['weather-toronto.png']);
      expect(sent.url).toBe('https://weather-animated.vercel.app/weather/toronto');
      expect(sent.text).toContain('Toronto');
      expect(clicks).toEqual([]);
      expect(el().textContent).toContain('Shared');
    });

    it('does nothing more if you close the share sheet', async () => {
      create();
      loadToronto(0, 1);
      fakeShareSheet(true, () => Promise.reject(new DOMException('closed', 'AbortError')));
      const clicks = watchDownloads();
      await app.shareWeather();
      expect(clicks).toEqual([]);
    });
  });

  it('compares the city with another one', () => {
    create();
    loadToronto(3, 0);
    const card = () => el().querySelector('[aria-labelledby="compare-title"]')!;
    const tokyoChip = Array.from(card().querySelectorAll('button')).find((b) => b.textContent?.trim() === 'Tokyo')!;
    // The city on screen isn't offered.
    expect(Array.from(card().querySelectorAll('li button')).map((b) => b.textContent?.trim())).not.toContain('Toronto');
    tokyoChip.click();
    const req = http.expectOne((r) => r.url === FORECAST_URL && r.params.get('latitude') === '35.6895');
    const tokyo = makeForecast({ code: 0, tempC: 9, isDay: 1, time: '2026-12-20T12:45' });
    tokyo.utc_offset_seconds = 32_400;
    req.flush(tokyo);
    fixture.detectChanges();
    const text = card().textContent!;
    expect(text).toContain('Toronto');
    expect(text).toContain('Tokyo');
    expect(text).toContain('Clear sky');
    expect(text).toContain('12:45 PM (14 h ahead)');
    expect(card().querySelectorAll('table tbody tr').length).toBe(10);
    button('Compare another').click();
    fixture.detectChanges();
    expect(card().querySelector('table')).toBeNull();
  });

  it('has a sound mixer: volume and each sound on or off, remembered', () => {
    create();
    fixture.detectChanges();
    const setParts = spyOn(sound, 'setParts').and.callThrough();
    const setVolume = spyOn(sound, 'setVolume').and.callThrough();
    el().querySelector<HTMLButtonElement>('button[aria-label="Sound settings"]')!.click();
    fixture.detectChanges();
    const panel = el().querySelector('[role="dialog"][aria-label="Sound settings"]')!;
    expect(panel.textContent).toContain('Birds, crickets and owls');
    const switches = panel.querySelectorAll<HTMLInputElement>('input[role="switch"]');
    expect(switches.length).toBe(4);
    switches[3].click(); // Thunder off
    fixture.detectChanges();
    expect(setParts).toHaveBeenCalledWith({ rain: true, wind: true, wildlife: true, thunder: false });
    const volume = panel.querySelector<HTMLInputElement>('#sound-volume')!;
    volume.value = '40';
    volume.dispatchEvent(new Event('input'));
    expect(setVolume).toHaveBeenCalledWith(0.4);
    expect(JSON.parse(localStorage.getItem('wa.sound')!)).toEqual({
      volume: 0.4,
      parts: { rain: true, wind: true, wildlife: true, thunder: false },
    });
    // A click elsewhere closes it.
    document.body.click();
    fixture.detectChanges();
    expect(el().querySelector('[aria-label="Sound settings"][role="dialog"]')).toBeNull();
  });

  // ─── Full-screen sky ─────────────────────────────────────────────────────

  describe('full-screen sky', () => {
    it('shows just the sky, a big clock and the temperature, and Esc leaves it', () => {
      // Don't really take the test browser full screen.
      const full = spyOn(document.documentElement, 'requestFullscreen').and.returnValue(Promise.resolve());
      create();
      loadToronto(0, 0);
      el().querySelector<HTMLButtonElement>('button[aria-label="Full-screen sky"]')!.click();
      fixture.detectChanges();
      if (document.fullscreenEnabled) expect(full).toHaveBeenCalled();
      expect(app.ambient).toBeTrue();
      const dialog = el().querySelector('[role="dialog"][aria-label="Full-screen sky"]');
      expect(dialog).not.toBeNull();
      expect(dialog!.textContent).toContain('Toronto');
      expect(dialog!.textContent).toContain('Clear sky');
      expect(app.clockParts().time).toMatch(/^\d{1,2}:\d{2}$/);
      expect(['AM', 'PM']).toContain(app.clockParts().period);
      // The page underneath is hidden, so only the sky shows, with no scrollbar.
      expect(el().querySelector('div.invisible[aria-hidden="true"]')).not.toBeNull();
      expect(document.documentElement.style.overflow).toBe('hidden');

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      fixture.detectChanges();
      expect(app.ambient).toBeFalse();
      expect(el().querySelector('[role="dialog"]')).toBeNull();
      expect(document.documentElement.style.overflow).toBe('');
    });
  });

  // ─── Air quality ─────────────────────────────────────────────────────────

  describe('air quality', () => {
    const panel = () => el().querySelector('[aria-labelledby="air-title"]');

    it('shows the AQI, what it means and the pollutants', () => {
      create();
      loadToronto(3, 1);
      expect(panel()?.textContent).toContain('42');
      expect(panel()?.textContent).toContain('Good');
      expect(panel()?.textContent).toContain('PM2.5');
      expect(panel()?.textContent).toContain('54'); // ozone
      // No pollen forecast outside Europe.
      expect(panel()?.textContent).not.toContain('Pollen');
    });

    it('warns when the air gets worse later, and lists pollen where there is a forecast', () => {
      create();
      loadToronto(3, 1, {}, makeAirQuality({ aqi: 60, laterAqi: 120, pollen: true }));
      expect(panel()?.textContent).toContain('Moderate');
      expect(panel()?.textContent).toContain('Getting worse later: 120 (unhealthy for sensitive groups) around 4 PM.');
      expect(panel()?.textContent).toContain('Birch · Moderate');
      expect(panel()?.textContent).toContain('Grass · Low');
    });

    it('leaves the panel out when there is no air quality data, without breaking the page', () => {
      create();
      app.choose(TORONTO);
      // The air quality answer arriving first must wait for the forecast.
      airReq().flush('down', { status: 500, statusText: 'Error' });
      forecastReq().flush(makeForecast());
      fixture.detectChanges();
      expect(panel()).toBeNull();
      expect(el().querySelector('h1')?.textContent).toContain('Toronto');
    });
  });

  // ─── Saved cities ────────────────────────────────────────────────────────

  describe('saved cities', () => {
    const star = () => el().querySelector<HTMLButtonElement>('button[aria-label^="Save"], button[aria-label$="saved cities"][aria-pressed]')!;
    const chips = () => Array.from(el().querySelectorAll('nav[aria-label="Saved cities"] > div > button:first-child'));

    it('saves the city with the star and shows it in the row with its temperature', () => {
      create();
      loadToronto(3, 1);
      expect(star().getAttribute('aria-pressed')).toBe('false');
      star().click();
      fixture.detectChanges();

      expect(star().getAttribute('aria-pressed')).toBe('true');
      expect(JSON.parse(localStorage.getItem('wa.favorites')!)[0].name).toBe('Toronto');
      const row = el().querySelector('nav[aria-label="Saved cities"]')!;
      expect(row.textContent).toContain('Toronto');
      expect(row.textContent).toContain('0°');
      expect(row.querySelector('[aria-current="true"]')).not.toBeNull();

      star().click();
      fixture.detectChanges();
      expect(el().querySelector('nav[aria-label="Saved cities"]')).toBeNull();
    });

    it('loads every saved city’s weather in one request on the next visit, and switches when you tap one', () => {
      localStorage.setItem('wa.favorites', JSON.stringify([TORONTO, TOKYO]));
      create();
      const req: TestRequest = savedReq();
      expect(req.request.params.get('latitude')).toBe('43.7000,35.6900');
      expect(req.request.params.get('current')).toBe('temperature_2m,weather_code,is_day');
      req.flush([
        { current: { temperature_2m: -3.2, weather_code: 71, is_day: 0 } },
        { current: { temperature_2m: 8.6, weather_code: 0, is_day: 1 } },
      ]);
      fixture.detectChanges();

      const row = el().querySelector('nav[aria-label="Saved cities"]')!;
      expect(row.textContent).toContain('Toronto');
      expect(row.textContent).toContain('-3°');
      expect(row.textContent).toContain('Tokyo');
      expect(row.textContent).toContain('9°');
      expect(row.querySelector('img[src="icons/snow.svg"]')).not.toBeNull();

      (row.querySelectorAll('button')[2] as HTMLButtonElement).click(); // Tokyo's chip
      const forecast = forecastReq();
      expect(forecast.request.params.get('latitude')).toBe('35.69');
      forecast.flush(makeForecast());
      airReq().flush(makeAirQuality());
      expect(app.selectedPlace?.name).toBe('Tokyo');
    });

    it('removes a city from the row with its × button', () => {
      localStorage.setItem('wa.favorites', JSON.stringify([TORONTO, TOKYO]));
      create();
      savedReq().flush([
        { current: { temperature_2m: 1, weather_code: 3, is_day: 1 } },
        { current: { temperature_2m: 2, weather_code: 3, is_day: 1 } },
      ]);
      fixture.detectChanges();
      el().querySelector<HTMLButtonElement>('button[aria-label="Remove Toronto from saved cities"]')!.click();
      fixture.detectChanges();
      const names = TestBed.inject(SettingsService).favorites().map((p) => p.name);
      expect(names).toEqual(['Tokyo']);
      expect(chips().length).toBe(1);
    });

    it('doesn’t offer to save “My location”', () => {
      create();
      app.choose({ name: 'My location', subtitle: '', lat: 1, lon: 2 });
      forecastReq().flush(makeForecast());
      airReq().flush(makeAirQuality());
      fixture.detectChanges();
      expect(app.canSave()).toBeFalse();
      expect(el().querySelector('button[aria-label^="Save"]')).toBeNull();
    });
  });

  // ─── Sound ───────────────────────────────────────────────────────────────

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
