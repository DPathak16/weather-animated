import { DecimalPipe } from '@angular/common';
import { Component, OnDestroy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subject, catchError, debounceTime, distinctUntilChanged, interval, of, switchMap, takeUntil } from 'rxjs';

import { Insight, Sparkline, SunInfo, precipInsight, sparkline, sunInfo, tempColor } from './core/insights';
import { SettingsService } from './core/settings.service';
import {
  Units,
  compassPoint,
  feelsLikeNote,
  formatDistance,
  formatSpeed,
  formatTemp,
  humidityFeel,
  toUnitTemp,
  uvLevel,
} from './core/units';
import { WeatherService } from './core/weather.service';
import { DayForecast, ForecastResponse, HourForecast, Suggestion } from './core/weather.models';
import { buildDays, buildHours, clockTime, currentHourIndex, weatherIcon, weatherLabel } from './core/weather-theme-util';
import { AmbientSoundService } from './scene/ambient-sound.service';
import { DEFAULT_SCENE, sceneParamsFrom } from './scene/scene-params';
import { SceneParams } from './scene/scene-types';
import { WeatherSceneComponent } from './scene/weather-scene.component';

/** Width of one column in the hourly strip, in px; the temperature curve lines up with it. */
export const HOUR_COL = 68;

/** Quick picks shown before anything has been searched. */
export const POPULAR_PLACES: Suggestion[] = [
  { name: 'Toronto', subtitle: 'Ontario, Canada', lat: 43.70011, lon: -79.4163 },
  { name: 'London', subtitle: 'England, United Kingdom', lat: 51.50853, lon: -0.12574 },
  { name: 'Tokyo', subtitle: 'Japan', lat: 35.6895, lon: 139.69171 },
  { name: 'New York', subtitle: 'New York, United States', lat: 40.71427, lon: -74.00597 },
  { name: 'Reykjavík', subtitle: 'Iceland', lat: 64.13548, lon: -21.89541 },
  { name: 'Mumbai', subtitle: 'Maharashtra, India', lat: 19.07283, lon: 72.88261 },
];

const REFRESH_MS = 15 * 60_000;

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [DecimalPipe, FormsModule, WeatherSceneComponent],
  templateUrl: './app.component.html',
})
export class AppComponent implements OnDestroy {
  readonly hourCol = HOUR_COL;
  readonly popular = POPULAR_PLACES;

  /** What the animated background and the ambient sound show and play. */
  scene: SceneParams = DEFAULT_SCENE;
  soundOn = false;

  forecast?: ForecastResponse;
  /**
   * The forecast on screen, as a one-item list. A new place gets a new id, so the page is rebuilt and
   * its entrance animations play again; the quarter-hourly refresh keeps the id and updates in place.
   */
  view: { id: number; forecast: ForecastResponse }[] = [];
  private viewId = 0;
  selectedPlace?: Suggestion;
  days: DayForecast[] = [];
  hours: HourForecast[] = [];
  spark?: Sparkline;
  insight?: Insight;
  sun: SunInfo | null = null;
  /** The coldest low and warmest high of the week, for the temperature bars. */
  weekMin = 0;
  weekMax = 0;

  cityQuery = '';
  suggestions: Suggestion[] = [];
  searchFocused = false;
  activeIndex = -1;

  loading = false;
  error = '';
  /** Read out by screen readers when it changes. */
  status = 'Search for a city or use your location.';
  /** Ticks every 30 s so the local clock stays current. */
  now = Date.now();

  private destroy$ = new Subject<void>();
  private query$ = new Subject<string>();
  private request$ = new Subject<void>();

  constructor(
    private weather: WeatherService,
    private sound: AmbientSoundService,
    readonly settings: SettingsService,
  ) {
    this.query$
      .pipe(
        debounceTime(250),
        distinctUntilChanged(),
        switchMap((raw) => {
          const q = raw.trim();
          return q.length >= 2 ? this.weather.searchCity(q).pipe(catchError(() => of<Suggestion[]>([]))) : of([]);
        }),
        takeUntil(this.destroy$),
      )
      .subscribe((list) => {
        this.suggestions = list;
        this.activeIndex = list.length ? 0 : -1;
      });

    interval(30_000)
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => (this.now = Date.now()));

