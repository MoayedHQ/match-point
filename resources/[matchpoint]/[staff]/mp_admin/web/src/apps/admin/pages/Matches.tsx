import { useEffect, useState } from 'react';
import { Icon } from '../../../components/Icon';
import { Spinner } from '../../../components/Controls';
import { playSound } from '../../../core/audio';
import { api, Badge, Card, Empty, runAction, useAdmin } from '../shared';
import styles from '../admin.module.css';

interface Player {
  id: number;
  accountId?: number;
  name: string;
  label?: string;
  rating: number;
  kills: number;
  deaths: number;
  alive: boolean;
  left: boolean;
}
interface Match {
  id: number;
  mode: string;
  arena: string;
  phase: string;
  paused: boolean;
  round: number;
  scoreA: number;
  scoreB: number;
  secondsLeft?: number;
  teamA: Player[];
  teamB: Player[];
}

const ERRORS: Record<string, string> = {
  match_not_found: 'Match already ended',
  player_not_found: 'Player not found',
  not_in_match: 'Player is not in this match',
  target_busy: 'That player is in a match or jailed',
  target_not_ready: 'That player has not spawned or is editing',
  profile_loading: 'That player profile is still loading',
  not_live: 'Only works during a live round',
  already_stopping: 'Match is already stopping',
  already_left: 'Player already left',
};

const PHASES: Record<string, { label: string; tone: 'accent' | 'success' | 'warning' | 'muted' }> = {
  lobby: { label: 'Versus screen', tone: 'muted' },
  prep: { label: 'Preparing', tone: 'warning' },
  live: { label: 'Live', tone: 'success' },
  paused: { label: 'Paused', tone: 'warning' },
  round_end: { label: 'Round end', tone: 'muted' },
  finished: { label: 'Finished', tone: 'muted' },
};

