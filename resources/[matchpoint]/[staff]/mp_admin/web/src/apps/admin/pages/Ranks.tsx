import { useEffect, useMemo, useState } from 'react';
import { Icon } from '../../../components/Icon';
import { Spinner } from '../../../components/Controls';
import { api, Badge, Card, Empty, fmtDate, useAdmin } from '../shared';
import styles from '../admin.module.css';
import rankStyles from './ranks.module.css';

export interface RankDef {
  name: string;
  label: string;
  color: string;
  priority: number;
  inherits?: string | null;
  permissions: string[];
  effective: string[];
  maxBan?: number | null;
  maxJail?: number | null;
  queuePoints?: number | null;
  reserved: boolean;
  full: boolean;
  default: boolean;
}
interface Member {
  id: number;
  name: string;
  assigned?: string | null;
  grantedBy?: string | null;
  expires?: number | null;
  current?: string | null;
}
export interface RankData {
  ranks: RankDef[];
  catalog: { group: string; items: { key: string; label: string }[] }[];
  members: Member[];
  level: number;
  maxBan?: number | null;
  maxJail?: number | null;
  held: string[];
}
interface Draft {
  name?: string;
  label: string;
  color: string;
  priority: string;
  inherits: string;
  permissions: string[];
  maxBan: string;
  maxJail: string;
  queuePoints: string;
  reserved: boolean;
}
interface Found {
  id: number;
  name: string;
}

const UNIT: Record<string, number> = { m: 60, h: 3600, d: 86400, w: 604800 };

const toText = (seconds?: number | null) => {
  if (seconds === null || seconds === undefined) return '';
  if (seconds === 0) return '0';
  for (const unit of ['w', 'd', 'h', 'm']) if (seconds % UNIT[unit] === 0) return `${seconds / UNIT[unit]}${unit}`;
  return `${Math.ceil(seconds / 60)}m`;
};

const toSeconds = (text: string): number | undefined | null => {
  const value = text.trim().toLowerCase();
  if (value === '') return undefined;
  if (value === '0') return 0;
  const match = /^(\d{1,4})([mhdw])$/.exec(value);
  return match ? Number(match[1]) * UNIT[match[2]] : null;
};

const draftOf = (rank: RankDef): Draft => ({
  name: rank.name,
  label: rank.label,
  color: rank.color,
  priority: String(rank.priority),
  inherits: rank.inherits ?? '',
  permissions: [...rank.permissions],
  maxBan: toText(rank.maxBan),
  maxJail: toText(rank.maxJail),
  queuePoints: rank.queuePoints === null || rank.queuePoints === undefined ? '' : String(rank.queuePoints),
  reserved: rank.reserved,
});

