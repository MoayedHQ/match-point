import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../../components/Icon';
import { Spinner } from '../../../components/Controls';
import { api, Badge, fmtAgo, RankBadge, useAdmin } from '../shared';
import { Orbit, Scoped, type OrbitNode } from '../menu/Orbit';
import menu from '../menu/menu.module.css';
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

  const nodes: OrbitNode[] = results
    ? results.map((r) => ({
        key: `a${r.id}`,
        label: r.name,
        mark: r.display_id ?? r.id,
        flag: r.src ? ('live' as const) : undefined,
        title: r.name,
        sub: r.src ? `Online · server ${r.src}` : `Offline · ${fmtAgo(r.last_seen_at)}`,
        text: `${r.src ? `Online · server ${r.src}` : `Offline · ${fmtAgo(r.last_seen_at)}`}${r.matched?.length ? ` · ${r.matched.join(', ')}` : ''}`,
        extra: (
          <>
            <span className="mono">#{r.id}</span> <RankBadge name={r.rank_name} />
          </>
        ),
        hint: 'Open file',
        run: () => ctx.openPlayer(r.id),
      }))
    : (online ?? []).map((r) => ({
        key: `s${r.src}`,
        label: r.name,
        mark: r.label,
        flag: r.jailed ? ('warn' as const) : undefined,
        title: r.name,
        sub: `Permanent #${r.accountId}`,
        text: `Server ${r.src} · Permanent #${r.accountId}`,
        extra: (
          <>
            {r.accountId === ctx.self && <Badge tone="accent">You</Badge>}{' '}
            {r.jailed && <Badge tone="warning">Jailed</Badge>} <RankBadge name={r.rank} />
          </>
        ),
        hint: 'Open file',
        run: () => ctx.openPlayer(r.accountId),
      }));

  return (
    <Orbit
      nodes={nodes}
      roster
      per={5}
      empty={results ? 'No matching accounts' : online ? 'No players online' : <Spinner />}
      head={
        <Scoped className={menu.oScope}>
          <div className={menu.oBar}>
            <div className="eyebrow">
              {results
                ? `${results.length} result${results.length === 1 ? '' : 's'}`
                : online
                  ? `${online.length} online`
                  : 'Loading'}
            </div>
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
            <button type="button" className="btn btn-sm btn-ghost" onClick={load} title="Refresh">
              <Icon name="refresh" size={14} />
            </button>
          </div>
        </Scoped>
      }
    />
  );
}
