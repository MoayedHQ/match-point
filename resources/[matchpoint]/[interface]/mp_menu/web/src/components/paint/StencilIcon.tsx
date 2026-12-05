import { Paint } from './Paint';

function gearPath() {
  const points: string[] = [];
  const teeth = 8;
  for (let i = 0; i < teeth; i += 1) {
    const a = (i / teeth) * Math.PI * 2;
    const spread = Math.PI / teeth;
    [
      [8.6, -spread * 0.95],
      [11.4, -spread * 0.5],
      [11.4, spread * 0.5],
      [8.6, spread * 0.95],
    ].forEach(([radius, offset]) => {
      points.push(`${12 + Math.cos(a + offset) * radius} ${12 + Math.sin(a + offset) * radius}`);
    });
  }
  return `M${points.join('L')}ZM12 7.6a4.4 4.4 0 1 0 0 8.8 4.4 4.4 0 0 0 0-8.8z`;
}

const SHAPES = {
  trophy:
    'M6 2h12v2h4v3a5 5 0 0 1-4.6 5A6 6 0 0 1 13 15.8V19h4v3H7v-3h4v-3.2A6 6 0 0 1 6.6 12 5 5 0 0 1 2 7V4h4zM4 6v1a3 3 0 0 0 2 2.8V6zm14 0v3.8A3 3 0 0 0 20 7V6z',
  crown: 'M2 6.5l5.2 5.2L12 3.5l4.8 8.2L22 6.5 20 18.5H4zM4 20h16v2.2H4z',
  shirt:
    'M8 2.5 3.8 4.6 1.2 10l3.9 2 .9-1.6V21.5h12V10.4l.9 1.6 3.9-2-2.6-5.4L16 2.5c-.6 2.5-2.4 3.8-4 3.8S8.6 5 8 2.5z',
  pack: 'M9 1.5h6a2 2 0 0 1 2 2v1.7a6 6 0 0 1 4 5.6v10.2a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V10.8a6 6 0 0 1 4-5.6V3.5a2 2 0 0 1 2-2zm0 2v1.2h6V3.5zM7 14v8h10v-8zM9 9v2.2h6V9zM10 16.2h4v2h-4z',
  compass:
    'M12 1a11 11 0 1 0 0 22 11 11 0 0 0 0-22zm0 3a8 8 0 1 1 0 16 8 8 0 0 1 0-16zM17.2 6.8l-3.1 7.3-7.3 3.1 3.1-7.3zM12 10.7a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6z',
  gear: gearPath(),
  keys: 'M1 5.5h22v13H1zM3.6 8v2.2h2.2V8zM7.6 8v2.2h2.2V8zM11.6 8v2.2h2.2V8zM15.6 8v2.2h4.8V8zM3.6 12.2v2.4h3.2v-2.4zM8.6 12.2v2.4h6.8v-2.4zM17.2 12.2v2.4h3.2v-2.4z',
  shield:
    'M12 1l9.5 3.2V11c0 6.4-4.2 10.2-9.5 12.5C6.7 21.2 2.5 17.4 2.5 11V4.2zM12 4.4 5.6 6.5V11c0 4.3 2.6 7.2 6.4 9.2z',
  pin: 'M12 1a8.2 8.2 0 0 0-8.2 8.2C3.8 15.4 12 23.4 12 23.4s8.2-8 8.2-14.2A8.2 8.2 0 0 0 12 1zm0 5a3.2 3.2 0 1 1 0 6.4A3.2 3.2 0 0 1 12 6z',
  hanger:
    'M12 2a3 3 0 0 0-3 3h2.2A.8.8 0 1 1 12.5 5.7c-.9.5-1.6 1.2-1.6 2.4v.6L1.3 15.6c-1 .8-.5 2.4.8 2.4h19.8c1.3 0 1.8-1.6.8-2.4l-9.6-6.9v-.5c0-.3.2-.5.6-.8A3 3 0 0 0 12 2zm0 9-6.6 4.8h13.2z',
} as const;

export type StencilName = keyof typeof SHAPES;

export function StencilIcon({ name, size, color }: { name: StencilName; size: number; color: string }) {
  return (
    <span style={{ position: 'relative', display: 'inline-block', flex: 'none', width: size, height: size }}>
      <Paint
        deps={[name, color]}
        draw={(ctx, w, h) => {
          ctx.save();
          ctx.scale(w / 24, h / 24);
          ctx.fillStyle = color;
          ctx.fill(new Path2D(SHAPES[name]), 'evenodd');
          ctx.restore();
          ctx.save();
          ctx.globalCompositeOperation = 'source-atop';
          ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
          ctx.fillRect(0, h * 0.62, w, h * 0.38);
          ctx.restore();
        }}
      />
    </span>
  );
}