export function Ranks() {
  const ctx = useAdmin();
  const [data, setData] = useState<RankData | null>(null);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<Found[]>([]);

  const load = async (select?: string) => {
    const result = await api<RankData>('ranks');
    if (!result.ok || !result.data) {
      setError(result.error ?? 'unavailable');
      return;
    }
    setData(result.data);
    const target = result.data.ranks.find((r) => r.name === select) ?? result.data.ranks[0];
    setDraft(draftOf(target));
  };
  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    if (query.trim().length < 2 && !/^\d+$/.test(query.trim())) {
      setFound([]);
      return undefined;
    }
    const timer = window.setTimeout(async () => {
      const result = await api<Found[]>('search', { query: query.trim() });
      setFound(result.ok ? (result.data ?? []).slice(0, 6) : []);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  const inherited = useMemo(
    () => new Set(data?.ranks.find((r) => r.name === draft?.inherits)?.effective ?? []),
    [data, draft?.inherits],
  );

  if (error)
    return (
      <div className={styles.page}>
        <Empty text={error} />
      </div>
    );
  if (!data || !draft)
    return (
      <div className={styles.page}>
        <Spinner label="Loading ranks" />
      </div>
    );

  const current = data.ranks.find((r) => r.name === draft.name);
  const isFull = current?.full === true;
  const isDefault = current?.default === true;
  const locked = current ? current.priority >= data.level && !(isFull && ctx.rank === current.name) : false;
  const held = new Set(data.held);
  const own = new Set(draft.permissions);
  const patch = (value: Partial<Draft>) => setDraft({ ...draft, ...value });
  const labelOf = (name?: string | null) => data.ranks.find((r) => r.name === name);
  const members = data.members.filter((m) => (m.assigned ?? m.current) === draft.name);

  const run = async (action: string, body: Record<string, unknown>, done: string, select?: string) => {
    if (busy) return;
    setBusy(true);
    const result = await api<string>(action, body);
    setBusy(false);
    ctx.toast(result.ok ? done : (result.error ?? 'An unknown error occurred.'), result.ok ? 'success' : 'error');
    if (result.ok) await load(action === 'rankSave' && typeof result.data === 'string' ? result.data : select);
  };

  const create = () => {
    const used = new Set(data.ranks.map((r) => r.priority));
    let level = Math.min(99, data.level - 1, 10);
    while (level > 1 && used.has(level)) level -= 1;
    while (used.has(level) && level < 99) level += 1;
    setDraft({
      label: '',
      color: '#4c9be8',
      priority: String(level),
      inherits: '',
      permissions: [],
      maxBan: '0',
      maxJail: '0',
      queuePoints: '',
      reserved: false,
    });
  };

  const save = () => {
    const maxBan = toSeconds(draft.maxBan);
    const maxJail = toSeconds(draft.maxJail);
    if (maxBan === null || maxJail === null) {
      ctx.toast('Use durations like 30m, 12h, 7d or 2w. Leave empty for no limit.', 'error');
      return;
    }
    if (!draft.label.trim()) {
      ctx.toast('Enter a rank name.', 'error');
      return;
    }
    if (!/^\d+$/.test(draft.priority)) {
      ctx.toast('Enter a level from 1 to 99.', 'error');
      return;
    }
    if (draft.queuePoints !== '' && !/^\d{1,4}$/.test(draft.queuePoints)) {
      ctx.toast('Queue points must be a number up to 1000.', 'error');
      return;
    }
    run(
      'rankSave',
      {
        name: draft.name,
        label: draft.label.trim(),
        color: draft.color,
        priority: Number(draft.priority),
        inherits: draft.inherits || undefined,
        permissions: draft.permissions,
        maxBan,
        maxJail,
        queuePoints: draft.queuePoints === '' ? undefined : Math.min(1000, Number(draft.queuePoints)),
        reserved: draft.reserved,
      },
      draft.name ? 'Rank saved' : 'Rank created',
    );
  };

  const toggle = (keys: string[], on: boolean) => {
    const next = new Set(draft.permissions);
    keys.forEach((key) => (on ? next.add(key) : next.delete(key)));
    patch({ permissions: [...next] });
  };

  return (
    <div className={styles.page}>
      <div className={rankStyles.layout}>
        <div className={rankStyles.list}>
          <button type="button" className="btn btn-primary" onClick={create}>
            <Icon name="plus" size={14} /> New rank
          </button>
          {data.ranks.map((r) => (
            <button
              key={r.name}
              type="button"
              className={`${rankStyles.rank} ${draft.name === r.name ? rankStyles.on : ''}`}
              onClick={() => setDraft(draftOf(r))}
            >
              <i style={{ background: r.color }} />
              <span dir="auto">{r.label}</span>
              <small>{r.priority}</small>
            </button>
          ))}
        </div>

        <div className={rankStyles.editor}>
          <Card
            title={draft.name ? (current?.label ?? draft.label) : 'New rank'}
            icon="crown"
            action={
              <div className={rankStyles.actions}>
                {draft.name && !isFull && !isDefault && !locked && (
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    disabled={busy}
                    onClick={async () => {
                      if (
                        await ctx.ask({
                          title: `Delete ${current?.label}?`,
                          message: `${members.length} players will lose this rank.`,
                          confirmLabel: 'Delete',
                          danger: true,
                        })
                      )
                        run('rankDelete', { name: draft.name }, 'Rank deleted');
                    }}
                  >
                    Delete
                  </button>
                )}
                <button type="button" className="btn btn-sm btn-primary" disabled={busy || locked} onClick={save}>
                  {draft.name ? 'Save' : 'Create'}
                </button>
              </div>
            }
          >
            {locked && <p className={styles.note}>You can only edit ranks below your own.</p>}
            {isFull && <p className={styles.note}>This rank always has every permission.</p>}
            <div className={rankStyles.fields}>
              <label>
                <span>Name</span>
                <input
                  className="input"
                  dir="auto"
                  maxLength={32}
                  value={draft.label}
                  disabled={locked}
                  onChange={(e) => patch({ label: e.target.value })}
                />
              </label>
              <label>
                <span>Color</span>
                <input
                  type="color"
                  value={draft.color}
                  disabled={locked}
                  onChange={(e) => patch({ color: e.target.value })}
                />
              </label>
              {!isFull && (
                <>
                  <label>
                    <span>Level (1 to 99, higher controls lower)</span>
                    <input
                      className="input"
                      inputMode="numeric"
                      value={draft.priority}
                      disabled={locked || isDefault}
                      onChange={(e) => patch({ priority: e.target.value })}
                    />
                  </label>
                  <label>
                    <span>Includes everything from</span>
                    <select
                      className="input"
                      value={draft.inherits}
                      disabled={locked || isDefault}
                      onChange={(e) => patch({ inherits: e.target.value })}
                    >
                      <option value="">Nothing</option>
                      {data.ranks
                        .filter((r) => r.name !== draft.name && r.priority < Number(draft.priority))
                        .map((r) => (
                          <option key={r.name} value={r.name}>
                            {r.label}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label>
                    <span>Longest ban (7d, empty for no limit)</span>
                    <input
                      className="input"
                      value={draft.maxBan}
                      placeholder="No limit"
                      disabled={locked}
                      onChange={(e) => patch({ maxBan: e.target.value })}
                    />
                  </label>
                  <label>
                    <span>Longest jail (2h, empty for no limit)</span>
                    <input
                      className="input"
                      value={draft.maxJail}
                      placeholder="No limit"
                      disabled={locked}
                      onChange={(e) => patch({ maxJail: e.target.value })}
                    />
                  </label>
                  <label>
                    <span>Queue points (empty uses the level)</span>
                    <input
                      className="input"
                      inputMode="numeric"
                      value={draft.queuePoints}
                      placeholder={String((Number(draft.priority) || 0) * 10)}
                      disabled={locked}
                      onChange={(e) => patch({ queuePoints: e.target.value })}
                    />
                  </label>
                  <label className={rankStyles.check}>
                    <input
                      type="checkbox"
                      checked={draft.reserved}
                      disabled={locked}
                      onChange={(e) => patch({ reserved: e.target.checked })}
                    />
                    <span>Can use reserved server slots</span>
                  </label>
                </>
              )}
            </div>
          </Card>

          {!isFull &&
            data.catalog.map((group) => {
              const usable = group.items
                .filter((i) => !inherited.has(i.key) && (held.has(i.key) || own.has(i.key)))
                .map((i) => i.key);
              const all = usable.length > 0 && usable.every((key) => own.has(key));
              return (
                <Card
                  key={group.group}
                  title={group.group}
                  action={
                    usable.length > 0 && !locked ? (
                      <button type="button" className={styles.chip} onClick={() => toggle(usable, !all)}>
                        {all ? 'Clear' : 'Select all'}
                      </button>
                    ) : undefined
                  }
                >
                  <div className={rankStyles.permissions}>
                    {group.items.map((item) => {
                      const from = inherited.has(item.key);
                      return (
                        <label key={item.key} className={rankStyles.check} title={item.key}>
                          <input
                            type="checkbox"
                            checked={from || own.has(item.key)}
                            disabled={locked || from || (!held.has(item.key) && !own.has(item.key))}
                            onChange={(e) => toggle([item.key], e.target.checked)}
                          />
                          <span>
                            {item.label}
                            {from && <small> included</small>}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </Card>
              );
            })}

          {draft.name && (
            <Card title={`Players with this rank (${members.length})`} icon="users">
              {!isFull && !isDefault && !locked && (
                <>
                  <div className={styles.searchBox}>
                    <Icon name="search" size={15} />
                    <input
                      className={styles.searchInput}
                      value={query}
                      placeholder="Give this rank: player name or ID"
                      onChange={(e) => setQuery(e.target.value)}
                    />
                  </div>
                  {found.map((player) => (
                    <div key={player.id} className={rankStyles.member}>
                      <span dir="auto">{player.name}</span>
                      <small>#{player.id}</small>
                      <button
                        type="button"
                        className={styles.chip}
                        disabled={busy}
                        onClick={() => {
                          setQuery('');
                          run(
                            'rankAssign',
                            { account: player.id, name: draft.name },
                            `${player.name} is now ${current?.label}`,
                            draft.name,
                          );
                        }}
                      >
                        Give rank
                      </button>
                    </div>
                  ))}
                </>
              )}
              {members.length === 0 && <Empty text="No players have this rank" />}
              {members.map((m) => (
                <div key={m.id} className={rankStyles.member}>
                  <span dir="auto">{m.name}</span>
                  <small>#{m.id}</small>
                  {m.assigned ? (
                    <small>
                      {m.grantedBy ? `Given by ${m.grantedBy}` : 'Given from the database'}
                      {m.expires ? `, until ${fmtDate(m.expires * 1000)}` : ''}
                    </small>
                  ) : (
                    <small>From cfg/permissions.cfg</small>
                  )}
                  {m.assigned && m.current && m.current !== m.assigned && (
                    <Badge tone="warning">{`Active: ${labelOf(m.current)?.label ?? m.current}`}</Badge>
                  )}
                  {m.assigned && !locked && m.id !== ctx.self && (
                    <button
                      type="button"
                      className={styles.chip}
                      disabled={busy}
                      onClick={() => run('rankAssign', { account: m.id }, `Rank removed from ${m.name}`, draft.name)}
                    >
                      Remove
                    </button>
                  )}
                </div>
              ))}
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
