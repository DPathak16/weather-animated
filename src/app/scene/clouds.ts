import { RGB, clamp, lerp, makeCanvas, mixRgb, rand } from './scene-types';

export interface CloudStyle {
  /** Sunlit tops. */
  light: RGB;
  /** Bellies, and the folds between billows. */
  shadow: RGB;
  /** Where the light comes from across the sky: -1 the left, 0 overhead, 1 the right. */
  sunSide?: number;
}

export interface CloudOptions {
  /** Fog: low, flat layers rather than heaped-up clouds. */
  fog?: boolean;
  /** Rain, snow or storms falling from them: darker, ragged bases. */
  wet?: boolean;
}

interface Cloud {
  sprite: HTMLCanvasElement;
  /** The size it's drawn at; the sprite itself is coarser and is scaled up smoothly. */
  w: number;
  h: number;
  x: number;
  y: number;
  speed: number;
  alpha: number;
  depth: number;
}

const smooth = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// ─── Noise ────────────────────────────────────────────────────────────────────

const N = 256;
let table: Float32Array | null = null;

/**
 * Smooth random values, 0 to 1, for frayed edges and lumpy layers. Repeats every `period`
 * units across (a power of two), so a layer that scrolls past can wrap around without a seam.
 */
function noise(x: number, y: number, period = N): number {
  const t = (table ??= Float32Array.from({ length: N * N }, () => Math.random()));
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const sx = (x - xi) * (x - xi) * (3 - 2 * (x - xi));
  const sy = (y - yi) * (y - yi) * (3 - 2 * (y - yi));
  const x0 = period < N ? ((xi % period) + period) % period : xi & (N - 1);
  const x1 = period < N ? (x0 + 1) % period : (x0 + 1) & (N - 1);
  const y0 = (yi & (N - 1)) * N;
  const y1 = ((yi + 1) & (N - 1)) * N;
  const a = t[y0 + x0];
  const b = t[y0 + x1];
  const c = t[y1 + x0];
  const d = t[y1 + x1];
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/** Noise at several scales on top of each other: big lumps with finer detail on them. */
function fbm(x: number, y: number, octaves: number, period = N): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  for (let o = 0, f = 1; o < octaves; o++, f *= 2) {
    sum += amp * noise(x * f, y * f + o * 37.1, period * f);
    norm += amp;
    amp *= 0.5;
  }
  return sum / norm;
}

// ─── Heaped clouds: cumulus, and the flatter stratocumulus of grey days ──────

export interface Puff {
  x: number;
  y: number;
  /** How far it bulges out towards you: billows aren't all in one flat plane. */
  z: number;
  r: number;
}

export interface HeapShape {
  /** How many big masses sit along the base. */
  body: number;
  /** Their size, as a share of the cloud's width. */
  bodyR: [number, number];
  /** How many generations of smaller billows grow on them. */
  gens: number;
  /** How far billows climb: 1 heaps up tall, less keeps it flat. */
  climb: number;
  /** Where the base is, as a share of the height. */
  base: number;
  /** How softly the base fades out, as a share of the height: small for a level base. */
  soft: number;
  /** How far from straight up new billows can lean, in radians. */
  spread: number;
  /** Height as a share of width. */
  aspect: number;
}

/** Fair-weather cumulus: a level base, heaped up into a crown of rounded billows. */
export const CUMULUS: HeapShape = {
  body: 3,
  bodyR: [0.15, 0.2],
  gens: 3,
  climb: 1.1,
  base: 0.84,
  soft: 0.03,
  spread: 1.05,
  aspect: 0.62,
};

/**
 * The billows that make up a cloud, grown the way cumulus build: big masses on a level base,
 * each sprouting smaller billows up and outwards, and those smaller ones again.
 */
