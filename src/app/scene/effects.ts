import { clamp, lerp, makeCanvas, rand } from './scene-types';

const easeTo = (v: number, target: number, rate: number, dt: number) => v + (target - v) * (1 - Math.exp(-dt * rate));

/**
 * A rainbow opposite the sun: the bands red outside to violet inside, with the sky a touch
 * brighter inside the bow, as it really looks. The higher the sun, the lower the bow sits.
 */
export class Rainbow {
  opacity = 1;
  target = 0;
  private visibility = 0;
  private w = 0;
  private h = 0;
  private sprite?: HTMLCanvasElement;
  private spriteKey = '';
  private center = { x: 0, y: 0, r: 0 };

  resize(w: number, h: number) {
    this.w = w;
    this.h = h;
  }

  /** Puts the bow opposite the sun (x on screen) and lower when the sun is higher (0 to 1). */
  place(sunX: number, sunHeight: number) {
    const r = Math.max(this.w, this.h) * 0.46;
    this.center = { x: this.w - sunX, y: this.h * (0.82 + sunHeight * 0.3), r };
  }

  update(dt: number) {
    this.visibility = easeTo(this.visibility, this.target, 0.6, dt);
  }

  snap() {
    this.visibility = this.target;
  }

  draw(ctx: CanvasRenderingContext2D) {
    const a = this.visibility * this.opacity;
    if (a < 0.01 || !this.w) return;
    const { x, y, r } = this.center;
    const key = `${Math.round(x / 4)}|${Math.round(y / 4)}|${Math.round(r / 4)}|${this.w}|${this.h}`;
    if (key !== this.spriteKey) this.render(x, y, r);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.globalCompositeOperation = 'screen';
    ctx.drawImage(this.sprite!, 0, 0, this.w, this.h);
    ctx.restore();
  }

  private render(x: number, y: number, r: number) {
    const [canvas, g] = makeCanvas(this.w, this.h);
    const band = r * 0.019;
    const colors = ['#ff4b4b', '#ff9d3b', '#ffe75a', '#62e36b', '#4fb3ff', '#5a6cff', '#a35bff'];
    g.filter = `blur(${Math.max(2, band * 0.45).toFixed(1)}px)`;
    // A faint brightening inside the bow.
    const inner = g.createRadialGradient(x, y, r * 0.2, x, y, r * 0.95);
    inner.addColorStop(0, 'rgba(255,255,255,0)');
    inner.addColorStop(1, 'rgba(255,255,255,0.07)');
    g.fillStyle = inner;
    g.beginPath();
    g.arc(x, y, r * 0.95, Math.PI, 2 * Math.PI);
    g.fill();
    g.lineWidth = band * 1.15;
    colors.forEach((c, i) => {
      g.strokeStyle = c;
      g.globalAlpha = 0.5;
      g.beginPath();
      g.arc(x, y, r - i * band, Math.PI * 1.02, Math.PI * 1.98);
      g.stroke();
    });
    // Fade the feet of the bow into the haze near the ground.
    g.filter = 'none';
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'destination-out';
    const feet = g.createLinearGradient(0, this.h * 0.55, 0, this.h);
    feet.addColorStop(0, 'rgba(0,0,0,0)');
    feet.addColorStop(1, 'rgba(0,0,0,0.95)');
    g.fillStyle = feet;
    g.fillRect(0, 0, this.w, this.h);
    this.sprite = canvas;
    this.spriteKey = `${Math.round(x / 4)}|${Math.round(y / 4)}|${Math.round(r / 4)}|${this.w}|${this.h}`;
  }
}

/** The northern (or southern) lights: rippling green curtains with violet tops. */
export class Aurora {
  target = 0;
  private visibility = 0;
  private w = 0;
  private h = 0;
  private t = rand(0, 100);
  private ray?: HTMLCanvasElement;
  /** Drawn small and scaled up, which blurs the rays into soft curtains for free. */
  private buf?: HTMLCanvasElement;
  private bufCtx?: CanvasRenderingContext2D;
  private static readonly SCALE = 3;

  resize(w: number, h: number) {
    this.w = w;
    this.h = h;
    // One soft vertical ray: faint violet at the top, green below, a bright fringe near the
    // bottom that then fades out.
    const [canvas, g] = makeCanvas(16, 256);
    const grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, 'rgba(190,110,255,0)');
    grad.addColorStop(0.3, 'rgba(170,110,255,0.28)');
    grad.addColorStop(0.62, 'rgba(90,255,170,0.6)');
    grad.addColorStop(0.8, 'rgba(130,255,195,0.85)');
    grad.addColorStop(1, 'rgba(120,255,190,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 16, 256);
    // Soft sides, so neighbouring rays blend.
    g.globalCompositeOperation = 'destination-in';
    const sides = g.createLinearGradient(0, 0, 16, 0);
    sides.addColorStop(0, 'rgba(0,0,0,0)');
    sides.addColorStop(0.5, 'rgba(0,0,0,1)');
    sides.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = sides;
    g.fillRect(0, 0, 16, 256);
    this.ray = canvas;
    const [buf, bufCtx] = makeCanvas(w / Aurora.SCALE, (h * 0.62) / Aurora.SCALE);
    this.buf = buf;
    this.bufCtx = bufCtx;
  }

  update(dt: number) {
    this.t += dt;
    this.visibility = easeTo(this.visibility, this.target, 0.5, dt);
  }

