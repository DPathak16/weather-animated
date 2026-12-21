import { DecimalPipe, Location } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, ElementRef, HostListener, OnDestroy, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Title } from '@angular/platform-browser';
import { Subject, SubscriptionLike, catchError, debounceTime, distinctUntilChanged, interval, of, switchMap, takeUntil } from 'rxjs';

import { AirView, buildAirView } from './core/air-quality';
import { LightWindow, MoonPanel, lightWindows, moonPanel } from './core/almanac';
import { Nowcast, nowcast } from './core/nowcast';
import { Activity, WearAdvice, goodDayFor, whatToWear } from './core/advice';
import { Normal, normalFor, versusNormal } from './core/normals';
import { WeatherAlert } from './core/alerts';
import { LANGS, Lang, TrPipe, dateLocale, formatClock, formatHour, loadLang, setLang, t as tr } from './core/i18n';
import { localIso } from './core/almanac';
import { KpEntry, auroraStrength, kpAt } from './core/aurora';
import { POPULAR_PLACES_LIST } from './core/places';
import { City, SITE, absoluteUrl, cityPlace, nearbyCities, parsePath, placePath } from './core/seo';
import { SeoService } from './core/seo.service';
import { hideSplash } from './core/splash';
import { drawShareCard } from './core/share-card';
import { CompareComponent } from './features/compare.component';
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
import { AirQualityResponse, BriefWeather, DayForecast, ForecastResponse, HourForecast, Suggestion } from './core/weather.models';
import { forecastInstant, moonAt, moonIcon } from './core/moon';
import {
  buildDayHours,
  buildDays,
  buildHours,
  clockTime,
  currentHourIndex,
  dayStartIndex,
  weekdayShort,
  longDayName,
  weatherIcon,
  weatherLabel,
} from './core/weather-theme-util';
import { AmbientSoundService, SoundParts } from './scene/ambient-sound.service';
import { DEFAULT_SCENE, addMinutes, sceneParamsAt, sceneParamsFrom, timelapseScene, timelapseTime } from './scene/scene-params';
import { SceneParams } from './scene/scene-types';
import { WeatherSceneComponent } from './scene/weather-scene.component';

/** Width of one column in the hourly strip, in px; the temperature curve lines up with it. */
export const HOUR_COL = 68;

/** Quick picks shown before anything has been searched. */
export const POPULAR_PLACES: Suggestion[] = POPULAR_PLACES_LIST;
const APP_NAME = SITE.name;

const REFRESH_MS = 15 * 60_000;
/** Playing the day: how long each hour takes, and how often the sky moves on. */
export const PLAY_MS_PER_HOUR = 1200;
/** Playing the week goes faster: the whole week in about 40 seconds. */
export const PLAY_WEEK_MS_PER_HOUR = 240;
export const PLAY_FRAME_MS = 1000 / 30;

/** How a new page address goes into the browser's history. */
type Nav = 'push' | 'replace';

const placeKey = (p: Suggestion) => `${p.lat.toFixed(2)},${p.lon.toFixed(2)}`;

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [DecimalPipe, FormsModule, WeatherSceneComponent, CompareComponent, TrPipe],
  templateUrl: './app.component.html',
})
export class AppComponent implements OnDestroy {
  readonly hourCol = HOUR_COL;
  readonly popular = POPULAR_PLACES;
  /** Other cities' pages, linked at the foot of the page: nearby ones, or well-known ones on the home page. */
  cityLinks: City[] = nearbyCities(null);
  /** A listed city as a place, for the links. */
  readonly cityPlace = cityPlace;
  /** The place being loaded, for the tab title before its forecast arrives. */
  private target?: Suggestion;
  private popstate?: SubscriptionLike;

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
  /** Tonight's moon: phase, rise and set, next full moon. */
  moon: MoonPanel | null = null;
  /** Today's golden and blue hours. */
  light: LightWindow[] = [];
  /** Rain or snow in the next 2 hours, quarter hour by quarter hour. */
  rainSoon: Nowcast | null = null;
  /** The usual high and low for today, from the last ten years; null until it loads. */
  normal: Normal | null = null;
  wear: WearAdvice | null = null;
  /** The sound mixer: volume and which sounds play. */
  soundPanel = false;
  readonly soundPartList: { key: keyof SoundParts; label: string }[] = [
    { key: 'rain', label: 'Rain' },
    { key: 'wind', label: 'Wind' },
    { key: 'wildlife', label: 'Birds, crickets and owls' },
    { key: 'thunder', label: 'Thunder' },
  ];
  /** Official warnings in force at the place (US and Canada). */
  alerts: WeatherAlert[] = [];
  /** Which warning is opened up to show its full text. */
  openAlert: number | null = null;
  /** Geomagnetic activity from NOAA, for the northern lights. */
  private kp: KpEntry[] = [];
  /** A short note after sharing, such as "Picture saved". */
  shareNote = '';
  sharing = false;
  private shareTimer?: ReturnType<typeof setTimeout>;
  /** The coldest low and warmest high of the week, for the temperature bars. */
  weekMin = 0;
  weekMax = 0;
  /** Where the 24-hour strip starts in the hourly arrays. */
  private hourStart = 0;
  /** The day the hourly strip shows: 0 is the next 24 hours from now, 1 tomorrow and so on. */
  selectedDay = 0;
  /** The next 24 hours from now, whichever day the strip shows (for the rain heads-up). */
  private nextHours: HourForecast[] = [];