export function heapPuffs(W: number, H: number, s: HeapShape): { body: Puff[]; all: Puff[] } {
  const base = H * s.base;
  const n = s.body + Math.floor(rand(0, 3));
  // Biggest in the middle, so it rises to a crown.
  const radii = Array.from({ length: n }, (_, i) => W * rand(s.bodyR[0], s.bodyR[1]) * (1 - Math.abs((i + 0.5) / n - 0.5) * 1.1));
  // Each mass overlaps the next, so the cloud is one heap rather than towers standing apart.
  const offsets = [0];
  for (let i = 1; i < n; i++) offsets.push(offsets[i - 1] + (radii[i - 1] + radii[i]) * rand(0.55, 0.7));
  const span = offsets[n - 1];
  const fit = Math.min(1, (W * 0.6) / Math.max(span, 1));
  const start = W / 2 - (span * fit) / 2;
  const body: Puff[] = radii.map((r, i) => ({
    x: start + offsets[i] * fit,
    y: base - r * rand(0.5, 0.75),
    z: r * rand(-0.3, 0.3),
    r,
  }));
  const all = [...body];
  let gen = body;
  for (let g = 0; g < s.gens; g++) {
    const next: Puff[] = [];
    for (const p of gen) {
      const kids = Math.floor(g === 0 ? rand(2, 5) : rand(1, 4));
      for (let k = 0; k < kids; k++) {
        const a = -Math.PI / 2 + rand(-s.spread, s.spread);
        const r = p.r * rand(0.45, 0.7);
        const dist = p.r * rand(0.45, 0.8);
        const c = {
          x: p.x + Math.cos(a) * dist * 1.1,
          y: p.y + Math.sin(a) * dist * s.climb,
          z: p.z + p.r * rand(-0.15, 0.35),
          r,
        };
        // Keep inside the sprite, leaving room for the soft edge.
        if (c.y - r < H * 0.04 || c.x - r < W * 0.02 || c.x + r > W * 0.98 || c.y > base) continue;
        next.push(c);
      }
    }
    all.push(...next);
    gen = next;
  }
  // Puffs along the bottom fill it out to a level base, within the cloud's width.
  const left = Math.min(...body.map((p) => p.x - p.r * 0.55));
  const right = Math.max(...body.map((p) => p.x + p.r * 0.55));
  const m = Math.round(n * 2);
  for (let i = 0; i <= m; i++) {
    const r = W * 0.06 * rand(0.8, 1.2);
    all.push({ x: lerp(left, right, i / m), y: base - r * 0.6, z: -r * 0.3, r });
  }
  return { body, all };
}

/**
 * A cloud as the surface of its billows seen from the front: how far each point stands out
 * towards you (from which the light and shade follow), and how solidly it's cloud there.
 */
class Surface {
  readonly z: Float32Array;
  readonly cover: Float32Array;

  constructor(
    readonly gw: number,
    readonly gh: number,
    readonly cell: number,
  ) {
    this.z = new Float32Array(gw * gh).fill(-1e9);
    this.cover = new Float32Array(gw * gh);
  }

  /**
   * Adds a billow, a ball. Where billows overlap the one standing out further shows, and
   * where they meet the fold is rounded off rather than a hard line.
   */
  puff(p: Puff): void {
    const { gw, gh, cell, z, cover } = this;
    const r2 = p.r * p.r;
    const blend = p.r * 0.3;
    const i0 = Math.max(0, Math.floor((p.x - p.r) / cell));
    const i1 = Math.min(gw - 1, Math.ceil((p.x + p.r) / cell));
    const j0 = Math.max(0, Math.floor((p.y - p.r) / cell));
    const j1 = Math.min(gh - 1, Math.ceil((p.y + p.r) / cell));
    for (let j = j0; j <= j1; j++) {
      const dy = (j + 0.5) * cell - p.y;
      for (let i = i0; i <= i1; i++) {
        const dx = (i + 0.5) * cell - p.x;
        const dd = dx * dx + dy * dy;
        if (dd >= r2) continue;
        const k = j * gw + i;
        const h = p.z + Math.sqrt(r2 - dd);
        const gap = Math.abs(h - z[k]);
        // A smooth maximum: the larger, plus a little where the two are close.
        z[k] = Math.max(h, z[k]) + (gap < blend ? ((blend - gap) * (blend - gap)) / (4 * blend) : 0);
        const c = 1 - dd / r2;
        if (c > cover[k]) cover[k] = c;
      }
    }
  }

  /** How far the surface stands out at a point (in cells), or far back where there's none. */
  at(i: number, j: number): number {
    const x = Math.round(i);
    const y = Math.round(j);
    if (x < 0 || y < 0 || x >= this.gw || y >= this.gh) return -1e9;
    return this.z[y * this.gw + x];
  }
}

