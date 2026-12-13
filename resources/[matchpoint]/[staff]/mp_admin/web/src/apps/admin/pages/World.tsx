import { useEffect, useRef, useState } from 'react';
import type { IconName } from '../../../components/Icon';
import { Slider, Spinner } from '../../../components/Controls';
import { playSound } from '../../../core/audio';
import { api, useAdmin } from '../shared';
import { Orbit, type OrbitNode } from '../menu/Orbit';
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

  const nodes: OrbitNode[] = [
    {
      key: 'time',
      label: `Time ${clock(minutes)}`,
      title: clock(minutes),
      flag: world.freeze ? 'warn' : 'live',
      extra: (
        <Slider label="Time of day" value={minutes} min={0} max={1435} step={5} onChange={onSlide} format={clock} />
      ),
      actions: PRESETS.map((p) => ({
        name: p.label,
        icon: p.icon,
        text: world.freeze ? 'Time is frozen' : 'Time is running',
        disabled: busy,
        run: () => apply({ hour: p.hour, minute: p.minute }, `Time set to ${p.label.toLowerCase()}`),
      })),
    },
    {
      key: 'freeze',
      label: world.freeze ? 'Time frozen' : 'Time running',
      icon: world.freeze ? 'lock' : 'unlock',
      flag: world.freeze ? 'warn' : undefined,
      text: world.freeze ? 'The clock is stopped for every player' : 'The clock advances normally',
      hint: world.freeze ? 'Resume time' : 'Freeze time',
      run: () => {
        if (!busy) apply({ freeze: !world.freeze }, world.freeze ? 'Time resumed' : 'Time frozen');
      },
    },
    ...world.types.map((type): OrbitNode => {
      const meta = WEATHER[type] ?? { label: type, icon: 'cloud' as IconName };
      const active = world.weather === type;
      return {
        key: type,
        label: meta.label,
        icon: meta.icon,
        flag: active ? 'live' : undefined,
        text: active ? 'Active now' : `Weather type ${type}`,
        hint: active ? 'Active' : 'Set weather',
        run: () => {
          if (!busy && !active) apply({ weather: type }, `Weather set to ${meta.label.toLowerCase()}`);
        },
      };
    }),
  ];

  return <Orbit nodes={nodes} per={10} />;
}
