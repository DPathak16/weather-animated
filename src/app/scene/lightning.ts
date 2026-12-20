import { rand } from './scene-types';

type Point = [number, number];

/** A jagged line between two points, by repeatedly nudging midpoints sideways. */
function jaggedPath(x1: number, y1: number, x2: number, y2: number, roughness: number, steps: number): Point[] {
  let pts: Point[] = [[x1, y1], [x2, y2]];
  let offset = Math.hypot(x2 - x1, y2 - y1) * roughness;
  for (let i = 0; i < steps; i++) {
    const next: Point[] = [pts[0]];
    for (let j = 0; j < pts.length - 1; j++) {
      const [ax, ay] = pts[j];
      const [bx, by] = pts[j + 1];
      next.push([(ax + bx) / 2 + rand(-offset, offset), (ay + by) / 2 + rand(-offset, offset) * 0.3]);
      next.push(pts[j + 1]);
    }
    pts = next;
    offset /= 2;
  }
  return pts;
}

interface Bolt {
  main: Point[];
  branches: Point[][];
  age: number;
  /** 0 far away (dim, thunder comes late) to 1 close (bright, thunder comes quickly). */
  nearness: number;
}

/**
 * Occasional lightning strikes with a sky flash. Each strike gives at most two soft flashes
 * within about half a second, well under the three-flashes-a-second limit for flashing content.
 */
export class Lightning {
  opacity = 1;
  /** Called on every strike, so the thunder can follow it. */
  onStrike?: (nearness: number) => void;
  private active = false;
  private bolt: Bolt | null = null;
  private timer = rand(1.5, 4);
  private w = 0;
  private h = 0;

  configure(active: boolean): void {
    this.active = active;
    this.bolt = null;
    this.timer = rand(1.5, 4);
  }

  resize(w: number, h: number): void {
    this.w = w;
    this.h = h;
  }

  update(dt: number): void {
    if (this.bolt) {
      this.bolt.age += dt;
      if (this.bolt.age > 0.6) this.bolt = null;
    }
    if (!this.active) return;
    this.timer -= dt;
    if (this.timer <= 0) {
      this.strike();
      this.timer = rand(3.5, 9);
    }
  }

  private strike(): void {
    const { w, h } = this;
    const nearness = rand(0.25, 1);
    const x0 = rand(0.15, 0.85) * w;
    const main = jaggedPath(x0, -10, x0 + rand(-0.15, 0.15) * w, rand(0.55, 0.85) * h, 0.18, 6);
    const branches: Point[][] = [];
    const branchCount = Math.floor(rand(2, 5));
    for (let i = 0; i < branchCount; i++) {
      const [bx, by] = main[Math.floor(rand(0.2, 0.7) * main.length)];
      const angle = Math.PI / 2 + rand(0.35, 0.9) * (Math.random() < 0.5 ? -1 : 1);
      const len = rand(0.12, 0.28) * h;
      branches.push(jaggedPath(bx, by, bx + Math.cos(angle) * len, by + Math.sin(angle) * len, 0.22, 4));
    }
    this.bolt = { main, branches, age: 0, nearness };
    this.onStrike?.(nearness);
  }

  /** How bright the strike is at a given age: a quick flash, then a smaller second one. */
  private brightness(age: number): number {
    if (age < 0.06) return 1;
    if (age < 0.15) return 1 - (age - 0.06) / 0.09;
    if (age < 0.21) return 0.55;
    return Math.max(0, 0.55 * (1 - (age - 0.21) / 0.3));
  }

  /** The bolt itself, drawn among the clouds. */
  drawBolt(ctx: CanvasRenderingContext2D): void {
    const b = this.bolt;
    if (!b) return;
    const a = this.brightness(b.age) * this.opacity * (0.5 + 0.5 * b.nearness);
    if (a < 0.01) return;
    ctx.save();
    // The clouds around the top of the bolt light up from inside.
    const [cx, cy] = b.main[Math.min(2, b.main.length - 1)];
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, this.w * 0.45);
    glow.addColorStop(0, `rgba(215, 225, 255, ${0.55 * a})`);
    glow.addColorStop(0.4, `rgba(180, 195, 255, ${0.18 * a})`);
    glow.addColorStop(1, 'rgba(180, 195, 255, 0)');
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, this.w, this.h);
    ctx.globalCompositeOperation = 'source-over';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = 'rgba(170, 190, 255, 0.9)';
    ctx.shadowBlur = 14;
    const stroke = (pts: Point[], width: number, alpha: number) => {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.lineWidth = width * 4;
      ctx.strokeStyle = `rgba(160, 180, 255, ${0.25 * alpha})`;
      ctx.stroke();
      ctx.lineWidth = width;
      ctx.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
      ctx.stroke();
    };
    for (const branch of b.branches) stroke(branch, 0.9, a * 0.7);
    stroke(b.main, 1.8, a);
    ctx.restore();
  }

  /** The whole sky lighting up, drawn over everything else. */
  drawFlash(ctx: CanvasRenderingContext2D): void {
    const b = this.bolt;
    if (!b) return;
    const a = this.brightness(b.age) * 0.3 * b.nearness * this.opacity;
    if (a < 0.01) return;
    ctx.fillStyle = `rgba(205, 215, 255, ${a})`;
    ctx.fillRect(0, 0, this.w, this.h);
  }
}
