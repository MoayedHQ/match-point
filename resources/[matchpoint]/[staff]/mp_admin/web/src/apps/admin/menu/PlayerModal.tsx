import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Icon, type IconName } from '../../../components/Icon';
import { api, fmtDate, fmtDuration, RankBadge, useAdmin } from '../shared';
import type { RankData, RankDef } from '../pages/Ranks';
import type { Prompt } from './PromptDialog';
import styles from './menu.module.css';

interface Punishment {
  id: number;
  type: string;
  reason: string;
  actor_name: string;
  created_at: unknown;
  expires_at: unknown;
  revoked_at: unknown;
  revoked_by_name: string | null;
}
interface Profile {
  rank: string | null;
  assignedRank?: string | null;
  accountId: number;
  name: string;
  src: number | null;
  online: boolean;
  frozen: boolean;
  createdAt: unknown;
  lastSeenAt: unknown;
  playtime: number;
  sessionSeconds: number;
  note: string;
  noteAuthor?: string | null;
  punishments: Punishment[];
  identifiers?: { identifier: string }[];
  currentIdentifiers?: string[];
}
type Tab = 'actions' | 'info' | 'ids' | 'history' | 'ban';

const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'actions', label: 'Actions', icon: 'bolt' },
  { id: 'info', label: 'Info', icon: 'info' },
  { id: 'ids', label: 'IDs', icon: 'idCard' },
  { id: 'history', label: 'History', icon: 'list' },
  { id: 'ban', label: 'Ban', icon: 'ban' },
];
const DURATIONS = [
  ['2h', '2 hours'],
  ['8h', '8 hours'],
  ['1d', '1 day'],
  ['2d', '2 days'],
  ['1w', '1 week'],
  ['2w', '2 weeks'],
  ['perm', 'Permanent'],
  ['custom', 'Custom'],
];
const UNITS: Record<string, { label: string; suffix: string; factor: number }> = {
  hours: { label: 'hours', suffix: 'h', factor: 1 },
  days: { label: 'days', suffix: 'd', factor: 1 },
  weeks: { label: 'weeks', suffix: 'w', factor: 1 },
  months: { label: 'months', suffix: 'd', factor: 30 },
};
const REVOKE: Record<string, string> = {
  ban: 'player.unban',
  warn: 'player.warn',
  jail: 'player.jail',
};
const ACTION_ICONS: Record<string, IconName> = {
  DM: 'send',
  Kick: 'logout',
  Heal: 'heart',
  'Go to': 'pin',
  Bring: 'hand',
  Spectate: 'eye',
  'Toggle Freeze': 'snow',
  'Make Drunk': 'cup',
  'Set Fire': 'bolt',
  'Wild attack': 'skull',
};
const VERBS: Record<string, string> = {
  ban: 'BANNED',
  warn: 'WARNED',
  kick: 'KICKED',
  jail: 'JAILED',
};

