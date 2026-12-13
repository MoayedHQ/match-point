export type Lang = 'en' | 'ar';

const WORDS: Record<string, string> = {
  Perm: 'دائم',
  Warn: 'تحذير',
  Mute: 'ميوت',
  Ban: 'باند',
  'That message is too old': 'الرسالة قديمة',
  'You cannot block yourself': 'ما تقدر تبلك نفسك',
  'Your block list is full': 'قائمة البلوك ممتلئة',
  'Player is not blocked': 'اللاعب مو مبلوك',
  'You do not have permission': 'ما عندك صلاحية',
  'Slow down': 'على مهلك',
  'Server did not respond': 'السيرفر ما رد',
  'Not available right now': 'غير متاح الحين',
  'Still loading, try again': 'للحين يحمل جرب مرة ثانية',
  'Action failed': 'فشل الإجراء',
  Copied: 'تم النسخ',
  'Copy message': 'نسخ الرسالة',
  'Message copied': 'تم نسخ الرسالة',
  'Block player': 'بلوك اللاعب',
  'Hide their messages': 'إخفاء رسايله',
  'Delete message': 'حذف الرسالة',
  'Reason must be at least 3 characters': 'السبب لازم يكون 3 حروف على الأقل',
  Chat: 'الشات',
  Blocked: 'المبلوكين',
  Cmd: 'أوامر',
  All: 'الكل',
  'Say something...': 'اكتب شي...',
  'Blocked players': 'اللاعبين المبلوكين',
  'You have not blocked anyone': 'ما بلكت أحد',
  Unblock: 'فك البلوك',
  Reason: 'السبب',
  Sending: 'جار الإرسال',
  Cancel: 'إلغاء',
};

const PATTERNS: [RegExp, (...m: string[]) => string][] = [
  [/^Blocked (.+)$/, (_, n) => `تم بلوك ${n}`],
  [/^Unblocked (.+)$/, (_, n) => `تم فك البلوك عن ${n}`],
  [/^Warned (.+)$/, (_, n) => `تم تحذير ${n}`],
  [/^Muted (.+) for (.+)$/, (_, n, d) => `ميوت ${n} لمدة ${d}`],
  [/^Banned (.+) permanently$/, (_, n) => `باند نهائي على ${n}`],
  [/^Banned (.+) for (.+)$/, (_, n, d) => `باند ${n} لمدة ${d}`],
];

const table = new Map(Object.entries(WORDS).map(([k, v]) => [k.toUpperCase(), v]));

let lang: Lang = 'en';
const cache = new Map<string, string>();

export function translate(value: string): string {
  if (lang === 'en' || !value || !/[A-Za-z]/.test(value)) return value;
  const hit = cache.get(value);
  if (hit !== undefined) return hit;
  let out = table.get(value.trim().toUpperCase());
  if (out === undefined) {
    for (const [re, fn] of PATTERNS) {
      const m = value.match(re);
      if (m) {
        out = fn(...m);
        break;
      }
    }
  }
  out ??= value;
  if (cache.size > 2000) cache.clear();
  cache.set(value, out);
  return out;
}

window.addEventListener('message', (event: MessageEvent) => {
  const message = event.data as { app?: string; type?: string; value?: string };
  if (!message || message.app !== '*' || message.type !== 'language') return;
  const next: Lang = message.value === 'ar' ? 'ar' : 'en';
  if (next === lang) return;
  lang = next;
  cache.clear();
  document.documentElement.lang = next;
  const done = () => window.dispatchEvent(new Event('mp:lang'));
  if (next === 'ar' && document.fonts) {
    Promise.all([document.fonts.load("600 20px 'Cairo'", 'ب'), document.fonts.load("700 20px 'Cairo'", 'ب')]).then(
      done,
      done,
    );
  } else done();
});