  snap() {
    this.visibility = this.target;
  }

  draw(ctx: CanvasRenderingContext2D) {
    const a = this.visibility;
    if (a < 0.01 || !this.ray || !this.buf || !this.bufCtx || !this.w) return;
    const g = this.bufCtx;
    const bw = this.buf.width;
    const bh = this.buf.height;
    const t = this.t;
    g.clearRect(0, 0, bw, bh);
    g.globalCompositeOperation = 'lighter';
    const step = 2;
    for (let band = 0; band < 3; band++) {
      const base = bh * (0.42 + band * 0.13);
      const height = bh * (0.42 - band * 0.07);
      for (let x = -step; x < bw + step; x += step) {
        const u = x / bw;
        const y =
          base + Math.sin(u * 5.5 + t * 0.35 + band * 1.7) * bh * 0.1 + Math.sin(u * 13 - t * 0.6 + band) * bh * 0.025;
        // Brightness ripples along the curtain and drifts slowly.
        const glow = 0.5 + 0.5 * Math.sin(u * 23 + t * 1.3 + band * 2.1) * Math.sin(u * 7 - t * 0.4 + band);
        const alpha = (0.12 + 0.4 * glow * glow) * (band === 0 ? 1 : 0.7);
        const rayH = height * (0.7 + 0.4 * glow);
        g.globalAlpha = alpha;
        g.drawImage(this.ray, x - step, y - rayH, step * 3, rayH * 1.08);
      }
    }
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = Math.min(1, a);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.buf, 0, 0, this.w, this.h * 0.62);
    ctx.restore();
  }
}

/** Hot air rippling above the ground: the bottom of the scene wobbles and warms a little. */
export class HeatShimmer {
  target = 0;
  private strength = 0;
  private t = 0;

  update(dt: number) {
    this.t += dt;
    this.strength = easeTo(this.strength, this.target, 0.8, dt);
  }

  snap() {
    this.strength = this.target;
  }

  /** Distorts what's already drawn: call after the scene, before the window layers. */
  draw(ctx: CanvasRenderingContext2D) {
    const s = this.strength;
    if (s < 0.02) return;
    const canvas = ctx.canvas;
    const W = canvas.width;
    const H = canvas.height;
    const dpr = W / Math.max(1, canvas.clientWidth || W);
    const top = Math.round(H * 0.62);
    const strip = Math.max(2, Math.round(3 * dpr));
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    for (let y = top; y < H; y += strip) {
      const depth = (y - top) / (H - top);
      const dx = Math.sin(y * 0.045 / dpr + this.t * 4.2) * Math.sin(y * 0.011 / dpr - this.t * 1.3) * 3.2 * dpr * s * depth;
      if (Math.abs(dx) < 0.2) continue;
      ctx.drawImage(canvas, 0, y, W, strip, dx, y, W, strip);
    }
    // A warm haze near the ground.
    const haze = ctx.createLinearGradient(0, top, 0, H);
    haze.addColorStop(0, 'rgba(255,190,120,0)');
    haze.addColorStop(1, `rgba(255,190,120,${0.12 * s})`);
    ctx.fillStyle = haze;
    ctx.fillRect(0, top, W, H - top);
    ctx.restore();
  }
}

interface Stone {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  ground: number;
  bounces: number;
}

/** Hailstones: they fall hard, bounce once or twice where they land, and are gone. */
export class Hail {
  opacity = 1;
  private stones: Stone[] = [];
  private count = 0;
  private wind = 0;
  private w = 0;
  private h = 0;

  resize(w: number, h: number) {
    this.w = w;
    this.h = h;
    this.fill();
  }

  /** 0 for none, 1 for a hailstorm, 2 for heavy hail. */
  configure(level: number, windKmh: number) {
    this.count = [0, 55, 120][clamp(Math.round(level), 0, 2)];
    this.wind = windKmh;
    this.fill();
  }

  private fill() {
    if (!this.w) return;
    this.stones = Array.from({ length: this.count }, () => this.spawn(rand(-this.h, this.h)));
  }

  private spawn(y = rand(-80, -10)): Stone {
    const vy = rand(650, 950);
    return {
      x: rand(-40, this.w + 40),
      y,
      vx: this.wind * rand(2, 4),
      vy,
      r: rand(1.4, 3.4),
      ground: this.h - rand(4, this.h * 0.14),
      bounces: 0,
    };
  }

  update(dt: number) {
    for (let i = 0; i < this.stones.length; i++) {
      const s = this.stones[i];
      s.vy += 1600 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.y >= s.ground && s.vy > 0) {
        if (s.bounces >= 2) {
          this.stones[i] = this.spawn();
          continue;
        }
        s.y = s.ground;
        s.vy = -s.vy * lerp(0.22, 0.35, Math.random());
        s.vx = s.vx * 0.5 + rand(-60, 60);
        s.bounces++;
      }
    }
  }

  draw(ctx: CanvasRenderingContext2D) {
    if (!this.stones.length || this.opacity < 0.01) return;
    ctx.save();
    ctx.globalAlpha = 0.9 * this.opacity;
    ctx.fillStyle = '#eef6ff';
    ctx.beginPath();
    for (const s of this.stones) {
      ctx.moveTo(s.x + s.r, s.y);
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.restore();
  }
}
