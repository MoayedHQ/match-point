import { useSyncExternalStore } from 'react';

export type Lang = 'en' | 'ar';

const AR: Record<string, string> = {
  Inventory: 'الحقيبة',
  Close: 'إغلاق',
  Weight: 'الوزن',
  'Quick slots': 'الخانات السريعة',
  Backpack: 'الشنطة',
  Count: 'العدد',
  kg: 'كجم',
  ammo: 'الذخيرة',
  'Too heavy': 'ثقيل مرة',
  'Not enough space': 'ما فيه مكان كافي',
  'Stack is full': 'الكومة ممتلئة',
  'Slot is occupied': 'الخانة مشغولة',
  'Slow down': 'على مهلك',
  'Weapons are blocked right now': 'الأسلحة ممنوعة الحين',
  'This item cannot be used': 'ما يمديك تستخدم هذا الغرض',
  'Your shield is already full': 'درعك ممتلئ',
  'Already using an item': 'تستخدم غرض الحين',
  'Player is too far away': 'اللاعب بعيد',
  'Starter items cannot be given away': 'أغراض البداية ما تنعطى',
  'Player unavailable': 'اللاعب غير متاح',
  'Equip a weapon first': 'امسك سلاح أولا',
  'Wrong ammo type': 'نوع الذخيرة غلط',
  'Weapon is full': 'السلاح ممتلئ',
  'Server did not respond': 'السيرفر ما رد',
  'Inventory unavailable': 'الحقيبة غير متاحة',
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
