import { useSyncExternalStore } from 'react';

export type Lang = 'en' | 'ar';

const AR: Record<string, string> = {
  Shop: 'المتجر',
  Coins: 'العملات',
  coins: 'عملة',
  'Top coins': 'الأعلى عملات',
  'Weapon skin': 'سكن سلاح',
  'Kill effect': 'تأثير قتل',
  'Name color': 'لون الاسم',
  Car: 'سيارة',
  Equipped: 'مستخدم',
  Owned: 'مملوك',
  Unequip: 'إلغاء الاستخدام',
  Equip: 'استخدام',
  'Keep holding': 'استمر بالضغط',
  Purchase: 'شراء',
  'Hold the button to confirm': 'اضغط مطولا على الزر للتأكيد',
  'Nothing here yet': 'ما فيه شي هنا للحين',
  'No one is on the board yet': 'ما فيه أحد في اللوحة للحين',
  'You do not have enough coins': 'عملاتك ما تكفي',
  'You already own this': 'تملكه من قبل',
  'Buy it first': 'اشتره أولا',
  'Wait for the last purchase': 'انتظر آخر عملية شراء',
  'The shop is still loading': 'المتجر للحين يحمل',
  'Slow down': 'على مهلك',
  'Server did not respond': 'السيرفر ما رد',
  'Action failed': 'فشل الإجراء',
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

export const t = (text: string) => (lang === 'ar' ? (AR[text] ?? text) : text);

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
