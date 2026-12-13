import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { BrandMark } from '../../components/BrandMark';
import { useBrand } from '../../core/brand';
import { call, subscribe } from '../../core/nui';
import { playSound } from '../../core/audio';
import { isAr, local, t, useLang } from '../../core/i18n';
import { Icon, paths, type IconName } from '../../components/Icon';
import s from './shop.module.css';

interface Item {
  key: string;
  category: string;
  label: string;
  description: string;
  price: number;
  color: string;
  icon?: string;
  image?: string;
  owned: boolean;
  equipped: boolean;
}
interface Category {
  key: string;
  label: string;
}
interface View {
  name: string;
  balance: number;
  earned: number;
  categories: Category[];
  items: Item[];
}
interface TopRow {
  id: number;
  name: string;
  amount: number;
}
interface Payload extends View {
  top?: TopRow[];
  place?: number | null;
  winCoins?: number;
}

const ERRORS: Record<string, string> = {
  not_enough: 'You do not have enough coins',
  owned: 'You already own this',
  not_owned: 'Buy it first',
  busy: 'Wait for the last purchase',
  loading: 'The shop is still loading',
  rate_limited: 'Slow down',
  timeout: 'Server did not respond',
};
const CATEGORY_ICON: Record<string, IconName> = { skin: 'gun', kill: 'skull', chat: 'megaphone', car: 'car' };
const TAB_ICON: Record<string, IconName> = {
  skin: 'rifle',
  kill: 'sparkle',
  chat: 'palette',
  car: 'car',
  __top: 'crown',
};
const SINGULAR: Record<string, string> = { skin: 'Weapon skin', kill: 'Kill effect', chat: 'Name color', car: 'Car' };
const TOP = '__top';
const HOLD_MS = 800;
const BASE_W = 1920;
const BASE_H = 1080;
const TITLE_MAX = 128;
const TITLE_MIN = 52;
const TITLE_FIT = 900;
const COLOR = /^#[0-9a-f]{3,8}$/i;
const IMAGE = /^(nui:\/\/|https:\/\/)[\w\-./%]+\.(png|jpe?g|webp)$/i;

const num = (n: number) => Math.max(0, Math.round(n)).toLocaleString('en-US');
const colorOf = (item: Item | undefined) => (item && COLOR.test(item.color) ? item.color : '#e6192e');
const iconOf = (item: Item): IconName =>
  item.icon && item.icon in paths ? (item.icon as IconName) : (CATEGORY_ICON[item.category] ?? 'sparkle');

function readView(p: Partial<Payload>): View {
  return {
    name: String(p.name ?? ''),
    balance: Number(p.balance) || 0,
    earned: Number(p.earned) || 0,
    categories: Array.isArray(p.categories) ? p.categories : [],
    items: Array.isArray(p.items) ? p.items : [],
  };
}

function useCounter(target: number) {
  const [shown, setShown] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    const start = from.current;
    if (start === target) return undefined;
    const began = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - began) / 500);
      const value = start + (target - start) * (1 - (1 - t) ** 3);
      from.current = value;
      setShown(value);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return shown;
}

function Coin({ size }: { size: number }) {
  return (
    <span className={s.coin} style={{ width: size, height: size, fontSize: size * 0.56 }}>
      S
    </span>
  );
}

