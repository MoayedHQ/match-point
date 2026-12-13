import { useEffect, useState } from 'react';
import { Icon } from '../../../components/Icon';
import { Spinner } from '../../../components/Controls';
import { api, Badge, fmtAgo, prettyDetails, useAdmin } from '../shared';
import { Orbit, Scoped, type OrbitNode } from '../menu/Orbit';
import menu from '../menu/menu.module.css';
import styles from '../admin.module.css';

interface Row {
  id: number;
  created_at: unknown;
  actor_name: string;
  action: string;
  target_account_id: number | null;
  details: string | null;
}

const GROUPS = [
  { label: 'All', prefix: '' },
  { label: 'Punishments', prefix: 'punish.' },
  { label: 'Staff', prefix: 'admin.' },
  { label: 'Commands', prefix: 'command.' },
  { label: 'Website', prefix: 'panel.' },
  { label: 'Database', prefix: 'database.' },
  { label: 'Ranked', prefix: 'ranked.' },
  { label: 'Inventory', prefix: 'inventory.' },
  { label: 'Security', prefix: 'anticheat.' },
];

export function Logs() {
  const ctx = useAdmin();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [action, setAction] = useState('');
  const [group, setGroup] = useState('');
  const [hasMore, setHasMore] = useState(false);

  const load = async (append = false) => {
    const filters: Record<string, unknown> = {};
    if (action.trim()) filters.action = action.trim();
    else if (group) filters.prefix = group;
    if (append && rows?.length) filters.beforeId = rows[rows.length - 1].id;
    const result = await api<Row[]>('audit', { filters });
    const page = result.ok ? (result.data ?? []) : [];
    setHasMore(page.length >= 50);
    setRows(append ? [...(rows ?? []), ...page] : page);
  };

  useEffect(() => {
    load();
  }, [group]);

  const nodes: OrbitNode[] = (rows ?? []).map((r) => ({
    key: r.id,
    label: r.action,
    mark: (r.actor_name.trim()[0] ?? '?').toUpperCase(),
    title: r.actor_name,
    text: r.details ? prettyDetails(r.details) : r.action,
    extra: (
      <>
        <Badge tone="accent">{r.action}</Badge> {fmtAgo(r.created_at)}
        {r.target_account_id ? ` · target #${r.target_account_id}` : ''}
      </>
    ),
    hint: 'Open target',
    run: r.target_account_id ? () => ctx.openPlayer(r.target_account_id!) : undefined,
  }));
  if (hasMore)
    nodes.push({
      key: 'more',
      label: 'Load more',
      icon: 'plus',
      text: 'Load older entries',
      hint: 'Load',
      run: () => load(true),
    });

  return (
    <Orbit
      nodes={nodes}
      per={10}
      empty={rows ? 'No entries' : <Spinner />}
      head={
        <Scoped className={menu.oScope}>
          <div className={menu.oBar}>
            <div className={styles.chipRow}>
              {GROUPS.map((g) => (
                <button
                  key={g.label}
                  type="button"
                  className={`${styles.chip} ${group === g.prefix ? styles.chipActive : ''}`}
                  onClick={() => setGroup(g.prefix)}
                >
                  {g.label}
                </button>
              ))}
            </div>
            <div className={styles.searchBox}>
              <Icon name="search" size={15} />
              <input
                className={styles.searchInput}
                placeholder="Filter action, e.g. punish.ban (Enter)"
                value={action}
                onChange={(e) => setAction(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') load();
                }}
              />
            </div>
          </div>
        </Scoped>
      }
    />
  );
}