  /**
   * Where the time-lapse is, in hours along the strip: null for now, 1 for the next hour's column,
   * and anything in between while the slider glides.
   */
  previewPos: number | null = null;
  playing = false;
  /** What Play runs through: one day, or on through the whole week. */
  playMode: 'day' | 'week' = 'day';
  private stopPlay$ = new Subject<void>();
  @ViewChild('hourStrip') private hourStrip?: ElementRef<HTMLElement>;
  @ViewChild('hourlySection') private hourlySection?: ElementRef<HTMLElement>;

  /** Full-screen sky: just the animated sky, a large clock and the temperature. */
  ambient = false;
  /** In full-screen mode the exit button and cursor hide after a few seconds of stillness. */
  ambientControls = true;
  private ambientTimer?: ReturnType<typeof setTimeout>;
  private wakeLock: { release(): Promise<void> } | null = null;

  /** The air quality panel; null when there's no air quality data for the place. */
  airView: AirView | null = null;
  /** The air quality as it came, to redo the panel's text in another language. */
  private airData: AirQualityResponse | null = null;
  readonly langs = LANGS;
  /** Current weather for each saved city, by place key. */
  favWeather = new Map<string, BriefWeather>();

  cityQuery = '';
  suggestions: Suggestion[] = [];
  searchFocused = false;
  activeIndex = -1;

  loading = false;
  error = '';
  /** Read out by screen readers when it changes. */
  status = '';
  /** Ticks every 10 s so the local clock stays current. */
  now = Date.now();
  /** Whether the device is offline; the page then shows the last forecast it saved. */
  offline = typeof navigator !== 'undefined' && navigator.onLine === false;

  private destroy$ = new Subject<void>();
  private query$ = new Subject<string>();
  private request$ = new Subject<void>();

  constructor(
    private weather: WeatherService,
    private sound: AmbientSoundService,
    readonly settings: SettingsService,
    private title: Title,
    private location: Location,
    private seo: SeoService,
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

    interval(10_000)
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => (this.now = Date.now()));

    // Keep the forecast fresh while the page stays open.
    interval(REFRESH_MS)
      .pipe(takeUntil(this.destroy$))
      .subscribe(() => {
        if (this.selectedPlace && !this.loading) this.loadWeather(this.selectedPlace, true);
        this.refreshFavorites();
        this.loadKp();
      });
    this.loadKp();

    const s = this.settings.sound();
    this.sound.setVolume(s.volume);
    this.sound.setParts(s.parts);

    this.status = tr('Search for a city or use your location.');
    if (this.settings.lang() !== 'en') void this.setLanguage(this.settings.lang(), false);

    this.updateTitle();
    // Show what the address asks for: a city's page, or the home page (which picks up where the last
    // visit left off). The browser's back and forward buttons then move between the cities you've seen.
    this.openPath(this.location.path(), true);
    this.popstate = this.location.subscribe((e) => this.openPath(e.url ?? this.location.path(), false));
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
    return this.showingRecents() ? tr('Recent') : tr('Popular');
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

  /** Shows a place. Its page address goes into the browser's history, unless `nav` says to replace the current one. */
  choose(place: Suggestion, nav: Nav = 'push') {
    this.cityQuery = '';
    this.suggestions = [];
    this.activeIndex = -1;
    this.searchFocused = false;
    this.loadWeather(place, false, nav);
  }

  /** Follows a link to a city's page inside the app, unless it's being opened in a new tab or window. */
  openLink(e: MouseEvent, place: Suggestion) {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    this.choose(place);
    const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
  }

  /** A place's page address, for links. */
  pathOf(place: Suggestion): string {
    return placePath(place) ?? '/';
  }

  get cityLinksTitle(): string {
    return this.selectedPlace ? 'Weather nearby' : 'Weather around the world';
  }

  // ─── Addresses ─────────────────────────────────────────────────────────────

