import { useState } from 'react';
import { Icon, type IconName } from '../../../components/Icon';
import { playSound } from '../../../core/audio';
import { api, useAdmin } from '../shared';
import menu from '../menu/menu.module.css';

const TOOLS: { id: string; label: string; description: string; icon: IconName; permission: string }[] = [
  {
    id: 'noclip',
    label: 'Noclip',
    description: 'Fly freely, invisible to others',
    icon: 'ghost',
    permission: 'admin.noclip',
  },
  {
    id: 'godmode',
    label: 'God mode',
    description: 'Take no damage outside matches',
    icon: 'shield',
    permission: 'admin.godmode',
  },
  {
    id: 'waypoint',
    label: 'Teleport to waypoint',
    description: 'Jump to your map marker',
    icon: 'pin',
    permission: 'player.teleport',
  },
  { id: 'heal', label: 'Heal myself', description: 'Full health and armor', icon: 'heart', permission: 'player.heal' },
  {
    id: 'revive',
    label: 'Revive myself',
    description: 'Get back up instantly',
    icon: 'refresh',
    permission: 'player.revive',
  },
  {
    id: 'coords',
    label: 'Copy coordinates',
    description: 'Current position and heading',
    icon: 'target',
    permission: 'admin.menu',
  },
  {
    id: 'appearance',
    label: 'Open appearance editor',
    description: 'Change your own look',
    icon: 'shirt',
    permission: 'player.appearance',
  },
];

export function Tools() {
  const ctx = useAdmin();
  const [coords, setCoords] = useState<string | null>(null);

  const run = async (id: string) => {
    playSound('select');
    const result = await api<{ text?: string; message?: string }>('tool', { name: id });
    if (!result.ok) {
      playSound('error');
      ctx.toast(`${id} failed: ${result.error ?? 'unknown error'}`, 'error');
      return;
    }
    if (result.data?.text) setCoords(result.data.text);
    if (result.data?.message) ctx.toast(result.data.message, 'success');
  };

  const tools = TOOLS.filter((t) => ctx.can(t.permission));

  return (
    <ul className={`${menu.qGrid} ${menu.qFill}`}>
      {tools.map((t, index) => (
        <li key={t.id} className={`${menu.qCard} ${menu.qHover}`} style={{ animationDelay: `${60 + index * 45}ms` }}>
          <div className={menu.qTop}>
            <span className={menu.qIcon}>
              <Icon name={t.icon} size={24} />
            </span>
            <span className={menu.qNum}>{String(index + 1).padStart(2, '0')}</span>
          </div>
          <h3 className={menu.qTitle}>{t.label}</h3>
          <p className={menu.qDesc}>{t.description}</p>
          <div className={menu.qOpts}>
            {t.id === 'coords' && coords && (
              <input className="input mono" readOnly value={coords} onFocus={(e) => e.target.select()} />
            )}
            <button type="button" className={`${menu.qOpt} ${menu.qRun}`} onClick={() => run(t.id)}>
              <Icon name={t.icon} size={16} />
              <span>Run</span>
              <Icon name="chevronRight" size={14} />
            </button>
          </div>
        </li>
      ))}
      {ctx.self && (
        <li className={`${menu.qCard} ${menu.qHover}`} style={{ animationDelay: `${60 + tools.length * 45}ms` }}>
          <div className={menu.qTop}>
            <span className={menu.qIcon}>
              <Icon name="user" size={24} />
            </span>
            <span className={menu.qNum}>{String(tools.length + 1).padStart(2, '0')}</span>
          </div>
          <h3 className={menu.qTitle}>My profile</h3>
          <p className={menu.qDesc}>Jail, freeze or manage your own inventory for testing</p>
          <div className={menu.qOpts}>
            <button type="button" className={`${menu.qOpt} ${menu.qRun}`} onClick={() => ctx.openPlayer(ctx.self!)}>
              <Icon name="user" size={16} />
              <span>Open</span>
              <Icon name="chevronRight" size={14} />
            </button>
          </div>
        </li>
      )}
    </ul>
  );
}
