import { useEffect, useState } from 'react';
import { Icon } from '../../../components/Icon';
import { Spinner } from '../../../components/Controls';
import {
  api,
  Badge,
  Card,
  Empty,
  fmtAgo,
  fmtDate,
  fmtDuration,
  prettyDetails,
  RankBadge,
  runAction,
  useAdmin,
} from '../shared';
import styles from '../admin.module.css';

interface Punishment {
  id: number;
  type: string;
  reason: string;
  actor_name: string;
  created_at: unknown;
  duration_seconds: number | null;
  expires_at: unknown;
  completed_at: unknown;
  revoked_at: unknown;
  revoked_by_name: string | null;
  active: number | boolean;
}
interface NameStyle {
  name?: string | null;
  color?: string | null;
  font?: string | null;
  bold?: boolean;
  prefix?: string | null;
  suffix?: string | null;
}
interface InvItem {
  slot: number;
  name: string;
  count: number;
  metadata: Record<string, unknown> | unknown[];
}
interface Profile {
  avatar?: string | null;
  accountId: number;
  name: string;
  rank: string | null;
  createdAt: unknown;
  lastSeenAt: unknown;
  playtime: number;
  displayId: number | null;
  nameStyle?: NameStyle | false;
  src: number | null;
  online: boolean;
  frozen: boolean;
  punishments: Punishment[];
  jail?: { remaining: number; reason: string } | false | null;
  identifiers?: { identifier: string; last_seen_at: unknown }[];
  audit?: { created_at: unknown; actor_name: string; action: string; details: string | null }[];
  security?: { created_at: unknown; category: string; severity: number; details: string | null }[];
  inventory?: { slots: number; weight: number; maxWeight: number; items: InvItem[] } | false;
  stats?: { ranked?: Record<string, number | string> | null };
  reports?: {
    id: number;
    created_at: unknown;
    category: string;
    status: string;
    reporter_name: string;
    target_account: number;
    message: string;
  }[];
  combat?: Combat | null;
}
interface Kill {
  id: number;
  at: number;
  attacker_account: number;
  victim_account: number | null;
  weapon: number;
  distance: number;
  headshot: number;
  attacker_x: number;
  attacker_y: number;
  attacker_z: number;
  victim_x: number;
  victim_y: number;
  victim_z: number;
  attacker_name: string | null;
  victim_name: string | null;
  weaponName?: string | null;
}
interface Combat {
  totals: Record<string, number>;
  rates: { headKill: number; headHit: number; longKill: number; avgDistance: number; kd: number };
  server: { headKill: number; headHit: number; longKill: number; avgDistance: number; kd: number };
  flags: { key: string; value: number; limit: number }[];
  recent: Kill[];
  longKillDistance: number;
}

const BOARDS: { id: 'ranked'; label: string; fields: { key: string; label: string }[] }[] = [
  {
    id: 'ranked',
    label: 'Ranked',
    fields: [
      { key: 'rating', label: 'Rating (SR)' },
      { key: 'wins', label: 'Wins' },
      { key: 'losses', label: 'Losses' },
      { key: 'draws', label: 'Draws' },
      { key: 'kills', label: 'Kills' },
      { key: 'deaths', label: 'Deaths' },
      { key: 'matches', label: 'Matches' },
    ],
  },
];

const FLAG_LABELS: Record<string, string> = {
  headKill: 'Headshot kill rate',
  headHit: 'Headshot hit rate',
  longKill: 'Long range kills',
  kd: 'Kill / death ratio',
};

const pct = (n: number) => `${Math.round((n || 0) * 100)}%`;

function KillMap({ kill, accountId }: { kill: Kill; accountId: number }) {
  const ax = Number(kill.attacker_x),
    ay = Number(kill.attacker_y),
    vx = Number(kill.victim_x),
    vy = Number(kill.victim_y);
  const span = Math.max(12, Math.abs(ax - vx), Math.abs(ay - vy)) * 1.35;
  const cx = (ax + vx) / 2,
    cy = (ay + vy) / 2;
  const map = (x: number, y: number) => [60 + ((x - cx) / span) * 100, 60 - ((y - cy) / span) * 100];
  const [x1, y1] = map(ax, ay);
  const [x2, y2] = map(vx, vy);
  const mineAttack = kill.attacker_account === accountId;
  return (
    <svg className={styles.killMap} viewBox="0 0 120 120" aria-hidden="true">
      {[20, 40, 60, 80, 100].map((v) => (
        <line key={`h${v}`} x1="0" y1={v} x2="120" y2={v} className={styles.killGrid} />
      ))}
      {[20, 40, 60, 80, 100].map((v) => (
        <line key={`v${v}`} x1={v} y1="0" x2={v} y2="120" className={styles.killGrid} />
      ))}
      <line x1={x1} y1={y1} x2={x2} y2={y2} className={styles.killShot} />
      <circle cx={x1} cy={y1} r="4" className={mineAttack ? styles.killSelf : styles.killOther} />
      <path
        d={`M${x2 - 4} ${y2 - 4} L${x2 + 4} ${y2 + 4} M${x2 + 4} ${y2 - 4} L${x2 - 4} ${y2 + 4}`}
        className={mineAttack ? styles.killOther : styles.killSelf}
      />
    </svg>
  );
}

