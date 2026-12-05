import { useEffect, useState } from 'react';
import { call } from '../../core/nui';
import { playSound } from '../../core/audio';
import { Count } from '../../components/Gauge';
import { RankEmblem } from '../../components/paint/RankEmblem';
import { Face } from '../../components/Face';
import { StencilIcon } from '../../components/paint/StencilIcon';
import styles from './leaderboard.module.css';

type BoardTab = 'rating' | 'streak' | 'kd' | 'kills' | 'wins' | 'teams' | 'coins';
interface BoardPlayer {
  id: number;
  name: string;
  rating: number;
  wins: number;
  losses: number;
  kills: number;
  deaths: number;
  matches: number;
  streak?: number;
  best?: number;
  tier?: string;
  color?: string;
  avatar?: string | null;
}
interface BoardTeam {
  names: string[];
  mode: string;
  games: number;
  wins: number;
}
interface Board {
  rating: BoardPlayer[];
  kills: BoardPlayer[];
  wins: BoardPlayer[];
  streak?: BoardPlayer[];
  kd?: BoardPlayer[];
  teams: BoardTeam[];
  matches: number;
}
interface CoinBoard {
  rows: { id: number; name: string; amount: number; avatar?: string | null }[];
  earned: number;
  balance: number;
  place: number | null;
}
interface Entry {
  key: string;
  names: string[];
  amount: number;
  text?: string;
  note: string;
  tier?: string;
  color?: string;
  avatar?: string | null;
}
interface Standing {
  rating: number;
  wins: number;
  losses: number;
  kills: number;
  deaths: number;
  streak?: number;
  bestStreak?: number;
  tier: string;
  color: string;
}

const SLOTS = 10;
const STAGGER_MS = 32;
const TABS: { id: BoardTab; label: string; unit: string }[] = [
  { id: 'rating', label: 'Rank', unit: 'SR' },
  { id: 'streak', label: 'Streak', unit: 'W' },
  { id: 'kd', label: 'K/D', unit: 'K/D' },
  { id: 'kills', label: 'Kills', unit: 'K' },
  { id: 'wins', label: 'Wins', unit: 'W' },
  { id: 'teams', label: 'Teams', unit: 'W' },
  { id: 'coins', label: 'Coins', unit: 'coins' },
];

const ratio = (kills: number, deaths: number) => (deaths > 0 ? kills / deaths : kills).toFixed(2);

function entriesOf(board: Board | null, tab: BoardTab, coins: CoinBoard | null): Entry[] {
  if (tab === 'coins') {
    return (coins?.rows ?? []).slice(0, SLOTS).map((row) => ({
      key: String(row.id),
      names: [row.name],
      amount: row.amount,
      note: 'Coins received',
      avatar: row.avatar,
    }));
  }
  if (!board) return [];
  if (tab === 'teams') {
    return board.teams.slice(0, SLOTS).map((team) => ({
      key: `${team.mode}${team.names.join()}`,
      names: team.names,
      amount: team.wins,
      note: `${team.mode} / ${team.games} matches`,
    }));
  }
  return (board[tab] ?? []).slice(0, SLOTS).map((row) => {
    const kd = row.kills / Math.max(1, row.deaths);
    const amount =
      tab === 'rating'
        ? row.rating
        : tab === 'kills'
          ? row.kills
          : tab === 'streak'
            ? (row.streak ?? 0)
            : tab === 'kd'
              ? kd
              : row.wins;
    const note =
      tab === 'rating'
        ? (row.tier ?? '')
        : tab === 'streak'
          ? `Best run ${row.best ?? row.streak ?? 0}`
          : tab === 'kd'
            ? `${row.kills} kills / ${row.deaths} deaths`
            : `${row.matches} matches`;
    return {
      key: String(row.id),
      names: [row.name],
      amount,
      text: tab === 'kd' ? kd.toFixed(2) : undefined,
      note,
      tier: row.tier,
      color: row.color,
      avatar: row.avatar,
    };
  });
}

function ownAmount(profile: Standing, tab: BoardTab) {
  if (tab === 'kills') return profile.kills.toLocaleString();
  if (tab === 'rating') return profile.rating.toLocaleString();
  if (tab === 'streak') return (profile.streak ?? 0).toLocaleString();
  if (tab === 'kd') return ratio(profile.kills, profile.deaths);
  return profile.wins.toLocaleString();
}

