import { useEffect, useState } from 'react';
import { subscribe } from '../../core/nui';
import { t } from '../../core/i18n';
import { playNotifySound, preloadNotifySounds } from '../../core/audio';
import { Icon, type IconName } from '../../components/Icon';
import styles from './notify.module.css';

type Kind = 'info' | 'success' | 'error' | 'warning';

interface Toast {
  id: number;
  message: string;
  type: Kind;
  duration: number;
  leaving: boolean;
}

const ICONS: Record<Kind, IconName> = { info: 'info', success: 'check', error: 'alert', warning: 'alert' };
let sequence = 0;

export function Notify() {
  const [toasts, setToasts] = useState<Toast[]>([]);

  useEffect(() => preloadNotifySounds(), []);

  useEffect(
    () =>
      subscribe((message) => {
        if (message.app !== 'notify' || message.action !== 'push') return;
        const payload = message.payload as { message?: string; type?: Kind; duration?: number };
        if (!payload || typeof payload.message !== 'string') return;
        const type: Kind = ['info', 'success', 'error', 'warning'].includes(payload.type ?? '')
          ? payload.type!
          : 'info';
        const id = ++sequence;
        const duration = Math.min(Math.max(Number(payload.duration) || 4500, 1000), 15000);
        playNotifySound(type);
        setToasts((list) => [...list.slice(-4), { id, message: t(payload.message!), type, duration, leaving: false }]);
        window.setTimeout(
          () => setToasts((list) => list.map((t) => (t.id === id ? { ...t, leaving: true } : t))),
          duration,
        );
        window.setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), duration + 260);
      }),
    [],
  );

  return (
    <div className={styles.stack}>
      {toasts.map((toast) => (
        <div key={toast.id} className={`${styles.toast} ${toast.leaving ? styles.leaving : ''}`}>
          <span className={styles.icon}>
            <Icon name={ICONS[toast.type]} size={20} />
          </span>
          <span className={styles.text} dir="auto">
            {toast.message}
          </span>
          <span className={styles.timer} style={{ animationDuration: `${toast.duration}ms` }} />
        </div>
      ))}
    </div>
  );
}
