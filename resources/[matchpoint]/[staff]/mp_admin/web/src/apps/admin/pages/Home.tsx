import { useEffect, useRef, useState } from 'react';
import { BrandMark } from '../../../components/BrandMark';
import { Spinner } from '../../../components/Controls';
import { Icon, type IconName } from '../../../components/Icon';
import { playSound } from '../../../core/audio';
import { api, Empty, fmtAgo, prettyDetails, RankBadge, useAdmin } from '../shared';
import type { Prompt } from '../menu/PromptDialog';
import s from '../shell.module.css';

interface Dashboard {
  online: number;
  maxPlayers: number;
  staffOnline: number;
  activeBans: number;
  activeJails: number;
  punishments24h: number;
  security24h: number;
  accounts: number;
  uptime: number;
  recentAudit: {
    id: number;
    created_at: unknown;
    actor_name: string;
    action: string;
    target_account_id: number | null;
    details: string | null;
  }[];
  recentSecurity: {
    id: number;
    created_at: unknown;
    account_id: number | null;
    player_name: string | null;
    category: string;
    severity: number;
  }[];
  staff: { src: number; accountId: number; name: string; rank: string; label: string }[];
}

interface Quick {
  title: string;
  text: string;
  icon: IconName;
  permission?: string;
  run: () => void;
}

function Count({ value }: { value: number }) {
  const [shown, setShown] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    const start = performance.now();
    const base = from.current;
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.max(0, Math.min(1, (now - start) / 700));
      const v = Math.round(base + (value - base) * (1 - Math.pow(1 - t, 3)));
      setShown(v);
      from.current = v;
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <>{shown}</>;
}

const uptime = (seconds: number) => `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`;

const ACTION_ICON: [RegExp, IconName, 'good' | 'bad' | 'plain'][] = [
  [/unban|unjail|unmute|revive|heal/i, 'check', 'good'],
  [/ban/i, 'ban', 'bad'],
  [/kick/i, 'logout', 'bad'],
  [/warn/i, 'alert', 'bad'],
  [/jail|mute|freeze/i, 'lock', 'bad'],
  [/report/i, 'megaphone', 'bad'],
  [/teleport|bring|goto/i, 'pin', 'plain'],
  [/item|give|inventory/i, 'box', 'plain'],
  [/rank|role|permission/i, 'crown', 'plain'],
];

function actionLook(action: string): { icon: IconName; tone: 'good' | 'bad' | 'plain' } {
  const found = ACTION_ICON.find(([pattern]) => pattern.test(action));
  return found ? { icon: found[1], tone: found[2] } : { icon: 'settings', tone: 'plain' };
}