export function Matches() {
  const ctx = useAdmin();
  const [list, setList] = useState<Match[] | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const result = await api<Match[]>('rankedList');
    if (result.ok) setList(result.data ?? []);
    else ctx.toast(`Matches unavailable: ${result.error ?? 'unknown error'}`, 'error');
  };

  useEffect(() => {
    load();
    const timer = window.setInterval(load, 3000);
    return () => window.clearInterval(timer);
  }, []);

  const run = async (body: Record<string, unknown>, label: string) => {
    setBusy(true);
    const result = await api('rankedAction', body);
    setBusy(false);
    if (result.ok) {
      playSound('success');
      ctx.toast(label, 'success');
    } else {
      playSound('error');
      ctx.toast((result.error && ERRORS[result.error]) ?? `Failed: ${result.error ?? 'unknown error'}`, 'error');
    }
    load();
  };

  const confirm = async (
    title: string,
    message: string,
    label: string,
    body: Record<string, unknown>,
    done: string,
  ) => {
    if (await ctx.ask({ title, message, confirmLabel: label, danger: true })) run(body, done);
  };

  const row = (match: Match, p: Player) => (
    <div key={p.id} className={`${styles.matchPlayer} ${p.alive ? '' : styles.matchDead}`}>
      <div className={styles.listMain}>
        <strong>
          {p.name}
          {p.left && <Badge tone="danger">Left</Badge>}
        </strong>
        <span className={styles.listMeta}>
          #{p.label ?? p.id} / {p.kills}K {p.deaths}D
        </span>
      </div>
      {!p.left && (
        <div className={styles.matchActions}>
          {p.accountId && (
            <button
              type="button"
              className={styles.chip}
              disabled={busy}
              title="Spectate"
              onClick={() => runAction(ctx, p.accountId!, 'spectate', {}, 'Spectate')}
            >
              <Icon name="eye" size={13} />
            </button>
          )}
          <button
            type="button"
            className={styles.chip}
            disabled={busy}
            title="Replace"
            onClick={async () => {
              const target = await ctx.ask({
                title: `Replace ${p.name}`,
                message: 'Enter the player ID of the substitute.',
                input: 'Player ID',
                confirmLabel: 'Replace',
              });
              if (typeof target === 'string')
                run({ action: 'replace', match: match.id, player: p.id, target }, `${p.name} replaced`);
            }}
          >
            <Icon name="refresh" size={13} />
          </button>
          <button
            type="button"
            className={styles.chip}
            disabled={busy}
            title="Remove from match"
            onClick={() =>
              confirm(
                `Remove ${p.name}?`,
                'They return to the lobby with no rating loss and no queue ban.',
                'Remove',
                { action: 'kick', match: match.id, player: p.id },
                `${p.name} removed`,
              )
            }
          >
            <Icon name="logout" size={13} />
          </button>
        </div>
      )}
    </div>
  );

  if (!list)
    return (
      <div className={styles.page}>
        <Spinner label="Loading matches" />
      </div>
    );

  return (
    <div className={styles.page}>
      <header className={styles.pageHead}>
        <div>
          <div className="eyebrow">{list.length} running</div>
          <h1 className={styles.pageTitle}>Matches</h1>
        </div>
      </header>

      {list.length === 0 && <Empty text="No ranked matches are running" />}

      {list.map((m) => {
        const phase = PHASES[m.phase] ?? { label: m.phase, tone: 'muted' as const };
        const running = m.phase === 'live' || m.paused;
        return (
          <Card
            key={m.id}
            title={`${m.mode} / ${m.arena}`}
            icon="target"
            action={<Badge tone={phase.tone}>{phase.label}</Badge>}
          >
            <div className={styles.matchScore}>
              <button
                type="button"
                className={styles.chip}
                disabled={busy}
                onClick={() => run({ action: 'score', match: m.id, team: 'A', delta: -1 }, 'Score updated')}
              >
                <Icon name="minus" size={12} />
              </button>
              <b>{m.scoreA}</b>
              <button
                type="button"
                className={styles.chip}
                disabled={busy}
                onClick={() => run({ action: 'score', match: m.id, team: 'A', delta: 1 }, 'Score updated')}
              >
                <Icon name="plus" size={12} />
              </button>
              <span>
                Round {m.round}
              </span>
              <button
                type="button"
                className={styles.chip}
                disabled={busy}
                onClick={() => run({ action: 'score', match: m.id, team: 'B', delta: -1 }, 'Score updated')}
              >
                <Icon name="minus" size={12} />
              </button>
              <b>{m.scoreB}</b>
              <button
                type="button"
                className={styles.chip}
                disabled={busy}
                onClick={() => run({ action: 'score', match: m.id, team: 'B', delta: 1 }, 'Score updated')}
              >
                <Icon name="plus" size={12} />
              </button>
            </div>

            <div className={styles.matchTeams}>
              <div>{m.teamA.map((p) => row(m, p))}</div>
              <div>
                {m.teamB.length === 0 ? (
                  <span className={styles.listMeta}>No opponents</span>
                ) : (
                  m.teamB.map((p) => row(m, p))
                )}
              </div>
            </div>

            <div className={styles.chipRow}>
              <button
                type="button"
                className={styles.chip}
                disabled={busy || !running}
                onClick={() =>
                  run({ action: 'pause', match: m.id, value: !m.paused }, m.paused ? 'Match resumed' : 'Match paused')
                }
              >
                <Icon name={m.paused ? 'play' : 'lock'} size={12} /> {m.paused ? 'Resume' : 'Pause'}
              </button>
              <button
                type="button"
                className={styles.chip}
                disabled={busy || m.phase !== 'live'}
                onClick={() => run({ action: 'endRound', match: m.id }, 'Round ended as a draw')}
              >
                <Icon name="clock" size={12} /> End round
              </button>
              <button
                type="button"
                className={styles.chip}
                disabled={busy}
                onClick={() =>
                  confirm(
                    'Team A wins?',
                    'The match ends now and ratings are applied.',
                    'Declare',
                    { action: 'stop', match: m.id, team: 'A' },
                    'Team A declared winner',
                  )
                }
              >
                <Icon name="star" size={12} /> Team A wins
              </button>
              <button
                type="button"
                className={styles.chip}
                disabled={busy}
                onClick={() =>
                  confirm(
                    'Team B wins?',
                    'The match ends now and ratings are applied.',
                    'Declare',
                    { action: 'stop', match: m.id, team: 'B' },
                    'Team B declared winner',
                  )
                }
              >
                <Icon name="star" size={12} /> Team B wins
              </button>
              <button
                type="button"
                className={styles.chip}
                disabled={busy}
                onClick={() =>
                  confirm(
                    'Cancel this match?',
                    'Everyone returns to the lobby and no ratings change.',
                    'Cancel match',
                    { action: 'stop', match: m.id },
                    'Match cancelled',
                  )
                }
              >
                <Icon name="ban" size={12} /> Cancel match
              </button>
            </div>
          </Card>
        );
      })}
    </div>
  );
}
