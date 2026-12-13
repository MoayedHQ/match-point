import { useRef, useState } from 'react';
import { playSound } from '../../../core/audio';
import type { IconName } from '../../../components/Icon';
import { api, useAdmin } from '../shared';
import { Orbit, type OrbitNode } from './Orbit';
import type { Prompt } from './PromptDialog';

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

export function MainMenu({ initialMode, prompt }: { initialMode: Mode; prompt: (value: Prompt) => void }) {
  const ctx = useAdmin();
  const [mode, setMode] = useState<Mode>(initialMode);
  const busy = useRef(false);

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
      title: 'Myself',
      options: [
        {
          name: 'Heal',
          label: 'Restores your health',
          icon: 'heart',
          permission: 'player.heal',
          run: () => tool('heal'),
        },
        {
          name: 'Revive',
          label: 'Get back up instantly',
          icon: 'refresh',
          permission: 'player.revive',
          run: () => tool('revive'),
        },
        {
          name: 'Appearance',
          label: 'Change your own look',
          icon: 'shirt',
          permission: 'player.appearance',
          run: () => tool('appearance'),
        },
        {
          name: 'My profile',
          label: 'Jail, freeze or manage your own inventory for testing',
          icon: 'user',
          run: () => {
            if (ctx.self) ctx.openPlayer(ctx.self);
          },
        },
      ],
    },
    {
      title: 'Heal Everyone',
      single: true,
      options: [
        {
          name: '',
          label: 'Heal and revive all players outside matches',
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

  const nodes: OrbitNode[] = items.map((item) => {
    const first = item.options[0];
    const flag = item.title === 'Player Mode' && mode !== 'normal' ? ('live' as const) : undefined;
    if (item.single)
      return {
        key: item.title,
        label: item.title,
        icon: first.icon,
        text: first.label,
        locked: !allowed(first),
        run: () => runOption(first),
      };
    return {
      key: item.title,
      label: item.title,
      flag,
      actions: item.options.map((option) => ({
        name: option.name,
        text: option.label,
        icon: option.icon,
        locked: !allowed(option),
        run: () => runOption(option),
      })),
    };
  });

  return <Orbit nodes={nodes} open />;
}