  /** Shows what an address asks for. */
  private openPath(path: string, firstVisit: boolean) {
    const route = parsePath(path);
    if (route.kind === 'city') return this.choose(cityPlace(route.city), 'replace');
    if (route.kind === 'place') return this.openPlaceId(route.id);
    if (route.kind === 'missing') return this.showMissing();
    // The home page reopens the last city on a new visit; going back to it shows the welcome.
    const last = firstVisit ? this.settings.recents()[0] : undefined;
    if (last) return this.choose(last, 'replace');
    if (this.currentPath() !== '/') this.location.replaceState('/');
    this.showHome();
  }

  /** A place that isn't on the list of cities, by its Open-Meteo ID. */
  private openPlaceId(id: number) {
    this.request$.next();
    this.loading = true;
    this.error = '';
    this.weather
      .getPlace(id)
      .pipe(takeUntil(this.request$), takeUntil(this.destroy$))
      .subscribe({
        next: (place) => this.choose(place, 'replace'),
        error: (e: HttpErrorResponse) => (e.status === 400 || e.status === 404 ? this.showMissing() : this.loadFailed()),
      });
  }

  private showHome() {
    this.request$.next();
    this.clearForecast();
    this.loading = false;
    this.error = '';
    this.status = tr('Search for a city or use your location.');
    this.seo.home();
    this.cityLinks = nearbyCities(null);
    this.updateTitle();
    hideSplash();
  }

  /** A /weather/ address for a place that doesn't exist. */
  private showMissing() {
    this.request$.next();
    this.clearForecast();
    this.loading = false;
    this.error = tr('We couldn’t find that place. Search for a city instead.');
    this.status = this.error;
    this.seo.missing();
    this.cityLinks = nearbyCities(null);
    this.updateTitle();
    hideSplash();
  }

  /** Back to the welcome screen: no place, and a calm sky. */
  private clearForecast() {
    this.target = undefined;
    if (!this.forecast && !this.view.length) return;
    this.stopPlaying();
    this.exitAmbient();
    this.forecast = undefined;
    this.view = [];
    this.selectedPlace = undefined;
    this.setScene(DEFAULT_SCENE);
  }

  /** Puts a place's page address in the address bar and its description in the page's tags. */
  private showPage(place: Suggestion, nav: Nav) {
    const path = placePath(place);
    const want = path ?? '/';
    if (want !== this.currentPath()) {
      if (nav === 'push') this.location.go(want);
      else this.location.replaceState(want);
    }
    this.seo.place(place, path);
    this.cityLinks = nearbyCities(place);
  }

