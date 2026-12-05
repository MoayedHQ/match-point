import { useEffect, useState } from 'react';
import { subscribe } from './core/nui';
import { JailApp } from './apps/jail/JailApp';

type Windowed = 'jail';

interface AppState {
  open: boolean;
  nonce: number;
  payload: unknown;
}

const initial: Record<Windowed, AppState> = {
  jail: { open: false, nonce: 0, payload: null },
};

export function Root() {
  const [apps, setApps] = useState(initial);

  useEffect(
    () =>
      subscribe((message) => {
        const app = message.app as Windowed;
        if (!(app in initial)) return;
        if (message.type === 'open') {
          setApps((s) => ({ ...s, [app]: { open: true, nonce: s[app].nonce + 1, payload: message.payload ?? {} } }));
        } else if (message.type === 'close') {
          setApps((s) => (s[app].open ? { ...s, [app]: { ...s[app], open: false } } : s));
        }
      }),
    [],
  );

  return <>{apps.jail.open && <JailApp key={apps.jail.nonce} payload={apps.jail.payload} />}</>;
}
