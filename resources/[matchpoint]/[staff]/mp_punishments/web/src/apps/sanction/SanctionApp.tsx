import { useEffect, useRef, useState } from 'react';
import { subscribe } from '../../core/nui';
import { Icon } from '../../components/Icon';
import openUrl from '../../assets/warning_open.mp3';
import pulseUrl from '../../assets/warning_pulse.mp3';
import styles from './sanction.module.css';

interface Warning {
  id: number;
  reason: string;
  author: string;
  isNew: boolean;
  seconds: number;
}

const play = (audio: HTMLAudioElement) => {
  audio.currentTime = 0;
  audio.play().catch(() => undefined);
};

export function SanctionApp({ payload }: { payload: unknown }) {
  const data = payload as Warning;
  const [left, setLeft] = useState(data.seconds);
  const [resets, setResets] = useState(0);
  const [pulse, setPulse] = useState(0);
  const opened = useRef<HTMLAudioElement>();
  const pulsed = useRef<HTMLAudioElement>();

  useEffect(() => {
    opened.current = new Audio(openUrl);
    pulsed.current = new Audio(pulseUrl);
    play(opened.current);
    const unsubscribe = subscribe((message) => {
      if (message.app !== 'sanction' || message.type !== 'data') return;
      if (message.action === 'pulse') {
        setLeft(Number((message.payload as { left: number }).left));
        setPulse((value) => value + 1);
        play(pulsed.current!);
      } else if (message.action === 'reset') {
        setLeft(data.seconds);
        setResets((value) => value + 1);
        setPulse(0);
        pulsed.current!.pause();
        play(opened.current!);
      }
    });
    return () => {
      unsubscribe();
      opened.current?.pause();
    };
  }, []);

  return (
    <div className={styles.root} role="alert">
      {pulse > 0 && <i key={pulse} className={styles.pulse} />}
      <div className={styles.box}>
        <div className={styles.inner}>
          <h1>
            <Icon name="alert" size={44} />
            WARNING
            <Icon name="alert" size={44} />
          </h1>
          <p className={styles.reason} dir="auto">
            {data.reason}
          </p>
          <p className={styles.author}>Warned by: {data.author}</p>
        </div>
        {!data.isNew && <p className={styles.stale}>This warning was issued before you connected to the server.</p>}
      </div>
      <p className={styles.instruction} style={{ fontSize: `${Math.min(1.5, 0.9 + resets * 0.15)}rem` }}>
        Hold <kbd>SPACE</kbd> for {left} {left === 1 ? 'second' : 'seconds'} to dismiss this message.
      </p>
    </div>
  );
}
