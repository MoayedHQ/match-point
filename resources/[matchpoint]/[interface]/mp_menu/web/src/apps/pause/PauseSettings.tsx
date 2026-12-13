import { useEffect, useState, type CSSProperties } from 'react';
import { call } from '../../core/nui';
import { playSound } from '../../core/audio';
import { t, useLang } from '../../core/i18n';
import { CrosshairStudio, SkyStudio, type CrosshairView, type SkyView } from '../menu/Studio';
import styles from './settings.module.css';

interface Setting {
  key: string;
  label: string;
  description: string;
  value: boolean | number | string;
  type?: 'bool' | 'percent' | 'choice';
  min?: number;
  max?: number;
  step?: number;
  options?: { value: string; label: string }[];
}

interface View {
  settings: Setting[];
  keys: { key: string; label: string }[];
  crosshair?: CrosshairView;
  sky?: SkyView;
}

type Tab = 'general' | 'crosshair' | 'sky' | 'controls';

const TABS: { id: Tab; label: string; icon: JSX.Element }[] = [
  {
    id: 'general',
    label: 'General',
    icon: <path d="M4 6h16M4 12h16M4 18h10" />,
  },
  {
    id: 'crosshair',
    label: 'Crosshair',
    icon: (
      <>
        <circle cx="12" cy="12" r="7" />
        <path d="M12 2v5M12 17v5M2 12h5M17 12h5" />
      </>
    ),
  },
  {
    id: 'sky',
    label: 'Sky',
    icon: <path d="M7 18h10a4 4 0 0 0 .5-7.97A6 6 0 0 0 6 9.5 4.25 4.25 0 0 0 7 18Z" />,
  },
  {
    id: 'controls',
    label: 'Controls',
    icon: (
      <>
        <rect x="3" y="7" width="18" height="10" rx="2" />
        <path d="M7 12h2M8 11v2M15 11h.01M17 13h.01" />
      </>
    ),
  },
];

const ERRORS: Record<string, string> = {
  invalid_value: 'Action failed',
  rate_limited: 'Slow down',
  unavailable: 'Action failed',
};

