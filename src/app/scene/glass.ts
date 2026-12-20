import { clamp, makeCanvas, rand } from './scene-types';

interface Bead {
  x: number;
  y: number;
  r: number;
  age: number;
  life: number;
  /** Downward speed once the bead is heavy enough to run down the glass. */
  vy: number;
  sliding: boolean;
  wobble: number;
  /** How far the bead has run since it last left a little droplet behind. */
  sinceTrail: number;
}

const SPRITE_R = 24;

/**
 * One raindrop on glass. Light from the bright sky above is bent to the bottom of the drop,
 * so the bottom edge glows, the rim is darker, and a small highlight sits near the top.
 */
function beadSprite(): HTMLCanvasElement {
  const pad = 3;
  const size = SPRITE_R * 2 + pad * 2;
  const [canvas, g] = makeCanvas(size, size);
  const c = size / 2;
  const r = SPRITE_R;

  const body = g.createRadialGradient(c, c + r * 0.25, r * 0.1, c, c, r);
  body.addColorStop(0, 'rgba(255, 255, 255, 0.10)');
  body.addColorStop(0.7, 'rgba(255, 255, 255, 0.05)');
  body.addColorStop(0.88, 'rgba(10, 20, 40, 0.22)');
  body.addColorStop(1, 'rgba(10, 20, 40, 0)');
  g.fillStyle = body;
  g.beginPath();
  g.arc(c, c, r, 0, Math.PI * 2);
  g.fill();

  // The glowing lower edge.
  g.save();
  g.beginPath();
  g.arc(c, c, r * 0.82, 0, Math.PI * 2);
  g.clip();
  const lower = g.createLinearGradient(0, c, 0, c + r);
  lower.addColorStop(0, 'rgba(255, 255, 255, 0)');
  lower.addColorStop(1, 'rgba(255, 255, 255, 0.45)');
  g.fillStyle = lower;
  g.fillRect(0, c, size, r);
  g.restore();

  // The highlight.
  g.fillStyle = 'rgba(255, 255, 255, 0.85)';
  g.beginPath();
  g.ellipse(c - r * 0.32, c - r * 0.38, r * 0.2, r * 0.13, -0.6, 0, Math.PI * 2);
  g.fill();
  return canvas;
}

/** Raindrops landing on the "window" in front of the scene; the bigger ones run down it. */
export class GlassDrops {
  opacity = 1;
  private beads: Bead[] = [];
  private sprite?: HTMLCanvasElement;
  private level = 0;
  private night = false;
  private spawnTimer = 0;
  private w = 0;
  private h = 0;

  /** How many drops are on the glass right now. */
  get count(): number {
    return this.beads.length;
  }

  configure(level: number, night: boolean): void {
    this.level = level;
    this.night = night;
    this.beads = [];
    if (level && !this.sprite) this.sprite = beadSprite();
    // Start with some drops already on the glass rather than an empty window.
    for (let i = 0; i < this.maxBeads() * 0.6; i++) this.spawn(true);
  }

  resize(w: number, h: number): void {
    this.w = w;
    this.h = h;
    this.configure(this.level, this.night);
  }

  private maxBeads(): number {
    const area = clamp((this.w * this.h) / (1280 * 800), 0.4, 1.6);
    return Math.round([0, 35, 60, 95][this.level] * area);
  }

  private spawn(anywhere: boolean, x = rand(0, this.w), y = rand(0, this.h), r?: number): void {
    if (!this.w || !this.h) return;
    this.beads.push({
      x,
      y,
      r: r ?? (Math.random() < 0.2 ? rand(7, 12) : rand(2.5, 6)),
      age: anywhere ? rand(0, 6) : 0,
      life: rand(7, 16),
      vy: 0,
      sliding: false,
      wobble: rand(0, Math.PI * 2),
      sinceTrail: 0,
    });
  }

  update(dt: number): void {
    if (!this.level) return;
    this.spawnTimer += dt;
    const every = 1 / [0, 4, 8, 13][this.level];
    while (this.spawnTimer > every) {
      this.spawnTimer -= every;
      if (this.beads.length < this.maxBeads()) this.spawn(false);
    }

    const trail: Bead[] = [];
    for (const b of this.beads) {
      b.age += dt;
      // Big drops start to run, speeding up, with a slight side-to-side wander.
      if (!b.sliding && b.r > 7.5 && b.age > 1.5 && Math.random() < dt * 0.35) b.sliding = true;
      if (b.sliding) {
        b.vy = Math.min(b.vy + 220 * dt, 60 + b.r * 18);
        b.y += b.vy * dt;
        b.wobble += dt * 3;
        b.x += Math.sin(b.wobble) * 8 * dt;
        b.sinceTrail += b.vy * dt;
        if (b.sinceTrail > rand(10, 22)) {
          b.sinceTrail = 0;
          b.r *= 0.985;
          trail.push({ ...b, r: rand(0.8, 1.8), age: 0, life: rand(2, 4), vy: 0, sliding: false });
        }
        // Running drops collect the small ones in their path and grow.
        for (const o of this.beads) {
          if (o !== b && !o.sliding && o.age < o.life && Math.abs(o.x - b.x) < b.r && Math.abs(o.y - b.y) < b.r) {
            b.r = Math.min(15, Math.hypot(b.r, o.r));
            o.age = o.life;
          }
        }
      }
    }
    this.beads = this.beads.filter((b) => b.age < b.life && b.y < this.h + 20).concat(trail);
  }

  draw(ctx: CanvasRenderingContext2D): void {
    if (this.opacity < 0.01 || !this.level || !this.sprite) return;
    const s = this.sprite;
    const dim = this.night ? 0.8 : 1;
    for (const b of this.beads) {
      // Fade in on landing and out as the drop dries.
      const fade = Math.min(1, b.age * 6) * Math.min(1, (b.life - b.age) / 1.5);
      if (fade <= 0) continue;
      ctx.globalAlpha = fade * dim * this.opacity;
      const scale = b.r / SPRITE_R;
      // Running drops stretch a little.
      const sx = s.width * scale * (b.sliding ? 0.9 : 1);
      const sy = s.height * scale * (b.sliding ? 1.18 : 1);
      ctx.drawImage(s, b.x - sx / 2, b.y - sy / 2, sx, sy);
    }
    ctx.globalAlpha = 1;
  }
}
