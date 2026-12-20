import { Moon, Stars, Sun } from './celestial';
import { CloudStyle, Clouds } from './clouds';
import { Fog } from './fog';
import { GlassDrops } from './glass';
import { Lightning } from './lightning';
import { Rain, Snow } from './precipitation';
import { DEFAULT_SCENE, cloudCover, precipitationLevel } from './scene-params';
import { SceneParams, clamp, hex, mixRgb } from './scene-types';
import { Palette, drawSky, horizonGlow, makeShade, mixPalette, skyPalette } from './sky';

const OVERCAST_OR_FOG = [3, 45, 48];
/** Freezing drizzle and freezing rain: rain with a few ice pellets mixed in. */
const FREEZING = [56, 57, 66, 67];

/** How much sunrise or sunset colours the clouds by day. */
const cloudGlow = (p: SceneParams): number => (p.isNight ? 0 : horizonGlow(p.arc, 0.12));

function cloudStyle(p: SceneParams): CloudStyle {
  if (p.isNight) {
    return p.theme === 'night'
      ? { light: hex('#4a5574'), shadow: hex('#161c30') }
      : { light: hex('#3a4258'), shadow: hex('#10141f') };
  }
  let style: CloudStyle;
  if (p.theme === 'thunder') style = { light: hex('#6e7684'), shadow: hex('#252a33') };
  else if (p.theme === 'rain' || p.theme === 'snow') style = { light: hex('#b5bfca'), shadow: hex('#5d6875') };
  else if (OVERCAST_OR_FOG.includes(p.code)) style = { light: hex('#dfe5ec'), shadow: hex('#8a97a6') };
  else style = { light: hex('#ffffff'), shadow: hex('#b8c6d8') };

  // Peach tops and mauve undersides near sunrise and sunset.
  const glow = cloudGlow(p) * (p.theme === 'clear' || p.theme === 'cloudy' ? 0.85 : 0.35);
  return {
    light: mixRgb(style.light, hex('#ffc9a3'), glow),
    shadow: mixRgb(style.shadow, hex('#8a5a78'), glow),
  };
}

/**
 * Draws the animated sky on a canvas. The sun, moon, stars and sky colour glide to their new
 * state when the weather changes; clouds, rain, snow, lightning and fog fade out and back in.
 */
export class SceneEngine {
  readonly sun = new Sun();
  readonly moon = new Moon();
  readonly stars = new Stars();
  readonly clouds = new Clouds();
  readonly rain = new Rain();
  readonly snow = new Snow();
  readonly glass = new GlassDrops();
  readonly lightning = new Lightning();
  readonly fog = new Fog();