export function PauseSettings({ onClose }: { onClose: () => void }) {
  useLang();
  const [tab, setTab] = useState<Tab>('general');
  const [view, setView] = useState<View | null>(null);
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    call<View>('pause', 'settingsView').then((result) => {
      if (!alive) return;
      if (result.ok && result.data) setView(result.data);
      else setFailed(true);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' && event.key !== 'Backspace') return;
      if ((event.target as HTMLElement | null)?.tagName === 'INPUT') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const save = async (key: string, value: boolean | number | string) => {
    const result = await call('pause', 'setting', { key, value });
    if (!result.ok) {
      playSound('error');
      setError(t(ERRORS[result.error ?? ''] ?? 'Action failed'));
      window.setTimeout(() => setError(null), 2600);
    }
  };

  const update = (key: string, value: boolean | number | string, commit: boolean) => {
    setView((v) => (v ? { ...v, settings: v.settings.map((s) => (s.key === key ? { ...s, value } : s)) } : v));
    if (commit) void save(key, value);
  };

  const go = (next: Tab) => {
    if (next === tab) return;
    playSound('navigate');
    setTab(next);
  };

  const choices = view?.settings.filter((s) => s.type === 'choice') ?? [];
  const switches = view?.settings.filter((s) => !s.type || s.type === 'bool') ?? [];
  const sliders = view?.settings.filter((s) => s.type === 'percent') ?? [];

  return (
    <section className={styles.panel}>
      <header className={styles.top}>
        <h2>{t('Settings')}</h2>
      </header>

      <nav className={styles.tabs}>
        {TABS.filter((item) => item.id !== 'sky' || !view || view.sky).map((item, number) => (
          <button
            key={item.id}
            type="button"
            className={item.id === tab ? styles.tabOn : ''}
            onClick={() => go(item.id)}
            onMouseEnter={() => playSound('hover')}
          >
            <small>{String(number + 1).padStart(2, '0')}</small>
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              {item.icon}
            </svg>
            <b>{t(item.label)}</b>
            <i className={styles.tabStripes} />
          </button>
        ))}
      </nav>

      <div className={styles.box} key={tab}>
        {!view && <p className={styles.empty}>{failed ? t('Settings are unavailable right now') : t('Loading')}</p>}

        {view && tab === 'general' && (
          <div className={styles.general}>
            <div className={styles.column}>
              {choices.length > 0 && (
                <div className={styles.group}>
                  <h4>{t('Display')}</h4>
                  {choices.map((s) => (
                    <div key={s.key} className={styles.row}>
                      <span>
                        <b>{t(s.label)}</b>
                        <small>{t(s.description)}</small>
                      </span>
                      <div className={styles.segment}>
                        {(s.options ?? []).map((o) => (
                          <button
                            key={o.value}
                            type="button"
                            className={o.value === s.value ? styles.segmentOn : ''}
                            onClick={() => {
                              if (o.value === s.value) return;
                              playSound('select');
                              update(s.key, o.value, true);
                            }}
                          >
                            {o.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className={styles.column}>
              <div className={styles.group}>
                <h4>{t('Player IDs')}</h4>
                {switches.map((s) => (
                  <button
                    key={s.key}
                    type="button"
                    role="switch"
                    aria-checked={s.value === true}
                    className={styles.row}
                    onClick={() => {
                      playSound('select');
                      update(s.key, !s.value, true);
                    }}
                  >
                    <span>
                      <b>{t(s.label)}</b>
                      <small>{t(s.description)}</small>
                    </span>
                    <i className={`${styles.lever} ${s.value ? styles.leverOn : ''}`} />
                  </button>
                ))}
                {sliders.map((s) => (
                  <div key={s.key} className={styles.row}>
                    <span>
                      <b>{t(s.label)}</b>
                      <small>{t(s.description)}</small>
                    </span>
                    <input
                      className={styles.slider}
                      type="range"
                      min={s.min ?? 0}
                      max={s.max ?? 100}
                      step={s.step ?? 1}
                      value={Number(s.value)}
                      style={
                        {
                          '--fill': `${((Number(s.value) - (s.min ?? 0)) / Math.max(1, (s.max ?? 100) - (s.min ?? 0))) * 100}%`,
                        } as CSSProperties
                      }
                      onChange={(e) => update(s.key, Number(e.target.value), false)}
                      onPointerUp={(e) => update(s.key, Number(e.currentTarget.value), true)}
                    />
                  </div>
                ))}
              </div>

              <div className={styles.group}>
                <h4>{t('Game')}</h4>
                <button
                  type="button"
                  className={styles.row}
                  onClick={() => {
                    playSound('select');
                    call('pause', 'graphics');
                  }}
                >
                  <span>
                    <b>{t('Graphics, audio and controls')}</b>
                    <small>{t('Open the game settings')}</small>
                  </span>
                  <kbd>{t('Open')}</kbd>
                </button>
              </div>
            </div>
          </div>
        )}

        {view && tab === 'crosshair' && view.crosshair && (
          <div className={styles.studio}>
            <CrosshairStudio view={view.crosshair} onCommit={(key, value) => void save(key, value)} />
          </div>
        )}

        {view && tab === 'sky' && view.sky && (
          <div className={`${styles.studio} ${styles.skyWrap}`}>
            <SkyStudio view={view.sky} onCommit={(key, value) => void save(key, value)} />
          </div>
        )}

        {view && tab === 'controls' && (
          <div className={styles.keys}>
            {view.keys.map((k) => (
              <div key={k.key} className={styles.keyRow}>
                <b>{t(k.label)}</b>
                <kbd>{k.key}</kbd>
              </div>
            ))}
          </div>
        )}
      </div>

      <footer className={styles.foot}>
        {error && <em>{error}</em>}
        <button type="button" onClick={onClose}>
          {t('Back')}
        </button>
      </footer>
    </section>
  );
}
