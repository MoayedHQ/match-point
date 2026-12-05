import { useEffect, useMemo, useState } from 'react';
import { playSound } from '../../core/audio';
import styles from './storm.module.css';

interface Storm {
  seconds: number;
  action: 'restart' | 'stop';
}

const INTRO_SECONDS = 8;
const FINAL_SECONDS = 10;
const ALARMS = new Set([300, 60, 30]);
const TAU = Math.PI * 2;

function spiralArm(offset: number) {
  const points: string[] = [];
  for (let i = 0; i <= 48; i += 1) {
    const t = i / 48;
    const angle = offset + t * TAU * 1.15;
    const radius = 14 + 82 * t ** 1.5;
    points.push(`${(100 + Math.cos(angle) * radius).toFixed(1)} ${(100 + Math.sin(angle) * radius).toFixed(1)}`);
  }
  return `M${points.join('L')}`;
}

function ringTicks() {
  let path = '';
  for (let i = 0; i < 72; i += 1) {
    const angle = (i / 72) * TAU;
    const inner = i % 6 === 0 ? 89 : 93;
    path += `M${(100 + Math.cos(angle) * 97).toFixed(1)} ${(100 + Math.sin(angle) * 97).toFixed(1)}L${(100 + Math.cos(angle) * inner).toFixed(1)} ${(100 + Math.sin(angle) * inner).toFixed(1)}`;
  }
  return path;
}

function Hurricane({ className }: { className: string }) {
  const arms = useMemo(() => Array.from({ length: 9 }, (_, i) => spiralArm((i / 9) * TAU)), []);
  const ticks = useMemo(ringTicks, []);
  return (
    <svg className={className} viewBox="0 0 200 200" fill="none" aria-hidden="true">
      <path className={styles.ring} d={ticks} />
      <g className={styles.arms}>
        {arms.map((d, i) => (
          <path key={d} d={d} className={i % 3 === 0 ? styles.armHot : undefined} />
        ))}
      </g>
      <circle className={styles.eye} cx="100" cy="100" r="11" />
      <circle className={styles.core} cx="100" cy="100" r="2.5" />
    </svg>
  );
}

const clock = (seconds: number) =>
  `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;

export function StormApp({ payload }: { payload: unknown }) {
  const data = payload as Storm;
  const total = Math.max(1, Math.floor(data.seconds));
  const [{ endsAt, startedAt }] = useState(() => ({ endsAt: Date.now() + total * 1000, startedAt: Date.now() }));
  const [left, setLeft] = useState(total);
  const label = data.action === 'stop' ? 'Server shuts down in' : 'Server restarts in';
  const elapsed = total - left;
  const stage =
    left <= FINAL_SECONDS
      ? 'final'
      : elapsed < INTRO_SECONDS && Date.now() - startedAt < INTRO_SECONDS * 1000
        ? 'intro'
        : 'docked';

  useEffect(() => {
    playSound('error');
    const timer = window.setInterval(() => {
      const next = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      setLeft((value) => {
        if (next !== value && (ALARMS.has(next) || (next > 0 && next <= FINAL_SECONDS))) playSound('error');
        return next;
      });
    }, 250);
    return () => window.clearInterval(timer);
  }, [endsAt]);

  if (stage === 'docked') {
    return (
      <div className={styles.dock} role="status">
        <Hurricane className={styles.dockArt} />
        <div>
          <strong>Hurricane warning</strong>
          <span>{label}</span>
        </div>
        <b>{clock(left)}</b>
        <i style={{ transform: `scaleX(${left / total})` }} />
      </div>
    );
  }

  return (
    <div className={`${styles.root} ${stage === 'final' ? styles.final : ''}`} role="alert">
      <Hurricane className={styles.art} />
      <div className={styles.stage}>
        <p>Severe weather alert</p>
        <h1>Hurricane warning</h1>
        <span>A hurricane is about to hit the city. Finish up and take shelter.</span>
        <em>{left > 0 ? label : 'The storm has arrived'}</em>
        <b key={stage === 'final' ? left : 'clock'}>{stage === 'final' ? left : clock(left)}</b>
      </div>
    </div>
  );
}