/** Where the light comes from: above, from the sun's side, and a little from in front. */
function lightDirection(style: CloudStyle): [number, number, number] {
  const lx = clamp(style.sunSide ?? 0, -1, 1) * 0.85;
  const ly = -1;
  const lz = 0.75;
  const len = Math.hypot(lx, ly, lz);
  return [lx / len, ly / len, lz / len];
}

/**
 * Draws one heaped cloud, once, into a small canvas that each frame then only has to copy.
 * Each billow is lit like a ball from the sun's side, upper billows shade the ones below,
 * the edges fray into wisps, and the base is level and greyer.
 */
export function heapSprite(W: number, H: number, style: CloudStyle, shape: HeapShape, wet = false): HTMLCanvasElement {
  const cell = Math.max(1.5, W / 220);
  const gw = Math.ceil(W / cell);
  const gh = Math.ceil(H / cell);
  const s = new Surface(gw, gh, cell);
  for (const p of heapPuffs(W, H, shape).all) s.puff(p);

  const base = H * shape.base;
  const ox = rand(0, 200);
  const oy = rand(0, 200);
  const wisp = W / 12;
  const soft = H * (wet ? shape.soft + 0.05 : shape.soft);
  const { z, cover } = s;
  const alpha = new Float32Array(gw * gh);
  // Fray the edges (the solid middle stays solid), roughen the surface a little, and level
  // the base (ragged under rain).
  for (let i = 0; i < gw; i++) {
    const x = (i + 0.5) * cell;
    const wobble = (fbm(ox + x / (W * 0.08), oy, 2) - 0.5) * H * (wet ? 0.16 : 0.04);
    for (let j = 0; j < gh; j++) {
      const k = j * gw + i;
      const v = cover[k];
      if (v <= 0) continue;
      const y = (j + 0.5) * cell;
      const n = fbm(ox + x / wisp, oy + y / wisp, 5);
      const e = (v + (n - 0.5) * 1.2 * (1 - v)) * smooth(base + wobble + soft, base + wobble - soft, y);
      alpha[k] = smooth(0.1, 0.4, e);
      z[k] += (n - 0.5) * W * 0.035;
    }
  }

  const [lx, ly, lz] = lightDirection(style);
  const step = (W * 0.018) / cell;
  const [canvas, g] = makeCanvas(gw, gh);
  const img = g.createImageData(gw, gh);
  const px = img.data;
  const zAt = (i: number, j: number, fallback: number) => {
    const v = i < 0 || j < 0 || i >= gw || j >= gh ? -1e9 : z[j * gw + i];
    return v > -1e8 ? v : fallback;
  };
  for (let j = 0; j < gh; j++) {
    const y = (j + 0.5) * cell;
    const belly = smooth(base - H * 0.36, base, y);
    for (let i = 0; i < gw; i++) {
      const k = j * gw + i;
      const a = alpha[k];
      if (a <= 0) continue;
      const h = z[k];
      // Which way the surface faces, from how it slopes; past the edge it falls away.
      const drop = h - cell * 2;
      const dzdx = (zAt(i + 1, j, drop) - zAt(i - 1, j, drop)) / (2 * cell);
      const dzdy = (zAt(i, j + 1, drop) - zAt(i, j - 1, drop)) / (2 * cell);
      const nl = Math.hypot(dzdx, dzdy, 1);
      const facing = (-dzdx * lx - dzdy * ly + lz) / nl;
      // Soft, wrapped light: clouds scatter it, so even the far side isn't black.
      let lit = clamp((facing + 0.3) / 1.3, 0, 1);
      // Billows further up towards the sun cast shade on these.
      let blocked = 0;
      for (let t = 1; t <= 6; t++) {
        const zi = s.at(i + lx * step * t, j + ly * step * t);
        if (zi > h + lz * step * t * cell) blocked++;
      }
      lit *= 1 - (blocked / 6) * 0.55;
      let shade = (0.16 + 0.84 * lit) * (1 - belly * 0.55);
      // Thin, frayed edges let the light through.
      shade = clamp(shade + (1 - a) * 0.25, 0, 1);
      const c = mixRgb(style.shadow, style.light, shade);
      const o = k * 4;
      px[o] = c[0];
      px[o + 1] = c[1];
      px[o + 2] = c[2];
      px[o + 3] = a * 255;
    }
  }
  g.putImageData(img, 0, 0);
  return canvas;
}

