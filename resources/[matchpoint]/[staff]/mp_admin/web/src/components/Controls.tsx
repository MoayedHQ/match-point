import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';
import styles from './controls.module.css';

export function Stepper({
  label,
  value,
  min,
  max,
  onChange,
  disabled,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  const span = max - min + 1;
  const wrap = (v: number) => (span <= 0 ? min : ((((v - min) % span) + span) % span) + min);
  const empty = max < min;
  const commit = () => {
    const parsed = Number.parseInt(draft, 10);
    if (Number.isFinite(parsed) && parsed >= min && parsed <= max) onChange(parsed);
    else setDraft(String(value));
  };
  return (
    <div className={styles.stepper}>
      <div className={styles.head}>
        <span className={styles.label}>{label}</span>
        <span className={styles.hint}>{empty ? '—' : `${max - min + 1}`}</span>
      </div>
      <div className={styles.stepperBody}>
        <button
          type="button"
          className={styles.stepButton}
          disabled={disabled || empty}
          onClick={() => onChange(wrap(value - 1))}
        >
          <Icon name="chevronLeft" size={16} />
        </button>
        <input
          className={styles.stepInput}
          value={draft}
          disabled={disabled || empty}
          inputMode="numeric"
          onChange={(e) => setDraft(e.target.value.replace(/[^0-9-]/g, ''))}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit();
          }}
        />
        <button
          type="button"
          className={styles.stepButton}
          disabled={disabled || empty}
          onClick={() => onChange(wrap(value + 1))}
        >
          <Icon name="chevronRight" size={16} />
        </button>
      </div>
    </div>
  );
}

export function Slider({
  label,
  value,
  min,
  max,
  step = 0.01,
  onChange,
  format,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  format?: (value: number) => string;
}) {
  const [local, setLocal] = useState(value);
  const timer = useRef<number | null>(null);
  const pending = useRef<number | null>(null);
  useEffect(() => setLocal(value), [value]);
  const push = (next: number) => {
    setLocal(next);
    pending.current = next;
    if (timer.current !== null) return;
    timer.current = window.setTimeout(() => {
      timer.current = null;
      if (pending.current !== null) onChange(pending.current);
      pending.current = null;
    }, 45);
  };
  const percent = ((local - min) / (max - min)) * 100;
  return (
    <label className={styles.slider}>
      <div className={styles.head}>
        <span className={styles.label}>{label}</span>
        <span className={styles.hint}>{format ? format(local) : local.toFixed(2)}</span>
      </div>
      <input
        type="range"
        className={styles.range}
        min={min}
        max={max}
        step={step}
        value={local}
        style={{ '--fill': `${percent}%` } as React.CSSProperties}
        onChange={(e) => push(Number(e.target.value))}
      />
    </label>
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className={styles.spinnerWrap} role="status">
      <span className={styles.spinner} />
      {label && <span>{label}</span>}
    </div>
  );
}
