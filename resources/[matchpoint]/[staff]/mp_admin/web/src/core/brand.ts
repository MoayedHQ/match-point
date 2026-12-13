import { useSyncExternalStore } from 'react';

export interface Brand {
  enabled: boolean;
  name: string;
  logo: string;
}

let brand: Brand = { enabled: false, name: '', logo: '' };
const listeners = new Set<() => void>();

export const getBrand = () => brand;

export function onBrand(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

window.addEventListener('message', (event: MessageEvent) => {
  const m = event.data as { app?: string; type?: string; enabled?: unknown; name?: unknown; logo?: unknown };
  if (!m || m.app !== '*' || m.type !== 'brand') return;
  const enabled = m.enabled === true;
  brand = {
    enabled,
    name: enabled && typeof m.name === 'string' ? m.name.slice(0, 40) : '',
    logo: enabled && typeof m.logo === 'string' && /^(https?|nui):\/\//.test(m.logo) ? m.logo : '',
  };
  for (const listener of listeners) listener();
});

export const useBrand = () => useSyncExternalStore(onBrand, getBrand);
