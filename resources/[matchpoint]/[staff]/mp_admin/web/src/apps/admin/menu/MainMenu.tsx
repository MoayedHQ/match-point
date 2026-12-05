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
const HINT_MS = 7000;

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
  const [hint, setHint] = useState(false);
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
  const activate = (item: Item) => {
    const option = optionOf(item);
    if (!allowed(option)) {
      playSound('error');
      ctx.toast('You do not have this permission.', 'error');
      return;
    }
    playSound('select');
    option.run();
  };

  useEffect(() => {
    if (blocked) return undefined;
    const onKey = (event: KeyboardEvent) => {
      const item = items[row];
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        setRow((value) => (value + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length);
        playSound('navigate');
      } else if ((event.key === 'ArrowRight' || event.key === 'ArrowLeft') && !item.single) {
        const step = event.key === 'ArrowRight' ? 1 : -1;
        setPicked((value) => ({
          ...value,
          [item.title]: ((value[item.title] ?? 0) + step + item.options.length) % item.options.length,
        }));
        playSound('navigate');
      } else if (event.key === 'Enter') {
        if (!event.repeat) activate(item);
      } else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const label = optionOf(items[row]).label;
  useEffect(() => {
    setHint(true);
    const timer = window.setTimeout(() => setHint(false), HINT_MS);
    return () => window.clearTimeout(timer);
  }, [label]);
  useEffect(() => {
    list.current?.children[row]?.scrollIntoView({ block: 'nearest' });
  }, [row]);

  return (
    <>
      <ul ref={list} className={styles.items}>
        {items.map((item, index) => {
          const option = optionOf(item);
          const on = item.title === 'Player Mode' && mode !== 'normal';
          return (
            <li key={item.title}>
              <button
                type="button"
                tabIndex={-1}
                className={`${styles.item} ${index === row ? styles.selected : ''} ${allowed(option) ? '' : styles.locked}`}
                onClick={() => {
                  setRow(index);
                  activate(item);
                }}
              >
                <span className={styles.itemIcon}>
                  <Icon name={option.icon} size={22} />
                </span>
                <span className={styles.itemText}>
                  {item.title}
                  {!item.single && (
                    <>
                      : <em>{option.name}</em>
                    </>
                  )}
                </span>
                {on && <i className={styles.active} title="A player mode is active" />}
                {!item.single && (
                  <span className={styles.arrows}>
                    <Icon name="chevronLeft" size={14} />
                    <Icon name="chevronRight" size={14} />
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      <div className={styles.hint} style={{ opacity: hint && !blocked ? 1 : 0 }}>
        {label}
      </div>
    </>
  );
}
