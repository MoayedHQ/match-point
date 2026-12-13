export type Lang = 'en' | 'ar';

const WORDS: Record<string, string> = {
  'Only the party leader can do that': 'قائد الفريق بس يقدر يسوي هذا',
  'Already searching': 'البحث شغال',
  'Party is too big for this mode': 'الفريق أكبر من هذا الطور',
  'Profile is still loading': 'الملف للحين يحمل',
  'Already in a match': 'أنت في مباراة',
  'You are banned from the queue': 'أنت محظور من الطابور',
  'A party member is jailed': 'واحد من الفريق في السجن',
  'A party member has not spawned': 'واحد من الفريق ما رسبن',
  'A party member is editing their character': 'واحد من الفريق يعدل شخصيته',
  'Player not found': 'اللاعب غير موجود',
  'You cannot add yourself': 'ما تقدر تضيف نفسك',
  'Friend list is full': 'قائمة الأصدقاء ممتلئة',
  'Already in your friend list': 'موجود في قائمة أصدقائك',
  'Not friends': 'مو أصدقاء',
  'You cannot invite yourself': 'ما تقدر تدعو نفسك',
  'Player is offline': 'اللاعب غير متصل',
  'Player is in a match right now, try again when it ends': 'اللاعب في مباراة الحين جرب بعد ما تخلص',
  'Player already has a pending invite': 'اللاعب عنده دعوة معلقة',
  'Already in your party': 'موجود في فريقك',
  'Invite already sent, wait a moment': 'الدعوة انرسلت انتظر شوي',
  'Friend is offline': 'صديقك غير متصل',
  'Friend is in a match': 'صديقك في مباراة',
  'Party is full': 'الفريق مكتمل',
  'Voting is closed': 'التصويت انقفل',
  'That map is not in the vote': 'هذي الخريطة مو في التصويت',
  'Invite expired': 'الدعوة انتهت',
  'Slow down': 'على مهلك',
  'Server did not respond': 'السيرفر ما رد',
  'Action failed': 'فشل الإجراء',
  Now: 'الحين',
  Bronze: 'برونزي',
  Silver: 'فضي',
  Gold: 'ذهبي',
  Platinum: 'بلاتيني',
  Diamond: 'ماسي',
  Master: 'أسطوري',
  Unranked: 'بدون تصنيف',
  '1st place': 'المركز الأول',
  '2nd place': 'المركز الثاني',
  '3rd place': 'المركز الثالث',
  'Rank play': 'اللعب المصنف',
  Leaderboard: 'المتصدرين',
  Ranks: 'الرتب',
  Friends: 'الأصدقاء',
  Rating: 'التقييم',
  Pts: 'نقطة',
  Record: 'السجل',
  'Win streak': 'سلسلة الفوز',
  'Wins in a row': 'فوز متتالي',
  Streak: 'السلسلة',
  'Best run': 'أفضل سلسلة',
  'Kills / deaths': 'القتل / الموت',
  Kills: 'القتل',
  Matches: 'المباريات',
  Wins: 'الانتصارات',
  'Invite player': 'دعوة لاعب',
  'Enter a player ID to send a party invite.': 'اكتب رقم اللاعب عشان ترسل له دعوة',
  Sending: 'جار الإرسال',
  'Send invite': 'أرسل الدعوة',
  'In queue': 'في الطابور',
  'Win rate': 'نسبة الفوز',
  'Online friends': 'الأصدقاء المتصلين',
  Add: 'إضافة',
  'Add friend': 'إضافة صديق',
  'Player ID': 'رقم اللاعب',
  'Party invite': 'دعوة فريق',
  Accept: 'قبول',
  Decline: 'رفض',
  Draw: 'تعادل',
  Victory: 'فوز',
  Defeat: 'خسارة',
  'Last match': 'آخر مباراة',
  Searching: 'جار البحث',
  Ranked: 'المصنف',
  'Party too big': 'الفريق كبير',
  'My stats': 'إحصائياتي',
  Points: 'النقاط',
  Deaths: 'الموت',
  You: 'أنت',
  'Top rank': 'أعلى رتبة',
  Rank: 'الرتبة',
  'To next': 'للرتبة الجاية',
  Max: 'الأقصى',
  'Squad leader': 'قائد الفريق',
  'Leave party': 'اطلع من الفريق',
  Member: 'عضو',
  Leader: 'القائد',
  Leave: 'خروج',
  'Party leader': 'قائد الفريق',
  'Rank ladder': 'سلم الرتب',
  'Win ranked matches to earn points and climb through every division':
    'فز بالمباريات المصنفة عشان تجمع نقاط وتصعد كل الرتب',
  'Leader is searching': 'القائد يبحث',
  Waiting: 'بالانتظار',
  'Hold...': 'استمر...',
  'Start match': 'ابدأ المباراة',
  'Party leader starts the queue': 'قائد الفريق يبدأ الطابور',
  'Season standings': 'ترتيب الموسم',
  'Hall of fame': 'قاعة المشاهير',
  'Rating, win streaks, K / D, kills and wins. Each board has its own podium':
    'التقييم وسلاسل الفوز ونسبة القتل والقتل والانتصارات وكل لوحة لها منصتها',
  Unclaimed: 'فاضي',
  'Your rating': 'تقييمك',
  Loading: 'جار التحميل',
  'View my full profile': 'شوف ملفي كامل',
  Player: 'لاعب',
  'No ranked matches yet': 'ما فيه مباريات مصنفة للحين',
  'Nobody on this board yet': 'ما فيه أحد في هذي اللوحة للحين',
  'Top tier reached': 'وصلت أعلى رتبة',
  'Rating trend': 'تطور التقييم',
  'Play more matches': 'العب مباريات أكثر',
  Losses: 'الخسائر',
  Draws: 'التعادل',
  Recent: 'الأخيرة',
  'Match history': 'سجل المباريات',
  Abandoned: 'منسحب',
  Score: 'النتيجة',
  Against: 'ضد',
  Unknown: 'غير معروف',
  'No change': 'بدون تغيير',
  'Your team': 'فريقك',
  'Enemy team': 'فريق العدو',
  Highlights: 'أبرز الأرقام',
  'Best streak': 'أفضل سلسلة',
  'Current streak': 'السلسلة الحالية',
  'Most kills': 'أكثر قتل',
  'Peak rating': 'أعلى تقييم',
  'Top arena': 'أكثر ساحة',
  None: 'لا شيء',
  'Left early': 'طلع بدري',
  'Most killed': 'أكثر من قتلته',
  'Your victims': 'ضحاياك',
  Nemesis: 'خصمك اللدود',
  'Killed you most': 'أكثر من قتلك',
  'No data yet': 'ما فيه بيانات للحين',
  Modes: 'الأطوار',
  Games: 'المباريات',
  'Your squad': 'فريقك',
  Party: 'الفريق',
  'You lead this party so invite online friends': 'أنت قائد الفريق ادع أصدقاءك المتصلين',
  'The party leader starts the queue': 'قائد الفريق يبدأ الطابور',
  'Open slot': 'مكان فاضي',
  'Invite an online friend': 'ادع صديق متصل',
  Social: 'اجتماعي',
  All: 'الكل',
  Online: 'متصل',
  Requests: 'الطلبات',
  'Nobody online': 'ما أحد متصل',
  'No requests': 'ما فيه طلبات',
  'No friends yet': 'ما عندك أصدقاء للحين',
  'Add someone with their player ID at the bottom': 'أضف أحد برقمه من تحت',
  Offline: 'غير متصل',
  'Wants to be friends': 'يبي يصير صديقك',
  'Request sent': 'الطلب انرسل',
  'In a match': 'في مباراة',
  Invite: 'دعوة',
  'Match found': 'لقينا مباراة',
  Arena: 'الساحة',
  Vs: 'ضد',
  Starting: 'تبدأ',
  'Arena selected': 'تم اختيار الساحة',
  'Map vote': 'التصويت على الخريطة',
  'Choose the arena': 'اختر الساحة',
  Voting: 'التصويت',
  'A tie picks another map': 'التعادل يختار خريطة ثانية',
  Selected: 'المختارة',
  'Your vote': 'صوتك',
  'Get ready': 'استعد',
  'Click a map to vote   you can change your vote until the timer ends':
    'اضغط على خريطة عشان تصوت   تقدر تغير صوتك قبل ما يخلص الوقت',
  Paused: 'متوقف',
  'Grab the package': 'خذ الطرد',
  Fight: 'قاتل',
  'Round won': 'فزت بالجولة',
  'Round lost': 'خسرت الجولة',
  'Round draw': 'الجولة تعادل',
  'Package at center': 'الطرد في الوسط',
  'Take it to your base': 'وصله لقاعدتك',
  'Escort it to your base': 'احمه لين يوصل قاعدتك',
  'Stop the carrier': 'وقف حامل الطرد',
  'Package dropped': 'الطرد طاح',
  'Enemy is stealing it': 'العدو يسرقه',
  Stealing: 'جار السرقة',
  'Contested   timer paused': 'متنازع عليه   الوقت متوقف',
  'Hold your base': 'احم قاعدتك',
  'Stand on the package': 'اوقف على الطرد',
  'Respawning in': 'ترسبن بعد',
  'Left / right click to switch': 'كليك يمين أو يسار للتبديل',
  Spectating: 'تتفرج',
  Ping: 'البنق',
  'Left the match': 'طلع من المباراة',
  Fighter: 'مقاتل',
  Eliminated: 'تمت تصفيته',
  'Match complete': 'انتهت المباراة',
  'Ranked match': 'مباراة مصنفة',
  Change: 'التغيير',
  Coins: 'العملات',
  'invited you to join their party': 'دعاك تنضم لفريقه',
  Defend: 'دافع',
  'Steal it': 'اسرقه',
};

