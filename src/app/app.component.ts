import { CommonModule } from '@angular/common';
import { Component, OnDestroy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subject, debounceTime, distinctUntilChanged, of, switchMap, takeUntil } from 'rxjs';

import { WeatherService } from './core/weather.service';
import { DayForecast, ForecastResponse, Suggestion } from './core/weather.models';
import { buildDays, weatherLabel } from './core/weather-theme-util';
import { AmbientSoundService } from './scene/ambient-sound.service';
import { DEFAULT_SCENE, sceneParamsFrom } from './scene/scene-params';
import { SceneParams } from './scene/scene-types';
import { WeatherSceneComponent } from './scene/weather-scene.component';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, FormsModule, WeatherSceneComponent],
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
})
export class AppComponent implements OnDestroy {
  /** What the animated background and the ambient sound show and play. */
  scene: SceneParams = DEFAULT_SCENE;
  soundOn = false;
  days: DayForecast[] = [];
  cityQuery = '';
  suggestions: Suggestion[] = [];
  selectedPlace?: Suggestion;

  forecast?: ForecastResponse;
  loading = false;
  status = 'Search a city or use your location.';

  private destroy$ = new Subject<void>();
  private query$ = new Subject<string>();

  constructor(
    private weather: WeatherService,
    private sound: AmbientSoundService,
  ) {
    this.query$
      .pipe(
        debounceTime(250),
        distinctUntilChanged(),
        switchMap((raw) => {
          const q = raw.trim();
          return q.length >= 2 ? this.weather.searchCity(q) : of<Suggestion[]>([]);
        }),
        takeUntil(this.destroy$)
      )
      .subscribe((list) => (this.suggestions = list));
  }

  onQueryChange(v: string) {
    this.cityQuery = v;
    this.query$.next(v);
  }

  useSuggestion(s: Suggestion) {
    this.selectedPlace = s;
    this.cityQuery = `${s.name}${s.subtitle ? ', ' + s.subtitle : ''}`;
    this.suggestions = [];
    this.loadWeather(s.lat, s.lon);
  }

  /** Sound has to start from a click: browsers block audio until the person interacts. */
  async toggleSound() {
    if (this.sound.enabled) {
      this.sound.disable();
      this.soundOn = false;
      return;
    }
    try {
      await this.sound.enable();
      this.soundOn = true;
    } catch {
      this.status = 'Sound isn’t available in this browser.';
    }
  }

  useMyLocation() {
    if (!navigator.geolocation) {
      this.status = 'Geolocation is not supported in this browser.';
      return;
    }

    this.loading = true;
    this.status = 'Getting your location...';

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lon = pos.coords.longitude;
        this.selectedPlace = { name: 'My Location', subtitle: '', lat, lon };
        this.cityQuery = '';
        this.suggestions = [];
        this.loadWeather(lat, lon);
      },
      (err) => {
        this.loading = false;
        this.status =
          err.code === err.PERMISSION_DENIED
            ? 'Location permission denied. Search for a city instead.'
            : 'Could not get location. Try city search.';
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  private loadWeather(lat: number, lon: number) {
    this.loading = true;
    this.status = 'Loading weather...';

    this.weather
      .getForecast(lat, lon)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (data) => {
          this.forecast = data;
          this.days = buildDays(data.daily);
          this.scene = sceneParamsFrom(data);
          this.sound.setScene(this.scene);
          this.status = `Showing weather${this.selectedPlace?.name ? ` for ${this.selectedPlace.name}` : ''}.`;
          this.loading = false;
        },
        error: () => {
          this.loading = false;
          this.status = 'Failed to load weather. Try again.';
        },
      });
  }

  label() {
    return this.forecast ? weatherLabel(this.forecast.current.weather_code) : '';
  }
  temp() {
    return this.forecast ? `${Math.round(this.forecast.current.temperature_2m)}°C` : '';
  }
  wind() {
    return this.forecast ? `${Math.round(this.forecast.current.wind_speed_10m)} km/h` : '';
  }
  feelsLike() {
    return this.forecast ? `${Math.round(this.forecast.current.apparent_temperature)}°C` : '';
  }

  ngOnDestroy() {
    this.destroy$.next();
    this.destroy$.complete();
    if (this.sound.enabled) this.sound.disable();
  }
}
