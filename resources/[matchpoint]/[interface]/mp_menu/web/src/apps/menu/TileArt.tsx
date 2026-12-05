import styles from './menu.module.css';

const TAU = Math.PI * 2;

function gearPath(cx: number, cy: number, radius: number, teeth: number, depth: number) {
  const points: string[] = [];
  for (let i = 0; i < teeth; i += 1) {
    const step = TAU / teeth;
    const a = i * step;
    for (const [angle, r] of [
      [a, radius],
      [a + step * 0.18, radius + depth],
      [a + step * 0.5, radius + depth],
      [a + step * 0.68, radius],
    ]) {
      points.push(`${(cx + Math.cos(angle) * r).toFixed(1)} ${(cy + Math.sin(angle) * r).toFixed(1)}`);
    }
  }
  return `M${points.join('L')}Z`;
}

export function ticks(cx: number, cy: number, radius: number, count: number, length: number, every: number) {
  let path = '';
  for (let i = 0; i < count; i += 1) {
    const a = (i / count) * TAU;
    const size = i % every === 0 ? length * 2 : length;
    path += `M${(cx + Math.cos(a) * radius).toFixed(1)} ${(cy + Math.sin(a) * radius).toFixed(1)}L${(cx + Math.cos(a) * (radius - size)).toFixed(1)} ${(cy + Math.sin(a) * (radius - size)).toFixed(1)}`;
  }
  return path;
}

export function rosette(cx: number, cy: number, radius: number, count: number) {
  return Array.from({ length: count }, (_, i) => {
    const a = (i / count) * TAU;
    return <circle key={i} cx={cx + Math.cos(a) * radius} cy={cy + Math.sin(a) * radius} r={radius} />;
  });
}

function Board() {
  return (
    <>
      <g className={styles.artSlow}>
        <path d={ticks(100, 92, 96, 72, 4, 6)} />
      </g>
      <path d="M26 176h148M26 176v-34h48v34M74 176v-62h52v62M126 176v-46h48v46" />
      <path
        className={styles.artHot}
        d="M100 96V82M86 40h28v16c0 12-6 22-14 26-8-4-14-14-14-26zM86 46H72c0 14 6 22 16 24M114 46h14c0 14-6 22-16 24M88 96h24"
      />
      <path d="M50 160v-8M100 160v-26M150 160v-14" />
    </>
  );
}

function Shop() {
  return (
    <>
      <g className={styles.artSlow}>
        <path d={ticks(100, 92, 96, 72, 4, 6)} />
      </g>
      <ellipse cx="84" cy="146" rx="46" ry="15" />
      <path d="M38 146v-14M130 146v-14M38 132a46 15 0 0 0 92 0M38 132v-14M130 132v-14M38 118a46 15 0 0 0 92 0" />
      <ellipse cx="84" cy="118" rx="46" ry="15" />
      <g className={styles.artFast}>
        <circle cx="126" cy="66" r="36" />
        <circle cx="126" cy="66" r="27" />
      </g>
      <path className={styles.artHot} d="M126 46l6 14 14 6-14 6-6 14-6-14-14-6 14-6z" />
    </>
  );
}

function Wardrobe() {
  return (
    <>
      <g className={styles.artSlow}>
        <path d={ticks(100, 100, 96, 72, 4, 6)} />
      </g>
      <path d="M100 30a10 10 0 1 1 10 10c-6 0-10 4-10 10M100 50L30 86h140z" />
      <path d="M62 70L34 96l16 16 14-10v76h72v-76l14 10 16-16-28-26M100 84v94" />
      <path className={styles.artHot} d="M84 66l16 18 16-18" />
      <path strokeDasharray="3 4" d="M72 104v66M128 104v66M72 130h20M108 130h20" />
    </>
  );
}

function Travel() {
  return (
    <>
      <g className={styles.artSlow}>
        <path d={ticks(100, 100, 94, 120, 5, 10)} />
        <circle cx="100" cy="100" r="76" />
      </g>
      <g className={styles.artFast}>
        <path d="M100 28l10 62 62 10-62 10-10 62-10-62-62-10 62-10z" />
        <path d="M100 28v144M28 100h144" strokeDasharray="2 5" />
        <path className={styles.artHot} d="M100 44l8 56h-16zM100 44v56" />
      </g>
      <circle cx="100" cy="100" r="5" />
    </>
  );
}

function Settings() {
  return (
    <>
      <g className={styles.artFast}>
        <path d={gearPath(76, 104, 56, 18, 9)} />
        <circle cx="76" cy="104" r="34" />
        <g opacity="0.5">{rosette(76, 104, 17, 18)}</g>
      </g>
      <g className={styles.artFastBack}>
        <path className={styles.artHot} d={gearPath(134, 36, 22, 10, 6)} />
        <circle cx="134" cy="36" r="9" />
      </g>
    </>
  );
}

function Controls() {
  const key = (x: number, y: number, label: string, hot?: boolean) => (
    <g key={label} className={hot ? styles.artHot : undefined} transform={`translate(${x} ${y})`}>
      <path d="M0 14L26 0l26 14-26 14zM0 14v12l26 14 26-14V14M26 28v12" />
      <text x="26" y="17" textAnchor="middle" transform="matrix(1 0 -0.2 .62 3 5)">
        {label}
      </text>
    </g>
  );
  return (
    <>
      <g className={styles.artSlow}>
        <path d={ticks(100, 100, 96, 72, 4, 6)} />
      </g>
      {key(74, 46, 'W', true)}
      {key(40, 70, 'A')}
      {key(74, 88, 'S')}
      {key(108, 70, 'D')}
      <path strokeDasharray="3 4" d="M34 150h132M100 134v32" />
    </>
  );
}

function Staff() {
  return (
    <>
      <g className={styles.artSlow} opacity="0.55">
        {rosette(100, 96, 30, 36)}
      </g>
      <path d="M100 18l66 20v58c0 42-28 68-66 86-38-18-66-44-66-86V38z" />
      <path d="M100 34l52 16v46c0 34-22 56-52 70-30-14-52-36-52-70V50z" />
      <path className={styles.artHot} d="M100 66v62M76 96h48" />
    </>
  );
}

function Cars() {
  return (
    <>
      <g className={styles.artSlow}>
        <path d={ticks(100, 100, 96, 72, 4, 6)} />
      </g>
      <path d="M42 128H20v-16l12-6 24-30q4-6 12-6h50q8 0 14 6l26 26 22 6q6 2 6 8v12h-28M126 128H74" />
      <path className={styles.artHot} d="M62 100l16-22h20v22zM106 78h14l20 22h-34z" />
      <g className={styles.artFast}>
        <circle cx="58" cy="128" r="16" />
        <path d="M58 116v24M46 128h24" />
      </g>
      <g className={styles.artFast}>
        <circle cx="142" cy="128" r="16" />
        <path d="M142 116v24M130 128h24" />
      </g>
      <path strokeDasharray="3 4" d="M14 152h172" />
    </>
  );
}

const ART: Record<string, () => JSX.Element> = {
  cars: Cars,
  shop: Shop,
  board: Board,
  wardrobe: Wardrobe,
  travel: Travel,
  settings: Settings,
  keys: Controls,
  admin: Staff,
};

export function TileArt({ id }: { id: string }) {
  const Drawing = ART[id];
  if (!Drawing) return null;
  return (
    <svg className={styles.tileDrawing} viewBox="0 0 200 200" fill="none" aria-hidden="true">
      <Drawing />
    </svg>
  );
}
