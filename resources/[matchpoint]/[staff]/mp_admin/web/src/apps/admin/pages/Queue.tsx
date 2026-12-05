import { useEffect, useState } from 'react';
import { Icon } from '../../../components/Icon';
import { Spinner } from '../../../components/Controls';
import { playSound } from '../../../core/audio';
import { api, Badge, Card, Empty, fmtDate, useAdmin } from '../shared';
import styles from '../admin.module.css';

interface Entry {
  id: number;
  position: number;
  accountId?: number;
  name: string;
  points: number;
  tier: string;
  waited: number;
  reserved: boolean;
  front: boolean;
}
interface Priority {
  accountId: number;
  name: string;
  points: number;
  note?: string;
  expiresAt?: number;
}
interface Tier {
  label: string;
  points: number;
}
interface State {
  paused: boolean;
  online: number;
  joining: number;
  maxSlots: number;
  reservedSlots: number;
  maxPoints: number;
  tiers: Tier[];
  entries: Entry[];
  priorities: Priority[];
}

const ERRORS: Record<string, string> = {
  entry_not_found: 'That player already left the queue',
  invalid_points: 'Points are out of range',
  database_error: 'Database unavailable',
};

const DURATIONS: { label: string; days?: number }[] = [
  { label: '7 days', days: 7 },
  { label: '30 days', days: 30 },
  { label: '90 days', days: 90 },
  { label: 'Permanent' },
];

