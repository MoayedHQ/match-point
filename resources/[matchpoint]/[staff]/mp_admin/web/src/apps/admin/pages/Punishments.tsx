import { useEffect, useState } from 'react';
import { Icon } from '../../../components/Icon';
import { Spinner } from '../../../components/Controls';
import { api, Badge, Empty, fmtAgo, fmtDuration, runAction, useAdmin } from '../shared';
import styles from '../admin.module.css';

interface Row {
  id: number;
  type: string;
  account_id: number;
  account_name: string;
  reason: string;
  actor_name: string;
  created_at: unknown;
  duration_seconds: number | null;
  remaining: number | null;
  active: number | boolean;
  revoked_at: unknown;
}

const REVOKE: Record<string, string> = {
  ban: 'player.unban',
  jail: 'player.jail',
  warn: 'player.warn',
  mute: 'player.mute',
};
const FILTERS = [
  { id: 'active', label: 'Active' },
  { id: 'ban', label: 'Bans' },
  { id: 'jail', label: 'Jails' },
  { id: 'mute', label: 'Mutes' },
  { id: 'warn', label: 'Warns' },
  { id: 'all', label: 'All' },
];

export function Punishments() {
  const ctx = useAdmin();
  const [filter, setFilter] = useState('active');
  const [rows, setRows] = useState<Row[] | null>(null);

  const load = async (f = filter) => {
    setRows(null);
    const result = await api<Row[]>('punishments', { filter: f });
    setRows(result.ok ? (result.data ?? []) : []);
  };

  useEffect(() => {
    load(filter);
  }, [filter]);

  return (
    <div className={styles.page}>
      <header className={styles.pageHead}>
        <div>
          <div className="eyebrow">Server-wide</div>
          <h1 className={styles.pageTitle}>Records</h1>
        </div>
      </header>
      <div className={styles.segmented}>
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            className={`${styles.segment} ${filter === f.id ? styles.segmentActive : ''}`}
            onClick={() => setFilter(f.id)}
          >
            {f.label}
          </button>
        ))}
      </div>
      {!rows && (
        <div className={styles.center}>
          <Spinner />
        </div>
      )}
      {rows && rows.length === 0 && <Empty text="Nothing to show" />}
      <div className={styles.list}>
        {rows?.map((r) => (
          <div key={r.id} className={styles.listRow} onClick={() => ctx.openPlayer(r.account_id)}>
            <div className={styles.listMain}>
              <div className={styles.listTitle}>
                <Badge tone={r.type === 'ban' ? 'danger' : r.type === 'jail' ? 'warning' : 'muted'}>{r.type}</Badge>
                <strong>{r.account_name}</strong>
                <span className="mono">#{r.account_id}</span>
              </div>
              <div className={styles.listSub}>{r.reason}</div>
              <div className={styles.listMeta}>
                #{r.id} · {r.actor_name} · {fmtAgo(r.created_at)}
                {(r.type === 'ban' || r.type === 'jail' || r.type === 'mute') &&
                  ` · ${fmtDuration(r.duration_seconds)}`}
                {r.active && r.remaining !== null ? ` · ${fmtDuration(r.remaining)} left` : ''}
              </div>
            </div>
            {REVOKE[r.type] && ctx.can(REVOKE[r.type]) && r.active && !r.revoked_at && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={async (e) => {
                  e.stopPropagation();
                  const why = await ctx.ask({ title: `Revoke #${r.id}?`, input: 'Reason', confirmLabel: 'Revoke' });
                  if (
                    typeof why === 'string' &&
                    (await runAction(ctx, r.account_id, 'revoke', { punishmentId: r.id, reason: why }, 'Revoke'))
                  )
                    load();
                }}
              >
                <Icon name="unlock" size={13} /> Revoke
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
