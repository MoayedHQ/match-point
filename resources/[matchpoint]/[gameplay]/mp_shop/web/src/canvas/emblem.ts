import { C, safeColor, type Ctx } from './paint';

type Point = [number, number];

const CENTER: Point = [50, 52];

const path = (points: Point[]) => `M${points.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join('L')}Z`;
const scale = (points: Point[], k: number): Point[] =>
  points.map(([x, y]) => [CENTER[0] + (x - CENTER[0]) * k, CENTER[1] + (y - CENTER[1]) * k]);

function chevron(y: number, width: number, depth: number, thick: number) {
  return path([
    [50 - width, y],
    [50, y + depth],
    [50 + width, y],
    [50 + width, y + thick],
    [50, y + depth + thick],
    [50 - width, y + thick],
  ]);
}

function star(cx: number, cy: number, outer: number, inner: number) {
  const points: Point[] = [];
  for (let i = 0; i < 10; i += 1) {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    points.push([cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius]);
  }
  return path(points);
}

interface Design {
  frame: Point[];
  wings?: Point[][];
  motif: string[];
}

const DESIGNS: Record<string, Design> = {
  Bronze: {
    frame: [
      [50, 10],
      [84, 28],
      [84, 70],
      [50, 92],
      [16, 70],
      [16, 28],
    ],
    motif: [chevron(44, 20, 13, 10)],
  },
  Silver: {
    frame: [
      [50, 7],
      [86, 18],
      [84, 60],
      [50, 93],
      [16, 60],
      [14, 18],
    ],
    motif: [chevron(32, 21, 13, 9), chevron(50, 21, 13, 9)],
  },
  Gold: {
    frame: [
      [50, 5],
      [68, 13],
      [88, 11],
      [86, 58],
      [50, 94],
      [14, 58],
      [12, 11],
      [32, 13],
    ],
    motif: [star(50, 33, 11, 4.6), chevron(47, 21, 12, 8), chevron(62, 16, 10, 7)],
  },
  Platinum: {
    frame: [
      [50, 6],
      [80, 16],
      [80, 58],
      [50, 92],
      [20, 58],
      [20, 16],
    ],
    wings: [
      [
        [20, 24],
        [3, 18],
        [8, 40],
        [20, 50],
      ],
      [
        [80, 24],
        [97, 18],
        [92, 40],
        [80, 50],
      ],
    ],
    motif: [
      path([
        [50, 24],
        [60, 46],
        [50, 74],
        [40, 46],
      ]),
      chevron(58, 18, 9, 6),
    ],
  },
  Diamond: {
    frame: [
      [30, 8],
      [70, 8],
      [93, 34],
      [50, 95],
      [7, 34],
    ],
    motif: [
      path([
        [38, 30],
        [62, 30],
        [70, 40],
        [50, 40],
        [30, 40],
      ]),
      path([
        [31, 44],
        [48, 44],
        [48, 72],
      ]),
      path([
        [52, 44],
        [69, 44],
        [52, 72],
      ]),
    ],
  },
  Master: {
    frame: [
      [12, 26],
      [27, 13],
      [39, 23],
      [50, 4],
      [61, 23],
      [73, 13],
      [88, 26],
      [86, 62],
      [50, 96],
      [14, 62],
    ],
    wings: [
      [
        [14, 34],
        [2, 30],
        [6, 50],
        [16, 58],
      ],
      [
        [86, 34],
        [98, 30],
        [94, 50],
        [84, 58],
      ],
    ],
    motif: [
      path([
        [28, 38],
        [38, 47],
        [50, 30],
        [62, 47],
        [72, 38],
        [67, 62],
        [33, 62],
      ]),
      path([
        [33, 66],
        [67, 66],
        [65, 72],
        [35, 72],
      ]),
      star(50, 52, 5.4, 2.3),
    ],
  },
};

