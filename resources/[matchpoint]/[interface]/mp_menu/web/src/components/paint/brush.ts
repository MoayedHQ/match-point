export type Ctx = CanvasRenderingContext2D;

export function seeded(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

export function grit(ctx: Ctx, w: number, h: number, color: string, density: number, seed: number) {
  const r = seeded(seed);
  ctx.fillStyle = color;
  const count = Math.round(w * h * density);
  for (let i = 0; i < count; i += 1) {
    const size = r() < 0.92 ? 1 : 2;
    ctx.fillRect(r() * w, r() * h, size, size);
  }
}

export function eraseSpeckle(ctx: Ctx, w: number, h: number, density: number, seed: number) {
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  grit(ctx, w, h, '#000', density, seed);
  ctx.restore();
}

export function roughSide(
  ctx: Ctx,
  w: number,
  h: number,
  side: 'left' | 'right',
  depth: number,
  color: string,
  seed: number,
) {
  const r = seeded(seed);
  ctx.fillStyle = color;
  ctx.beginPath();
  const inner = side === 'left' ? depth : w - depth;
  const outer = side === 'left' ? w : 0;
  ctx.moveTo(outer, 0);
  let wander = 0;
  for (let y = 0; y <= h; y += 5) {
    wander = wander * 0.72 + (r() - 0.5) * depth * 0.55;
    const edge = inner + wander + (r() < 0.05 ? (r() - 0.5) * depth * 1.3 : 0);
    ctx.lineTo(edge, y);
  }
  ctx.lineTo(inner, h);
  ctx.lineTo(outer, h);
  ctx.closePath();
  ctx.fill();
  for (let y = 0; y < h; y += 5 + r() * 22) {
    const length = depth * (0.4 + r() * 1.3);
    const x = side === 'left' ? inner - length * 0.75 : inner - length * 0.25;
    ctx.globalAlpha = 0.25 + r() * 0.55;
    ctx.fillRect(x, y, length, 1 + r() * 2);
  }
  ctx.globalAlpha = 1;
}

export function brushStroke(ctx: Ctx, x: number, y: number, w: number, h: number, color: string, seed: number) {
  const r = seeded(seed);
  ctx.fillStyle = color;
  const lines = Math.max(6, Math.round(h / 1.6));
  const step = h / lines;
  for (let i = 0; i < lines; i += 1) {
    const t = i / (lines - 1);
    const edge = Math.pow(Math.abs(t - 0.5) * 2, 3);
    const start = x + r() * w * 0.05 + edge * w * 0.04;
    const end = x + w - r() * w * 0.09 - edge * w * 0.05;
    const yy = y + i * step + (r() - 0.5) * step * 0.5;
    ctx.fillRect(start, yy, end - start, step + 0.8);
    if (r() < 0.5 + edge * 0.4) {
      const gap = start + r() * (end - start);
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillRect(gap, yy, (0.04 + r() * 0.2) * w, Math.max(1, step * 0.7));
      ctx.restore();
    }
  }
}

export function splatter(ctx: Ctx, cx: number, cy: number, radius: number, color: string, count: number, seed: number) {
  const r = seeded(seed);
  ctx.fillStyle = color;
  for (let i = 0; i < count; i += 1) {
    const a = r() * Math.PI * 2;
    const d = Math.pow(r(), 2.2) * radius;
    const size = (1 - d / radius) * 2.6 * r() + 0.4;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, size, 0, Math.PI * 2);
    ctx.fill();
  }
}