/** How tall a grey-day patch is, as a share of its width. */
export const PATCH_ASPECT = 0.42;

/**
 * A low, lumpy patch of cloud on a grey day, seen from underneath: an irregular blob, darker
 * where it's thicker, with soft, ragged edges (more ragged in rain).
 */
export function patchSprite(W: number, H: number, style: CloudStyle, wet = false): HTMLCanvasElement {
  const cell = Math.max(2.5, W / 150);
  const gw = Math.ceil(W / cell);
  const gh = Math.ceil(H / cell);
  const ox = rand(0, 200);
  const oy = rand(0, 200);
  const lump = W / 7;
  const [canvas, g] = makeCanvas(gw, gh);
  const img = g.createImageData(gw, gh);
  const px = img.data;
  for (let j = 0; j < gh; j++) {
    const v = j / gh;
    for (let i = 0; i < gw; i++) {
      const u = i / gw;
      // A soft, irregular oval: an oval pushed in and out by slow noise.
      const warp = (fbm(ox + u * 2.5, oy + v * 2.5, 2) - 0.5) * 0.8;
      const env = smooth(1, 0.25, Math.hypot((u - 0.5) * 2, (v - 0.5) * 2) + warp);
      if (env <= 0) continue;
      const x = u * W;
      const y = v * H;
      const n = fbm(ox + x / lump, oy + y / lump, 4);
      // Rain drags the underside down into ragged streamers.
      const tatter = wet ? smooth(0.55, 1, v) * (fbm(ox + x / (lump * 0.4), oy + 9, 3) - 0.3) * 0.9 : 0;
      // Lumps with gaps between them, filling the oval.
      const thick = clamp((n - 0.42) * 2.2 + (env - 0.45) * 1.3 - tatter, 0, 1);
      const a = smooth(0.02, 0.85, thick) * env * 0.85;
      if (a <= 0.003) continue;
      // From below, the thick middles are darkest.
      const shade = clamp(0.7 - thick * 0.38 - v * 0.1 + (1 - n) * 0.08, 0, 1);
      const c = mixRgb(style.shadow, style.light, shade);
      const o = (j * gw + i) * 4;
      px[o] = c[0];
      px[o + 1] = c[1];
      px[o + 2] = c[2];
      px[o + 3] = a * 255;
    }
  }
  g.putImageData(img, 0, 0);
  return canvas;
}

/** Thin streaks of ice cloud high up, combed out by the wind: fair weather's cirrus. */
export function cirrusSprite(W: number, H: number, style: CloudStyle): HTMLCanvasElement {
  const cell = Math.max(2, W / 200);
  const gw = Math.ceil(W / cell);
  const gh = Math.ceil(H / cell);
  const ox = rand(0, 200);
  const oy = rand(0, 200);
  const shear = rand(-0.5, 0.5);
  const [canvas, g] = makeCanvas(gw, gh);
  const img = g.createImageData(gw, gh);
  const px = img.data;
  for (let j = 0; j < gh; j++) {
    const v = j / gh;
    for (let i = 0; i < gw; i++) {
      const u = i / gw;
      const envelope = smooth(0.5, 0.05, Math.hypot((u - 0.5) * 1.05, (v - 0.5) * 1.7));
      if (envelope <= 0) continue;
      // Long fibres across, fine across their width.
      const fib = fbm(ox + (u + shear * v) * 3, oy + v * 18, 4);
      const a = clamp((fib - 0.42) * 2.6, 0, 1) * envelope;
      if (a <= 0) continue;
      const c = mixRgb(style.shadow, style.light, 0.7 + fib * 0.3);
      const o = (j * gw + i) * 4;
      px[o] = c[0];
      px[o + 1] = c[1];
      px[o + 2] = c[2];
      px[o + 3] = a * 150;
    }
  }
  g.putImageData(img, 0, 0);
  return canvas;
}

