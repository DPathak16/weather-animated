import {
  AfterViewInit,
  ChangeDetectorRef,
  Component,
  ElementRef,
  Input,
  NgZone,
  OnChanges,
  OnDestroy,
  ViewChild,
  ViewEncapsulation,
} from '@angular/core';
import { HttpClient } from '@angular/common/http';
import type * as Leaflet from 'leaflet';
import { firstValueFrom } from 'rxjs';

import { TrPipe, t } from '../core/i18n';
import { RADAR_MAX_ZOOM, RadarFrame, RainViewerMaps, radarFrames, radarLabel, radarTiles } from '../core/radar';

const STEP_MS = 550;
/** How long the latest picture stays before the loop starts again, in steps. */
const HOLD_STEPS = 4;
const RELOAD_MS = 10 * 60_000;
const RADAR_OPACITY = 0.8;

/**
 * An animated map of rain and snow over the last two hours, from RainViewer, on an
 * OpenStreetMap map, darkened. Leaflet and its styles load only when this part of the page is reached.
 */
@Component({
  selector: 'app-radar',
  standalone: true,
  imports: [TrPipe],
  // Leaflet's own styles, loaded with this component only; they must reach the map's elements.
  styleUrl: '../../../node_modules/leaflet/dist/leaflet.css',
  encapsulation: ViewEncapsulation.None,
  template: `
    <section class="glass rounded-3xl p-5 sm:px-6" aria-labelledby="radar-title">
      <div class="flex items-center gap-3">
        <h2 id="radar-title" class="flex items-center gap-1 text-xs font-semibold uppercase tracking-wider text-white/60">
          <svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><path d="M12 12 18.5 5.5" /></svg>
          {{ 'Rain radar' | tr }}
        </h2>
        <span class="ml-auto text-xs tabular-nums text-white/75">{{ label }}</span>
      </div>
      <div
        #map
        class="radar-map relative mt-3 h-72 overflow-hidden rounded-2xl bg-slate-900/70 sm:h-96"
        role="region"
        [attr.aria-label]="'Map of rain and snow around {city}' | tr: { city: name }"
      ></div>
      @if (status) {
        <p class="mt-2 text-sm text-white/80">{{ status }}</p>
      }
      @if (frames.length > 1) {
        <div class="mt-3 flex items-center gap-3">
          <button
            type="button"
            class="grid size-9 shrink-0 place-items-center rounded-full bg-white/15 transition hover:bg-white/25"
            [attr.aria-label]="(playing ? 'Pause the radar' : 'Play the radar') | tr"
            (click)="toggle()"
          >
            @if (playing) {
              <svg class="size-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></svg>
            } @else {
              <svg class="size-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l11-6.5a1 1 0 0 0 0-1.72l-11-6.5A1 1 0 0 0 8 5.5Z" /></svg>
            }
          </button>
          <input
            type="range"
            class="range flex-1"
            min="0"
            [max]="frames.length - 1"
            [value]="index"
            [attr.aria-label]="'Radar time' | tr"
            [attr.aria-valuetext]="label"
            (input)="seek($event)"
          />
        </div>
      }
      <p class="mt-2 text-[11px] text-white/55">
        {{ 'The last two hours, every 10 minutes. Where there’s no weather radar nearby, the map stays clear.' | tr }}
      </p>
    </section>
  `,
  styles: `
    .radar-map .leaflet-container { background: transparent; font: inherit; }
    .radar-map .radar-base { filter: invert(1) hue-rotate(180deg) brightness(0.8) contrast(0.85) saturate(0.5); }
    .radar-map .leaflet-control-attribution { background: rgba(15, 23, 42, 0.7); color: rgba(255, 255, 255, 0.7); font-size: 10px; }
    .radar-map .leaflet-control-attribution a { color: rgba(186, 230, 253, 0.9); }
    .radar-map .leaflet-bar a { background: rgba(15, 23, 42, 0.8); color: #fff; border-color: rgba(255, 255, 255, 0.15); }
    .radar-map .leaflet-bar a:hover { background: rgba(30, 41, 59, 0.95); }
  `,
})
export class RadarComponent implements AfterViewInit, OnChanges, OnDestroy {
  @Input({ required: true }) lat!: number;
  @Input({ required: true }) lon!: number;
  @Input() name = '';
  /** The place's offset from UTC, for the times shown. */
  @Input() offset = 0;

  @ViewChild('map') private mapEl!: ElementRef<HTMLDivElement>;

  frames: RadarFrame[] = [];
  index = 0;
  playing = false;
  label = '';
  status = '';

  private L?: typeof Leaflet;
  private map?: Leaflet.Map;
  private marker?: Leaflet.CircleMarker;
  private layers: Leaflet.TileLayer[] = [];
  private timer?: ReturnType<typeof setInterval>;
  private reloadTimer?: ReturnType<typeof setInterval>;
  private hold = 0;
  private visible = true;
  private observer?: IntersectionObserver;
  private destroyed = false;

