import { t } from '../core/i18n';
import { useEffect, useRef, useState } from 'react';
import styles from './controls.module.css';

function useThrottled(onChange: (value: number) => void) {
  const timer = useRef<number | null>(null);
  const pending = useRef<number | null>(null);
  const latest = useRef(onChange);
  latest.current = onChange;
  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );
  return (next: number) => {
    pending.current = next;
    if (timer.current !== null) return;
    timer.current = window.setTimeout(() => {
      timer.current = null;
      if (pending.current !== null) latest.current(pending.current);
      pending.current = null;
    }, 45);
  };
}

export function Slider({
  label,
  value,
  min,
  max,
  step = 0.01,
  onChange,
  format,
  centered,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  format?: (value: number) => string;
  centered?: boolean;
}) {
  const [local, setLocal] = useState(value);
  useEffect(() => setLocal(value), [value]);
  const push = useThrottled(onChange);
  const fill = ((local - min) / (max - min)) * 100;
  return (
    <label className={styles.slider}>
      <div className={styles.head}>
        <span className={styles.label}>{t(label)}</span>
        <span className={styles.hint}>{format ? format(local) : local.toFixed(2)}</span>
      </div>
      <input
        type="range"
        className={`${styles.range} ${centered ? styles.centered : ''}`}
        min={min}
        max={max}
        step={step}
        value={local}
        style={{ '--fill': `${fill}%` } as React.CSSProperties}
        onChange={(e) => {
          const next = Number(e.target.value);
          setLocal(next);
          push(next);
        }}
        onDoubleClick={() => {
          if (centered) {
            setLocal(0);
            onChange(0);
          }
        }}
      />
    </label>
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className={styles.spinnerWrap} role="status">
      <span className={styles.spinner} />
      {label && <span>{t(label)}</span>}
    </div>
  );
}