export function Leaderboard({
  me,
  avatar,
  profile,
  onError,
}: {
  me: string;
  avatar?: string | null;
  profile?: Standing;
  onError: () => void;
}) {
  const [board, setBoard] = useState<Board | null>(null);
  const [tab, setTab] = useState<BoardTab>('rating');
  const [coins, setCoins] = useState<CoinBoard | null>(null);

  useEffect(() => {
    call<Board>('menu', 'dashboard').then((result) => {
      if (result.ok && result.data) setBoard(result.data);
      else onError();
    });
  }, []);

  useEffect(() => {
    if (tab !== 'coins' || coins) return;
    call<CoinBoard>('menu', 'coinboard').then((result) =>
      setCoins(result.ok && result.data ? result.data : { rows: [], earned: 0, balance: 0, place: null }),
    );
  }, [tab, coins]);

  const info = TABS.find((t) => t.id === tab) ?? TABS[0];
  const entries = entriesOf(board, tab, coins);
  const place = entries.findIndex((e) => e.names.includes(me));
  const kd = profile ? ratio(profile.kills, profile.deaths) : '0.00';
  const top = entries[0]?.amount ?? 0;
  const loading = tab === 'coins' ? !coins : !board;
  const podium = [1, 0, 2];

  return (
    <div className={styles.board}>
      <nav className={styles.tabs}>
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={tab === t.id ? styles.tabOn : ''}
            onClick={() => {
              playSound('navigate');
              setTab(t.id);
            }}
          >
            {t.label}
          </button>
        ))}
        {board && (
          <span>
            <b>{board.matches.toLocaleString()}</b> matches played
          </span>
        )}
      </nav>

      <div key={tab} className={styles.grid}>
        <div className={styles.podium}>
          {podium.map((index) => {
            const row = entries[index];
            const mine = row?.names.includes(me);
            return (
              <section
                key={index}
                className={`${styles.step} ${styles[`step${index + 1}`]} ${row ? '' : styles.empty} ${mine ? styles.mine : ''}`}
                style={{ animationDelay: `${(index === 0 ? 0 : index) * 90}ms` }}
              >
                <i>{index + 1}</i>
                <div className={styles.crest}>
                  <Face
                    src={row?.avatar}
                    tier={row?.tier}
                    color={row?.color}
                    size={index === 0 ? 84 : 68}
                    fallback={
                      row?.tier ? (
                        <RankEmblem tier={row.tier} color={row.color ?? '#b9c2cf'} size={index === 0 ? 84 : 68} />
                      ) : (
                        <StencilIcon
                          name="crown"
                          size={index === 0 ? 64 : 48}
                          color={index === 0 ? '#f2d40c' : 'rgba(236, 236, 236, 0.4)'}
                        />
                      )
                    }
                  />
                </div>
                <strong dir="auto">{row ? row.names.join(' / ') : loading ? 'Loading' : 'Open spot'}</strong>
                <small>{row ? row.note || '\u00a0' : '\u00a0'}</small>
                <p>
                  {row ? (
                    <>
                      <b>{row.text ?? <Count value={row.amount} />}</b>
                      <em>{info.unit}</em>
                    </>
                  ) : (
                    <b>—</b>
                  )}
                </p>
              </section>
            );
          })}
        </div>

        <ol className={styles.list}>
          {Array.from({ length: SLOTS - 3 }, (_, i) => {
            const row = entries[i + 3];
            const mine = row?.names.includes(me);
            return (
              <li
                key={row?.key ?? `open${i}`}
                className={`${row ? '' : styles.open} ${mine ? styles.mine : ''}`}
                style={{ animationDelay: `${i * STAGGER_MS}ms` }}
              >
                <i>{i + 4}</i>
                <Face
                  src={row?.avatar}
                  size={36}
                  fallback={row?.tier ? <RankEmblem tier={row.tier} color={row.color ?? '#b9c2cf'} size={36} /> : <u />}
                />
                <span>
                  <b dir="auto">{row ? row.names.join(' / ') : 'Open spot'}</b>
                  {row && <small>{row.note}</small>}
                </span>
                <em>
                  {row ? (
                    <>
                      {row.text ?? row.amount.toLocaleString()}
                      <small>{info.unit}</small>
                    </>
                  ) : (
                    '—'
                  )}
                </em>
                {row && top > 0 && <s style={{ transform: `scaleX(${row.amount / top})` }} />}
              </li>
            );
          })}
          {profile && (
            <li className={styles.you}>
              <Face src={avatar} tier={profile.tier} color={profile.color} size={46} />
              <div>
                <em>Your standing</em>
                <strong>
                  {tab === 'coins' && coins?.place
                    ? `#${coins.place}`
                    : place >= 0
                      ? `#${place + 1}`
                      : `Outside top ${SLOTS}`}
                </strong>
              </div>
              <dl>
                <div>
                  <dt>{info.unit}</dt>
                  <dd>{tab === 'coins' ? (coins?.earned ?? 0).toLocaleString() : ownAmount(profile, tab)}</dd>
                </div>
                <div>
                  <dt>{tab === 'coins' ? 'Balance' : tab === 'streak' ? 'Best' : tab === 'kd' ? 'Kills' : 'K/D'}</dt>
                  <dd>
                    {tab === 'coins'
                      ? (coins?.balance ?? 0).toLocaleString()
                      : tab === 'streak'
                        ? (profile.bestStreak ?? 0).toLocaleString()
                        : tab === 'kd'
                          ? profile.kills.toLocaleString()
                          : kd}
                  </dd>
                </div>
              </dl>
            </li>
          )}
        </ol>
      </div>
    </div>
  );
}