export function PlayerModal({
  accountId,
  prompt,
  onClose,
  onFullProfile,
  onHide,
}: {
  accountId: number;
  prompt: (value: Prompt) => void;
  onClose: () => void;
  onFullProfile: () => void;
  onHide: () => void;
}) {
  const ctx = useAdmin();
  const [tab, setTab] = useState<Tab>('actions');
  const [data, setData] = useState<Profile | null>(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [reason, setReason] = useState('');
  const [duration, setDuration] = useState('2h');
  const [amount, setAmount] = useState('1');
  const [unit, setUnit] = useState('hours');
  const busy = useRef(false);
  const [ranks, setRanks] = useState<RankDef[]>([]);
  const [rank, setRank] = useState('');
  const [rankDays, setRankDays] = useState('');

  const load = async () => {
    const result = await api<Profile>('profile', { accountId });
    if (!result.ok || !result.data) {
      setError(result.error ?? 'An unknown error occurred.');
      return;
    }
    setData(result.data);
    setNote(result.data.note);
    setRank(result.data.assignedRank ?? '');
  };
  useEffect(() => {
    load();
    if (!ctx.can('admin.manageRoles') || accountId === ctx.self) return;
    api<RankData>('ranks').then((result) => {
      if (result.ok && result.data)
        setRanks(result.data.ranks.filter((r) => !r.default && r.priority < result.data!.level));
    });
  }, [accountId]);

  const guard = async (work: () => Promise<{ ok: boolean; error?: string }>, success: string) => {
    if (busy.current) return false;
    busy.current = true;
    const result = await work();
    busy.current = false;
    ctx.toast(result.ok ? success : (result.error ?? 'An unknown error occurred.'), result.ok ? 'success' : 'error');
    return result.ok;
  };
  const act = (action: string, params: Record<string, unknown>, success: string) =>
    guard(() => api('action', { action, accountId, params }), success);
  const menu = (action: string, extra: Record<string, unknown>, success: string) =>
    guard(() => api('menu', { action, account: accountId, ...extra }), success);

  const ask = (title: string, description: string, run: (text: string) => void) =>
    prompt({
      title: `${title} ${data?.name ?? ''}`,
      description,
      placeholder: 'Reason...',
      maxLength: title === 'Direct Message' ? 500 : 200,
      onSubmit: run,
    });
  const button = (label: string, permission: string, onClick: () => void) => (
    <button
      key={label}
      type="button"
      className={styles.outlined}
      disabled={!ctx.can(permission) || !data?.online}
      onClick={onClick}
    >
      <Icon name={ACTION_ICONS[label] ?? 'bolt'} size={16} />
      {label}
    </button>
  );

  const ban = async (event: FormEvent) => {
    event.preventDefault();
    if (!reason.trim()) {
      ctx.toast('The Reason field is required.', 'error');
      return;
    }
    let value = duration;
    if (duration === 'custom') {
      const count = /^\d{1,4}$/.test(amount) ? Number(amount) : 0;
      if (count < 1) {
        ctx.toast('Please enter a valid duration.', 'error');
        return;
      }
      value = `${count * UNITS[unit].factor}${UNITS[unit].suffix}`;
    }
    if (await act('ban', { reason: reason.trim(), duration: value }, 'Player banned!')) onClose();
  };

  const copy = (text: string) => {
    const field = document.createElement('textarea');
    field.value = text;
    document.body.append(field);
    field.select();
    document.execCommand('copy');
    field.remove();
    ctx.toast('Copied to clipboard.', 'info');
  };

  const revoke = (row: Punishment) =>
    prompt({
      title: `Revoke ${row.type} #${row.id}`,
      description: 'What is the reason for revoking this action?',
      placeholder: 'Reason...',
      onSubmit: async (text) => {
        if (await act('revoke', { punishmentId: row.id, reason: text }, 'Action revoked!')) load();
      },
    });

  const ids = (list: string[]) =>
    list.map((id) => (
      <div key={id} className={styles.code}>
        <span>{id}</span>
        <button type="button" title="Copy" onClick={() => copy(id)}>
          <Icon name="copy" size={18} />
        </button>
      </div>
    ));

  const body = () => {
    if (error) return <div className={styles.none}>{error}</div>;
    if (!data) return <div className={styles.none}>Loading player</div>;
    const bans = data.punishments.filter((p) => p.type === 'ban').length;
    const warns = data.punishments.filter((p) => p.type === 'warn').length;
    if (tab === 'actions') {
      return (
        <>
          <div className={styles.aGrid}>
            <section className={styles.aCard}>
              <h4>Moderation</h4>
              <div className={styles.buttonRow}>
                {button('DM', 'player.message', () =>
                  ask('Direct Message', 'What is the reason for direct messaging this player?', (text) => {
                    menu('message', { text }, 'Your DM has been sent!');
                  }),
                )}
                <button
                  type="button"
                  className={styles.outlined}
                  disabled={!ctx.can('player.warn')}
                  onClick={() =>
                    ask('Warn', 'What is the reason for direct warning this player?', async (text) => {
                      if (await act('warn', { reason: text }, 'Player warned!')) load();
                    })
                  }
                >
                  <Icon name="alert" size={16} />
                  Warn
                </button>
                {button('Kick', 'player.kick', () =>
                  ask('Kick', 'What is the reason for kicking this player?', async (text) => {
                    if (await act('kick', { reason: text }, 'Player kicked!')) onClose();
                  }),
                )}
              </div>
            </section>
            <section className={styles.aCard}>
              <h4>Interaction</h4>
              <div className={styles.buttonRow}>
                {button('Heal', 'player.heal', () => {
                  act('heal', {}, 'Healing player');
                })}
                {button('Go to', 'player.teleport', async () => {
                  if (await act('goto', {}, 'Teleporting to player')) onHide();
                })}
                {button('Bring', 'player.bring', async () => {
                  if (await act('bring', {}, 'Summoning player')) onHide();
                })}
                {button('Spectate', 'player.spectate', async () => {
                  if (await act('spectate', {}, 'Spectating player')) onHide();
                })}
                {button('Toggle Freeze', 'player.freeze', async () => {
                  const next = !data.frozen;
                  if (
                    await act(
                      'freeze',
                      { frozen: next },
                      next ? 'You have frozen the player!' : 'You have unfrozen the player!',
                    )
                  )
                    setData({ ...data, frozen: next });
                })}
              </div>
            </section>
            <section className={styles.aCard}>
              <h4>Troll</h4>
              <div className={styles.buttonRow}>
                {button('Make Drunk', 'player.troll', () => {
                  menu('drunk', {}, 'Command sent!');
                })}
                {button('Set Fire', 'player.troll', () => {
                  menu('fire', {}, 'Command sent!');
                })}
                {button('Wild attack', 'player.troll', () => {
                  menu('wildAttack', {}, 'Command sent!');
                })}
              </div>
            </section>
            {ranks.length > 0 && (
              <>
                <section className={styles.aCard}>
                  <h4>
                    Rank <RankBadge name={data.rank} />
                  </h4>
                  <div className={styles.buttonRow}>
                    <select
                      className={styles.rankSelect}
                      value={rank}
                      aria-label="Rank"
                      onChange={(e) => setRank(e.target.value)}
                    >
                      <option value="">No rank</option>
                      {ranks.map((r) => (
                        <option key={r.name} value={r.name}>
                          {r.label}
                        </option>
                      ))}
                    </select>
                    {rank && (
                      <input
                        className={styles.rankDays}
                        inputMode="numeric"
                        placeholder="Days (empty: forever)"
                        aria-label="Days"
                        value={rankDays}
                        onChange={(e) => setRankDays(e.target.value)}
                      />
                    )}
                    <button
                      type="button"
                      className={styles.outlined}
                      disabled={rank === (data.assignedRank ?? '') && rankDays === ''}
                      onClick={async () => {
                        const days = rankDays.trim();
                        if (
                          rank &&
                          days !== '' &&
                          !(/^\d{1,4}$/.test(days) && Number(days) >= 1 && Number(days) <= 3650)
                        ) {
                          ctx.toast('Days must be between 1 and 3650.', 'error');
                          return;
                        }
                        const body = {
                          account: accountId,
                          name: rank || undefined,
                          days: rank && days ? Number(days) : undefined,
                        };
                        if (await guard(() => api('rankAssign', body), rank ? 'Rank given!' : 'Rank removed!')) {
                          setRankDays('');
                          load();
                        }
                      }}
                    >
                      {rank ? 'Give rank' : 'Remove rank'}
                    </button>
                  </div>
                </section>
              </>
            )}
            <section className={styles.aCard}>
              <h4>Match Point</h4>
              <div className={styles.buttonRow}>
                <button type="button" className={styles.outlined} onClick={onFullProfile}>
                  <Icon name="idCard" size={16} />
                  Jail, inventory, stats, combat
                </button>
              </div>
            </section>
          </div>
        </>
      );
    }
    if (tab === 'info') {
      return (
        <>
          <h3>Player info</h3>
          <p>
            Permanent ID: <span>#{data.accountId}</span>
          </p>
          <p>
            Session Time: <span>{data.online ? fmtDuration(data.sessionSeconds) : '--'}</span>
          </p>
          <p>
            Play time: <span>{fmtDuration(Number(data.playtime) + data.sessionSeconds)}</span>
          </p>
          <p>
            Joined: <span>{fmtDate(data.createdAt)}</span>
          </p>
          <p>
            Last connection: <span>{data.online ? 'Online now' : fmtDate(data.lastSeenAt)}</span>
          </p>
          <p>
            Log:{' '}
            {bans + warns === 0 ? (
              <span>No bans/warns found.</span>
            ) : (
              <>
                <b className={styles.red}>
                  {bans} {bans === 1 ? 'ban' : 'bans'}
                </b>
                ,{' '}
                <b className={styles.yellow}>
                  {warns} {warns === 1 ? 'warn' : 'warns'}
                </b>
              </>
            )}{' '}
            <button type="button" className={styles.small} onClick={() => setTab('history')}>
              Details
            </button>
          </p>
          <textarea
            rows={4}
            maxLength={2000}
            dir="auto"
            placeholder="Notes about this player..."
            aria-label="Notes about this player"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className={styles.buttonRow}>
            <button
              type="button"
              className={styles.outlined}
              disabled={note === data.note}
              onClick={async () => {
                if (await menu('note', { text: note }, 'Player note changed.')) load();
              }}
            >
              Save Note
            </button>
            {data.noteAuthor && (
              <p>
                Last edited by <span>{data.noteAuthor}</span>
              </p>
            )}
          </div>
        </>
      );
    }
    if (tab === 'ids') {
      if (!data.identifiers) return <div className={styles.none}>You do not have this permission.</div>;
      const current = new Set(data.currentIdentifiers ?? []);
      const all = data.identifiers.map((i) => i.identifier);
      const known = [...new Set([...current, ...all])].filter((id) => !id.startsWith('ip:'));
      const plain = known.filter((id) => !id.startsWith('token:'));
      const now = plain.filter((id) => current.has(id));
      const before = plain.filter((id) => !current.has(id));
      const hwids = known.filter((id) => id.startsWith('token:')).map((id) => id.slice(6));
      return (
        <>
          <h3>Current Identifiers:</h3>
          {now.length ? ids(now) : <em>No identifiers online.</em>}
          <h3>Previously Used Identifiers:</h3>
          {before.length ? ids(before) : <em>No previous identifiers saved.</em>}
          <h3>All Hardware IDs:</h3>
          {hwids.length ? <pre>{hwids.join('\n')}</pre> : <em>No HWIDs saved.</em>}
        </>
      );
    }
    if (tab === 'history') {
      return (
        <>
          <h3>Related History:</h3>
          {data.punishments.length === 0 && <em>No history found for this player.</em>}
          {data.punishments.map((row) => {
            const expires = row.expires_at ? new Date(row.expires_at as string | number) : null;
            return (
              <div
                key={row.id}
                className={`${styles.record} ${row.revoked_at ? styles.revoked : (styles[row.type] ?? '')}`}
              >
                <div>
                  <strong>
                    {VERBS[row.type] ?? row.type} by {row.actor_name}
                  </strong>
                  <small>
                    ({row.type.charAt(0).toUpperCase()}
                    {row.id}) {fmtDate(row.created_at)}{' '}
                    {REVOKE[row.type] && (
                      <button
                        type="button"
                        className={styles.small}
                        disabled={Boolean(row.revoked_at) || !ctx.can(REVOKE[row.type])}
                        onClick={() => revoke(row)}
                      >
                        Revoke
                      </button>
                    )}
                  </small>
                </div>
                <span dir="auto">{row.reason}</span>
                {row.revoked_at ? (
                  <small>Revoked by {row.revoked_by_name ?? 'system'}.</small>
                ) : (
                  expires && (
                    <small>
                      {expires.getTime() < Date.now() ? 'Expired at' : 'Expires at'} {expires.toLocaleString()}.
                    </small>
                  )
                )}
              </div>
            );
          })}
        </>
      );
    }
    return (
      <form onSubmit={ban} className={styles.banForm}>
        <h3>Ban player</h3>
        <input
          autoFocus
          value={reason}
          maxLength={200}
          dir="auto"
          placeholder="Reason"
          aria-label="Reason"
          onChange={(e) => setReason(e.target.value)}
        />
        <select value={duration} aria-label="Duration" onChange={(e) => setDuration(e.target.value)}>
          {DURATIONS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <small>Please select a duration</small>
        {duration === 'custom' && (
          <div className={styles.custom}>
            <input
              type="number"
              min={1}
              max={9999}
              value={amount}
              aria-label="Duration amount"
              onChange={(e) => setAmount(e.target.value)}
            />
            <select value={unit} aria-label="Duration unit" onChange={(e) => setUnit(e.target.value)}>
              {Object.entries(UNITS).map(([value, item]) => (
                <option key={value} value={value}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
        )}
        <button type="submit" className={styles.banButton}>
          Apply ban
        </button>
      </form>
    );
  };

  return (
    <div
      className={styles.overlay}
      data-admin-layer
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className={styles.modal} role="dialog" aria-label="Player">
        <aside className={styles.mSide}>
          <span className={styles.mId}>{data?.src != null ? String(data.src).padStart(2, '0') : '--'}</span>
          <span className={styles.mAvatar}>{(data?.name?.trim()[0] ?? '?').toUpperCase()}</span>
          <h2>{data?.name ?? ''}</h2>
          <div className={styles.mTags}>
            <em className={data?.online ? styles.mOn : ''}>
              {data ? (data.online ? 'Online' : 'Offline') : 'Loading'}
            </em>
            {data && <RankBadge name={data.rank} />}
          </div>
          {data && (
            <dl className={styles.mStats}>
              <div>
                <dt>Account</dt>
                <dd>#{data.accountId}</dd>
              </div>
              <div>
                <dt>Session</dt>
                <dd>{data.online ? fmtDuration(data.sessionSeconds) : '--'}</dd>
              </div>
              <div>
                <dt>Play time</dt>
                <dd>{fmtDuration(Number(data.playtime) + data.sessionSeconds)}</dd>
              </div>
              <div>
                <dt>Joined</dt>
                <dd>{fmtDate(data.createdAt)}</dd>
              </div>
              <div>
                <dt>Bans</dt>
                <dd>{data.punishments.filter((p) => p.type === 'ban').length}</dd>
              </div>
              <div>
                <dt>Warns</dt>
                <dd>{data.punishments.filter((p) => p.type === 'warn').length}</dd>
              </div>
            </dl>
          )}
          <button type="button" className={styles.mFull} disabled={!data} onClick={onFullProfile}>
            Full profile
            <Icon name="chevronRight" size={14} />
          </button>
        </aside>
        <div className={styles.mMain}>
          <header>
            <nav>
              {TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  disabled={t.id === 'ban' && !ctx.can('player.ban')}
                  className={`${tab === t.id ? styles.tabOn : ''} ${t.id === 'ban' ? styles.tabBan : ''}`}
                  onClick={() => setTab(t.id)}
                >
                  <Icon name={t.icon} size={16} />
                  {t.label}
                </button>
              ))}
            </nav>
            <button type="button" className={styles.mClose} title="Close" onClick={onClose}>
              <Icon name="x" size={16} />
            </button>
          </header>
          <div key={tab} className={styles.tabContent}>
            {body()}
          </div>
        </div>
      </div>
    </div>
  );
}
