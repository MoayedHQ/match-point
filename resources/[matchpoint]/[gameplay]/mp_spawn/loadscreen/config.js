window.LOADSCREEN = {
  // Server name, shown bottom-left. The second part is drawn in the accent colour.
  nameFirst: '',
  nameSecond: '',

  // Short letters inside the circle (1-3 letters looks best).
  monogram: '',

  // Huge faint word behind everything. Leave '' to hide it.
  backgroundWord: '',

  // Colours.
  accent: '#e6192e',
  background: '#0d0c0e',
  text: '#f5f5f5',

  // Use your own picture instead of the drawn design: put the file in this
  // folder and write its name here, e.g. 'background.jpg'. Leave '' for the design.
  image: '',

  // Music: put music.ogg in this folder (ogg only, mp3 does not play in FiveM).
  musicVolume: 0.35,

  // Short lines that rotate under the name. Leave [] to hide them.
  tips: [
    'Win ranked matches to earn coins',
    'Invite players to your party by their ID',
    'Spend your coins on skins in the shop',
    'Report rule breakers from the menu',
  ],
  tipsAr: [
    'فز بالمباريات المصنفة عشان تجمع عملات',
    'ادع اللاعبين لفريقك برقمهم',
    'اصرف عملاتك على السكنات في المتجر',
    'بلغ عن المخالفين من القائمة',
  ],
  tipSeconds: 5,

  // Status texts.
  labels: {
    connecting: 'Connecting',
    preparing: 'Preparing game',
    map: 'Loading map',
    world: 'Loading world',
    session: 'Joining session',
    entering: 'Entering',
  },
  labelsAr: {
    connecting: 'جار الاتصال',
    preparing: 'تجهيز اللعبة',
    map: 'تحميل الخريطة',
    world: 'تحميل العالم',
    session: 'الدخول للجلسة',
    entering: 'جار الدخول',
    loading: 'جار التحميل',
  },
};