const EMOJIS = [
  '👑',
  '🔥',
  '⚡',
  '💎',
  '⭐',
  '🏆',
  '💀',
  '🗡️',
  '🥊',
  '🎯',
  '🛡️',
  '🐐',
  '😈',
  '👻',
  '🦁',
  '🐺',
  '🦅',
  '🐉',
  '❤️',
  '💜',
  '💙',
  '💚',
  '🖤',
  '✨',
  '🌙',
  '☠️',
  '🚀',
  '💯',
  '🎮',
  '🩸',
  '⚔️',
  '🌟',
];
const SWATCHES = [
  '#FFFFFF',
  '#F5C542',
  '#E0A63A',
  '#FF4D4D',
  '#FF7A3A',
  '#FF5FA2',
  '#B36BFF',
  '#5B8CFF',
  '#3EC6FF',
  '#3DDC97',
  '#9BE15D',
  '#B0B0B0',
];

function NameStyleCard({
  p,
  act,
}: {
  p: Profile;
  act: (
    action: string,
    params?: Record<string, unknown>,
    label?: string,
    confirm?: { title: string; message?: string; danger?: boolean },
  ) => Promise<void>;
}) {
  const ctx = useAdmin();
  const opts = ctx.nameOptions;
  const current = p.nameStyle || {};
  const [name, setName] = useState(current.name ?? '');
  const [color, setColor] = useState(current.color ?? opts.defaultColor);
  const [font, setFont] = useState(current.font ?? opts.defaultFont);
  const [bold, setBold] = useState(current.bold !== false);
  const [prefix, setPrefix] = useState(current.prefix ?? '');
  const [suffix, setSuffix] = useState(current.suffix ?? '');
  const [slot, setSlot] = useState<'prefix' | 'suffix'>('prefix');

  const fontFamily: Record<string, string> = {
    barlow: "'Barlow Condensed', 'Segoe UI', sans-serif",
    anton: 'Anton, Impact, sans-serif',
    segoe: "'Segoe UI', sans-serif",
    impact: 'Impact, sans-serif',
    georgia: 'Georgia, serif',
    mono: "'Courier New', monospace",
    trebuchet: "'Trebuchet MS', sans-serif",
    comic: "'Comic Sans MS', cursive",
  };
  const count = (v: string) => Array.from(v).length;
  const addEmoji = (e: string) => {
    const set = slot === 'prefix' ? setPrefix : setSuffix;
    const value = slot === 'prefix' ? prefix : suffix;
    if (count(value + e) > opts.maxEmoji) {
      ctx.toast(`Up to ${opts.maxEmoji} characters`, 'error');
      return;
    }
    set(value + e);
  };
  const shownName = name.trim() || p.name;
  const label = String(p.displayId ?? p.accountId);

  return (
    <Card title="Name & style" icon="edit" className={styles.wide}>
      <div className={styles.namePreview} dir="ltr">
        <span style={{ fontFamily: fontFamily[font] ?? fontFamily.barlow, fontWeight: bold ? 700 : 500 }}>
          {prefix && <span>{prefix} </span>}
          <span dir="auto" style={{ color, unicodeBidi: 'isolate' }}>
            {shownName}
          </span>
          {suffix && <span> {suffix}</span>}
          <span className={styles.nameSep}> | </span>
          <span>{label}</span>
        </span>
      </div>
      <div className={styles.inline}>
        <input
          className="input"
          maxLength={opts.maxName}
          placeholder={`Name (default: ${p.name})`}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </div>
      <div className={styles.chipRow}>
        {SWATCHES.map((c) => (
          <button
            key={c}
            type="button"
            title={c}
            className={`${styles.swatch} ${color.toUpperCase() === c ? styles.swatchOn : ''}`}
            style={{ background: c }}
            onClick={() => setColor(c)}
          />
        ))}
        <input
          type="color"
          className={styles.colorInput}
          value={color}
          onChange={(e) => setColor(e.target.value.toUpperCase())}
        />
      </div>
      <div className={styles.chipRow}>
        {opts.fonts.map((f) => (
          <button
            key={f.key}
            type="button"
            className={`${styles.chip} ${font === f.key ? styles.chipActive : ''}`}
            style={{ fontFamily: fontFamily[f.key] }}
            onClick={() => setFont(f.key)}
          >
            {f.label}
          </button>
        ))}
        <button
          type="button"
          className={`${styles.chip} ${bold ? styles.chipActive : ''}`}
          onClick={() => setBold(!bold)}
        >
          Bold
        </button>
      </div>
      <div className={styles.inline}>
        <div className={styles.segmented}>
          <button
            type="button"
            className={`${styles.segment} ${slot === 'prefix' ? styles.segmentActive : ''}`}
            onClick={() => setSlot('prefix')}
          >
            Before name
          </button>
          <button
            type="button"
            className={`${styles.segment} ${slot === 'suffix' ? styles.segmentActive : ''}`}
            onClick={() => setSlot('suffix')}
          >
            After name
          </button>
        </div>
        <input
          className="input"
          placeholder="Before"
          value={prefix}
          onChange={(e) => count(e.target.value) <= opts.maxEmoji && setPrefix(e.target.value)}
        />
        <input
          className="input"
          placeholder="After"
          value={suffix}
          onChange={(e) => count(e.target.value) <= opts.maxEmoji && setSuffix(e.target.value)}
        />
      </div>
      <div className={styles.emojiGrid}>
        {EMOJIS.map((e) => (
          <button key={e} type="button" className={styles.emojiCell} onClick={() => addEmoji(e)}>
            {e}
          </button>
        ))}
      </div>
      <div className={styles.buttons}>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() =>
            act(
              'setNameStyle',
              {
                name: name.trim() || undefined,
                color,
                font,
                bold,
                prefix: prefix.trim() || undefined,
                suffix: suffix.trim() || undefined,
              },
              'Save name style',
            )
          }
        >
          <Icon name="check" size={14} /> Save
        </button>
        <button
          type="button"
          className="btn"
          disabled={!p.nameStyle}
          onClick={() =>
            act('setNameStyle', { reset: true }, 'Reset name style', { title: `Reset ${p.name}'s name style?` })
          }
        >
          <Icon name="reset" size={14} /> Reset
        </button>
      </div>
    </Card>
  );
}

