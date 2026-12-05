import { useEffect, useState } from 'react';
import { subscribe } from './core/nui';
import { playSound } from './core/audio';
import { AdminApp } from './apps/admin/AdminApp';
import { StormApp } from './apps/storm/StormApp';
import { Alerts } from './apps/alerts/Alerts';

type Windowed = 'admin' | 'storm';

interface AppState {
  open: boolean;
  nonce: number;
  payload: unknown;
}

const initial: Record<Windowed, AppState> = {
  admin: { open: false, nonce: 0, payload: null },
  storm: { open: false, nonce: 0, payload: null },
};

const SILENT = new Set<Windowed>(['storm']);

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
      {apps.admin.open && <AdminApp key={apps.admin.nonce} payload={apps.admin.payload} />}
      {apps.storm.open && <StormApp key={apps.storm.nonce} payload={apps.storm.payload} />}
      <Alerts />
    </>
  );
}
