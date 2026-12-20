/** What goes on the share picture: all text already in the units and words shown on the page. */
export interface ShareCardData {
  place: string;
  subtitle: string;
  /** "Sunday, December 20 · 3:42 PM". */
  when: string;
  temp: string;
  label: string;
  /** "H 5° · L -1° · Feels like -3°". */
  details: string;
  icon: string;
  days: { name: string; icon: string; hi: string; lo: string }[];
  footer: string;
}

export const SHARE_W = 1200;
export const SHARE_H = 630;
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/**
 * Draws a 1200 × 630 picture of the weather (the size social sites use for link previews): the
 * animated sky as it is right now, the place, temperature and condition, and the next few days.
 */
export async function drawShareCard(sky: HTMLCanvasElement | null, d: ShareCardData): Promise<Blob> {
  const c = document.createElement('canvas');
  c.width = SHARE_W;
  c.height = SHARE_H;
  const g = c.getContext('2d')!;

  if (sky && sky.width && sky.height) {
    const s = Math.max(SHARE_W / sky.width, SHARE_H / sky.height);
    const w = sky.width * s;
    const h = sky.height * s;
    g.drawImage(sky, (SHARE_W - w) / 2, (SHARE_H - h) / 2, w, h);
  } else {
    const bg = g.createLinearGradient(0, 0, 0, SHARE_H);
    bg.addColorStop(0, '#38a5f8');
    bg.addColorStop(1, '#3b2fa8');
    g.fillStyle = bg;
    g.fillRect(0, 0, SHARE_W, SHARE_H);
  }
  // Darken the left side a little so the text reads on any sky.
  const shade = g.createLinearGradient(0, 0, SHARE_W, 0);
  shade.addColorStop(0, 'rgba(6,10,30,0.55)');
  shade.addColorStop(0.6, 'rgba(6,10,30,0.18)');
  shade.addColorStop(1, 'rgba(6,10,30,0.3)');
  g.fillStyle = shade;
  g.fillRect(0, 0, SHARE_W, SHARE_H);

  const [icon, ...dayIcons] = await Promise.all([d.icon, ...d.days.map((x) => x.icon)].map(loadImage));

  g.fillStyle = '#fff';
  g.shadowColor = 'rgba(0,0,0,0.35)';
  g.shadowBlur = 14;
  g.textBaseline = 'alphabetic';
  const text = (s: string, x: number, y: number, font: string, alpha = 1, align: CanvasTextAlign = 'left') => {
    g.globalAlpha = alpha;
    g.font = font;
    g.textAlign = align;
    g.fillText(s, x, y);
    g.globalAlpha = 1;
  };

  text(d.place, 64, 104, `600 58px ${FONT}`);
  if (d.subtitle) text(d.subtitle, 64, 144, `400 28px ${FONT}`, 0.85);
  text(d.when, 64, d.subtitle ? 182 : 144, `400 24px ${FONT}`, 0.75);

  g.font = `200 210px ${FONT}`;
  const tempWidth = g.measureText(d.temp).width;
  text(d.temp, 52, 420, `200 210px ${FONT}`);
  if (icon) g.drawImage(icon, 52 + tempWidth, 238, 190, 190);
  text(d.label, 64, 482, `500 40px ${FONT}`);
  text(d.details, 64, 528, `400 27px ${FONT}`, 0.88);
  text(d.footer, 64, 592, `500 22px ${FONT}`, 0.7);

  // The next few days, in a frosted panel on the right.
  const rows = d.days.slice(0, 5);
  if (rows.length) {
    const x = 830;
    const top = 70;
    const rowH = 92;
    g.shadowBlur = 0;
    g.fillStyle = 'rgba(15,23,42,0.35)';
    roundRect(g, x, top, 310, rowH * rows.length + 20, 28);
    g.fill();
    g.fillStyle = '#fff';
    g.shadowBlur = 10;
    rows.forEach((day, i) => {
      const y = top + 10 + i * rowH;
      text(day.name, x + 26, y + 56, `600 26px ${FONT}`);
      const img = dayIcons[i];
      if (img) g.drawImage(img, x + 112, y + 6, 76, 76);
      text(day.hi, x + 286, y + 46, `600 26px ${FONT}`, 1, 'right');
      text(day.lo, x + 286, y + 76, `400 22px ${FONT}`, 0.7, 'right');
    });
  }

  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('No picture'))), 'image/png'));
}
