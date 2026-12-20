import type { MoonView } from '../core/moon';
import { clamp, lerp, makeCanvas, rand } from './scene-types';

/** Eases `current` toward `target`; `rate` is roughly how many times per second it closes the gap. */
export function ease(current: number, target: number, rate: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-rate * dt));
}

/** The same for an angle in radians, turning the short way round. */
export function easeAngle(current: number, target: number, rate: number, dt: number): number {
  const gap = Math.atan2(Math.sin(target - current), Math.cos(target - current));
  return current + gap * (1 - Math.exp(-rate * dt));
}

/**
 * Where a body sits on its arc across the sky: low at one side at 0, highest at 0.5, low at the
 * other side at 1. It rises on the left, or on the right when `mirrored` (south of the equator).
 */
export function arcPosition(arc: number, w: number, h: number, mirrored = false): [number, number] {
  const horizon = h * 0.7;
  const top = h * 0.14;
  const across = mirrored ? 1 - arc : arc;
  return [lerp(w * 0.12, w * 0.88, across), horizon - Math.sin(arc * Math.PI) * (horizon - top)];
}

export class Sun {
  visibility = 0;
  target = 0;
  /** 0 at midday, up to 1 right at sunrise or sunset: makes the sun bigger and more orange. */
  warmth = 0;
  mirrored = false;
  private arc = 0.35;
  private arcTarget = 0.35;
  private t = 0;
  private w = 0;
  private h = 0;

  resize(w: number, h: number): void {
    this.w = w;
    this.h = h;
  }

  setArc(arc: number, snap = false): void {
    this.arcTarget = arc;
    if (snap) this.arc = arc;
  }

  update(dt: number): void {
    this.t += dt;
    this.visibility = ease(this.visibility, this.target, 2, dt);
    this.arc = ease(this.arc, this.arcTarget, 1.5, dt);
  }

  snap(): void {
    this.visibility = this.target;
    this.arc = this.arcTarget;
  }

  /** Where the sun is drawn and how big, in CSS pixels. */
  geometry(): { x: number; y: number; r: number } {
    const [x, y] = arcPosition(this.arc, this.w, this.h, this.mirrored);
    return { x, y, r: clamp(Math.min(this.w, this.h) * 0.05, 24, 52) * (1 + this.warmth * 0.25) };
  }

