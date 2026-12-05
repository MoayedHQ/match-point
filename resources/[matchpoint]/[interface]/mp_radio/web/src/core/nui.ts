export type AppName =
  | 'notify'
  | 'appearance'
  | 'inventory'
  | 'admin'
  | 'jail'
  | 'lobby'
  | 'match'
  | 'menu'
  | 'chat'
  | 'sanction'
  | 'storm'
  | 'shop'
  | 'report'
  | 'alerts'
  | 'radio';

export interface Incoming {
  app: AppName;
  type: 'open' | 'close' | 'data';
  action?: string;
  payload?: unknown;
}

export interface Result<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
}

const resource: string =
  (window as unknown as { GetParentResourceName?: () => string }).GetParentResourceName?.() ?? 'browser';

export const inGame = () =>
  Boolean((window as unknown as { invokeNative?: unknown }).invokeNative) || resource !== 'browser';

export async function nui<T = unknown>(endpoint: string, body: unknown = {}): Promise<T | null> {
  try {
    const response = await fetch(`https://${resource}/${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      body: JSON.stringify(body),
    });
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

export async function call<T = unknown>(app: AppName, action: string, data?: unknown): Promise<Result<T>> {
  const response = await nui<{ ok: boolean; result?: unknown; error?: string }>('mp', { app, action, data });
  if (!response || !response.ok) return { ok: false, error: response?.error ?? 'unavailable' };
  const result = response.result;
  if (Array.isArray(result)) {
    return result[0] === true
      ? { ok: true, data: result[1] as T }
      : { ok: false, error: String(result[1] ?? 'failed') };
  }
  if (result && typeof result === 'object' && 'ok' in (result as object)) {
    const r = result as { ok: boolean; data?: T; error?: string };
    return { ok: r.ok === true, data: r.data, error: r.error };
  }
  return { ok: true, data: result as T };
}

type Listener = (message: Incoming) => void;
const listeners = new Set<Listener>();

export function subscribe(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

window.addEventListener('message', (event: MessageEvent) => {
  const message = event.data as Incoming;
  if (!message || typeof message.app !== 'string' || typeof message.type !== 'string') return;
  for (const listener of listeners) listener(message);
});