  private currentPath(): string {
    return this.location.path().split(/[?#]/)[0] || '/';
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
      this.error = tr('Your browser can’t share your location. Search for a city instead.');
      return;
    }
    this.loading = true;
    this.error = '';
    this.status = tr('Finding your location…');
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        this.loadWeather({ name: 'My location', subtitle: '', lat: pos.coords.latitude, lon: pos.coords.longitude }),
      (err) => {
        this.loading = false;
        this.error =
          err.code === err.PERMISSION_DENIED
            ? tr('Location access was blocked. Search for a city instead.')
            : tr('Couldn’t find your location. Search for a city instead.');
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
    this.updateTitle();
  }

  get lang(): Lang {
    return this.settings.lang();
  }

  /** Switches the language: every label, sentence, date and time on the page, and city names in search. */
  async setLanguage(lang: Lang, announce = true) {
    this.settings.setLang(lang);
    try {
      await loadLang(lang);
    } catch {
      // Offline before this language was ever loaded: stay in the one shown.
      this.status = 'Couldn’t load that language. Check your connection.';
      return;
    }
    if (this.settings.lang() !== lang) return;
    setLang(lang);
    // Redo the text worked out when the forecast arrived.
    if (this.forecast) this.apply(this.forecast, true);
    if (this.airData) this.airView = buildAirView(this.airData);
    this.suggestions = [];
    if (this.cityQuery.trim().length >= 2) this.query$.next(`${this.cityQuery} `);
    this.updateTitle();
    this.status = announce ? tr('Language: {name}', { name: LANGS.find((l) => l.code === lang)!.name }) : tr('Search for a city or use your location.');
  }

  langName(): string {
    return LANGS.find((l) => l.code === this.lang)?.name ?? '';
  }

  onLanguage(e: Event) {
    void this.setLanguage((e.target as HTMLSelectElement).value as Lang);
  }

  /** The browser tab shows the temperature and place, such as "2° Toronto · What Is My Weather". */
  private updateTitle() {
    const f = this.forecast;
    const place = this.selectedPlace;
    if (f && place) {
      // On a city's page the tab names the page, as search results do. In the background, where a
      // glance at the tab is all you get, it shows the temperature.
      const page = placePath(place) && !this.tabHidden();
      this.title.setTitle(page ? this.pageTitle(place) : `${this.t(f.current.temperature_2m)} ${this.placeName()} · ${APP_NAME}`);
    } else if (this.target && placePath(this.target)) {
      this.title.setTitle(this.pageTitle(this.target));
    } else {
      this.title.setTitle(`${APP_NAME} · ${tr(SITE.tagline)}`);
    }
  }

  private pageTitle(place: Suggestion): string {
    return `${tr(SITE.cityHeading, { city: place.name })} · ${APP_NAME}`;
  }

  /** Whether the page is in a background tab. */
  tabHidden(): boolean {
    return typeof document !== 'undefined' && document.visibilityState === 'hidden';
  }

  @HostListener('document:visibilitychange')
  onVisibilityChange() {
    this.updateTitle();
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
      this.error = tr('Sound isn’t available in this browser.');
    }
  }

  setVolume(e: Event) {
    const volume = Number((e.target as HTMLInputElement).value) / 100;
    this.sound.setVolume(volume);
    this.settings.setSound({ ...this.settings.sound(), volume });
  }

  toggleSoundPart(key: keyof SoundParts) {
    const s = this.settings.sound();
    const parts = { ...s.parts, [key]: !s.parts[key] };
    this.sound.setParts(parts);
    this.settings.setSound({ ...s, parts });
  }

  /** Closes the sound mixer on a click anywhere outside it. */
  @HostListener('document:click', ['$event'])
  onDocumentClick(e: MouseEvent) {
    if (!this.soundPanel) return;
    const target = e.target as HTMLElement | null;
    if (!target?.closest('[data-sound-mixer]')) this.soundPanel = false;
  }

  // ─── Loading ───────────────────────────────────────────────────────────────

  private loadWeather(place: Suggestion, quiet = false, nav: Nav = 'push') {
    this.request$.next();
    this.loading = !quiet;
    this.error = '';
    if (!quiet) {
      this.status = tr('Loading the weather for {city}…', { city: this.nameOf(place) });
      this.target = place;
      this.updateTitle();
    }

    // Official warnings: refreshed with the forecast.
    if (!quiet) {
      this.alerts = [];
      this.openAlert = null;
    }
    this.weather
      .getAlerts(place.lat, place.lon, place.country)
      .pipe(catchError(() => of<WeatherAlert[]>([])), takeUntil(this.request$), takeUntil(this.destroy$))
      .subscribe((list) => (this.alerts = list));

    // The ten-year averages only change with the place, so they load once per place.
    if (!quiet) {
      this.normal = null;
      this.weather
        .getArchive(place.lat, place.lon)
        .pipe(catchError(() => of(null)), takeUntil(this.request$), takeUntil(this.destroy$))
        .subscribe((archive) => {
          const today = this.forecast?.daily.time[0] ?? new Date().toISOString().slice(0, 10);
          this.normal = archive ? normalFor(archive, today) : null;
        });
    }

    // Air quality loads alongside the forecast; whichever arrives first waits for the other, so
    // the panel never shows one city's air next to another city's forecast.
    let forecastShown = false;
    let pendingAir: AirView | null | undefined;
    this.weather
      .getAirQuality(place.lat, place.lon)
      .pipe(catchError(() => of(null)), takeUntil(this.request$), takeUntil(this.destroy$))
      .subscribe((aq) => {
        const view = aq ? buildAirView(aq) : null;
        this.airData = aq;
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
          if (!quiet) this.showPage(place, nav);
          this.status = tr('Showing the weather for {city}: {weather}, {temp}.', {
            city: this.nameOf(place),
            weather: this.label(),
            temp: this.t(data.current.temperature_2m, true),
          });
          this.loading = false;
          hideSplash();
        },
        error: () => {
          if (quiet) {
            this.loading = false;
            hideSplash();
          } else this.loadFailed();
        },
      });
  }

  private loadFailed() {
    this.loading = false;
    hideSplash();
    this.error = this.offline
      ? tr('You’re offline, and this place isn’t saved on this device yet.')
      : tr('Couldn’t load the weather. Check your connection and try again.');
    this.status = this.error;
  }

