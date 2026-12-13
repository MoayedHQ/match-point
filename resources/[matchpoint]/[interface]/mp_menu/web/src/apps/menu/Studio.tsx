import { useState, type CSSProperties, type ReactNode } from 'react';
import { playSound } from '../../core/audio';
import { t } from '../../core/i18n';
import styles from './studio.module.css';

type Value = boolean | number | string;
type Commit = (key: string, value: Value) => void;
interface Range {
  min: number;
  max: number;
  step: number;
  default: number;
}

export interface CrosshairView {
  styles: { key: string; label: string; stroke?: string; fill?: string }[];
  colors: { key: string; label: string; hex: string }[];
  sizes: Range;
  thicknesses: Range;
  opacities: Range;
  recoils: Range;
  recoil: number;
  style: string;
  color: string;
  size: number;
  thickness: number;
  opacity: number;
  outline: boolean;
}

export interface SkyView {
  weathers: { key: string; label: string; icon: string }[];
  presets: { label: string; time: number }[];
  step: number;
  custom: boolean;
  weather: string;
  time: number;
  freeze: boolean;
}

const SAFE_PATH = /^[MLHVAZmlhvaz0-9 .,e-]*$/;
const SAFE_COLOR = /^#[0-9a-f]{6}$/i;
const safePath = (value?: string) => (typeof value === 'string' && SAFE_PATH.test(value) ? value : '');

function Glyph({
  stroke,
  fill,
  color,
  px,
  thickness,
  opacity = 100,
  outline,
}: {
  stroke?: string;
  fill?: string;
  color: string;
  px: number;
  thickness: number;
  opacity?: number;
  outline: boolean;
}) {
  const s = safePath(stroke);
  const f = safePath(fill);
  const width = thickness * 0.9;
  return (
    <svg
      width={px}
      height={px}
      viewBox="-48 -48 96 96"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ opacity: opacity / 100 }}
      aria-hidden="true"
    >
      {outline && s && <path d={s} stroke="#000" strokeWidth={width + 2.2} />}
      {outline && f && <path d={f} fill="#000" stroke="#000" strokeWidth={2.2} />}
      {s && <path d={s} stroke={color} strokeWidth={width} />}
      {f && <path d={f} fill={color} />}
    </svg>
  );
}

function Slider({
  label,
  value,
  range,
  unit,
  onChange,
  onCommit,
}: {
  label: string;
  value: number;
  range: Range;
  unit: string;
  onChange: (v: number) => void;
  onCommit: (v: number) => void;
}) {
  return (
    <label className={styles.field}>
      <span>
        {t(label)}
        <b>
          {value}
          {unit}
        </b>
      </span>
      <input
        className={styles.slider}
        type="range"
        min={range.min}
        max={range.max}
        step={range.step}
        value={value}
        style={{ '--fill': `${((value - range.min) / Math.max(1, range.max - range.min)) * 100}%` } as CSSProperties}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerUp={(e) => onCommit(Number(e.currentTarget.value))}
        onKeyUp={(e) => onCommit(Number(e.currentTarget.value))}
      />
    </label>
  );
}

function Lever({ label, note, on, onToggle }: { label: string; note: string; on: boolean; onToggle: () => void }) {
  return (
    <button type="button" className={styles.switch} role="switch" aria-checked={on} onClick={onToggle}>
      <span>
        <b>{t(label)}</b>
        <small>{note ? t(note) : null}</small>
      </span>
      <i className={on ? styles.leverOn : ''} />
    </button>
  );
}

const BACKDROPS = [
  { key: 'dark', label: 'Dark', color: '#141416' },
  { key: 'wall', label: 'Wall', color: '#7d7b76' },
  { key: 'sky', label: 'Sky', color: '#8fbfe6' },
  { key: 'sand', label: 'Sand', color: '#d9c8a2' },
  { key: 'snow', label: 'Snow', color: '#eef1f4' },
];

