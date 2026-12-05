import { useEffect, useState } from 'react';
import { subscribe } from './core/nui';
import { playSound, type SoundName } from './core/audio';
import { InventoryApp } from './apps/inventory/InventoryApp';
import { Hotbar } from './apps/inventory/Hotbar';

type Windowed = 'inventory';

interface AppState {
  open: boolean;
  nonce: number;
  payload: unknown;
}

const initial: Record<Windowed, AppState> = {
  inventory: { open: false, nonce: 0, payload: null },
};

const SILENT = new Set<Windowed>([]);

export function Root() {
  const [apps, setApps] = useState(initial);

  useEffect(
    () =>
      subscribe((message) => {
        const app = message.app as Windowed;
        if (!(app in initial)) return;
        if (message.type === 'data' && message.action === 'sound') {
          const name = (message.payload as { name?: string } | null)?.name;
          if (name === 'gulp' || name === 'shield') playSound(name as SoundName);
          return;
        }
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
      {apps.inventory.open && <InventoryApp key={apps.inventory.nonce} payload={apps.inventory.payload} />}
      <Hotbar />
    </>
  );
}
