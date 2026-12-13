import { useEffect, useState } from 'react';
import { subscribe } from './core/nui';
import { playSound } from './core/audio';
import { InviteCanvas, LobbyCanvas, MatchCanvas } from './apps/lobby/Scenes';

type Windowed = 'lobby' | 'match' | 'invite';

interface AppState {
  open: boolean;
  nonce: number;
  payload: unknown;
}

const initial: Record<Windowed, AppState> = {
  lobby: { open: false, nonce: 0, payload: null },
  match: { open: false, nonce: 0, payload: null },
  invite: { open: false, nonce: 0, payload: null },
};

const SILENT = new Set<Windowed>(['match']);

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
      {apps.lobby.open && <LobbyCanvas key={apps.lobby.nonce} payload={apps.lobby.payload} />}
      {apps.match.open && <MatchCanvas key={apps.match.nonce} payload={apps.match.payload} />}
      {apps.invite.open && <InviteCanvas key={apps.invite.nonce} payload={apps.invite.payload} />}
    </>
  );
}
