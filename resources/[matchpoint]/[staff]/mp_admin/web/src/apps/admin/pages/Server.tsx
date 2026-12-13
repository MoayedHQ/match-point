import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../../components/Icon';
import { Slider, Spinner } from '../../../components/Controls';
import { playSound } from '../../../core/audio';
import { api, useAdmin } from '../shared';
import { Orbit, Scoped, type OrbitNode } from '../menu/Orbit';
import styles from '../admin.module.css';
import menu from '../menu/menu.module.css';

interface Storm {
  seconds: number;
  action: 'restart' | 'stop';
  by: string;
}
interface State {
  times: string[];
  warn: number;
  now: string;
  maxTimes: number;
  storm?: Storm | null;
}
interface Resource {
  name: string;
  state: string;
  version?: string | null;
  description?: string | null;
  locked: boolean;
}

const ERRORS: Record<string, string> = {
  invalid_time: 'Use a 24 hour time like 06:00',
  no_storm: 'No hurricane is running',
  storm_running: 'A hurricane is already running',
  unknown_resource: 'That script does not exist',
  protected_resource: 'This script is protected and cannot be changed here',
  rate_limited: 'Slow down a little',
};
const fail = (error?: string) => ERRORS[error ?? ''] ?? error ?? 'unknown error';

const clock = (seconds: number) =>
  `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;

const parseTime = (text: string) => {
  const match = text.trim().match(/^(\d{1,2})[:.](\d{2})$/);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
};

export function ServerControl() {
  const ctx = useAdmin();
  const [state, setState] = useState<State | null>(null);
  const [warn, setWarn] = useState(5);
  const [left, setLeft] = useState(0);
  const [busy, setBusy] = useState(false);
  const debounce = useRef<number | null>(null);

  const accept = (data: State) => {
    setState(data);
    setWarn(data.warn);
    setLeft(data.storm ? data.storm.seconds : 0);
  };

  useEffect(() => {
    let alive = true;
    api<State>('server').then((result) => {
      if (!alive) return;
      if (result.ok && result.data) accept(result.data);
      else ctx.toast(`Server control unavailable: ${fail(result.error)}`, 'error');
    });
    return () => {
      alive = false;
      if (debounce.current !== null) window.clearTimeout(debounce.current);
    };
  }, []);

  const running = Boolean(state?.storm);
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setLeft((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [running]);

  const send = async (action: string, body: Record<string, unknown>, done: string) => {
    if (busy) return false;
    setBusy(true);
    const result = await api<State>(action, body);
    setBusy(false);
    if (!result.ok || !result.data) {
      playSound('error');
      ctx.toast(fail(result.error), 'error');
      return false;
    }
    playSound('success');
    accept(result.data);
    ctx.toast(done, 'success');
    return true;
  };

  if (!state)
    return (
      <div className={styles.page}>
        <Spinner label="Loading server control" />
      </div>
    );

  const saveSchedule = (times: string[], minutes: number, done: string) =>
    send('serverSchedule', { times, warn: minutes }, done);

  const begin = async (action: 'restart' | 'stop', minutes: number) => {
    const verb = action === 'stop' ? 'Shut down' : 'Restart';
    const ok = await ctx.ask({
      title: `${verb} the server in ${minutes} minute${minutes === 1 ? '' : 's'}?`,
      message: 'Every player sees the hurricane warning and is disconnected when the countdown ends.',
      confirmLabel: 'Start hurricane',
      danger: true,
    });
    if (ok) send('serverStorm', { action, minutes }, 'Hurricane started');
  };

  const custom = async () => {
    const value = await ctx.ask({ title: 'Restart after how many minutes?', input: '1 to 30', confirmLabel: 'Next' });
    if (typeof value !== 'string') return;
    const minutes = Number(value.trim());
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 30) {
      ctx.toast('Enter a whole number from 1 to 30', 'error');
      return;
    }
    begin('restart', minutes);
  };

  const addTime = async () => {
    const value = await ctx.ask({
      title: 'Daily hurricane time',
      message: `Server clock is ${state.now}. The server restarts at this time every day.`,
      input: '24 hour time, for example 06:00',
      confirmLabel: 'Add',
    });
    if (typeof value !== 'string') return;
    const time = parseTime(value);
    if (!time) {
      ctx.toast(ERRORS.invalid_time, 'error');
      return;
    }
    if (state.times.includes(time)) {
      ctx.toast('That time is already in the list', 'error');
      return;
    }
    saveSchedule([...state.times, time], warn, `Hurricane added at ${time}`);
  };

  const onWarn = (value: number) => {
    setWarn(value);
    if (debounce.current !== null) window.clearTimeout(debounce.current);
    debounce.current = window.setTimeout(() => {
      debounce.current = null;
      saveSchedule(state.times, value, `Warning set to ${value} minutes`);
    }, 500);
  };

  const storm = state.storm;
  const nodes: OrbitNode[] = [
    storm
      ? {
          key: 'storm',
          label: `Hurricane active ${clock(left)}`,
          icon: 'storm',
          flag: 'danger',
          text: `${storm.action === 'stop' ? 'Server shuts down' : 'Server restarts'} when it ends. Started by ${storm.by}`,
          hint: 'Cancel',
          run: async () => {
            if (await ctx.ask({ title: 'Cancel the hurricane?', confirmLabel: 'Cancel it', danger: true }))
              send('serverStorm', { action: 'cancel' }, 'Hurricane cancelled');
          },
        }
      : {
          key: 'storm',
          label: 'Hurricane now',
          icon: 'storm',
          actions: [
            {
              name: `Restart in ${warn} min`,
              icon: 'refresh',
              text: 'Warn every player, then restart the server',
              run: () => begin('restart', warn),
            },
            { name: 'Custom countdown', icon: 'clock', text: 'Choose how long the warning lasts', run: custom },
            {
              name: 'Shut down',
              icon: 'power',
              danger: true,
              text: 'Warn every player, then stop the server',
              run: () => begin('stop', warn),
            },
          ],
        },
    {
      key: 'warn',
      label: `Warning ${warn} min`,
      icon: 'clock',
      text: 'How long the hurricane warning shows before the server restarts',
      extra: (
        <Slider label="Warning minutes" value={warn} min={1} max={30} step={1} onChange={onWarn} format={String} />
      ),
    },
    ...state.times.map((time): OrbitNode => ({
      key: time,
      label: time,
      icon: 'storm',
      flag: 'live',
      text: `Daily restart. The warning starts ${warn} minutes earlier`,
      hint: 'Remove',
      run: () => {
        saveSchedule(
          state.times.filter((value) => value !== time),
          warn,
          `Hurricane at ${time} removed`,
        );
      },
    })),
    {
      key: 'add',
      label: 'Add a daily time',
      icon: 'plus',
      locked: state.times.length >= state.maxTimes,
      text:
        state.times.length >= state.maxTimes
          ? `The list is full (${state.maxTimes} times)`
          : `Server clock is ${state.now}`,
      hint: 'Add',
      run: () => {
        if (state.times.length < state.maxTimes) addTime();
      },
    },
  ];

  return <Orbit nodes={nodes} open />;
}

const STATES: Record<string, string> = {
  started: 'Running',
  stopped: 'Stopped',
  starting: 'Starting',
  stopping: 'Stopping',
  uninitialized: 'Not loaded',
};

export function Resources() {
  const ctx = useAdmin();
  const [list, setList] = useState<Resource[] | null>(null);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    api<Resource[]>('resources').then((result) => {
      if (!alive) return;
      if (result.ok && result.data) setList(result.data);
      else ctx.toast(`Scripts unavailable: ${fail(result.error)}`, 'error');
    });
    return () => {
      alive = false;
    };
  }, []);

  if (!list)
    return (
      <div className={styles.page}>
        <Spinner label="Loading scripts" />
      </div>
    );

  const act = async (resource: Resource, action: 'start' | 'stop' | 'restart') => {
    if (busy) return;
    if (
      action !== 'start' &&
      !(await ctx.ask({
        title: `${action === 'stop' ? 'Stop' : 'Restart'} ${resource.name}?`,
        message: 'Players using this script are affected right away.',
        confirmLabel: action === 'stop' ? 'Stop' : 'Restart',
        danger: true,
      }))
    )
      return;
    setBusy(true);
    const result = await api<Resource[]>('resource', { name: resource.name, action });
    setBusy(false);
    if (!result.ok || !result.data) {
      playSound('error');
      ctx.toast(fail(result.error), 'error');
      return;
    }
    playSound('success');
    setList(result.data);
    ctx.toast(`${resource.name}: ${action} done`, 'success');
  };

  const text = query.trim().toLowerCase();
  const shown = text ? list.filter((r) => r.name.toLowerCase().includes(text)) : list;
  const running = list.filter((r) => r.state === 'started').length;

  const nodes: OrbitNode[] = shown.map((resource): OrbitNode => {
    const on = resource.state === 'started';
    const status = STATES[resource.state] ?? resource.state;
    const sub = `${status}${resource.version ? ` · v${resource.version}` : ''}${resource.locked ? ' · Protected' : ''}`;
    if (resource.locked)
      return {
        key: resource.name,
        label: resource.name,
        icon: 'lock',
        flag: on ? 'live' : 'danger',
        sub,
        locked: true,
      };
    return {
      key: resource.name,
      label: resource.name,
      icon: 'box',
      flag: on ? 'live' : 'danger',
      sub,
      actions: on
        ? [
            { name: 'Restart', icon: 'refresh', disabled: busy, run: () => act(resource, 'restart') },
            { name: 'Stop', icon: 'power', danger: true, disabled: busy, run: () => act(resource, 'stop') },
          ]
        : [{ name: 'Start', icon: 'play', disabled: busy, run: () => act(resource, 'start') }],
    };
  });

  return (
    <Orbit
      nodes={nodes}
      roster
      empty="No script matches that name"
      head={
        <Scoped className={menu.oScope}>
          <div className={menu.oBar}>
            <div className="eyebrow">
              {running} running / {list.length} scripts
            </div>
            <div className={styles.searchBox}>
              <Icon name="search" size={15} />
              <input
                className={styles.searchInput}
                placeholder="Script name"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              {query && (
                <button type="button" className={styles.clear} onClick={() => setQuery('')}>
                  <Icon name="x" size={13} />
                </button>
              )}
            </div>
          </div>
        </Scoped>
      }
    />
  );
}
