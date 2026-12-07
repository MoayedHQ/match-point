import { useEffect, useMemo, useState } from 'react';
import { Icon, type IconName } from '../../../components/Icon';
import { api } from '../shared';
import styles from './menu.module.css';

interface Online {
  src: number;
  accountId: number;
  name: string;
  label: string;
  rank: string | null;
  staff: boolean;
  jailed: boolean;
  health: number;
  vehicle: string;
  distance: number;
}
type Filter = 'none' | 'admin' | 'injured' | 'vehicle';
type Sort = 'first' | 'last' | 'closest' | 'farthest';

const REFRESH_MS = 5000;
const VEHICLES: Record<string, { icon: IconName; label: string }> = {
  walking: { icon: 'user', label: 'Walking' },
  bike: { icon: 'speed', label: 'Biking' },
  heli: { icon: 'plane', label: 'Flying' },
  plane: { icon: 'plane', label: 'Flying' },
  boat: { icon: 'compass', label: 'Boating' },
  submarine: { icon: 'compass', label: 'Boating' },
  unknown: { icon: 'info', label: 'Unknown' },
};
const DRIVING = { icon: 'car' as IconName, label: 'Driving' };

const tone = (health: number) =>
  health < 0 ? styles.unknown : health <= 20 ? styles.low : health <= 60 ? styles.medium : styles.high;
const distance = (meters: number) =>
  meters < 0 ? '?? m' : meters < 1000 ? `${meters} m` : `${(meters / 1000).toFixed(1)} km`;

export function PlayersPage({
  maxPlayers,
  search: initialSearch,
  onOpen,
}: {
  maxPlayers: number;
  search: string;
  onOpen: (accountId: number) => void;
}) {
  const [players, setPlayers] = useState<Online[] | null>(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState(initialSearch);
  const [filter, setFilter] = useState<Filter>('none');
  const [sort, setSort] = useState<Sort>('first');

  useEffect(() => {
    let alive = true;
    const load = async () => {
      const result = await api<Online[]>('players');
      if (!alive) return;
      setError(result.ok ? '' : (result.error ?? 'unavailable'));
      if (result.ok) setPlayers(result.data ?? []);
    };
    load();
    const timer = window.setInterval(load, REFRESH_MS);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, []);

  const shown = useMemo(() => {
    const query = search.trim().toLowerCase();
    const far = sort === 'farthest' ? -1 : 1;
    return (players ?? [])
      .filter(
        (p) =>
          !query ||
          p.name.toLowerCase().includes(query) ||
          String(p.src) === query ||
          String(p.accountId) === query ||
          p.label === query,
      )
      .filter(
        (p) =>
          filter === 'none' ||
          (filter === 'admin' && p.staff) ||
          (filter === 'injured' && p.health >= 0 && p.health <= 60) ||
          (filter === 'vehicle' && p.vehicle !== 'walking' && p.vehicle !== 'unknown'),
      )
      .sort((a, b) => {
        if (sort === 'first') return a.src - b.src;
        if (sort === 'last') return b.src - a.src;
        if (a.distance < 0 || b.distance < 0) return b.distance - a.distance;
        return (a.distance - b.distance) * far;
      });
  }, [players, search, filter, sort]);

  return (
    <section className={styles.players}>
      <header>
        <div>
          <h2>Online Players</h2>
          <p>
            {players?.length ?? 0}/{maxPlayers} Players
          </p>
        </div>
        <div className={styles.filters}>
          <label>
            <span>Search</span>
            <div className={styles.line}>
              <Icon name="search" size={18} />
              <input value={search} maxLength={64} onChange={(e) => setSearch(e.target.value)} />
            </div>
          </label>
          <label>
            <span>Filter by</span>
            <div className={styles.line}>
              <Icon name="sliders" size={18} />
              <select value={filter} onChange={(e) => setFilter(e.target.value as Filter)}>
                <option value="none">No Filter</option>
                <option value="admin">Is Admin</option>
                <option value="injured">Is Injured / Dead</option>
                <option value="vehicle">In Vehicle</option>
              </select>
            </div>
          </label>
          <label>
            <span>Sort by</span>
            <div className={styles.line}>
              <Icon name="list" size={18} />
              <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
                <option value="first">ID (Joined First)</option>
                <option value="last">ID (Joined Last)</option>
                <option value="closest">Distance (Closest)</option>
                <option value="farthest">Distance (Farthest)</option>
              </select>
            </div>
          </label>
        </div>
      </header>
      {shown.length === 0 ? (
        <div className={styles.none}>
          {players === null ? (error ? `Could not load players: ${error}` : 'Loading players') : 'No players found.'}
        </div>
      ) : (
        <div className={styles.pGrid}>
          {shown.map((p, index) => {
            const vehicle = VEHICLES[p.vehicle] ?? DRIVING;
            const health = Math.max(0, p.health);
            return (
              <button
                key={p.src}
                type="button"
                className={styles.pCard}
                style={{ animationDelay: `${Math.min(index, 16) * 30}ms` }}
                onClick={() => onOpen(p.accountId)}
              >
                <span className={styles.pTop}>
                  <span className={styles.pAvatar}>{(p.name.trim()[0] ?? '?').toUpperCase()}</span>
                  <span className={styles.pFlags}>
                    {p.staff && (
                      <i title="Admin">
                        <Icon name="shield" size={14} />
                      </i>
                    )}
                    {p.jailed && (
                      <i className={styles.pJail} title="Jailed">
                        <Icon name="lock" size={14} />
                      </i>
                    )}
                  </span>
                  <span className={styles.pId}>{String(p.src).padStart(2, '0')}</span>
                </span>
                <strong className={styles.pName}>{p.name}</strong>
                <span className={styles.pRank}>{p.rank ?? 'Player'}</span>
                <span className={styles.pMeta}>
                  <span>
                    <Icon name={vehicle.icon} size={15} />
                    {vehicle.label}
                  </span>
                  <span>
                    <Icon name="pin" size={15} />
                    {distance(p.distance)}
                  </span>
                </span>
                <span className={styles.pHealth}>
                  <span>
                    Health<b>{p.health < 0 ? '??' : `${health}%`}</b>
                  </span>
                  <span className={`${styles.health} ${tone(p.health)}`}>
                    <b style={{ width: `${health}%` }} />
                  </span>
                </span>
                <span className={styles.pOpen}>
                  Manage
                  <Icon name="chevronRight" size={14} />
                </span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
