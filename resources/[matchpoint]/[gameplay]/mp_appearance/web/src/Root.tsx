import { useEffect, useState } from 'react';
import { subscribe } from './core/nui';
import { playSound } from './core/audio';
import { AppearanceApp } from './apps/appearance/AppearanceApp';

type Windowed = 'appearance';

interface AppState {
  open: boolean;
  nonce: number;
  payload: unknown;
}

const initial: Record<Windowed, AppState> = {
  appearance: { open: false, nonce: 0, payload: null },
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

  return <>{apps.appearance.open && <AppearanceApp key={apps.appearance.nonce} payload={apps.appearance.payload} />}</>;
}
