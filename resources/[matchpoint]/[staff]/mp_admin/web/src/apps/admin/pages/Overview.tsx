import { useEffect, useState } from 'react';
import { Spinner } from '../../../components/Controls';
import { Count, Gauge } from '../../../components/Gauge';
import { api, Badge, Card, Empty, fmtAgo, prettyDetails, RankBadge, useAdmin } from '../shared';
import { Orbit, type OrbitNode } from '../menu/Orbit';
import styles from '../admin.module.css';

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

const uptime = (s: number) => `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;

export function Overview() {
  const ctx = useAdmin();
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    const result = await api<Dashboard>('dashboard');
    if (result.ok && result.data) setData(result.data);
    else setError(result.error ?? 'Could not load dashboard');
  };

  useEffect(() => {
    load();
    const timer = window.setInterval(load, 10000);
    return () => window.clearInterval(timer);
  }, []);

  if (error) return <Empty text={error} />;
  if (!data)
    return (
      <div className={styles.center}>
        <Spinner label="Loading dashboard" />
      </div>
    );

  const activity = (
    <Card title="Recent activity" icon="list" className={styles.grow}>
      {data.recentAudit.length === 0 && <Empty text="No activity yet" />}
      <div className={styles.feed}>
        {data.recentAudit.map((row) => (
          <div key={row.id} className={styles.feedRow}>
            <span className={styles.feedDot} />
            <div className={styles.feedMain}>
              <div>
                <strong>{row.actor_name}</strong> <Badge tone="accent">{row.action}</Badge>
                {row.target_account_id && (
                  <button type="button" className={styles.link} onClick={() => ctx.openPlayer(row.target_account_id!)}>
                    #{row.target_account_id}
                  </button>
                )}
              </div>
              {row.details && <div className={styles.feedDetails}>{prettyDetails(row.details)}</div>}
            </div>
            <span className={styles.feedTime}>{fmtAgo(row.created_at)}</span>
          </div>
        ))}
      </div>
    </Card>
  );
  const staff = (
    <Card title="Staff online" icon="shield">
      {data.staff.length === 0 && <Empty text="No staff online" />}
      {data.staff.map((s) => (
        <button key={s.src} type="button" className={styles.miniRow} onClick={() => ctx.openPlayer(s.accountId)}>
          <span className={styles.idBadge}>{s.label}</span>
          <span className={styles.miniName}>{s.name}</span>
          <RankBadge name={s.rank} />
        </button>
      ))}
    </Card>
  );
  const security = (
    <Card title="Security" icon="eye">
      {data.recentSecurity.length === 0 && <Empty text="No security events" />}
      {data.recentSecurity.map((row) => (
        <button
          key={row.id}
          type="button"
          className={styles.miniRow}
          onClick={() => row.account_id && ctx.openPlayer(row.account_id)}
        >
          <Badge tone={row.severity >= 3 ? 'danger' : 'warning'}>S{row.severity}</Badge>
          <span className={styles.miniName}>{row.category}</span>
          <span className={styles.feedTime}>
            {row.player_name ?? '?'} · {fmtAgo(row.created_at)}
          </span>
        </button>
      ))}
    </Card>
  );
  const live = (
    <>
      <div className={styles.liveCard}>
        <Gauge value={data.online} max={data.maxPlayers} size={176}>
          <strong>
            <Count value={data.online} />
          </strong>
          <small>of {data.maxPlayers} online</small>
        </Gauge>
      </div>
      {activity}
    </>
  );

  const nodes: OrbitNode[] = [
    {
      key: 'players',
      label: 'Players',
      mark: data.online,
      flag: 'live',
      title: `${data.online} of ${data.maxPlayers} online`,
      text: `${data.accounts} accounts registered`,
      detail: () => live,
    },
    {
      key: 'staff',
      label: 'Staff online',
      mark: data.staffOnline,
      text: 'Staff members connected right now',
      detail: () => staff,
    },
    {
      key: 'bans',
      label: 'Active bans',
      mark: data.activeBans,
      flag: data.activeBans > 0 ? 'danger' : undefined,
      text: 'Bans currently in force',
      detail: () => activity,
    },
    {
      key: 'jails',
      label: 'Active jails',
      mark: data.activeJails,
      flag: data.activeJails > 0 ? 'warn' : undefined,
      text: 'Players currently jailed',
      detail: () => activity,
    },
    {
      key: 'punishments',
      label: 'Punishments 24h',
      mark: data.punishments24h,
      text: 'Punishments issued in the last 24 hours',
      detail: () => activity,
    },
    {
      key: 'security',
      label: 'Security 24h',
      mark: data.security24h,
      flag: data.security24h > 0 ? 'danger' : undefined,
      text: 'Security events in the last 24 hours',
      detail: () => security,
    },
    {
      key: 'uptime',
      label: 'Uptime',
      icon: 'clock',
      title: uptime(data.uptime),
      text: 'Time since the server started',
      hint: 'Refresh',
      run: load,
      detail: () => activity,
    },
  ];

  return <Orbit nodes={nodes} wing per={7} />;
}
