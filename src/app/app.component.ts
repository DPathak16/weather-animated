import { DecimalPipe } from '@angular/common';
import { Component, ElementRef, OnDestroy, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subject, catchError, debounceTime, distinctUntilChanged, interval, of, switchMap, takeUntil } from 'rxjs';

import { AirView, buildAirView } from './core/air-quality';
import { Insight, Sparkline, SunInfo, precipInsight, sparkline, sunInfo, tempColor } from './core/insights';
import { SettingsService, samePlace } from './core/settings.service';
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
import { BriefWeather, DayForecast, ForecastResponse, HourForecast, Suggestion } from './core/weather.models';
import { moonAt } from './core/moon';
import { buildDays, buildHours, clockTime, currentHourIndex, weatherIcon, weatherLabel } from './core/weather-theme-util';
import { AmbientSoundService } from './scene/ambient-sound.service';
import { DEFAULT_SCENE, sceneParamsFrom, timelapseScene, timelapseTime } from './scene/scene-params';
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
/** How long the time-lapse stays on each hour. */
/** Playing the day: how long each hour takes, and how often the sky moves on. */
export const PLAY_MS_PER_HOUR = 1200;
export const PLAY_FRAME_MS = 1000 / 30;

const placeKey = (p: Suggestion) => `${p.lat.toFixed(2)},${p.lon.toFixed(2)}`;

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
  /** Where the 24-hour strip starts in the hourly arrays. */
  private hourStart = 0;

  /** The hour the sky is showing in the time-lapse (index into `hours`), or null for now. */
  /**
   * Where the time-lapse is, in hours along the strip: null for now, 1 for the next hour's column,
   * and anything in between while the slider glides.
   */
  previewPos: number | null = null;
  playing = false;
  private stopPlay$ = new Subject<void>();
  @ViewChild('hourStrip') private hourStrip?: ElementRef<HTMLElement>;

  /** The air quality panel; null when there's no air quality data for the place. */
  airView: AirView | null = null;
  /** Current weather for each saved city, by place key. */
  favWeather = new Map<string, BriefWeather>();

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
        this.refreshFavorites();
      });

    // Pick up where the last visit left off.
    const last = this.settings.recents()[0];
    if (last) this.choose(last);
    this.refreshFavorites();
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

    // Air quality loads alongside the forecast; whichever arrives first waits for the other, so
    // the panel never shows one city's air next to another city's forecast.
    let forecastShown = false;
    let pendingAir: AirView | null | undefined;
    this.weather
      .getAirQuality(place.lat, place.lon)
      .pipe(catchError(() => of(null)), takeUntil(this.request$), takeUntil(this.destroy$))
      .subscribe((aq) => {
        const view = aq ? buildAirView(aq) : null;
        if (forecastShown) this.airView = view;
        else pendingAir = view;
      });

    this.weather
      .getForecast(place.lat, place.lon)
      .pipe(takeUntil(this.request$), takeUntil(this.destroy$))
      .subscribe({
        next: (data) => {
          this.selectedPlace = place;
          // "My location" isn't saved: it would be wrong the next time you're somewhere else.
          if (place.name !== 'My location') this.settings.addRecent(place);
          forecastShown = true;
          if (pendingAir !== undefined) this.airView = pendingAir;
          else if (!quiet) this.airView = null;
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
    this.hourStart = currentHourIndex(data);
    if (this.selectedPlace) this.favWeather.set(placeKey(this.selectedPlace), this.briefFrom(data));

    // A refresh keeps the time-lapse where it is; a new place starts back at now.
    if (!quiet) this.stopPlaying();
    if (quiet && this.previewPos != null) {
      this.previewPos = Math.min(this.previewPos, this.hours.length - 1);
      this.scene = timelapseScene(data, this.hourStart, this.previewPos);
    } else {
      this.previewPos = null;
      this.scene = sceneParamsFrom(data);
    }
    this.sound.setScene(this.scene);
  }

  private briefFrom(data: ForecastResponse): BriefWeather {
    const c = data.current;
    return { tempC: c.temperature_2m, code: c.weather_code, isDay: c.is_day !== 0 };
  }

  // ─── Sky time-lapse ────────────────────────────────────────────────────────

  /** The column nearest the time-lapse: highlighted in the strip. Null for now. */
  get previewIndex(): number | null {
    return this.previewPos == null ? null : Math.round(this.previewPos);
  }

  /**
   * Shows the sky `pos` hours along the strip (0 is now; in between hours it glides). The strip
   * scrolls smoothly to a tapped hour, or follows along exactly while dragging and playing.
   */
  previewAt(pos: number, scroll: 'smooth' | 'follow' = 'smooth') {
    if (!this.forecast || !this.hours.length) return;
    const p = Math.max(0, Math.min(pos, this.hours.length - 1));
    this.previewPos = p > 0 ? p : null;
    this.scene = timelapseScene(this.forecast, this.hourStart, p);
    this.sound.setScene(this.scene);
    this.scrollToPosition(p, scroll === 'smooth');
  }

  onSlider(e: Event) {
    this.stopPlaying();
    this.previewAt(Number((e.target as HTMLInputElement).value), 'follow');
  }

  /** Arrow keys on the slider step a whole hour at a time; Page Up and Down three hours. */
  onSliderKey(e: KeyboardEvent) {
    const pos = this.previewPos ?? 0;
    const last = this.hours.length - 1;
    const next: Record<string, number> = {
      ArrowRight: Math.floor(pos + 1e-6) + 1,
      ArrowUp: Math.floor(pos + 1e-6) + 1,
      ArrowLeft: Math.ceil(pos - 1e-6) - 1,
      ArrowDown: Math.ceil(pos - 1e-6) - 1,
      PageUp: Math.round(pos) + 3,
      PageDown: Math.round(pos) - 3,
      Home: 0,
      End: last,
    };
    if (!(e.key in next)) return;
    e.preventDefault();
    this.stopPlaying();
    this.previewAt(next[e.key]);
  }

  /** Picks an hour by clicking its column. */
  pickHour(index: number) {
    this.stopPlaying();
    this.previewAt(index);
  }

  backToNow() {
    this.stopPlaying();
    this.previewAt(0);
  }

  /** Plays through the next 24 hours, gliding smoothly (an hour every 1.2 s), and stops at the end. */
  togglePlay() {
    if (this.playing) {
      this.stopPlaying();
      return;
    }
    if (!this.hours.length) return;
    const last = this.hours.length - 1;
    if ((this.previewPos ?? 0) >= last) this.previewAt(0);
    this.playing = true;
    const step = PLAY_FRAME_MS / PLAY_MS_PER_HOUR;
    interval(PLAY_FRAME_MS)
      .pipe(takeUntil(this.stopPlay$), takeUntil(this.destroy$))
      .subscribe(() => {
        const next = Math.min((this.previewPos ?? 0) + step, last);
        this.previewAt(next, 'follow');
        if (next >= last) this.stopPlaying();
      });
  }

  private stopPlaying() {
    if (!this.playing) return;
    this.playing = false;
    this.stopPlay$.next();
  }

  /** The hour nearest the time-lapse, for its icon. Null for now. */
  previewHour(): HourForecast | null {
    const i = this.previewIndex;
    return i == null ? null : (this.hours[i] ?? null);
  }

  /** The time the sky is showing: "Now", "7 PM", or between hours "7:40 PM" (to 5 minutes). */
  previewTime(): string {
    if (this.previewPos == null || !this.forecast) return 'Now';
    const time = timelapseTime(this.forecast, this.hourStart, this.previewPos);
    const [hh, mm] = time.slice(11, 16).split(':').map(Number);
    let minutes = Math.round((hh * 60 + mm) / 5) * 5;
    minutes %= 24 * 60;
    const hour = Math.floor(minutes / 60);
    const min = minutes % 60;
    const h12 = hour % 12 || 12;
    const ampm = hour < 12 ? 'AM' : 'PM';
    return min ? `${h12}:${String(min).padStart(2, '0')} ${ampm}` : `${h12} ${ampm}`;
  }

  /** Which column is highlighted: the one nearest the time-lapse, or "Now". */
  isShownHour(i: number): boolean {
    return (this.previewIndex ?? 0) === i;
  }

  sliderFill(): number {
    return this.hours.length > 1 ? ((this.previewPos ?? 0) / (this.hours.length - 1)) * 100 : 0;
  }

  sliderText(): string {
    return `${this.previewTime()}: ${weatherLabel(this.scene.code)}, ${this.t(this.scene.tempC, true)}`;
  }

  /** Where the playhead line sits across the strip, in pixels. */
  playheadX(): number {
    return (this.previewPos ?? 0) * HOUR_COL + HOUR_COL / 2;
  }

  labelFor(code: number): string {
    return weatherLabel(code);
  }

  /**
   * Keeps the time-lapse in view in the sideways-scrolling strip, without moving the page:
   * a smooth scroll to a tapped hour, or following exactly along while dragging or playing.
   */
  private scrollToPosition(pos: number, smooth: boolean) {
    const strip = this.hourStrip?.nativeElement;
    if (!strip) return;
    const center = pos * HOUR_COL + HOUR_COL / 2;
    const left = Math.max(0, center - strip.clientWidth / 2);
    if (smooth && typeof strip.scrollTo === 'function') strip.scrollTo({ left, behavior: 'smooth' });
    else strip.scrollLeft = left;
  }

  // ─── Saved cities ──────────────────────────────────────────────────────────

  canSave(): boolean {
    return !!this.selectedPlace && this.selectedPlace.name !== 'My location';
  }

  isSaved(): boolean {
    return !!this.selectedPlace && this.settings.isFavorite(this.selectedPlace);
  }

  toggleSaved() {
    if (!this.selectedPlace || !this.canSave()) return;
    const saved = this.settings.toggleFavorite(this.selectedPlace);
    this.status = saved ? `Saved ${this.selectedPlace.name}.` : `Removed ${this.selectedPlace.name} from saved cities.`;
    if (saved && this.forecast) this.favWeather.set(placeKey(this.selectedPlace), this.briefFrom(this.forecast));
  }

  removeSaved(place: Suggestion, e: Event) {
    e.stopPropagation();
    this.settings.toggleFavorite(place);
    this.status = `Removed ${place.name} from saved cities.`;
  }

  isSelected(place: Suggestion): boolean {
    return !!this.selectedPlace && samePlace(place, this.selectedPlace);
  }

  favBrief(place: Suggestion): BriefWeather | undefined {
    return this.favWeather.get(placeKey(place));
  }

  favIcon(place: Suggestion): string {
    const b = this.favBrief(place);
    return b ? weatherIcon(b.code, b.isDay) : weatherIcon(-1);
  }

  /** Fetches the current weather for every saved city in one request. */
  private refreshFavorites() {
    const favs = this.settings.favorites();
    if (!favs.length) return;
    this.weather
      .getCurrentFor(favs)
      .pipe(catchError(() => of<BriefWeather[]>([])), takeUntil(this.destroy$))
      .subscribe((list) => {
        const next = new Map(this.favWeather);
        favs.forEach((p, i) => {
          // The city on screen already has fresher numbers from its full forecast.
          if (list[i] && !this.isSelected(p)) next.set(placeKey(p), list[i]);
        });
        this.favWeather = next;
      });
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
    const f = this.forecast;
    if (!f) return weatherIcon(1);
    const c = f.current;
    const isDay = c.is_day !== 0;
    return weatherIcon(c.weather_code, isDay, c.weather_code === 0 && !isDay ? moonAt(f, c.time) : null);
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
