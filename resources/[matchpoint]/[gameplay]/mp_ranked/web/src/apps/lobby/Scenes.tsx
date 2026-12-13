import { useEffect, useRef } from 'react';
import { subscribe } from '../../core/nui';
import { LobbyScene } from './lobby';
import { MatchScene } from './match';
import { InviteScene } from './invite';
import styles from './scene.module.css';

export function LobbyCanvas({ payload }: { payload: unknown }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!canvas.current || !input.current) return undefined;
    const scene = new LobbyScene(canvas.current, input.current, payload);
    const off = subscribe((message) => {
      if (message.app === 'lobby') scene.receive(message);
    });
    return () => {
      off();
      scene.dispose();
    };
  }, [payload]);

  return (
    <>
      <input
        ref={input}
        className={styles.field}
        maxLength={32}
        tabIndex={-1}
        autoComplete="off"
        spellCheck={false}
        aria-label="Player ID"
      />
      <canvas ref={canvas} className={styles.canvas} />
    </>
  );
}

export function MatchCanvas({ payload }: { payload: unknown }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!canvas.current) return undefined;
    const scene = new MatchScene(canvas.current, payload);
    const off = subscribe((message) => {
      if (message.app === 'match') scene.receive(message);
    });
    return () => {
      off();
      scene.dispose();
    };
  }, [payload]);

  return <canvas ref={canvas} className={styles.canvas} />;
}

export function InviteCanvas({ payload }: { payload: unknown }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!canvas.current) return undefined;
    const scene = new InviteScene(canvas.current, payload);
    return () => scene.dispose();
  }, [payload]);

  return <canvas ref={canvas} className={styles.canvas} />;
}
