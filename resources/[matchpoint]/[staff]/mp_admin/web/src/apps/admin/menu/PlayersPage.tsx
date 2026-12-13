import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Icon, type IconName } from '../../../components/Icon';
import { Orbit, OrbitBlock, type OrbitNode } from './Orbit';
import { api, useAdmin } from '../shared';
import { playSound } from '../../../core/audio';
import bulk from './bulk.module.css';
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
const BULK: { id: string; label: string; icon: IconName; permission: string }[] = [
  { id: 'heal', label: 'Heal', icon: 'heart', permission: 'player.heal' },
  { id: 'revive', label: 'Revive', icon: 'plus', permission: 'player.revive' },
  { id: 'bring', label: 'Bring', icon: 'hand', permission: 'player.bring' },
  { id: 'freeze', label: 'Freeze', icon: 'snow', permission: 'player.freeze' },
  { id: 'unfreeze', label: 'Unfreeze', icon: 'sun', permission: 'player.freeze' },
  { id: 'kick', label: 'Kick', icon: 'logout', permission: 'player.kick' },
];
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
  const field = useRef<HTMLInputElement>(null);
  const blocked = useContext(OrbitBlock);
  const ctx = useAdmin();
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);

  const toggle = (accountId: number) => {
    playSound('navigate');
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(accountId)) next.delete(accountId);
      else if (next.size < 32) next.add(accountId);
      return next;
    });
  };

  const runBulk = async (action: string, label: string) => {
    if (busy || picked.size === 0) return;
    let reason: string | undefined;
    if (action === 'kick') {
      const value = await ctx.ask({
        title: `Kick ${picked.size} players`,
        message: 'Reason shown to them',
        input: '',
        danger: true,
      });
      if (typeof value !== 'string' || value.trim() === '') return;
      reason = value.trim();
    }
    setBusy(true);
    const result = await api<{ done: number; failed: { accountId: number; error: string }[] }>('bulk', {
      action,
      ids: [...picked],
      reason,
    });
    setBusy(false);
    if (!result.ok || !result.data) {
      playSound('error');
      ctx.toast(result.error ?? `${label} failed.`, 'error');
      return;
    }
    const { done, failed } = result.data;
    playSound(failed.length ? 'error' : 'success');
    ctx.toast(
      `${label}: ${done} done${failed.length ? `, ${failed.length} failed` : ''}.`,
      failed.length ? 'error' : 'success',
    );
    if (action === 'kick') setPicked(new Set());
  };

  useEffect(() => {
    if (blocked) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.altKey || event.metaKey || event.key.length !== 1 || event.key === ' ') return;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName ?? '')) return;
      field.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [blocked]);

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

  const nodes: OrbitNode[] = shown.map((p) => {
    const vehicle = VEHICLES[p.vehicle] ?? DRIVING;
    const health = Math.max(0, p.health);
    return {
      key: p.src,
      label: picking && picked.has(p.accountId) ? `✓ ${p.name}` : p.name,
      mark: p.src,
      sub: `${p.rank ?? 'Player'} · ${vehicle.label} · ${distance(p.distance)}`,
      flag: p.jailed ? 'warn' : p.staff ? 'live' : undefined,
      title: p.name,
      text: `${p.rank ?? 'Player'} · ID ${p.src} · ${vehicle.label} · ${distance(p.distance)}${p.jailed ? ' · Jailed' : ''}`,
      extra: (
        <span className={styles.pHealth}>
          <span>
            Health<b>{p.health < 0 ? '??' : `${health}%`}</b>
          </span>
          <span className={`${styles.health} ${tone(p.health)}`}>
            <b style={{ width: `${health}%` }} />
          </span>
        </span>
      ),
      hint: picking ? (picked.has(p.accountId) ? 'Unselect' : 'Select') : 'Manage',
      run: () => (picking ? toggle(p.accountId) : onOpen(p.accountId)),
    };
  });

  return (
    <Orbit
      nodes={nodes}
      roster
      per={5}
      empty={players === null ? (error ? `Could not load players: ${error}` : 'Loading players') : 'No players found.'}
      head={
        <section className={`${styles.players} ${styles.oPlayersHead}`}>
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
                  <input
                    ref={field}
                    value={search}
                    maxLength={64}
                    placeholder="Name or ID"
                    onChange={(e) => setSearch(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && shown[0]) onOpen(shown[0].accountId);
                      else if (e.key === 'Escape' || e.key === 'ArrowDown') {
                        e.stopPropagation();
                        e.currentTarget.blur();
                      }
                    }}
                  />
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
          <div className={`${bulk.bar} ${picking ? bulk.open : ''}`}>
            <button
              type="button"
              className={`${bulk.toggle} ${picking ? bulk.on : ''}`}
              onClick={() => {
                playSound('select');
                setPicking(!picking);
                setPicked(new Set());
              }}
            >
              <Icon name={picking ? 'x' : 'check'} size={16} />
              {picking ? 'Cancel' : 'Select players'}
            </button>
            {picking && (
              <>
                <button
                  type="button"
                  className={bulk.link}
                  onClick={() => setPicked(new Set(shown.slice(0, 32).map((p) => p.accountId)))}
                >
                  All shown
                </button>
                <span className={bulk.count}>
                  <b>{picked.size}</b> selected
                </span>
                <div className={bulk.actions}>
                  {BULK.filter((b) => ctx.can(b.permission)).map((b, i) => (
                    <button
                      key={b.id}
                      type="button"
                      style={{ animationDelay: `${i * 0.04}s` }}
                      className={b.id === 'kick' ? bulk.danger : ''}
                      disabled={busy || picked.size === 0}
                      onClick={() => runBulk(b.id, b.label)}
                    >
                      <Icon name={b.icon} size={16} />
                      {b.label}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </section>
      }
    />
  );
}