  private apply(data: ForecastResponse, quiet = false) {
    this.forecast = data;
    this.view = [{ id: quiet ? this.viewId : ++this.viewId, forecast: data }];
    this.days = buildDays(data.daily);
    this.nextHours = buildHours(data);
    // A new place starts back at the next 24 hours; a refresh keeps the day you're looking at.
    if (!quiet || this.selectedDay >= this.days.length) this.selectedDay = 0;
    this.buildStrip();
    this.insight = precipInsight(this.nextHours);
    this.sun = sunInfo(data.current.time, data.daily.sunrise?.[0], data.daily.sunset?.[0]);
    // The moon and the light are worked out for the moment the forecast describes.
    const at = forecastInstant(data, data.current.time) ?? new Date();
    this.moon = moonPanel(data, at);
    this.light = lightWindows(data, at);
    this.rainSoon = nowcast(data);
    this.wear = whatToWear(data);
    const lows = this.days.map((d) => d.loC).filter((v): v is number => v != null);
    const highs = this.days.map((d) => d.hiC).filter((v): v is number => v != null);
    this.weekMin = Math.min(...lows, data.current.temperature_2m);
    this.weekMax = Math.max(...highs, data.current.temperature_2m);
    if (this.selectedPlace) this.favWeather.set(placeKey(this.selectedPlace), this.briefFrom(data));

    // A refresh keeps the time-lapse where it is; a new place starts back at now.
    if (!quiet) this.stopPlaying();
    if (quiet && this.previewPos != null) {
      this.previewPos = Math.min(this.previewPos, this.hours.length - 1);
      this.setScene(this.sceneAtPos(this.previewPos));
    } else {
      this.previewPos = null;
      this.setScene(sceneParamsFrom(data));
    }
    this.updateTitle();
  }

  private loadKp() {
    this.weather
      .getKp()
      .pipe(catchError(() => of<KpEntry[]>([])), takeUntil(this.destroy$))
      .subscribe((list) => {
        if (!Array.isArray(list) || !list.length) return;
        this.kp = list;
        if (this.forecast) this.setScene(this.scene);
      });
  }

  /** Shows a scene in the sky and tells the sound, adding the northern lights where they'd show. */
  private setScene(p: SceneParams) {
    const f = this.forecast;
    const aurora =
      f?.latitude != null && f.longitude != null
        ? auroraStrength(f.latitude, f.longitude, this.kp.length ? kpAt(this.kp, p.at ?? Date.now()) : null)
        : 0;
    this.scene = { ...p, aurora };
    this.sound.setScene(this.scene);
  }

  private briefFrom(data: ForecastResponse): BriefWeather {
    const c = data.current;
    return { tempC: c.temperature_2m, code: c.weather_code, isDay: c.is_day !== 0 };
  }

  /** Fills the hourly strip for the selected day: the next 24 hours, or a whole later day. */
  private buildStrip() {
    const f = this.forecast;
    if (!f) return;
    const start = this.selectedDay > 0 ? dayStartIndex(f, this.selectedDay) : -1;
    if (start >= 0) {
      this.hourStart = start;
      this.hours = buildDayHours(f, this.selectedDay);
    } else {
      this.selectedDay = 0;
      this.hourStart = currentHourIndex(f);
      this.hours = this.nextHours.length ? this.nextHours : buildHours(f);
    }
    this.spark = sparkline(
      this.hours.map((h) => h.tempC),
      HOUR_COL,
      64,
    );
  }

  // ─── Week explorer ─────────────────────────────────────────────────────────

  /**
   * Shows one day of the week in the hourly strip, with the sky at midday; the first day
   * goes back to the next 24 hours and the sky right now.
   */
  selectDay(day: number) {
    if (!this.forecast || day < 0 || day >= this.days.length) return;
    this.stopPlaying();
    this.selectedDay = day;
    this.buildStrip();
    this.previewAt(day === 0 ? 0 : 12);
    this.status = day === 0 ? tr('Showing the next 24 hours.') : tr('Showing {day}, hour by hour.', { day: this.stripTitle() });
    const section = this.hourlySection?.nativeElement;
    if (section && typeof section.scrollIntoView === 'function') section.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  /** The hourly section's heading: "Next 24 hours", or a day such as "Monday, Dec 22". */
  stripTitle(): string {
    const date = this.forecast?.daily.time[this.selectedDay];
    return this.selectedDay === 0 || !date ? tr('Next 24 hours') : longDayName(date);
  }

  // ─── Sky time-lapse ────────────────────────────────────────────────────────

  /** The sky `pos` hours along the strip: from now on the first day, from midnight on later ones. */
  private sceneAtPos(pos: number): SceneParams {
    const f = this.forecast!;
    return this.selectedDay === 0 ? timelapseScene(f, this.hourStart, pos) : sceneParamsAt(f, this.hourStart + pos);
  }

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
    // Only the first day's start is "now"; later days start at midnight.
    this.previewPos = p > 0 || this.selectedDay > 0 ? p : null;
    this.setScene(this.sceneAtPos(p));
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
    if (this.selectedDay !== 0) {
      this.selectedDay = 0;
      this.buildStrip();
    }
    this.previewAt(0);
  }

