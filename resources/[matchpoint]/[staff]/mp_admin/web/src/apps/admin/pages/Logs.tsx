import { useEffect, useState } from 'react';
import { Icon } from '../../../components/Icon';
import { Spinner } from '../../../components/Controls';
import { api, Badge, Empty, fmtAgo, prettyDetails, useAdmin } from '../shared';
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

  return (
    <div className={styles.page}>
      <header className={styles.pageHead}>
        <div>
          <div className="eyebrow">Every staff and system action</div>
          <h1 className={styles.pageTitle}>Audit log</h1>
        </div>
      </header>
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
      {!rows && (
        <div className={styles.center}>
          <Spinner />
        </div>
      )}
      {rows && rows.length === 0 && <Empty text="No entries" />}
      <div className={styles.feed}>
        {rows?.map((r) => (
          <div key={r.id} className={styles.feedRow}>
            <span className={styles.feedDot} />
            <div className={styles.feedMain}>
              <div>
                <strong>{r.actor_name}</strong> <Badge tone="accent">{r.action}</Badge>
                {r.target_account_id && (
                  <button type="button" className={styles.link} onClick={() => ctx.openPlayer(r.target_account_id!)}>
                    #{r.target_account_id}
                  </button>
                )}
              </div>
              {r.details && <div className={styles.feedDetails}>{prettyDetails(r.details)}</div>}
            </div>
            <span className={styles.feedTime}>{fmtAgo(r.created_at)}</span>
          </div>
        ))}
      </div>
      {hasMore && (
        <button type="button" className={`btn btn-sm ${styles.more}`} onClick={() => load(true)}>
          Load more
        </button>
      )}
    </div>
  );
}
