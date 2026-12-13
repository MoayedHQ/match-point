import { useEffect, useState } from 'react';
import type { IconName } from '../../../components/Icon';
import { Spinner } from '../../../components/Controls';
import { api, fmtAgo, fmtDuration, runAction, useAdmin } from '../shared';
import { Orbit, Scoped, type OrbitNode } from '../menu/Orbit';
import menu from '../menu/menu.module.css';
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
const ICONS: Record<string, IconName> = { ban: 'ban', jail: 'lock', mute: 'megaphone', warn: 'alert' };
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

  const revoke = async (r: Row) => {
    const why = await ctx.ask({ title: `Revoke #${r.id}?`, input: 'Reason', confirmLabel: 'Revoke' });
    if (
      typeof why === 'string' &&
      (await runAction(ctx, r.account_id, 'revoke', { punishmentId: r.id, reason: why }, 'Revoke'))
    )
      load();
  };

  const nodes: OrbitNode[] = (rows ?? []).map((r) => {
    const open = {
      name: 'Open file',
      icon: 'user' as IconName,
      text: r.reason,
      run: () => ctx.openPlayer(r.account_id),
    };
    const canRevoke = Boolean(REVOKE[r.type] && ctx.can(REVOKE[r.type]) && r.active && !r.revoked_at);
    return {
      key: r.id,
      label: r.account_name,
      icon: ICONS[r.type] ?? 'alert',
      flag: r.active && !r.revoked_at ? (r.type === 'ban' ? 'danger' : 'warn') : undefined,
      title: `${r.type} · ${r.account_name}`,
      text: r.reason,
      extra: (
        <>
          #{r.id} · account #{r.account_id} · {r.actor_name} · {fmtAgo(r.created_at)}
          {(r.type === 'ban' || r.type === 'jail' || r.type === 'mute') && ` · ${fmtDuration(r.duration_seconds)}`}
          {r.active && r.remaining !== null ? ` · ${fmtDuration(r.remaining)} left` : ''}
        </>
      ),
      actions: canRevoke
        ? [open, { name: 'Revoke', icon: 'unlock' as IconName, text: r.reason, danger: true, run: () => revoke(r) }]
        : [open],
    };
  });

  return (
    <Orbit
      nodes={nodes}
      per={10}
      empty={rows ? 'Nothing to show' : <Spinner />}
      head={
        <Scoped className={menu.oScope}>
          <div className={menu.oBar}>
            <div className="eyebrow">Server-wide records</div>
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
          </div>
        </Scoped>
      }
    />
  );
}
