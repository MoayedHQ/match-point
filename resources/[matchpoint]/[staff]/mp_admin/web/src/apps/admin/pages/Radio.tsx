import { useEffect, useState } from 'react';
import { Icon } from '../../../components/Icon';
import { Spinner } from '../../../components/Controls';
import { playSound } from '../../../core/audio';
import { api, Badge, Card, Empty, useAdmin } from '../shared';
import { Orbit, type OrbitNode } from '../menu/Orbit';
import styles from '../admin.module.css';

type Mode = 'blocked' | 'restricted';

interface Access {
  accountId: number;
  name: string;
}
interface Channel {
  frequency: number;
  mode: Mode;
  label?: string;
  access: Access[];
  online: number;
}
interface State {
  channels: Channel[];
}

const ERRORS: Record<string, string> = {
  radio_unavailable: 'The radio is not running',
  invalid_request: 'Enter a valid frequency',
  frequency_not_found: 'That frequency is not in the list',
  not_restricted: 'Only restricted frequencies have an access list',
  access_full: 'The access list is full',
  too_many_frequencies: 'Too many managed frequencies',
  database_error: 'Database unavailable',
};

const MODES: { id: Mode; label: string }[] = [
  { id: 'blocked', label: 'Blocked for everyone' },
  { id: 'restricted', label: 'Only chosen players' },
];

const format = (tenths: number) => (tenths / 10).toFixed(1);

const parse = (text: string) => {
  const value = Number(text.replace(',', '.'));
  return text.trim() !== '' && Number.isFinite(value) ? Math.round(value * 10) : NaN;
};

