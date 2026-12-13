import { useSyncExternalStore } from 'react';

export type Lang = 'en' | 'ar';

const AR: Record<string, string> = {
  'That option is not available': 'هذا الخيار غير متاح',
  'That body type is not available': 'نوع الجسم غير متاح',
  'Could not load that body type': 'تعذر تحميل نوع الجسم',
  'Could not save, try again': 'تعذر الحفظ حاول مرة ثانية',
  'Finish your character first': 'كمّل شخصيتك أولا',
  'The editor is not responding': 'المحرر ما يستجيب',
  'The editor is closed': 'المحرر مقفل',
  'Something went wrong, try again': 'صار خطأ حاول مرة ثانية',
  None: 'بدون',
  Color: 'اللون',
  Highlights: 'الهايلايت',
  Strength: 'القوة',
  Style: 'الشكل',
  Variant: 'النوع',
  Body: 'الجسم',
  Mother: 'الأم',
  Father: 'الأب',
  'Looks more like': 'يشبه أكثر',
  'Skin tone closer to': 'لون البشرة أقرب إلى',
  Female: 'أنثى',
  Male: 'ذكر',
  Character: 'الشخصية',
  'Create your look': 'صمم شكلك',
  'Edit your look': 'عدّل شكلك',
  Saving: 'جار الحفظ',
  Finish: 'إنهاء',
  Save: 'حفظ',
  Loading: 'جار التحميل',
  Reset: 'إعادة',
  'Search by number': 'ابحث بالرقم',
  'No favorites yet': 'ما فيه مفضلة للحين',
  'Nothing matches that number': 'ما فيه شي بهذا الرقم',
  'Show favorites': 'إظهار المفضلة',
  'Remove favorite': 'إزالة من المفضلة',
  'Add favorite': 'إضافة للمفضلة',
  'Turn left': 'لف يسار',
  'Turn right': 'لف يمين',
  'Reset view': 'إعادة الكاميرا',
  Drag: 'سحب',
  Turn: 'لف',
  Scroll: 'العجلة',
  Zoom: 'تقريب',
  Change: 'تغيير',
  Part: 'القسم',
  Number: 'رقم',
  of: 'من',
  'Type a number,': 'اكتب رقم',
  to: 'إلى',
  Full: 'كامل',
  Face: 'الوجه',
  Upper: 'الجزء العلوي',
  Legs: 'الأرجل',
  Feet: 'الأقدام',
  Width: 'العرض',
  Height: 'الارتفاع',
  Length: 'الطول',
  Bridge: 'الجسر',
  Tip: 'الطرف',
  Shift: 'الإزاحة',
  Depth: 'العمق',
  'Cheekbone height': 'ارتفاع عظمة الخد',
  'Cheekbone width': 'عرض عظمة الخد',
  'Cheek fullness': 'امتلاء الخد',
  'Eye opening': 'فتحة العين',
  'Lip thickness': 'سماكة الشفايف',
  'Jaw width': 'عرض الفك',
  'Jaw shape': 'شكل الفك',
  'Chin height': 'ارتفاع الذقن',
  'Chin length': 'طول الذقن',
  'Chin width': 'عرض الذقن',
  'Chin cleft': 'غمازة الذقن',
  'Neck thickness': 'سماكة الرقبة',
  Green: 'أخضر',
  Emerald: 'زمردي',
  'Light blue': 'أزرق فاتح',
  'Ocean blue': 'أزرق محيطي',
  'Light brown': 'بني فاتح',
  'Dark brown': 'بني غامق',
  Hazel: 'عسلي',
  'Dark gray': 'رمادي غامق',
  'Light gray': 'رمادي فاتح',
  Pink: 'وردي',
  Yellow: 'أصفر',
  Purple: 'بنفسجي',
  Blackout: 'أسود كامل',
  'Shades of gray': 'درجات الرمادي',
  'Tequila sunrise': 'شروق',
  Atomic: 'ذري',
  Warp: 'التواء',
  ECola: 'إي كولا',
  'Space ranger': 'جوال الفضاء',
  'Ying yang': 'ين يانغ',
  Bullseye: 'الهدف',
  Lizard: 'سحلية',
  Dragon: 'تنين',
  'Extra terrestrial': 'فضائي',
  Goat: 'ماعز',
  Smiley: 'وجه مبتسم',
  Possessed: 'ممسوس',
  Demon: 'شيطان',
  Infected: 'مصاب',
  Alien: 'كائن فضائي',
  Undead: 'حي ميت',
  Zombie: 'زومبي',
  Identity: 'الهوية',
  Parents: 'الوالدين',
  Skin: 'البشرة',
  'Face shape': 'شكل الوجه',
  Nose: 'الأنف',
  Brows: 'الحواجب',
  Cheeks: 'الخدود',
  'Eyes & lips': 'العيون والشفايف',
  'Jaw & chin': 'الفك والذقن',
  'Eye color': 'لون العين',
  'Skin details': 'تفاصيل البشرة',
  Blemishes: 'الشوائب',
  Ageing: 'التجاعيد',
  Complexion: 'لون الوجه',
  'Sun damage': 'أثر الشمس',
  Freckles: 'النمش',
  Hair: 'الشعر',
  Hairstyle: 'التسريحة',
  Eyebrows: 'الحواجب',
  Beard: 'اللحية',
  'Chest hair': 'شعر الصدر',
  Makeup: 'المكياج',
  Eyes: 'العيون',
  Blush: 'أحمر الخدود',
  Lipstick: 'أحمر الشفايف',
  Clothing: 'الملابس',
  Top: 'القميص',
  Undershirt: 'الفانيلة',
  'Arms & gloves': 'الأيدي والقفازات',
  Pants: 'البنطلون',
  Shoes: 'الأحذية',
  Vest: 'الدرع',
  Bag: 'الشنطة',
  Mask: 'القناع',
  Extras: 'الإكسسوارات',
  Hat: 'القبعة',
  Glasses: 'النظارات',
  Earrings: 'الأقراط',
  'Chains & ties': 'السلاسل والكرفتات',
  Watch: 'الساعة',
  Bracelet: 'الإسوارة',
  Shape: 'الشكل',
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

export function setLang(next: Lang) {
  window.postMessage({ app: '*', type: 'language', value: next }, '*');
}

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
