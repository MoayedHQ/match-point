import { useEffect, useRef, useState } from 'react';
import { call } from '../../core/nui';
import { local, t, t as tr, useLang } from '../../core/i18n';
import { playSound } from '../../core/audio';
import { Face } from '../../components/Face';
import { StencilIcon, type StencilName } from '../../components/paint/StencilIcon';
import { RankEngine } from '../lobby/RankEngine';
import { TileArt } from './TileArt';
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
  labelAr?: string;
  descriptionAr?: string;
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
  page?: Page;
}
type Page = 'home' | 'travel' | 'cars';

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
  travel: 'Travel',
  cars: 'Cars',
};
const TRAVEL_ICONS: Record<string, StencilName> = { pin: 'pin', hanger: 'hanger', crown: 'crown' };

export function MenuApp({ payload }: { payload: unknown }) {
  const data = payload as Payload;
  useLang();
  const [page, setPage] = useState<Page>(data.page && data.page in TITLES ? data.page : 'home');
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
      setError(t((result.error && ERRORS[result.error]) ?? 'Action failed'));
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
      setError(`${tr('Room must be 1 to')} ${t.maxRoom ?? 999}`);
      window.setTimeout(() => setError(null), 2600);
      return;
    }
    run('travel', { key: t.key, bucket: n });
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
  ];
  if (data.staff)
    rows.push({ id: 'admin', label: 'Staff', note: 'Admin panel', icon: 'shield', onClick: () => run('admin') });

  const stats: Record<string, string> = {
    shop: data.shop ? `${data.shop.balance.toLocaleString()} ${t('coins')}` : '',
    wardrobe: t('Your look'),
    travel: `${data.travel.length} ${t('places')}`,
    cars: cars ? `${cars.filter((c) => c.owned).length} ${t('owned')}` : t('Garage'),
    admin: t('Staff tools'),
  };

  return (
    <div className={styles.deckRoot}>
      <header className={styles.deckTop}>
        <div className={styles.mark}>
          Match<b>Point</b>
        </div>
        <div className={styles.deckTopRight}>
          <span>
            <b>{data.online}</b> {t('online')}
          </span>
          {error && <em>{error}</em>}
          <button
            type="button"
            className={`${styles.deckLeave} ${leaving ? styles.leaveArmed : ''}`}
            onClick={() => (leaving ? run('leave') : setLeaving(true))}
            onMouseLeave={() => setLeaving(false)}
          >
            {t(leaving ? 'Click again to leave' : 'Leave server')}
          </button>
          <button type="button" className={styles.deckLeave} onClick={() => call('menu', 'close')}>
            ESC
          </button>
        </div>
      </header>

      {page !== 'home' && (
        <section key={page} className={`${styles.sheet} ${styles.sheetFit}`}>
          <header>
            <h2>{t(TITLES[page])}</h2>
            <button type="button" aria-label="Close" onClick={() => go('home')}>
              {t('Close')}
            </button>
          </header>
          <div className={styles.sub}>
            {page === 'travel' &&
              data.travel.map((t) => (
                <div key={t.key} className={styles.subRow}>
                  <StencilIcon name={TRAVEL_ICONS[t.icon] ?? 'pin'} size={30} color="#e6192e" />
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
                      placeholder={tr('Room')}
                      value={room.value}
                      onChange={(e) => setRoom({ key: t.key, value: e.target.value.replace(/\D/g, '') })}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') travel(t);
                      }}
                    />
                  )}
                  <button type="button" className={styles.rowAction} onClick={() => travel(t)}>
                    {tr(t.room && room?.key !== t.key ? 'Pick room' : 'Go')}
                  </button>
                </div>
              ))}

            {page === 'cars' && cars === null && (
              <div className={styles.subRow}>
                <span>
                  <b>{t('Loading')}</b>
                </span>
              </div>
            )}
            {page === 'cars' && cars !== null && cars.length === 0 && (
              <div className={styles.subRow}>
                <span>
                  <b>{t('No cars available')}</b>
                </span>
              </div>
            )}
            {page === 'cars' &&
              cars !== null &&
              cars.map((c) => (
                <div key={c.key} className={styles.subRow}>
                  <span>
                    <b>{local(c, 'label')}</b>
                    <small>
                      {c.owned ? local(c, 'description') : `${c.price.toLocaleString()} ${t('coins in the shop')}`}
                    </small>
                  </span>
                  {c.owned ? (
                    <button type="button" className={styles.rowAction} onClick={() => run('spawnCar', { key: c.key })}>
                      {t('Spawn')}
                    </button>
                  ) : (
                    <button type="button" className={styles.rowAction} onClick={() => run('shop')}>
                      {t('Buy')}
                    </button>
                  )}
                </div>
              ))}
            {page === 'cars' && cars !== null && cars.some((c) => c.owned) && (
              <div className={styles.subRow}>
                <span>
                  <b>{t('Put the car away')}</b>
                  <small>{t('Removes your spawned car')}</small>
                </span>
                <button type="button" className={styles.rowAction} onClick={() => run('storeCar')}>
                  {t('Store')}
                </button>
              </div>
            )}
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
                    <i>/</i> {p.placement} {t('placement left')}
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
              color={p?.color ?? '#e6192e'}
              energy={energy}
              searching={false}
              charge={false}
            />
          </span>
          <i>01</i>
          <b>{t('Ranked')}</b>
          <small>{t('Find a match, party up, climb')}</small>
          {p && (
            <dl className={styles.heroStats}>
              <div>
                <dt>{t('Rating')}</dt>
                <dd>{p.rating}</dd>
              </div>
              <div>
                <dt>{t('Wins')}</dt>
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
            className={`${styles.tile} ${page === row.id ? styles.tileOn : ''}`}
            onClick={row.onClick}
            onMouseEnter={() => playSound('hover')}
          >
            <TileArt id={row.id} />
            <i>{String(i + 2).padStart(2, '0')}</i>
            <em>{stats[row.id]}</em>
            <b>{t(row.label)}</b>
            <small>{t(row.note)}</small>
          </button>
        ))}
      </nav>
    </div>
  );
}
