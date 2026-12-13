import { translate } from '../core/i18n';
export type Ctx = CanvasRenderingContext2D;

export const C = {
  gold: '#f2d40c',
  goldHi: '#ffe236',
  goldSoft: 'rgba(242, 212, 12, 0.1)',
  goldLine: 'rgba(242, 212, 12, 0.42)',
  base: '#101010',
  deep: '#0b0b0b',
  panel: 'rgba(16, 16, 16, 0.97)',
  hud: 'rgba(11, 11, 12, 0.88)',
  tile: 'rgba(236, 236, 236, 0.035)',
  tileHover: 'rgba(236, 236, 236, 0.07)',
  surface: '#272725',
  text: '#ececec',
  soft: 'rgba(236, 236, 236, 0.86)',
  muted: 'rgba(236, 236, 236, 0.62)',
  faint: 'rgba(236, 236, 236, 0.36)',
  dim: 'rgba(236, 236, 236, 0.18)',
  line: 'rgba(236, 236, 236, 0.08)',
  line2: 'rgba(236, 236, 236, 0.14)',
  ember: '#ff4a1c',
  emberSoft: 'rgba(255, 74, 28, 0.12)',
  danger: '#b8432f',
  gain: '#8fc48a',
  loss: '#d9614a',
  online: '#8fc48a',
  busy: '#e3a33b',
  shadow: 'rgba(0, 0, 0, 0.85)',
  selection: 'rgba(242, 212, 12, 0.32)',
  face: '#0e0e11',
};

export const FONT = {
  display: "'Anton', 'Cairo', Impact, 'Segoe UI', Tahoma, sans-serif",
  cond: "'Barlow Condensed', 'Cairo', 'Segoe UI', Tahoma, sans-serif",
  text: "'Barlow Semi Condensed', 'Cairo', 'Segoe UI', Tahoma, sans-serif",
};

const ARABIC = /[\u0600-\u06ff]/;
const spaceFor = (value: string, px: number) => (px && ARABIC.test(value) ? 0 : px);

export const font = (weight: number, size: number, family: string) => `${weight} ${size}px ${family}`;

const RTL = /[֐-ࣿיִ-﷿ﹰ-ﻼ]/;
const LTR = /[A-Za-zÀ-ɏͰ-ϿЀ-ӿ]/;

export function isRtl(value: string) {
  for (const ch of value) {
    if (RTL.test(ch)) return true;
    if (LTR.test(ch)) return false;
  }
  return false;
}

const COLOR = /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|hsla?\([\d\s.,%deg]+\))$/i;
export const safeColor = (value: unknown, fallback: string) =>
  typeof value === 'string' && COLOR.test(value.trim()) ? value.trim() : fallback;

type Spaced = Ctx & { letterSpacing?: string };
const setSpacing = (ctx: Ctx, px: number) => {
  (ctx as Spaced).letterSpacing = `${px}px`;
};

const widths = new Map<string, number>();
export const clearMeasure = () => widths.clear();

export function measure(ctx: Ctx, f: string, raw: string, rawSpacing = 0) {
  const value = translate(raw);
  const spacing = spaceFor(value, rawSpacing);
  const key = `${f}|${spacing}|${value}`;
  const hit = widths.get(key);
  if (hit !== undefined) return hit;
  ctx.font = f;
  setSpacing(ctx, spacing);
  const width = ctx.measureText(value).width;
  if (widths.size > 6000) widths.clear();
  widths.set(key, width);
  return width;
}

export function fit(ctx: Ctx, raw: string, max: number, f: string, spacing = 0) {
  const value = translate(raw);
  if (measure(ctx, f, value, spacing) <= max) return value;
  const chars = Array.from(value);
  let lo = 0;
  let hi = chars.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (measure(ctx, f, `${chars.slice(0, mid).join('').trimEnd()}…`, spacing) <= max) lo = mid;
    else hi = mid - 1;
  }
  return lo === 0 ? '' : `${chars.slice(0, lo).join('').trimEnd()}…`;
}

export interface TextStyle {
  font: string;
  color: string;
  align?: CanvasTextAlign;
  spacing?: number;
  rtl?: boolean;
  max?: number;
}

