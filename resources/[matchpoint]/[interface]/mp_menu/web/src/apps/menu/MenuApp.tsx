import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { call } from '../../core/nui';
import { playSound } from '../../core/audio';
import { Face } from '../../components/Face';
import { StencilIcon, type StencilName } from '../../components/paint/StencilIcon';
import { RankEngine } from '../lobby/RankEngine';
import { Leaderboard } from './Leaderboard';
import { TileArt } from './TileArt';
import { CrosshairStudio, SkyStudio, type CrosshairView, type SkyView } from './Studio';
import styles from './menu.module.css';

interface Profile {
  rating: number;
  wins: number;
  losses: number;
  kills: number;
  deaths: number;
  tier: string;
  color: string;
  placement: number;
  progress?: number;
}
interface Travel {
  key: string;
  label: string;
  description: string;
  icon: string;
  room?: boolean;
  maxRoom?: number;
}
interface Car {
  key: string;
  label: string;
  description: string;
  price: number;
  owned: boolean;
}
interface Setting {
  key: string;
  label: string;
  description: string;
  value: boolean | number | string;
  type?: 'bool' | 'percent' | 'choice';
  min?: number;
  max?: number;
  step?: number;
  options?: { value: string; label: string }[];
}
interface Payload {
  name: string;
  id: string;
  online: number;
  staff: boolean;
  avatar?: string | null;
  profile?: Profile;
  shop?: { balance: number };
  travel: Travel[];
  settings: Setting[];
  keys: { key: string; label: string }[];
  crosshair?: CrosshairView;
  sky?: SkyView;
}
type Page = 'home' | 'board' | 'travel' | 'settings' | 'keys' | 'cars' | 'crosshair' | 'sky';

const ERRORS: Record<string, string> = {
  in_match: 'Not available during a match',
  in_zone: 'Leave the fight zone first',
  searching: 'Cancel the search first',
  jailed: 'Not available while jailed',
  editing: 'Close the editor first',
  dead: 'Not available while dead',
  cooldown: 'Wait a few seconds',
  not_spawned: 'You have not spawned yet',
  rate_limited: 'Slow down',
  bucket_required: 'Enter a room number first',
  no_vehicles_here: 'Cars are not allowed in this area',
  not_owned: 'Buy this car in the shop first',
  spawn_failed: 'The car could not be spawned',
};

const TITLES: Record<Exclude<Page, 'home'>, string> = {
  board: 'Dashboard',
  travel: 'Travel',
  settings: 'Settings',
  keys: 'Controls',
  cars: 'Cars',
  crosshair: 'Crosshair',
  sky: 'Sky',
};
const WIDE: Partial<Record<Page, string>> = { board: 'sheetWide', crosshair: 'sheetWide', sky: 'sheetWide sheetSide' };
const TRAVEL_ICONS: Record<string, StencilName> = { pin: 'pin', hanger: 'hanger', crown: 'crown' };