  /**
   * Plays the time-lapse, gliding smoothly. "day" runs through the strip on screen (an hour every
   * 1.2 s) and stops at its end; "week" starts from now and carries on day after day to the end
   * of the forecast, faster.
   */
  togglePlay(mode: 'day' | 'week' = 'day') {
    if (this.playing) {
      const sameMode = this.playMode === mode;
      this.stopPlaying();
      if (sameMode) return;
    }
    if (!this.forecast || !this.hours.length) return;
    this.playMode = mode;
    if (mode === 'week') {
      if (this.selectedDay !== 0) {
        this.selectedDay = 0;
        this.buildStrip();
      }
      this.previewAt(0);
    } else if ((this.previewPos ?? 0) >= this.hours.length - 1) {
      this.previewAt(0);
    }
    this.playing = true;
    const step = PLAY_FRAME_MS / (mode === 'week' ? PLAY_WEEK_MS_PER_HOUR : PLAY_MS_PER_HOUR);
    interval(PLAY_FRAME_MS)
      .pipe(takeUntil(this.stopPlay$), takeUntil(this.destroy$))
      .subscribe(() => this.playStep(step));
  }

  private playStep(step: number) {
    const f = this.forecast;
    if (!f) return this.stopPlaying();
    const last = this.hours.length - 1;
    const next = (this.previewPos ?? 0) + step;
    if (next < last) return this.previewAt(next, 'follow');
    // The end of the strip: the week carries on into the next day that has the next moment.
    if (this.playMode === 'week') {
      const abs = this.hourStart + next;
      for (let d = this.selectedDay + 1; d < this.days.length; d++) {
        const start = dayStartIndex(f, d);
        if (start >= 0 && abs >= start && abs < start + 24) {
          this.selectedDay = d;
          this.buildStrip();
          this.previewAt(abs - start, 'follow');
          return;
        }
      }
    }
    this.previewAt(last, 'follow');
    this.stopPlaying();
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

  /**
   * The time the sky is showing: "Now", "7 PM", or between hours "7:40 PM" (to 5 minutes);
   * on later days with the day first, such as "Mon 7:40 PM".
   */
  previewTime(): string {
    if (this.previewPos == null || !this.forecast) return tr('Now');
    const f = this.forecast;
    const time =
      this.selectedDay === 0
        ? timelapseTime(f, this.hourStart, this.previewPos)
        : addMinutes(f.hourly.time[this.hourStart], this.previewPos * 60);
    const day = this.selectedDay > 0 ? `${this.days[this.selectedDay]?.dayName ?? ''} ` : '';
    return day + this.clock(time);
  }

  private clock(time: string): string {
    const [hh, mm] = time.slice(11, 16).split(':').map(Number);
    let minutes = Math.round((hh * 60 + mm) / 5) * 5;
    minutes %= 24 * 60;
    const hour = Math.floor(minutes / 60);
    const min = minutes % 60;
    return min ? formatClock(hour, min) : formatHour(hour);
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

  // ─── Share ─────────────────────────────────────────────────────────────────

  /**
   * Makes a picture of the weather (the sky as it is now, the temperature and the next days) and
   * opens the device's share sheet with it, or saves it where sharing files isn't possible.
   */
  async shareWeather() {
    const f = this.forecast;
    const place = this.selectedPlace;
    if (!f || !place || this.sharing) return;
    this.sharing = true;
    try {
      const sky = document.querySelector<HTMLCanvasElement>('app-weather-scene canvas');
      const blob = await drawShareCard(sky, {
        place: this.nameOf(place),
        subtitle: place.subtitle,
        when: `${this.localDate()} · ${this.localTime()}`,
        temp: this.t(f.current.temperature_2m),
        label: this.label(),
        details: tr('H {hi} · L {lo} · Feels like {feels}', {
          hi: this.t(this.today()?.hiC),
          lo: this.t(this.today()?.loC),
          feels: this.t(f.current.apparent_temperature),
        }),
        icon: this.heroIcon(),
        days: this.days.slice(1, 6).map((d) => ({ name: d.dayName, icon: d.icon, hi: this.t(d.hiC), lo: this.t(d.loC) })),
        footer: `${APP_NAME} · ${location.host}`,
      });
      const name = `weather-${place.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`;
      const file = new File([blob], name, { type: 'image/png' });
      const text = `${this.nameOf(place)}: ${this.t(f.current.temperature_2m, true)}, ${this.label()}`;
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      if (nav.canShare?.({ files: [file] }) && typeof nav.share === 'function') {
        try {
          const path = placePath(place);
          await nav.share({ files: [file], title: APP_NAME, text, ...(path ? { url: absoluteUrl(path) } : {}) });
          this.flashShare(tr('Shared'));
        } catch (e) {
          if ((e as DOMException)?.name !== 'AbortError') this.saveFile(blob, name);
        }
      } else {
        this.saveFile(blob, name);
      }
    } catch {
      this.flashShare(tr('Couldn’t make the picture'));
    } finally {
      this.sharing = false;
    }
  }

  private saveFile(blob: Blob, name: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    this.flashShare(tr('Picture saved'));
  }

  private flashShare(note: string) {
    this.shareNote = note;
    this.status = `${note}.`;
    clearTimeout(this.shareTimer);
    this.shareTimer = setTimeout(() => (this.shareNote = ''), 3000);
  }

  // ─── Full-screen sky ───────────────────────────────────────────────────────

  /**
   * Hides the page and shows just the sky, a large clock and the temperature, full screen where
   * the browser allows it. The screen is kept awake, like a window onto the weather outside.
   */
  async enterAmbient() {
    if (!this.forecast) return;
    this.backToNow();
    this.ambient = true;
    // The page behind stays put, with no scrollbar showing past the sky.
    document.documentElement.style.overflow = 'hidden';
    this.wakeAmbient();
    this.now = Date.now();
    try {
      if (document.fullscreenEnabled && !document.fullscreenElement) await document.documentElement.requestFullscreen();
    } catch {
      // Some browsers (iPhone Safari) can't go full screen; the sky still fills the window.
    }
    try {
      const nav = navigator as Navigator & { wakeLock?: { request(type: 'screen'): Promise<{ release(): Promise<void> }> } };
      this.wakeLock = (await nav.wakeLock?.request('screen')) ?? null;
    } catch {
      this.wakeLock = null;
    }
  }

  exitAmbient() {
    if (!this.ambient) return;
    this.ambient = false;
    document.documentElement.style.overflow = '';
    clearTimeout(this.ambientTimer);
    this.wakeLock?.release().catch(() => undefined);
    this.wakeLock = null;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
  }

  /** Shows the exit button and cursor, then hides them again after 3 s of stillness. */
  wakeAmbient() {
    this.ambientControls = true;
    clearTimeout(this.ambientTimer);
    this.ambientTimer = setTimeout(() => (this.ambientControls = false), 3000);
  }

  @HostListener('window:online')
  onOnline() {
    this.offline = false;
    // Back online: fetch a fresh forecast straight away.
    if (this.selectedPlace && !this.loading) this.loadWeather(this.selectedPlace, true);
  }

  @HostListener('window:offline')
  onOffline() {
    this.offline = true;
  }

  /** When the forecast on screen was made, for the offline notice: "3:45 PM". */
  updatedAt(): string {
    return clockTime(this.forecast?.current.time);
  }

  @HostListener('document:keydown.escape')
  onEscape() {
    this.soundPanel = false;
    this.exitAmbient();
  }

  /** Leaving full screen (Esc, or the browser's own control) also leaves the full-screen sky. */
  @HostListener('document:fullscreenchange')
  onFullscreenChange() {
    if (!document.fullscreenElement) this.exitAmbient();
  }

  /** The wake lock is let go when the page is hidden; take it again on coming back. */
  @HostListener('document:visibilitychange')
  async onVisibility() {
    if (!this.ambient || document.visibilityState !== 'visible') return;
    try {
      const nav = navigator as Navigator & { wakeLock?: { request(type: 'screen'): Promise<{ release(): Promise<void> }> } };
      this.wakeLock = (await nav.wakeLock?.request('screen')) ?? null;
    } catch {
      this.wakeLock = null;
    }
  }

  /** The city's local time split for the big clock: "3:42" and "PM". */
  clockParts(): { time: string; period: string } {
    const text = this.localTime();
    const m = /^(.*?)\s*([AP]M)$/i.exec(text);
    return m ? { time: m[1], period: m[2] } : { time: text, period: '' };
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
    this.status = saved
      ? tr('Saved {city}.', { city: this.selectedPlace.name })
      : tr('Removed {city} from saved cities.', { city: this.selectedPlace.name });
    if (saved && this.forecast) this.favWeather.set(placeKey(this.selectedPlace), this.briefFrom(this.forecast));
  }

  removeSaved(place: Suggestion, e: Event) {
    e.stopPropagation();
    this.settings.toggleFavorite(place);
    this.status = tr('Removed {city} from saved cities.', { city: place.name });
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
    return this.selectedPlace ? this.nameOf(this.selectedPlace) : '';
  }

  /** A place's name; "My location" in the language shown. */
  nameOf(place: Suggestion): string {
    return place.name === 'My location' ? tr('My location') : place.name;
  }

  snowing(): boolean {
    return this.scene.theme === 'snow';
  }

  /** "Saturday, December 20" in the city's own time zone. */
  localDate(): string {
    return this.inZone({ weekday: 'long', month: 'long', day: 'numeric' });
  }

  /** "3:42 PM" (or "15:42") in the city's own time zone. */
  localTime(): string {
    return this.inZone({ hour: 'numeric', minute: '2-digit' });
  }

  private inZone(options: Intl.DateTimeFormatOptions): string {
    const zone = this.forecast?.timezone;
    try {
      return new Date(this.now).toLocaleString(dateLocale(), { ...options, timeZone: zone });
    } catch {
      return new Date(this.now).toLocaleString(dateLocale(), options);
    }
  }

  /** How tomorrow's high compares with today's, in the units shown. */
  tomorrowNote(): string {
    const [today, tomorrow] = this.days;
    if (today?.hiC == null || tomorrow?.hiC == null) return '';
    const diff = Math.round(toUnitTemp(tomorrow.hiC, this.units) - toUnitTemp(today.hiC, this.units));
    if (Math.abs(diff) < 2) return tr('Tomorrow will be about the same.');
    return tr(diff > 0 ? 'Tomorrow will be {n}° warmer.' : 'Tomorrow will be {n}° colder.', { n: Math.abs(diff) });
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
    return tr(uvLevel(this.uvNow()).label);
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
    if (m < 1000) return tr('Fog or heavy precipitation.');
    if (m < 5000) return tr('Hazy; take care on the roads.');
    if (m < 10000) return tr('Fairly clear.');
    return tr('Perfectly clear view.');
  }
  pressureNote(): string {
    const p = this.forecast?.current.surface_pressure;
    if (p == null) return '';
    // Surface pressure drops with altitude; the note only makes sense near sea level.
    if (p < 950) return tr('Surface pressure (high ground).');
    if (p < 1000) return tr('Low: unsettled weather.');
    if (p > 1025) return tr('High: settled weather.');
    return tr('Around average.');
  }
  sunrise(): string {
    return clockTime(this.forecast?.daily.sunrise?.[0]);
  }
  sunset(): string {
    return clockTime(this.forecast?.daily.sunset?.[0]);
  }
  /** When a warning ends, in the place's time: "until 6:00 PM", or "until Mon 6:00 PM". */
  alertUntil(a: WeatherAlert): string {
    const f = this.forecast;
    if (a.until == null || f?.utc_offset_seconds == null) return '';
    const local = localIso(a.until, f.utc_offset_seconds);
    const sameDay = local.slice(0, 10) === f.current.time.slice(0, 10);
    const day = sameDay ? '' : `${weekdayShort(local)} `;
    return tr('until {time}', { time: day + clockTime(local) });
  }

  alertClass(a: WeatherAlert): string {
    return {
      extreme: 'border-rose-400 bg-rose-950/55',
      severe: 'border-orange-400 bg-orange-950/50',
      moderate: 'border-amber-300 bg-amber-950/45',
      minor: 'border-sky-300 bg-slate-900/50',
    }[a.severity];
  }

  /** "4° warmer than usual for this time of year." */
  normalNote(): string {
    return versusNormal(this.days[0]?.hiC, this.normal, this.units);
  }

  /** Running, cycling, beach and stargazing, rated for the coming hours. */
  activities(): Activity[] {
    if (!this.forecast) return [];
    return goodDayFor(this.forecast, this.units, {
      aqi: this.airView?.aqi ?? null,
      moonLit: this.moon?.lit ?? null,
      moonUp: (this.moon?.view.altitude ?? -1) > 0 || this.moon?.rise != null,
    });
  }

  ratingClass(r: Activity['rating']): string {
    return {
      Great: 'bg-emerald-300/90 text-emerald-950',
      Good: 'bg-lime-200/90 text-lime-950',
      Fair: 'bg-amber-200/90 text-amber-950',
      Poor: 'bg-rose-300/90 text-rose-950',
    }[r];
  }

  moonImage(): string {
    return this.moon ? moonIcon(this.moon.view) : '';
  }

  lightOf(kind: LightWindow['kind']): LightWindow[] {
    return this.light.filter((w) => w.kind === kind);
  }

  /** Where the sun sits on the sunrise-to-sunset arc in the sun panel (a 200 × 90 SVG). */
  sunPoint(): { x: number; y: number } | null {
    const p = this.sun?.progress;
    if (p == null) return null;
    const angle = Math.PI * (1 - p);
    return { x: 100 + Math.cos(angle) * 80, y: 86 - Math.sin(angle) * 72 };
  }

  ngOnDestroy() {
    this.popstate?.unsubscribe();
    this.exitAmbient();
    clearTimeout(this.ambientTimer);
    clearTimeout(this.shareTimer);
    this.destroy$.next();
    this.destroy$.complete();
    if (this.sound.enabled) this.sound.disable();
  }
}
