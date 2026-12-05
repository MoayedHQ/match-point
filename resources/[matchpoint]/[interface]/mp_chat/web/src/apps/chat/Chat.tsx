import { useEffect, useRef } from 'react';
import { subscribe } from '../../core/nui';
import { ChatEngine, MAX_LENGTH, REASON_LENGTH } from './engine';
import styles from './chat.module.css';

export function Chat() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const reason = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!canvas.current || !input.current || !reason.current) return undefined;
    const engine = new ChatEngine(canvas.current, input.current, reason.current);
    const off = subscribe((message) => {
      if (message.app === 'chat') engine.receive(message);
    });
    return () => {
      off();
      engine.dispose();
    };
  }, []);

  return (
    <>
      <input
        ref={input}
        className={styles.field}
        dir="auto"
        maxLength={MAX_LENGTH}
        tabIndex={-1}
        autoComplete="off"
        spellCheck={false}
        aria-label="Chat message"
      />
      <input
        ref={reason}
        className={styles.field}
        dir="auto"
        maxLength={REASON_LENGTH}
        tabIndex={-1}
        autoComplete="off"
        spellCheck={false}
        aria-label="Reason"
      />
      <canvas ref={canvas} className={styles.canvas} />
    </>
  );
}
