import { useEffect, useRef, type MutableRefObject } from 'react';

type Ctx = CanvasRenderingContext2D;

const TAU = Math.PI * 2;
const START = -Math.PI / 2;
const IVORY = '236, 233, 227';
const EMBER = '#f2d40c';

function layer(size: number, paint: (ctx: Ctx, c: number) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  paint(ctx, size / 2);
  return canvas;
}

function ticks(
  ctx: Ctx,
  c: number,
  radius: number,
  count: number,
  long: number,
  short: number,
  every: number,
  alpha: number,
) {
  for (let i = 0; i < count; i += 1) {
    const major = i % every === 0;
    const angle = (i / count) * TAU;
    const length = major ? long : short;
    ctx.strokeStyle = `rgba(${IVORY}, ${major ? alpha : alpha * 0.45})`;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(angle) * (radius - length), c + Math.sin(angle) * (radius - length));
    ctx.lineTo(c + Math.cos(angle) * radius, c + Math.sin(angle) * radius);
    ctx.stroke();
  }
}

function gear(ctx: Ctx, x: number, y: number, radius: number, teeth: number, depth: number) {
  ctx.beginPath();
  for (let i = 0; i < teeth; i += 1) {
    const step = TAU / teeth;
    const a = i * step;
    const points: [number, number][] = [
      [a, radius],
      [a + step * 0.18, radius + depth],
      [a + step * 0.5, radius + depth],
      [a + step * 0.68, radius],
    ];
    points.forEach(([angle, r], n) => {
      const px = x + Math.cos(angle) * r;
      const py = y + Math.sin(angle) * r;
      if (i === 0 && n === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
  }
  ctx.closePath();
  ctx.stroke();
}

function smallGear(size: number, unit: number, teeth: number) {
  return layer(size, (ctx, c) => {
    const radius = c - 8 * unit;
    ctx.lineWidth = Math.max(1, unit);
    ctx.strokeStyle = `rgba(${IVORY}, 0.5)`;
    gear(ctx, c, c, radius - 6 * unit, teeth, 6 * unit);
    ctx.strokeStyle = `rgba(${IVORY}, 0.2)`;
    for (let i = 0; i < 6; i += 1) {
      const angle = (i / 6) * TAU;
      ctx.beginPath();
      ctx.moveTo(c + Math.cos(angle) * radius * 0.25, c + Math.sin(angle) * radius * 0.25);
      ctx.lineTo(c + Math.cos(angle) * (radius - 10 * unit), c + Math.sin(angle) * (radius - 10 * unit));
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(c, c, radius * 0.25, 0, TAU);
    ctx.stroke();
  });
}

interface Props {
  size: number;
  progress: number;
  color: string;
  energy: MutableRefObject<number>;
  searching: boolean;
  charge?: boolean;
}

export function RankEngine({ size, progress, color, energy, searching, charge = true }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef({ progress, color, searching, shown: 0 });
  live.current.progress = progress;
  live.current.color = color;
  live.current.searching = searching;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return undefined;
    const density = Math.min(2, window.devicePixelRatio || 1);
    const full = Math.round(size * density);
    canvas.width = full;
    canvas.height = full;
    const ctx = canvas.getContext('2d')!;
    const unit = full / 640;
    const c = full / 2;

    const outer = layer(full, (g, m) => {
      g.lineWidth = Math.max(1, 1.1 * unit);
      ticks(g, m, m - 6 * unit, 240, 16 * unit, 7 * unit, 10, 0.5);
      g.strokeStyle = `rgba(${IVORY}, 0.14)`;
      g.beginPath();
      g.arc(m, m, m - 28 * unit, 0, TAU);
      g.stroke();
    });
    const toothed = layer(full, (g, m) => {
      g.lineWidth = Math.max(1, 1.1 * unit);
      g.strokeStyle = `rgba(${IVORY}, 0.26)`;
      gear(g, m, m, 244 * unit, 96, 8 * unit);
    });
    const rosette = layer(full, (g, m) => {
      const radius = 98 * unit;
      g.lineWidth = Math.max(0.5, 0.6 * unit);
      g.strokeStyle = `rgba(${IVORY}, 0.13)`;
      for (let i = 0; i < 90; i += 1) {
        const angle = (i / 90) * TAU;
        g.beginPath();
        g.arc(m + Math.cos(angle) * radius, m + Math.sin(angle) * radius, radius, 0, TAU);
        g.stroke();
      }
    });
    const split = layer(full, (g, m) => {
      g.lineWidth = 2 * unit;
      for (let i = 0; i < 12; i += 1) {
        const from = (i / 12) * TAU + 0.04;
        g.strokeStyle = `rgba(${IVORY}, ${i % 3 === 0 ? 0.42 : 0.16})`;
        g.beginPath();
        g.arc(m, m, 212 * unit, from, from + TAU / 12 - 0.08);
        g.stroke();
      }
    });
    const pinionSize = Math.round(150 * unit);
    const pinion = smallGear(pinionSize, unit, 16);
    const satellites = [
      { angle: 2.45, ratio: 3.2 },
      { angle: 0.7, ratio: -3.2 },
    ];

    const spin = (image: HTMLCanvasElement, angle: number) => {
      ctx.save();
      ctx.translate(c, c);
      ctx.rotate(angle);
      ctx.drawImage(image, -c, -c);
      ctx.restore();
    };

    let frame = 0;
    let previous = performance.now();
    let phase = 0;
    let boost = 0;
    let shock = 0;

    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      const dt = Math.min(0.05, (now - previous) / 1000);
      previous = now;
      const state = live.current;
      const target = state.searching ? 1 : energy.current;
      boost += (target - boost) * Math.min(1, dt * 5);
      phase += dt * (0.05 + boost * 0.9);
      ctx.clearRect(0, 0, full, full);

      const halo = ctx.createRadialGradient(c, c, 80 * unit, c, c, 300 * unit);
      halo.addColorStop(0, `rgba(242, 212, 12, ${0.03 + boost * 0.22})`);
      halo.addColorStop(1, 'rgba(242, 212, 12, 0)');
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, full, full);

      spin(outer, phase * 0.25);
      spin(toothed, -phase * 0.6);
      spin(split, phase * 0.9);
      spin(rosette, -phase * 0.35);

      satellites.forEach((item) => {
        const x = c + Math.cos(item.angle) * 318 * unit;
        const y = c + Math.sin(item.angle) * 318 * unit;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(phase * 0.6 * item.ratio);
        ctx.drawImage(pinion, -pinionSize / 2, -pinionSize / 2);
        ctx.restore();
      });

      state.shown += (state.progress - state.shown) * Math.min(1, dt * 3);
      const arc = 180 * unit;
      ctx.lineCap = 'round';
      ctx.lineWidth = 2 * unit;
      ctx.strokeStyle = `rgba(${IVORY}, 0.1)`;
      ctx.beginPath();
      ctx.arc(c, c, arc, 0, TAU);
      ctx.stroke();
      if (state.shown > 0.002) {
        const end = START + TAU * state.shown;
        ctx.lineWidth = 4 * unit;
        ctx.strokeStyle = state.color;
        ctx.beginPath();
        ctx.arc(c, c, arc, START, end);
        ctx.stroke();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(c + Math.cos(end) * arc, c + Math.sin(end) * arc, 6 * unit, 0, TAU);
        ctx.fill();
      }

      if (charge && energy.current > 0.01 && !state.searching) {
        ctx.lineWidth = 6 * unit;
        ctx.strokeStyle = EMBER;
        ctx.beginPath();
        ctx.arc(c, c, 228 * unit, START, START + TAU * energy.current);
        ctx.stroke();
      }

      if (state.searching) {
        const head = now / 900;
        const sweep = ctx.createConicGradient(head, c, c);
        sweep.addColorStop(0, 'rgba(242, 212, 12, 0)');
        sweep.addColorStop(0.82, 'rgba(242, 212, 12, 0)');
        sweep.addColorStop(1, 'rgba(242, 212, 12, 0.34)');
        ctx.fillStyle = sweep;
        ctx.beginPath();
        ctx.arc(c, c, 240 * unit, 0, TAU);
        ctx.arc(c, c, 150 * unit, TAU, 0, true);
        ctx.fill();
        shock = (shock + dt * 0.45) % 1;
        ctx.lineWidth = 1.5 * unit;
        ctx.strokeStyle = `rgba(242, 212, 12, ${(1 - shock) * 0.55})`;
        ctx.beginPath();
        ctx.arc(c, c, (150 + shock * 165) * unit, 0, TAU);
        ctx.stroke();
      }
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [size]);

  return <canvas ref={ref} aria-hidden="true" style={{ width: size, height: size, display: 'block' }} />;
}
