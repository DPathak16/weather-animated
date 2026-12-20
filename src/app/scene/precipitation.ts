import { clamp, lerp, rand } from './scene-types';

/** Particle counts for light, moderate and heavy, on a 1280 × 800 screen; scaled by screen area. */
function particleCount(perLevel: readonly number[], level: number, w: number, h: number): number {
  return Math.round(perLevel[level] * clamp((w * h) / (1280 * 800), 0.35, 1.6));
}

/** Splits particles into three depth bands so each band can be drawn in one batch. */
function band(depth: number): 0 | 1 | 2 {
  return depth < 0.53 ? 0 : depth < 0.77 ? 1 : 2;
}

interface Drop {
  x: number;
  y: number;
  len: number;
  speed: number;
  depth: number;
  /** Where this drop lands: far drops land higher up the screen. */
  ground: number;
}

interface Splash {
  x: number;
  y: number;
  age: number;
  size: number;
}

export class Rain {
  opacity = 1;
  private bands: Drop[][] = [[], [], []];
  private splashes: Splash[] = [];
  private level = 0;
  private slant = 0.15;
  private night = false;
  private w = 0;
  private h = 0;

  configure(level: number, windKmh: number, night: boolean): void {
    this.level = level;
    this.night = night;
    this.setWind(windKmh);
    this.build();
  }

  setWind(windKmh: number): void {
    this.slant = clamp(0.08 + windKmh / 90, 0.08, 0.6);
  }

  resize(w: number, h: number): void {
    this.w = w;
    this.h = h;
    this.build();
  }

  private build(): void {
    this.bands = [[], [], []];
    this.splashes = [];
    const count = particleCount([0, 110, 240, 420], this.level, this.w, this.h);
    for (let i = 0; i < count; i++) {
      const drop = this.reset({ depth: rand(0.3, 1) } as Drop, true);
      this.bands[band(drop.depth)].push(drop);
    }
  }

  /** Starts a drop again above the screen (or anywhere, when first filling the sky). Keeps its depth. */
  private reset(d: Drop, anywhere: boolean): Drop {
    d.len = lerp(9, 24, d.depth);
    d.speed = lerp(650, 1200, d.depth);
    d.ground = this.h - (1 - d.depth) * this.h * 0.25;
    d.y = anywhere ? rand(-this.h * 0.2, d.ground) : rand(-this.h * 0.3, -20);
    // Start further left when the wind slants the rain, so the left edge isn't empty.
    d.x = rand(-this.slant * this.h, this.w);
    return d;
  }

  update(dt: number): void {
    for (const drops of this.bands) {
      for (const d of drops) {
        d.y += d.speed * dt;
        d.x += d.speed * this.slant * dt;
        if (d.y >= d.ground) {
          if (d.depth > 0.6 && this.splashes.length < 90) {
            this.splashes.push({ x: d.x, y: d.ground, age: 0, size: lerp(3, 7, d.depth) });
          }
          this.reset(d, false);
        }
      }
    }
    for (const s of this.splashes) s.age += dt;
    this.splashes = this.splashes.filter((s) => s.age < 0.3);
  }

  draw(ctx: CanvasRenderingContext2D): void {
    if (this.opacity < 0.01 || !this.level) return;
    const color = this.night ? '170, 185, 215' : '210, 225, 245';
    const alpha = [0.22, 0.36, 0.52];
    const width = [0.8, 1.1, 1.5];
    ctx.lineCap = 'round';
    this.bands.forEach((drops, i) => {
      ctx.strokeStyle = `rgba(${color}, ${alpha[i] * this.opacity})`;
      ctx.lineWidth = width[i];
      ctx.beginPath();
      for (const d of drops) {
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x - this.slant * d.len, d.y - d.len);
      }
      ctx.stroke();
    });

    ctx.lineWidth = 1;
    for (const s of this.splashes) {
      const t = s.age / 0.3;
      ctx.strokeStyle = `rgba(${color}, ${0.45 * (1 - t) * this.opacity})`;
      ctx.beginPath();
      ctx.ellipse(s.x, s.y, s.size * (0.4 + t), s.size * 0.3 * (0.4 + t), 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

interface Flake {
  x: number;
  y: number;
  r: number;
  speed: number;
  sway: number;
  swaySpeed: number;
  phase: number;
  depth: number;
}

export class Snow {
  opacity = 1;
  private bands: Flake[][] = [[], [], []];
  private level = 0;
  private drift = 0;
  private night = false;
  private t = 0;
  private w = 0;
  private h = 0;

  configure(level: number, windKmh: number, night: boolean): void {
    this.level = level;
    this.night = night;
    this.setWind(windKmh);
    this.build();
  }

  setWind(windKmh: number): void {
    this.drift = clamp(windKmh, 0, 80) * 0.7;
  }

  resize(w: number, h: number): void {
    this.w = w;
    this.h = h;
    this.build();
  }

  private build(): void {
    this.bands = [[], [], []];
    const count = particleCount([0, 70, 150, 260], this.level, this.w, this.h);
    for (let i = 0; i < count; i++) {
      const depth = rand(0.3, 1);
      const flake: Flake = {
        x: rand(0, this.w),
        y: rand(-10, this.h),
        r: lerp(0.8, 3.2, depth),
        speed: lerp(25, 80, depth),
        sway: rand(8, 28) * depth,
        swaySpeed: rand(0.6, 1.6),
        phase: rand(0, Math.PI * 2),
        depth,
      };
      this.bands[band(depth)].push(flake);
    }
  }

  update(dt: number): void {
    this.t += dt;
    for (const flakes of this.bands) {
      for (const f of flakes) {
        f.y += f.speed * dt;
        f.x += this.drift * f.depth * dt;
        if (f.y > this.h + f.r) {
          f.y = -f.r - rand(0, 40);
          f.x = rand(0, this.w);
        }
        if (f.x > this.w + 30) f.x -= this.w + 60;
      }
    }
  }

  draw(ctx: CanvasRenderingContext2D): void {
    if (this.opacity < 0.01 || !this.level) return;
    const alpha = [0.45, 0.7, 0.92];
    this.bands.forEach((flakes, i) => {
      ctx.fillStyle = `rgba(255, 255, 255, ${alpha[i] * (this.night ? 0.7 : 1) * this.opacity})`;
      ctx.beginPath();
      for (const f of flakes) {
        const x = f.x + Math.sin(this.t * f.swaySpeed + f.phase) * f.sway;
        ctx.moveTo(x + f.r, f.y);
        ctx.arc(x, f.y, f.r, 0, Math.PI * 2);
      }
      ctx.fill();
    });
  }
}
