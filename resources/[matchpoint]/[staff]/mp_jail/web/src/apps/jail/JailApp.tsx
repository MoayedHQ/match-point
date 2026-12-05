import { useEffect, useRef, useState } from 'react';
import { subscribe } from '../../core/nui';
import styles from './jail.module.css';

interface JailState {
  remaining: number;
  total: number;
  reason: string;
}

const pad = (n: number) => String(n).padStart(2, '0');

const clock = (seconds: number) => {
  const s = Math.max(0, Math.ceil(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}:${pad(m)}:${pad(s % 60)}` : `${pad(m)}:${pad(s % 60)}`;
};

export function JailApp({ payload }: { payload: unknown }) {
  const [state, setState] = useState<JailState>(payload as JailState);
  const syncedAt = useRef(performance.now());
  const [now, setNow] = useState(performance.now());

  useEffect(
    () =>
      subscribe((message) => {
        if (message.app !== 'jail' || message.action !== 'sync') return;
        setState(message.payload as JailState);
        syncedAt.current = performance.now();
      }),
    [],
  );

  useEffect(() => {
    const timer = window.setInterval(() => setNow(performance.now()), 250);
    return () => window.clearInterval(timer);
  }, []);

  const left = Math.max(0, state.remaining - (now - syncedAt.current) / 1000);
  const served = Math.min(1, Math.max(0, 1 - left / Math.max(1, state.total)));

  return (
    <div className={styles.root}>
      <div className={styles.timer}>
        <strong>{clock(left)}</strong>
        <div className={styles.bar}>
          <i style={{ width: `${served * 100}%` }} />
        </div>
        {state.reason && <p>{state.reason}</p>}
      </div>
    </div>
  );
}