  constructor(
    private readonly http: HttpClient,
    private readonly zone: NgZone,
    private readonly cdr: ChangeDetectorRef,
  ) {}

  ngAfterViewInit() {
    this.zone.runOutsideAngular(() => void this.init());
  }

  ngOnChanges() {
    if (!this.map || !this.marker) return;
    this.map.setView([this.lat, this.lon], this.map.getZoom());
    this.marker.setLatLng([this.lat, this.lon]);
    this.showFrame(this.index);
  }

  ngOnDestroy() {
    this.destroyed = true;
    this.stop();
    clearInterval(this.reloadTimer);
    this.observer?.disconnect();
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.map?.remove();
  }

  toggle() {
    if (this.playing) this.stop();
    else this.play(true);
  }

  seek(e: Event) {
    this.stop();
    this.showFrame(Number((e.target as HTMLInputElement).value));
  }

  private async init() {
    const mod = await import('leaflet');
    if (this.destroyed) return;
    const L = ((mod as unknown as { default?: typeof Leaflet }).default ?? mod) as typeof Leaflet;
    this.L = L;
    const map = L.map(this.mapEl.nativeElement, {
      center: [this.lat, this.lon],
      zoom: 6,
      minZoom: 3,
      maxZoom: 9,
      scrollWheelZoom: false,
      worldCopyJump: true,
    });
    this.map = map;
    // OpenStreetMap's own map, turned dark to sit with the sky (see the styles below).
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      className: 'radar-base',
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);
    this.marker = L.circleMarker([this.lat, this.lon], {
      radius: 6,
      color: '#ffffff',
      weight: 2,
      fillColor: '#38bdf8',
      fillOpacity: 1,
      pane: 'markerPane',
    }).addTo(map);

    this.observer = new IntersectionObserver(([entry]) => {
      this.visible = entry.isIntersecting;
      if (!this.visible) this.stop();
    });
    this.observer.observe(this.mapEl.nativeElement);
    document.addEventListener('visibilitychange', this.onVisibility);

    await this.loadFrames();
    this.reloadTimer = setInterval(() => void this.loadFrames(), RELOAD_MS);
  }

  private async loadFrames() {
    const L = this.L;
    const map = this.map;
    if (!L || !map) return;
    let maps: RainViewerMaps | null = null;
    try {
      maps = await firstValueFrom(this.http.get<RainViewerMaps>('https://api.rainviewer.com/public/weather-maps.json'));
    } catch {
      maps = null;
    }
    if (this.destroyed) return;
    const frames = radarFrames(maps);
    if (!maps || !frames.length) {
      this.status = navigator.onLine ? t('The radar isn’t available right now.') : t('The radar needs an internet connection.');
      this.update();
      return;
    }
    const wasPlaying = this.playing || !this.layers.length;
    this.stop();
    for (const layer of this.layers) layer.remove();
    this.frames = frames;
    // Every frame's tiles load up front, hidden, so the loop runs without gaps.
    this.layers = frames.map((f) =>
      L.tileLayer(radarTiles(maps!.host, f), {
        opacity: 0,
        zIndex: 10,
        maxNativeZoom: RADAR_MAX_ZOOM,
        maxZoom: 9,
        attribution: 'Radar <a href="https://www.rainviewer.com/api.html">RainViewer</a>',
      }).addTo(map),
    );
    this.status = '';
    this.showFrame(frames.length - 1);
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (wasPlaying && !still) this.play();
  }

  private showFrame(i: number) {
    if (!this.frames.length) return;
    this.index = Math.max(0, Math.min(this.frames.length - 1, i));
    this.layers.forEach((layer, k) => layer.setOpacity(k === this.index ? RADAR_OPACITY : 0));
    this.label = radarLabel(this.frames[this.index], this.offset, Date.now());
    this.update();
  }

  /** Starts the loop. On its own it first lingers on the latest picture; pressing Play moves on at once. */
  private play(now = false) {
    if (this.frames.length < 2) return;
    this.stop();
    this.playing = true;
    this.hold = now ? HOLD_STEPS : 0;
    this.zone.runOutsideAngular(() => {
      this.timer = setInterval(() => {
        if (!this.visible || document.hidden) return;
        if (this.index === this.frames.length - 1 && this.hold < HOLD_STEPS) {
          this.hold++;
          return;
        }
        this.hold = 0;
        this.showFrame((this.index + 1) % this.frames.length);
      }, STEP_MS);
    });
    this.update();
  }

  private stop() {
    clearInterval(this.timer);
    this.timer = undefined;
    if (this.playing) {
      this.playing = false;
      this.update();
    }
  }

  private readonly onVisibility = () => {
    if (document.hidden) return;
    this.showFrame(this.index);
  };

  /** Updates just this card, without checking the whole page. */
  private update() {
    if (!this.destroyed) this.cdr.detectChanges();
  }
}