export function drawText(ctx: Ctx, value: string, x: number, y: number, style: TextStyle) {
  const text = translate(value);
  const spacing = spaceFor(text, style.spacing ?? 0);
  const shown = style.max !== undefined ? fit(ctx, text, style.max, style.font, spacing) : text;
  const width = measure(ctx, style.font, shown, spacing);
  ctx.font = style.font;
  setSpacing(ctx, spacing);
  ctx.textAlign = style.align ?? 'left';
  ctx.textBaseline = 'middle';
  ctx.direction = style.rtl ? 'rtl' : 'ltr';
  ctx.fillStyle = style.color;
  ctx.fillText(shown, x, y);
  return width;
}

export function wrap(ctx: Ctx, raw: string, max: number, f: string) {
  const value = translate(raw);
  const lines: string[] = [];
  let line = '';
  for (const word of value.split(/(\s+)/)) {
    if (!word) continue;
    const next = line + word;
    if (measure(ctx, f, next) <= max) {
      line = next;
      continue;
    }
    if (!word.trim()) {
      lines.push(line.trimEnd());
      line = '';
      continue;
    }
    if (line.trim()) lines.push(line.trimEnd());
    if (measure(ctx, f, word) <= max) {
      line = word;
      continue;
    }
    let part = '';
    for (const ch of Array.from(word)) {
      if (part && measure(ctx, f, part + ch) > max) {
        lines.push(part);
        part = '';
      }
      part += ch;
    }
    line = part;
  }
  if (line.trim() || lines.length === 0) lines.push(line.trimEnd());
  return lines;
}

export function cut(ctx: Ctx, x: number, y: number, w: number, h: number, c: number) {
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w - c, y);
  ctx.lineTo(x + w, y + c);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.closePath();
}

export function slant(ctx: Ctx, x: number, y: number, w: number, h: number, s: number) {
  ctx.beginPath();
  ctx.moveTo(x + s, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w - s, y + h);
  ctx.lineTo(x, y + h);
  ctx.closePath();
}

const ICONS = {
  check: 'M5 12l5 5L20 7',
  plus: 'M12 5v14M5 12h14',
  lock: 'M6.5 11h11v9h-11zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  users: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M16 3.5a4 4 0 0 1 0 7.5M18 14a6 6 0 0 1 4 7',
  crown: 'M3 7l4.5 5L12 5l4.5 7L21 7l-2 12H5zM5 16h14',
  chevronRight: 'M9 6l6 6-6 6',
  chevronLeft: 'M15 6l-6 6 6 6',
  chevronDown: 'M6 9l6 6 6-6',
  target: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2v4M12 18v4M2 12h4M18 12h4',
  flame: 'M12 22a7 7 0 0 0 7-7c0-4-3-6-4-10-2 2-3 4-3 6-1-1-2-2-2-4-2 2-5 5-5 8a7 7 0 0 0 7 7z',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  skull: 'M12 3a8 8 0 0 0-5 14.2V20h10v-2.8A8 8 0 0 0 12 3zM9 12h.01M15 12h.01M10 20v-2M14 20v-2',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  x: 'M6 6l12 12M18 6L6 18',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3',
  trophy: 'M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3M12 14v4M8 21h8M9 18h6',
  bars: 'M3 21h18M5 21v-6h4v6M10 21V9h4v12M15 21v-9h4v9',
  userPlus: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M19 8v6M16 11h6',
  gamepad:
    'M7 7h10a5 5 0 0 1 5 5v1a4 4 0 0 1-7 2.6L14 14h-4l-1 1.6A4 4 0 0 1 2 13v-1a5 5 0 0 1 5-5zM7 10v4M5 12h4M15.5 11h.01M18 13h.01',
  bot: 'M7 8h10a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3v-6a3 3 0 0 1 3-3zM12 4v4M9 13h.01M15 13h.01M9.5 17h5',
  alert: 'M12 8v5M12 16.5v.5M10.3 3.9L2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
};

export type IconName = keyof typeof ICONS;
const paths = new Map<IconName, Path2D>();

export function icon(ctx: Ctx, name: IconName, x: number, y: number, size: number, color: string, stroke = 2) {
  let path = paths.get(name);
  if (!path) {
    path = new Path2D(ICONS[name]);
    paths.set(name, path);
  }
  const k = size / 24;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(k, k);
  ctx.strokeStyle = color;
  ctx.lineWidth = stroke / k;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke(path);
  ctx.restore();
}

export const clamp = (v: number, min = 0, max = 1) => Math.min(max, Math.max(min, v));
export const easeOut = (t: number) => 1 - (1 - t) ** 3;
