import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { call } from '../../core/nui';
import { playSound } from '../../core/audio';
import { t, useLang } from '../../core/i18n';
import { PauseSettings } from './PauseSettings';
import styles from './pause.module.css';

interface Payload {
  name?: string;
  id?: number;
  server?: string;
  menuKey?: string;
  lobby?: boolean;
  shop?: boolean;
}

interface Section {
  title: string;
  entries: Entry[];
}

interface Entry {
  action: string;
  label: string;
  note: string;
  confirm?: string;
}

const CONFIRM_MS = 3000;

const ICONS: Record<string, JSX.Element> = {
  resume: <path d="M7 4.5v15l12-7.5Z" fill="currentColor" stroke="none" />,
  menu: <path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" fill="currentColor" stroke="none" />,
  lobby: (
    <>
      <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18M7 21h10M12 15v6" />
      <path d="M18 3H6v6a6 6 0 0 0 12 0V3Z" fill="currentColor" />
    </>
  ),
  shop: (
    <>
      <ellipse cx="12" cy="6" rx="7" ry="3" fill="currentColor" />
      <path d="M5 6v4c0 1.66 3.13 3 7 3s7-1.34 7-3V6M5 10v4c0 1.66 3.13 3 7 3s7-1.34 7-3v-4M5 14v4c0 1.66 3.13 3 7 3s7-1.34 7-3v-4" />
    </>
  ),
  map: (
    <>
      <path d="M12 22s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12Z" />
      <circle cx="12" cy="10" r="2.5" />
    </>
  ),
  settings: (
    <>
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  leave: <path d="M14 4H6a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h8M10 12h10M17 8l4 4-4 4" />,
};

const clockNow = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export function PauseApp({ payload }: { payload: unknown }) {
  const data = (payload ?? {}) as Payload;
  const lang = useLang();

  const sections = useMemo<Section[]>(() => {
    const play: Entry[] = [{ action: 'resume', label: 'Resume', note: 'Back to the fight' }];

    return [
      { title: 'Play', entries: play },
      {
        title: 'Game',
        entries: [
          { action: 'map', label: 'Map', note: 'Open the full map' },
          { action: 'settings', label: 'Settings', note: 'Language, IDs, crosshair and sky' },
        ],
      },
      {
        title: 'Session',
        entries: [{ action: 'leave', label: 'Disconnect', note: 'Leave the server', confirm: 'Press again to leave' }],
      },
    ];
  }, [lang]);

  const entries = useMemo(() => sections.flatMap((section) => section.entries), [sections]);

  const [index, setIndex] = useState(0);
  const [armed, setArmed] = useState<string | null>(null);
  const [panel, setPanel] = useState(false);
  const [clock, setClock] = useState(clockNow);
  const [frame, setFrame] = useState<CSSProperties>({});
  const busy = useRef(false);
  const armTimer = useRef<number | null>(null);

  useLayoutEffect(() => {
    const fit = () => {
      const scale = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);

      setFrame({
        '--s': scale,
        '--w': `${window.innerWidth / scale}px`,
        '--h': `${window.innerHeight / scale}px`,
      } as CSSProperties);
    };

    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(clockNow()), 15000);

    return () => {
      window.clearInterval(timer);
      if (armTimer.current !== null) window.clearTimeout(armTimer.current);
    };
  }, []);

  const disarm = () => {
    if (armTimer.current !== null) window.clearTimeout(armTimer.current);
    armTimer.current = null;
    setArmed(null);
  };

  const choose = (next: number) => {
    const wrapped = (next + entries.length) % entries.length;
    if (wrapped === index) return;

    disarm();
    setIndex(wrapped);
    playSound('navigate');
  };

  const run = async (entry: Entry) => {
    if (busy.current) return;

    if (entry.confirm && armed !== entry.action) {
      playSound('navigate');
      setArmed(entry.action);
      armTimer.current = window.setTimeout(disarm, CONFIRM_MS);
      return;
    }

    if (entry.action === 'settings') {
      playSound('select');
      setPanel(true);
      return;
    }

    busy.current = true;
    playSound('select');
    await call('pause', entry.action);
    busy.current = false;
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (panel) return;
      if (['ArrowRight', 'ArrowDown', 'd', 'D', 's', 'S'].includes(event.key)) choose(index + 1);
      else if (['ArrowLeft', 'ArrowUp', 'a', 'A', 'w', 'W'].includes(event.key)) choose(index - 1);
      else if (event.key === 'Enter') {
        if (!event.repeat) run(entries[index]);
      } else if (event.key === 'Escape' || event.key === 'p' || event.key === 'P') {
        if (!event.repeat) call('pause', 'resume');
      } else return;

      event.preventDefault();
    };

    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  let number = 0;

  return (
    <div className={styles.root} style={frame}>
      <div className={`${styles.stage} ${panel ? styles.stageCovered : ''}`}>
        <div className={styles.slab} />
        <div className={styles.wipe} />

        <header className={styles.head}>
          <h1>{t('Paused')}</h1>
          <div className={styles.player}>
            <b>{data.name ?? t('Player')}</b>
            {data.id !== undefined && <span>ID {data.id}</span>}
            <time>{clock}</time>
          </div>
        </header>

        <nav className={styles.list}>
          {sections.map((section) => (
            <div key={section.title} className={styles.section}>
              <span className={styles.title}>{t(section.title)}</span>

              {section.entries.map((entry) => {
                number += 1;
                const position = number - 1;
                const on = position === index;
                const hot = armed === entry.action;

                return (
                  <button
                    key={entry.action}
                    type="button"
                    tabIndex={-1}
                    className={`${styles.item} ${on ? styles.itemOn : ''} ${entry.confirm ? styles.itemDanger : ''} ${hot ? styles.itemHot : ''}`}
                    style={{ animationDelay: `${0.32 + position * 0.05}s` }}
                    onMouseEnter={() => choose(position)}
                    onClick={() => run(entry)}
                  >
                    <span className={styles.num}>{String(position + 1).padStart(2, '0')}</span>
                    <span className={styles.icon}>
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.9"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        {ICONS[entry.action]}
                      </svg>
                    </span>
                    <span className={styles.text}>
                      <b>{t(entry.label)}</b>
                      <em>{t((hot ? entry.confirm : entry.note) ?? '')}</em>
                    </span>
                    <i className={styles.stripes} />
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        {panel && <PauseSettings onClose={() => setPanel(false)} />}
      </div>
    </div>
  );
}
