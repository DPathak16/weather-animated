import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Input,
  NgZone,
  OnChanges,
  OnDestroy,
  ViewChild,
} from '@angular/core';

import { AmbientSoundService } from './ambient-sound.service';
import { DEFAULT_SCENE } from './scene-params';
import { SceneEngine } from './scene-engine';
import { SceneParams } from './scene-types';

/**
 * The full-screen animated sky behind the page. Runs its animation outside Angular so the
 * 60-frames-a-second loop never triggers change detection, and pauses by itself in hidden tabs.
 * With "reduce motion" turned on in the system settings it shows a still scene instead.
 */
@Component({
  selector: 'app-weather-scene',
  standalone: true,
  template: '<canvas #canvas aria-hidden="true"></canvas>',
  styles: [
    `
      :host {
        position: fixed;
        inset: 0;
        z-index: -1;
        display: block;
        background: #0d1433;
      }
      canvas {
        display: block;
        width: 100%;
        height: 100%;
      }
    `,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WeatherSceneComponent implements AfterViewInit, OnChanges, OnDestroy {
  @Input() params: SceneParams = DEFAULT_SCENE;
  @ViewChild('canvas', { static: true }) private canvasRef!: ElementRef<HTMLCanvasElement>;

  private engine?: SceneEngine;
  private frameId = 0;
  private lastTime = 0;
  private reducedMotion?: MediaQueryList;
  private resizeObserver?: ResizeObserver;

  constructor(
    private readonly zone: NgZone,
    private readonly sound: AmbientSoundService,
  ) {}

  ngAfterViewInit(): void {
    const canvas = this.canvasRef.nativeElement;
    const ctx = canvas.getContext('2d');
    if (!ctx) return; // No canvas support: the plain background colour stays.

    this.engine = new SceneEngine(ctx, this.params);
    this.engine.onLightning = (nearness) => this.sound.thunder(nearness);
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)');

    this.zone.runOutsideAngular(() => {
      this.resize();
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(canvas);
      this.reducedMotion?.addEventListener('change', this.restart);
      // The depth effect: the scene leans a little towards the mouse, or with the tilt of a phone.
      window.addEventListener('pointermove', this.onPointer, { passive: true });
      window.addEventListener('deviceorientation', this.onOrientation, { passive: true });
      this.start();
    });
  }

  ngOnChanges(): void {
    if (!this.engine) return; // The first params are used when the engine is created.
    this.engine.setParams(this.params);
    if (this.isStill()) {
      this.engine.snap();
      this.engine.render();
    }
  }

  ngOnDestroy(): void {
    this.stop();
    this.resizeObserver?.disconnect();
    this.reducedMotion?.removeEventListener('change', this.restart);
    window.removeEventListener('pointermove', this.onPointer);
    window.removeEventListener('deviceorientation', this.onOrientation);
    if (this.engine) this.engine.onLightning = undefined;
  }

  private isStill(): boolean {
    return !!this.reducedMotion?.matches;
  }

  private start(): void {
    const engine = this.engine;
    if (!engine) return;
    if (this.isStill()) {
      engine.snap();
      engine.render();
      return;
    }
    this.lastTime = performance.now();
    const loop = (now: number) => {
      engine.frame((now - this.lastTime) / 1000);
      this.lastTime = now;
      this.frameId = requestAnimationFrame(loop);
    };
    this.frameId = requestAnimationFrame(loop);
  }

  private stop(): void {
    cancelAnimationFrame(this.frameId);
    this.frameId = 0;
  }

  private readonly onPointer = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || this.isStill() || !this.engine) return;
    // Nearer layers move against the pointer, as if you were looking past them.
    this.engine.setTilt(-((e.clientX / window.innerWidth) * 2 - 1), -((e.clientY / window.innerHeight) * 2 - 1));
  };

  private readonly onOrientation = (e: DeviceOrientationEvent) => {
    if (e.gamma == null || e.beta == null || this.isStill() || !this.engine) return;
    // Held at about 45° is level; tilting 30° either way is as far as it goes.
    this.engine.setTilt(-e.gamma / 30, -(e.beta - 45) / 30);
  };

  private readonly restart = () => {
    this.stop();
    this.start();
  };

  private resize(): void {
    const canvas = this.canvasRef.nativeElement;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h || !this.engine) return;
    // Sharp on high-density screens, but capped so big retina screens don't do 9× the work.
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    this.engine.resize(w, h, dpr);
    this.engine.render();
  }
}
