import { translate } from '../../core/i18n';
export type Ctx = CanvasRenderingContext2D;

export const C = {
  bone: '#f5f5f5',
  soft: '#d6d3d7',
  muted: '#b3b0b4',
  faint: '#777378',
  line: 'rgba(245, 245, 245, 0.07)',
  border: '#302c30',
  hover: 'rgba(13, 12, 14, 0.35)',
  selection: 'rgba(230, 25, 46, 0.38)',
  accent: '#e6192e',
  accentHover: '#ff3548',
  accentDeep: '#8c0d1b',
  accentSoft: 'rgba(230, 25, 46, 0.14)',
  stripe: 'rgba(140, 13, 27, 0.42)',
  danger: '#ff3548',
  dangerHover: '#ff5c6b',
  panel: 'rgba(18, 17, 19, 0.95)',
  head: '#181719',
  card: '#1e1c1f',
  entry: 'rgba(13, 12, 14, 0.42)',
  bubble: 'rgba(13, 12, 14, 0.74)',
  bubbleHover: 'rgba(30, 28, 31, 0.86)',
  well: '#0d0c0e',
  dim: 'rgba(13, 12, 14, 0.62)',
  chip: 'rgba(245, 245, 245, 0.06)',
  chipHover: 'rgba(245, 245, 245, 0.11)',
  ink: '#f5f5f5',
  tile: '#262326',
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

export function round(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  const k = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + k, y);
  ctx.arcTo(x + w, y, x + w, y + h, k);
  ctx.arcTo(x + w, y + h, x, y + h, k);
  ctx.arcTo(x, y + h, x, y, k);
  ctx.arcTo(x, y, x + w, y, k);
  ctx.closePath();
}

export function cut(ctx: Ctx, x: number, y: number, w: number, h: number, c: number) {
  round(ctx, x, y, w, h, c);
}

export function slant(ctx: Ctx, x: number, y: number, w: number, h: number, _s: number) {
  round(ctx, x, y, w, h, Math.min(8, h / 2));
}

const ICONS = {
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  x: 'M6 6l12 12M18 6L6 18',
  userX: 'M10 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM3 21a7 7 0 0 1 11-5.7M16 15l5 5M21 15l-5 5',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3',
  alert: 'M12 8v5M12 16.5v.5M10.3 3.9L2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
  micOff:
    'M15 10V6a3 3 0 0 0-5.7-1.3M9 9v3a3 3 0 0 0 5 2.2M5 11a7 7 0 0 0 11.5 5.4M19 11a7 7 0 0 1-.6 2.8M12 18v3M3 3l18 18',
  ban: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM5.6 5.6l12.8 12.8',
  copy: 'M8 8h12v12H8zM16 8V4H4v12h4',
  arrowDown: 'M12 4v16M6 14l6 6 6-6',
  chat: 'M4 5h16v11H10l-6 4z',
  info: 'M12 11v6M12 7.5v.5M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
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