  private w = 0;
  private h = 0;
  private params: SceneParams;
  /** New weather waiting for the current weather layers to finish fading out. */
  private pending: SceneParams | null = null;
  private weatherOpacity = 1;
  private sky: Palette;
  private skyTarget: Palette;
  private shade: CanvasGradient[] = [];

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    initial: SceneParams = DEFAULT_SCENE,
  ) {
    this.params = initial;
    this.sky = this.skyTarget = skyPalette(initial);
    this.setCelestial(initial);
    this.configureWeather(initial);
    this.snap();
  }

  /** Called on every lightning strike with how close it was (0 to 1). */
  set onLightning(handler: ((nearness: number) => void) | undefined) {
    this.lightning.onStrike = handler;
  }

  resize(w: number, h: number, dpr: number): void {
    this.w = w;
    this.h = h;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const layer of [this.sun, this.moon, this.stars, this.clouds, this.rain, this.snow, this.glass, this.lightning, this.fog]) {
      layer.resize(w, h);
    }
    this.shade = makeShade(this.ctx, w, h);
  }

  setParams(p: SceneParams): void {
    const current = this.pending ?? this.params;
    this.setCelestial(p);
    this.skyTarget = skyPalette(p);

    const sameWeather =
      current.theme === p.theme &&
      current.isNight === p.isNight &&
      current.code === p.code &&
      // Clouds are recoloured near sunrise and sunset, which means rebuilding them.
      Math.abs(cloudGlow(current) - cloudGlow(p)) < 0.15;
    if (!sameWeather) {
      this.pending = p;
      return;
    }
    // Same kind of weather somewhere else: adjust the wind in place, no fade needed.
    this.clouds.setWind(p.windKmh);
    this.rain.setWind(p.windKmh);
    this.snow.setWind(p.windKmh);
    if (this.pending) this.pending = p;
    else this.params = p;
  }

  /** Jumps straight to the target state, with no transition. Used when motion is reduced. */
  snap(): void {
    if (this.pending) {
      this.params = this.pending;
      this.pending = null;
      this.configureWeather(this.params);
    }
    this.weatherOpacity = 1;
    this.sky = this.skyTarget;
    this.sun.snap();
    this.moon.snap();
    this.stars.snap();
    this.snow.settle();
    this.applyWeatherOpacity();
  }

  /** Advances the scene by `dt` seconds and draws it. */
  frame(dt: number): void {
    // After a pause (a hidden tab, a slow frame), carry on smoothly instead of jumping.
    dt = Math.min(Math.max(dt, 0), 0.05);

    if (this.pending) {
      this.weatherOpacity -= dt * 2.5;
      if (this.weatherOpacity <= 0) {
        this.weatherOpacity = 0;
        this.params = this.pending;
        this.pending = null;
        this.configureWeather(this.params);
      }
    } else if (this.weatherOpacity < 1) {
      this.weatherOpacity = Math.min(1, this.weatherOpacity + dt * 1.2);
    }
    this.applyWeatherOpacity();
    this.sky = mixPalette(this.sky, this.skyTarget, 1 - Math.exp(-dt * 2.5));

    this.sun.update(dt);
    this.moon.update(dt);
    this.stars.update(dt);
    this.clouds.update(dt);
    this.rain.update(dt);
    this.snow.update(dt);
    this.glass.update(dt);
    this.lightning.update(dt);
    this.fog.update(dt);
    this.render();
  }

  /** Draws the scene as it is now, without moving anything. */
  render(): void {
    const { ctx, w, h } = this;
    if (!w || !h) return;
    drawSky(ctx, w, h, this.sky);
    this.stars.draw(ctx);
    this.moon.draw(ctx);
    this.sun.draw(ctx);
    this.clouds.draw(ctx);
    this.lightning.drawBolt(ctx);
    this.fog.draw(ctx);
    this.rain.draw(ctx);
    this.snow.draw(ctx);
    this.lightning.drawFlash(ctx);
    for (const g of this.shade) {
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
    // On the "window" in front of everything: frost at the edges, raindrops on the glass.
    this.snow.drawFrost(ctx);
    this.glass.draw(ctx);
  }

  private applyWeatherOpacity(): void {
    const o = this.weatherOpacity;
    this.clouds.opacity = this.rain.opacity = this.snow.opacity = this.glass.opacity = o;
    this.lightning.opacity = this.fog.opacity = o;
  }

  /** The sun, moon and stars move smoothly to match the new weather and time of day. */
  private setCelestial(p: SceneParams): void {
    const veiled = OVERCAST_OR_FOG.includes(p.code);
    this.sun.mirrored = this.moon.mirrored = p.mirrored;
    this.sun.target = p.isNight ? 0 : p.code <= 1 ? 1 : p.code === 2 ? 0.85 : veiled ? 0.15 : 0;
    this.sun.warmth = horizonGlow(p.arc, 0.12);
    this.sun.setArc(p.arc);

    // The real moon: only while it's above the horizon, fading in as it rises. By day only a
    // fairly full moon shows, pale against the blue; behind thick cloud there's just a glimmer.
    const m = p.moon;
    const up = clamp((m.altitude + 1) / 4, 0, 1);
    const throughCloud = p.code <= 2 ? 1 : veiled && p.isNight ? 0.12 : 0;
    const byDay = 0.7 * clamp((m.fraction - 0.12) / 0.3, 0, 1);
    this.moon.target = up * throughCloud * (p.isNight ? 1 : byDay);
    this.moon.daylightTarget = p.isNight ? 0 : 1;
    this.moon.setView(m);
    this.stars.target = !p.isNight ? 0 : p.code <= 1 ? 1 : p.code === 2 ? 0.6 : 0;
  }

  private configureWeather(p: SceneParams): void {
    const level = precipitationLevel(p.code);
    const snowing = p.theme === 'snow';
    const freezing = FREEZING.includes(p.code);
    const rainLevel = snowing ? 0 : level;
    this.clouds.configure(cloudCover(p.code), cloudStyle(p), p.windKmh);
    this.rain.configure(rainLevel, p.windKmh, p.isNight);
    this.snow.configure(snowing ? Math.max(level, 1) : freezing ? 1 : 0, p.windKmh, p.isNight, freezing);
    this.glass.configure(rainLevel, p.isNight);
    this.lightning.configure(p.theme === 'thunder');
    this.fog.configure(p.theme === 'fog', p.isNight);
  }
}