function Pistol({ color }: { color: string }) {
  const dark = '#1c1c1f';
  const panel = '#2a2a2e';
  const shade = 'rgba(0, 0, 0, 0.28)';
  const light = 'rgba(255, 255, 255, 0.26)';
  return (
    <svg className={s.artPistol} viewBox="0 0 600 380" aria-hidden="true">
      <path d="M52 96 L34 104 L42 128 L62 132 Z" fill={dark} />
      <path d="M100 138 L66 150 L82 172 L130 172 Z" fill={dark} />
      <path d="M112 138 H300 L284 200 L236 344 H92 L72 322 L128 190 Z" fill={dark} />
      <path d="M152 196 H262 L224 318 H114 Z" fill={panel} />
      <path
        d="M160 214 H252 M152 238 H244 M144 262 H236 M136 286 H228"
        stroke="rgba(255, 255, 255, 0.07)"
        strokeWidth="6"
      />
      <path d="M84 344 H240 L236 362 H80 Z" fill={color} />
      <path d="M84 344 H240 L238 351 H82 Z" fill={light} />
      <path d="M100 138 H540 V160 L522 178 H296 Z" fill={dark} />
      <path d="M404 160 H530 L522 178 H404 Z" fill={panel} />
      <path d="M428 160 V178 M456 160 V178 M484 160 V178 M512 160 V178" stroke={dark} strokeWidth="6" />
      <rect x="318" y="146" width="56" height="10" rx="3" fill={panel} />
      <circle cx="286" cy="152" r="7" fill={panel} />
      <path d="M296 178 H420 Q414 248 350 252 H276" fill="none" stroke={dark} strokeWidth="15" strokeLinejoin="round" />
      <path d="M334 182 Q338 216 320 228 L310 220 Q322 206 318 182 Z" fill={panel} />
      <rect x="538" y="84" width="12" height="30" rx="2" fill={dark} />
      <path d="M52 78 L70 60 H520 L540 74 V138 H52 Z" fill={color} />
      <path d="M70 60 H520 L530 67 H63 Z" fill={light} />
      <rect x="52" y="118" width="488" height="20" fill={shade} />
      <rect x="52" y="112" width="488" height="3" fill={light} />
      <path
        d="M82 72 h11 l-10 40 h-11 Z M104 72 h11 l-10 40 h-11 Z M126 72 h11 l-10 40 h-11 Z M148 72 h11 l-10 40 h-11 Z M170 72 h11 l-10 40 h-11 Z"
        fill={shade}
      />
      <path d="M448 72 h11 l-10 40 h-11 Z M470 72 h11 l-10 40 h-11 Z M492 72 h11 l-10 40 h-11 Z" fill={shade} />
      <rect x="290" y="70" width="104" height="30" rx="4" fill={dark} />
      <rect x="296" y="76" width="92" height="12" rx="3" fill="#55555b" />
      <rect x="74" y="48" width="30" height="14" rx="2" fill={dark} />
      <rect x="500" y="50" width="16" height="12" rx="2" fill={dark} />
    </svg>
  );
}

function Art({ item, name, small }: { item: Item; name: string; small?: boolean }) {
  const [broken, setBroken] = useState(false);
  const color = colorOf(item);
  if (item.image && IMAGE.test(item.image) && !broken) {
    return <img className={s.artImage} src={item.image} alt="" draggable={false} onError={() => setBroken(true)} />;
  }
  if (item.category === 'skin') {
    return <Pistol color={color} />;
  }
  if (item.category === 'chat') {
    return (
      <span className={s.artText} style={{ color }}>
        {small ? 'Aa' : name || 'Aa'}
      </span>
    );
  }
  return (
    <span className={s.artIcon} style={{ color }}>
      <Icon name={iconOf(item)} size={small ? 64 : 260} />
    </span>
  );
}

function titleSize(label: string) {
  return Math.max(TITLE_MIN, Math.min(TITLE_MAX, Math.floor(TITLE_FIT / Math.max(1, label.length))));
}