const tier = (value: string) => lookup(value) ?? value;

const PATTERNS: [RegExp, (...m: string[]) => string][] = [
  [/^(\d+)M AGO$/i, (_, n) => `قبل ${n} د`],
  [/^(\d+)H AGO$/i, (_, n) => `قبل ${n} س`],
  [/^(\d+)D AGO$/i, (_, n) => `قبل ${n} يوم`],
  [/^([+-]?[\d,]+) PTS$/i, (_, n) => `${n} نقطة`],
  [/^([\d,]+) \/ ([\d,]+) PTS$/i, (_, a, b) => `${a} / ${b} نقطة`],
  [/^\+([\d,]+) COINS$/i, (_, n) => `+${n} عملة`],
  [/^BEST (\d+)$/i, (_, n) => `الأفضل ${n}`],
  [/^(\d+)K (\d+)D$/i, (_, k, d) => `${k} قتل ${d} موت`],
  [/^(\d+) MATCHES$/i, (_, n) => `${n} مباراة`],
  [/^(\d+)W (\d+)L$/i, (_, w, l) => `${w} فوز ${l} خسارة`],
  [/^Queue ban (.+)$/i, (_, c) => `حظر الطابور ${c}`],
  [/^Party (\d+) \/ (\d+)$/i, (_, a, b) => `الفريق ${a} / ${b}`],
  [/^(\d+) placement left$/i, (_, n) => `${n} مباريات تحديد متبقية`],
  [/^(\d+) win streak$/i, (_, n) => `${n} فوز متتالي`],
  [/^(\d+) match(?:es)? played$/i, (_, n) => `${n} مباراة ملعوبة`],
  [/^([\d,]+) points$/i, (_, n) => `${n} نقطة`],
  [/^(\d+) to $/i, (_, n) => `${n} إلى `],
  [/^(\d+) to (.+)$/i, (_, n, t) => `${n} إلى ${tier(t)}`],
  [/^(\d+) slots? open$/i, (_, n) => `${n} أماكن فاضية`],
  [/^SEARCHING {2}(.+)$/i, (_, c) => `جار البحث  ${c}`],
  [/^(.+) {3}CLICK TO CANCEL$/i, (_, m) => `${m}   اضغط للإلغاء`],
  [/^HOLD TO QUEUE {3}(.+)$/i, (_, m) => `اضغط مطولا للطابور   ${m}`],
  [/^TOP (.+)$/i, (_, l) => `الأعلى في ${lookup(l) ?? l}`],
  [/^(\d+) PTS TO (.+)$/i, (_, n, t) => `${n} نقطة إلى ${tier(t)}`],
  [/^PEAK (\d+)$/i, (_, n) => `الأعلى ${n}`],
  [/^Last (\d+)$/i, (_, n) => `آخر ${n}`],
  [/^(\d+) online of (\d+)$/i, (_, a, b) => `${a} متصل من ${b}`],
  [/^(.+) ranked$/i, (_, m) => `${m} مصنف`],
  [/^AVG ([\d,]+) PTS$/i, (_, n) => `المعدل ${n} نقطة`],
  [/^(\d+) \/ (\d+) VOTED$/i, (_, a, b) => `${a} / ${b} صوتوا`],
  [/^(\d+) VOTED$/i, (_, a) => `${a} صوتوا`],
  [/^(\d+) VOTES?$/i, (_, n) => `${n} صوت`],
  [/^Round (\d+)$/i, (_, n) => `الجولة ${n}`],
  [/^FIRST TO (\d+)$/i, (_, n) => `أول من يوصل ${n}`],
  [/^(.+) HAS THE PACKAGE$/i, (_, w) => `${w} معه الطرد`],
  [/^RETURNS TO CENTER IN (\d+)$/i, (_, n) => `يرجع للوسط بعد ${n}`],
  [/^(DEFEND|STEAL IT) {3}(.+)$/i, (_, a, c) => `${lookup(a) ?? a}   ${c}`],
  [/^OVERTIME {3}(.+)$/i, (_, s) => `وقت إضافي   ${translate(s)}`],
  [/^(\d+) OF (\d+) ALIVE$/i, (_, a, b) => `${a} من ${b} أحياء`],
  [/^PROMOTED TO (.+)$/i, (_, t) => `ترقيت إلى ${tier(t)}`],
  [/^DEMOTED TO (.+)$/i, (_, t) => `نزلت إلى ${tier(t)}`],
  [/^SCORE (\d+) : (\d+)$/i, (_, a, b) => `النتيجة ${a} : ${b}`],
  [/^(\d+) pts to (.+)$/i, (_, n, t) => `${n} نقطة إلى ${tier(t)}`],
  [/^(\d+)s$/i, (_, n) => `${n} ث`],
  [/^(\d+) K$/i, (_, n) => `${n} قتل`],
];

