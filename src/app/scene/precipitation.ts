import { clamp, lerp, makeCanvas, rand } from './scene-types';

/** Particle counts for light, moderate and heavy, on a 1280 × 800 screen; scaled by screen area. */
function particleCount(perLevel: readonly number[], level: number, w: number, h: number): number {
  return Math.round(perLevel[level] * clamp((w * h) / (1280 * 800), 0.35, 1.6));
}

/** Splits particles into depth bands so each band shares one sprite and one batch. */
function band(depth: number): 0 | 1 | 2 {
  return depth < 0.55 ? 0 : depth < 0.8 ? 1 : 2;
}

// ─── Rain ────────────────────────────────────────────────────────────────────

interface Drop {
  x: number;
  y: number;
  len: number;
  speed: number;
  depth: number;
  /** Where this drop lands: far drops land higher up the screen, as on a ground plane. */
  ground: number;
}

interface Droplet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  r: number;
}

interface Ripple {
  x: number;
  y: number;
  age: number;
  size: number;
}

/** A raindrop streak pointing straight down: a faint tail that brightens toward the head. */
function streakSprite(len: number, width: number, alpha: number, color: string, blur = 0): HTMLCanvasElement {
  const pad = Math.ceil(blur * 2) + 1;
  const [canvas, g] = makeCanvas(width + pad * 2, len + pad * 2);
  const grad = g.createLinearGradient(0, pad, 0, len + pad);
  grad.addColorStop(0, `rgba(${color}, 0)`);
  grad.addColorStop(0.65, `rgba(${color}, ${alpha * 0.55})`);
  grad.addColorStop(1, `rgba(${color}, ${alpha})`);
  if (blur) g.filter = `blur(${blur}px)`;
  g.strokeStyle = grad;
  g.lineWidth = width;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(canvas.width / 2, pad + width / 2);
  g.lineTo(canvas.width / 2, pad + len - width / 2);
  g.stroke();
  return canvas;
}

