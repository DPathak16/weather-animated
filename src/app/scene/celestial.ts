import { clamp, lerp, rand } from './scene-types';

/** Eases `current` toward `target`; `rate` is roughly how many times per second it closes the gap. */
export function ease(current: number, target: number, rate: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-rate * dt));
}

/** Where a body sits on its arc across the sky: low on the left at 0, highest at 0.5, low on the right at 1. */
export function arcPosition(arc: number, w: number, h: number): [number, number] {
  const horizon = h * 0.7;
  const top = h * 0.14;
  return [lerp(w * 0.12, w * 0.88, arc), horizon - Math.sin(arc * Math.PI) * (horizon - top)];
}

export class Sun {
  visibility = 0;
  target = 0;
  /** 0 at midday, up to 1 right at sunrise or sunset: makes the sun bigger and more orange. */
  warmth = 0;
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

  draw(ctx: CanvasRenderingContext2D): void {
    const vis = this.visibility;
    if (vis < 0.01) return;
    const [x, y] = arcPosition(this.arc, this.w, this.h);
    const r = clamp(Math.min(this.w, this.h) * 0.05, 24, 52) * (1 + this.warmth * 0.25);
    const warm = this.warmth;

    // Wide glow.
    const glow = ctx.createRadialGradient(x, y, r * 0.5, x, y, r * 7);
    glow.addColorStop(0, `rgba(255, ${Math.round(lerp(240, 190, warm))}, ${Math.round(lerp(200, 120, warm))}, ${0.55 * vis})`);
    glow.addColorStop(0.25, `rgba(255, ${Math.round(lerp(225, 160, warm))}, 140, ${0.18 * vis})`);
    glow.addColorStop(1, 'rgba(255, 210, 140, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x - r * 7, y - r * 7, r * 14, r * 14);

    // Slowly turning rays.
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(this.t * 0.04);
    const rays = 14;
    for (let i = 0; i < rays; i++) {
      const a = (i / rays) * Math.PI * 2;
      const len = r * (2.6 + 0.6 * Math.sin(this.t * 0.8 + i * 1.7));
      const spread = 0.07;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a - spread) * r * 1.15, Math.sin(a - spread) * r * 1.15);
      ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
      ctx.lineTo(Math.cos(a + spread) * r * 1.15, Math.sin(a + spread) * r * 1.15);
      ctx.closePath();
      ctx.fillStyle = `rgba(255, 236, 180, ${(0.07 + 0.04 * Math.sin(this.t * 1.3 + i)) * vis})`;
      ctx.fill();
    }
    ctx.restore();

    // Disc, breathing very slightly.
    const pulse = 1 + 0.015 * Math.sin(this.t * 1.4);
    const disc = ctx.createRadialGradient(x - r * 0.25, y - r * 0.25, r * 0.1, x, y, r * pulse);
    disc.addColorStop(0, `rgba(255, 252, 235, ${vis})`);
    disc.addColorStop(0.7, `rgba(255, ${Math.round(lerp(226, 170, warm))}, ${Math.round(lerp(120, 80, warm))}, ${vis})`);
    disc.addColorStop(1, `rgba(255, ${Math.round(lerp(196, 130, warm))}, ${Math.round(lerp(70, 50, warm))}, ${vis})`);
    ctx.fillStyle = disc;
    ctx.beginPath();
    ctx.arc(x, y, r * pulse, 0, Math.PI * 2);
    ctx.fill();
  }
}

export class Moon {
  visibility = 0;
  target = 0;
  phase = 0.5;
  private arc = 0.35;
  private arcTarget = 0.35;
  private w = 0;
  private h = 0;
  private readonly craters = [
    { x: -0.3, y: -0.2, r: 0.18 },
    { x: 0.25, y: 0.3, r: 0.13 },
    { x: 0.1, y: -0.42, r: 0.09 },
    { x: -0.12, y: 0.45, r: 0.08 },
    { x: 0.42, y: -0.05, r: 0.1 },
  ];

  resize(w: number, h: number): void {
    this.w = w;
    this.h = h;
  }

  setArc(arc: number, snap = false): void {
    this.arcTarget = arc;
    if (snap) this.arc = arc;
  }

  update(dt: number): void {
    this.visibility = ease(this.visibility, this.target, 2, dt);
    this.arc = ease(this.arc, this.arcTarget, 1.5, dt);
  }

  snap(): void {
    this.visibility = this.target;
    this.arc = this.arcTarget;
  }

  draw(ctx: CanvasRenderingContext2D): void {
    const vis = this.visibility;
    if (vis < 0.01) return;
    const [x, y] = arcPosition(this.arc, this.w, this.h);
    const r = clamp(Math.min(this.w, this.h) * 0.042, 20, 44);
    // A fuller moon glows more.
    const fullness = 1 - Math.abs(this.phase - 0.5) * 2;

    const glow = ctx.createRadialGradient(x, y, r, x, y, r * 6);
    glow.addColorStop(0, `rgba(190, 205, 255, ${(0.12 + 0.2 * fullness) * vis})`);
    glow.addColorStop(1, 'rgba(190, 205, 255, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x - r * 6, y - r * 6, r * 12, r * 12);

    // The unlit part, faintly visible.
    ctx.fillStyle = `rgba(150, 165, 205, ${0.14 * vis})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    // The lit part: one half of the disc plus or minus an elliptical terminator.
    const waxing = this.phase < 0.5;
    const k = Math.cos(this.phase * Math.PI * 2); // 1 new, 0 quarter, -1 full
    const bulgesRight = (waxing && k > 0) || (!waxing && k < 0);
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, r, -Math.PI / 2, Math.PI / 2, !waxing);
    if (bulgesRight) ctx.ellipse(x, y, r * Math.abs(k), r, 0, Math.PI / 2, -Math.PI / 2, true);
    else ctx.ellipse(x, y, r * Math.abs(k), r, 0, Math.PI / 2, (Math.PI * 3) / 2, false);
    ctx.closePath();
    const lit = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r);
    lit.addColorStop(0, `rgba(255, 255, 255, ${vis})`);
    lit.addColorStop(0.6, `rgba(225, 232, 255, ${vis})`);
    lit.addColorStop(1, `rgba(170, 182, 220, ${vis})`);
    ctx.fillStyle = lit;
    ctx.fill();
    ctx.clip();
    ctx.fillStyle = `rgba(140, 150, 190, ${0.35 * vis})`;
    for (const c of this.craters) {
      ctx.beginPath();
      ctx.arc(x + c.x * r, y + c.y * r, c.r * r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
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
