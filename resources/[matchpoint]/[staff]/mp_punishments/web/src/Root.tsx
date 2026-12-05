import { useEffect, useState } from 'react';
import { subscribe } from './core/nui';
import { SanctionApp } from './apps/sanction/SanctionApp';

type Windowed = 'sanction';

interface AppState {
  open: boolean;
  nonce: number;
  payload: unknown;
}

const initial: Record<Windowed, AppState> = {
  sanction: { open: false, nonce: 0, payload: null },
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

  return <>{apps.sanction.open && <SanctionApp key={apps.sanction.nonce} payload={apps.sanction.payload} />}</>;
}
