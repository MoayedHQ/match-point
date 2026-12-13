import { useEffect, useState } from 'react';
import { subscribe } from './core/nui';
import { playSound } from './core/audio';
import { MenuApp } from './apps/menu/MenuApp';
import { PauseApp } from './apps/pause/PauseApp';

type Windowed = 'menu' | 'pause';

interface AppState {
  open: boolean;
  nonce: number;
  payload: unknown;
}

const initial: Record<Windowed, AppState> = {
  menu: { open: false, nonce: 0, payload: null },
  pause: { open: false, nonce: 0, payload: null },
};

const SILENT = new Set<Windowed>([]);

export function Root() {
  const [apps, setApps] = useState(initial);

  useEffect(
    () =>
      subscribe((message) => {
        const app = message.app as Windowed;
        if (!(app in initial)) return;
        if (message.type === 'open') {
          if (!SILENT.has(app)) playSound('open');
          setApps((s) => ({ ...s, [app]: { open: true, nonce: s[app].nonce + 1, payload: message.payload ?? {} } }));
        } else if (message.type === 'close') {
          setApps((s) => (s[app].open ? { ...s, [app]: { ...s[app], open: false } } : s));
        }
      }),
    [],
  );

  return (
    <>
      {apps.menu.open && <MenuApp key={apps.menu.nonce} payload={apps.menu.payload} />}
      {apps.pause.open && <PauseApp key={apps.pause.nonce} payload={apps.pause.payload} />}
    </>
  );
}
