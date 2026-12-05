import { useId, type ReactNode } from 'react';

type Point = [number, number];

const CENTER: Point = [50, 52];

function mix(hex: string, target: number, amount: number) {
  const value = hex.replace('#', '');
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

export function RankEmblem({
  tier,
  color,
  size,
  unranked,
}: {
  tier: string;
  color: string;
  size: number;
  unranked?: boolean;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const design = DESIGNS[tier] ?? DESIGNS.Bronze;
  const frame = path(design.frame);
  const rim = path(scale(design.frame, 0.86));
  const face = path(scale(design.frame, 0.8));
  const light = mix(color, 255, 0.35);
  const deep = mix(color, 0, 0.55);
  const left = `l${uid}`;

  let body: ReactNode;
  if (unranked) {
    body = (
      <>
        <path d={face} fill="#0e0e11" />
        <path d={frame} fill="none" stroke={color} strokeWidth="3" strokeDasharray="6 5" strokeLinejoin="round" />
        <text
          x="50"
          y="54"
          fill={color}
          fontFamily="Anton, Impact, sans-serif"
          fontSize="34"
          textAnchor="middle"
          dominantBaseline="middle"
        >
          ?
        </text>
      </>
    );
  } else {
    body = (
      <>
        <defs>
          <clipPath id={left}>
            <rect x="0" y="0" width="50" height="100" />
          </clipPath>
        </defs>
        {design.wings?.map((wing, i) => (
          <path key={i} d={path(wing)} fill={i === 0 ? color : deep} />
        ))}
        <path d={frame} fill={deep} />
        <path d={frame} fill={color} clipPath={`url(#${left})`} />
        <path d={rim} fill={mix(color, 0, 0.72)} />
        <path d={face} fill="#0e0e11" />
        <g fill={color}>
          {design.motif.map((d) => (
            <path key={d} d={d} />
          ))}
        </g>
        <g fill={light} clipPath={`url(#${left})`}>
          {design.motif.map((d) => (
            <path key={d} d={d} />
          ))}
        </g>
      </>
    );
  }

  return (
    <span style={{ position: 'relative', display: 'inline-block', flex: 'none', width: size, height: size }}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 100 100"
        aria-hidden="true"
        style={{ display: 'block', overflow: 'visible' }}
      >
        {body}
      </svg>
    </span>
  );
}
