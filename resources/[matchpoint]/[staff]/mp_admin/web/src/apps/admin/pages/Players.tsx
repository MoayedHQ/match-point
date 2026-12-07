import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../../components/Icon';
import { Spinner } from '../../../components/Controls';
import { api, Badge, Empty, fmtAgo, RankBadge, useAdmin } from '../shared';
import styles from '../admin.module.css';

interface Online {
  src: number;
  accountId: number;
  name: string;
  label: string;
  rank: string | null;
  jailed: boolean;
}
interface Found {
  id: number;
  name: string;
  src: number | null;
  rank_name: string | null;
  display_id: number | null;
  last_seen_at: unknown;
  matched?: string[];
}

export function Players() {
  const ctx = useAdmin();
  const [online, setOnline] = useState<Online[] | null>(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Found[] | null>(null);
  const timer = useRef<number | null>(null);

  const load = async () => {
    const result = await api<Online[]>('players');
    setOnline(result.ok ? (result.data ?? []) : []);
  };

  useEffect(() => {
    load();
  }, []);

  const search = (value: string) => {
    setQuery(value);
    if (timer.current) window.clearTimeout(timer.current);
    if (!value.trim()) {
      setResults(null);
      return;
    }
    timer.current = window.setTimeout(async () => {
      const result = await api<Found[]>('search', { query: value.trim() });
      setResults(result.ok ? (result.data ?? []) : []);
    }, 280);
  };

  return (
    <div className={styles.page}>
      <header className={styles.pageHead}>
        <div>
          <div className="eyebrow">{online ? `${online.length} online` : 'Loading'}</div>
          <h1 className={styles.pageTitle}>Players</h1>
        </div>
        <button type="button" className="btn btn-sm btn-ghost" onClick={load} title="Refresh">
          <Icon name="refresh" size={14} />
        </button>
      </header>

      {ctx.can('player.search') && (
        <div className={styles.searchBox}>
          <Icon name="search" size={15} />
          <input
            className={styles.searchInput}
            placeholder="1042, s:12, d:-1 or a name"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          {query && (
            <button type="button" className={styles.clear} onClick={() => search('')}>
              <Icon name="x" size={13} />
            </button>
          )}
        </div>
      )}

      {results ? (
        <>
          <div className="eyebrow">
            {results.length} result{results.length === 1 ? '' : 's'}
          </div>
          {results.length === 0 && <Empty text="No matching accounts" />}
          <div className={`${styles.list} ${styles.gridList}`}>
            {results.map((r) => (
              <button key={r.id} type="button" className={styles.listRow} onClick={() => ctx.openPlayer(r.id)}>
                <span className={styles.idBadge}>{r.display_id ?? r.id}</span>
                <div className={styles.listMain}>
                  <div className={styles.listTitle}>
                    <strong>{r.name}</strong>
                    <span className="mono">#{r.id}</span>
                  </div>
                  <div className={styles.listMeta}>
                    {r.src ? `Online · server ${r.src}` : `Offline · ${fmtAgo(r.last_seen_at)}`}
                    {r.matched?.length ? ` · ${r.matched.join(', ')}` : ''}
                  </div>
                </div>
                <RankBadge name={r.rank_name} />
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          {!online && (
            <div className={styles.center}>
              <Spinner />
            </div>
          )}
          {online && online.length === 0 && <Empty text="No players online" />}
          <div className={`${styles.list} ${styles.gridList}`}>
            {online?.map((r) => (
              <button key={r.src} type="button" className={styles.listRow} onClick={() => ctx.openPlayer(r.accountId)}>
                <span className={styles.idBadge}>{r.label}</span>
                <div className={styles.listMain}>
                  <div className={styles.listTitle}>
                    <strong>{r.name}</strong>
                    {r.accountId === ctx.self && <Badge tone="accent">You</Badge>}
                  </div>
                  <div className={styles.listMeta}>
                    Server {r.src} · Permanent #{r.accountId}
                  </div>
                </div>
                {r.jailed && <Badge tone="warning">Jailed</Badge>}
                <RankBadge name={r.rank} />
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