/**
 * The underside of an overcast sky: solid overhead, lumpy, with rolls running across, thinning
 * gradually towards the horizon so it never shows an edge. It wraps around across, so it can
 * drift past forever.
 */
export function deckSprite(w: number, h: number, style: CloudStyle, wet = false): HTMLCanvasElement {
  const cell = Math.max(4, w / 200);
  const gw = Math.max(16, Math.round(w / cell));
  const gh = Math.max(8, Math.round(h / cell));
  const period = 8;
  const oy = rand(0, 200);
  const [canvas, g] = makeCanvas(gw, gh);
  const img = g.createImageData(gw, gh);
  const px = img.data;
  for (let j = 0; j < gh; j++) {
    const v = j / gh;
    // Solid overhead, thinning out lower down; rain keeps it thicker further down.
    const fade = smooth(1, wet ? 0.45 : 0.3, v);
    for (let i = 0; i < gw; i++) {
      const u = (i / gw) * period;
      const n = fbm(u, oy + v * 5, 4, period);
      // Rolls run across it.
      const rolls = fbm(u * 0.5, oy + 50 + v * 9, 2, period / 2);
      const thick = clamp(fade * (0.45 + n * 0.75 + rolls * 0.25), 0, 1);
      const a = smooth(0.08, 0.7, thick);
      if (a <= 0) continue;
      // From below, the thicker parts are darker.
      const shade = clamp(1.05 - n * 0.6 - rolls * 0.2 - v * 0.25 + (1 - thick) * 0.2, 0, 1);
      const c = mixRgb(style.shadow, style.light, shade);
      const o = (j * gw + i) * 4;
      px[o] = c[0];
      px[o + 1] = c[1];
      px[o + 2] = c[2];
      px[o + 3] = a * 255;
    }
  }
  g.putImageData(img, 0, 0);
  return canvas;
}

/** How much of the screen's height an overcast layer reaches down. */
const DECK_HEIGHT = 0.9;

/**
 * Drifting clouds at different depths; nearer ones are bigger, higher, faster and more solid,
 * far ones smaller and lower, towards the horizon. Fair days have heaped cumulus and wisps of
 * cirrus; overcast, rainy and stormy skies a solid layer with lumpy clouds under it.
 */
export class Clouds {
  opacity = 1;
  private clouds: Cloud[] = [];
  private deck?: HTMLCanvasElement;
  private deckX = 0;
  private deckAlpha = 0;
  private deckSpeed = 0;
  private w = 0;
  private h = 0;
  private builtW = 0;
  private builtH = 0;
  private cover = 0;
  private windKmh = 10;
  private style: CloudStyle = { light: [255, 255, 255], shadow: [180, 190, 205] };
  private options: CloudOptions = {};

  configure(cover: number, style: CloudStyle, windKmh: number, options: CloudOptions = {}): void {
    this.cover = cover;
    this.style = style;
    this.windKmh = windKmh;
    this.options = options;
    this.build();
  }

  /** Changes how fast the clouds drift without rebuilding them. */
  setWind(windKmh: number): void {
    const ratio = this.speedFor(1, windKmh) / this.speedFor(1, this.windKmh);
    this.windKmh = windKmh;
    for (const c of this.clouds) c.speed *= ratio;
    this.deckSpeed *= ratio;
  }

  resize(w: number, h: number): void {
    const [pw, ph] = [this.w, this.h];
    this.w = w;
    this.h = h;
    // A small change (a phone's toolbar, a window nudged) keeps the clouds and just moves them.
    if (this.builtW && pw && ph && Math.abs(w / this.builtW - 1) < 0.2 && Math.abs(h / this.builtH - 1) < 0.2) {
      for (const c of this.clouds) {
        c.x *= w / pw;
        c.y *= h / ph;
      }
      return;
    }
    this.build();
  }

  private speedFor(depth: number, windKmh: number): number {
    return (6 + clamp(windKmh, 0, 80) * 0.9) * lerp(0.35, 1, depth);
  }

