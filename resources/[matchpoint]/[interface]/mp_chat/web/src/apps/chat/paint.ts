export type Ctx = CanvasRenderingContext2D;

export const C = {
  bone: '#ececec',
  soft: 'rgba(236, 236, 236, 0.86)',
  muted: 'rgba(236, 236, 236, 0.62)',
  faint: 'rgba(236, 236, 236, 0.36)',
  line: 'rgba(236, 236, 236, 0.08)',
  hover: 'rgba(236, 236, 236, 0.05)',
  selection: 'rgba(242, 212, 12, 0.3)',
  accent: '#f2d40c',
  accentHover: '#f7e04a',
  accentSoft: 'rgba(242, 212, 12, 0.1)',
  danger: '#d9614a',
  dangerHover: '#e57a64',
  panel: 'rgba(16, 16, 16, 0.86)',
  card: 'rgba(16, 16, 16, 0.96)',
  bubble: 'rgba(16, 16, 16, 0.78)',
  bubbleHover: 'rgba(28, 28, 28, 0.9)',
  well: 'rgba(16, 16, 16, 0.9)',
  chip: 'rgba(236, 236, 236, 0.06)',
  chipHover: 'rgba(236, 236, 236, 0.11)',
  ink: '#101010',
  tile: '#1a1a1a',
  shadow: 'rgba(0, 0, 0, 0.9)',
};

export const FONT = {
  display: "'Anton', Impact, 'Segoe UI', Tahoma, sans-serif",
  cond: "'Barlow Condensed', 'Segoe UI', Tahoma, sans-serif",
  text: "'Barlow Semi Condensed', 'Segoe UI', Tahoma, sans-serif",
};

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

export function measure(ctx: Ctx, f: string, value: string, spacing = 0) {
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

export function fit(ctx: Ctx, value: string, max: number, f: string, spacing = 0) {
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
  const spacing = style.spacing ?? 0;
  const shown = style.max !== undefined ? fit(ctx, value, style.max, style.font, spacing) : value;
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

export function wrap(ctx: Ctx, value: string, max: number, f: string) {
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
