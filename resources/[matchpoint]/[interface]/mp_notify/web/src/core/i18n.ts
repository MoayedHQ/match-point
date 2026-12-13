import { useSyncExternalStore } from 'react';

export type Lang = 'en' | 'ar';

const AR: Record<string, string> = {
  'Inventory unavailable right now': 'الحقيبة غير متاحة الحين',
  'Party invite declined': 'انرفضت دعوة الفريق',
  'You joined the party': 'انضميت للفريق',
  'Party is full': 'الفريق مكتمل',
  'Invite expired': 'الدعوة انتهت',
  'The match was cancelled': 'انلغت المباراة',
  'Staff removed you from this match. Your rating was not changed': 'الإدارة طلعتك من المباراة وتقييمك ما تغير',
  'Staff cancelled this match. No rating was changed': 'الإدارة لغت المباراة وما تغير أي تقييم',
  'You can only forfeit during a ranked match': 'ما تقدر تستسلم إلا في مباراة مصنفة',
  'Your team is ahead, you cannot forfeit': 'فريقك متقدم ما تقدر تستسلم',
  'Your team forfeited the match': 'فريقك استسلم',
  'The enemy team forfeited the match': 'فريق العدو استسلم',
  'Ranked match finished': 'انتهت المباراة المصنفة',
  'The shop is still loading. Try again in a moment': 'المتجر للحين يحمل جرب بعد شوي',
  'Coins are not ready yet': 'العملات مو جاهزة للحين',
  'Failed to load your character. Please reconnect': 'تعذر تحميل شخصيتك سو ريكونكت',
  'You are sending messages too fast': 'ترسل رسايل بسرعة',
  'Message was not delivered. Try again': 'الرسالة ما وصلت جرب مرة ثانية',
  'Message could not be sent': 'تعذر إرسال الرسالة',
  'Not available during a match': 'غير متاح أثناء المباراة',
  'Cancel the search first': 'ألغ البحث أولا',
  'Not available while jailed': 'غير متاح وأنت في السجن',
  'Close the editor first': 'أغلق المحرر أولا',
  'Close the character editor first': 'أغلق محرر الشخصية أولا',
  'Not available while dead': 'غير متاح وأنت ميت',
  'You have not spawned yet': 'ما رسبنت للحين',
  'Wardrobe unavailable right now': 'الملابس غير متاحة الحين',
  'You left the server.': 'طلعت من السيرفر.',
  'This frequency is blocked': 'هذا التردد محظور',
  'This frequency is restricted': 'هذا التردد مقيد',
  'The radio is unavailable right now': 'الراديو غير متاح الحين',
  'Slow down': 'على مهلك',
  'You need a radio in your backpack': 'تحتاج راديو في حقيبتك',
  'Could not join this frequency': 'تعذر الدخول لهذا التردد',
  'You were removed from the frequency': 'انطردت من التردد',
  'You were removed by the server security system. If you believe this is a mistake, contact staff':
    'انطردت من نظام حماية السيرفر لو تشوفه غلط كلم الإدارة',
  'You have been released from jail': 'انطلقت من السجن',
  'You are no longer muted': 'انشال عنك الميوت',
  'Reports are unavailable right now': 'البلاغات غير متاحة الحين',
  'You do not have permission to use this command': 'ما عندك صلاحية لهذا الأمر',
  'Player not found': 'اللاعب غير موجود',
  'Target must be online': 'اللاعب لازم يكون متصل',
  'Command failed': 'فشل الأمر',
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

const PREFIX: [string, string][] = [
  ['You received ', 'وصلك '],
  ['Enter a frequency between ', 'اكتب تردد بين '],
  ['You have been permanently banned: ', 'انحظرت نهائيا: '],
];

export function t(text: string) {
  if (lang !== 'ar') return text;
  const clean = text.trim().replace(/[.!]+$/, '');
  const hit = AR[clean];
  if (hit) return hit;
  for (const [en, ar] of PREFIX) {
    if (clean.startsWith(en)) return ar + clean.slice(en.length);
  }
  return text;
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
