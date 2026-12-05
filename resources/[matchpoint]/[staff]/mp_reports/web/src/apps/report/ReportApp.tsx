import { useEffect, useMemo, useState } from 'react';
import { call } from '../../core/nui';
import { playSound } from '../../core/audio';
import styles from './report.module.css';

interface Player {
  src?: number;
  account?: number;
  name: string;
  label: string;
  left?: number;
  you?: boolean;
}
interface Category {
  key: string;
  label: string;
}
interface Setup {
  players: Player[];
  categories: Category[];
  cooldown: number;
  messageMin: number;
  messageMax: number;
  preset?: string;
}

export function ReportApp({ payload }: { payload: unknown }) {
  const setup = payload as Setup;
  const players = setup.players ?? [];
  const presetMatch = useMemo(() => {
    const preset = String(setup.preset ?? '')
      .trim()
      .toLowerCase();
    if (!preset) return null;
    return (
      players.find(
        (p) =>
          (p.src !== undefined && String(p.src) === preset) ||
          p.label.toLowerCase() === preset ||
          p.label.toLowerCase() === `#${preset}`,
      ) ?? null
    );
  }, []);
  const [query, setQuery] = useState(presetMatch ? '' : String(setup.preset ?? ''));
  const [target, setTarget] = useState<Player | null>(presetMatch);
  const [category, setCategory] = useState(setup.categories[0]?.key ?? 'other');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState(setup.cooldown ?? 0);

  useEffect(() => {
    if (wait <= 0) return undefined;
    const timer = window.setTimeout(() => setWait((w) => w - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [wait]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? players.filter(
          (p) => p.name.toLowerCase().includes(q) || p.label.toLowerCase().includes(q) || String(p.src) === q,
        )
      : players;
    return list.slice(0, 40);
  }, [query]);

  const close = () => {
    playSound('close');
    call('report', 'close');
  };
  const length = message.trim().length;
  const ready = length >= setup.messageMin && wait <= 0 && !busy;

  const submit = async () => {
    if (!ready) return;
    setBusy(true);
    setError(null);
    const result = await call<{ id: number }>(
      'report',
      'submit',
      target
        ? {
            target: target.src,
            account: target.src === undefined ? target.account : undefined,
            category,
            message: message.trim(),
          }
        : { targetText: query.trim() || undefined, category, message: message.trim() },
    );
    setBusy(false);
    if (result.ok) playSound('success');
    else {
      playSound('error');
      setError(result.error ?? 'Report could not be sent');
    }
  };

  return (
    <div className={styles.root}>
      <div className={styles.panel}>
        <header className={styles.head}>
          <span className={styles.kicker}>Report a player</span>
          <span className={styles.headLine} />
          <button type="button" className={styles.esc} onClick={close}>
            Esc
          </button>
        </header>

        <section className={styles.block}>
          <h3>
            <b>01</b> Who <small>optional</small>
          </h3>
          {target ? (
            <div className={styles.picked}>
              <span className={styles.mark}>#{target.label}</span>
              <strong dir="auto">{target.name}</strong>
              {target.left !== undefined && <em className={styles.left}>left {target.left}m ago</em>}
              <button
                type="button"
                className={styles.link}
                onClick={() => {
                  setTarget(null);
                  playSound('cancel');
                }}
              >
                Change
              </button>
            </div>
          ) : (
            <>
              <input
                className={styles.search}
                autoFocus
                dir="auto"
                placeholder="Player ID or name, leave empty if you do not know"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <div className={styles.players} hidden={filtered.length === 0 && query.trim() === ''}>
                {query.trim() !== '' && filtered.length === 0 && (
                  <span className={styles.none}>Not in the list, it will be sent as written</span>
                )}
                {filtered.map((p, i) => (
                  <button
                    key={p.src !== undefined ? `s${p.src}` : `a${p.account}`}
                    type="button"
                    className={styles.player}
                    style={{ animationDelay: `${Math.min(i, 12) * 22}ms` }}
                    onClick={() => {
                      setTarget(p);
                      playSound('select');
                    }}
                  >
                    <span className={styles.mark}>#{p.label}</span>
                    <span dir="auto">{p.name}</span>
                    {p.left !== undefined && <em className={styles.left}>left {p.left}m ago</em>}
                    {p.you && <em className={styles.left}>you</em>}
                  </button>
                ))}
              </div>
            </>
          )}
        </section>

        <section className={styles.block}>
          <h3>
            <b>02</b> What happened
          </h3>
          <div className={styles.chips}>
            {setup.categories.map((c) => (
              <button
                key={c.key}
                type="button"
                className={`${styles.chip} ${category === c.key ? styles.chipOn : ''}`}
                onClick={() => {
                  setCategory(c.key);
                  playSound('hover');
                }}
              >
                {c.label}
              </button>
            ))}
          </div>
        </section>

        <section className={styles.block}>
          <h3>
            <b>03</b> Details
          </h3>
          <textarea
            className={styles.message}
            dir="auto"
            rows={4}
            maxLength={setup.messageMax}
            value={message}
            placeholder="Describe what you saw. Time, place and what they did helps staff act fast."
            onChange={(e) => setMessage(e.target.value)}
          />
          <div className={styles.meter}>
            <span style={{ transform: `scaleX(${Math.min(1, message.length / setup.messageMax)})` }} />
          </div>
          <div className={styles.foot}>
            <span>
              {length < setup.messageMin
                ? `${setup.messageMin - length} more characters`
                : 'Chat and positions are attached automatically'}
            </span>
            <span>
              {message.length} / {setup.messageMax}
            </span>
          </div>
        </section>

        {error && <p className={styles.error}>{error}</p>}

        <footer className={styles.actions}>
          <button type="button" className={styles.cancel} onClick={close}>
            Cancel
          </button>
          <button type="button" className={styles.send} disabled={!ready} onClick={submit}>
            {busy ? 'Sending' : wait > 0 ? `Wait ${wait}s` : 'Send report'}
          </button>
        </footer>
      </div>
    </div>
  );
}
