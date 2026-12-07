import { useEffect, useRef, useState } from 'react';
import { playSound } from '../../../core/audio';
import { Icon, type IconName } from '../../../components/Icon';
import { api, useAdmin } from '../shared';
import type { Prompt } from './PromptDialog';
import styles from './menu.module.css';

type Mode = 'noclip' | 'godmode' | 'superjump' | 'normal';
interface Option {
  name: string;
  label: string;
  icon: IconName;
  permission?: string;
  run: () => void;
}
interface Item {
  title: string;
  options: Option[];
  single?: boolean;
}

const VEHICLE_SHORTCUTS: Record<string, string[]> = {
  car: ['comet2', 'coquette', 'trophytruck', 'issi5', 'f620', 'nero', 'sc1', 'toros', 'tyrant'],
  bike: ['esskey', 'nemesis', 'sanchez'],
  heli: ['buzzard2', 'volatus'],
  boat: ['dinghy', 'toro2'],
};
const COLUMNS = 4;

export function MainMenu({
  initialMode,
  prompt,
  blocked,
}: {
  initialMode: Mode;
  prompt: (value: Prompt) => void;
  blocked: boolean;
}) {
  const ctx = useAdmin();
  const [row, setRow] = useState(0);
  const [picked, setPicked] = useState<Record<string, number>>({});
  const [mode, setMode] = useState<Mode>(initialMode);
  const busy = useRef(false);
  const list = useRef<HTMLUListElement>(null);

  const send = async (action: string, data: Record<string, unknown> = {}) => {
    if (busy.current) return;
    busy.current = true;
    const result = await api<{ message?: string; mode?: Mode }>('menu', { action, ...data });
    busy.current = false;
    if (!result.ok) {
      ctx.toast(result.error ?? 'An unknown error occurred.', 'error');
      return;
    }
    if (result.data?.mode) setMode(result.data.mode);
    if (result.data?.message) ctx.toast(result.data.message, 'success');
  };
  const tool = async (name: string) => {
    const result = await api<{ message?: string }>('tool', { name });
    ctx.toast(
      result.ok ? (result.data?.message ?? 'Done') : (result.error ?? 'An unknown error occurred.'),
      result.ok ? 'success' : 'error',
    );
  };

  const copyCoords = async () => {
    const result = await api<{ text: string }>('tool', { name: 'coords' });
    if (!result.ok || !result.data) {
      ctx.toast(result.error ?? 'An unknown error occurred.', 'error');
      return;
    }
    const field = document.createElement('textarea');
    field.value = result.data.text;
    document.body.append(field);
    field.select();
    const copied = document.execCommand('copy');
    field.remove();
    ctx.toast(copied ? 'Copied to clipboard.' : result.data.text, copied ? 'success' : 'info');
  };

  const modeOption = (value: Mode, name: string, label: string, icon: IconName, permission?: string): Option => ({
    name,
    label,
    icon,
    permission,
    run: () => send('mode', { mode: value }),
  });

  const items: Item[] = [
    {
      title: 'Player Mode',
      options: [
        modeOption('noclip', 'NoClip', 'Fly around', 'ghost', 'admin.noclip'),
        modeOption('godmode', 'God', 'Invincible', 'shield', 'admin.godmode'),
        modeOption(
          'superjump',
          'Super Jump',
          'Toggle super jump mode, the player will also run faster',
          'arrowUp',
          'admin.noclip',
        ),
        modeOption('normal', 'Normal', 'Default mode', 'user'),
      ],
    },
    {
      title: 'Teleport',
      options: [
        {
          name: 'Waypoint',
          label: 'Go to waypoint set',
          icon: 'pin',
          permission: 'player.teleport',
          run: () => tool('waypoint'),
        },
        {
          name: 'Coords',
          label: 'Go to specified coords',
          icon: 'compass',
          permission: 'player.teleport',
          run: () =>
            prompt({
              title: 'Teleport',
              description: 'Provide coordinates in an x, y, z format to go through the wormhole.',
              placeholder: '340, 480, 12',
              onSubmit: (value) => {
                const [x, y, z] = Array.from(value.matchAll(/-?\d{1,5}(?:\.\d+)?/g), (m) => Number.parseFloat(m[0]));
                if (x === undefined || y === undefined) {
                  ctx.toast('Invalid coordinates. Must be in the format of: 111, 222, 33', 'error');
                  return;
                }
                send('teleport', { x, y, z: z ?? 0 });
              },
            }),
        },
        {
          name: 'Back',
          label: 'Go back to last location',
          icon: 'rotateLeft',
          permission: 'player.teleport',
          run: () => send('teleportBack'),
        },
        { name: 'Copy Coords', label: 'Copy coords to clipboard.', icon: 'copy', run: copyCoords },
      ],
    },
    {
      title: 'Vehicle',
      options: [
        {
          name: 'Spawn',
          label: 'Spawn vehicle by model name',
          icon: 'car',
          permission: 'admin.vehicle',
          run: () =>
            prompt({
              title: 'Spawn vehicle',
              description: 'Enter in the model name of the vehicle you want to spawn.',
              placeholder: 'any vehicle model or car, bike, heli, boat',
              suggestions: Object.keys(VEHICLE_SHORTCUTS),
              onSubmit: (value) => {
                const choices = VEHICLE_SHORTCUTS[value.toLowerCase()];
                send('vehicleSpawn', {
                  model: choices ? choices[Math.floor(Math.random() * choices.length)] : value.toLowerCase(),
                });
              },
            }),
        },
        {
          name: 'Fix',
          label: 'Fix the current vehicle',
          icon: 'settings',
          permission: 'admin.vehicle',
          run: () => send('vehicleFix'),
        },
        {
          name: 'Delete',
          label: 'Delete the current vehicle',
          icon: 'trash',
          permission: 'admin.vehicle',
          run: () => send('vehicleDelete'),
        },
        {
          name: 'Boost',
          label: 'Boost the car to achieve max fun (and maybe speed)',
          icon: 'bolt',
          permission: 'admin.vehicle',
          run: () => send('vehicleBoost'),
        },
      ],
    },
    {
      title: 'Heal',
      options: [
        {
          name: 'Myself',
          label: 'Restores your health',
          icon: 'heart',
          permission: 'player.heal',
          run: () => tool('heal'),
        },
        {
          name: 'Everyone',
          label: 'Will heal & revive all players outside matches',
          icon: 'users',
          permission: 'player.heal',
          run: () => send('healAll'),
        },
      ],
    },
    {
      title: 'Send Announcement',
      single: true,
      options: [
        {
          name: '',
          label: 'Send an announcement to all online players.',
          icon: 'megaphone',
          permission: 'server.announce',
          run: () =>
            prompt({
              title: 'Send Announcement',
              description: 'Send an announcement to all online players.',
              placeholder: 'Your announcement...',
              maxLength: 500,
              onSubmit: (text) => send('announce', { text }),
            }),
        },
      ],
    },
    {
      title: 'Reset World Area',
      single: true,
      options: [
        {
          name: '',
          label: 'Reset a specified world area to its default state',
          icon: 'refresh',
          permission: 'admin.clearArea',
          run: () =>
            prompt({
              title: 'Reset World Area',
              description:
                'Please enter the radius where you wish to reset entities in (0-300). This will not clear entities spawned server side.',
              placeholder: '300',
              suggestions: ['50', '150', '300'],
              onSubmit: (value) => {
                const radius = /^\d+$/.test(value) ? Number(value) : -1;
                if (radius < 0 || radius > 300) {
                  ctx.toast('Invalid radius input. Try again.', 'error');
                  return;
                }
                send('clearArea', { radius });
              },
            }),
        },
      ],
    },
    {
      title: 'Toggle Player Blips',
      single: true,
      options: [
        {
          name: '',
          label: 'Show all players on the map. Not allowed during ranked matches',
          icon: 'pin',
          permission: 'admin.blips',
          run: () => {
            void send('blips');
          },
        },
      ],
    },
    {
      title: 'Toggle Player IDs',
      single: true,
      options: [
        {
          name: '',
          label: 'Toggle showing player IDs above the head of all nearby players',
          icon: 'idCard',
          permission: 'identity.overhead.staff',
          run: () => {
            void send('ids');
          },
        },
      ],
    },
  ];

  const optionOf = (item: Item) => item.options[picked[item.title] ?? 0];
  const allowed = (option: Option) => !option.permission || ctx.can(option.permission);
  const runOption = (option: Option) => {
    if (!allowed(option)) {
      playSound('error');
      ctx.toast('You do not have this permission.', 'error');
      return;
    }
    playSound('select');
    option.run();
  };
  const move = (step: number) => {
    setRow((value) => (value + step + items.length) % items.length);
    playSound('navigate');
  };

  useEffect(() => {
    if (blocked) return undefined;
    const onKey = (event: KeyboardEvent) => {
      const item = items[row];
      if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
        move(event.key === 'ArrowRight' ? 1 : -1);
      } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        const step = event.key === 'ArrowDown' ? 1 : -1;
        if (item.single) {
          move(step * COLUMNS);
        } else {
          setPicked((value) => ({
            ...value,
            [item.title]: ((value[item.title] ?? 0) + step + item.options.length) % item.options.length,
          }));
          playSound('navigate');
        }
      } else if (event.key === 'Enter') {
        if (!event.repeat) runOption(optionOf(item));
      } else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  useEffect(() => {
    list.current?.children[row]?.scrollIntoView({ block: 'nearest' });
  }, [row]);

  return (
    <ul ref={list} className={styles.qGrid}>
      {items.map((item, index) => {
        const current = optionOf(item);
        const on = item.title === 'Player Mode' && mode !== 'normal';
        return (
          <li
            key={item.title}
            className={`${styles.qCard} ${index === row ? styles.qCardOn : ''}`}
            style={{ animationDelay: `${60 + index * 45}ms` }}
            onMouseEnter={() => setRow(index)}
          >
            <div className={styles.qTop}>
              <span className={styles.qIcon}>
                <Icon name={current.icon} size={24} />
              </span>
              {on && <em className={styles.qBadge}>Active</em>}
              <span className={styles.qNum}>{String(index + 1).padStart(2, '0')}</span>
            </div>
            <h3 className={styles.qTitle}>{item.title}</h3>
            <p className={styles.qDesc}>{current.label}</p>
            <div className={styles.qOpts}>
              {item.options.map((option, i) => {
                const picking = !item.single && option === current;
                return (
                  <button
                    key={option.name || item.title}
                    type="button"
                    tabIndex={-1}
                    className={`${styles.qOpt} ${picking ? styles.qOptOn : ''} ${item.single ? styles.qRun : ''} ${allowed(option) ? '' : styles.qLocked}`}
                    onMouseEnter={() => {
                      if (!item.single) setPicked((value) => ({ ...value, [item.title]: i }));
                    }}
                    onClick={() => {
                      setRow(index);
                      if (!item.single) setPicked((value) => ({ ...value, [item.title]: i }));
                      runOption(option);
                    }}
                  >
                    <Icon name={allowed(option) ? option.icon : 'lock'} size={16} />
                    <span>{item.single ? 'Run' : option.name}</span>
                    <Icon name="chevronRight" size={14} />
                  </button>
                );
              })}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