interface Built {
  frame: Path2D;
  rim: Path2D;
  face: Path2D;
  wings: Path2D[];
  motif: Path2D[];
}
const built = new Map<string, Built>();

function build(tier: string): Built {
  const key = DESIGNS[tier] ? tier : 'Bronze';
  const hit = built.get(key);
  if (hit) return hit;
  const design = DESIGNS[key];
  const made: Built = {
    frame: new Path2D(path(design.frame)),
    rim: new Path2D(path(scale(design.frame, 0.86))),
    face: new Path2D(path(scale(design.frame, 0.8))),
    wings: (design.wings ?? []).map((w) => new Path2D(path(w))),
    motif: design.motif.map((d) => new Path2D(d)),
  };
  built.set(key, made);
  return made;
}

export function mix(color: string, target: number, amount: number) {
  const value = safeColor(color, '#84848a').replace('#', '');
  if (!/^[0-9a-f]{3,8}$/i.test(value)) return color;
  const full =
    value.length === 3
      ? value
          .split('')
          .map((c) => c + c)
          .join('')
      : value.padEnd(6, '0').slice(0, 6);
  const channels = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) || 0);
  return `rgb(${channels.map((c) => Math.round(c + (target - c) * amount)).join(', ')})`;
}

export function alpha(color: string, a: number) {
  const value = safeColor(color, '#84848a').replace('#', '');
  if (!/^[0-9a-f]{3,8}$/i.test(value)) return color;
  const full =
    value.length === 3
      ? value
          .split('')
          .map((c) => c + c)
          .join('')
      : value.padEnd(6, '0').slice(0, 6);
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) || 0);
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

export function emblem(
  ctx: Ctx,
  tier: string,
  rawColor: string,
  cx: number,
  cy: number,
  size: number,
  unranked = false,
) {
  const color = safeColor(rawColor, '#84848a');
  const b = build(tier);
  ctx.save();
  ctx.translate(cx - size / 2, cy - size / 2);
  ctx.scale(size / 100, size / 100);
  if (unranked) {
    ctx.fillStyle = C.face;
    ctx.fill(b.face);
    ctx.setLineDash([6, 5]);
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = color;
    ctx.stroke(b.frame);
    ctx.restore();
    return;
  }
  const light = mix(color, 255, 0.35);
  const deep = mix(color, 0, 0.55);
  b.wings.forEach((wing, i) => {
    ctx.fillStyle = i === 0 ? color : deep;
    ctx.fill(wing);
  });
  ctx.fillStyle = deep;
  ctx.fill(b.frame);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, 50, 100);
  ctx.clip();
  ctx.fillStyle = color;
  ctx.fill(b.frame);
  ctx.restore();
  ctx.fillStyle = mix(color, 0, 0.72);
  ctx.fill(b.rim);
  ctx.fillStyle = C.face;
  ctx.fill(b.face);
  ctx.fillStyle = color;
  for (const m of b.motif) ctx.fill(m);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, 50, 100);
  ctx.clip();
  ctx.fillStyle = light;
  for (const m of b.motif) ctx.fill(m);
  ctx.restore();
  ctx.restore();
}

export function medal(ctx: Ctx, color: string, cx: number, cy: number, radius: number, spin = 0, ticks = 60) {
  const tone = safeColor(color, '#84848a');
  ctx.save();
  ctx.strokeStyle = alpha(tone, 0.55);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.72, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = alpha(tone, 0.2);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.66, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < ticks; i += 1) {
    const a = spin + (i / ticks) * Math.PI * 2;
    const major = i % 5 === 0;
    const r0 = radius * (major ? 0.83 : 0.86);
    ctx.strokeStyle = alpha(tone, major ? 0.9 : 0.45);
    ctx.lineWidth = major ? 2 : 1.4;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * radius * 0.92, cy + Math.sin(a) * radius * 0.92);
    ctx.stroke();
  }
  ctx.restore();
}