export function Home({
  reportCount,
  go,
  prompt,
}: {
  reportCount: number;
  go: (view: 'online' | 'quick' | 'reports' | 'logs' | 'map') => void;
  prompt: (value: Prompt) => void;
}) {
  const ctx = useAdmin();
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      const result = await api<Dashboard>('dashboard');
      if (!alive) return;
      if (result.ok && result.data) {
        setData(result.data);
        setError(null);
      } else setError(result.error ?? 'Could not load dashboard');
    };
    load();
    const timer = window.setInterval(load, 10000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, []);

  const send = async (action: string, body: Record<string, unknown>) => {
    if (busy.current) return;
    busy.current = true;
    const result = await api<{ message?: string }>(action, body);
    busy.current = false;
    ctx.toast(
      result.ok ? (result.data?.message ?? 'Done') : (result.error ?? 'An unknown error occurred.'),
      result.ok ? 'success' : 'error',
    );
  };

  const quick: Quick[] = [
    {
      title: 'Manage Players',
      text: 'Kick, ban, warn or jail an online player',
      icon: 'user',
      run: () => go('online'),
    },
    {
      title: 'Reports',
      text: reportCount > 0 ? `${reportCount} waiting for staff` : 'No reports waiting',
      icon: 'megaphone',
      permission: 'report.view',
      run: () => go('reports'),
    },
    {
      title: 'Live Map',
      text: 'See where every player is right now',
      icon: 'map',
      run: () => go('map'),
    },
    {
      title: 'Announcement',
      text: 'Send a message to all online players',
      icon: 'send',
      permission: 'server.announce',
      run: () =>
        prompt({
          title: 'Send Announcement',
          description: 'Send an announcement to all online players.',
          placeholder: 'Your announcement...',
          maxLength: 500,
          onSubmit: (text) => send('menu', { action: 'announce', text }),
        }),
    },
    {
      title: 'Heal Everyone',
      text: 'Heal and revive all players outside matches',
      icon: 'heart',
      permission: 'player.heal',
      run: () => send('menu', { action: 'healAll' }),
    },
    {
      title: 'Teleport',
      text: 'Go to the waypoint set on your map',
      icon: 'pin',
      permission: 'player.teleport',
      run: () => send('tool', { name: 'waypoint' }),
    },
    {
      title: 'More Actions',
      text: 'Modes, vehicles and world tools',
      icon: 'bolt',
      run: () => go('quick'),
    },
  ];

  const runQuick = (item: Quick) => {
    if (item.permission && !ctx.can(item.permission)) {
      playSound('error');
      ctx.toast('You do not have this permission.', 'error');
      return;
    }
    playSound('select');
    item.run();
  };

  const load = data ? Math.min(100, Math.round((data.online / Math.max(1, data.maxPlayers)) * 100)) : 0;

  return (
    <div className={s.home}>
      <section className={s.hero}>
        <div>
          <h1>Welcome to Admin Panel</h1>
          <p>Manage your server, players, and actions in one place.</p>
        </div>
        <BrandMark className={s.heroLogo} />
        <span className={`${s.status} ${error ? s.statusOff : ''}`}>
          <i />
          {error ? 'No connection' : 'Server Online'}
        </span>
      </section>

      {!data && !error && (
        <div className={s.wait}>
          <Spinner label="Loading dashboard" />
        </div>
      )}
      {!data && error && <Empty text={error} />}

      {data && (
        <>
          <section className={s.stats}>
            <div className={s.stat}>
              <span className={s.statIcon}>
                <Icon name="users" size={26} />
              </span>
              <div>
                <small>Players Online</small>
                <strong>
                  <Count value={data.online} /> <em>/ {data.maxPlayers}</em>
                </strong>
                <span className={s.meter}>
                  <i style={{ width: `${load}%` }} />
                </span>
              </div>
            </div>
            <div className={s.stat}>
              <span className={s.statIcon}>
                <Icon name="clock" size={26} />
              </span>
              <div>
                <small>Uptime</small>
                <strong>{uptime(data.uptime)}</strong>
              </div>
            </div>
            <div className={s.stat}>
              <span className={s.statIcon}>
                <Icon name="shield" size={26} />
              </span>
              <div>
                <small>Staff Online</small>
                <strong>
                  <Count value={data.staffOnline} />
                </strong>
              </div>
            </div>
            <div className={s.stat}>
              <span className={s.statIcon}>
                <Icon name="ban" size={26} />
              </span>
              <div>
                <small>Active Bans</small>
                <strong>
                  <Count value={data.activeBans} />
                </strong>
              </div>
            </div>
          </section>

          <section className={s.minis}>
            <span>
              Active jails <b>{data.activeJails}</b>
            </span>
            <span>
              Punishments 24h <b>{data.punishments24h}</b>
            </span>
            <span>
              Security 24h <b>{data.security24h}</b>
            </span>
            <span>
              Accounts <b>{data.accounts}</b>
            </span>
          </section>

          <h2 className={s.title}>Quick Actions</h2>
          <section className={s.quick}>
            {quick.map((item) => (
              <button
                key={item.title}
                type="button"
                className={`${s.quickCard} ${item.permission && !ctx.can(item.permission) ? s.quickLocked : ''}`}
                onClick={() => runQuick(item)}
              >
                <Icon name={item.icon} size={28} />
                <div>
                  <strong>{item.title}</strong>
                  <small>{item.text}</small>
                </div>
                <span>
                  <Icon name="chevronRight" size={20} />
                </span>
              </button>
            ))}
          </section>

          <div className={s.titleRow}>
            <h2 className={s.title}>Recent Activity</h2>
            {ctx.can('admin.viewLogs') && (
              <button type="button" onClick={() => go('logs')}>
                View All Logs
              </button>
            )}
          </div>
          <section className={s.feed}>
            {data.recentAudit.length === 0 && <div className={s.feedEmpty}>No activity yet</div>}
            {data.recentAudit.map((row) => {
              const look = actionLook(row.action);
              return (
                <div key={row.id} className={s.feedRow}>
                  <span className={`${s.feedIcon} ${look.tone === 'good' ? s.good : look.tone === 'bad' ? s.bad : ''}`}>
                    <Icon name={look.icon} size={20} />
                  </span>
                  <strong>{row.action}</strong>
                  <p>
                    <b>{row.actor_name}</b>
                    {row.target_account_id && (
                      <button type="button" onClick={() => ctx.openPlayer(row.target_account_id!)}>
                        #{row.target_account_id}
                      </button>
                    )}
                    {row.details && <span>{prettyDetails(row.details)}</span>}
                  </p>
                  <time>{fmtAgo(row.created_at)}</time>
                </div>
              );
            })}
          </section>

          <section className={s.pair}>
            <div>
              <h2 className={s.title}>Staff Online</h2>
              <div className={s.feed}>
                {data.staff.length === 0 && <div className={s.feedEmpty}>No staff online</div>}
                {data.staff.map((member) => (
                  <button
                    key={member.src}
                    type="button"
                    className={s.listRow}
                    onClick={() => ctx.openPlayer(member.accountId)}
                  >
                    <em>{member.label}</em>
                    <strong>{member.name}</strong>
                    <RankBadge name={member.rank} />
                  </button>
                ))}
              </div>
            </div>
            <div>
              <h2 className={s.title}>Security</h2>
              <div className={s.feed}>
                {data.recentSecurity.length === 0 && <div className={s.feedEmpty}>No security events</div>}
                {data.recentSecurity.map((row) => (
                  <button
                    key={row.id}
                    type="button"
                    className={s.listRow}
                    onClick={() => row.account_id && ctx.openPlayer(row.account_id)}
                  >
                    <em className={row.severity >= 3 ? s.bad : ''}>S{row.severity}</em>
                    <strong>{row.category}</strong>
                    <time>
                      {row.player_name ?? '?'} · {fmtAgo(row.created_at)}
                    </time>
                  </button>
                ))}
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
