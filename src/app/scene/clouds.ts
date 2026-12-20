import { RGB, clamp, lerp, makeCanvas, rand, rgba } from './scene-types';

export interface CloudStyle {
  light: RGB;
  shadow: RGB;
}

interface Cloud {
  sprite: HTMLCanvasElement;
  x: number;
  y: number;
  speed: number;
  alpha: number;
  depth: number;
}

/** Draws one soft, puffy cloud into its own canvas, once, so each frame only has to copy it. */
function cloudSprite(width: number, style: CloudStyle): HTMLCanvasElement {
  const height = width * 0.55;
  const [canvas, g] = makeCanvas(width, height);
  const puffs: { x: number; y: number; r: number }[] = [];

  // Rounded tops, biggest in the middle.
  const tops = Math.floor(rand(4, 7));
  for (let i = 0; i < tops; i++) {
    const t = (i + 0.5) / tops;
    const r = height * rand(0.24, 0.34) * (1 - Math.abs(t - 0.5) * 0.9);
    puffs.push({ x: width * lerp(0.18, 0.82, t) + rand(-0.03, 0.03) * width, y: height * 0.62 - r * rand(0.3, 0.7), r });
  }
  // A flatter base.
  for (let i = 0; i <= tops + 1; i++) {
    const t = i / (tops + 1);
    puffs.push({ x: width * lerp(0.14, 0.86, t), y: height * 0.7, r: height * rand(0.13, 0.19) });
  }

  // A light blur melts the puffs together (ignored where the browser doesn't support it).
  g.filter = `blur(${Math.max(1, width / 110).toFixed(1)}px)`;
  for (const p of puffs) {
    const grad = g.createRadialGradient(p.x - p.r * 0.2, p.y - p.r * 0.3, 0, p.x, p.y, p.r * 1.05);
    grad.addColorStop(0, rgba(style.light, 1));
    grad.addColorStop(0.55, rgba(style.light, 0.92));
    grad.addColorStop(1, rgba(style.light, 0));
    g.fillStyle = grad;
    g.beginPath();
    g.arc(p.x, p.y, p.r * 1.05, 0, Math.PI * 2);
    g.fill();
  }

  // Shade the underside.
  g.filter = 'none';
  g.globalCompositeOperation = 'source-atop';
  const shade = g.createLinearGradient(0, height * 0.3, 0, height * 0.9);
  shade.addColorStop(0, rgba(style.shadow, 0));
  shade.addColorStop(1, rgba(style.shadow, 0.6));
  g.fillStyle = shade;
  g.fillRect(0, 0, width, height);
  return canvas;
}

/** Three depths of drifting clouds; nearer ones are bigger, faster and more solid. */
export class Clouds {
  opacity = 1;
  private clouds: Cloud[] = [];
  private w = 0;
  private h = 0;
  private cover = 0;
  private windKmh = 10;
  private style: CloudStyle = { light: [255, 255, 255], shadow: [180, 190, 205] };

  configure(cover: number, style: CloudStyle, windKmh: number): void {
    this.cover = cover;
    this.style = style;
    this.windKmh = windKmh;
    this.build();
  }

  /** Changes how fast the clouds drift without rebuilding them. */
  setWind(windKmh: number): void {
    const ratio = this.speedFor(1, windKmh) / this.speedFor(1, this.windKmh);
    this.windKmh = windKmh;
    for (const c of this.clouds) c.speed *= ratio;
  }

  resize(w: number, h: number): void {
    this.w = w;
    this.h = h;
    this.build();
  }

  private speedFor(depth: number, windKmh: number): number {
    return (6 + clamp(windKmh, 0, 80) * 0.9) * lerp(0.35, 1, depth);
  }

  private build(): void {
    if (!this.w || !this.h) return;
    const heavy = this.cover > 0.8;
    const count = Math.round(lerp(1, 16, this.cover) * clamp(this.w / 1200, 0.6, 1.4));
    const clouds: Cloud[] = [];
    for (let i = 0; i < count; i++) {
      const depth = rand(0.35, 1);
      const width = lerp(140, 420, depth) * rand(0.8, 1.25) * (heavy ? 1.3 : 1) * clamp(this.w / 1200, 0.6, 1.2);
      clouds.push({
        sprite: cloudSprite(width, this.style),
        x: rand(-0.2, 1.05) * this.w,
        y: rand(-0.04, heavy ? 0.5 : 0.42) * this.h * lerp(0.6, 1, depth),
        speed: this.speedFor(depth, this.windKmh),
        alpha: lerp(0.55, 0.95, depth),
        depth,
      });
    }
    // Far clouds first, so near ones pass in front.
    this.clouds = clouds.sort((a, b) => a.depth - b.depth);
  }

  update(dt: number): void {
    for (const c of this.clouds) {
      c.x += c.speed * dt;
      if (c.x > this.w + 20) {
        c.x = -c.sprite.width - rand(20, 240);
        c.y = rand(-0.04, this.cover > 0.8 ? 0.5 : 0.42) * this.h * lerp(0.6, 1, c.depth);
      }
    }
  }

  draw(ctx: CanvasRenderingContext2D): void {
    if (this.opacity < 0.01) return;
    for (const c of this.clouds) {
      ctx.globalAlpha = c.alpha * this.opacity;
      ctx.drawImage(c.sprite, c.x, c.y);
    }
    ctx.globalAlpha = 1;
  }
}