const DURATIONS = ['10m', '30m', '1h', '6h', '1d', '3d', '7d', '30d', 'perm'];
const REVOKE: Record<string, string> = {
  ban: 'player.unban',
  jail: 'player.jail',
  warn: 'player.warn',
  mute: 'player.mute',
};
const RANKED_LABEL: Record<string, string> = {
  ranked_blips: 'Player blips',
  ranked_staff_esp: 'Staff ESP',
  ranked_staff_blips: 'Staff blips',
  ranked_devtools: 'NUI devtools',
};

type Tab = 'actions' | 'stats' | 'combat' | 'reports' | 'inventory' | 'history' | 'security' | 'audit' | 'identifiers';

export function PlayerPage({ accountId, onBack }: { accountId: number; onBack: () => void }) {
  const ctx = useAdmin();
  const [p, setP] = useState<Profile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('actions');
  const [reason, setReason] = useState('');
  const [duration, setDuration] = useState('30m');
  const [displayId, setDisplayId] = useState('');
  const [giveItem, setGiveItem] = useState(ctx.items[0]?.name ?? '');
  const [giveCount, setGiveCount] = useState('1');
  const [statBoard, setStatBoard] = useState<'ranked'>('ranked');
  const [statField, setStatField] = useState('rating');
  const [statMode, setStatMode] = useState<'set' | 'add'>('add');
  const [statAmount, setStatAmount] = useState('');
  const [killOpen, setKillOpen] = useState<number | null>(null);

  const load = async () => {
    const result = await api<Profile>('profile', { accountId });
    if (result.ok && result.data) {
      setP(result.data);
      setError(null);
    } else setError(result.error ?? 'Could not load player');
  };

  useEffect(() => {
    setP(null);
    load();
  }, [accountId]);

  const act = async (
    action: string,
    params?: Record<string, unknown>,
    label?: string,
    confirm?: { title: string; message?: string; danger?: boolean },
  ) => {
    if (confirm && !(await ctx.ask({ ...confirm, confirmLabel: label ?? 'Confirm' }))) return;
    const ok = await runAction(ctx, accountId, action, params, label);
    if (ok) load();
  };

  if (error)
    return (
      <div className={styles.page}>
        <button type="button" className="btn btn-sm btn-ghost" onClick={onBack}>
          <Icon name="chevronLeft" size={14} /> Back
        </button>
        <Empty text={error} />
      </div>
    );
  if (!p)
    return (
      <div className={styles.center}>
        <Spinner label="Loading player" />
      </div>
    );

  const isSelf = p.accountId === ctx.self;
  const jailed = Boolean(p.jail);
  const needReason = (label: string) => {
    if (reason.trim().length >= 3) return true;
    ctx.toast(`Enter a reason (min 3 characters) to ${label.toLowerCase()}`, 'error');
    return false;
  };

  const tabs: { id: Tab; label: string; show: boolean }[] = [
    { id: 'actions', label: 'Actions', show: true },
    { id: 'stats', label: 'Stats', show: p.stats !== undefined },
    {
      id: 'combat',
      label: p.combat && p.combat.flags.length > 0 ? `Combat (${p.combat.flags.length} flags)` : 'Combat',
      show: p.combat !== undefined,
    },
    { id: 'reports', label: `Reports (${(p.reports ?? []).length})`, show: p.reports !== undefined },
    { id: 'inventory', label: 'Inventory', show: p.inventory !== undefined },
    { id: 'history', label: `Punishments (${p.punishments.length})`, show: true },
    { id: 'security', label: 'Security', show: p.security !== undefined },
    { id: 'audit', label: 'Audit trail', show: p.audit !== undefined },
    { id: 'identifiers', label: 'Identifiers', show: p.identifiers !== undefined },
  ];

  const rankedFlags = (p.security ?? []).filter(
    (r) => typeof r.category === 'string' && r.category.startsWith('ranked_'),
  );

  return (
    <div className={styles.page}>
      <button type="button" className={`btn btn-sm btn-ghost ${styles.back}`} onClick={onBack}>
        <Icon name="chevronLeft" size={14} /> Players
      </button>

      <section className={styles.hero}>
        <div className={styles.heroAvatar}>
          {p.avatar ? <img src={p.avatar} alt="" /> : (p.name.trim()[0] ?? '?').toUpperCase()}
        </div>
        <div className={styles.heroMain}>
          <div className={styles.heroName}>
            {p.name}
            {isSelf && <Badge tone="accent">You</Badge>}
          </div>
          <div className={styles.heroTags}>
            {p.online ? (
              <Badge tone="success">Online · server {p.src}</Badge>
            ) : (
              <Badge>Offline · {fmtAgo(p.lastSeenAt)}</Badge>
            )}
            <RankBadge name={p.rank} />
            {jailed && <Badge tone="warning">Jailed</Badge>}
            {p.frozen && <Badge tone="warning">Frozen</Badge>}
            {rankedFlags.length > 0 && <Badge tone="danger">Ranked flagged</Badge>}
          </div>
        </div>
        <div className={styles.heroFacts}>
          <div>
            <span className="eyebrow">Permanent</span>
            <strong className="mono">#{p.accountId}</strong>
          </div>
          <div>
            <span className="eyebrow">Display</span>
            <strong className="mono">{p.displayId ?? 'default'}</strong>
          </div>
          <div>
            <span className="eyebrow">Playtime</span>
            <strong>{fmtDuration(p.playtime)}</strong>
          </div>
          <div>
            <span className="eyebrow">Joined</span>
            <strong>{fmtDate(p.createdAt)}</strong>
          </div>
        </div>
      </section>

      {rankedFlags.length > 0 && (
        <div className={styles.banner}>
          <Icon name="eye" size={15} /> Ranked integrity: {rankedFlags.length} alert{rankedFlags.length > 1 ? 's' : ''}{' '}
          ({Array.from(new Set(rankedFlags.map((r) => RANKED_LABEL[r.category] ?? r.category))).join(', ')}) · last{' '}
          {fmtDate(rankedFlags[0].created_at)}
        </div>
      )}

      {jailed && p.jail && (
        <div className={styles.banner}>
          <Icon name="lock" size={15} /> Jailed: {fmtDuration(p.jail.remaining)} left · {p.jail.reason}
        </div>
      )}

      <div className={styles.tabs}>
        {tabs
          .filter((t) => t.show)
          .map((t) => (
            <button
              key={t.id}
              type="button"
              className={`${styles.tab} ${tab === t.id ? styles.tabActive : ''}`}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
      </div>

      {tab === 'actions' && (
        <div className={styles.actionGrid}>
          {p.online && (
            <Card title="Movement" icon="pin">
              <div className={styles.buttons}>
                {ctx.can('player.teleport') && !isSelf && (
                  <button type="button" className="btn" onClick={() => act('goto', {}, 'Go to')}>
                    <Icon name="send" size={14} /> Go to
                  </button>
                )}
                {ctx.can('player.bring') && !isSelf && (
                  <button type="button" className="btn" onClick={() => act('bring', {}, 'Bring')}>
                    <Icon name="hand" size={14} /> Bring
                  </button>
                )}
                {ctx.can('player.freeze') && (
                  <button
                    type="button"
                    className={`btn ${p.frozen ? 'btn-primary' : ''}`}
                    onClick={() => act('freeze', { frozen: !p.frozen }, p.frozen ? 'Unfreeze' : 'Freeze')}
                  >
                    <Icon name="snow" size={14} /> {p.frozen ? 'Unfreeze' : 'Freeze'}
                  </button>
                )}
                {ctx.can('player.spectate') && !isSelf && (
                  <button type="button" className="btn" onClick={() => act('spectate', {}, 'Spectate')}>
                    <Icon name="eye" size={14} /> Spectate
                  </button>
                )}
              </div>
            </Card>
          )}
          {p.online && (
            <Card title="Health" icon="heart">
              <div className={styles.buttons}>
                {ctx.can('player.heal') && (
                  <button type="button" className="btn" onClick={() => act('heal', {}, 'Heal')}>
                    <Icon name="heart" size={14} /> Heal
                  </button>
                )}
                {ctx.can('player.revive') && (
                  <button type="button" className="btn" onClick={() => act('revive', {}, 'Revive')}>
                    <Icon name="refresh" size={14} /> Revive
                  </button>
                )}
                {ctx.can('player.appearance') && (
                  <button type="button" className="btn" onClick={() => act('openAppearance', {}, 'Appearance editor')}>
                    <Icon name="shirt" size={14} /> Appearance
                  </button>
                )}
              </div>
            </Card>
          )}

          <Card title="Discipline" icon="shield" className={styles.wide}>
            <input
              className="input"
              placeholder="Reason (required for punishments)"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <div className={styles.chipRow}>
              {DURATIONS.map((d) => (
                <button
                  key={d}
                  type="button"
                  className={`${styles.chip} ${duration === d ? styles.chipActive : ''}`}
                  onClick={() => setDuration(d)}
                >
                  {d}
                </button>
              ))}
              <input
                className={`input ${styles.durationInput}`}
                placeholder="custom"
                value={DURATIONS.includes(duration) ? '' : duration}
                onChange={(e) => setDuration(e.target.value)}
              />
            </div>
            <div className={styles.buttons}>
              {ctx.can('player.warn') && (
                <button
                  type="button"
                  className="btn"
                  onClick={() => needReason('Warn') && act('warn', { reason }, 'Warn')}
                >
                  <Icon name="alert" size={14} /> Warn
                </button>
              )}
              {ctx.can('player.kick') && p.online && (
                <button
                  type="button"
                  className="btn"
                  onClick={() =>
                    needReason('Kick') && act('kick', { reason }, 'Kick', { title: `Kick ${p.name}?`, danger: true })
                  }
                >
                  <Icon name="logout" size={14} /> Kick
                </button>
              )}
              {ctx.can('player.jail') && !jailed && duration !== 'perm' && (
                <button
                  type="button"
                  className="btn"
                  onClick={() =>
                    needReason('Jail') &&
                    act('jail', { reason, duration }, 'Jail', {
                      title: `Jail ${p.name} for ${duration}?`,
                      message: isSelf ? 'You are jailing yourself.' : undefined,
                    })
                  }
                >
                  <Icon name="lock" size={14} /> Jail {duration}
                </button>
              )}
              {ctx.can('player.jail') && jailed && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => needReason('Unjail') && act('unjail', { reason }, 'Unjail')}
                >
                  <Icon name="unlock" size={14} /> Release
                </button>
              )}
              {ctx.can(duration === 'perm' ? 'player.ban.permanent' : 'player.ban') && !isSelf && (
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() =>
                    needReason('Ban') &&
                    act('ban', { reason, duration }, 'Ban', {
                      title: `Ban ${p.name} (${duration})?`,
                      message: 'The player will be disconnected immediately.',
                      danger: true,
                    })
                  }
                >
                  <Icon name="ban" size={14} /> Ban {duration}
                </button>
              )}
            </div>
          </Card>

          {ctx.can('identity.display.set') && (
            <Card title="Display ID" icon="idCard">
              <div className={styles.inline}>
                <input
                  className="input"
                  type="number"
                  placeholder={p.displayId != null ? String(p.displayId) : 'e.g. 1 or -1'}
                  value={displayId}
                  onChange={(e) => setDisplayId(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    const n = Number.parseInt(displayId, 10);
                    if (!Number.isInteger(n)) {
                      ctx.toast('Enter a whole number', 'error');
                      return;
                    }
                    act('setDisplayId', { value: n }, 'Set display ID');
                  }}
                >
                  Set
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={p.displayId == null}
                  onClick={() => act('setDisplayId', { reset: true }, 'Reset display ID')}
                >
                  Reset
                </button>
              </div>
            </Card>
          )}

          {ctx.can('identity.display.set') && p.nameStyle !== undefined && (
            <NameStyleCard key={JSON.stringify(p.nameStyle)} p={p} act={act} />
          )}

          {ctx.can('player.appearance') && (
            <Card title="Appearance" icon="shirt">
              <button
                type="button"
                className="btn btn-danger"
                onClick={() =>
                  act('resetAppearance', {}, 'Reset appearance', {
                    title: 'Reset appearance?',
                    message: 'The player will be forced to create a new look.',
                    danger: true,
                  })
                }
              >
                <Icon name="reset" size={14} /> Reset appearance
              </button>
            </Card>
          )}
        </div>
      )}

      {tab === 'stats' && p.stats && (
        <div className={styles.actionGrid}>
          {BOARDS.map((board) => {
            const values = p.stats?.[board.id];
            return (
              <Card
                key={board.id}
                title={board.id === 'ranked' && values?.tier ? `${board.label} · ${values.tier}` : board.label}
                icon={board.id === 'ranked' ? 'crown' : 'target'}
              >
                {!values ? (
                  <Empty text={board.id === 'ranked' ? 'No ranked profile yet' : 'No Warfront stats yet'} />
                ) : (
                  <div className={styles.statGrid}>
                    {board.fields.map((f) => (
                      <button
                        key={f.key}
                        type="button"
                        className={`${styles.statCell} ${statBoard === board.id && statField === f.key ? styles.statCellOn : ''}`}
                        disabled={!ctx.can('stats.manage')}
                        onClick={() => {
                          setStatBoard(board.id);
                          setStatField(f.key);
                        }}
                      >
                        <span>{f.label}</span>
                        <b>{Number(values[f.key] ?? 0).toLocaleString()}</b>
                      </button>
                    ))}
                  </div>
                )}
              </Card>
            );
          })}
          {ctx.can('stats.manage') && (
            <Card title="Adjust points" icon="edit">
              <div className={styles.listMeta}>
                Editing <b>{BOARDS.find((b) => b.id === statBoard)?.label}</b> ·{' '}
                <b>
                  {BOARDS.find((b) => b.id === statBoard)?.fields.find((f) => f.key === statField)?.label ?? statField}
                </b>
                . Pick another value above to change it.
              </div>
              <div className={styles.inline}>
                <div className={styles.segmented}>
                  <button
                    type="button"
                    className={`${styles.segment} ${statMode === 'add' ? styles.segmentActive : ''}`}
                    onClick={() => setStatMode('add')}
                  >
                    Add / remove
                  </button>
                  <button
                    type="button"
                    className={`${styles.segment} ${statMode === 'set' ? styles.segmentActive : ''}`}
                    onClick={() => setStatMode('set')}
                  >
                    Set exact
                  </button>
                </div>
                <input
                  className="input"
                  type="number"
                  placeholder={statMode === 'add' ? 'e.g. 50 or -25' : 'e.g. 1500'}
                  value={statAmount}
                  onChange={(e) => setStatAmount(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={async () => {
                    const n = Number.parseInt(statAmount, 10);
                    if (!Number.isInteger(n) || (statMode === 'add' && n === 0) || Math.abs(n) > 1000000) {
                      ctx.toast('Enter a whole number', 'error');
                      return;
                    }
                    const board = BOARDS.find((b) => b.id === statBoard);
                    const field = board?.fields.find((f) => f.key === statField)?.label ?? statField;
                    await act(
                      'setStats',
                      { board: statBoard, field: statField, mode: statMode, amount: n },
                      'Update stats',
                      {
                        title:
                          statMode === 'add'
                            ? `${n > 0 ? 'Add' : 'Remove'} ${Math.abs(n)} ${field}?`
                            : `Set ${field} to ${n}?`,
                        message: `${p.name} · ${board?.label}. This is logged with your name.`,
                      },
                    );
                    setStatAmount('');
                  }}
                >
                  <Icon name="check" size={14} /> Apply
                </button>
              </div>
              <div className={styles.chipRow}>
                {(statMode === 'add' ? [-100, -25, 25, 50, 100, 250] : [0, 1000, 1500, 2000, 2500]).map((v) => (
                  <button key={v} type="button" className={styles.chip} onClick={() => setStatAmount(String(v))}>
                    {statMode === 'add' && v > 0 ? `+${v}` : v}
                  </button>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}

      {tab === 'combat' &&
        (!p.combat ? (
          <Empty text="Combat tracking is not running" />
        ) : (
          <div className={styles.actionGrid}>
            {p.combat.flags.length > 0 && (
              <div className={styles.flagBanner}>
                <Icon name="alert" size={15} />
                <div>
                  {p.combat.flags.map((f) => (
                    <span key={f.key}>
                      {FLAG_LABELS[f.key] ?? f.key} <b>{f.key === 'kd' ? f.value.toFixed(1) : pct(f.value)}</b> (limit{' '}
                      {f.key === 'kd' ? f.limit : pct(f.limit)})
                    </span>
                  ))}
                </div>
              </div>
            )}
            <Card title="Combat profile" icon="target">
              <div className={styles.statGrid}>
                {[
                  {
                    label: 'Headshot kills',
                    value: pct(p.combat.rates.headKill),
                    server: pct(p.combat.server.headKill),
                    hot: p.combat.flags.some((f) => f.key === 'headKill'),
                  },
                  {
                    label: 'Headshot hits',
                    value: pct(p.combat.rates.headHit),
                    server: pct(p.combat.server.headHit),
                    hot: p.combat.flags.some((f) => f.key === 'headHit'),
                  },
                  {
                    label: `Kills over ${p.combat.longKillDistance}m`,
                    value: pct(p.combat.rates.longKill),
                    server: pct(p.combat.server.longKill),
                    hot: p.combat.flags.some((f) => f.key === 'longKill'),
                  },
                  {
                    label: 'Avg kill distance',
                    value: `${p.combat.rates.avgDistance.toFixed(1)}m`,
                    server: `${p.combat.server.avgDistance.toFixed(1)}m`,
                    hot: false,
                  },
                  {
                    label: 'Player K/D',
                    value: p.combat.rates.kd.toFixed(2),
                    server: '1.00',
                    hot: p.combat.flags.some((f) => f.key === 'kd'),
                  },
                  {
                    label: 'Hits / kills / deaths',
                    value: `${p.combat.totals.hits ?? 0} / ${p.combat.totals.kills ?? 0} / ${p.combat.totals.deaths ?? 0}`,
                    server: '',
                    hot: false,
                  },
                ].map((m) => (
                  <div key={m.label} className={`${styles.statCell} ${m.hot ? styles.statHot : ''}`}>
                    <span>{m.label}</span>
                    <b>{m.value}</b>
                    {m.server && <small>server {m.server}</small>}
                  </div>
                ))}
              </div>
            </Card>
            <Card title="Recent kills and deaths" icon="skull">
              {p.combat.recent.length === 0 ? (
                <Empty text="No recorded kills yet" />
              ) : (
                <div className={styles.list}>
                  {p.combat.recent.map((k) => {
                    const attacker = k.attacker_account === p.accountId;
                    const long = p.combat ? Number(k.distance) >= p.combat.longKillDistance : false;
                    return (
                      <div key={k.id}>
                        <div className={styles.listRow} onClick={() => setKillOpen(killOpen === k.id ? null : k.id)}>
                          <div className={styles.listMain}>
                            <div className={styles.listTitle}>
                              <Badge tone={attacker ? 'accent' : 'muted'}>{attacker ? 'Kill' : 'Death'}</Badge>
                              <strong>
                                {attacker ? (k.victim_name ?? 'Unknown') : (k.attacker_name ?? 'Unknown')}
                              </strong>
                              {Number(k.headshot) === 1 && <Badge tone="danger">Head</Badge>}
                              {long && <Badge tone="warning">Long</Badge>}
                            </div>
                            <div className={styles.listMeta}>
                              {Number(k.distance).toFixed(1)} m · {k.weaponName ?? `weapon ${k.weapon}`} ·{' '}
                              {fmtAgo(k.at)}
                            </div>
                          </div>
                          <Icon name={killOpen === k.id ? 'arrowUp' : 'arrowDown'} size={14} />
                        </div>
                        {killOpen === k.id && (
                          <div className={styles.killDetail}>
                            <KillMap kill={k} accountId={p.accountId} />
                            <div className={styles.facts}>
                              <div>
                                <span>Attacker</span>
                                <b>{k.attacker_name ?? k.attacker_account}</b>
                              </div>
                              <div>
                                <span>Victim</span>
                                <b>{k.victim_name ?? 'Unknown'}</b>
                              </div>
                              <div>
                                <span>Height difference</span>
                                <b>{(Number(k.attacker_z) - Number(k.victim_z)).toFixed(1)} m</b>
                              </div>
                              <div>
                                <span>Attacker at</span>
                                <b className="mono">
                                  {Number(k.attacker_x).toFixed(0)}, {Number(k.attacker_y).toFixed(0)}
                                </b>
                              </div>
                              <div>
                                <span>Victim at</span>
                                <b className="mono">
                                  {Number(k.victim_x).toFixed(0)}, {Number(k.victim_y).toFixed(0)}
                                </b>
                              </div>
                              <div>
                                <span>Time</span>
                                <b>{fmtDate(k.at)}</b>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          </div>
        ))}

      {tab === 'reports' && (
        <div className={styles.list}>
          {(p.reports ?? []).length === 0 && <Empty text="No reports by or about this player" />}
          {(p.reports ?? []).map((r) => (
            <div key={r.id} className={styles.listRow}>
              <div className={styles.listMain}>
                <div className={styles.listTitle}>
                  <Badge tone={r.target_account === p.accountId ? 'danger' : 'muted'}>
                    {r.target_account === p.accountId ? 'Reported' : 'Filed'}
                  </Badge>
                  <span className="mono">#{r.id}</span>
                  <Badge>{r.status}</Badge>
                  <strong>{r.category}</strong>
                </div>
                <div className={styles.listSub}>{r.message}</div>
                <div className={styles.listMeta}>
                  by {r.reporter_name} · {fmtAgo(r.created_at)}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'inventory' && (
        <Card
          title={
            p.inventory
              ? `Inventory · ${(p.inventory.weight / 1000).toFixed(1)} / ${(p.inventory.maxWeight / 1000).toFixed(1)}kg`
              : 'Inventory'
          }
          icon="briefcase"
          action={
            p.inventory && ctx.can('inventory.manage') ? (
              <button
                type="button"
                className="btn btn-sm btn-danger"
                onClick={() =>
                  act('clearInventory', {}, 'Clear inventory', {
                    title: `Clear ${p.name}'s inventory?`,
                    message: 'All items will be removed permanently.',
                    danger: true,
                  })
                }
              >
                <Icon name="trash" size={13} /> Clear
              </button>
            ) : undefined
          }
        >
          {!p.inventory ? (
            <Empty text={p.online ? 'Inventory unavailable' : 'Player must be online to manage inventory'} />
          ) : (
            <>
              <div className={styles.invGrid}>
                {Array.from({ length: p.inventory.slots }, (_, i) => {
                  const item = p.inventory ? p.inventory.items.find((x) => x.slot === i + 1) : undefined;
                  const def = item ? ctx.items.find((x) => x.name === item.name) : undefined;
                  return (
                    <button
                      key={i}
                      type="button"
                      className={`${styles.invSlot} ${item ? styles.invFilled : ''}`}
                      title={item ? `${def?.label ?? item.name} x${item.count}` : ''}
                      disabled={!item || !ctx.can('inventory.manage')}
                      onClick={async () => {
                        if (!item) return;
                        const value = await ctx.ask({
                          title: `Remove ${def?.label ?? item.name}`,
                          message: `Slot ${item.slot} holds ${item.count}. How many to remove?`,
                          input: String(item.count),
                          confirmLabel: 'Remove',
                        });
                        if (typeof value !== 'string') return;
                        const n = Number.parseInt(value, 10);
                        if (!Number.isInteger(n) || n < 1) return;
                        act('removeItem', { slot: item.slot, count: Math.min(n, item.count) }, 'Remove item');
                      }}
                    >
                      <span className={styles.invIndex}>{i + 1}</span>
                      {item && (
                        <>
                          <img
                            src={`${ctx.imagePath}${def?.image ?? `${item.name}.png`}`}
                            alt=""
                            onError={(e) => {
                              (e.target as HTMLImageElement).style.visibility = 'hidden';
                            }}
                          />
                          {item.count > 1 && <span className={styles.invCount}>{item.count}x</span>}
                          <span className={styles.invLabel}>{def?.label ?? item.name}</span>
                        </>
                      )}
                    </button>
                  );
                })}
              </div>
              {ctx.can('inventory.give') && ctx.items.length > 0 && (
                <div className={styles.inline}>
                  <select className="input" value={giveItem} onChange={(e) => setGiveItem(e.target.value)}>
                    {ctx.items.map((i) => (
                      <option key={i.name} value={i.name}>
                        {i.label}
                      </option>
                    ))}
                  </select>
                  <input
                    className={`input ${styles.countInput}`}
                    type="number"
                    min={1}
                    value={giveCount}
                    onChange={(e) => setGiveCount(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() =>
                      act(
                        'giveItem',
                        { item: giveItem, count: Math.max(1, Number.parseInt(giveCount, 10) || 1) },
                        'Give item',
                      )
                    }
                  >
                    <Icon name="plus" size={14} /> Give
                  </button>
                </div>
              )}
            </>
          )}
        </Card>
      )}

      {tab === 'history' && (
        <div className={styles.list}>
          {p.punishments.length === 0 && <Empty text="Clean record" />}
          {p.punishments.map((r) => (
            <div key={r.id} className={styles.listRow}>
              <div className={styles.listMain}>
                <div className={styles.listTitle}>
                  <Badge tone={r.type === 'ban' ? 'danger' : r.type === 'jail' ? 'warning' : 'muted'}>{r.type}</Badge>
                  <span className="mono">#{r.id}</span>
                  {r.revoked_at ? (
                    <Badge>Revoked</Badge>
                  ) : r.completed_at ? (
                    <Badge>Completed</Badge>
                  ) : r.active ? (
                    <Badge tone="danger">Active</Badge>
                  ) : (
                    <Badge>Expired</Badge>
                  )}
                </div>
                <div className={styles.listSub}>{r.reason}</div>
                <div className={styles.listMeta}>
                  {r.actor_name} · {fmtDate(r.created_at)}
                  {(r.type === 'ban' || r.type === 'jail' || r.type === 'mute') &&
                    ` · ${fmtDuration(r.duration_seconds)}`}
                  {r.revoked_by_name && ` · revoked by ${r.revoked_by_name}`}
                </div>
              </div>
              {REVOKE[r.type] && ctx.can(REVOKE[r.type]) && !r.revoked_at && Boolean(r.active) && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={async () => {
                    const why = await ctx.ask({ title: `Revoke #${r.id}?`, input: 'Reason', confirmLabel: 'Revoke' });
                    if (typeof why === 'string') act('revoke', { punishmentId: r.id, reason: why }, 'Revoke');
                  }}
                >
                  Revoke
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === 'security' && (
        <div className={styles.list}>
          {(p.security ?? []).length === 0 && <Empty text="No security events" />}
          {(p.security ?? []).map((r, i) => (
            <div key={i} className={styles.listRow}>
              <div className={styles.listMain}>
                <div className={styles.listTitle}>
                  <Badge tone={r.severity >= 3 ? 'danger' : 'warning'}>S{r.severity}</Badge>
                  <strong>{r.category}</strong>
                </div>
                {r.details && <div className={styles.listSub}>{prettyDetails(r.details)}</div>}
                <div className={styles.listMeta}>{fmtDate(r.created_at)}</div>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'audit' && (
        <div className={styles.feed}>
          {(p.audit ?? []).length === 0 && <Empty text="No entries" />}
          {(p.audit ?? []).map((r, i) => (
            <div key={i} className={styles.feedRow}>
              <span className={styles.feedDot} />
              <div className={styles.feedMain}>
                <div>
                  <strong>{r.actor_name}</strong> <Badge tone="accent">{r.action}</Badge>
                </div>
                {r.details && <div className={styles.feedDetails}>{prettyDetails(r.details)}</div>}
              </div>
              <span className={styles.feedTime}>{fmtAgo(r.created_at)}</span>
            </div>
          ))}
        </div>
      )}

      {tab === 'identifiers' && (
        <div className={styles.list}>
          {(p.identifiers ?? []).length === 0 && <Empty text="No identifiers" />}
          {(p.identifiers ?? []).map((r) => (
            <div key={r.identifier} className={styles.listRow}>
              <div className={styles.listMain}>
                <div className={`mono ${styles.identifier}`}>{r.identifier}</div>
                <div className={styles.listMeta}>Last seen {fmtDate(r.last_seen_at)}</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
