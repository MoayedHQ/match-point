import { useEffect, useState } from 'react';
import { Icon } from '../../../components/Icon';
import { Spinner } from '../../../components/Controls';
import { api, Badge, Card, Empty, fmtAgo, fmtDate, runAction, useAdmin } from '../shared';
import styles from '../admin.module.css';

interface Report {
  id: number;
  created_at: unknown;
  reporter_account: number;
  reporter_name: string;
  target_account: number | null;
  target_name: string;
  category: string;
  categoryLabel: string;
  message: string;
  status: 'open' | 'claimed' | 'resolved' | 'rejected';
  claimed_by: number | null;
  claimed_name: string | null;
  claimed_at: unknown;
  closed_name: string | null;
  closed_at: unknown;
  note: string | null;
  reporterSrc: number | null;
  targetSrc: number | null;
}
interface Spot {
  x: number;
  y: number;
  z: number;
  health: number;
  armour: number;
  bucket: number;
  ping: number;
  mode: string;
}
interface Detail extends Report {
  evidence?: {
    chat: { accountId: number; name: string; label: string; kind: string; message: string; at: number }[];
    reporter: Spot | null;
    target: Spot | null;
    distance: number | null;
  } | null;
  targetHistory: { id: number; created_at: unknown; category: string; status: string; reporter_name: string }[];
}
interface StaffRow {
  accountId: number;
  name: string;
  handled: number;
  resolved: number;
  rejected: number;
  response: number | null;
  lastAt: unknown;
}

const FILTERS = [
  { id: 'open', label: 'Open' },
  { id: 'mine', label: 'Mine' },
  { id: 'closed', label: 'Closed' },
  { id: 'all', label: 'All' },
  { id: 'staff', label: 'Staff' },
];

const TONE: Record<string, 'danger' | 'warning' | 'success' | 'muted'> = {
  open: 'danger',
  claimed: 'warning',
  resolved: 'success',
  rejected: 'muted',
};

