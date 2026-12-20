import { lerp, makeCanvas, rand } from './scene-types';

interface Band {
  sprite: HTMLCanvasElement;
  y: number;
  speed: number;
  offset: number;
  alpha: number;
}

/** A strip of soft mist that repeats seamlessly from side to side. */
function mistStrip(width: number, height: number, color: string): HTMLCanvasElement {
  const [canvas, g] = makeCanvas(width, height);
  const blobs = Math.round(width / 70);
  for (let i = 0; i < blobs; i++) {
    const x = rand(0, width);
    const y = rand(0.35, 0.65) * height;
    const rx = rand(0.08, 0.2) * width;
    const ry = rand(0.25, 0.45) * height;
    // Draw near the edges twice, wrapped, so the strip tiles without a seam.
    for (const dx of [-width, 0, width]) {
      g.save();
      g.translate(x + dx, y);
      g.scale(rx / ry, 1);
      const grad = g.createRadialGradient(0, 0, 0, 0, 0, ry);
      grad.addColorStop(0, `rgba(${color}, 0.35)`);
      grad.addColorStop(1, `rgba(${color}, 0)`);
      g.fillStyle = grad;
      g.beginPath();
      g.arc(0, 0, ry, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
  }
  return canvas;
}

/** Layers of mist sliding past each other at different speeds. */
export class Fog {
  opacity = 1;
  private bands: Band[] = [];
  private active = false;
  private night = false;
  private w = 0;
  private h = 0;

  configure(active: boolean, night: boolean): void {
    this.active = active;
    this.night = night;
    this.build();
  }

  resize(w: number, h: number): void {
    this.w = w;
    this.h = h;
    this.build();
  }

  private build(): void {
    this.bands = [];
    if (!this.active || !this.w || !this.h) return;
    const color = this.night ? '150, 160, 185' : '235, 240, 245';
    const stripWidth = Math.max(this.w, 900);
    const rows = [0.12, 0.32, 0.52, 0.7];
    rows.forEach((row, i) => {
      this.bands.push({
        sprite: mistStrip(stripWidth, this.h * 0.38, color),
        y: row * this.h - this.h * 0.12,
        speed: lerp(6, 20, i / (rows.length - 1)) * (i % 2 ? -1 : 1),
        offset: rand(0, stripWidth),
        alpha: lerp(0.55, 0.85, i / (rows.length - 1)),
      });
    });
  }

  update(dt: number): void {
    for (const b of this.bands) {
      const sw = b.sprite.width;
      b.offset = (((b.offset + b.speed * dt) % sw) + sw) % sw;
    }
  }

  draw(ctx: CanvasRenderingContext2D): void {
    if (this.opacity < 0.01) return;
    for (const b of this.bands) {
      ctx.globalAlpha = b.alpha * this.opacity;
      const sw = b.sprite.width;
      for (let x = b.offset - sw; x < this.w; x += sw) ctx.drawImage(b.sprite, x, b.y);
    }
    ctx.globalAlpha = 1;
  }
}
