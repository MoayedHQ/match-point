import { useEffect, useRef, useState } from 'react';
import { Icon, type IconName } from '../../../components/Icon';
import { Slider, Spinner } from '../../../components/Controls';
import { playSound } from '../../../core/audio';
import { api, Card, useAdmin } from '../shared';
import styles from '../admin.module.css';

interface WorldState {
  hour: number;
  minute: number;
  weather: string;
  freeze: boolean;
  types: string[];
}

const PRESETS: { label: string; hour: number; minute: number; icon: IconName }[] = [
  { label: 'Morning', hour: 8, minute: 0, icon: 'cloudSun' },
  { label: 'Noon', hour: 12, minute: 0, icon: 'sun' },
  { label: 'Sunset', hour: 19, minute: 0, icon: 'cloudSun' },
  { label: 'Night', hour: 22, minute: 0, icon: 'moon' },
  { label: 'Midnight', hour: 0, minute: 0, icon: 'moon' },
];

const WEATHER: Record<string, { label: string; icon: IconName }> = {
  EXTRASUNNY: { label: 'Extra sunny', icon: 'sun' },
  CLEAR: { label: 'Clear', icon: 'sun' },
  NEUTRAL: { label: 'Neutral', icon: 'cloudSun' },
  CLOUDS: { label: 'Clouds', icon: 'cloud' },
  OVERCAST: { label: 'Overcast', icon: 'cloud' },
  CLEARING: { label: 'Clearing', icon: 'cloudSun' },
  SMOG: { label: 'Smog', icon: 'fog' },
  FOGGY: { label: 'Foggy', icon: 'fog' },
  RAIN: { label: 'Rain', icon: 'rain' },
  THUNDER: { label: 'Thunder', icon: 'storm' },
  SNOWLIGHT: { label: 'Light snow', icon: 'snowflake' },
  SNOW: { label: 'Snow', icon: 'snowflake' },
  BLIZZARD: { label: 'Blizzard', icon: 'snow' },
  XMAS: { label: 'Christmas', icon: 'snowflake' },
  HALLOWEEN: { label: 'Halloween', icon: 'moon' },
};

const clock = (minutes: number) => {
  const h = Math.floor(minutes / 60) % 24;
  const m = Math.floor(minutes % 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

export function World() {
  const ctx = useAdmin();
  const [world, setWorld] = useState<WorldState | null>(null);
  const [minutes, setMinutes] = useState(720);
  const [busy, setBusy] = useState(false);
  const debounce = useRef<number | null>(null);

  const apply = async (patch: Partial<Pick<WorldState, 'hour' | 'minute' | 'weather' | 'freeze'>>, label: string) => {
    setBusy(true);
    const result = await api<WorldState>('setWorld', patch);
    setBusy(false);
    if (!result.ok || !result.data) {
      playSound('error');
      ctx.toast(`${label} failed: ${result.error ?? 'unknown error'}`, 'error');
      return;
    }
    playSound('success');
    setWorld(result.data);
    setMinutes(result.data.hour * 60 + result.data.minute);
    ctx.toast(label, 'success');
  };

  useEffect(() => {
    let alive = true;
    api<WorldState>('world').then((result) => {
      if (!alive) return;
      if (result.ok && result.data) {
        setWorld(result.data);
        setMinutes(result.data.hour * 60 + result.data.minute);
      } else {
        ctx.toast(`World unavailable: ${result.error ?? 'unknown error'}`, 'error');
      }
    });
    return () => {
      alive = false;
      if (debounce.current !== null) window.clearTimeout(debounce.current);
    };
  }, []);

  const onSlide = (value: number) => {
    setMinutes(value);
    if (debounce.current !== null) window.clearTimeout(debounce.current);
    debounce.current = window.setTimeout(() => {
      debounce.current = null;
      apply({ hour: Math.floor(value / 60), minute: value % 60 }, `Time set to ${clock(value)}`);
    }, 400);
  };

  if (!world) {
    return (
      <div className={styles.page}>
        <Spinner label="Loading world" />
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <header className={styles.pageHead}>
        <div>
          <div className="eyebrow">Synced for every player</div>
          <h1 className={styles.pageTitle}>World</h1>
        </div>
      </header>

      <Card
        title={`Time · ${clock(minutes)}`}
        icon="clock"
        action={
          <button
            type="button"
            className={`${styles.chip} ${world.freeze ? styles.chipActive : ''}`}
            disabled={busy}
            onClick={() => apply({ freeze: !world.freeze }, world.freeze ? 'Time resumed' : 'Time frozen')}
          >
            <Icon name={world.freeze ? 'lock' : 'unlock'} size={12} /> {world.freeze ? 'Frozen' : 'Running'}
          </button>
        }
      >
        <div className={styles.clock}>
          <b>{clock(minutes)}</b>
          <span>{world.freeze ? 'Time is frozen' : 'Time is running'}</span>
        </div>
        <div className={styles.chipRow}>
          {PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              disabled={busy}
              className={`${styles.chip} ${minutes === p.hour * 60 + p.minute ? styles.chipActive : ''}`}
              onClick={() => apply({ hour: p.hour, minute: p.minute }, `Time set to ${p.label.toLowerCase()}`)}
            >
              <Icon name={p.icon} size={12} /> {p.label}
            </button>
          ))}
        </div>
        <Slider label="Time of day" value={minutes} min={0} max={1435} step={5} onChange={onSlide} format={clock} />
      </Card>

      <Card title="Weather" icon="cloudSun">
        <div className={`${styles.toolGrid} ${styles.weatherGrid}`}>
          {world.types.map((type) => {
            const meta = WEATHER[type] ?? { label: type, icon: 'cloud' as IconName };
            const active = world.weather === type;
            return (
              <button
                key={type}
                type="button"
                disabled={busy || active}
                className={`${styles.tool} ${active ? styles.toolActive : ''}`}
                onClick={() => apply({ weather: type }, `Weather set to ${meta.label.toLowerCase()}`)}
              >
                <span className={styles.toolIcon}>
                  <Icon name={meta.icon} size={18} />
                </span>
                <span className={styles.toolLabel}>{meta.label}</span>
                <span className={styles.toolDesc}>{active ? 'Active now' : type}</span>
              </button>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