const clock = (seconds: number) =>
  `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;

export function Queue() {
  const ctx = useAdmin();
  const [state, setState] = useState<State | null>(null);
  const [busy, setBusy] = useState(false);
  const [target, setTarget] = useState('');
  const [points, setPoints] = useState(250);
  const [duration, setDuration] = useState(1);
  const [note, setNote] = useState('');

  const load = async () => {
    const result = await api<State>('queueState');
    if (result.ok && result.data) setState(result.data);
    else ctx.toast(`Queue unavailable: ${result.error ?? 'unknown error'}`, 'error');
  };

  useEffect(() => {
    load();
    const timer = window.setInterval(load, 3000);
    return () => window.clearInterval(timer);
  }, []);

  const run = async (body: Record<string, unknown>, label: string) => {
    setBusy(true);
    const result = await api('queueAction', body);
    setBusy(false);
    if (result.ok) {
      playSound('success');
      ctx.toast(label, 'success');
    } else {
      playSound('error');
      ctx.toast((result.error && ERRORS[result.error]) ?? `Failed: ${result.error ?? 'unknown error'}`, 'error');
    }
    load();
    return result.ok;
  };

  const grant = async () => {
    const value = target.trim();
    if (!value) return;
    const body = {
      action: 'grant',
      target: value,
      points,
      days: DURATIONS[duration].days,
      note: note.trim() || undefined,
    };
    if (await run(body, 'Priority saved')) {
      setTarget('');
      setNote('');
    }
  };

  if (!state)
    return (
      <div className={styles.page}>
        <Spinner label="Loading queue" />
      </div>
    );

  return (
    <div className={styles.page}>
      <header className={styles.pageHead}>
        <div>
          <div className="eyebrow">{state.entries.length} waiting</div>
          <h1 className={styles.pageTitle}>Queue</h1>
        </div>
        <button
          type="button"
          className={`btn ${state.paused ? 'btn-primary' : ''}`}
          disabled={busy}
          onClick={() =>
            run({ action: 'pause', value: !state.paused }, state.paused ? 'Queue resumed' : 'Queue paused')
          }
        >
          <Icon name={state.paused ? 'unlock' : 'lock'} size={14} /> {state.paused ? 'Resume' : 'Pause'}
        </button>
      </header>

      <div className={styles.queueStats}>
        <div>
          <b>
            {state.online}
            <small>/{state.maxSlots}</small>
          </b>
          <span>Online</span>
        </div>
        <div>
          <b>{state.joining}</b>
          <span>Joining</span>
        </div>
        <div>
          <b>{state.reservedSlots}</b>
          <span>Staff slots</span>
        </div>
      </div>

      <Card title="Waiting" icon="clock" action={state.paused ? <Badge tone="warning">Paused</Badge> : undefined}>
        {state.entries.length === 0 && <Empty text="Nobody is waiting" />}
        {state.entries.map((entry) => (
          <div key={entry.id} className={styles.matchPlayer}>
            <span className={styles.queuePosition}>{entry.position}</span>
            <div className={styles.listMain}>
              <strong>
                {entry.name}
                {entry.reserved && <Badge tone="accent">Staff</Badge>}
                {entry.front && <Badge tone="success">Front</Badge>}
              </strong>
              <span className={styles.listMeta}>
                {entry.accountId ? `#${entry.accountId}` : 'New player'} / {entry.tier} {entry.points} /{' '}
                {clock(entry.waited)}
              </span>
            </div>
            <div className={styles.matchActions}>
              <button
                type="button"
                className={styles.chip}
                disabled={busy || entry.front}
                title="Move to front"
                onClick={() => run({ action: 'front', entry: entry.id }, `${entry.name} moved to front`)}
              >
                <Icon name="arrowUp" size={13} />
              </button>
              <button
                type="button"
                className={styles.chip}
                disabled={busy}
                title="Remove from queue"
                onClick={async () => {
                  if (
                    await ctx.ask({
                      title: `Remove ${entry.name}?`,
                      message: 'They are disconnected from the queue and can rejoin.',
                      confirmLabel: 'Remove',
                      danger: true,
                    })
                  ) {
                    run({ action: 'remove', entry: entry.id }, `${entry.name} removed`);
                  }
                }}
              >
                <Icon name="x" size={13} />
              </button>
            </div>
          </div>
        ))}
      </Card>

      <Card title="Grant priority" icon="star">
        <input
          className="input"
          placeholder="Player: 1042, s:12 or d:7"
          maxLength={32}
          value={target}
          onChange={(e) => setTarget(e.target.value)}
        />
        <div className={styles.chipRow}>
          {state.tiers.map((tier) => (
            <button
              key={tier.label}
              type="button"
              className={`${styles.chip} ${points === tier.points ? styles.queueChipOn : ''}`}
              onClick={() => setPoints(tier.points)}
            >
              {tier.label} {tier.points}
            </button>
          ))}
        </div>
        <input
          className="input"
          type="number"
          min={1}
          max={state.maxPoints}
          value={points}
          onChange={(e) => setPoints(Math.min(state.maxPoints, Math.max(1, Math.floor(Number(e.target.value)) || 1)))}
        />
        <div className={styles.chipRow}>
          {DURATIONS.map((item, index) => (
            <button
              key={item.label}
              type="button"
              className={`${styles.chip} ${duration === index ? styles.queueChipOn : ''}`}
              onClick={() => setDuration(index)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <input
          className="input"
          placeholder="Note (optional)"
          maxLength={120}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <button type="button" className="btn btn-primary" disabled={busy || !target.trim()} onClick={grant}>
          <Icon name="plus" size={14} /> Save priority
        </button>
      </Card>

      <Card title="Priority list" icon="crown">
        {state.priorities.length === 0 && <Empty text="No priority granted yet" />}
        {state.priorities.map((row) => (
          <div key={row.accountId} className={styles.matchPlayer}>
            <span className={styles.queuePosition}>{row.points}</span>
            <div className={styles.listMain}>
              <strong>{row.name}</strong>
              <span className={styles.listMeta}>
                #{row.accountId} / {row.expiresAt ? `Until ${fmtDate(row.expiresAt)}` : 'Permanent'}
                {row.note ? ` / ${row.note}` : ''}
              </span>
            </div>
            <div className={styles.matchActions}>
              <button
                type="button"
                className={styles.chip}
                disabled={busy}
                title="Remove priority"
                onClick={async () => {
                  if (
                    await ctx.ask({
                      title: `Remove priority from ${row.name}?`,
                      message: 'Their rank priority still applies.',
                      confirmLabel: 'Remove',
                      danger: true,
                    })
                  ) {
                    run({ action: 'revoke', account: row.accountId }, 'Priority removed');
                  }
                }}
              >
                <Icon name="trash" size={13} />
              </button>
            </div>
          </div>
        ))}
      </Card>
    </div>
  );
}
