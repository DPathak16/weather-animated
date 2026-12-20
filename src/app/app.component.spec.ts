import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AppComponent } from './app.component';
import { ForecastResponse } from './core/weather.models';

const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';

function forecast(weatherCode: number, isDay: number): ForecastResponse {
  return {
    timezone: 'America/Toronto',
    current: {
      time: '2026-12-19T22:45',
      temperature_2m: 0.4,
      apparent_temperature: -4.6,
      wind_speed_10m: 19.8,
      weather_code: weatherCode,
      is_day: isDay,
    },
    daily: {
      time: ['2026-12-19', '2026-12-20', '2026-12-21'],
      temperature_2m_max: [1.2, 6.6, 4.1],
      temperature_2m_min: [-4.3, 0.8, -0.2],
      weather_code: [3, 61, 0],
    },
  };
}

describe('AppComponent', () => {
  let fixture: ComponentFixture<AppComponent>;
  let app: AppComponent;
  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    fixture = TestBed.createComponent(AppComponent);
    app = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function loadToronto(weatherCode: number, isDay: number) {
    app.useSuggestion({ name: 'Toronto', subtitle: 'Ontario, Canada', lat: 43.7, lon: -79.4 });
    const req = http.expectOne((r) => r.url === FORECAST_URL);
    expect(req.request.params.get('current')).toContain('is_day');
    req.flush(forecast(weatherCode, isDay));
    fixture.detectChanges();
  }

  it('renders the app heading', () => {
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('h1')?.textContent).toContain('What Is My Weather');
  });

  it('shows the moon-and-stars scene on a clear night', () => {
    loadToronto(0, 0);
    expect(app.theme).toBe('night');
    expect(app.hostClass).toBe('theme-night is-night');
  });

  it('keeps the rain scene at night, marked as night', () => {
    loadToronto(63, 0);
    const el = fixture.nativeElement as HTMLElement;
    expect(app.theme).toBe('rain');
    expect(app.hostClass).toBe('theme-rain is-night');
    expect(el.querySelector('.scene.rain')).not.toBeNull();
  });

  it('uses the daytime scene during the day', () => {
    loadToronto(0, 1);
    expect(app.hostClass).toBe('theme-clear');
  });

  it('renders a forecast card per day with weekday, condition and temperatures', () => {
    loadToronto(3, 1);
    const cards = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.day'));
    expect(cards.length).toBe(3);
    expect(cards[0].querySelector('.day-name')?.textContent).toBe('Today');
    expect(cards[1].querySelector('.day-name')?.textContent).toBe('Sun');
    expect(cards[1].querySelector('.date')?.textContent).toBe('Dec 20');
    expect(cards[1].querySelector('.day-cond')?.textContent).toBe('Light rain');
    expect(cards[1].querySelector('.day-temps')?.textContent).toContain('H: 7°');
    expect(cards[1].querySelector('.day-temps')?.textContent).toContain('L: 1°');
  });
});