const seconds = (value: number | null) => {
  if (value === null || value === undefined) return '—';
  const s = Math.round(Number(value));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.round(s / 60)}m`;
  return `${(s / 3600).toFixed(1)}h`;
};

export function Reports() {
  const ctx = useAdmin();
  const [filter, setFilter] = useState('open');
  const [rows, setRows] = useState<Report[] | null>(null);
  const [staff, setStaff] = useState<StaffRow[] | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async (f = filter) => {
    if (f === 'staff') {
      const result = await api<StaffRow[]>('reportStaff');
      setStaff(result.ok ? (result.data ?? []) : []);
      return;
    }
    const result = await api<{ reports: Report[]; open: number }>('reports', { filter: f });
    if (result.ok && result.data) {
      setRows(result.data.reports);
      setError(null);
    } else {
      setRows([]);
      setError(result.error ?? 'Could not load reports');
    }
  };

  const loadDetail = async (id: number) => {
    const result = await api<Detail>('report', { id });
    if (result.ok && result.data) setDetail(result.data);
    else ctx.toast(result.error ?? 'Could not open report', 'error');
  };

  useEffect(() => {
    setRows(null);
    setStaff(null);
    load(filter);
    const timer = window.setInterval(() => load(filter), 8000);
    return () => window.clearInterval(timer);
  }, [filter]);

  useEffect(() => {
    setDetail(null);
    if (openId !== null) loadDetail(openId);
  }, [openId]);

  const act = async (id: number, action: string, label: string) => {
    let note: string | undefined;
    if (action === 'resolve' || action === 'reject') {
      const value = await ctx.ask({
        title: `${label} report #${id}`,
        message:
          action === 'resolve'
            ? 'What action did you take?'
            : 'Why is this report closed without action? The reporter will see this.',
        input: 'Note',
        confirmLabel: label,
      });
      if (typeof value !== 'string' || value.trim().length < 3) {
        if (value !== null && value !== false) ctx.toast('A note of at least 3 characters is required', 'error');
        return;
      }
      note = value.trim();
    }
    const result = await api('reportAction', { id, action, note });
    if (result.ok) ctx.toast(`${label} done`, 'success');
    else ctx.toast(`${label} failed: ${result.error ?? 'unknown error'}`, 'error');
    load();
    if (openId === id) loadDetail(id);
  };

  const mine = (r: Report) => r.claimed_by !== null && r.claimed_by === ctx.self;
  const handle = ctx.can('report.handle');

  return (
    <div className={styles.page}>
      <header className={styles.pageHead}>
        <div>
          <div className="eyebrow">Player voice</div>
          <h1 className={styles.pageTitle}>Reports</h1>
        </div>
        <button type="button" className="btn btn-sm" onClick={() => load()}>
          <Icon name="refresh" size={14} /> Refresh
        </button>
      </header>
      <div className={styles.segmented}>
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            className={`${styles.segment} ${filter === f.id ? styles.segmentActive : ''}`}
            onClick={() => {
              setFilter(f.id);
              setOpenId(null);
            }}
          >
            {f.label}
          </button>
        ))}
      </div>

      {filter === 'staff' &&
        (!staff ? (
          <div className={styles.center}>
            <Spinner />
          </div>
        ) : staff.length === 0 ? (
          <Empty text="No closed reports in the last 30 days" />
        ) : (
          <div className={styles.list}>
            {staff.map((s, i) => (
              <div key={s.accountId} className={styles.listRow} onClick={() => ctx.openPlayer(s.accountId)}>
                <div className={styles.listMain}>
                  <div className={styles.listTitle}>
                    <span className="mono">{String(i + 1).padStart(2, '0')}</span>
                    <strong>{s.name}</strong>
                  </div>
                  <div className={styles.listMeta}>
                    {s.handled} handled · {s.resolved} actioned · {s.rejected} closed · avg response{' '}
                    {seconds(s.response)} · last {fmtAgo(s.lastAt)}
                  </div>
                </div>
                <Badge tone="accent">{s.handled}</Badge>
              </div>
            ))}
          </div>
        ))}

      {filter !== 'staff' && !rows && (
        <div className={styles.center}>
          <Spinner />
        </div>
      )}
      {filter !== 'staff' && error && <Empty text={error} />}
      {filter !== 'staff' && rows && rows.length === 0 && !error && (
        <Empty text={filter === 'open' ? 'No open reports. All clear.' : 'Nothing to show'} />
      )}

      {filter !== 'staff' && rows && rows.length > 0 && (
        <div className={styles.list}>
          {rows.map((r) => (
            <div key={r.id}>
              <div className={styles.listRow} onClick={() => setOpenId(openId === r.id ? null : r.id)}>
                <div className={styles.listMain}>
                  <div className={styles.listTitle}>
                    <Badge tone={TONE[r.status]}>{r.status}</Badge>
                    <span className="mono">#{r.id}</span>
                    <strong>{r.target_name}</strong>
                    <Badge tone="accent">{r.categoryLabel}</Badge>
                    {r.targetSrc !== null && <Badge tone="success">online · {r.targetSrc}</Badge>}
                  </div>
                  <div className={styles.listSub}>{r.message}</div>
                  <div className={styles.listMeta}>
                    by {r.reporter_name} · {fmtAgo(r.created_at)}
                    {r.claimed_name && r.status === 'claimed' && ` · held by ${r.claimed_name}`}
                    {r.closed_name && ` · closed by ${r.closed_name}`}
                  </div>
                </div>
                {handle && r.status === 'open' && (r.target_account !== ctx.self || ctx.can('report.override')) && (
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={(e) => {
                      e.stopPropagation();
                      act(r.id, 'claim', 'Claim');
                    }}
                  >
                    Claim
                  </button>
                )}
                {handle && r.status === 'claimed' && mine(r) && <Badge tone="warning">Yours</Badge>}
              </div>

              {openId === r.id && (
                <div className={styles.reportDetail}>
                  {!detail ? (
                    <div className={styles.center}>
                      <Spinner />
                    </div>
                  ) : (
                    <>
                      <div className={styles.buttons}>
                        {detail.targetSrc !== null && ctx.can('player.teleport') && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => runAction(ctx, detail.target_account as number, 'goto', {}, 'Go to')}
                          >
                            <Icon name="send" size={13} /> Go to target
                          </button>
                        )}
                        {detail.targetSrc !== null && ctx.can('player.spectate') && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => runAction(ctx, detail.target_account as number, 'spectate', {}, 'Spectate')}
                          >
                            <Icon name="eye" size={13} /> Spectate
                          </button>
                        )}
                        {detail.target_account !== null && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => ctx.openPlayer(detail.target_account as number)}
                          >
                            <Icon name="user" size={13} /> Target file
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => ctx.openPlayer(detail.reporter_account)}
                        >
                          <Icon name="idCard" size={13} /> Reporter file
                        </button>
                        {handle && detail.status === 'claimed' && mine(detail) && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => act(detail.id, 'release', 'Release')}
                          >
                            Release
                          </button>
                        )}
                        {handle &&
                          (detail.status === 'open' || detail.status === 'claimed') &&
                          (detail.target_account !== ctx.self || ctx.can('report.override')) && (
                            <>
                              <button
                                type="button"
                                className="btn btn-sm btn-primary"
                                onClick={() => act(detail.id, 'resolve', 'Resolve')}
                              >
                                <Icon name="check" size={13} /> Resolve
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm btn-danger"
                                onClick={() => act(detail.id, 'reject', 'Reject')}
                              >
                                <Icon name="x" size={13} /> Reject
                              </button>
                            </>
                          )}
                      </div>
                      {detail.note && (
                        <div className={styles.banner}>
                          <Icon name="info" size={14} /> {detail.status === 'resolved' ? 'Action' : 'Closed'}:{' '}
                          {detail.note}
                        </div>
                      )}
                      <div className={styles.reportGrid}>
                        <Card title="At report time" icon="pin">
                          {detail.evidence ? (
                            <div className={styles.facts}>
                              <div>
                                <span>Mode</span>
                                <b>{detail.evidence.target?.mode ?? '—'}</b>
                              </div>
                              <div>
                                <span>Distance between</span>
                                <b>{detail.evidence.distance !== null ? `${detail.evidence.distance} m` : '—'}</b>
                              </div>
                              <div>
                                <span>Target health</span>
                                <b>
                                  {detail.evidence.target
                                    ? `${detail.evidence.target.health} / ${detail.evidence.target.armour}`
                                    : '—'}
                                </b>
                              </div>
                              <div>
                                <span>Same world</span>
                                <b>
                                  {detail.evidence.target && detail.evidence.reporter
                                    ? detail.evidence.target.bucket === detail.evidence.reporter.bucket
                                      ? 'Yes'
                                      : 'No'
                                    : '—'}
                                </b>
                              </div>
                              <div>
                                <span>Target ping</span>
                                <b>{detail.evidence.target ? `${detail.evidence.target.ping} ms` : '—'}</b>
                              </div>
                              <div>
                                <span>Created</span>
                                <b>{fmtDate(detail.created_at)}</b>
                              </div>
                            </div>
                          ) : (
                            <Empty text="No snapshot" />
                          )}
                        </Card>
                        <Card title={`Earlier reports on ${detail.target_name}`} icon="list">
                          {detail.targetHistory.length === 0 ? (
                            <Empty text="First report on this player" />
                          ) : (
                            <div className={styles.feed}>
                              {detail.targetHistory.map((h) => (
                                <div key={h.id} className={styles.feedRow}>
                                  <span className={styles.feedDot} />
                                  <div className={styles.feedMain}>
                                    <div>
                                      <span className="mono">#{h.id}</span>{' '}
                                      <Badge tone={TONE[h.status]}>{h.status}</Badge> {h.category}
                                    </div>
                                    <div className={styles.feedDetails}>by {h.reporter_name}</div>
                                  </div>
                                  <span className={styles.feedTime}>{fmtAgo(h.created_at)}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </Card>
                      </div>
                      <Card title="Chat before the report" icon="megaphone">
                        {!detail.evidence || detail.evidence.chat.length === 0 ? (
                          <Empty text="No chat from either player in the last minutes" />
                        ) : (
                          <div className={styles.chatLog}>
                            {[...detail.evidence.chat].reverse().map((c, i) => (
                              <div key={i} className={c.accountId === detail.target_account ? styles.chatTarget : ''}>
                                <time>
                                  {new Date(c.at).toLocaleTimeString([], {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                    second: '2-digit',
                                    hour12: false,
                                  })}
                                </time>
                                <b>{c.name}</b>
                                <span dir="auto">{c.message}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </Card>
                    </>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