export class Rain {
  opacity = 1;
  private bands: Drop[][] = [[], [], []];
  /** A few big, blurry drops right in front of the camera. */
  private lens: Drop[] = [];
  private droplets: Droplet[] = [];
  private ripples: Ripple[] = [];
  private sprites: HTMLCanvasElement[] = [];
  private lensSprite?: HTMLCanvasElement;
  private level = 0;
  private slant = 0.15;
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
    this.slant = clamp(0.08 + windKmh / 90, 0.08, 0.6);
  }

  resize(w: number, h: number): void {
    this.w = w;
    this.h = h;
    this.build();
  }

  private build(): void {
    this.bands = [[], [], []];
    this.lens = [];
    this.droplets = [];
    this.ripples = [];
    if (!this.level) return;

    const color = this.night ? '175, 190, 220' : '215, 228, 248';
    this.sprites = [
      streakSprite(16, 1, 0.35, color),
      streakSprite(26, 1.3, 0.5, color),
      streakSprite(40, 1.8, 0.7, color),
    ];
    this.lensSprite = streakSprite(90, 5, 0.22, color, 2.5);

    const count = particleCount([0, 130, 280, 480], this.level, this.w, this.h);
    for (let i = 0; i < count; i++) {
      const drop = this.reset({ depth: rand(0.3, 1) } as Drop, true);
      this.bands[band(drop.depth)].push(drop);
    }
    const lensCount = [0, 2, 5, 9][this.level];
    for (let i = 0; i < lensCount; i++) this.lens.push(this.resetLens({} as Drop, true));
  }

  /** Starts a drop again above the screen (or anywhere, when first filling the sky). Keeps its depth. */
  private reset(d: Drop, anywhere: boolean): Drop {
    d.len = lerp(14, 40, d.depth) * rand(0.8, 1.2);
    d.speed = lerp(700, 1300, d.depth);
    d.ground = this.h - (1 - d.depth) * this.h * 0.25;
    d.y = anywhere ? rand(-this.h * 0.2, d.ground) : rand(-this.h * 0.3, -20);
    // Start further left when the wind slants the rain, so the left edge isn't empty.
    d.x = rand(-this.slant * this.h, this.w);
    return d;
  }

  private resetLens(d: Drop, anywhere: boolean): Drop {
    d.depth = 1.6;
    d.len = rand(80, 120);
    d.speed = rand(1900, 2400);
    d.ground = this.h + 150;
    d.y = anywhere ? rand(-this.h, this.h) : rand(-this.h * 0.6, -150);
    d.x = rand(-this.slant * this.h, this.w);
    return d;
  }

  update(dt: number): void {
    if (!this.level) return;
    this.t += dt;
    for (const drops of this.bands) {
      for (const d of drops) {
        d.y += d.speed * dt;
        d.x += d.speed * this.slant * dt;
        if (d.y >= d.ground) {
          if (d.depth > 0.55) this.splash(d);
          this.reset(d, false);
        }
      }
    }
    for (const d of this.lens) {
      d.y += d.speed * dt;
      d.x += d.speed * this.slant * dt;
      if (d.y > d.ground) this.resetLens(d, false);
    }

    for (const p of this.droplets) {
      p.age += dt;
      p.vy += 900 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    this.droplets = this.droplets.filter((p) => p.age < p.life);
    for (const r of this.ripples) r.age += dt;
    this.ripples = this.ripples.filter((r) => r.age < 0.45);
  }

  /** A crown of tiny droplets bouncing up, and a ripple spreading out. */
  private splash(d: Drop): void {
    if (this.ripples.length < 140) this.ripples.push({ x: d.x, y: d.ground, age: 0, size: lerp(3, 9, d.depth) });
    if (this.droplets.length > 280) return;
    const n = Math.floor(rand(2, 4));
    for (let i = 0; i < n; i++) {
      this.droplets.push({
        x: d.x,
        y: d.ground,
        vx: rand(-75, 75) + this.slant * 80,
        vy: rand(-190, -90) * d.depth,
        age: 0,
        life: rand(0.25, 0.42),
        r: rand(0.7, 1.4) * d.depth,
      });
    }
  }

  draw(ctx: CanvasRenderingContext2D): void {
    if (this.opacity < 0.01 || !this.level) return;
    const theta = Math.atan(this.slant);
    const cos = Math.cos(theta);
    const sin = Math.sin(theta);
    const color = this.night ? '175, 190, 220' : '215, 228, 248';

    // Streaks are drawn upright in a frame turned to match the wind.
    ctx.save();
    ctx.rotate(-theta);
    this.bands.forEach((drops, i) => {
      const sprite = this.sprites[i];
      for (const d of drops) {
        const u = d.x * cos - d.y * sin;
        const v = d.x * sin + d.y * cos;
        // Sheets of heavier rain sweep across the screen.
        const sheet = 0.72 + 0.28 * Math.sin(u * 0.0045 - this.t * 1.7);
        ctx.globalAlpha = this.opacity * sheet;
        ctx.drawImage(sprite, u - sprite.width / 2, v - d.len, sprite.width, d.len);
      }
    });
    if (this.lensSprite) {
      ctx.globalAlpha = this.opacity;
      for (const d of this.lens) {
        const u = d.x * cos - d.y * sin;
        const v = d.x * sin + d.y * cos;
        ctx.drawImage(this.lensSprite, u - this.lensSprite.width / 2, v - d.len, this.lensSprite.width, d.len);
      }
    }
    ctx.restore();
    ctx.globalAlpha = 1;

    // Wet ground: a faint sheen along the bottom.
    const sheen = ctx.createLinearGradient(0, this.h * 0.8, 0, this.h);
    sheen.addColorStop(0, 'rgba(160, 185, 220, 0)');
    sheen.addColorStop(1, `rgba(160, 185, 220, ${0.1 * this.opacity})`);
    ctx.fillStyle = sheen;
    ctx.fillRect(0, this.h * 0.8, this.w, this.h * 0.2);

    ctx.lineWidth = 1;
    for (const r of this.ripples) {
      const t = r.age / 0.45;
      ctx.strokeStyle = `rgba(${color}, ${0.5 * (1 - t) * this.opacity})`;
      ctx.beginPath();
      ctx.ellipse(r.x, r.y, r.size * (0.3 + t * 1.4), r.size * 0.28 * (0.3 + t * 1.4), 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = `rgba(${color}, ${0.75 * this.opacity})`;
    ctx.beginPath();
    for (const p of this.droplets) {
      ctx.moveTo(p.x + p.r, p.y);
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    }
    ctx.fill();
  }
}

// ─── Snow ────────────────────────────────────────────────────────────────────

interface Flake {
  x: number;
  y: number;
  r: number;
  speed: number;
  sway: number;
  swaySpeed: number;
  phase: number;
  depth: number;
  spin: number;
  angle: number;
  crystal: boolean;
}

/** A soft round flake. */
function dotSprite(r: number): HTMLCanvasElement {
  const size = Math.ceil(r * 2.6);
  const [canvas, g] = makeCanvas(size, size);
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.45, 'rgba(255, 255, 255, 0.85)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return canvas;
}

/** A six-armed snow crystal with little side branches. */
function crystalSprite(size: number): HTMLCanvasElement {
  const [canvas, g] = makeCanvas(size, size);
  const c = size / 2;
  const arm = size * 0.42;
  g.translate(c, c);
  g.strokeStyle = 'rgba(255, 255, 255, 0.95)';
  g.lineCap = 'round';
  g.shadowColor = 'rgba(255, 255, 255, 0.9)';
  g.shadowBlur = size * 0.08;
  g.lineWidth = Math.max(1, size * 0.055);
  for (let i = 0; i < 6; i++) {
    g.save();
    g.rotate((i * Math.PI) / 3);
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(0, -arm);
    for (const at of [0.45, 0.7]) {
      const len = arm * (at === 0.45 ? 0.32 : 0.22);
      g.moveTo(0, -arm * at);
      g.lineTo(-len * 0.8, -arm * at - len * 0.6);
      g.moveTo(0, -arm * at);
      g.lineTo(len * 0.8, -arm * at - len * 0.6);
    }
    g.stroke();
    g.restore();
  }
  g.fillStyle = 'rgba(255, 255, 255, 0.95)';
  g.beginPath();
  g.arc(0, 0, size * 0.07, 0, Math.PI * 2);
  g.fill();
  return canvas;
}

/** A big, out-of-focus flake drifting right in front of the camera. */
function bokehSprite(r: number): HTMLCanvasElement {
  const size = Math.ceil(r * 2);
  const [canvas, g] = makeCanvas(size, size);
  const grad = g.createRadialGradient(r, r, 0, r, r, r);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.55)');
  grad.addColorStop(0.6, 'rgba(255, 255, 255, 0.35)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return canvas;
}

export class Snow {
  opacity = 1;
  private bands: Flake[][] = [[], [], []];
  private bokeh: Flake[] = [];
  private dots: HTMLCanvasElement[] = [];
  private crystals: HTMLCanvasElement[] = [];
  private bokehImage?: HTMLCanvasElement;
  private level = 0;
  private drift = 0;
  private night = false;
  /** Small, fast ice pellets (freezing rain) instead of drifting snowflakes. */
  private pellets = false;
  private t = 0;
  private w = 0;
  private h = 0;
  /** How deep the snow lying along the bottom is now, and how deep it will get. */
  private bankDepth = 0;
  private bankTarget = 0;
  private bankShape: number[] = [];
  private sparkles: { x: number; phase: number; speed: number }[] = [];

  configure(level: number, windKmh: number, night: boolean, pellets = false): void {
    this.level = level;
    this.night = night;
    this.pellets = pellets;
    this.setWind(windKmh);
    this.build();
  }

  setWind(windKmh: number): void {
    this.drift = clamp(windKmh, 0, 80) * 0.7;
  }

  /** How many flakes or pellets are falling. */
  get flakes(): number {
    return this.bands.reduce((n, b) => n + b.length, 0) + this.bokeh.length;
  }

  resize(w: number, h: number): void {
    this.w = w;
    this.h = h;
    this.build();
  }

  /** How deep the snow lying along the bottom of the screen is, in px. */
  get lying(): number {
    return this.bankDepth;
  }

  /** Skips the slow build-up of lying snow (used when motion is reduced). */
  settle(): void {
    this.bankDepth = this.bankTarget;
  }

  private build(): void {
    this.bands = [[], [], []];
    this.bokeh = [];
    this.bankDepth = 0;
    this.bankTarget = this.pellets ? 0 : [0, 0.022, 0.034, 0.05][this.level] * this.h;
    if (!this.level || !this.w || !this.h) return;

    this.dots = [dotSprite(1.4), dotSprite(2.2), dotSprite(3.2)];
    this.crystals = [crystalSprite(14), crystalSprite(20), crystalSprite(26)];
    this.bokehImage = bokehSprite(28);

    const count = particleCount(this.pellets ? [0, 45, 80, 120] : [0, 80, 170, 290], this.level, this.w, this.h);
    for (let i = 0; i < count; i++) {
      const depth = rand(0.3, 1);
      const flake = this.newFlake(depth, rand(-10, this.h));
      if (this.pellets) {
        flake.r *= 0.55;
        flake.speed *= 4.5;
        flake.sway *= 0.15;
        flake.crystal = false;
      }
      this.bands[band(depth)].push(flake);
    }
    const bokehCount = this.pellets ? 0 : [0, 3, 6, 9][this.level];
    for (let i = 0; i < bokehCount; i++) {
      const f = this.newFlake(1.5, rand(-this.h * 0.2, this.h));
      f.r = rand(14, 30);
      f.speed = rand(120, 190);
      this.bokeh.push(f);
    }

    // A gently wavy top edge for the lying snow, and sparkles on it.
    const points = Math.ceil(this.w / 28) + 2;
    const phases = [rand(0, 6), rand(0, 6), rand(0, 6)];
    this.bankShape = Array.from({ length: points }, (_, i) => {
      const x = i / points;
      return Math.sin(x * 9 + phases[0]) * 0.35 + Math.sin(x * 23 + phases[1]) * 0.18 + Math.sin(x * 4 + phases[2]) * 0.3;
    });
    this.sparkles = Array.from({ length: Math.round(this.w / 40) }, () => ({
      x: rand(0, this.w),
      phase: rand(0, Math.PI * 2),
      speed: rand(1.5, 4),
    }));
  }

  private newFlake(depth: number, y: number): Flake {
    return {
      x: rand(0, this.w),
      y,
      r: lerp(1, 3.4, Math.min(depth, 1)),
      speed: lerp(28, 85, Math.min(depth, 1)),
      sway: rand(8, 30) * Math.min(depth, 1),
      swaySpeed: rand(0.6, 1.6),
      phase: rand(0, Math.PI * 2),
      depth,
      spin: rand(-1.2, 1.2),
      angle: rand(0, Math.PI * 2),
      crystal: depth > 0.8 && Math.random() < 0.6,
    };
  }

  /** Occasional gusts that push the snow sideways and set it swirling. */
  private gust(): number {
    return 1 + 1.6 * Math.max(0, Math.sin(this.t * 0.21)) * Math.max(0, Math.sin(this.t * 0.13 + 1));
  }

  update(dt: number): void {
    if (!this.level) return;
    this.t += dt;
    const gust = this.gust();
    const move = (f: Flake) => {
      const swirl = Math.sin(f.y * 0.012 + f.phase + this.t * 0.6) * 18 * gust;
      f.y += f.speed * dt;
      f.x += (this.drift * gust + swirl) * Math.min(f.depth, 1) * dt;
      f.angle += f.spin * dt * gust;
      if (f.y > this.h + f.r * 2) {
        f.y = -f.r * 2 - rand(0, 40);
        f.x = rand(-0.1 * this.w, this.w);
      }
      if (f.x > this.w + 40) f.x -= this.w + 80;
      if (f.x < -40) f.x += this.w + 80;
    };
    for (const flakes of this.bands) for (const f of flakes) move(f);
    for (const f of this.bokeh) move(f);
    // The snow lying at the bottom builds up over about a minute.
    this.bankDepth += (this.bankTarget - this.bankDepth) * (1 - Math.exp(-dt / 25));
  }

  draw(ctx: CanvasRenderingContext2D): void {
    if (this.opacity < 0.01 || !this.level) return;
    const nightDim = this.night ? 0.75 : 1;
    const alpha = [0.5, 0.75, 0.95];

    this.bands.forEach((flakes, i) => {
      const dot = this.dots[i];
      for (const f of flakes) {
        const x = f.x + Math.sin(this.t * f.swaySpeed + f.phase) * f.sway;
        ctx.globalAlpha = alpha[i] * nightDim * this.opacity;
        if (f.crystal) {
          const sprite = this.crystals[Math.min(2, Math.floor(f.r - 2.4))] ?? this.crystals[0];
          const size = f.r * 6;
          ctx.save();
          ctx.translate(x, f.y);
          ctx.rotate(f.angle);
          ctx.drawImage(sprite, -size / 2, -size / 2, size, size);
          ctx.restore();
        } else {
          const size = f.r * 2.6;
          ctx.drawImage(dot, x - size / 2, f.y - size / 2, size, size);
        }
      }
    });

    this.drawBank(ctx, nightDim);

    if (this.bokehImage) {
      for (const f of this.bokeh) {
        const x = f.x + Math.sin(this.t * f.swaySpeed + f.phase) * f.sway;
        ctx.globalAlpha = 0.5 * nightDim * this.opacity;
        ctx.drawImage(this.bokehImage, x - f.r, f.y - f.r, f.r * 2, f.r * 2);
      }
    }
    ctx.globalAlpha = 1;
  }

  /** Snow lying along the bottom of the screen, with a few glints. */
  private drawBank(ctx: CanvasRenderingContext2D, nightDim: number): void {
    const depth = this.bankDepth;
    if (depth < 1 || this.bankShape.length < 2) return;
    const { w, h } = this;
    const step = w / (this.bankShape.length - 2);
    const top = (i: number) => h - depth * (1 + this.bankShape[i] * 0.45);

    ctx.globalAlpha = this.opacity;
    const fill = ctx.createLinearGradient(0, h - depth * 1.6, 0, h);
    fill.addColorStop(0, this.night ? 'rgb(190, 200, 222)' : 'rgb(255, 255, 255)');
    fill.addColorStop(1, this.night ? 'rgb(105, 118, 150)' : 'rgb(196, 212, 234)');
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, top(0));
    for (let i = 1; i < this.bankShape.length; i++) {
      const xMid = (i - 0.5) * step;
      ctx.quadraticCurveTo((i - 1) * step, top(i - 1), xMid, (top(i - 1) + top(i)) / 2);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();

    for (const s of this.sparkles) {
      const glint = Math.pow(Math.max(0, Math.sin(this.t * s.speed + s.phase)), 12);
      if (glint < 0.05) continue;
      const i = Math.min(this.bankShape.length - 1, Math.round(s.x / step));
      ctx.globalAlpha = glint * nightDim * this.opacity;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(s.x - 0.75, top(i) + 3, 1.5, 1.5);
    }
    ctx.globalAlpha = 1;
  }

  /** Frost creeping in from the screen edges. */
  drawFrost(ctx: CanvasRenderingContext2D): void {
    if (this.opacity < 0.01 || !this.level) return;
    const { w, h } = this;
    const frost = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.42, w / 2, h / 2, Math.hypot(w, h) * 0.6);
    frost.addColorStop(0, 'rgba(225, 238, 255, 0)');
    frost.addColorStop(1, `rgba(225, 238, 255, ${(this.night ? 0.12 : 0.22) * this.opacity})`);
    ctx.fillStyle = frost;
    ctx.fillRect(0, 0, w, h);
  }
}
