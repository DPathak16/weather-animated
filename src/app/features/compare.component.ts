import { TrPipe, t as tr } from '../core/i18n';
import { Component, Input, OnChanges, OnDestroy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subject, catchError, debounceTime, distinctUntilChanged, of, switchMap, takeUntil } from 'rxjs';

import { POPULAR_PLACES_LIST } from '../core/places';
import { SettingsService, samePlace } from '../core/settings.service';
import { Units, formatSpeed, formatTemp } from '../core/units';
import { WeatherService } from '../core/weather.service';
import { DayForecast, ForecastResponse, Suggestion } from '../core/weather.models';
import { buildDays, clockTime, weatherIcon, weatherLabel } from '../core/weather-theme-util';

interface Side {
  place: Suggestion;
  f: ForecastResponse;
  days: DayForecast[];
}

/** Two cities side by side: now, today, and the week's highs and lows. */
@Component({
  selector: 'app-compare',
  standalone: true,
  imports: [FormsModule, TrPipe],
  template: `
    <section class="glass rounded-3xl p-5 sm:px-6" aria-labelledby="compare-title">
      <div class="flex flex-wrap items-center gap-3">
        <h2 id="compare-title" class="flex items-center gap-1 text-xs font-semibold uppercase tracking-wider text-white/60">
          <svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 4v16M17 4v16M3 8h8M13 16h8" /></svg>
          {{ 'Compare with another city' | tr }}
        </h2>
        @if (other) {
          <button type="button" class="ml-auto rounded-full bg-white/12 px-3 py-1 text-xs font-semibold transition hover:bg-white/20" (click)="clear()">
            {{ 'Compare another' | tr }}
          </button>
        }
      </div>

      @if (!other) {
        <div class="relative mt-3">
          <input
            type="text"
            [attr.aria-label]="'City to compare with' | tr"
            [placeholder]="'Search for a city to compare' | tr"
            autocomplete="off"
            spellcheck="false"
            class="w-full rounded-2xl bg-white/10 px-4 py-2.5 text-[15px] outline-none transition placeholder:text-white/55 focus:bg-white/15 focus:ring-2 focus:ring-white/30"
            [ngModel]="query"
            (ngModelChange)="onQuery($event)"
            (keydown.enter)="results[0] && pick(results[0])"
          />
          @if (loading) {
            <span class="absolute right-3.5 top-1/2 size-4 -translate-y-1/2 animate-spin rounded-full border-2 border-white/25 border-t-white" aria-hidden="true"></span>
          }
        </div>
        <ul class="mt-3 flex flex-wrap gap-2" [attr.aria-label]="'Places to compare with' | tr">
          @for (p of choices(); track p.lat + ',' + p.lon) {
            <li>
              <button type="button" class="rounded-full bg-white/10 px-3 py-1.5 text-sm transition hover:bg-white/20" (click)="pick(p)">
                {{ p.name }}@if (query.trim().length >= 2 && p.subtitle) {<span class="text-white/55">, {{ p.subtitle }}</span>}
              </button>
            </li>
          }
        </ul>
        @if (error) {
          <p class="mt-2 text-sm text-amber-200" role="alert">{{ error }}</p>
        }
      } @else {
        @let a = mine();
        @let b = other;
        <div class="-mx-2 mt-3 overflow-x-auto">
          <table class="w-full min-w-[30rem] border-separate border-spacing-x-2 text-sm">
            <thead>
              <tr class="text-left">
                <th scope="col" class="w-32"><span class="sr-only">{{ 'Measure' | tr }}</span></th>
                <th scope="col" class="pb-2 text-base font-semibold">{{ a.place.name }}</th>
                <th scope="col" class="pb-2 text-base font-semibold">{{ b.place.name }}</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row" class="py-1.5 text-left font-normal text-white/60">{{ 'Now' | tr }}</th>
                @for (s of [a, b]; track $index) {
                  <td class="py-1.5">
                    <span class="flex items-center gap-1.5">
                      <img [src]="icon(s)" alt="" class="-my-2 size-10" />
                      <span class="text-xl font-light">{{ t(s.f.current.temperature_2m) }}</span>
                      <span class="text-white/75">{{ label(s) }}</span>
                    </span>
                  </td>
                }
              </tr>
              @for (row of rows(a, b); track row.name) {
                <tr class="border-t border-white/10">
                  <th scope="row" class="border-t border-white/10 py-1.5 text-left font-normal text-white/60">{{ row.name }}</th>
                  <td class="border-t border-white/10 py-1.5 tabular-nums">{{ row.a }}</td>
                  <td class="border-t border-white/10 py-1.5 tabular-nums">{{ row.b }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        <h3 class="mt-4 text-[11px] font-semibold uppercase tracking-wider text-white/60">{{ 'The week, high / low' | tr }}</h3>
        <div class="no-scrollbar -mx-1 mt-2 flex gap-1.5 overflow-x-auto px-1">
          @for (d of a.days; track d.date; let i = $index) {
            <div class="w-[4.6rem] shrink-0 rounded-2xl bg-white/8 px-2 py-2 text-center text-xs">
              <p class="font-medium">{{ d.dayName }}</p>
              <p class="mt-1 text-white/60">{{ a.place.name }}</p>
              <p class="tabular-nums"><span class="font-semibold">{{ t(d.hiC) }}</span> / {{ t(d.loC) }}</p>
              <p class="mt-1 text-white/60">{{ b.place.name }}</p>
              <p class="tabular-nums"><span class="font-semibold">{{ t(dayOf(b, i)?.hiC) }}</span> / {{ t(dayOf(b, i)?.loC) }}</p>
            </div>
          }
        </div>
      }
    </section>
  `,
})
export class CompareComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) place!: Suggestion;
  @Input({ required: true }) forecast!: ForecastResponse;
  @Input() units: Units = 'metric';

  other: Side | null = null;
  query = '';
  results: Suggestion[] = [];
  loading = false;
  error = '';

  private query$ = new Subject<string>();
  private destroy$ = new Subject<void>();
  private request$ = new Subject<void>();

  constructor(
    private weather: WeatherService,
    private settings: SettingsService,
  ) {
    this.query$
      .pipe(
        debounceTime(250),
        distinctUntilChanged(),
        switchMap((raw) => (raw.trim().length >= 2 ? this.weather.searchCity(raw.trim()).pipe(catchError(() => of([]))) : of([]))),
        takeUntil(this.destroy$),
      )
      .subscribe((list) => (this.results = list));
  }

  ngOnChanges() {
    // Comparing a city with itself says nothing.
    if (this.other && samePlace(this.other.place, this.place)) this.clear();
  }

  onQuery(v: string) {
    this.query = v;
    this.query$.next(v);
  }

  /** Search results while typing; saved, recent and popular places otherwise, never the city on screen. */
  choices(): Suggestion[] {
    const list =
      this.query.trim().length >= 2
        ? this.results
        : [...this.settings.favorites(), ...this.settings.recents(), ...POPULAR_PLACES_LIST];
    // Within about 5 km counts as the same city (search results and quick picks differ slightly).
    const near = (a: Suggestion, b: Suggestion) => Math.abs(a.lat - b.lat) < 0.05 && Math.abs(a.lon - b.lon) < 0.05;
    const out: Suggestion[] = [];
    for (const p of list) {
      if (near(p, this.place) || out.some((q) => samePlace(q, p))) continue;
      out.push(p);
    }
    return out.slice(0, 8);
  }

  pick(p: Suggestion) {
    this.request$.next();
    this.loading = true;
    this.error = '';
    this.weather
      .getForecast(p.lat, p.lon)
      .pipe(takeUntil(this.request$), takeUntil(this.destroy$))
      .subscribe({
        next: (f) => {
          this.other = { place: p, f, days: buildDays(f.daily) };
          this.loading = false;
          this.query = '';
          this.results = [];
        },
        error: () => {
          this.loading = false;
          this.error = tr('Couldn’t load the weather for {city}.', { city: p.name });
        },
      });
  }

  clear() {
    this.request$.next();
    this.other = null;
    this.loading = false;
  }

  /** The other city's day at the same place in the week, if it has one. */
  dayOf(s: Side, i: number): DayForecast | undefined {
    return s.days[i];
  }

  mine(): Side {
    return { place: this.place, f: this.forecast, days: buildDays(this.forecast.daily) };
  }

  t(c: number | null | undefined): string {
    return formatTemp(c, this.units);
  }

  icon(s: Side): string {
    return weatherIcon(s.f.current.weather_code, s.f.current.is_day !== 0);
  }

  label(s: Side): string {
    return weatherLabel(s.f.current.weather_code);
  }

  rows(a: Side, b: Side): { name: string; a: string; b: string }[] {
    const both = (fn: (s: Side) => string) => ({ a: fn(a), b: fn(b) });
    const uv = (s: Side) => Math.round(s.f.daily.uv_index_max?.[0] ?? 0);
    const rain = (s: Side) => `${s.f.daily.precipitation_probability_max?.[0] ?? 0}%`;
    const offset = (s: Side) => s.f.utc_offset_seconds;
    const diffH = offset(a) != null && offset(b) != null ? (offset(b)! - offset(a)!) / 3600 : null;
    const ahead =
      diffH == null || diffH === 0
        ? tr('Same time')
        : tr(diffH > 0 ? '{h} h ahead' : '{h} h behind', { h: Math.abs(diffH) });
    return [
      { name: tr('Feels like'), ...both((s) => this.t(s.f.current.apparent_temperature)) },
      { name: tr('Today'), ...both((s) => `${this.t(s.days[0]?.hiC)} / ${this.t(s.days[0]?.loC)}`) },
      { name: tr('Rain chance'), ...both(rain) },
      { name: tr('Wind'), ...both((s) => formatSpeed(s.f.current.wind_speed_10m, this.units)) },
      { name: tr('Humidity'), ...both((s) => `${s.f.current.relative_humidity_2m}%`) },
      { name: tr('UV peak'), ...both((s) => String(uv(s))) },
      { name: tr('Sunrise'), ...both((s) => clockTime(s.f.daily.sunrise?.[0])) },
      { name: tr('Sunset'), ...both((s) => clockTime(s.f.daily.sunset?.[0])) },
      {
        name: tr('Local time'),
        a: clockTime(a.f.current.time),
        b: `${clockTime(b.f.current.time)} (${ahead})`,
      },
    ];
  }

  ngOnDestroy() {
    this.destroy$.next();
    this.destroy$.complete();
  }
}