    // Keep the forecast fresh while the page stays open.
    interval(REFRESH_MS)
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => {
        if (this.selectedPlace && !this.loading) this.loadWeather(this.selectedPlace, true);
      });

    // Pick up where the last visit left off.
    const last = this.settings.recents()[0];
    if (last) this.choose(last);
  }

  // ─── Search ────────────────────────────────────────────────────────────────

  onQueryChange(v: string) {
    this.cityQuery = v;
    this.activeIndex = -1;
    this.query$.next(v);
  }

  /** Suggestions while typing; recent or popular places when the box is empty. */
  listItems(): Suggestion[] {
    if (this.cityQuery.trim().length >= 2) return this.suggestions;
    return this.settings.recents().length ? this.settings.recents() : this.popular;
  }

  showingRecents(): boolean {
    return this.cityQuery.trim().length < 2 && this.settings.recents().length > 0;
  }

  listHeading(): string {
    if (this.cityQuery.trim().length >= 2) return '';
    return this.showingRecents() ? 'Recent' : 'Popular';
  }

  dropdownOpen(): boolean {
    return this.searchFocused && this.listItems().length > 0;
  }

  onSearchKey(e: KeyboardEvent) {
    const items = this.listItems();
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!items.length) return;
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      this.activeIndex = (this.activeIndex + step + items.length) % items.length;
    } else if (e.key === 'Enter') {
      const pick = items[this.activeIndex] ?? (this.cityQuery.trim().length >= 2 ? items[0] : undefined);
      if (pick) {
        e.preventDefault();
        this.choose(pick);
        (e.target as HTMLElement).blur();
      }
    } else if (e.key === 'Escape') {
      (e.target as HTMLElement).blur();
    }
  }

  choose(place: Suggestion) {
    this.cityQuery = '';
    this.suggestions = [];
    this.activeIndex = -1;
    this.searchFocused = false;
    this.loadWeather(place);
  }

  /** Kept for callers that pick a suggestion directly. */
  useSuggestion(s: Suggestion) {
    this.choose(s);
  }

  removeRecent(place: Suggestion, e: Event) {
    e.stopPropagation();
    this.settings.removeRecent(place);
    this.activeIndex = -1;
  }

  useMyLocation() {
    if (!navigator.geolocation) {
      this.error = 'Your browser can’t share your location. Search for a city instead.';
      return;
    }
    this.loading = true;
    this.error = '';
    this.status = 'Finding your location…';
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        this.loadWeather({ name: 'My location', subtitle: '', lat: pos.coords.latitude, lon: pos.coords.longitude }),
      (err) => {
        this.loading = false;
        this.error =
          err.code === err.PERMISSION_DENIED
            ? 'Location access was blocked. Search for a city instead.'
            : 'Couldn’t find your location. Search for a city instead.';
        this.status = this.error;
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 10 * 60_000 },
    );
  }

  // ─── Settings ──────────────────────────────────────────────────────────────

  get units(): Units {
    return this.settings.units();
  }

  setUnits(units: Units) {
    this.settings.setUnits(units);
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
      this.error = 'Sound isn’t available in this browser.';
    }
  }

  // ─── Loading ───────────────────────────────────────────────────────────────

  private loadWeather(place: Suggestion, quiet = false) {
    this.request$.next();
    this.loading = !quiet;
    this.error = '';
    if (!quiet) this.status = `Loading the weather for ${place.name}…`;

    this.weather
      .getForecast(place.lat, place.lon)
      .pipe(takeUntil(this.request$), takeUntil(this.destroy$))
      .subscribe({
        next: (data) => {
          this.selectedPlace = place;
          // "My location" isn't saved: it would be wrong the next time you're somewhere else.
          if (place.name !== 'My location') this.settings.addRecent(place);
          this.apply(data, quiet);
          this.status = `Showing the weather for ${place.name}: ${this.label()}, ${this.t(data.current.temperature_2m, true)}.`;
          this.loading = false;
        },
        error: () => {
          this.loading = false;
          if (!quiet) {
            this.error = 'Couldn’t load the weather. Check your connection and try again.';
            this.status = this.error;
          }
        },
      });
  }

  private apply(data: ForecastResponse, quiet = false) {
    this.forecast = data;
    this.view = [{ id: quiet ? this.viewId : ++this.viewId, forecast: data }];
    this.days = buildDays(data.daily);
    this.hours = buildHours(data);
    this.spark = sparkline(
      this.hours.map((h) => h.tempC),
      HOUR_COL,
      64,
    );
    this.insight = precipInsight(this.hours);
    this.sun = sunInfo(data.current.time, data.daily.sunrise?.[0], data.daily.sunset?.[0]);
    const lows = this.days.map((d) => d.loC).filter((v): v is number => v != null);
    const highs = this.days.map((d) => d.hiC).filter((v): v is number => v != null);
    this.weekMin = Math.min(...lows, data.current.temperature_2m);
    this.weekMax = Math.max(...highs, data.current.temperature_2m);
    this.scene = sceneParamsFrom(data);
    this.sound.setScene(this.scene);
  }

  // ─── Display helpers ───────────────────────────────────────────────────────

  t(celsius: number | null | undefined, withUnit = false): string {
    return formatTemp(celsius, this.units, withUnit);
  }

  speed(kmh: number): string {
    return formatSpeed(kmh, this.units);
  }

  today(): DayForecast | undefined {
    return this.days[0];
  }

  label(): string {
    return this.forecast ? weatherLabel(this.forecast.current.weather_code) : '';
  }

  heroIcon(): string {
    const c = this.forecast?.current;
    return c ? weatherIcon(c.weather_code, c.is_day !== 0) : weatherIcon(1);
  }

  placeName(): string {
    return this.selectedPlace?.name ?? '';
  }

  snowing(): boolean {
    return this.scene.theme === 'snow';
  }

  /** "Saturday, December 20" in the city's own time zone. */
  localDate(): string {
    return this.inZone({ weekday: 'long', month: 'long', day: 'numeric' });
  }

  /** "3:42 PM" in the city's own time zone. */
  localTime(): string {
    return this.inZone({ hour: 'numeric', minute: '2-digit' });
  }

  private inZone(options: Intl.DateTimeFormatOptions): string {
    const zone = this.forecast?.timezone;
    try {
      return new Date(this.now).toLocaleString('en-US', { ...options, timeZone: zone });
    } catch {
      return new Date(this.now).toLocaleString('en-US', options);
    }
  }

  /** How tomorrow's high compares with today's, in the units shown. */
  tomorrowNote(): string {
    const [today, tomorrow] = this.days;
    if (today?.hiC == null || tomorrow?.hiC == null) return '';
    const diff = Math.round(toUnitTemp(tomorrow.hiC, this.units) - toUnitTemp(today.hiC, this.units));
    if (Math.abs(diff) < 2) return 'Tomorrow will be about the same.';
    return `Tomorrow will be ${Math.abs(diff)}° ${diff > 0 ? 'warmer' : 'colder'}.`;
  }

  // 7-day temperature bars.
  private pct(celsius: number): number {
    const span = this.weekMax - this.weekMin || 1;
    return ((celsius - this.weekMin) / span) * 100;
  }
  barLeft(d: DayForecast): number {
    return d.loC == null ? 0 : this.pct(d.loC);
  }
  barWidth(d: DayForecast): number {
    return d.loC == null || d.hiC == null ? 0 : Math.max(4, this.pct(d.hiC) - this.pct(d.loC));
  }
  barGradient(d: DayForecast): string {
    if (d.loC == null || d.hiC == null) return 'transparent';
    return `linear-gradient(90deg, ${tempColor(d.loC)}, ${tempColor(d.hiC)})`;
  }
  nowMarker(): number {
    return this.forecast ? this.pct(this.forecast.current.temperature_2m) : 0;
  }

  // Detail tiles.
  humidityNote(): string {
    return this.forecast ? humidityFeel(this.forecast.current.relative_humidity_2m) : '';
  }
  feelsNote(): string {
    const c = this.forecast?.current;
    return c ? feelsLikeNote(c.temperature_2m, c.apparent_temperature) : '';
  }
  windFrom(): string {
    return this.forecast ? compassPoint(this.forecast.current.wind_direction_10m) : '';
  }
  uvNow(): number {
    const f = this.forecast;
    if (!f) return 0;
    return f.hourly.uv_index[currentHourIndex(f)] ?? 0;
  }
  uvMax(): number {
    return this.forecast?.daily.uv_index_max?.[0] ?? 0;
  }
  uvLabel(): string {
    return uvLevel(this.uvNow()).label;
  }
  uvAdvice(): string {
    return uvLevel(Math.max(this.uvNow(), this.uvMax())).advice;
  }
  visibility(): string {
    const f = this.forecast;
    if (!f) return '–';
    return formatDistance(f.hourly.visibility[currentHourIndex(f)], this.units);
  }
  visibilityNote(): string {
    const f = this.forecast;
    const m = f ? f.hourly.visibility[currentHourIndex(f)] : null;
    if (m == null) return '';
    if (m < 1000) return 'Fog or heavy precipitation.';
    if (m < 5000) return 'Hazy; take care on the roads.';
    if (m < 10000) return 'Fairly clear.';
    return 'Perfectly clear view.';
  }
  pressureNote(): string {
    const p = this.forecast?.current.surface_pressure;
    if (p == null) return '';
    // Surface pressure drops with altitude; the note only makes sense near sea level.
    if (p < 950) return 'Surface pressure (high ground).';
    if (p < 1000) return 'Low: unsettled weather.';
    if (p > 1025) return 'High: settled weather.';
    return 'Around average.';
  }
  sunrise(): string {
    return clockTime(this.forecast?.daily.sunrise?.[0]);
  }
  sunset(): string {
    return clockTime(this.forecast?.daily.sunset?.[0]);
  }
  /** Where the sun sits on the sunrise-to-sunset arc in the sun panel (a 200 × 90 SVG). */
  sunPoint(): { x: number; y: number } | null {
    const p = this.sun?.progress;
    if (p == null) return null;
    const angle = Math.PI * (1 - p);
    return { x: 100 + Math.cos(angle) * 80, y: 86 - Math.sin(angle) * 72 };
  }

  ngOnDestroy() {
    this.destroy$.next();
    this.destroy$.complete();
    if (this.sound.enabled) this.sound.disable();
  }
}
