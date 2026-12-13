import { call, type Incoming } from '../../core/nui';
import {
  C,
  FONT,
  clamp,
  round,
  clearMeasure,
  cut,
  drawText,
  easeOut,
  fit,
  font,
  icon,
  isRtl,
  measure,
  safeColor,
  slant,
  wrap,
  type IconName,
} from './paint';
import type { Action, Blocked, Command, Message, Overlay, Perms, Session } from './types';

export const MAX_LENGTH = 200;
export const REASON_LENGTH = 200;

const HISTORY = 200;
const STICK = 60;
const FADE_AT = 14000;
const FADE_MS = 600;
const LINGER = 5000;
const ENTER_MS = 260;
const OPEN_MS = 180;
const CARD_MS = 200;
const BLINK = 530;
const STATUS_MS = 3500;

const X0 = 20;
const TOP = 0.15;
const W = 470;
const PAD = 16;
const HEAD_H = 44;
const ENTRY_H = 48;
const LINE_H = 21;
const BP = 10;
const AV = 34;
const ROW_GAP = 6;
const TEXT_X = BP + AV + 11;
const INSET = 6;
const ROW_W = W - INSET * 2;
const STRIPES = 46;
const TEXT_W = ROW_W - TEXT_X - BP - 4 - STRIPES;
const HINT_H = 30;
const CARD_W = W - 16;
const CARD_PAD = 18;
const CARD_HEAD = 50;
const ITEM_H = 36;
const SUGGEST_H = 30;
const SUGGEST_MAX = 7;
const BLOCK_ROWS = 6;
const TAG_W = 46;

const F = {
  title: font(400, 19, FONT.display),
  tag: font(700, 13, FONT.cond),
  small: font(600, 12, FONT.cond),
  label: font(600, 13, FONT.cond),
  role: font(700, 12, FONT.cond),
  name: font(700, 17, FONT.cond),
  body: font(500, 16, FONT.text),
  input: font(500, 17, FONT.text),
  button: font(700, 14, FONT.cond),
  item: font(600, 16, FONT.cond),
  hint: font(500, 13, FONT.cond),
  cardTitle: font(700, 19, FONT.cond),
  cardSub: font(600, 15, FONT.cond),
  quote: font(500, 14, FONT.text),
  reason: font(500, 15, FONT.text),
  command: font(700, 16, FONT.cond),
  args: font(600, 14, FONT.cond),
  desc: font(500, 14, FONT.text),
  avatar: font(700, 13, FONT.cond),
};

const FONTS_TO_LOAD = [F.title, F.tag, F.label, F.name, F.body, F.item, F.hint];

const DURATIONS: Record<Exclude<Action, 'warn'>, { value: string; label: string }[]> = {
  mute: [
    { value: '10m', label: '10m' },
    { value: '30m', label: '30m' },
    { value: '1h', label: '1h' },
    { value: '1d', label: '1d' },
    { value: '7d', label: '7d' },
  ],
  ban: [
    { value: '1h', label: '1h' },
    { value: '1d', label: '1d' },
    { value: '3d', label: '3d' },
    { value: '7d', label: '7d' },
    { value: '30d', label: '30d' },
    { value: 'perm', label: 'Perm' },
  ],
};

const ACTION_LABEL: Record<Action, string> = { warn: 'Warn', mute: 'Mute', ban: 'Ban' };
const NO_PERMS: Perms = { warn: false, mute: false, ban: false, delete: false };

const ERRORS: Record<string, string> = {
  message_gone: 'That message is too old',
  cannot_block_self: 'You cannot block yourself',
  blocks_full: 'Your block list is full',
  not_blocked: 'Player is not blocked',
  forbidden: 'You do not have permission',
  rate_limited: 'Slow down',
  timeout: 'Server did not respond',
  unavailable: 'Not available right now',
  loading: 'Still loading, try again',
};

const errorText = (code?: string) =>
  (code && (ERRORS[code] ?? code.charAt(0).toUpperCase() + code.slice(1))) || 'Action failed';
const tint = (color: string, alpha: number) => {
  const hex = /^#([0-9a-f]{6})$/i.exec(color);
  if (!hex) return `rgba(236, 236, 236, ${alpha})`;
  const n = parseInt(hex[1], 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
};
const timeOf = (at: number) =>
  new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });

function copyText(value: string) {
  const active = document.activeElement as HTMLElement | null;
  const area = document.createElement('textarea');
  area.value = value;
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  document.execCommand('copy');
  document.body.removeChild(area);
  active?.focus();
}

interface Zone {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  cursor?: string;
  keep?: boolean;
  click?: (x: number, y: number) => void;
  context?: () => void;
  wheel?: (dy: number) => void;
}

interface Layout {
  key: string;
  header: boolean;
  height: number;
  lines: string[];
  rtl: boolean;
  w: number;
}
interface MenuItem {
  id: string;
  icon: IconName;
  label: string;
  hint?: string;
  danger?: boolean;
  staff?: boolean;
  run: () => void;
}
interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface Scroll {
  v: number;
}

export class ChatEngine {
  private readonly ctx: CanvasRenderingContext2D;
  private scale = 1;
  private dpr = 1;
  private vh = 1080;

  private messages: Message[] = [];
  private layouts = new Map<number, Layout>();
  private fontEpoch = 0;
  private open = false;
  private hidden = false;
  private openedAt = 0;
  private closedAt = 0;
  private commands: Command[] = [];
  private perms: Perms = NO_PERMS;
  private self = -1;
  private blocks: Blocked[] = [];
  private overlay: Overlay = null;
  private overlayAt = 0;
  private menuIndex = -1;
  private form = { duration: '', busy: false, error: null as string | null };
  private status: { text: string; error: boolean; at: number } | null = null;
  private pick = -1;
  private unseen = 0;
  private scroll = 0;
  private scrollTarget = 0;
  private maxScroll = 0;
  private blocksScroll = 0;
  private history: string[] = [];
  private cursor = -1;
  private localId = -1;
  private inputScroll: Scroll = { v: 0 };
  private reasonScroll: Scroll = { v: 0 };
  private blinkAt = 0;

  private zones: Zone[] = [];
  private hover: string | null = null;
  private mouse = { x: -1, y: -1 };
  private fieldBox = '';
  private reasonBox = '';
  private images = new Map<string, HTMLImageElement | null>();