export function Radio() {
  const ctx = useAdmin();
  const [state, setState] = useState<State | null>(null);
  const [busy, setBusy] = useState(false);
  const [frequency, setFrequency] = useState('');
  const [mode, setMode] = useState<Mode>('blocked');
  const [label, setLabel] = useState('');
  const [targets, setTargets] = useState<Record<number, string>>({});

  const load = async () => {
    const result = await api<State>('radioState');
    if (result.ok && result.data) setState(result.data);
    else ctx.toast(ERRORS[result.error ?? ''] ?? `Radio unavailable: ${result.error ?? 'unknown error'}`, 'error');
  };

  useEffect(() => {
    load();
    const timer = window.setInterval(load, 5000);
    return () => window.clearInterval(timer);
  }, []);

  const run = async (body: Record<string, unknown>, done: string) => {
    setBusy(true);
    const result = await api('radioAction', body);
    setBusy(false);
    if (result.ok) {
      playSound('success');
      ctx.toast(done, 'success');
    } else {
      playSound('error');
      ctx.toast((result.error && ERRORS[result.error]) ?? `Failed: ${result.error ?? 'unknown error'}`, 'error');
    }
    load();
    return result.ok;
  };

  const save = async () => {
    const tenths = parse(frequency);
    if (!Number.isFinite(tenths) || tenths < 1) {
      ctx.toast(ERRORS.invalid_request, 'error');
      return;
    }
    const body = { action: 'set', frequency: tenths, mode, label: label.trim() };
    if (await run(body, `${format(tenths)} saved`)) {
      setFrequency('');
      setLabel('');
    }
  };

  const grant = async (channel: Channel) => {
    const target = (targets[channel.frequency] ?? '').trim();
    if (!target) return;
    if (await run({ action: 'grant', frequency: channel.frequency, target }, 'Access given')) {
      setTargets((current) => ({ ...current, [channel.frequency]: '' }));
    }
  };

  if (!state)
    return (
      <div className={styles.page}>
        <Spinner label="Loading radio" />
      </div>
    );

  const reopen = async (channel: Channel) => {
    if (
      await ctx.ask({
        title: `Open ${format(channel.frequency)} again?`,
        message: 'Everyone can join it and its access list is deleted.',
        confirmLabel: 'Open',
        danger: true,
      })
    ) {
      run({ action: 'remove', frequency: channel.frequency }, `${format(channel.frequency)} is open`);
    }
  };

  const nodes: OrbitNode[] = [
    {
      key: 'new',
      label: 'New frequency',
      icon: 'plus',
      title: `${state.channels.length} managed`,
      text: state.channels.length === 0 ? 'Every frequency is open' : 'Block or restrict a frequency',
      detail: () => (
        <>
          <Card title="Block or restrict a frequency" icon="lock">
            <input
              className="input"
              placeholder="Frequency, for example 125.5"
              maxLength={6}
              value={frequency}
              onChange={(e) => setFrequency(e.target.value.replace(/[^0-9.,]/g, ''))}
            />
            <div className={styles.chipRow}>
              {MODES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`${styles.chip} ${mode === item.id ? styles.queueChipOn : ''}`}
                  onClick={() => setMode(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <input
              className="input"
              placeholder="Name shown on the radio (optional)"
              maxLength={32}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
            />
            <button type="button" className="btn btn-primary" disabled={busy || !frequency.trim()} onClick={save}>
              <Icon name="plus" size={14} /> Save frequency
            </button>
          </Card>
        </>
      ),
    },
    ...state.channels.map((channel): OrbitNode => ({
      key: channel.frequency,
      label: channel.label || `${format(channel.frequency)} MHz`,
      mark: format(channel.frequency),
      flag: channel.mode === 'blocked' ? 'danger' : 'warn',
      title: `${format(channel.frequency)} MHz${channel.label ? ` / ${channel.label}` : ''}`,
      text: channel.mode === 'blocked' ? 'Blocked for everyone' : `Restricted / ${channel.online} on`,
      actions: [
        {
          name: channel.mode === 'blocked' ? 'Make restricted' : 'Block for everyone',
          icon: channel.mode === 'blocked' ? 'unlock' : 'lock',
          disabled: busy,
          run: () =>
            run(
              {
                action: 'set',
                frequency: channel.frequency,
                mode: channel.mode === 'blocked' ? 'restricted' : 'blocked',
                label: channel.label ?? '',
              },
              'Frequency updated',
            ),
        },
        { name: 'Open again', icon: 'trash', danger: true, disabled: busy, run: () => reopen(channel) },
      ],
      detail: () => (
        <Card
          title={`${format(channel.frequency)} MHz${channel.label ? `  /  ${channel.label}` : ''}`}
          icon="radio"
          action={
            <Badge tone={channel.mode === 'blocked' ? 'danger' : 'accent'}>
              {channel.mode === 'blocked' ? 'Blocked' : `Restricted / ${channel.online} on`}
            </Badge>
          }
        >
          {channel.mode === 'blocked' && <Empty text="Nobody can join this frequency." />}
          {channel.mode === 'restricted' && (
            <>
              {channel.access.length === 0 && (
                <Empty text="Nobody has access yet. Staff with radio control can always join." />
              )}
              {channel.access.map((row) => (
                <div key={row.accountId} className={styles.matchPlayer}>
                  <span className={styles.queuePosition}>#{row.accountId}</span>
                  <div className={styles.listMain}>
                    <strong>{row.name}</strong>
                  </div>
                  <div className={styles.matchActions}>
                    <button
                      type="button"
                      className={styles.chip}
                      disabled={busy}
                      title="Remove access"
                      onClick={() =>
                        run(
                          { action: 'revoke', frequency: channel.frequency, account: row.accountId },
                          `${row.name} removed`,
                        )
                      }
                    >
                      <Icon name="x" size={13} />
                    </button>
                  </div>
                </div>
              ))}
              <input
                className="input"
                placeholder="Give access: 1042, s:12 or d:7"
                maxLength={32}
                value={targets[channel.frequency] ?? ''}
                onChange={(e) => setTargets((current) => ({ ...current, [channel.frequency]: e.target.value }))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') grant(channel);
                }}
              />
            </>
          )}
          {channel.mode === 'restricted' && (
            <div className={styles.chipRow}>
              <button
                type="button"
                className={styles.chip}
                disabled={busy || !(targets[channel.frequency] ?? '').trim()}
                onClick={() => grant(channel)}
              >
                <Icon name="plus" size={13} /> Give access
              </button>
            </div>
          )}
        </Card>
      ),
    })),
  ];

  return <Orbit nodes={nodes} wing per={7} />;
}