const table = new Map(Object.entries(WORDS).map(([k, v]) => [k.toUpperCase(), v]));

function lookup(value: string) {
  return table.get(value.trim().toUpperCase());
}

let lang: Lang = 'en';
const cache = new Map<string, string>();
const listeners = new Set<() => void>();

export function translate(value: string): string {
  if (lang === 'en' || !value || !/[A-Za-z]/.test(value)) return value;
  const hit = cache.get(value);
  if (hit !== undefined) return hit;
  let out = lookup(value);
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
  if (cache.size > 4000) cache.clear();
  cache.set(value, out);
  return out;
}

export const getLang = () => lang;

export function onLang(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

window.addEventListener('message', (event: MessageEvent) => {
  const message = event.data as { app?: string; type?: string; value?: string };
  if (!message || message.app !== '*' || message.type !== 'language') return;
  const next: Lang = message.value === 'ar' ? 'ar' : 'en';
  if (next === lang) return;
  lang = next;
  cache.clear();
  document.documentElement.lang = next;
  const done = () => listeners.forEach((listener) => listener());
  if (next === 'ar' && document.fonts) {
    Promise.all([document.fonts.load("600 20px 'Cairo'", 'ب'), document.fonts.load("700 20px 'Cairo'", 'ب')]).then(
      done,
      done,
    );
  } else done();
});
