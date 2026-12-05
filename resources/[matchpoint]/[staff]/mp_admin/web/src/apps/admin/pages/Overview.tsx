import { useEffect, useState } from 'react';
import { Icon, type IconName } from '../../../components/Icon';
import { Spinner } from '../../../components/Controls';
import { Count, Gauge } from '../../../components/Gauge';
import { api, Badge, Card, Empty, fmtAgo, prettyDetails, RankBadge, useAdmin } from '../shared';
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

function Stat({
  icon,
  label,
  value,
  tone,
  sub,
}: {
  icon: IconName;
  label: string;
  value: string | number;
  tone?: string;
  sub?: string;
}) {
  return (
    <div className={`${styles.stat} ${tone ? styles[`stat_${tone}`] : ''}`}>
      <span className={styles.statIcon}>
        <Icon name={icon} size={18} />
      </span>
      <div>
        <div className={styles.statValue}>{value}</div>
        <div className={styles.statLabel}>{label}</div>
        {sub && <div className={styles.statSub}>{sub}</div>}
      </div>
    </div>
  );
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

  return (
    <div className={styles.page}>
      <header className={styles.pageHead}>
        <div>
          <div className="eyebrow">Live overview</div>
          <h1 className={styles.pageTitle}>Dashboard</h1>
        </div>
        <button type="button" className="btn btn-sm" onClick={load}>
          <Icon name="refresh" size={14} /> Refresh
        </button>
      </header>

      <div className={styles.overviewTop}>
        <div className={styles.liveCard}>
          <Gauge value={data.online} max={data.maxPlayers} size={176}>
            <strong>
              <Count value={data.online} />
            </strong>
            <small>of {data.maxPlayers} online</small>
          </Gauge>
        </div>
        <div className={styles.stats}>
          <Stat icon="shield" label="Staff online" value={data.staffOnline} />
          <Stat icon="ban" label="Active bans" value={data.activeBans} tone="danger" />
          <Stat icon="lock" label="Active jails" value={data.activeJails} tone="warning" />
          <Stat icon="alert" label="Punishments (24h)" value={data.punishments24h} />
          <Stat
            icon="eye"
            label="Security events (24h)"
            value={data.security24h}
            tone={data.security24h > 0 ? 'danger' : undefined}
          />
          <Stat icon="clock" label="Uptime" value={uptime(data.uptime)} />
        </div>
      </div>

      <div className={styles.columns}>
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
                      <button
                        type="button"
                        className={styles.link}
                        onClick={() => ctx.openPlayer(row.target_account_id!)}
                      >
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

        <div className={styles.side}>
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
        </div>
      </div>
    </div>
  );
}