  private build(): void {
    if (!this.w || !this.h) return;
    this.builtW = this.w;
    this.builtH = this.h;
    const { cover, style } = this;
    const heavy = cover > 0.8;
    const fog = !!this.options.fog;
    const wet = !!this.options.wet;
    const scale = clamp(Math.max(this.w, this.h * 0.9) / 1200, 0.6, 1.2);
    const clouds: Cloud[] = [];
    const add = (depth: number, w: number, h: number, sprite: HTMLCanvasElement, y: number, alpha: number) =>
      clouds.push({ sprite, w, h, x: rand(-0.25, 1.05) * this.w, y, speed: this.speedFor(depth, this.windKmh), alpha, depth });

    if (heavy) {
      this.deck = deckSprite(this.w, this.h * DECK_HEIGHT, style, wet);
      this.deckAlpha = lerp(0.8, 1, clamp((cover - 0.8) / 0.2, 0, 1));
      this.deckSpeed = this.speedFor(0.4, this.windKmh);
    } else {
      this.deck = undefined;
    }

    // Wisps of cirrus, high up, on fair days.
    if (!heavy && !fog && cover <= 0.5) {
      const n = Math.round(rand(1, 3));
      for (let i = 0; i < n; i++) {
        const w = lerp(300, 560, Math.random()) * scale;
        add(rand(0.1, 0.25), w, w * 0.22, cirrusSprite(w, w * 0.22, style), rand(0, 0.2) * this.h, rand(0.4, 0.7));
      }
    }

    // Grey days (and fog) have low, lumpy patches; fair ones heaped cumulus.
    const patches = heavy || fog;
    // Under a solid layer, fewer separate clouds are needed.
    const count = Math.round(lerp(1, 16, cover) * clamp(this.w / 1200, 0.6, 1.4) * (heavy ? 0.65 : 1));
    for (let i = 0; i < count; i++) {
      const depth = rand(0.3, 1);
      const w = lerp(130, 430, depth) * rand(0.85, 1.2) * (patches ? 1.6 : 1) * scale;
      // Some cumulus stay low and flat, others heap up taller.
      const tall = Math.random();
      const shape: HeapShape = {
        ...CUMULUS,
        body: tall > 0.65 ? 2 : 3,
        climb: lerp(0.9, 1.45, tall),
        aspect: lerp(0.55, 0.85, tall),
      };
      const h = w * (patches ? PATCH_ASPECT : shape.aspect);
      const sprite = patches ? patchSprite(w, h, style, wet) : heapSprite(w, h, style, shape, wet);
      // Far clouds sit lower, towards the horizon; near ones high overhead.
      const centre = lerp(heavy ? 0.52 : 0.46, heavy ? 0.14 : 0.1, depth) + rand(-0.08, 0.08);
      add(depth, w, h, sprite, centre * this.h - h * 0.5, lerp(0.6, 0.97, depth));
    }
    // Far clouds first, so near ones pass in front.
    this.clouds = clouds.sort((a, b) => a.depth - b.depth);
  }

  update(dt: number): void {
    for (const c of this.clouds) {
      c.x += c.speed * dt;
      if (c.x > this.w + 20) c.x = -c.w - rand(20, 240);
    }
    if (this.deck) this.deckX = (this.deckX + this.deckSpeed * dt) % Math.max(1, this.w);
  }

  draw(ctx: CanvasRenderingContext2D): void {
    if (this.opacity < 0.01) return;
    if (this.deck) {
      ctx.globalAlpha = this.deckAlpha * this.opacity;
      // Three copies side by side, so the depth effect's lean never shows an edge. They're
      // lined up on whole screen pixels: copies meeting part-way through a pixel would each
      // cover it only partly, leaving a faint line where the sky shows through.
      // (The depth effect may have shifted the canvas by part of a pixel, too.)
      const { a, e } = ctx.getTransform();
      const px = Math.abs(a) || 1;
      const dw = Math.round(this.w * px) / px;
      const x = (Math.round(this.deckX * px + e) - e) / px;
      const dh = this.h * DECK_HEIGHT;
      for (let k = -1; k <= 1; k++) ctx.drawImage(this.deck, x + k * dw, -24, dw, dh + 24);
    }
    for (const c of this.clouds) {
      ctx.globalAlpha = c.alpha * this.opacity;
      ctx.drawImage(c.sprite, c.x, c.y, c.w, c.h);
    }
    ctx.globalAlpha = 1;
  }
}
