import { useEffect, useMemo, useState } from 'react';
import { Icon } from '../../../components/Icon';
import { playSound } from '../../../core/audio';
import { api } from '../shared';
import styles from './livemap.module.css';

interface Dot {
  src: number;
  accountId: number;
  name: string;
  label: string;
  x: number;
  y: number;
  z: number;
  bucket: number;
  health: number;
  inMatch: boolean;
  zone: string | null;
  frozen: boolean;
}

const REFRESH_MS = 3000;
const BOUNDS = { minX: -4200, maxX: 4600, minY: -4400, maxY: 8200 };
const W = 560;
const H = Math.round((W * (BOUNDS.maxY - BOUNDS.minY)) / (BOUNDS.maxX - BOUNDS.minX));
const ZONES = [
  { key: 'lobby', label: 'Lobby', x: 2800, y: -3830 },
  { key: 'streetfight', label: 'Street Fight', x: 104, y: -1940 },
  { key: 'rungun', label: 'Run & Gun', x: 1718, y: 3255 },
  { key: 'aim', label: 'Aim Training', x: -1336, y: -3044 },
];

const px = (x: number) => ((x - BOUNDS.minX) / (BOUNDS.maxX - BOUNDS.minX)) * W;
const py = (y: number) => H - ((y - BOUNDS.minY) / (BOUNDS.maxY - BOUNDS.minY)) * H;
const nameOf = (zone: string | null) => ZONES.find((z) => z.key === zone)?.label ?? zone ?? 'Lobby / free roam';

export function LiveMap({ onOpen }: { onOpen: (accountId: number) => void }) {
  const [dots, setDots] = useState<Dot[] | null>(null);
  const [error, setError] = useState('');
  const [hover, setHover] = useState<number | null>(null);
  const [only, setOnly] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      const result = await api<Dot[]>('map');
      if (!alive) return;
      setError(result.ok ? '' : (result.error ?? 'unavailable'));
      if (result.ok) setDots(result.data ?? []);
    };
    load();
    const timer = window.setInterval(load, REFRESH_MS);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, []);

  const groups = useMemo(() => {
    const map = new Map<string, Dot[]>();
    for (const d of dots ?? []) {
      const key = d.zone ?? 'free';
      map.set(key, [...(map.get(key) ?? []), d]);
    }
    return [...map.entries()].sort((a, b) => b[1].length - a[1].length);
  }, [dots]);

  const count = (key: string) =>
    (dots ?? []).filter((d) => (d.zone ?? 'lobby') === key && (key !== 'lobby' || d.bucket === 0)).length;
  const shown = (dots ?? []).filter((d) => !only || (d.zone ?? 'free') === only);
  const open = (d: Dot) => {
    playSound('select');
    onOpen(d.accountId);
  };

  return (
    <div className={styles.wrap}>
      <div className={styles.radar}>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet">
          <defs>
            <pattern id="mpGrid" width="40" height="40" patternUnits="userSpaceOnUse">
              <path d="M40 0H0V40" fill="none" stroke="#262326" strokeWidth="1" />
            </pattern>
          </defs>
          <rect width={W} height={H} fill="url(#mpGrid)" />
          {ZONES.map((z) => (
            <g key={z.key} className={styles.zone} transform={`translate(${px(z.x)} ${py(z.y)})`}>
              <circle r="26" />
              <text y="-34">
                {z.label}
                {count(z.key) > 0 ? ` · ${count(z.key)}` : ''}
              </text>
            </g>
          ))}
          {shown.map((d) => (
            <g
              key={d.src}
              className={`${styles.dot} ${d.inMatch ? styles.match : ''} ${hover === d.src ? styles.on : ''}`}
              style={{ transform: `translate(${px(d.x)}px, ${py(d.y)}px)` }}
              onMouseEnter={() => setHover(d.src)}
              onMouseLeave={() => setHover(null)}
              onClick={() => open(d)}
            >
              <circle className={styles.pulse} r="10" />
              <circle r="5" />
              {hover === d.src && (
                <text y="-14">
                  {d.name} · {d.src}
                </text>
              )}
            </g>
          ))}
        </svg>
        <div className={styles.legend}>
          <span>
            <i className={styles.lFree} />
            Free roam
          </span>
          <span>
            <i className={styles.lMatch} />
            In match
          </span>
          <span className={styles.live}>
            <b />
            Live · {REFRESH_MS / 1000}s
          </span>
        </div>
      </div>

      <aside className={styles.side}>
        <header>
          <h3>{dots?.length ?? 0} online</h3>
          {only && (
            <button type="button" onClick={() => setOnly(null)}>
              Show all
            </button>
          )}
        </header>
        {dots === null && <p className={styles.empty}>{error ? `Could not load: ${error}` : 'Loading...'}</p>}
        {dots?.length === 0 && <p className={styles.empty}>Nobody is online.</p>}
        <div className={styles.groups}>
          {groups.map(([zone, list]) => (
            <section key={zone} className={only && only !== zone ? styles.dim : ''}>
              <button type="button" className={styles.gHead} onClick={() => setOnly(only === zone ? null : zone)}>
                <Icon name="pin" size={14} />
                {nameOf(zone === 'free' ? null : zone)}
                <em>{list.length}</em>
              </button>
              {list.map((d) => (
                <button
                  key={d.src}
                  type="button"
                  className={`${styles.row} ${hover === d.src ? styles.on : ''}`}
                  onMouseEnter={() => setHover(d.src)}
                  onMouseLeave={() => setHover(null)}
                  onClick={() => open(d)}
                >
                  <span className={styles.id}>{d.src}</span>
                  <span className={styles.who}>
                    <b>{d.name}</b>
                    <small>
                      {Math.round(d.x)}, {Math.round(d.y)} · bucket {d.bucket}
                    </small>
                  </span>
                  {d.frozen && <Icon name="snow" size={14} />}
                  {d.inMatch && <span className={styles.tag}>MATCH</span>}
                </button>
              ))}
            </section>
          ))}
        </div>
      </aside>
    </div>
  );
}
