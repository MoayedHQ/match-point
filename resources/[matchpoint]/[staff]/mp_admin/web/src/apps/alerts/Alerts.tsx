import { useEffect, useState } from 'react';
import { call, inGame, subscribe } from '../../core/nui';
import { Icon, type IconName } from '../../components/Icon';
import announcementUrl from '../../assets/announcement.mp3';
import messageUrl from '../../assets/message.mp3';
import styles from './alerts.module.css';

type Level = 'info' | 'success' | 'error' | 'warning';
interface Snack {
  id: number;
  level: Level;
  text: string;
  place: 'top' | 'bottom';
  kind?: 'announcement' | 'message';
  author?: string;
  duration?: number;
}
interface Persistent {
  key: string;
  level: Level;
  text: string;
}

const ICONS: Record<Level, IconName> = { info: 'info', success: 'check', error: 'alert', warning: 'alert' };
const SNACK_MS = 5000;
const listeners = new Set<(level: Level, text: string) => void>();
let sequence = 0;

const readingMs = (text: string) => Math.min(30, Math.max(7.5, (text.length / 5.5) * 0.4)) * 1000;

export function pushSnack(text: string, level: Level = 'info') {
  const local = () => listeners.forEach((listener) => listener(level, text));
  if (!inGame()) {
    local();
    return;
  }
  call('admin', 'notify', { message: text, type: level }).then((result) => {
    if (!result.ok) local();
  });
}

function play(url: string) {
  new Audio(url).play().catch(() => undefined);
}

export function Alerts() {
  const [snacks, setSnacks] = useState<Snack[]>([]);
  const [persistent, setPersistent] = useState<Persistent[]>([]);

  useEffect(() => {
    const add = (snack: Omit<Snack, 'id'>, duration: number) => {
      const id = ++sequence;
      setSnacks((list) => [...list.slice(-4), { ...snack, id }]);
      window.setTimeout(() => setSnacks((list) => list.filter((s) => s.id !== id)), duration);
    };
    const onSnack = (level: Level, text: string) => add({ level, text, place: 'bottom' }, SNACK_MS);
    listeners.add(onSnack);
    const unsubscribe = subscribe((message) => {
      if (message.app !== 'alerts') return;
      if (message.action === 'announcement') {
        const data = message.payload as { kind: 'announcement' | 'message'; author: string; text: string };
        const direct = data.kind === 'message';
        play(direct ? messageUrl : announcementUrl);
        const duration = readingMs(data.text) * (direct ? 2 : 1);
        add({ level: 'info', text: data.text, place: 'top', kind: data.kind, author: data.author, duration }, duration);
      } else if (message.action === 'alert') {
        const data = message.payload as { key: string; level: Level; text?: string };
        setPersistent((list) => {
          const rest = list.filter((item) => item.key !== data.key);
          return data.text ? [...rest, { key: data.key, level: data.level, text: data.text }] : rest;
        });
      }
    });
    return () => {
      listeners.delete(onSnack);
      unsubscribe();
    };
  }, []);

  const render = (snack: Snack) =>
    snack.kind ? (
      <div
        key={snack.id}
        className={`${styles.cast} ${snack.kind === 'message' ? styles.castDirect : ''}`}
        role="status"
      >
        <span className={styles.castIcon}>
          <Icon name={snack.kind === 'message' ? 'send' : 'megaphone'} size={20} />
        </span>
        <div className={styles.castBody}>
          <strong>
            {snack.kind === 'message' ? `DM from admin ${snack.author}` : `Server Announcement by ${snack.author}`}
          </strong>
          <p dir="auto">{snack.text}</p>
        </div>
        <i className={styles.castTimer} style={{ animationDuration: `${snack.duration ?? SNACK_MS}ms` }} />
      </div>
    ) : (
      <div key={snack.id} className={`${styles.snack} ${styles[snack.level]}`} role="status">
        <Icon name={ICONS[snack.level]} size={18} />
        <div dir="auto">{snack.text}</div>
      </div>
    );

  return (
    <>
      <div className={`${styles.stack} ${styles.top}`}>
        {persistent.map((item) => (
          <div key={item.key} className={`${styles.snack} ${styles[item.level]}`} role="status">
            <Icon name={ICONS[item.level]} size={18} />
            <div>{item.text}</div>
          </div>
        ))}
        {snacks.filter((s) => s.place === 'top').map(render)}
      </div>
      <div className={`${styles.stack} ${styles.bottom}`}>{snacks.filter((s) => s.place === 'bottom').map(render)}</div>
    </>
  );
}
