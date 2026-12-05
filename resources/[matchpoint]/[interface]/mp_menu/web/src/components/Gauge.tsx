import { useEffect, useRef, useState, type ReactNode } from 'react';

type Ctx = CanvasRenderingContext2D;

const EMBER = '#f2d40c';
const START = Math.PI * 0.75;
const SWEEP = Math.PI * 1.5;

export function fit(canvas: HTMLCanvasElement) {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (w === 0 || h === 0) return null;
  const box = canvas.getBoundingClientRect();
  const scale = Math.max(1, (box.width / w) * (window.devicePixelRatio || 1));
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.scale(scale, scale);
  return { ctx, w, h };
}

function ticksRing(
  ctx: Ctx,
  cx: number,
  cy: number,
  radius: number,
  count: number,
  length: number,
  color: (t: number, i: number) => string | null,
) {
  for (let i = 0; i < count; i += 1) {
    const t = i / (count - 1);
    const stroke = color(t, i);
    if (!stroke) continue;
    const angle = START + SWEEP * t;
    ctx.strokeStyle = stroke;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(angle) * (radius - length), cy + Math.sin(angle) * (radius - length));
    ctx.lineTo(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius);
    ctx.stroke();
  }
}

function drawDial(ctx: Ctx, size: number, part: number) {
  const cx = size / 2;
  const cy = size / 2;
  const unit = size / 200;
  const ring = size / 2 - 8 * unit;
  ctx.clearRect(0, 0, size, size);

  const petal = (ring - 20 * unit) * 0.46;
  ctx.lineWidth = Math.max(0.5, 0.55 * unit);
  ctx.strokeStyle = 'rgba(236, 233, 227, 0.075)';
  for (let i = 0; i < 72; i += 1) {
    const angle = (i / 72) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(angle) * petal, cy + Math.sin(angle) * petal, petal, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.lineCap = 'round';
  ctx.lineWidth = 3 * unit;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.beginPath();
  ctx.arc(cx, cy, ring, START, START + SWEEP);
  ctx.stroke();

  if (part > 0) {
    ctx.strokeStyle = '#ececec';
    ctx.beginPath();
    ctx.arc(cx, cy, ring, START, START + SWEEP * part);
    ctx.stroke();
    const tip = START + SWEEP * part;
    ctx.fillStyle = EMBER;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(tip) * ring, cy + Math.sin(tip) * ring, 5 * unit, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.lineCap = 'butt';
  ctx.lineWidth = Math.max(1, 1.2 * unit);
  ticksRing(ctx, cx, cy, ring - 10 * unit, 61, 6 * unit, (t, i) => {
    if (part > 0 && t <= part) return 'rgba(236, 233, 227, 0.6)';
    return i % 10 === 0 ? 'rgba(255, 255, 255, 0.26)' : 'rgba(255, 255, 255, 0.09)';
  });
}

export function Count({
  value,
  suffix = '',
  start = 0,
  delay = 0,
  duration = 650,
}: {
  value: number;
  suffix?: string;
  start?: number;
  delay?: number;
  duration?: number;
}) {
  const [shown, setShown] = useState(start || value);
  const from = useRef(start);

  useEffect(() => {
    const origin = from.current;
    const began = performance.now() + delay;
    let frame = 0;
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - began) / duration));
      const next = origin + (value - origin) * (1 - (1 - t) ** 3);
      from.current = next;
      setShown(Math.round(next));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  return (
    <>
      {shown}
      {suffix}
    </>
  );
}

export function Gauge({
  value,
  max,
  size,
  children,
}: {
  value: number;
  max: number;
  size: number;
  children?: ReactNode;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const shown = useRef(0);
  const target = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return undefined;
    const surface = fit(canvas);
    if (!surface) return undefined;
    let frame = 0;
    const from = shown.current;
    const began = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - began) / 700));
      const eased = 1 - (1 - t) ** 3;
      shown.current = from + (target - from) * eased;
      drawDial(surface.ctx, size, shown.current);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target, size]);

  return (
    <span className="gauge" style={{ width: size, height: size }}>
      <canvas ref={ref} aria-hidden="true" style={{ width: size, height: size }} />
      <span className="gaugeValue">{children}</span>
    </span>
  );
}
