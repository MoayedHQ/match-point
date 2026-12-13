import { useSyncExternalStore } from 'react';

export type Lang = 'en' | 'ar';

const AR: Record<string, string> = {
  Restricted: 'مقيد',
  Connected: 'متصل',
  Offline: 'غير متصل',
  You: 'أنت',
  'Type a frequency': 'اكتب التردد',
  Connect: 'اتصال',
  Leave: 'خروج',
  'Could not join': 'تعذر الاتصال',
  online: 'متصل',
  Radio: 'الراديو',
  only: 'فقط',
  Vol: 'الصوت',
  'This frequency is blocked': 'هذا التردد محظور',
  'This frequency is restricted': 'هذا التردد مقيد',
  'The radio is unavailable right now': 'الراديو غير متاح الحين',
  'Slow down': 'على مهلك',
  'You need a radio in your backpack': 'تحتاج راديو في حقيبتك',
  'Could not join this frequency': 'تعذر الدخول لهذا التردد',
};

let lang: Lang = 'en';
const listeners = new Set<() => void>();

window.addEventListener('message', (event: MessageEvent) => {
  const message = event.data as { app?: string; type?: string; value?: string };
  if (!message || message.app !== '*' || message.type !== 'language') return;
  const next: Lang = message.value === 'ar' ? 'ar' : 'en';
  if (next === lang) return;
  lang = next;
  document.documentElement.lang = next;
  listeners.forEach((listener) => listener());
});

export const isAr = () => lang === 'ar';

export const t = (text: string) => {
  if (lang !== 'ar') return text;
  const clean = text.trim().replace(/[.!]+$/, '');
  return AR[clean] ?? text;
};

export function local<T extends object>(entry: T, field: string): string {
  const record = entry as Record<string, unknown>;
  const ar = record[`${field}Ar`];
  if (lang === 'ar' && typeof ar === 'string' && ar.trim() !== '') return ar;
  return String(record[field] ?? '');
}

export function useLang() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => lang,
  );
}