export function CrosshairStudio({ view, onCommit }: { view: CrosshairView; onCommit: Commit }) {
  const [state, setState] = useState({
    style: view.style,
    color: view.color,
    size: view.size,
    thickness: view.thickness,
    opacity: view.opacity,
    outline: view.outline,
    recoil: view.recoil,
  });
  const [backdrop, setBackdrop] = useState(BACKDROPS[0]);

  const keys = {
    style: 'crosshairStyle',
    color: 'crosshairColor',
    size: 'crosshairSize',
    thickness: 'crosshairThickness',
    opacity: 'crosshairOpacity',
    outline: 'crosshairOutline',
    recoil: 'recoil',
  } as const;
  const local = (field: keyof typeof keys, value: Value) => setState((s) => ({ ...s, [field]: value }));
  const commit = (field: keyof typeof keys, value: Value) => {
    local(field, value);
    onCommit(keys[field], value);
  };

  const picked = view.styles.find((s) => s.key === state.style) ?? view.styles[0];
  const tone = view.colors.find((c) => c.key === state.color)?.hex ?? '#ffffff';
  const color = SAFE_COLOR.test(tone) ? tone : '#ffffff';
  const custom = Boolean(picked.stroke || picked.fill);

  const reset = () => {
    commit('color', 'white');
    commit('size', view.sizes.default);
    commit('thickness', view.thicknesses.default);
    commit('opacity', view.opacities.default);
    commit('outline', false);
  };

  return (
    <div className={styles.cross}>
      <aside className={styles.side}>
        <div className={styles.preview} style={{ background: backdrop.color }}>
          {custom ? (
            <Glyph
              stroke={picked.stroke}
              fill={picked.fill}
              color={color}
              px={Math.round((96 * state.size) / 100)}
              thickness={state.thickness}
              opacity={state.opacity}
              outline={state.outline}
            />
          ) : (
            <p>{t('The standard game crosshair')}</p>
          )}
          <em>{t('Actual size')}</em>
        </div>
        <div className={styles.backdrops}>
          {BACKDROPS.map((b) => (
            <button
              key={b.key}
              type="button"
              className={b.key === backdrop.key ? styles.chipOn : ''}
              onClick={() => {
                playSound('navigate');
                setBackdrop(b);
              }}
            >
              {t(b.label)}
            </button>
          ))}
        </div>
        <h3>{t(picked.label)}</h3>

        <div className={styles.field}>
          <span>
            {t('Color')}
            <b>{t(view.colors.find((c) => c.key === state.color)?.label ?? '')}</b>
          </span>
          <div className={styles.swatches}>
            {view.colors.map((c) => (
              <button
                key={c.key}
                type="button"
                aria-label={c.label}
                title={c.label}
                className={c.key === state.color ? styles.swatchOn : ''}
                style={{ background: SAFE_COLOR.test(c.hex) ? c.hex : '#fff' }}
                onClick={() => commit('color', c.key)}
              />
            ))}
          </div>
        </div>
        <Slider
          label="Size"
          unit="%"
          value={state.size}
          range={view.sizes}
          onChange={(v) => local('size', v)}
          onCommit={(v) => commit('size', v)}
        />
        <Slider
          label="Thickness"
          unit=""
          value={state.thickness}
          range={view.thicknesses}
          onChange={(v) => local('thickness', v)}
          onCommit={(v) => commit('thickness', v)}
        />
        <Slider
          label="Opacity"
          unit="%"
          value={state.opacity}
          range={view.opacities}
          onChange={(v) => local('opacity', v)}
          onCommit={(v) => commit('opacity', v)}
        />
        <Slider
          label="Recoil"
          unit="%"
          value={state.recoil}
          range={view.recoils}
          onChange={(v) => local('recoil', v)}
          onCommit={(v) => commit('recoil', v)}
        />
        <Lever
          label="Black outline"
          note="Keeps it readable on bright ground"
          on={state.outline}
          onToggle={() => commit('outline', !state.outline)}
        />
      </aside>

      <div className={styles.gallery}>
        <header>
          <b>{view.styles.length}</b> {t('crosshairs')}
          <span>{t('Click one to equip it')}</span>
          <button type="button" className={styles.reset} onClick={reset}>
            Reset look
          </button>
        </header>
        <ul>
          {view.styles.map((s) => {
            const on = s.key === state.style;
            return (
              <li key={s.key}>
                <button
                  type="button"
                  className={`${styles.card} ${on ? styles.cardOn : ''}`}
                  aria-pressed={on}
                  onMouseEnter={() => playSound('hover')}
                  onClick={() => commit('style', s.key)}
                >
                  <span>
                    {s.stroke || s.fill ? (
                      <Glyph
                        stroke={s.stroke}
                        fill={s.fill}
                        color={color}
                        px={96}
                        thickness={state.thickness}
                        outline={state.outline}
                      />
                    ) : (
                      <i>GTA</i>
                    )}
                  </span>
                  <b>{t(s.label)}</b>
                  {on && <em>{t('Equipped')}</em>}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

const WEATHER_ICONS: Record<string, ReactNode> = {
  sun: (
    <>
      <circle cx="12" cy="12" r="4.2" />
      <path d="M12 2.5v2.6M12 18.9v2.6M2.5 12h2.6M18.9 12h2.6M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8" />
    </>
  ),
  cloud: <path d="M7 18.5a4.2 4.2 0 0 1-.5-8.4 5.6 5.6 0 0 1 10.8 1.2 3.7 3.7 0 0 1-.6 7.2z" />,
  rain: (
    <>
      <path d="M7 14.5a4.2 4.2 0 0 1-.5-8.4 5.6 5.6 0 0 1 10.8 1.2 3.7 3.7 0 0 1-.6 7.2z" />
      <path d="M8.5 17.5l-1 3M12.5 17.5l-1 3M16.5 17.5l-1 3" />
    </>
  ),
  bolt: (
    <>
      <path d="M7 14a4.2 4.2 0 0 1-.5-8.4 5.6 5.6 0 0 1 10.8 1.2 3.7 3.7 0 0 1 .6 7" />
      <path d="M13 11.5l-3 5h3.4l-2 5" />
    </>
  ),
  snow: <path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9M12 3l-2 2M12 3l2 2M12 21l-2-2M12 21l2-2" />,
  fog: <path d="M4 7.5h16M2.5 12h14M7 16.5h14.5M4 21h10" />,
  haze: (
    <>
      <circle cx="12" cy="10" r="3.6" />
      <path d="M3 17h18M6 21h12" />
    </>
  ),
  moon: <path d="M19.5 14.6A8.3 8.3 0 0 1 9.4 4.5a8.3 8.3 0 1 0 10.1 10.1z" />,
};

const clock = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

export function SkyStudio({ view, onCommit }: { view: SkyView; onCommit: Commit }) {
  const [state, setState] = useState({
    custom: view.custom,
    weather: view.weather,
    time: view.time,
    freeze: view.freeze,
  });

  const enable = () => {
    if (!state.custom) onCommit('skyCustom', true);
  };
  const setWeather = (key: string) => {
    enable();
    setState((s) => ({ ...s, custom: true, weather: key }));
    onCommit('skyWeather', key);
  };
  const setTime = (time: number) => {
    enable();
    setState((s) => ({ ...s, custom: true, time }));
    onCommit('skyTime', time);
  };
  const setFreeze = (freeze: boolean) => {
    enable();
    setState((s) => ({ ...s, custom: true, freeze }));
    onCommit('skyFreeze', freeze);
  };
  const setCustom = (custom: boolean) => {
    setState((s) => ({ ...s, custom }));
    onCommit('skyCustom', custom);
  };

  const max = 1440 - view.step;
  const shown = Math.min(max, Math.round(state.time / view.step) * view.step);

  return (
    <div className={styles.sky}>
      <Lever
        label="My own sky"
        note={state.custom ? 'Only you see this weather and time' : 'Off: you see the server weather and time'}
        on={state.custom}
        onToggle={() => setCustom(!state.custom)}
      />

      <section className={state.custom ? '' : styles.idle}>
        <div className={styles.clock}>
          <strong>{clock(state.time)}</strong>
          <em className={state.freeze ? styles.tagOn : ''}>{t(state.freeze ? 'Frozen' : 'Running')}</em>
        </div>
        <input
          className={styles.slider}
          type="range"
          min={0}
          max={max}
          step={view.step}
          value={shown}
          aria-label="Time of day"
          style={{ '--fill': `${(shown / max) * 100}%` } as CSSProperties}
          onChange={(e) => setState((s) => ({ ...s, time: Number(e.target.value) }))}
          onPointerUp={(e) => setTime(Number(e.currentTarget.value))}
          onKeyUp={(e) => setTime(Number(e.currentTarget.value))}
        />
        <div className={styles.presets}>
          {view.presets.map((p) => (
            <button
              key={p.label}
              type="button"
              className={state.custom && state.time === p.time ? styles.chipOn : ''}
              onClick={() => setTime(p.time)}
            >
              {t(p.label)}
              <small>{clock(p.time)}</small>
            </button>
          ))}
        </div>
        <Lever
          label="Freeze time"
          note={state.freeze ? 'The clock stays at this time' : 'The clock keeps running from this time'}
          on={state.freeze}
          onToggle={() => setFreeze(!state.freeze)}
        />

        <h3>{t('Weather')}</h3>
        <ul className={styles.weathers}>
          {view.weathers.map((w) => {
            const on = state.custom && w.key === state.weather;
            return (
              <li key={w.key}>
                <button
                  type="button"
                  className={`${styles.weather} ${on ? styles.weatherOn : ''}`}
                  aria-pressed={on}
                  onMouseEnter={() => playSound('hover')}
                  onClick={() => setWeather(w.key)}
                >
                  <svg
                    width="30"
                    height="30"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    {WEATHER_ICONS[w.icon] ?? WEATHER_ICONS.sun}
                  </svg>
                  <b>{t(w.label)}</b>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