  draw(ctx: CanvasRenderingContext2D): void {
    const vis = this.visibility;
    if (vis < 0.01) return;
    const { x, y, r } = this.geometry();
    const warm = this.warmth;
    const g = (a: number, b: number) => Math.round(lerp(a, b, warm));
    // The glow brightens and dims a little; the disc itself keeps its size and shape.
    const breathe = 1 + 0.06 * Math.sin(this.t * 0.7);

    // Wide, soft glow.
    const glow = ctx.createRadialGradient(x, y, r, x, y, r * 8);
    glow.addColorStop(0, `rgba(255, ${g(238, 190)}, ${g(196, 120)}, ${0.42 * vis * breathe})`);
    glow.addColorStop(0.22, `rgba(255, ${g(226, 165)}, ${g(150, 100)}, ${0.13 * vis * breathe})`);
    glow.addColorStop(1, 'rgba(255, 210, 140, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, r * 8, 0, Math.PI * 2);
    ctx.fill();

    // A bright corona hugging the disc.
    const corona = ctx.createRadialGradient(x, y, r * 0.95, x, y, r * 1.9);
    corona.addColorStop(0, `rgba(255, ${g(246, 214)}, ${g(214, 150)}, ${0.6 * vis})`);
    corona.addColorStop(1, `rgba(255, ${g(240, 200)}, ${g(190, 130)}, 0)`);
    ctx.fillStyle = corona;
    ctx.beginPath();
    ctx.arc(x, y, r * 1.9, 0, Math.PI * 2);
    ctx.fill();

    // The disc: a clean circle, a touch deeper in colour toward the rim.
    const disc = ctx.createRadialGradient(x, y, 0, x, y, r);
    disc.addColorStop(0, `rgba(255, 253, 244, ${vis})`);
    disc.addColorStop(0.72, `rgba(255, ${g(244, 204)}, ${g(196, 124)}, ${vis})`);
    disc.addColorStop(1, `rgba(255, ${g(222, 166)}, ${g(140, 84)}, ${vis})`);
    ctx.fillStyle = disc;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * The near side's darker "seas" (maria), as circles on a moon of radius 1, laid out as the moon
 * looks from the northern hemisphere with its north at the top: Mare Imbrium top left, Mare
 * Crisium near the right edge, Oceanus Procellarum down the left.
 */
const MARIA: ReadonlyArray<[number, number, number]> = [
  [-0.3, -0.42, 0.3], // Imbrium
  [-0.18, -0.3, 0.2],
  [0.13, -0.4, 0.2], // Serenitatis
  [0.24, -0.12, 0.22], // Tranquillitatis
  [0.4, 0.02, 0.15],
  [0.67, -0.3, 0.14], // Crisium
  [0.52, 0.2, 0.17], // Fecunditatis
  [0.33, 0.36, 0.12], // Nectaris
  [-0.56, -0.06, 0.3], // Procellarum
  [-0.47, 0.24, 0.24],
  [-0.64, -0.34, 0.2],
  [-0.36, 0.08, 0.16],
  [-0.18, 0.4, 0.2], // Nubium
  [-0.48, 0.48, 0.13], // Humorum
  [0.02, -0.14, 0.11], // Vaporum
  [-0.25, -0.72, 0.13], // Frigoris
  [0.06, -0.74, 0.12],
  [0.32, -0.68, 0.09],
];

/** Bright young craters: Tycho near the bottom, Copernicus and Kepler on the left. */
const BRIGHT_CRATERS: ReadonlyArray<[number, number, number]> = [
  [-0.12, 0.74, 0.06],
  [-0.32, -0.08, 0.05],
  [-0.56, -0.12, 0.04],
];

/** Pixels per CSS pixel in the moon's face texture: sharp on high-density screens. */
const FACE_SCALE = 2;

/** Paints the full moon's face once, to be turned and clipped to the phase every frame. */
function paintMoonFace(r: number): HTMLCanvasElement {
  const size = Math.ceil(r * 2 * FACE_SCALE);
  const [canvas, g] = makeCanvas(size, size);
  g.scale(FACE_SCALE, FACE_SCALE);
  g.translate(r, r);

  const base = g.createRadialGradient(0, 0, 0, 0, 0, r);
  base.addColorStop(0, '#fbf8f0');
  base.addColorStop(0.7, '#eeeadf');
  base.addColorStop(1, '#cdc8bc');
  g.fillStyle = base;
  g.beginPath();
  g.arc(0, 0, r, 0, Math.PI * 2);
  g.fill();
  g.clip();

  const spot = (mx: number, my: number, mr: number, color: string, alpha: number) => {
    const cx = mx * r;
    const cy = my * r;
    const sr = mr * r;
    const s = g.createRadialGradient(cx, cy, 0, cx, cy, sr);
    s.addColorStop(0, `rgba(${color}, ${alpha})`);
    s.addColorStop(0.45, `rgba(${color}, ${alpha * 0.8})`);
    s.addColorStop(1, `rgba(${color}, 0)`);
    g.fillStyle = s;
    g.beginPath();
    g.arc(cx, cy, sr, 0, Math.PI * 2);
    g.fill();
  };
  // Overlapping soft patches, blurred together so they read as seas rather than spots.
  g.filter = `blur(${Math.max(1, r * 0.05).toFixed(1)}px)`;
  for (const [mx, my, mr] of MARIA) spot(mx, my, mr, '118, 124, 144', 0.24);
  g.filter = 'none';
  for (const [mx, my, mr] of BRIGHT_CRATERS) spot(mx, my, mr, '255, 255, 255', 0.5);
  return canvas;
}

/**
 * Adds the lit part of a moon of radius `r` to the current path, lit side to the right: the
 * right half of the disc, then back along the terminator, an ellipse that cuts into that half
 * for a crescent and bulges past it for a gibbous moon.
 */
export function addLitShape(ctx: CanvasRenderingContext2D, r: number, fraction: number): void {
  const k = 1 - 2 * clamp(fraction, 0, 1); // 1 new, 0 half, -1 full
  ctx.moveTo(0, -r);
  ctx.arc(0, 0, r, -Math.PI / 2, Math.PI / 2);
  ctx.ellipse(0, 0, r * Math.abs(k), r, 0, Math.PI / 2, -Math.PI / 2, k > 0);
  ctx.closePath();
}

export class Moon {
  /** How much of the moon shows, 0 to 1: depends on the weather, its height and daylight. */
  visibility = 0;
  target = 0;
  /** 0 at night, 1 by day (eased): by day the moon is pale, with no glow or earthshine. */
  daylight = 0;
  daylightTarget = 0;
  mirrored = false;
  private view: MoonView = { fraction: 0.75, phase: 0.35, litAngle: 0, faceAngle: 0, arc: 0.5, altitude: 45 };
  private shown = { arc: 0.5, fraction: 0.75, litAngle: 0, faceAngle: 0 };
  private w = 0;
  private h = 0;
  private r = 0;
  private face?: HTMLCanvasElement;

  resize(w: number, h: number): void {
    this.w = w;
    this.h = h;
    const r = Math.round(clamp(Math.min(w, h) * 0.048, 22, 50));
    if (r !== this.r || !this.face) {
      this.r = r;
      this.face = paintMoonFace(r);
    }
  }

  /** The real moon to show: shape, tilt and place in the sky. */
  setView(view: MoonView): void {
    this.view = view;
  }

  update(dt: number): void {
    this.visibility = ease(this.visibility, this.target, 2, dt);
    this.daylight = ease(this.daylight, this.daylightTarget, 1.5, dt);
    // While it can't be seen it goes straight to where it really is, instead of gliding there.
    if (this.visibility < 0.02) {
      this.jump();
      return;
    }
    const s = this.shown;
    const v = this.view;
    // Going down: it fades where it is rather than sliding across to the other horizon.
    if (v.arc >= -0.05 && v.arc <= 1.05) s.arc = ease(s.arc, v.arc, 1.5, dt);
    s.fraction = ease(s.fraction, v.fraction, 1.5, dt);
    s.litAngle = easeAngle(s.litAngle, v.litAngle, 1.5, dt);
    s.faceAngle = easeAngle(s.faceAngle, v.faceAngle, 1.5, dt);
  }

  snap(): void {
    this.visibility = this.target;
    this.daylight = this.daylightTarget;
    this.jump();
  }

  /** Where the moon is drawn and how big, in CSS pixels. */
  geometry(): { x: number; y: number; r: number } {
    const [x, y] = arcPosition(clamp(this.shown.arc, -0.1, 1.1), this.w, this.h, this.mirrored);
    return { x, y, r: this.r };
  }

  draw(ctx: CanvasRenderingContext2D): void {
    const vis = this.visibility;
    if (vis < 0.01 || !this.face) return;
    const { x, y, r } = this.geometry();
    const { fraction, litAngle, faceAngle } = this.shown;
    const night = 1 - this.daylight;

    // Glow: the fuller the moon, the brighter. Daylight washes it out.
    if (night > 0.02) {
      const a = (0.06 + 0.24 * fraction) * vis * night;
      const glow = ctx.createRadialGradient(x, y, r * 0.9, x, y, r * 6);
      glow.addColorStop(0, `rgba(200, 212, 255, ${a})`);
      glow.addColorStop(0.35, `rgba(190, 205, 255, ${a * 0.3})`);
      glow.addColorStop(1, 'rgba(190, 205, 255, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, r * 6, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(litAngle);

    // Earthshine: the dark part, faintly lit by sunlight bouncing off the Earth. Clearest
    // around a crescent; invisible by day.
    if (night > 0.02) {
      ctx.beginPath();
      ctx.moveTo(r, 0);
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.closePath();
      addLitShape(ctx, r, fraction);
      const earthshine = 0.02 + 0.07 * clamp((0.5 - fraction) / 0.4, 0, 1);
      ctx.fillStyle = `rgba(150, 165, 210, ${earthshine * vis * night})`;
      ctx.fill('evenodd');
    }

    // The lit part: the moon's face, turned as it really is in the sky, clipped to the phase.
    ctx.beginPath();
    addLitShape(ctx, r, fraction);
    ctx.clip();
    ctx.globalAlpha = vis;
    ctx.rotate(faceAngle - litAngle);
    const size = this.face.width / FACE_SCALE;
    ctx.drawImage(this.face, -r, -r, size, size);
    ctx.rotate(litAngle - faceAngle);

    // Near the terminator the sun is low over the ground, so it's dimmer. The dark part casts a
    // soft blurred shadow across that edge (the dark part itself is outside the clip, unseen).
    const shade = clamp((fraction - 0.04) / 0.2, 0, 1) * clamp((0.985 - fraction) / 0.045, 0, 1);
    if (shade > 0) {
      const t = ctx.getTransform();
      ctx.beginPath();
      ctx.moveTo(r, 0);
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.closePath();
      addLitShape(ctx, r, fraction);
      ctx.globalAlpha = 1;
      ctx.fillStyle = 'rgb(22, 26, 48)';
      ctx.shadowColor = `rgba(22, 26, 48, ${0.5 * shade * vis})`;
      // Shadow blur ignores the canvas transform, so it's given in device pixels.
      ctx.shadowBlur = r * 0.3 * Math.hypot(t.a, t.b);
      ctx.fill('evenodd');
    }
    ctx.restore();
  }

  private jump(): void {
    const v = this.view;
    this.shown = { arc: v.arc, fraction: v.fraction, litAngle: v.litAngle, faceAngle: v.faceAngle };
  }
}

interface Star {
  x: number;
  y: number;
  r: number;
  base: number;
  speed: number;
  phase: number;
}

interface ShootingStar {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
}

export class Stars {
  visibility = 0;
  target = 0;
  private stars: Star[] = [];
  private shooting: ShootingStar | null = null;
  private nextShootingStar = rand(4, 10);
  private t = 0;
  private w = 0;
  private h = 0;

  resize(w: number, h: number): void {
    this.w = w;
    this.h = h;
    const count = Math.round(clamp((w * h) / 4500, 80, 420));
    this.stars = Array.from({ length: count }, () => ({
      x: Math.random() * w,
      // Thicker near the top of the sky.
      y: h * 0.72 * Math.pow(Math.random(), 1.4),
      r: Math.random() < 0.12 ? rand(1.1, 1.7) : rand(0.4, 1),
      base: rand(0.35, 0.95),
      speed: rand(0.6, 2.2),
      phase: rand(0, Math.PI * 2),
    }));
  }

  update(dt: number): void {
    this.t += dt;
    this.visibility = ease(this.visibility, this.target, 1.5, dt);

    if (this.shooting) {
      const s = this.shooting;
      s.age += dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.age > s.life) this.shooting = null;
    } else if (this.visibility > 0.6) {
      this.nextShootingStar -= dt;
      if (this.nextShootingStar <= 0) {
        const speed = rand(700, 1000);
        const angle = rand(0.25, 0.5);
        const leftToRight = Math.random() < 0.5;
        this.shooting = {
          x: rand(0.15, 0.85) * this.w,
          y: rand(0.05, 0.3) * this.h,
          vx: Math.cos(angle) * speed * (leftToRight ? 1 : -1),
          vy: Math.sin(angle) * speed,
          age: 0,
          life: rand(0.6, 1),
        };
        this.nextShootingStar = rand(6, 14);
      }
    }
  }

  snap(): void {
    this.visibility = this.target;
  }

  draw(ctx: CanvasRenderingContext2D): void {
    const vis = this.visibility;
    if (vis < 0.01) return;
    ctx.fillStyle = '#ffffff';
    for (const s of this.stars) {
      ctx.globalAlpha = s.base * (0.55 + 0.45 * Math.sin(this.t * s.speed + s.phase)) * vis;
      if (s.r < 0.8) {
        ctx.fillRect(s.x, s.y, s.r * 1.6, s.r * 1.6);
      } else {
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    const s = this.shooting;
    if (s) {
      const fade = Math.sin((s.age / s.life) * Math.PI) * vis;
      const tailX = s.x - s.vx * 0.12;
      const tailY = s.y - s.vy * 0.12;
      const g = ctx.createLinearGradient(s.x, s.y, tailX, tailY);
      g.addColorStop(0, `rgba(255, 255, 255, ${0.9 * fade})`);
      g.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.strokeStyle = g;
      ctx.lineWidth = 1.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(tailX, tailY);
      ctx.stroke();
    }
  }
}