export function MenuApp({ payload }: { payload: unknown }) {
  const data = payload as Payload;
  const [page, setPage] = useState<Page>('home');
  const [settings, setSettings] = useState(data.settings);
  const [error, setError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [cars, setCars] = useState<Car[] | null>(null);
  const [room, setRoom] = useState<{ key: string; value: string } | null>(null);
  const energy = useRef(0.04);
  const p = data.profile;
  const kd = p ? (p.deaths > 0 ? p.kills / p.deaths : p.kills).toFixed(2) : '0.00';

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' && e.key !== 'F1') return;
      e.preventDefault();
      call('menu', 'close');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const run = async (action: string, body?: unknown) => {
    playSound('select');
    const result = await call('menu', action, body);
    if (!result.ok) {
      playSound('error');
      setError((result.error && ERRORS[result.error]) ?? 'Action failed');
      window.setTimeout(() => setError(null), 2600);
    }
  };

  const go = (next: Page) => {
    playSound('navigate');
    setPage(next);
  };

  const openCars = async () => {
    go('cars');
    const result = await call('menu', 'cars');
    setCars(result.ok && Array.isArray(result.data) ? (result.data as Car[]) : []);
  };

  const travel = (t: Travel) => {
    if (!t.room) {
      run('travel', { key: t.key });
      return;
    }
    if (room?.key !== t.key) {
      playSound('navigate');
      setRoom({ key: t.key, value: '' });
      return;
    }
    const n = Number.parseInt(room.value, 10);
    if (!Number.isInteger(n) || n < 1 || n > (t.maxRoom ?? 999)) {
      playSound('error');
      setError(`Room must be 1 to ${t.maxRoom ?? 999}`);
      window.setTimeout(() => setError(null), 2600);
      return;
    }
    run('travel', { key: t.key, bucket: n });
  };

  const choose = (s: Setting) => {
    const options = s.options ?? [];
    if (options.length === 0) return;
    const index = options.findIndex((o) => o.value === s.value);
    const value = options[(index + 1) % options.length].value;
    setSettings((list) => list.map((x) => (x.key === s.key ? { ...x, value } : x)));
    run('setting', { key: s.key, value });
  };

  const slide = (key: string, value: number, commit: boolean) => {
    setSettings((list) => list.map((s) => (s.key === key ? { ...s, value } : s)));
    if (commit) run('setting', { key, value });
  };

  const commit = (key: string, value: boolean | number | string) => {
    void run('setting', { key, value });
  };

  const toggle = (key: string, value: boolean) => {
    setSettings((list) => list.map((s) => (s.key === key ? { ...s, value } : s)));
    run('setting', { key, value });
  };

  const rows: { id: string; label: string; note: string; icon: StencilName; onClick: () => void }[] = [
    ...(data.shop
      ? [
          {
            id: 'shop',
            label: 'Shop',
            note: 'Spend your coins',
            icon: 'crown' as StencilName,
            onClick: () => run('shop'),
          },
        ]
      : []),
    { id: 'board', label: 'Dashboard', note: 'Top rank, kills and coins', icon: 'trophy', onClick: () => go('board') },
    { id: 'wardrobe', label: 'Wardrobe', note: 'Clothes and look', icon: 'shirt', onClick: () => run('wardrobe') },
    { id: 'travel', label: 'Travel', note: 'Lobby, streets and ranges', icon: 'compass', onClick: () => go('travel') },
    ...(data.shop
      ? [
          {
            id: 'cars',
            label: 'Cars',
            note: 'Spawn your cars outside the lobby',
            icon: 'pin' as StencilName,
            onClick: () => {
              void openCars();
            },
          },
        ]
      : []),
    {
      id: 'settings',
      label: 'Settings',
      note: 'Crosshair, recoil, weather',
      icon: 'gear',
      onClick: () => go('settings'),
    },
    { id: 'keys', label: 'Controls', note: 'All the keys', icon: 'keys', onClick: () => go('keys') },
  ];
  if (data.staff)
    rows.push({ id: 'admin', label: 'Staff', note: 'Admin panel', icon: 'shield', onClick: () => run('admin') });

  const switches = settings.filter((s) => s.type !== 'percent' && s.type !== 'choice');
  const enabled = switches.filter((s) => s.value === true).length;
  const stats: Record<string, string> = {
    board: p ? `${p.rating} SR` : 'Top 10',
    shop: data.shop ? `${data.shop.balance.toLocaleString()} coins` : '',
    wardrobe: 'Your look',
    travel: `${data.travel.length} places`,
    cars: cars ? `${cars.filter((c) => c.owned).length} owned` : 'Garage',
    settings: `${enabled} of ${switches.length} on`,
    keys: `${data.keys.length} keys`,
    admin: 'Staff tools',
  };

  return (
    <div className={styles.deckRoot}>
      <header className={styles.deckTop}>
        <div className={styles.mark}>
          Match<b>Point</b>
        </div>
        <div className={styles.deckTopRight}>
          <span>
            <b>{data.online}</b> online
          </span>
          {error && <em>{error}</em>}
          <button
            type="button"
            className={`${styles.deckLeave} ${leaving ? styles.leaveArmed : ''}`}
            onClick={() => (leaving ? run('leave') : setLeaving(true))}
            onMouseLeave={() => setLeaving(false)}
          >
            {leaving ? 'Click again to leave' : 'Leave server'}
          </button>
          <button type="button" className={styles.deckLeave} onClick={() => call('menu', 'close')}>
            ESC
          </button>
        </div>
      </header>

      {page !== 'home' && (
        <section
          key={page}
          className={`${styles.sheet} ${
            WIDE[page]
              ? WIDE[page]!.split(' ')
                  .map((c) => styles[c])
                  .join(' ')
              : styles.sheetFit
          }`}
        >
          {!WIDE[page] && <TileArt id={page} />}
          <header>
            <h2>{TITLES[page]}</h2>
            <button
              type="button"
              aria-label="Close"
              onClick={() => go(page === 'crosshair' || page === 'sky' ? 'settings' : 'home')}
            >
              {page === 'crosshair' || page === 'sky' ? 'Back' : 'Close'}
            </button>
          </header>
          <div className={styles.sub}>
            {page === 'board' && (
              <Leaderboard
                me={data.name}
                avatar={data.avatar}
                profile={p}
                onError={() => setError('Dashboard unavailable')}
              />
            )}

            {page === 'travel' &&
              data.travel.map((t) => (
                <div key={t.key} className={styles.subRow}>
                  <StencilIcon name={TRAVEL_ICONS[t.icon] ?? 'pin'} size={30} color="#b9b8b6" />
                  <span>
                    <b>{t.label}</b>
                    <small>{t.description}</small>
                  </span>
                  {t.room && room?.key === t.key && (
                    <input
                      className={styles.roomInput}
                      type="text"
                      inputMode="numeric"
                      maxLength={5}
                      autoFocus
                      placeholder="Room"
                      value={room.value}
                      onChange={(e) => setRoom({ key: t.key, value: e.target.value.replace(/\D/g, '') })}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') travel(t);
                      }}
                    />
                  )}
                  <button type="button" className={styles.rowAction} onClick={() => travel(t)}>
                    {t.room && room?.key !== t.key ? 'Pick room' : 'Go'}
                  </button>
                </div>
              ))}

            {page === 'cars' && cars === null && (
              <div className={styles.subRow}>
                <span>
                  <b>Loading</b>
                </span>
              </div>
            )}
            {page === 'cars' && cars !== null && cars.length === 0 && (
              <div className={styles.subRow}>
                <span>
                  <b>No cars available</b>
                </span>
              </div>
            )}
            {page === 'cars' &&
              cars !== null &&
              cars.map((c) => (
                <div key={c.key} className={styles.subRow}>
                  <span>
                    <b>{c.label}</b>
                    <small>{c.owned ? c.description : `${c.price.toLocaleString()} coins in the shop`}</small>
                  </span>
                  {c.owned ? (
                    <button type="button" className={styles.rowAction} onClick={() => run('spawnCar', { key: c.key })}>
                      Spawn
                    </button>
                  ) : (
                    <button type="button" className={styles.rowAction} onClick={() => run('shop')}>
                      Buy
                    </button>
                  )}
                </div>
              ))}
            {page === 'cars' && cars !== null && cars.some((c) => c.owned) && (
              <div className={styles.subRow}>
                <span>
                  <b>Put the car away</b>
                  <small>Removes your spawned car</small>
                </span>
                <button type="button" className={styles.rowAction} onClick={() => run('storeCar')}>
                  Store
                </button>
              </div>
            )}

            {page === 'crosshair' && data.crosshair && <CrosshairStudio view={data.crosshair} onCommit={commit} />}
            {page === 'sky' && data.sky && <SkyStudio view={data.sky} onCommit={commit} />}

            {page === 'settings' && data.crosshair && (
              <div className={styles.subRow}>
                <span>
                  <b>Crosshair and recoil</b>
                  <small>See every design and pick yours</small>
                </span>
                <button type="button" className={styles.rowAction} onClick={() => go('crosshair')}>
                  Open
                </button>
              </div>
            )}
            {page === 'settings' && data.sky && (
              <div className={styles.subRow}>
                <span>
                  <b>Weather and time</b>
                  <small>Your own sky, only you see it</small>
                </span>
                <button type="button" className={styles.rowAction} onClick={() => go('sky')}>
                  Open
                </button>
              </div>
            )}
            {page === 'settings' &&
              settings.map((s) =>
                s.type === 'choice' ? (
                  <button key={s.key} type="button" className={styles.subRow} onClick={() => choose(s)}>
                    <span>
                      <b>{s.label}</b>
                      <small>{s.description}</small>
                    </span>
                    <kbd>{s.options?.find((o) => o.value === s.value)?.label ?? String(s.value)}</kbd>
                  </button>
                ) : s.type === 'percent' ? (
                  <div key={s.key} className={styles.subRow}>
                    <span>
                      <b>{s.label}</b>
                      <small>{s.description}</small>
                    </span>
                    <input
                      className={styles.slider}
                      type="range"
                      min={s.min ?? 0}
                      max={s.max ?? 100}
                      step={s.step ?? 1}
                      value={Number(s.value)}
                      aria-label={s.label}
                      style={
                        {
                          '--fill': `${((Number(s.value) - (s.min ?? 0)) / Math.max(1, (s.max ?? 100) - (s.min ?? 0))) * 100}%`,
                        } as CSSProperties
                      }
                      onChange={(e) => slide(s.key, Number(e.target.value), false)}
                      onPointerUp={(e) => slide(s.key, Number(e.currentTarget.value), true)}
                      onKeyUp={(e) => slide(s.key, Number(e.currentTarget.value), true)}
                    />
                    <em className={styles.sliderValue}>{Number(s.value)}%</em>
                  </div>
                ) : (
                  <button
                    key={s.key}
                    type="button"
                    className={styles.subRow}
                    role="switch"
                    aria-checked={s.value === true}
                    onClick={() => toggle(s.key, !s.value)}
                  >
                    <span>
                      <b>{s.label}</b>
                      <small>{s.description}</small>
                    </span>
                    <i className={`${styles.lever} ${s.value ? styles.leverOn : ''}`} />
                  </button>
                ),
              )}

            {page === 'keys' &&
              data.keys.map((k) => (
                <div key={k.key} className={styles.subRow}>
                  <span>
                    <b>{k.label}</b>
                  </span>
                  <kbd>{k.key}</kbd>
                </div>
              ))}
          </div>
        </section>
      )}

      <section className={styles.deckPlayer}>
        <Face src={data.avatar} tier={p?.tier ?? 'Bronze'} color={p?.color ?? '#94959b'} size={112} />
        <div>
          <strong>{data.name}</strong>
          <span>
            ID {data.id}
            {p && (
              <>
                {' '}
                <i>/</i> <em style={{ color: p.color }}>{p.tier}</em> <i>/</i> {p.rating} SR <i>/</i> {p.wins}W{' '}
                {p.losses}L <i>/</i> {kd} KD
                {p.placement > 0 && (
                  <>
                    {' '}
                    <i>/</i> {p.placement} placement left
                  </>
                )}
              </>
            )}
          </span>
        </div>
      </section>

      <nav className={styles.deck}>
        <button
          type="button"
          className={`${styles.tile} ${styles.tileHero}`}
          onClick={() => run('lobby')}
          onMouseEnter={() => {
            energy.current = 0.8;
            playSound('hover');
          }}
          onMouseLeave={() => {
            energy.current = 0.04;
          }}
        >
          <span className={styles.tileEngine}>
            <RankEngine
              size={330}
              progress={p?.progress ?? 0}
              color={p?.color ?? '#f2d40c'}
              energy={energy}
              searching={false}
              charge={false}
            />
          </span>
          <i>01</i>
          <b>Ranked</b>
          <small>Find a match, party up, climb</small>
          {p && (
            <dl className={styles.heroStats}>
              <div>
                <dt>Rating</dt>
                <dd>{p.rating}</dd>
              </div>
              <div>
                <dt>Wins</dt>
                <dd>{p.wins}</dd>
              </div>
              <div>
                <dt>K/D</dt>
                <dd>{kd}</dd>
              </div>
            </dl>
          )}
        </button>
        {rows.map((row, i) => (
          <button
            key={row.id}
            type="button"
            style={{ animationDelay: `${0.06 + i * 0.04}s` }}
            className={`${styles.tile} ${page === row.id || (row.id === 'settings' && (page === 'crosshair' || page === 'sky')) ? styles.tileOn : ''}`}
            onClick={row.onClick}
            onMouseEnter={() => playSound('hover')}
          >
            <TileArt id={row.id} />
            <i>{String(i + 2).padStart(2, '0')}</i>
            <em>{stats[row.id]}</em>
            <b>{row.label}</b>
            <small>{row.note}</small>
          </button>
        ))}
      </nav>
    </div>
  );
}