  private raf = 0;
  private timer = 0;
  private disposed = false;
  private readonly cleanup: (() => void)[] = [];

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly input: HTMLInputElement,
    private readonly reason: HTMLInputElement,
  ) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is not available');
    this.ctx = ctx;
    this.resize();

    this.listen(window, 'resize', () => {
      this.resize();
      this.invalidate();
    });
    this.listen(window, 'keydown', (e) => this.onKey(e as KeyboardEvent), true);
    this.listen(canvas, 'mousemove', (e) => this.onMove(e as MouseEvent));
    this.listen(canvas, 'mouseleave', () => {
      this.mouse = { x: -1, y: -1 };
      this.updateHover();
    });
    this.listen(canvas, 'mousedown', (e) => this.onDown(e as MouseEvent));
    this.listen(canvas, 'contextmenu', (e) => e.preventDefault());
    this.listen(canvas, 'wheel', (e) => this.onWheel(e as WheelEvent), { passive: false });
    this.listen(input, 'input', () => {
      this.pick = -1;
      this.cursor = -1;
      this.touch();
    });
    this.listen(reason, 'input', () => {
      this.form.error = null;
      this.touch();
    });
    for (const el of [input, reason]) {
      this.listen(el, 'keyup', () => this.touch());
      this.listen(el, 'select', () => this.touch());
      this.listen(el, 'blur', () => window.requestAnimationFrame(() => this.focus()));
    }

    const fonts = document.fonts;
    if (fonts) {
      Promise.all(FONTS_TO_LOAD.map((f) => fonts.load(f).catch(() => []))).then(() => this.refreshFonts());
      this.listen(fonts, 'loadingdone', () => this.refreshFonts());
    }
    this.listen(window, 'mp:lang', () => this.refreshFonts());
    this.invalidate();
  }

  dispose() {
    this.disposed = true;
    window.cancelAnimationFrame(this.raf);
    window.clearTimeout(this.timer);
    for (const off of this.cleanup) off();
  }

  receive(message: Incoming) {
    const now = Date.now();
    if (message.type === 'open') {
      this.open = true;
      this.openedAt = now;
      this.input.value = '';
      this.inputScroll.v = 0;
      this.pick = -1;
      this.cursor = -1;
      this.unseen = 0;
      this.scroll = this.scrollTarget = 0;
      this.setOverlay(null);
      this.canvas.style.pointerEvents = 'auto';
      this.touch();
      window.requestAnimationFrame(() => this.focus());
    }
    if (message.type === 'close') this.shut();
    switch (message.action) {
      case 'hidden':
        this.hidden = Boolean((message.payload as { value?: boolean } | undefined)?.value);
        break;
      case 'session': {
        const data = (message.payload ?? {}) as Partial<Session>;
        this.commands = Array.isArray(data.commands) ? data.commands : [];
        this.blocks = Array.isArray(data.blocks) ? data.blocks : [];
        this.perms = { ...NO_PERMS, ...(data.perms ?? {}) };
        if (typeof data.self === 'number') this.self = data.self;
        break;
      }
      case 'clear':
        this.messages = [];
        this.layouts.clear();
        this.scroll = this.scrollTarget = 0;
        this.unseen = 0;
        if (this.overlay && this.overlay.kind !== 'blocks') this.setOverlay(null);
        break;
      case 'remove': {
        const ids = new Set(Array.isArray(message.payload) ? (message.payload as number[]) : []);
        this.drop(ids);
        break;
      }
      case 'copy': {
        const value = String((message.payload as { text?: unknown } | undefined)?.text ?? '');
        copyText(value);
        this.localId -= 1;
        this.push({ id: this.localId, name: 'Copied', text: value, system: true, at: now });
        break;
      }
      case 'message':
        if (message.payload && typeof message.payload === 'object') {
          const data = message.payload as Omit<Message, 'at'>;
          this.push({ ...data, name: String(data.name ?? ''), text: String(data.text ?? ''), at: now });
        }
        break;
      default:
        break;
    }
    this.invalidate();
  }

  private listen(
    target: EventTarget,
    type: string,
    fn: (e: Event) => void,
    options?: boolean | AddEventListenerOptions,
  ) {
    target.addEventListener(type, fn, options);
    this.cleanup.push(() => target.removeEventListener(type, fn, options));
  }

  private refreshFonts() {
    if (this.disposed) return;
    clearMeasure();
    this.fontEpoch += 1;
    this.invalidate();
  }

  private resize() {
    this.dpr = window.devicePixelRatio || 1;
    this.scale = clamp(window.innerHeight / 1080, 0.7, 2);
    this.vh = window.innerHeight / this.scale;
    this.canvas.width = Math.round(window.innerWidth * this.dpr);
    this.canvas.height = Math.round(window.innerHeight * this.dpr);
    this.fieldBox = '';
    this.reasonBox = '';
  }

  private touch() {
    this.blinkAt = Date.now();
    this.invalidate();
  }

  private invalidate = () => {
    if (this.raf || this.disposed) return;
    window.clearTimeout(this.timer);
    this.timer = 0;
    this.raf = window.requestAnimationFrame(this.frame);
  };

  private frame = () => {
    this.raf = 0;
    if (this.disposed) return;
    const wake = this.draw(Date.now());
    if (wake <= 16) this.invalidate();
    else if (Number.isFinite(wake)) this.timer = window.setTimeout(this.invalidate, wake);
  };

  private shut() {
    if (!this.open) return;
    this.open = false;
    this.closedAt = Date.now();
    this.scroll = this.scrollTarget = 0;
    this.unseen = 0;
    this.setOverlay(null);
    this.canvas.style.pointerEvents = 'none';
    this.canvas.style.cursor = 'default';
    this.hover = null;
    this.input.blur();
    this.reason.blur();
  }

  private push(message: Message) {
    this.messages.push(message);
    if (this.messages.length > HISTORY) {
      for (const gone of this.messages.splice(0, this.messages.length - HISTORY)) this.layouts.delete(gone.id);
    }
    if (this.open && this.scrollTarget > STICK) {
      const added = this.layout(this.messages.length - 1).height;
      this.scroll += added;
      this.scrollTarget += added;
      this.unseen += 1;
    }
  }

  private drop(ids: Set<number>) {
    if (ids.size === 0) return;
    this.messages = this.messages.filter((m) => !ids.has(m.id));
    for (const id of ids) this.layouts.delete(id);
    const current = this.overlay;
    if (current && current.kind !== 'blocks' && ids.has(current.message.id)) this.setOverlay(null);
  }

  private focus() {
    if (!this.open || this.disposed) return;
    const target = this.overlay?.kind === 'form' ? this.reason : this.input;
    if (document.activeElement !== target) target.focus({ preventScroll: true });
  }

  private setOverlay(next: Overlay) {
    const prev = this.overlay;
    this.overlay = next;
    this.menuIndex = -1;
    if (
      next?.kind !== prev?.kind ||
      (next && prev && next.kind !== 'blocks' && prev.kind !== 'blocks' && next.message.id !== prev.message.id)
    )
      this.overlayAt = Date.now();
    if (next?.kind === 'form') {
      const options = next.action === 'warn' ? [] : DURATIONS[next.action];
      this.form = { duration: options[0]?.value ?? '', busy: false, error: null };
      this.reason.value = '';
      this.reasonScroll.v = 0;
    }
    if (next?.kind === 'blocks') this.blocksScroll = 0;
    if (next?.kind !== 'form' && document.activeElement === this.reason) this.reason.blur();
    this.touch();
    window.requestAnimationFrame(() => this.focus());
  }

  private flash(text: string, error = false) {
    this.status = { text, error, at: Date.now() };
    this.invalidate();
  }

  private canAct(m: Message) {
    return !m.system && typeof m.src === 'number' && m.src !== this.self && m.id > 0;
  }

  private matches() {
    const text = this.input.value;
    if (!text.startsWith('/')) return { typed: null as string | null, list: [] as Command[], hasArgs: false };
    const typed = text.slice(1).split(' ')[0].toLowerCase();
    const hasArgs = text.includes(' ');
    const list = this.commands
      .filter((c) => (hasArgs ? c.name === typed : c.name.startsWith(typed)))
      .slice(0, SUGGEST_MAX);
    return { typed, list, hasArgs };
  }

  private accept(command: Command) {
    this.input.value = `/${command.name} `;
    this.input.setSelectionRange(this.input.value.length, this.input.value.length);
    this.pick = -1;
    this.touch();
  }

  private finish(value: string) {
    if (value) this.history = [value, ...this.history.slice(0, 19)];
    this.shut();
    this.invalidate();
    call('chat', value ? 'send' : 'close', value ? { text: value } : undefined);
  }

  private menuItems(m: Message): MenuItem[] {
    const items: MenuItem[] = [
      {
        id: 'copy',
        icon: 'copy',
        label: 'Copy message',
        run: () => {
          copyText(m.text);
          this.setOverlay(null);
          this.flash('Message copied');
        },
      },
    ];
    if (!this.canAct(m)) return items;
    items.push({
      id: 'block',
      icon: 'userX',
      label: 'Block player',
      hint: 'Hide their messages',
      run: () => {
        void this.block(m);
      },
    });
    if (this.perms.delete)
      items.push({
        id: 'delete',
        icon: 'trash',
        label: 'Delete message',
        staff: true,
        run: () => {
          void this.remove(m);
        },
      });
    if (this.perms.warn)
      items.push({
        id: 'warn',
        icon: 'alert',
        label: 'Warn',
        staff: true,
        run: () => this.setOverlay({ kind: 'form', message: m, action: 'warn' }),
      });
    if (this.perms.mute)
      items.push({
        id: 'mute',
        icon: 'micOff',
        label: 'Mute',
        staff: true,
        run: () => this.setOverlay({ kind: 'form', message: m, action: 'mute' }),
      });
    if (this.perms.ban)
      items.push({
        id: 'ban',
        icon: 'ban',
        label: 'Ban',
        danger: true,
        staff: true,
        run: () => this.setOverlay({ kind: 'form', message: m, action: 'ban' }),
      });
    return items;
  }

  private toggleMenu(m: Message) {
    const current = this.overlay;
    if (current && current.kind !== 'blocks' && current.message.id === m.id) this.setOverlay(null);
    else this.setOverlay({ kind: 'menu', message: m });
  }

  private async block(m: Message) {
    this.setOverlay(null);
    const response = await call<{ blocks: Blocked[]; hidden: number[] }>('chat', 'block', { id: m.id });
    if (!response.ok || !response.data) {
      this.flash(errorText(response.error), true);
      return;
    }
    this.blocks = Array.isArray(response.data.blocks) ? response.data.blocks : [];
    this.drop(new Set(Array.isArray(response.data.hidden) ? response.data.hidden : []));
    this.flash(`Blocked ${m.name}`);
  }

  private async unblock(player: Blocked) {
    const response = await call<Blocked[]>('chat', 'unblock', { id: player.id });
    if (!response.ok) {
      this.flash(errorText(response.error), true);
      return;
    }
    this.blocks = Array.isArray(response.data) ? response.data : [];
    this.flash(`Unblocked ${player.name}`);
  }

  private async remove(m: Message) {
    this.setOverlay(null);
    const response = await call('chat', 'moderate', { id: m.id, action: 'delete' });
    if (!response.ok) this.flash(errorText(response.error), true);
  }

  private async submit() {
    const current = this.overlay;
    if (current?.kind !== 'form' || this.form.busy) return;
    const reason = this.reason.value.trim();
    if (reason.length < 3) {
      this.form.error = 'Reason must be at least 3 characters';
      this.touch();
      return;
    }
    const { message, action } = current;
    const duration = this.form.duration;
    this.form.busy = true;
    this.invalidate();
    const response = await call('chat', 'moderate', {
      id: message.id,
      action,
      reason,
      duration: duration || undefined,
    });
    if (this.overlay !== current) return;
    this.form.busy = false;
    if (!response.ok) {
      this.form.error = errorText(response.error);
      this.invalidate();
      return;
    }
    const label = action === 'warn' ? '' : (DURATIONS[action].find((o) => o.value === duration)?.label ?? duration);
    this.setOverlay(null);
    this.flash(
      action === 'warn'
        ? `Warned ${message.name}`
        : action === 'mute'
          ? `Muted ${message.name} for ${label}`
          : `Banned ${message.name}${duration === 'perm' ? ' permanently' : ` for ${label}`}`,
    );
  }

  private onKey(e: KeyboardEvent) {
    if (!this.open) return;
    const current = this.overlay;
    window.requestAnimationFrame(() => this.touch());

    if (current) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        this.setOverlay(current.kind === 'form' ? { kind: 'menu', message: current.message } : null);
        return;
      }
      if (current.kind === 'form') {
        if (document.activeElement !== this.reason) this.reason.focus({ preventScroll: true });
        if (e.key === 'Enter') {
          e.preventDefault();
          void this.submit();
        }
        return;
      }
      if (current.kind === 'menu' && (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'Enter')) {
        e.preventDefault();
        const items = this.menuItems(current.message);
        if (e.key === 'Enter') {
          items[this.menuIndex]?.run();
          return;
        }
        const size = items.length;
        this.menuIndex =
          e.key === 'ArrowUp' ? (this.menuIndex <= 0 ? size - 1 : this.menuIndex - 1) : (this.menuIndex + 1) % size;
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') e.preventDefault();
      return;
    }

    if (document.activeElement !== this.input) this.input.focus({ preventScroll: true });
    const { list, hasArgs } = this.matches();
    if (e.key === 'Escape') {
      e.preventDefault();
      this.finish('');
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      if (list.length > 0 && !hasArgs) this.accept(list[Math.max(this.pick, 0)]);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (this.pick >= 0 && list[this.pick] && !hasArgs) {
        this.accept(list[this.pick]);
        return;
      }
      this.finish(this.input.value.trim());
      return;
    }
    if (e.key === 'PageUp' || e.key === 'PageDown') {
      e.preventDefault();
      this.scrollBy((e.key === 'PageUp' ? 1 : -1) * this.listHeight() * 0.8);
      return;
    }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      if (list.length > 0 && !hasArgs) {
        const size = list.length;
        this.pick = e.key === 'ArrowUp' ? (this.pick <= 0 ? size - 1 : this.pick - 1) : (this.pick + 1) % size;
        return;
      }
      const next = this.cursor + (e.key === 'ArrowUp' ? 1 : -1);
      if (next < -1 || next >= this.history.length) return;
      this.cursor = next;
      this.input.value = next === -1 ? '' : this.history[next];
      this.input.setSelectionRange(this.input.value.length, this.input.value.length);
    }
  }

  private point(e: MouseEvent) {
    return { x: e.clientX / this.scale, y: e.clientY / this.scale };
  }

  private hit(x: number, y: number) {
    for (let i = this.zones.length - 1; i >= 0; i -= 1) {
      const z = this.zones[i];
      if (x >= z.x && x < z.x + z.w && y >= z.y && y < z.y + z.h) return z;
    }
    return null;
  }

  private updateHover() {
    const z = this.open ? this.hit(this.mouse.x, this.mouse.y) : null;
    const id = z?.id ?? null;
    this.canvas.style.cursor = z?.cursor ?? 'default';
    if (id !== this.hover) {
      this.hover = id;
      this.invalidate();
    }
  }

  private onMove(e: MouseEvent) {
    this.mouse = this.point(e);
    this.updateHover();
  }

  private onDown(e: MouseEvent) {
    e.preventDefault();
    if (!this.open) return;
    const { x, y } = this.point(e);
    const z = this.hit(x, y);
    if (e.button === 2) {
      if (z?.context) z.context();
      else if (this.overlay && !z?.keep) this.setOverlay(null);
      return;
    }
    if (e.button !== 0) return;
    if (this.overlay && !z?.keep) this.setOverlay(null);
    z?.click?.(x, y);
    this.focus();
    this.invalidate();
  }

  private onWheel(e: WheelEvent) {
    if (!this.open) return;
    e.preventDefault();
    const { x, y } = this.point(e);
    const dy = e.deltaMode === 1 ? e.deltaY * 20 : e.deltaY;
    for (let i = this.zones.length - 1; i >= 0; i -= 1) {
      const z = this.zones[i];
      if (x < z.x || x >= z.x + z.w || y < z.y || y >= z.y + z.h) continue;
      if (z.wheel) {
        z.wheel(dy);
        return;
      }
      if (z.id === 'card') return;
    }
  }

  private scrollBy(delta: number) {
    this.scrollTarget = clamp(this.scrollTarget + delta, 0, this.maxScroll);
    if (this.scrollTarget < STICK) this.unseen = 0;
    this.invalidate();
  }

  private listHeight() {
    return Math.round(clamp(this.vh * 0.32, 250, 340));
  }

  private layout(i: number): Layout {
    const m = this.messages[i];
    const key = `${this.fontEpoch}`;
    const cached = this.layouts.get(m.id);
    if (cached && cached.key === key) return cached;
    const ctx = this.ctx;
    const lines = wrap(ctx, m.text, TEXT_W, F.body);
    let head = Math.min(190, measure(ctx, F.name, String(m.name ?? ''), 0.2)) + 8;
    if (m.label && !m.system) head += Math.min(70, measure(ctx, F.label, `#${m.label}`)) + 8;
    if (m.role && !m.system) head += Math.min(130, measure(ctx, F.role, String(m.role).toUpperCase(), 1)) + 16 + 8;
    head += measure(ctx, F.small, '00:00') + 34;
    let body = 0;
    for (const line of lines) body = Math.max(body, measure(ctx, F.body, line));
    const w = Math.round(Math.min(ROW_W, TEXT_X + Math.max(head, body) + BP + 4 + STRIPES));
    const h = Math.max(BP * 2 + AV, BP + 20 + 2 + lines.length * LINE_H + BP - 2);
    const layout: Layout = { key, header: true, lines, rtl: isRtl(m.text), w, height: h + ROW_GAP };
    this.layouts.set(m.id, layout);
    return layout;
  }

  private image(url?: string) {
    if (!url || !/^(https?|nui):\/\//i.test(url)) return null;
    const known = this.images.get(url);
    if (known === undefined) {
      if (this.images.size >= 160) {
        const first = this.images.keys().next().value;
        if (first !== undefined) this.images.delete(first);
      }
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => this.invalidate();
      img.onerror = () => {
        this.images.set(url, null);
        this.invalidate();
      };
      img.src = url;
      this.images.set(url, img);
      return null;
    }
    return known && known.complete && known.naturalWidth > 0 ? known : null;
  }

  private zone(zone: Zone) {
    this.zones.push(zone);
  }

  private syncField(el: HTMLInputElement, box: Rect | null, last: 'fieldBox' | 'reasonBox') {
    const s = this.scale;
    const key = box
      ? `${Math.round(box.x * s)},${Math.round(box.y * s)},${Math.round(box.w * s)},${Math.round(box.h * s)}`
      : 'off';
    if (this[last] === key) return;
    this[last] = key;
    const r = box ?? { x: -100, y: -100, w: 1, h: 1 };
    el.style.left = `${r.x * s}px`;
    el.style.top = `${r.y * s}px`;
    el.style.width = `${r.w * s}px`;
    el.style.height = `${r.h * s}px`;
  }

  private draw(now: number) {
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(this.dpr * this.scale, 0, 0, this.dpr * this.scale, 0, 0);
    ctx.globalAlpha = 1;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.95)';
    ctx.shadowBlur = 5;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 1;
    this.zones = [];

    let wake = Infinity;
    const need = (ms: number) => {
      wake = Math.min(wake, Math.max(0, ms));
    };

    if (this.status && now - this.status.at >= STATUS_MS) this.status = null;
    if (this.status) need(this.status.at + STATUS_MS - now);

    if (this.hidden && !this.open) return wake;

    const x = X0;
    const y = Math.round(this.vh * TOP);
    const listH = this.listHeight();
    const list: Rect = { x, y: y + HEAD_H, w: W, h: listH };
    const entry: Rect = { x, y: list.y + listH, w: W, h: ENTRY_H };

    if (Math.abs(this.scrollTarget - this.scroll) > 0.5) {
      this.scroll += (this.scrollTarget - this.scroll) * 0.28;
      need(0);
    } else this.scroll = this.scrollTarget;

    if (this.open) {
      const t = easeOut(clamp((now - this.openedAt) / OPEN_MS));
      if (t < 1) need(0);
      ctx.save();
      ctx.globalAlpha = t;
      ctx.translate(0, (1 - t) * -6);
      this.drawPanel(x, y, listH);
      this.drawHead(x, y, now);
      ctx.restore();
    }

    need(this.drawList(list, now));

    if (this.open) {
      const t = easeOut(clamp((now - this.openedAt) / OPEN_MS));
      ctx.save();
      ctx.globalAlpha = t;
      ctx.translate(0, (1 - t) * -6);
      need(this.drawEntry(entry, now));
      ctx.shadowColor = 'transparent';
      this.drawSuggest(x, entry.y + 4);
      ctx.restore();
      ctx.shadowColor = 'transparent';
      need(this.drawCard(x + 8, list.y + listH - 8, list.y + 6, now, list));
    } else {
      this.syncField(this.input, null, 'fieldBox');
      this.syncField(this.reason, null, 'reasonBox');
    }

    const z = this.open ? this.hit(this.mouse.x, this.mouse.y) : null;
    if ((z?.id ?? null) !== this.hover) {
      this.hover = z?.id ?? null;
      this.canvas.style.cursor = z?.cursor ?? 'default';
      need(0);
    }
    return wake;
  }

  private drawPanel(x: number, y: number, listH: number) {
    const ctx = this.ctx;
    const h = HEAD_H + listH + ENTRY_H + HINT_H;
    const red = ctx.createLinearGradient(x, y + 8, x + 40, y + HEAD_H - 8);
    red.addColorStop(0, C.accent);
    red.addColorStop(1, C.accentDeep);
    ctx.fillStyle = red;
    ctx.beginPath();
    ctx.moveTo(x, y + 8);
    ctx.lineTo(x + 42, y + 8);
    ctx.lineTo(x + 32, y + HEAD_H - 8);
    ctx.lineTo(x, y + HEAD_H - 8);
    ctx.closePath();
    ctx.fill();

    ctx.save();
    ctx.shadowColor = 'transparent';
    round(ctx, x, y + HEAD_H + listH + 4, W, ENTRY_H - 8, 8);
    ctx.fillStyle = C.entry;
    ctx.fill();
    ctx.restore();
    this.zone({ id: 'panel', x, y, w: W, h });
  }

  private drawHead(x: number, y: number, now: number) {
    const ctx = this.ctx;
    const cy = y + HEAD_H / 2;
    icon(ctx, 'chat', x + 8, cy - 8, 16, C.bone, 2);
    let cx = x + 52;
    cx += drawText(ctx, 'CHAT', cx, cy + 1, { font: F.title, color: C.bone, spacing: 1.5 }) + 18;

    const blocksOn = this.overlay?.kind === 'blocks';
    const hovered = this.hover === 'blocks';
    const count = this.blocks.length > 0 ? String(this.blocks.length) : '';
    const countW = count ? measure(ctx, F.tag, count, 1) + 8 : 0;
    const labelW = measure(ctx, F.tag, 'BLOCKED', 1.6);
    const bw = 22 + labelW + countW;
    const bx = x + W - PAD - bw;
    const tone = blocksOn || hovered ? C.bone : C.muted;
    icon(ctx, 'userX', bx, cy - 7.5, 15, tone, 2);
    drawText(ctx, 'BLOCKED', bx + 22, cy + 1, { font: F.tag, color: tone, spacing: 1.6 });
    if (count) drawText(ctx, count, bx + 22 + labelW + 8, cy + 1, { font: F.tag, color: C.accent, spacing: 1 });
    this.zone({
      id: 'blocks',
      x: bx - 6,
      y: y + 6,
      w: bw + 12,
      h: HEAD_H - 12,
      cursor: 'pointer',
      keep: true,
      click: () => this.setOverlay(blocksOn ? null : { kind: 'blocks' }),
    });

    if (this.status) {
      const left = STATUS_MS - (now - this.status.at);
      ctx.save();
      ctx.globalAlpha *= clamp(left / 300) * clamp((now - this.status.at) / 150);
      drawText(ctx, this.status.text, cx, cy + 1, {
        font: F.button,
        color: this.status.error ? C.danger : C.accent,
        spacing: 0.4,
        max: bx - 16 - cx,
      });
      ctx.restore();
    }
  }

  private drawList(list: Rect, now: number) {
    const ctx = this.ctx;
    let wake = Infinity;
    const open = this.open;
    const target = this.overlay && this.overlay.kind !== 'blocks' ? this.overlay.message.id : null;

    let total = 0;
    for (let i = 0; i < this.messages.length; i += 1) total += this.layout(i).height;
    this.maxScroll = Math.max(0, total + 14 - list.h);
    if (this.scrollTarget > this.maxScroll) this.scrollTarget = this.maxScroll;

    if (open) this.zone({ id: 'list', x: list.x, y: list.y, w: list.w, h: list.h, wheel: (dy) => this.scrollBy(-dy) });

    ctx.save();
    ctx.beginPath();
    ctx.rect(list.x, list.y + (open ? 0 : -4), list.w, list.h + (open ? 0 : 4));
    ctx.clip();
    let bottom = list.y + list.h - 8 + this.scroll;
    for (let i = this.messages.length - 1; i >= 0; i -= 1) {
      const m = this.messages[i];
      const lay = this.layout(i);
      const top = bottom - lay.height;
      if (top > list.y + list.h) {
        bottom = top;
        continue;
      }
      if (bottom < list.y) break;

      let alpha = 1;
      if (!open) {
        const until = Math.max(m.at + FADE_AT, this.closedAt + LINGER);
        if (now >= until + FADE_MS) {
          bottom = top;
          continue;
        }
        if (now < until) wake = Math.min(wake, until - now);
        else {
          alpha = 1 - (now - until) / FADE_MS;
          wake = 0;
        }
      }
      const enter = clamp((now - m.at) / ENTER_MS);
      if (enter < 1) wake = 0;
      const edge = clamp((bottom - list.y - 4) / 40);
      ctx.globalAlpha = alpha * easeOut(enter) * edge;
      this.drawRow(m, lay, list.x + INSET - (1 - easeOut(enter)) * 12, top, open, target === m.id);
      bottom = top;
    }
    ctx.restore();

    if (open) {
      if (this.maxScroll > 0) {
        const thumb = Math.max(28, list.h * (list.h / (total + 14)));
        const ty = list.y + (list.h - thumb) * (1 - this.scroll / this.maxScroll);
        ctx.fillStyle = C.line;
        round(ctx, list.x + W - 5, list.y + 4, 3, list.h - 8, 1.5);
        ctx.fill();
        ctx.fillStyle = C.faint;
        round(ctx, list.x + W - 5, clamp(ty, list.y + 4, list.y + list.h - 4 - thumb), 3, thumb, 1.5);
        ctx.fill();
      }
      if (this.messages.length === 0) {
        drawText(ctx, 'NO MESSAGES YET', list.x + PAD, list.y + list.h - 22, {
          font: F.label,
          color: C.muted,
          spacing: 2,
        });
      }
      if (this.unseen > 0) {
        const label = `${this.unseen} NEW`;
        const w = measure(ctx, F.tag, label, 1.4) + 40;
        const bx = list.x + W - PAD - w;
        const by = list.y + list.h - 34;
        const hovered = this.hover === 'unseen';
        ctx.fillStyle = hovered ? C.accentHover : C.accent;
        slant(ctx, bx, by, w, 24, 6);
        ctx.fill();
        icon(ctx, 'arrowDown', bx + 12, by + 5, 14, C.ink, 2.2);
        drawText(ctx, label, bx + 30, by + 13, { font: F.tag, color: C.ink, spacing: 1.4 });
        this.zone({
          id: 'unseen',
          x: bx,
          y: by,
          w,
          h: 24,
          cursor: 'pointer',
          click: () => {
            this.scrollTarget = 0;
            this.unseen = 0;
          },
        });
      }
    }
    return wake;
  }

  private drawRow(m: Message, lay: Layout, x: number, top: number, open: boolean, active: boolean) {
    const ctx = this.ctx;
    const y = top + ROW_GAP;
    const h = lay.height - ROW_GAP;
    const w = lay.w;
    const hovered = open && (this.hover === `row:${m.id}` || this.hover === `more:${m.id}`);
    const roleColor = safeColor(m.roleColor, C.muted);

    round(ctx, x, y, w, h, 8);
    ctx.save();
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = hovered ? C.bubbleHover : C.bubble;
    ctx.fill();
    ctx.clip();
    const hue = /^#[0-9a-f]{6}$/i.test(String(m.roleColor ?? '').trim()) && !m.system ? roleColor : C.accent;
    const wash = ctx.createLinearGradient(x, y, x + w, y);
    wash.addColorStop(0, tint(hue, 0.2));
    wash.addColorStop(0.7, tint(hue, 0.04));
    wash.addColorStop(1, tint(hue, 0.1));
    ctx.fillStyle = wash;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = tint(hue, 0.9);
    ctx.fillRect(x, y, 3, h);
    const lean = 20;
    for (const [right, width, alpha] of [
      [30, 12, 0.5],
      [12, 6, 0.34],
    ]) {
      const sx = x + w - right;
      ctx.fillStyle = tint(hue, alpha);
      ctx.beginPath();
      ctx.moveTo(sx, y);
      ctx.lineTo(sx + width, y);
      ctx.lineTo(sx + width - lean, y + h);
      ctx.lineTo(sx - lean, y + h);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    if (active || m.system) {
      ctx.fillStyle = C.accentSoft;
      ctx.fill();
    }

    this.drawAvatar(m, x + BP, y + BP, roleColor);

    const mid = y + BP + 10;
    let hx = x + TEXT_X;
    const nameColor = m.system ? C.accent : safeColor(m.nameColor, C.bone);
    hx += drawText(ctx, String(m.name ?? ''), hx, mid, { font: F.name, color: nameColor, spacing: 0.2, max: 190 }) + 8;
    if (m.label && !m.system)
      hx += drawText(ctx, `#${m.label}`, hx, mid + 1, { font: F.label, color: C.faint, max: 70 }) + 8;
    if (m.role && !m.system) {
      const role = String(m.role).toUpperCase();
      const rw = Math.min(130, measure(ctx, F.role, role, 1)) + 16;
      round(ctx, hx, mid - 9, rw, 18, 6);
      ctx.fillStyle = tint(roleColor, 0.16);
      ctx.fill();
      drawText(ctx, role, hx + 8, mid + 1, { font: F.role, color: roleColor, spacing: 1, max: 130 });
      hx += rw + 8;
    }
    if (!hovered && !active) drawText(ctx, timeOf(m.at), hx, mid + 1, { font: F.small, color: C.faint });

    const textColor = m.system ? C.soft : C.bone;
    let cy = y + BP + 22;
    for (const line of lay.lines) {
      const ly = cy + LINE_H / 2;
      if (lay.rtl)
        drawText(ctx, line, x + w - BP - 4 - STRIPES, ly, {
          font: F.body,
          color: textColor,
          align: 'right',
          rtl: true,
        });
      else drawText(ctx, line, x + TEXT_X, ly, { font: F.body, color: textColor });
      cy += LINE_H;
    }

    if (!open) return;
    this.zone({ id: `row:${m.id}`, x, y, w, h, context: () => this.toggleMenu(m) });
    if (hovered || active) {
      const bx = x + w - BP - 26;
      const by = y + BP - 2;
      const on = active || this.hover === `more:${m.id}`;
      if (on) {
        round(ctx, bx, by, 28, 24, 7);
        ctx.fillStyle = C.chip;
        ctx.fill();
      }
      icon(ctx, 'more', bx + 5, by + 3, 18, on ? C.accent : C.soft, 3.4);
      this.zone({
        id: `more:${m.id}`,
        x: bx,
        y: by,
        w: 28,
        h: 24,
        cursor: 'pointer',
        keep: true,
        click: () => this.toggleMenu(m),
      });
    }
  }

  private drawAvatar(m: Message, x: number, y: number, ring: string) {
    const ctx = this.ctx;
    ctx.save();
    round(ctx, x, y, AV, AV, 9);
    ctx.fillStyle = C.tile;
    ctx.fill();
    ctx.clip();
    if (m.system) {
      icon(ctx, 'info', x + 8, y + 8, 18, C.accent, 2.2);
    } else {
      const img = this.image(m.avatar);
      if (img) {
        const side = Math.min(img.naturalWidth, img.naturalHeight);
        ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, x, y, AV, AV);
      } else {
        const initial = Array.from(String(m.name ?? '?').trim())[0] ?? '?';
        drawText(ctx, initial.toUpperCase(), x + AV / 2, y + AV / 2 + 1, {
          font: F.avatar,
          color: ring,
          align: 'center',
        });
      }
    }
    ctx.restore();
  }

  private drawField(
    el: HTMLInputElement,
    area: Rect,
    f: string,
    color: string,
    placeholder: string,
    scroll: Scroll,
    now: number,
    command = false,
  ) {
    const ctx = this.ctx;
    const value = el.value;
    const rtl = isRtl(value);
    const cy = area.y + area.h / 2;
    const focused = document.activeElement === el;
    ctx.save();
    ctx.beginPath();
    ctx.rect(area.x - 2, area.y, area.w + 4, area.h);
    ctx.clip();

    if (!value) {
      scroll.v = 0;
      drawText(ctx, placeholder, area.x, cy, { font: f, color: C.faint, max: area.w });
    }
    const off = (i: number) => measure(ctx, f, value.slice(0, i));
    const full = off(value.length);
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const caret = el.selectionDirection === 'backward' ? start : end;
    const caretOff = off(caret);
    if (caretOff - scroll.v > area.w - 2) scroll.v = caretOff - area.w + 2;
    if (caretOff - scroll.v < 0) scroll.v = caretOff;
    scroll.v = clamp(scroll.v, 0, Math.max(0, full - area.w + 2));
    const pos = (o: number) => (rtl ? area.x + area.w + scroll.v - o : area.x - scroll.v + o);

    if (focused && end > start) {
      const a = pos(off(start));
      const b = pos(off(end));
      ctx.fillStyle = C.selection;
      ctx.fillRect(Math.min(a, b), cy - 11, Math.abs(b - a), 22);
    }
    if (value) {
      if (command && !rtl && value.startsWith('/')) {
        const token = value.split(' ')[0];
        const tw = drawText(ctx, token, pos(0), cy, { font: f, color: C.accent });
        drawText(ctx, value.slice(token.length), pos(0) + tw, cy, { font: f, color });
      } else {
        drawText(ctx, value, pos(0), cy, { font: f, color, rtl, align: rtl ? 'right' : 'left' });
      }
    }
    let wake = Infinity;
    if (focused) {
      const phase = (now - this.blinkAt) % (BLINK * 2);
      if (phase < BLINK) {
        ctx.fillStyle = C.accent;
        ctx.fillRect(Math.round(pos(caretOff)) - 1, cy - 11, 2, 22);
      }
      wake = BLINK - (phase % BLINK);
    }
    ctx.restore();
    return wake;
  }

  private placeCaret(el: HTMLInputElement, area: Rect, f: string, scroll: Scroll, px: number) {
    const value = el.value;
    const rtl = isRtl(value);
    const rel = rtl ? area.x + area.w + scroll.v - px : px - area.x + scroll.v;
    let best = value.length;
    let bestD = Infinity;
    for (let i = 0; i <= value.length; i += 1) {
      const code = value.charCodeAt(i);
      if (i < value.length && code >= 0xdc00 && code <= 0xdfff) continue;
      const d = Math.abs(measure(this.ctx, f, value.slice(0, i)) - rel);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    el.focus({ preventScroll: true });
    el.setSelectionRange(best, best);
    this.touch();
  }

  private drawEntry(entry: Rect, now: number) {
    const ctx = this.ctx;
    const value = this.input.value;
    const command = value.startsWith('/');
    const ey = entry.y + 4;
    const eh = entry.h - 8;
    ctx.fillStyle = C.accent;
    round(ctx, entry.x, ey + 8, 3, eh - 16, 1.5);
    ctx.fill();

    const cy = ey + eh / 2;
    ctx.fillStyle = command ? C.accent : C.chip;
    round(ctx, entry.x + PAD, cy - 11, TAG_W, 22, 7);
    ctx.fill();
    drawText(ctx, command ? 'CMD' : 'ALL', entry.x + PAD + TAG_W / 2, cy + 1, {
      font: F.tag,
      color: command ? C.ink : C.muted,
      spacing: 1.5,
      align: 'center',
    });

    const left = MAX_LENGTH - value.length;
    drawText(ctx, String(left), entry.x + W - PAD, cy + 1, {
      font: F.label,
      color: left <= 20 ? C.accent : C.faint,
      align: 'right',
    });

    const area: Rect = { x: entry.x + PAD + TAG_W + 12, y: ey + 4, w: W - PAD * 2 - TAG_W - 12 - 42, h: eh - 8 };
    const wake = this.drawField(this.input, area, F.input, C.bone, 'Say something...', this.inputScroll, now, true);
    this.syncField(this.input, area, 'fieldBox');
    this.zone({
      id: 'entry',
      x: entry.x,
      y: ey,
      w: entry.w,
      h: eh,
      cursor: 'text',
      click: (px) => this.placeCaret(this.input, area, F.input, this.inputScroll, px),
    });

    let hx = entry.x + PAD;
    const hy = entry.y + entry.h + HINT_H / 2;
    for (const [key, label] of [
      ['Enter', 'send'],
      ['Esc', 'close'],
      ['\u2191', 'last message'],
    ]) {
      const kw = measure(ctx, F.small, key) + 12;
      round(ctx, hx, hy - 9, kw, 18, 5);
      ctx.fillStyle = C.chip;
      ctx.fill();
      drawText(ctx, key, hx + kw / 2, hy + 1, { font: F.small, color: C.soft, align: 'center' });
      hx += kw + 6;
      hx += drawText(ctx, label, hx, hy + 1, { font: F.small, color: C.faint }) + 14;
    }
    return wake;
  }

  private drawSuggest(x: number, bottom: number) {
    const ctx = this.ctx;
    const { list, hasArgs } = this.matches();
    if (list.length === 0) return;
    const h = list.length * SUGGEST_H + 12;
    const y = bottom - h;
    ctx.fillStyle = C.card;
    ctx.fillRect(x, y, W, h);
    ctx.fillStyle = C.border;
    ctx.fillRect(x, y, W, 1);
    this.zone({ id: 'suggest', x, y, w: W, h });
    list.forEach((c, i) => {
      const ry = y + 6 + i * SUGGEST_H;
      const id = `cmd:${c.name}`;
      const on = i === this.pick || this.hover === id;
      if (on) {
        ctx.fillStyle = C.hover;
        ctx.fillRect(x, ry, W, SUGGEST_H);
        ctx.fillStyle = C.accent;
        ctx.fillRect(x, ry, 3, SUGGEST_H);
      }
      const cy = ry + SUGGEST_H / 2;
      let cx = x + PAD;
      cx += drawText(ctx, `/${c.name}`, cx, cy, { font: F.command, color: on ? C.accent : C.soft, spacing: 0.3 }) + 10;
      if (c.args) cx += drawText(ctx, String(c.args), cx, cy + 1, { font: F.args, color: C.muted, max: 170 }) + 10;
      drawText(ctx, String(c.description ?? ''), cx, cy + 1, {
        font: F.desc,
        color: on ? C.soft : C.muted,
        max: x + W - PAD - cx,
      });
      if (!hasArgs) this.zone({ id, x, y: ry, w: W, h: SUGGEST_H, cursor: 'pointer', click: () => this.accept(c) });
    });
  }

  private cardHeight() {
    const o = this.overlay;
    if (!o) return 0;
    if (o.kind === 'menu') {
      const items = this.menuItems(o.message);
      return CARD_HEAD + items.length * ITEM_H + (items.some((i) => i.staff) ? 11 : 0) + 10;
    }
    if (o.kind === 'blocks') return CARD_HEAD + Math.max(1, Math.min(this.blocks.length, BLOCK_ROWS)) * ITEM_H + 12;
    const quote = Math.min(2, wrap(this.ctx, o.message.text, CARD_W - CARD_PAD * 2 - 12, F.quote).length);
    const chips = o.action === 'warn' ? 0 : 30 + 14;
    return CARD_HEAD + quote * 19 + 16 + chips + 38 + (this.form.error ? 22 : 8) + 36 + CARD_PAD;
  }

  private drawCard(x: number, bottom: number, minY: number, now: number, list: Rect) {
    const o = this.overlay;
    if (!o) {
      this.syncField(this.reason, null, 'reasonBox');
      return Infinity;
    }
    const ctx = this.ctx;
    const h = this.cardHeight();
    const y = Math.max(minY, bottom - h);
    const t = easeOut(clamp((now - this.overlayAt) / CARD_MS));
    let wake = t < 1 ? 0 : Infinity;

    ctx.save();
    ctx.globalAlpha = t;
    ctx.fillStyle = C.dim;
    ctx.fillRect(list.x, list.y, list.w, list.h);
    ctx.translate(0, (1 - t) * 8);
    cut(ctx, x, y, CARD_W, h, 8);
    ctx.fillStyle = C.card;
    ctx.fill();
    ctx.strokeStyle = C.border;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = C.accent;
    ctx.fillRect(x + CARD_PAD, y, 46, 2);
    this.zone({ id: 'card', x, y, w: CARD_W, h, keep: true });

    const head = (title: string, sub: string) => {
      const cy = y + 27;
      const tw = drawText(ctx, title.toUpperCase(), x + CARD_PAD, cy, {
        font: F.cardTitle,
        color: C.bone,
        spacing: 1,
        max: CARD_W - CARD_PAD * 2 - 40,
      });
      if (sub)
        drawText(ctx, sub, x + CARD_PAD + tw + 9, cy + 1, {
          font: F.cardSub,
          color: C.muted,
          max: CARD_W - CARD_PAD * 2 - 40 - tw - 9,
        });
      const bx = x + CARD_W - CARD_PAD - 22;
      const on = this.hover === 'card:close';
      icon(ctx, 'x', bx + 4, cy - 7, 14, on ? C.bone : C.muted, 2.2);
      this.zone({
        id: 'card:close',
        x: bx - 2,
        y: cy - 13,
        w: 28,
        h: 26,
        cursor: 'pointer',
        keep: true,
        click: () => this.setOverlay(o.kind === 'form' ? { kind: 'menu', message: o.message } : null),
      });
    };

    if (o.kind === 'menu') {
      head(String(o.message.name ?? ''), o.message.label && !o.message.system ? `#${o.message.label}` : '');
      let iy = y + CARD_HEAD - 6;
      let divided = false;
      this.menuItems(o.message).forEach((item, i) => {
        if (item.staff && !divided) {
          divided = true;
          ctx.fillStyle = C.line;
          ctx.fillRect(x + CARD_PAD, iy + 5, CARD_W - CARD_PAD * 2, 1);
          iy += 11;
        }
        const id = `item:${item.id}`;
        const on = this.hover === id || this.menuIndex === i;
        const tone = item.danger ? C.danger : on ? C.bone : C.soft;
        if (on) {
          ctx.fillStyle = C.hover;
          ctx.fillRect(x, iy, CARD_W, ITEM_H);
          ctx.fillStyle = item.danger ? C.danger : C.accent;
          ctx.fillRect(x, iy + 9, 2, ITEM_H - 18);
        }
        const cy = iy + ITEM_H / 2;
        icon(ctx, item.icon, x + CARD_PAD, cy - 8, 16, item.danger ? C.danger : on ? C.accent : C.muted, 2);
        drawText(ctx, item.label, x + CARD_PAD + 28, cy, { font: F.item, color: tone, spacing: 0.4 });
        if (item.hint)
          drawText(ctx, item.hint, x + CARD_W - CARD_PAD, cy + 1, { font: F.hint, color: C.faint, align: 'right' });
        this.zone({ id, x, y: iy, w: CARD_W, h: ITEM_H, cursor: 'pointer', keep: true, click: item.run });
        iy += ITEM_H;
      });
      this.syncField(this.reason, null, 'reasonBox');
    }

    if (o.kind === 'blocks') {
      head('Blocked players', String(this.blocks.length));
      const ly = y + CARD_HEAD - 4;
      const rows = Math.min(this.blocks.length, BLOCK_ROWS);
      const lh = Math.max(1, rows) * ITEM_H;
      const max = Math.max(0, (this.blocks.length - BLOCK_ROWS) * ITEM_H);
      this.blocksScroll = clamp(this.blocksScroll, 0, max);
      if (this.blocks.length === 0) {
        drawText(ctx, 'You have not blocked anyone', x + CARD_PAD, ly + ITEM_H / 2, { font: F.reason, color: C.muted });
      } else {
        ctx.save();
        ctx.beginPath();
        ctx.rect(x, ly, CARD_W, lh);
        ctx.clip();
        this.blocks.forEach((player, i) => {
          const ry = ly + i * ITEM_H - this.blocksScroll;
          if (ry + ITEM_H < ly || ry > ly + lh) return;
          if (i > 0) {
            ctx.fillStyle = C.line;
            ctx.fillRect(x + CARD_PAD, ry, CARD_W - CARD_PAD * 2, 1);
          }
          const cy = ry + ITEM_H / 2;
          const id = `unblock:${player.id}`;
          const on = this.hover === id;
          const bw = measure(ctx, F.tag, 'UNBLOCK', 1.6);
          drawText(ctx, String(player.name ?? ''), x + CARD_PAD, cy, {
            font: F.item,
            color: C.bone,
            max: CARD_W - CARD_PAD * 2 - bw - 14,
          });
          drawText(ctx, 'UNBLOCK', x + CARD_W - CARD_PAD, cy + 1, {
            font: F.tag,
            color: on ? C.bone : C.accent,
            spacing: 1.6,
            align: 'right',
          });
          const zy = Math.max(ry, ly);
          const zh = Math.min(ry + ITEM_H, ly + lh) - zy;
          if (zh > 0)
            this.zone({
              id,
              x: x + CARD_W - CARD_PAD - bw - 8,
              y: zy,
              w: bw + 16,
              h: zh,
              cursor: 'pointer',
              keep: true,
              click: () => {
                void this.unblock(player);
              },
            });
        });
        ctx.restore();
        if (max > 0)
          this.zone({
            id: 'card:list',
            x,
            y: ly,
            w: CARD_W - CARD_PAD - 60,
            h: lh,
            keep: true,
            wheel: (dy) => {
              this.blocksScroll = clamp(this.blocksScroll + dy, 0, max);
              this.invalidate();
            },
          });
      }
      this.syncField(this.reason, null, 'reasonBox');
    }

    if (o.kind === 'form') {
      const { message, action } = o;
      head(ACTION_LABEL[action], String(message.name ?? ''));
      let fy = y + CARD_HEAD;
      const inner = CARD_W - CARD_PAD * 2;
      const quote = wrap(ctx, message.text, inner - 12, F.quote);
      const shown = quote.slice(0, 2);
      if (quote.length > 2) shown[1] = fit(ctx, `${shown[1]} ${quote.slice(2).join(' ')}`, inner - 12, F.quote);
      const qrtl = isRtl(message.text);
      ctx.fillStyle = 'rgba(236, 236, 236, 0.2)';
      ctx.fillRect(qrtl ? x + CARD_W - CARD_PAD - 2 : x + CARD_PAD, fy, 2, shown.length * 19);
      shown.forEach((line, i) => {
        const ly = fy + i * 19 + 9.5;
        if (qrtl)
          drawText(ctx, line, x + CARD_W - CARD_PAD - 12, ly, {
            font: F.quote,
            color: C.muted,
            align: 'right',
            rtl: true,
          });
        else drawText(ctx, line, x + CARD_PAD + 12, ly, { font: F.quote, color: C.muted });
      });
      fy += shown.length * 19 + 16;

      if (action !== 'warn') {
        const options = DURATIONS[action];
        const gap = 4;
        const cw = (inner - gap * (options.length - 1)) / options.length;
        options.forEach((opt, i) => {
          const cx = x + CARD_PAD + i * (cw + gap);
          const id = `chip:${opt.value}`;
          const sel = this.form.duration === opt.value;
          const on = this.hover === id;
          ctx.fillStyle = sel ? C.accent : on ? C.chipHover : C.chip;
          ctx.fillRect(cx, fy, cw, 30);
          drawText(ctx, opt.label, cx + cw / 2, fy + 16, {
            font: F.button,
            color: sel ? C.ink : on ? C.bone : C.muted,
            align: 'center',
            spacing: 0.4,
          });
          this.zone({
            id,
            x: cx,
            y: fy,
            w: cw,
            h: 30,
            cursor: 'pointer',
            keep: true,
            click: () => {
              this.form.duration = opt.value;
              this.invalidate();
            },
          });
        });
        fy += 30 + 14;
      }

      const field: Rect = { x: x + CARD_PAD + 2, y: fy, w: inner - 4, h: 34 };
      const focused = document.activeElement === this.reason;
      wake = Math.min(wake, this.drawField(this.reason, field, F.reason, C.bone, 'Reason', this.reasonScroll, now));
      ctx.fillStyle = this.form.error ? C.danger : focused ? C.accent : 'rgba(236, 236, 236, 0.2)';
      ctx.fillRect(x + CARD_PAD, fy + 35, inner, 1);
      this.syncField(this.reason, field, 'reasonBox');
      this.zone({
        id: 'reason',
        x: x + CARD_PAD,
        y: fy,
        w: inner,
        h: 36,
        cursor: 'text',
        keep: true,
        click: (px) => this.placeCaret(this.reason, field, F.reason, this.reasonScroll, px),
      });
      fy += 38;

      if (this.form.error) {
        drawText(ctx, this.form.error, x + CARD_PAD, fy + 9, { font: F.hint, color: C.danger, max: inner });
        fy += 22;
      } else fy += 8;

      const label = this.form.busy ? 'SENDING' : ACTION_LABEL[action].toUpperCase();
      const bw = measure(ctx, F.button, label, 1.8) + 44;
      const bx = x + CARD_W - CARD_PAD - bw;
      const confirmOn = this.hover === 'confirm' && !this.form.busy;
      const danger = action === 'ban';
      ctx.save();
      if (this.form.busy) ctx.globalAlpha *= 0.55;
      ctx.fillStyle = danger ? (confirmOn ? C.dangerHover : C.danger) : confirmOn ? C.accentHover : C.accent;
      slant(ctx, bx, fy, bw, 34, 8);
      ctx.fill();
      drawText(ctx, label, bx + bw / 2, fy + 18, {
        font: F.button,
        color: danger ? '#fff' : C.ink,
        spacing: 1.8,
        align: 'center',
      });
      ctx.restore();
      this.zone({
        id: 'confirm',
        x: bx,
        y: fy,
        w: bw,
        h: 34,
        cursor: this.form.busy ? 'default' : 'pointer',
        keep: true,
        click: () => {
          void this.submit();
        },
      });

      const cancelW = measure(ctx, F.button, 'CANCEL', 1.8);
      const gx = bx - 18 - cancelW;
      drawText(ctx, 'CANCEL', gx, fy + 18, {
        font: F.button,
        color: this.hover === 'cancel' ? C.bone : C.muted,
        spacing: 1.8,
      });
      this.zone({
        id: 'cancel',
        x: gx - 6,
        y: fy,
        w: cancelW + 12,
        h: 34,
        cursor: 'pointer',
        keep: true,
        click: () => this.setOverlay({ kind: 'menu', message }),
      });
    }

    ctx.restore();
    return wake;
  }
}