export function ShopApp({ payload }: { payload: unknown }) {
  const brand = useBrand();
  const initial = (payload ?? {}) as Payload;
  const lang = useLang();
  const [view, setView] = useState<View>(() => readView(initial));
  const [category, setCategory] = useState<string>(() => readView(initial).categories[0]?.key ?? TOP);
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [bought, setBought] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [holding, setHolding] = useState(false);
  const [scale, setScale] = useState(1);
  const holdTimer = useRef(0);
  const noteTimer = useRef(0);
  const strip = useRef<HTMLDivElement>(null);
  const top = Array.isArray(initial.top) ? initial.top : [];
  const place = typeof initial.place === 'number' ? initial.place : null;
  const winCoins = Number(initial.winCoins) || 0;
  const balance = useCounter(view.balance);

  const items = useMemo(() => view.items.filter((i) => i.category === category), [view.items, category]);
  const current = items.find((i) => i.key === picked[category]) ?? items.find((i) => i.equipped) ?? items[0];
  const tabs = useMemo(
    () => [
      ...view.categories.map((c) => ({ key: c.key, label: local(c, 'label') })),
      { key: TOP, label: t('Top coins') },
    ],
    [view.categories, lang],
  );
  const title = tabs.find((t) => t.key === category)?.label ?? '';

  useEffect(() => {
    const fit = () => setScale(Math.min(window.innerWidth / BASE_W, window.innerHeight / BASE_H));
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  useEffect(
    () =>
      subscribe((message) => {
        if (message.app !== 'shop' || message.type !== 'data' || message.action !== 'balance') return;
        const wallet = (message.payload ?? {}) as { balance?: number; earned?: number };
        setView((v) => ({ ...v, balance: Number(wallet.balance) || 0, earned: Number(wallet.earned) || v.earned }));
      }),
    [],
  );

  useEffect(
    () => () => {
      window.clearTimeout(holdTimer.current);
      window.clearTimeout(noteTimer.current);
    },
    [],
  );

  const note = useCallback((kind: 'error' | 'bought', text: string) => {
    window.clearTimeout(noteTimer.current);
    setError(kind === 'error' ? text : null);
    setBought(kind === 'bought' ? text : null);
    noteTimer.current = window.setTimeout(
      () => {
        setError(null);
        setBought(null);
      },
      kind === 'error' ? 3000 : 4000,
    );
  }, []);

  const run = useCallback(
    async (action: string, body: unknown) => {
      if (sending) return false;
      setSending(true);
      const result = await call<View>('shop', action, body);
      setSending(false);
      if (!result.ok || !result.data) {
        playSound('error');
        note('error', t((result.error && ERRORS[result.error]) ?? 'Action failed'));
        return false;
      }
      const data = result.data;
      setView((v) => ({
        ...v,
        balance: Number(data.balance) || 0,
        earned: Number(data.earned) || 0,
        categories: Array.isArray(data.categories) ? data.categories : v.categories,
        items: Array.isArray(data.items) ? data.items : v.items,
      }));
      return true;
    },
    [sending, note],
  );

  const pick = useCallback(
    (key: string) => {
      playSound('navigate');
      setPicked((p) => ({ ...p, [category]: key }));
    },
    [category],
  );

  const step = useCallback(
    (delta: number) => {
      if (items.length === 0 || !current) return;
      const index = items.findIndex((i) => i.key === current.key);
      pick(items[(index + delta + items.length) % items.length].key);
    },
    [items, current, pick],
  );

  const switchTo = useCallback(
    (key: string) => {
      if (key === category) return;
      playSound('select');
      setCategory(key);
    },
    [category],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'F3') {
        e.preventDefault();
        call('shop', 'close');
        return;
      }
      if (e.key === 'ArrowRight') step(1);
      else if (e.key === 'ArrowLeft') step(-1);
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const index = tabs.findIndex((t) => t.key === category);
        const next = tabs[(index + (e.key === 'ArrowDown' ? 1 : -1) + tabs.length) % tabs.length];
        if (next) switchTo(next.key);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [step, tabs, category, switchTo]);

  useEffect(() => {
    const box = strip.current;
    const node = box?.querySelector<HTMLElement>(`[data-key="${current?.key ?? ''}"]`);
    if (!box || !node) return;
    const frame = box.getBoundingClientRect();
    const card = node.getBoundingClientRect();
    const offset = (card.left + card.width / 2 - (frame.left + frame.width / 2)) / scale;
    box.scrollTo({ left: box.scrollLeft + offset, behavior: 'smooth' });
  }, [current?.key, scale]);

  const missing = current ? Math.max(0, current.price - view.balance) : 0;
  const canBuy = Boolean(current) && !current!.owned && missing === 0 && !sending;

  const stopHold = () => {
    window.clearTimeout(holdTimer.current);
    setHolding(false);
  };

  const startHold = () => {
    if (!current || !canBuy || holding) return;
    const { key } = current;
    const label = local(current, 'label');
    playSound('select');
    setHolding(true);
    holdTimer.current = window.setTimeout(() => {
      setHolding(false);
      void run('buy', { key }).then((ok) => {
        if (!ok) return;
        playSound('success');
        note('bought', label);
      });
    }, HOLD_MS);
  };

  const toggleEquip = () => {
    if (!current || !current.owned) return;
    void run('equip', { key: current.key, on: !current.equipped }).then((ok) => {
      if (ok) playSound('confirm');
    });
  };

  const rootStyle = { transform: `translate(-50%, -50%) scale(${scale})` } as CSSProperties;

  return (
    <div className={s.backdrop}>
      <div className={s.root} style={rootStyle}>
        <div className={s.beams}>
          <span />
          <span />
          <span />
          <span />
        </div>

        <header className={s.head}>
          <div className={s.brand}>
            <BrandMark className={s.logo} />
            <div>
              <b>{brand.name || t('Shop')}</b>
              {brand.name && <span>{t('Shop')}</span>}
            </div>
          </div>
          <div className={s.wallet}>
            <Coin size={38} />
            <strong>{num(balance)}</strong>
            <span>{t('Coins')}</span>
          </div>
          <button type="button" className={s.close} onClick={() => call('shop', 'close')}>
            ESC
          </button>
        </header>

        <nav className={s.rail}>
          {tabs.map((tab, i) => (
            <button
              key={tab.key}
              type="button"
              className={`${s.tab} ${tab.key === category ? s.tabOn : ''}`}
              style={{ width: 460 - i * 12 }}
              onClick={() => switchTo(tab.key)}
              onMouseEnter={() => playSound('hover')}
            >
              <Icon name={TAB_ICON[tab.key] ?? 'sparkle'} size={34} />
              <b>{tab.label}</b>
              <em>
                {tab.key === TOP
                  ? ''
                  : String(view.items.filter((x) => x.category === tab.key).length).padStart(2, '0')}
              </em>
            </button>
          ))}
          {winCoins > 0 && (
            <p className={s.tip}>
              {isAr()
                ? `فز بمباراة مصنفة واكسب ${num(winCoins)} عملة`
                : `Win a ranked match for ${num(winCoins)} coins`}
            </p>
          )}
        </nav>

        {category === TOP ? (
          <section className={s.board} key="board">
            <h2>{t('Top coins')}</h2>
            <p>
              {isAr()
                ? place
                  ? `مركزك #${place} وجمعت ${num(view.earned)} عملة`
                  : `جمعت ${num(view.earned)} عملة للحين`
                : place
                  ? `You are #${place} with ${num(view.earned)} coins earned`
                  : `You earned ${num(view.earned)} coins so far`}
            </p>
            <ol>
              {top.length === 0 && <li className={s.boardEmpty}>{t('No one is on the board yet')}</li>}
              {top.map((row, i) => (
                <li key={row.id} className={i < 3 ? s.boardHot : undefined} style={{ animationDelay: `${i * 0.04}s` }}>
                  <i>{String(i + 1).padStart(2, '0')}</i>
                  <b>{row.name}</b>
                  <strong>{num(row.amount)}</strong>
                </li>
              ))}
            </ol>
          </section>
        ) : current ? (
          <>
            <section className={s.stage} key={`stage-${current.key}`}>
              <div className={s.podium}>
                <span />
                <span />
              </div>
              <div className={s.art}>
                <Art item={current} name={view.name} />
              </div>
            </section>

            <section className={s.info} key={`info-${current.key}`}>
              <span className={s.kicker}>
                <i />
                {SINGULAR[category] ? t(SINGULAR[category]) : title}
              </span>
              <h1 style={{ fontSize: titleSize(local(current, 'label')) }}>{local(current, 'label')}</h1>
              <p>{local(current, 'description')}</p>
              <div className={s.price}>
                {current.owned ? (
                  <strong className={s.ownedMark}>{t(current.equipped ? 'Equipped' : 'Owned')}</strong>
                ) : (
                  <>
                    <Coin size={42} />
                    <strong>{num(current.price)}</strong>
                    <span>{t('coins')}</span>
                  </>
                )}
              </div>
              {current.owned ? (
                <button
                  type="button"
                  className={`${s.action} ${current.equipped ? s.actionGhost : ''}`}
                  disabled={sending}
                  onClick={toggleEquip}
                >
                  <b>{t(current.equipped ? 'Unequip' : 'Equip')}</b>
                </button>
              ) : (
                <button
                  type="button"
                  className={`${s.action} ${holding ? s.actionHold : ''}`}
                  disabled={!canBuy}
                  onPointerDown={startHold}
                  onPointerUp={stopHold}
                  onPointerLeave={stopHold}
                >
                  <span className={s.actionFill} />
                  <b>
                    {missing === 0 && (
                      <svg
                        width="38"
                        height="38"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.9"
                      >
                        <path
                          d="M2.5 4h3l2.3 10.5h10.4L20.5 7H6.4M9 19.5h.01M17 19.5h.01"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    )}
                    {missing > 0
                      ? isAr()
                        ? `تحتاج ${num(missing)} زيادة`
                        : `Need ${num(missing)} more`
                      : t(holding ? 'Keep holding' : 'Purchase')}
                  </b>
                </button>
              )}
              <div className={s.note}>
                {error && <em className={s.noteError}>{error}</em>}
                {bought && <em className={s.noteGood}>{isAr() ? `${bought} صار لك` : `${bought} is yours`}</em>}
                {!error && !bought && canBuy && <em className={s.noteHint}>{t('Hold the button to confirm')}</em>}
              </div>
            </section>

            <button type="button" className={`${s.arrow} ${s.arrowLeft}`} onClick={() => step(-1)}>
              <Icon name="chevronLeft" size={40} />
            </button>
            <button type="button" className={`${s.arrow} ${s.arrowRight}`} onClick={() => step(1)}>
              <Icon name="chevronRight" size={40} />
            </button>
            <div className={s.strip} ref={strip}>
              {items.map((item, i) => (
                <button
                  key={item.key}
                  type="button"
                  data-key={item.key}
                  className={`${s.card} ${item.key === current.key ? s.cardOn : ''}`}
                  style={{ '--tint': colorOf(item), animationDelay: `${i * 0.035}s` } as CSSProperties}
                  onClick={() => pick(item.key)}
                  onMouseEnter={() => playSound('hover')}
                >
                  <span className={s.cardBody}>
                    <span className={s.cardArt}>
                      <Art item={item} name={view.name} small />
                    </span>
                    <b>{local(item, 'label')}</b>
                    <em className={item.equipped ? s.tagOn : item.owned ? s.tagOwned : undefined}>
                      {!item.owned && <Coin size={18} />}
                      {item.equipped ? t('Equipped') : item.owned ? t('Owned') : num(item.price)}
                    </em>
                  </span>
                </button>
              ))}
            </div>
          </>
        ) : (
          <section className={s.board}>
            <h2>{title}</h2>
            <p>{t('Nothing here yet')}</p>
          </section>
        )}
      </div>
    </div>
  );
}
