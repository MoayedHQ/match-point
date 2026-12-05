import { useState } from 'react';
import { Icon, type IconName } from '../../../components/Icon';
import { playSound } from '../../../core/audio';
import { api, Card, useAdmin } from '../shared';
import styles from '../admin.module.css';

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

  return (
    <div className={styles.page}>
      <header className={styles.pageHead}>
        <div>
          <div className="eyebrow">Testing and moderation helpers</div>
          <h1 className={styles.pageTitle}>Self tools</h1>
        </div>
      </header>
      <div className={styles.toolGrid}>
        {TOOLS.filter((t) => ctx.can(t.permission)).map((t) => (
          <button key={t.id} type="button" className={styles.tool} onClick={() => run(t.id)}>
            <span className={styles.toolIcon}>
              <Icon name={t.icon} size={18} />
            </span>
            <span className={styles.toolLabel}>{t.label}</span>
            <span className={styles.toolDesc}>{t.description}</span>
          </button>
        ))}
      </div>
      {coords && (
        <Card title="Coordinates" icon="target">
          <input className="input mono" readOnly value={coords} onFocus={(e) => e.target.select()} />
        </Card>
      )}
      {ctx.self && (
        <Card title="My profile" icon="user">
          <p className={styles.note}>Open your own profile to jail, freeze or manage your inventory for testing.</p>
          <button type="button" className="btn btn-primary" onClick={() => ctx.openPlayer(ctx.self!)}>
            <Icon name="user" size={14} /> Open my profile
          </button>
        </Card>
      )}
    </div>
  );
}
