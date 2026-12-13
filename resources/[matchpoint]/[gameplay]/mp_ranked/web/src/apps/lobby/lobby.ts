import { getBrand } from '../../core/brand';
import { call, type Incoming } from '../../core/nui';
import { playSound } from '../../core/audio';
import {
  C as BASE,
  FONT,
  clamp,
  easeOut,
  font,
  icon,
  isRtl,
  measure,
  safeColor,
  type IconName,
} from '../../canvas/paint';
import { alpha, emblem, medal, mix } from '../../canvas/emblem';
import { Surface, tween, type Rect } from '../../canvas/surface';
import type {
  BoardKey,
  Found,
  Friend,
  MapChosen,
  MapPreview,
  Member,
  PlayerProfile,
  ProfileMatch,
  ProfileMate,
  ProfileRival,
  Ranked,
  Result,
  Rostered,
  Tier,
  View,
} from '../../canvas/types';

type Page = 'ranked' | 'fame' | 'ranks' | 'friends' | 'profile';

const C = {
  ...BASE,
  gold: '#E6192E',
  goldHi: '#FF3548',
  goldSoft: 'rgba(230, 25, 46, 0.14)',
  goldLine: 'rgba(255, 53, 72, 0.5)',
  base: '#0D0C0E',
  deep: '#0B0A0C',
  surface: '#262326',
  card: '#181719',
  raised: '#1E1C1F',
  text: '#F5F5F5',
  ink: '#F5F5F5',
  soft: 'rgba(245, 245, 245, 0.86)',
  muted: '#B3B0B4',
  faint: '#777378',
  line: 'rgba(255, 255, 255, 0.07)',
  line2: '#302C30',
  gain: '#35B87A',
  loss: '#E6192E',
  online: '#35B87A',
  busy: '#E5B454',
  selection: 'rgba(230, 25, 46, 0.32)',
};

const ERRORS: Record<string, string> = {
  not_leader: 'Only the party leader can do that',
  already_searching: 'Already searching',
  party_too_big: 'Party is too big for this mode',
  profile_loading: 'Profile is still loading',
  in_match: 'Already in a match',
  queue_banned: 'You are banned from the queue',
  member_jailed: 'A party member is jailed',
  not_spawned: 'A party member has not spawned',
  editing: 'A party member is editing their character',
  player_not_found: 'Player not found',
  cannot_add_self: 'You cannot add yourself',
  friends_full: 'Friend list is full',
  already_added: 'Already in your friend list',
  not_friends: 'Not friends',
  cannot_invite_self: 'You cannot invite yourself',
  player_offline: 'Player is offline',
  player_in_match: 'Player is in a match right now, try again when it ends',
  player_busy: 'Player already has a pending invite',
  already_in_party: 'Already in your party',
  invite_cooldown: 'Invite already sent, wait a moment',
  friend_offline: 'Friend is offline',
  friend_in_match: 'Friend is in a match',
  party_full: 'Party is full',
  vote_closed: 'Voting is closed',
  invalid_map: 'That map is not in the vote',
  invite_expired: 'Invite expired',
  rate_limited: 'Slow down',
  timeout: 'Server did not respond',
};
const MAP_IMAGES = import.meta.glob('../../assets/maps/*.{webp,png,jpg,jpeg}', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;
const mapImage = (key: string) => {
  for (const [path, url] of Object.entries(MAP_IMAGES)) {
    if ((path.split('/').pop() ?? '').replace(/\.[^.]+$/, '').toLowerCase() === key.toLowerCase()) return url;
  }
  return null;
};
const countsOf = (value: unknown): Record<string, number> =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, number>) : {};
const errorText = (code?: string) => (code && ERRORS[code]) ?? 'Action failed';
const agoText = (s: number) =>
  s < 60
    ? 'NOW'
    : s < 3600
      ? `${Math.floor(s / 60)}M AGO`
      : s < 86400
        ? `${Math.floor(s / 3600)}H AGO`
        : `${Math.floor(s / 86400)}D AGO`;

const HOLD_MS = 800;
const ERROR_MS = 3000;
const PAGE_MS = 280;
const FALLBACK: Tier = { name: 'Bronze', min: 0, color: '#84848a' };
const ROMAN = ['I', 'II', 'III'];
const PLACES = ['1ST PLACE', '2ND PLACE', '3RD PLACE'];
const PAGES: { key: Page; label: string; glyph: IconName }[] = [
  { key: 'ranked', label: 'Rank play', glyph: 'users' },
  { key: 'fame', label: 'Leaderboard', glyph: 'trophy' },
  { key: 'ranks', label: 'Ranks', glyph: 'bars' },
  { key: 'friends', label: 'Friends', glyph: 'userPlus' },
];
const BOARDS: { key: BoardKey; label: string; unit: string; column: string; note: string }[] = [
  { key: 'rating', label: 'Rating', unit: 'PTS', column: 'Rating', note: 'Record' },
  { key: 'streak', label: 'Win streak', unit: 'WINS IN A ROW', column: 'Streak', note: 'Best run' },
  { key: 'kd', label: 'K / D', unit: 'K / D', column: 'K / D', note: 'Kills / deaths' },
  { key: 'kills', label: 'Kills', unit: 'KILLS', column: 'Kills', note: 'Matches' },
  { key: 'wins', label: 'Wins', unit: 'WINS', column: 'Wins', note: 'Record' },
];
const boardValue = (row: Ranked, key: BoardKey) => {
  if (key === 'streak') return String(row.streak ?? 0);
  if (key === 'kd') return ((row.kills ?? 0) / Math.max(1, row.deaths ?? 0)).toFixed(2);
  if (key === 'kills') return String(row.kills ?? 0);
  if (key === 'wins') return String(row.wins);
  return String(row.rating);
};
const boardNote = (row: Ranked, key: BoardKey) => {
  if (key === 'streak') return `BEST ${row.best ?? row.streak ?? 0}`;
  if (key === 'kd') return `${row.kills ?? 0}K ${row.deaths ?? 0}D`;
  if (key === 'kills') return `${row.matches ?? 0} MATCHES`;
  return `${row.wins}W ${row.losses}L`;
};
const SHELL_W = 1560;
const SHELL_H = 900;
const HEAD_H = 92;
const FOOT_H = 64;
const PAD = 40;
const LOBBY_SLOTS = 6;
const BOARD_ROW = 46;

const F = {
  hero: font(400, 84, FONT.display),
  name: font(400, 46, FONT.display),
  title: font(400, 72, FONT.display),
  big: font(400, 58, FONT.display),
  stat: font(400, 34, FONT.display),
  fact: font(400, 28, FONT.display),
  d26: font(400, 26, FONT.display),
  d22: font(400, 22, FONT.display),
  d20: font(400, 20, FONT.display),
  d18: font(400, 18, FONT.display),
  d14: font(400, 14, FONT.display),
  label: font(700, 11, FONT.cond),
  tag: font(700, 11, FONT.cond),
  small: font(700, 10, FONT.cond),
  body: font(500, 17, FONT.text),
  bodyB: font(700, 17, FONT.text),
  row: font(600, 17, FONT.text),
  sub: font(600, 13, FONT.cond),
  input: font(500, 15, FONT.text),
  button: font(700, 12, FONT.cond),
  tab: font(700, 19, FONT.text),
  chip: font(700, 16, FONT.text),
  chipName: font(700, 17, FONT.text),
  cardId: font(600, 17, FONT.text),
  badge: font(700, 15, FONT.text),
  tierName: font(700, 30, FONT.text),
  tierSmall: font(700, 24, FONT.text),
  tierXs: font(700, 20, FONT.text),
  initial: font(700, 20, FONT.text),
  cardName: font(700, 20, FONT.text),
  cardSub: font(500, 15, FONT.text),
  pct: font(600, 15, FONT.text),
  pctB: font(700, 15, FONT.text),
  tileVal: font(700, 25, FONT.text),
  tileSmall: font(700, 20, FONT.text),
  foot: font(700, 17, FONT.text),
  play: font(700, 32, FONT.text),
  play2: font(700, 22, FONT.text),
};

const FONTS = [F.hero, F.label, F.body, F.bodyB, F.row, F.sub, F.input];

const clock = (s: number) =>
  `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.max(0, s) % 60).padStart(2, '0')}`;

export class LobbyScene extends Surface {
  private view: View | null;
  private friends: Friend[];
  private board: Ranked[];
  private page: Page = 'ranked';
  private blurred = new Map<string, HTMLCanvasElement>();
  private pageAt = Date.now();
  private mode = '1v1';
  private found: Found | null;
  private foundAt = Date.now();
  private result: Result | null = null;
  private resultAt = 0;
  private invite: string | null = null;
  private inviteAt = 0;
  private error: string | null = null;
  private errorAt = 0;
  private searchKey = '';
  private searchAt = 0;
  private holdAt = 0;
  private holdTimer = 0;
  private openedAt = Date.now();
  private ratingFrom = 0;
  private ratingTo = 0;
  private ratingAt = 0;
  private boardScroll = 0;
  private boards: Partial<Record<BoardKey, Ranked[]>> = {};
  private fameTab: BoardKey = 'rating';
  private friendScroll = 0;
  private inputScroll = 0;
  private blinkAt = 0;
  private askOpen = false;
  private askAt = 0;
  private askBusy = false;
  private friendFilter: 'all' | 'online' | 'requests' = 'all';
  private player: PlayerProfile | null = null;
  private profileBusy = false;
  private profileScroll = 0;
  private profileExpand: number | null = null;
  private profileTab: 'history' | 'highlights' | 'rivals' | 'modes' = 'history';
  private profileBack: Page = 'fame';
  private myVote: string | null = null;
  private votes: Record<string, number> = {};
  private chosen: MapChosen | null = null;
  private chosenAt = 0;

  constructor(
    canvas: HTMLCanvasElement,
    private readonly input: HTMLInputElement,
    payload: unknown,
  ) {
    super(canvas, true, FONTS);
    const initial = (payload ?? {}) as Partial<View> & {
      friends?: Friend[];
      leaderboard?: Ranked[];
      boards?: Partial<Record<BoardKey, Ranked[]>>;
      found?: Found;
      invite?: { name?: unknown };
    };
    this.view = initial.profile ? (initial as View) : null;
    this.friends = Array.isArray(initial.friends) ? initial.friends : [];
    this.board = Array.isArray(initial.leaderboard) ? initial.leaderboard : [];
    if (initial.boards && typeof initial.boards === 'object') this.boards = initial.boards;
    this.found = initial.found ?? null;
    if (initial.invite && typeof initial.invite === 'object') {
      this.invite = String(initial.invite.name ?? '');
      this.inviteAt = Date.now();
    }
    if (this.found) this.resetVote(this.found, Date.now());
    if (this.view) {
      this.ratingTo = this.view.profile.rating;
      this.ratingFrom = Math.max(0, this.ratingTo - 120);
      this.ratingAt = Date.now() + 120;
      this.syncSearch();
    }
    this.listen(window, 'keydown', (e) => this.onKey(e as KeyboardEvent));
    this.listen(input, 'input', () => this.touch());
    this.listen(input, 'keyup', () => this.touch());
    this.listen(input, 'focus', () => this.touch());
    this.listen(input, 'blur', () => this.touch());
    this.every(() => this.invalidate(), 1000);
    this.invalidate();
  }

  dispose() {
    window.clearTimeout(this.holdTimer);
    super.dispose();
  }

  receive(message: Incoming) {
    const now = Date.now();
    switch (message.action) {
      case 'state': {
        const next = message.payload as View;
        if (!next || !next.profile) break;
        if (!this.view || this.view.profile.rating !== next.profile.rating) {
          this.ratingFrom = this.view ? this.view.profile.rating : Math.max(0, next.profile.rating - 120);
          this.ratingTo = next.profile.rating;
          this.ratingAt = now;
        }
        this.view = next;
        this.syncSearch();
        break;
      }
      case 'friends':
        if (Array.isArray(message.payload)) this.friends = message.payload as Friend[];
        break;
      case 'found':
        if (message.payload && typeof message.payload === 'object') {
          playSound('success');
          this.found = message.payload as Found;
          this.foundAt = now;
          this.resetVote(this.found, now);
          this.stopHold();
          this.input.blur();
        }
        break;
      case 'cancelled':
        this.found = null;
        this.chosen = null;
        this.myVote = null;
        break;
      case 'votes':
        this.votes = countsOf((message.payload as { counts?: unknown } | undefined)?.counts);
        break;
      case 'mapChosen': {
        const chosen = message.payload as MapChosen | undefined;
        if (chosen && typeof chosen.map === 'string') {
          this.chosen = chosen;
          this.chosenAt = now;
          this.votes = countsOf(chosen.counts);
          playSound('success');
        }
        break;
      }
      case 'result':
        this.result = message.payload as Result;
        this.resultAt = now;
        break;
      case 'invite':
        this.invite = String((message.payload as { name?: unknown } | undefined)?.name ?? '');
        this.inviteAt = now;
        break;
      default:
        break;
    }
    this.invalidate();
  }

  private fitMode() {
    const v = this.view;
    if (!v || v.search) return;
    const current = v.modes.find((m) => m.key === this.mode);
    if (current && current.size >= v.party.members.length) return;
    const fit = v.modes.find((m) => m.size >= v.party.members.length);
    if (fit) this.mode = fit.key;
  }

  private syncSearch() {
    this.fitMode();
    const search = this.view?.search;
    const key = search ? search.mode : '';
    if (key === this.searchKey) return;
    this.searchKey = key;
    this.searchAt = Date.now() - (search ? Math.max(0, search.elapsed) * 1000 : 0);
    if (search) this.stopHold();
  }

  private touch() {
    this.blinkAt = Date.now();
    this.invalidate();
  }

  private onKey(e: KeyboardEvent) {
    if (this.found) return;
    if (e.key === 'Enter' && this.askOpen) {
      e.preventDefault();
      void this.sendInvite();
      return;
    }
    if (e.key === 'Enter' && document.activeElement === this.input) {
      e.preventDefault();
      void this.addFriend();
      return;
    }
    if (e.key !== 'Escape') return;
    e.preventDefault();
    if (e.key === 'Escape' && this.askOpen) {
      this.closeAsk();
      return;
    }
    if (e.key === 'Escape' && this.page === 'profile') {
      this.go(this.profileBack);
      return;
    }
    call('lobby', 'close');
  }

  protected focusAfterDown(zone: { id: string } | null) {
    if (zone?.id !== 'add:field' && !zone?.id.startsWith('ask:') && document.activeElement === this.input)
      this.input.blur();
  }

  protected zoom() {
    return 0.9;
  }

  protected onRelease() {
    this.stopHold();
  }

  private async run<T>(action: string, data?: unknown) {
    const response = await call<T>('lobby', action, data);
    if (this.disposed) return null;
    if (!response.ok) {
      playSound('error');
      this.error = errorText(response.error);
      this.errorAt = Date.now();
      this.invalidate();
      return null;
    }
    this.error = null;
    this.invalidate();
    return response;
  }

  private async updateFriends(action: string, data: unknown) {
    const response = await this.run<Friend[]>(action, data);
    if (response?.data && Array.isArray(response.data)) {
      this.friends = response.data;
      this.invalidate();
    }
    return response;
  }

  private async addFriend() {
    const text = this.input.value.trim();
    if (!text) return;
    const response = await this.updateFriends('friendAdd', { text });
    if (response) {
      this.input.value = '';
      this.inputScroll = 0;
      playSound('success');
      this.invalidate();
    }
  }

  private openAsk() {
    const v = this.view;
    if (!v || v.search) return;
    if (!v.party.leader) {
      playSound('error');
      this.error = errorText('not_leader');
      this.errorAt = Date.now();
      this.invalidate();
      return;
    }
    playSound('select');
    this.askOpen = true;
    this.askAt = Date.now();
    this.input.value = '';
    this.inputScroll = 0;
    this.input.focus({ preventScroll: true });
    this.touch();
  }

  private closeAsk() {
    if (!this.askOpen) return;
    this.askOpen = false;
    this.input.value = '';
    this.inputScroll = 0;
    this.input.blur();
    this.invalidate();
  }

  private async sendInvite() {
    const text = this.input.value.trim().replace(/^#/, '');
    if (!text || this.askBusy) return;
    this.askBusy = true;
    const response = await this.run('inviteId', { text });
    this.askBusy = false;
    if (response) {
      playSound('success');
      this.closeAsk();
    } else if (this.askOpen) this.input.focus({ preventScroll: true });
  }

  private drawAsk(S: Rect, now: number) {
    const ctx = this.ctx;
    const t = easeOut(clamp((now - this.askAt) / 200));
    ctx.save();
    this.round(S, 22);
    ctx.clip();
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = t;
    ctx.filter = `blur(${Math.max(6, Math.round(13 * this.dpr * this.scale))}px)`;
    ctx.drawImage(this.canvas, 0, 0);
    ctx.filter = 'none';
    ctx.restore();
    ctx.fillStyle = `rgba(13, 12, 14, ${0.5 * t})`;
    ctx.fillRect(S.x, S.y, S.w, S.h);
    ctx.restore();
    this.zone({ id: 'ask:shade', x: S.x, y: S.y, w: S.w, h: S.h, cursor: 'default', click: () => this.closeAsk() });

    const w = 480;
    const h = 292;
    const P: Rect = { x: S.x + (S.w - w) / 2, y: S.y + (S.h - h) / 2 + (1 - t) * 12, w, h };
    const pad = 30;
    ctx.save();
    ctx.globalAlpha *= t;
    ctx.fillStyle = 'rgba(24, 23, 25, 0.94)';
    this.round(P, 16);
    ctx.fill();
    ctx.save();
    this.round(P, 16);
    ctx.clip();
    const wash = ctx.createLinearGradient(0, P.y, 0, P.y + 120);
    wash.addColorStop(0, 'rgba(69, 10, 18, 0.55)');
    wash.addColorStop(1, 'rgba(69, 10, 18, 0)');
    ctx.fillStyle = wash;
    ctx.fillRect(P.x, P.y, P.w, 120);
    ctx.restore();
    ctx.strokeStyle = C.line2;
    ctx.lineWidth = 1;
    this.round({ x: P.x + 0.5, y: P.y + 0.5, w: P.w - 1, h: P.h - 1 }, 16);
    ctx.stroke();
    this.zone({ id: 'ask:panel', x: P.x, y: P.y, w: P.w, h: P.h, cursor: 'default', click: () => undefined });

    this.text('INVITE PLAYER', P.x + pad, P.y + 46, { font: F.d22, color: C.text, spacing: 1 });
    this.text('Enter a player ID to send a party invite.', P.x + pad, P.y + 78, { font: F.cardSub, color: C.muted });

    const cs = 32;
    const cx = P.x + P.w - pad - cs;
    const cyy = P.y + 30;
    const closeOn = this.isHover('ask:close');
    ctx.fillStyle = closeOn ? C.surface : C.raised;
    this.round({ x: cx, y: cyy, w: cs, h: cs }, 8);
    ctx.fill();
    ctx.strokeStyle = closeOn ? C.text : C.muted;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx + 11, cyy + 11);
    ctx.lineTo(cx + cs - 11, cyy + cs - 11);
    ctx.moveTo(cx + cs - 11, cyy + 11);
    ctx.lineTo(cx + 11, cyy + cs - 11);
    ctx.stroke();
    ctx.lineWidth = 1;
    this.zone({ id: 'ask:close', x: cx, y: cyy, w: cs, h: cs, cursor: 'pointer', click: () => this.closeAsk() });

    const fx = P.x + pad;
    const fy = P.y + 110;
    const fw = P.w - pad * 2;
    const fh = 52;
    const focused = document.activeElement === this.input;
    ctx.fillStyle = 'rgba(13, 12, 14, 0.7)';
    this.round({ x: fx, y: fy, w: fw, h: fh }, 8);
    ctx.fill();
    ctx.strokeStyle = focused ? C.goldLine : C.line2;
    this.round({ x: fx + 0.5, y: fy + 0.5, w: fw - 1, h: fh - 1 }, 8);
    ctx.stroke();
    this.text('#', fx + 18, fy + fh / 2 + 1, { font: F.d22, color: focused ? C.goldHi : C.faint });
    const area: Rect = { x: fx + 42, y: fy + 12, w: fw - 60, h: 28 };
    const wake = this.field(area, now);
    this.place(this.input, area);
    this.zone({
      id: 'ask:field',
      x: fx,
      y: fy,
      w: fw,
      h: fh,
      cursor: 'text',
      click: () => {
        this.input.focus({ preventScroll: true });
        this.touch();
      },
    });

    const ready = this.input.value.trim().length > 0 && !this.askBusy;
    const B: Rect = { x: fx, y: fy + fh + 16, w: fw, h: 52 };
    const on = ready && this.isHover('ask:send');
    ctx.save();
    this.round(B, 8);
    ctx.clip();
    if (ready) {
      const fill = ctx.createLinearGradient(B.x, B.y, B.x + B.w, B.y + B.h);
      fill.addColorStop(0, on ? '#E6192E' : '#C41024');
      fill.addColorStop(1, on ? '#A30D20' : '#780B18');
      ctx.fillStyle = fill;
      ctx.fillRect(B.x, B.y, B.w, B.h);
      this.stripes(B, 'rgba(45, 0, 8, 0.38)', 14, 24);
    } else {
      ctx.fillStyle = C.raised;
      ctx.fillRect(B.x, B.y, B.w, B.h);
    }
    ctx.restore();
    ctx.strokeStyle = ready ? C.goldHi : C.line2;
    this.round({ x: B.x + 0.5, y: B.y + 0.5, w: B.w - 1, h: B.h - 1 }, 8);
    ctx.stroke();
    this.text(this.askBusy ? 'SENDING' : 'SEND INVITE', B.x + B.w / 2, B.y + B.h / 2 + 1, {
      font: F.badge,
      color: ready ? C.text : C.faint,
      spacing: 2,
      align: 'center',
    });
    this.zone({
      id: 'ask:send',
      x: B.x,
      y: B.y,
      w: B.w,
      h: B.h,
      cursor: ready ? 'pointer' : 'default',
      click: () => {
        void this.sendInvite();
      },
    });
    this.text('ENTER to send   ·   ESC to cancel', P.x + P.w / 2, P.y + P.h - 26, {
      font: F.sub,
      color: C.faint,
      spacing: 1.2,
      align: 'center',
    });
    ctx.restore();
    return t < 1 ? 0 : wake;
  }

  private go(next: Page) {
    if (next === this.page) return;
    this.closeAsk();
    playSound('select');
    this.page = next;
    this.pageAt = Date.now();
    this.boardScroll = 0;
    this.friendScroll = 0;
  }

  private startHold() {
    const v = this.view;
    if (!v || v.search || !v.party.leader || this.holdAt) return;
    const active = v.modes.find((m) => m.key === this.mode);
    if (v.party.members.length > (active?.size ?? 1)) return;
    this.holdAt = Date.now();
    playSound('select');
    const chosen = this.mode;
    this.holdTimer = window.setTimeout(() => {
      this.holdAt = 0;
      if (this.disposed) return;
      playSound('success');
      void this.run('queue', { mode: chosen });
    }, HOLD_MS);
    this.invalidate();
  }

  private stopHold() {
    if (!this.holdAt) return;
    window.clearTimeout(this.holdTimer);
    this.holdAt = 0;
    this.invalidate();
  }

  private round(r: Rect, radius: number) {
    const ctx = this.ctx;
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') ctx.roundRect(r.x, r.y, r.w, r.h, radius);
    else ctx.rect(r.x, r.y, r.w, r.h);
  }

  private stripes(r: Rect, color: string, right = 60, wide = 34) {
    const ctx = this.ctx;
    const lean = r.h * 0.9;
    for (const [off, w] of [
      [right + wide + 24, wide],
      [right, wide * 0.5],
    ]) {
      const x = r.x + r.w - off;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(x, r.y);
      ctx.lineTo(x + w, r.y);
      ctx.lineTo(x + w - lean, r.y + r.h);
      ctx.lineTo(x - lean, r.y + r.h);
      ctx.closePath();
      ctx.fill();
    }
  }

  private streak(x1: number, y1: number, x2: number, y2: number, width: number, peak: number) {
    const ctx = this.ctx;
    const fill = ctx.createLinearGradient(x1, y1, x2, y2);
    fill.addColorStop(0, 'rgba(140, 13, 27, 0)');
    fill.addColorStop(0.5, `rgba(140, 13, 27, ${peak})`);
    fill.addColorStop(1, 'rgba(140, 13, 27, 0)');
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x2 + width, y2);
    ctx.lineTo(x1 + width, y1);
    ctx.closePath();
    ctx.fill();
    const edge = ctx.createLinearGradient(x1, y1, x2, y2);
    edge.addColorStop(0, 'rgba(230, 25, 46, 0)');
    edge.addColorStop(0.5, `rgba(230, 25, 46, ${Math.min(1, peak * 1.6)})`);
    edge.addColorStop(1, 'rgba(230, 25, 46, 0)');
    ctx.strokeStyle = edge;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x1 + width, y1);
    ctx.lineTo(x2 + width, y2);
    ctx.stroke();
  }

  private tiers() {
    return this.view?.tiers ?? [];
  }

  private tierOf(rating: number) {
    const tiers = this.tiers();
    return tiers.reduce<Tier>((best, tier) => (rating >= tier.min ? tier : best), tiers[0] ?? FALLBACK);
  }

  private colorOf(name: string) {
    return safeColor(this.tiers().find((tier) => tier.name === name)?.color, FALLBACK.color);
  }

  private label(value: string, x: number, y: number, color: string = C.faint, align: CanvasTextAlign = 'left') {
    return this.text(value.toUpperCase(), x, y, { font: F.label, color, spacing: 2.6, align });
  }

  private tag(value: string, x: number, y: number, kind: 'solid' | 'line' | 'alert', glyph?: IconName) {
    const ctx = this.ctx;
    const text = value.toUpperCase();
    const tw = this.width(F.tag, text, 2.2);
    const w = tw + 24 + (glyph ? 18 : 0);
    if (kind === 'solid') {
      ctx.fillStyle = C.gold;
      ctx.fillRect(x, y, w, 26);
    } else {
      ctx.strokeStyle = kind === 'alert' ? alpha(C.loss, 0.6) : C.line2;
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, 25);
    }
    const color = kind === 'solid' ? C.ink : kind === 'alert' ? C.loss : C.muted;
    let tx = x + 12;
    if (glyph) {
      icon(this.ctx, glyph, tx, y + 7, 12, color, 2);
      tx += 18;
    }
    this.text(text, tx, y + 14, { font: F.tag, color, spacing: 2.2 });
    return w;
  }

  private kicker(value: string, x: number, y: number) {
    this.label(value, x, y, C.gold);
  }

  private backdrop(r: Rect) {
    const ctx = this.ctx;
    ctx.save();
    this.round(r, 22);
    ctx.clip();
    ctx.fillStyle = C.base;
    ctx.fillRect(r.x, r.y, r.w, r.h);
    this.streak(r.x + r.w * 0.3, r.y + r.h * 0.86, r.x + r.w * 0.76, r.y + HEAD_H, 150, 0.34);
    this.streak(r.x - 60, r.y + r.h * 0.58, r.x + r.w * 0.26, r.y + HEAD_H, 110, 0.3);
    this.streak(r.x + r.w * 0.74, r.y + r.h, r.x + r.w + 40, r.y + r.h * 0.46, 120, 0.3);
    const shade = ctx.createRadialGradient(
      r.x + r.w / 2,
      r.y + r.h / 2,
      r.h * 0.4,
      r.x + r.w / 2,
      r.y + r.h / 2,
      r.w * 0.72,
    );
    shade.addColorStop(0, 'rgba(5, 4, 5, 0)');
    shade.addColorStop(1, 'rgba(5, 4, 5, 0.7)');
    ctx.fillStyle = shade;
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.fillStyle = 'rgba(13, 12, 14, 0.9)';
    ctx.fillRect(r.x, r.y, r.w, HEAD_H);
    ctx.restore();
    ctx.strokeStyle = C.line2;
    ctx.lineWidth = 1.5;
    this.round({ x: r.x + 0.75, y: r.y + 0.75, w: r.w - 1.5, h: r.h - 1.5 }, 22);
    ctx.stroke();
  }

  private iconButton(
    id: string,
    glyph: IconName,
    x: number,
    y: number,
    size: number,
    onClick: () => void,
    tone: string = C.muted,
    danger = false,
  ) {
    const ctx = this.ctx;
    const on = this.isHover(id);
    ctx.fillStyle = on ? (danger ? alpha(C.loss, 0.18) : C.tileHover) : C.tile;
    ctx.fillRect(x, y, size, size);
    icon(ctx, glyph, x + (size - 15) / 2, y + (size - 15) / 2, 15, on ? (danger ? C.loss : C.text) : tone, 2);
    this.zone({ id, x, y, w: size, h: size, cursor: 'pointer', click: onClick });
  }

  protected draw(now: number) {
    let wake = Infinity;
    const need = (ms: number) => {
      wake = Math.min(wake, Math.max(0, ms));
    };
    const ctx = this.ctx;

    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.fillRect(0, 0, this.vw, this.vh);

    if (this.found) {
      this.askOpen = false;
      need(this.drawFound(this.found, now));
      return wake;
    }
    const v = this.view;
    if (!v) return wake;

    const open = easeOut(clamp((now - this.openedAt) / 320));
    if (open < 1) need(0);
    const S: Rect = { x: (this.vw - SHELL_W) / 2, y: (this.vh - SHELL_H) / 2, w: SHELL_W, h: SHELL_H };
    ctx.save();
    ctx.globalAlpha = open;
    ctx.translate(0, (1 - open) * 14);
    this.backdrop(S);
    need(this.drawHeader(S, v, now));
    this.drawFooter(S, v, now, need);

    const t = easeOut(clamp((now - this.pageAt) / PAGE_MS));
    if (t < 1) need(0);
    ctx.save();
    ctx.beginPath();
    ctx.rect(S.x, S.y + HEAD_H, S.w, S.h - HEAD_H - FOOT_H);
    ctx.clip();
    ctx.globalAlpha *= t;
    ctx.translate(0, (1 - t) * 10);
    if (this.page === 'ranked') need(this.drawRanked(S, v, now));
    if (this.page === 'fame') this.drawFame(S, v);
    if (this.page === 'ranks') need(this.drawRanks(S, v, now));
    if (this.page === 'friends') this.drawFriends(S, v);
    if (this.page === 'profile') need(this.drawProfile(S, now));
    ctx.restore();

    if (this.askOpen && (v.search || this.page !== 'ranked')) this.closeAsk();
    if (this.askOpen) need(this.drawAsk(S, now));
    need(this.drawToasts(S, v, now));
    ctx.restore();
    return wake;
  }

  private drawHeader(S: Rect, v: View, now: number) {
    const ctx = this.ctx;
    const p = v.profile;
    const cy = S.y + HEAD_H / 2;
    const brand = getBrand();
    if (brand.enabled) {
      let bx = S.x + PAD;
      const img = brand.logo ? this.image(brand.logo) : null;
      if (img && img.naturalHeight > 0) {
        const h = 46;
        const w = Math.min(130, (img.naturalWidth / img.naturalHeight) * h);
        ctx.drawImage(img, bx, cy - h / 2, w, h);
        bx += w + 14;
      }
      if (brand.name)
        this.text(brand.name.toUpperCase(), bx, cy + 1, {
          font: F.d22,
          color: C.text,
          spacing: 1,
          max: S.x + 250 - bx,
        });
    }
    ctx.fillStyle = C.line;
    ctx.fillRect(S.x + 270, S.y, 1, HEAD_H);

    const incoming = this.friends.filter((f) => f.status === 'incoming').length;
    let nx = S.x + 290;
    PAGES.forEach((item) => {
      const id = `nav:${item.key}`;
      const on = (this.page === 'profile' ? this.profileBack : this.page) === item.key;
      const hovered = this.isHover(id);
      const lab = item.label.toUpperCase();
      const badge = item.key === 'friends' && incoming > 0;
      const w = 28 + 30 + this.width(F.tab, lab, 2.4) + (badge ? 30 : 0) + 28;
      if (on) {
        const k = easeOut(clamp((now - this.pageAt) / 220));
        const pill = { x: nx + 10, y: cy - 25, w: w - 20, h: 50 };
        const fill = ctx.createLinearGradient(pill.x, pill.y, pill.x + pill.w, pill.y + pill.h);
        fill.addColorStop(0, `rgba(196, 16, 36, ${0.34 * k})`);
        fill.addColorStop(1, `rgba(120, 11, 24, ${0.2 * k})`);
        ctx.fillStyle = fill;
        this.round(pill, 12);
        ctx.fill();
        ctx.strokeStyle = alpha(C.goldHi, k);
        ctx.lineWidth = 1;
        this.round({ x: pill.x + 0.5, y: pill.y + 0.5, w: pill.w - 1, h: pill.h - 1 }, 12);
        ctx.stroke();
      }
      const color = on || hovered ? C.text : C.muted;
      icon(ctx, item.glyph, nx + 28, cy - 11, 22, on ? C.goldHi : color, 2);
      const tw = this.text(lab, nx + 58, cy + 1, { font: F.tab, color, spacing: 2.4 });
      if (badge) {
        ctx.fillStyle = C.gold;
        ctx.fillRect(nx + 58 + tw + 10, cy - 10, 20, 20);
        this.text(String(incoming), nx + 58 + tw + 20, cy + 1, { font: F.button, color: C.ink, align: 'center' });
      }
      this.zone({ id, x: nx, y: S.y, w, h: HEAD_H, cursor: 'pointer', click: () => this.go(item.key) });
      nx += w;
    });

    const bx = S.x + S.w - PAD - 42;
    const by = cy - 21;
    const closeOn = this.isHover('close');
    ctx.strokeStyle = closeOn ? C.goldLine : C.line2;
    ctx.lineWidth = 1;
    ctx.strokeRect(bx + 0.5, by + 0.5, 41, 41);
    icon(ctx, 'x', bx + 13, by + 13, 16, closeOn ? C.text : C.muted, 2);
    this.zone({
      id: 'close',
      x: bx,
      y: by,
      w: 42,
      h: 42,
      cursor: 'pointer',
      click: () => {
        call('lobby', 'close');
      },
    });

    const cw = 286;
    const chx = bx - 16 - cw;
    const chy = cy - 30;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.03)';
    ctx.fillRect(chx, chy, cw, 60);
    const ownAvatar = v.party.members.find((member) => member.self)?.avatar;
    const ownFace = this.face(ownAvatar);
    if (ownFace) this.faceBackdrop(ownAvatar, ownFace, { x: chx, y: chy, w: cw, h: 60 });
    ctx.strokeStyle = C.line;
    ctx.strokeRect(chx + 0.5, chy + 0.5, cw - 1, 59);
    if (ownFace) this.faceDisc(ownFace, chx + 34, cy, 40);
    else emblem(ctx, p.tier, safeColor(p.color, C.gold), chx + 34, cy, 40);
    this.text(p.tier.toUpperCase(), chx + 66, cy - 9, { font: F.chipName, color: C.text, spacing: 2.4 });
    const grow = tween(0, clamp(p.progress), this.openedAt + 200, 1100, now);
    this.bar(chx + 66, cy + 12, 140, 4, grow.value, C.gold, 'rgba(255, 255, 255, 0.08)');
    this.text(`${Math.round(clamp(p.progress) * 100)}%`, chx + cw - 18, cy + 1, {
      font: F.pctB,
      color: C.gold,
      align: 'right',
    });

    if (v.search) {
      const rx = chx - 24;
      const elapsed = Math.floor((now - this.searchAt) / 1000);
      this.text(clock(elapsed), rx, cy - 7, { font: F.d26, color: C.gold, align: 'right', spacing: 0.5 });
      this.text('IN QUEUE', rx, cy + 17, { font: F.small, color: C.muted, align: 'right', spacing: 2.4 });
    }
    ctx.fillStyle = C.line;
    ctx.fillRect(S.x, S.y + HEAD_H, S.w, 1);
    return grow.done ? 1000 - (now % 1000) : 0;
  }

  private drawFooter(S: Rect, v: View, now: number, need: (ms: number) => void) {
    const ctx = this.ctx;
    const p = v.profile;
    const y = S.y + S.h - FOOT_H;
    const cy = y + FOOT_H / 2;
    ctx.fillStyle = 'rgba(11, 11, 11, 0.6)';
    ctx.fillRect(S.x + 1, y, S.w - 2, FOOT_H - 1);
    ctx.fillStyle = C.line;
    ctx.fillRect(S.x, y, S.w, 1);

    let x = S.x + PAD;
    const tierColor = safeColor(p.color, C.gold);
    x += this.text(p.tier.toUpperCase(), x, cy + 1, { font: F.d22, color: tierColor, spacing: 0.8 }) + 20;
    const grow = tween(0, clamp(p.progress), this.openedAt + 200, 1100, now);
    if (!grow.done) need(0);
    this.bar(x, cy - 1, 160, 3, grow.value, tierColor, C.line2);
    x += 176;
    x +=
      this.text(p.nextTier ? `${p.rating} / ${p.nextMin} PTS` : `${p.rating} PTS`, x, cy + 1, {
        font: F.sub,
        color: C.muted,
      }) + 24;
    const games = p.wins + p.losses + p.draws;
    const winRate = games > 0 ? Math.round((p.wins / games) * 100) : 0;
    const online = this.friends.filter((f) => f.status === 'accepted' && f.online).length;
    for (const [lab, val] of [
      ['WIN RATE', `${winRate}%`],
      ['ONLINE FRIENDS', String(online)],
    ] as const) {
      ctx.fillStyle = C.line2;
      ctx.fillRect(x, cy - 14, 1, 28);
      x += 24;
      x += this.label(lab, x, cy + 1) + 14;
      x += this.text(val, x, cy + 1, { font: F.d22, color: C.text }) + 24;
    }

    const btnW = 64;
    const fieldW = 210;
    const right = S.x + S.w - PAD;
    const bx = right - btnW;
    const fx = bx - fieldW;
    const value = this.input.value.trim();
    const addOn = this.isHover('add:button') && Boolean(value);
    ctx.fillStyle = value ? (addOn ? C.goldHi : C.gold) : C.tile;
    ctx.fillRect(bx, cy - 18, btnW, 36);
    this.text('ADD', bx + btnW / 2, cy + 1, {
      font: F.button,
      color: value ? C.ink : C.faint,
      spacing: 2.6,
      align: 'center',
    });
    this.zone({
      id: 'add:button',
      x: bx,
      y: cy - 18,
      w: btnW,
      h: 36,
      cursor: value ? 'pointer' : 'default',
      click: () => {
        void this.addFriend();
      },
    });

    const focused = document.activeElement === this.input;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fillRect(fx, cy - 18, fieldW, 36);
    ctx.strokeStyle = focused ? C.goldLine : C.line2;
    ctx.strokeRect(fx + 0.5, cy - 17.5, fieldW - 1, 35);
    const area: Rect = { x: fx + 12, y: cy - 14, w: fieldW - 24, h: 28 };
    if (!this.askOpen) {
      need(this.field(area, now));
      this.place(this.input, area);
    }
    this.zone({
      id: 'add:field',
      x: fx,
      y: cy - 18,
      w: fieldW,
      h: 36,
      cursor: 'text',
      click: () => {
        this.input.focus({ preventScroll: true });
        this.touch();
      },
    });
    this.label('ADD FRIEND', fx - 16, cy + 1, C.faint, 'right');
  }

  private field(area: Rect, now: number) {
    const ctx = this.ctx;
    const el = this.input;
    const value = el.value;
    const rtl = isRtl(value);
    const cy = area.y + area.h / 2;
    const focused = document.activeElement === el;
    ctx.save();
    ctx.beginPath();
    ctx.rect(area.x - 2, area.y, area.w + 4, area.h);
    ctx.clip();
    if (!value) {
      this.inputScroll = 0;
      this.text('Player ID', area.x, cy, { font: F.input, color: C.faint });
    }
    const off = (i: number) => this.width(F.input, value.slice(0, i));
    const full = off(value.length);
    const start = el.selectionStart ?? value.length;
    const end = el.selectionEnd ?? value.length;
    const caretOff = off(el.selectionDirection === 'backward' ? start : end);
    if (caretOff - this.inputScroll > area.w - 2) this.inputScroll = caretOff - area.w + 2;
    if (caretOff - this.inputScroll < 0) this.inputScroll = caretOff;
    this.inputScroll = clamp(this.inputScroll, 0, Math.max(0, full - area.w + 2));
    const pos = (o: number) => (rtl ? area.x + area.w + this.inputScroll - o : area.x - this.inputScroll + o);
    if (focused && end > start) {
      const a = pos(off(start));
      const b = pos(off(end));
      ctx.fillStyle = C.selection;
      ctx.fillRect(Math.min(a, b), cy - 10, Math.abs(b - a), 20);
    }
    if (value) this.text(value, pos(0), cy, { font: F.input, color: C.text, rtl, align: rtl ? 'right' : 'left' });
    let wake = Infinity;
    if (focused) {
      const phase = (now - this.blinkAt) % 1060;
      if (phase < 530) {
        ctx.fillStyle = C.gold;
        ctx.fillRect(Math.round(pos(caretOff)) - 1, cy - 10, 2, 20);
      }
      wake = 530 - (phase % 530);
    }
    ctx.restore();
    return wake;
  }

  private drawToasts(S: Rect, v: View, now: number) {
    const ctx = this.ctx;
    let wake = Infinity;
    let y = S.y + HEAD_H + 12;
    const center = S.x + S.w / 2;

    const shell = (w: number, at: number, danger = false) => {
      const t = easeOut(clamp((now - at) / 300));
      if (t < 1) wake = 0;
      const x = center - w / 2;
      const ty = y - (1 - t) * 10;
      ctx.save();
      ctx.globalAlpha *= t;
      ctx.fillStyle = '#151514';
      ctx.fillRect(x, ty, w, 42);
      ctx.strokeStyle = C.line2;
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, ty + 0.5, w - 1, 41);
      ctx.fillStyle = danger ? C.danger : C.gold;
      ctx.fillRect(x, ty, 2, 42);
      return {
        x,
        ty,
        done: () => {
          ctx.restore();
          y += 48;
        },
      };
    };

    if (this.invite) {
      const name = this.invite;
      const lw = this.width(F.label, 'PARTY INVITE', 2.6);
      const nw = this.width(F.d18, name.toUpperCase(), 0.6);
      const w = 16 + lw + 12 + nw + 16 + 74 + 6 + 74 + 6;
      const t = shell(w, this.inviteAt);
      let x = t.x + 16;
      const cy = t.ty + 21;
      x += this.label('PARTY INVITE', x, cy) + 12;
      x += this.text(name.toUpperCase(), x, cy, { font: F.d18, color: C.text, spacing: 0.6 }) + 16;
      const yes = this.isHover('invite:yes');
      ctx.fillStyle = yes ? C.goldHi : C.gold;
      ctx.fillRect(x, t.ty + 6, 74, 30);
      this.text('ACCEPT', x + 37, cy, { font: F.button, color: C.ink, spacing: 2.4, align: 'center' });
      this.zone({
        id: 'invite:yes',
        x,
        y: t.ty + 6,
        w: 74,
        h: 30,
        cursor: 'pointer',
        click: () => {
          void this.respond(true);
        },
      });
      x += 80;
      this.text('DECLINE', x + 37, cy, {
        font: F.button,
        color: this.isHover('invite:no') ? C.text : C.muted,
        spacing: 2.4,
        align: 'center',
      });
      this.zone({
        id: 'invite:no',
        x,
        y: t.ty + 6,
        w: 74,
        h: 30,
        cursor: 'pointer',
        click: () => {
          void this.respond(false);
        },
      });
      t.done();
    }

    if (this.result) {
      const r = this.result;
      const title = r.draw ? 'DRAW' : r.won ? 'VICTORY' : 'DEFEAT';
      const delta = `${r.delta >= 0 ? '+' : ''}${r.delta} PTS`;
      const coins = r.coins ? `+${r.coins} COINS` : '';
      const lw = this.width(F.label, 'LAST MATCH', 2.6);
      const tw = this.width(F.d18, title, 0.6);
      const dw = this.width(F.sub, delta, 1);
      const cw = coins ? this.width(F.sub, coins, 1) + 12 : 0;
      const w = 16 + lw + 12 + tw + 12 + dw + cw + 12 + 30 + 6;
      const t = shell(w, this.resultAt);
      let x = t.x + 16;
      const cy = t.ty + 21;
      x += this.label('LAST MATCH', x, cy) + 12;
      x +=
        this.text(title, x, cy, { font: F.d18, color: r.draw ? C.text : r.won ? C.gold : C.muted, spacing: 0.6 }) + 12;
      x +=
        this.text(delta, x, cy + 1, {
          font: F.sub,
          color: r.delta >= 0 ? C.gain : C.loss,
          spacing: 1,
        }) + 12;
      if (coins) x += this.text(coins, x, cy + 1, { font: F.sub, color: C.muted, spacing: 1 }) + 12;
      icon(ctx, 'x', x + 8, cy - 7, 14, this.isHover('result:x') ? C.text : C.muted, 2);
      this.zone({
        id: 'result:x',
        x,
        y: t.ty + 6,
        w: 30,
        h: 30,
        cursor: 'pointer',
        click: () => {
          this.result = null;
        },
      });
      t.done();
    }

    if (this.error) {
      const left = ERROR_MS - (now - this.errorAt);
      if (left <= 0) this.error = null;
      else {
        wake = Math.min(wake, left);
        const w = 16 + 24 + this.width(F.row, this.error) + 18;
        const t = shell(w, this.errorAt, true);
        icon(ctx, 'alert', t.x + 16, t.ty + 13, 16, C.loss, 2);
        this.text(this.error, t.x + 40, t.ty + 21, { font: F.row, color: '#e7a596' });
        t.done();
      }
    }

    if (v.banSeconds > 0) {
      const left = Math.max(0, v.banSeconds - Math.floor((now - this.openedAt) / 1000));
      if (left > 0) {
        const text = `Queue ban ${clock(left)}`;
        const w = 16 + 24 + this.width(F.row, text) + 18;
        const t = shell(w, this.openedAt, true);
        icon(ctx, 'clock', t.x + 16, t.ty + 13, 16, C.loss, 2);
        this.text(text, t.x + 40, t.ty + 21, { font: F.row, color: '#e7a596' });
        t.done();
      }
    }
    return wake;
  }

  private async respond(accept: boolean) {
    await this.run('inviteRespond', { accept });
    this.invite = null;
    this.invalidate();
  }

  private drawRanked(S: Rect, v: View, now: number) {
    const ctx = this.ctx;
    let wake = Infinity;
    const p = v.profile;
    const searching = Boolean(v.search);
    const leader = v.party.leader;
    const activeMode = v.search?.mode ?? this.mode;
    const active = v.modes.find((m) => m.key === activeMode);
    const size = active?.size ?? 1;
    const members = [...v.party.members].sort((a, b) => Number(b.self) - Number(a.self));
    const slots = Math.max(LOBBY_SLOTS, members.length);
    const tooBig = members.length > size;
    const top = S.y + HEAD_H;
    const bottom = S.y + S.h - FOOT_H;
    const L = S.x + PAD;
    const W = S.w - PAD * 2;

    let tx = L;
    const ty = top + 22;
    tx += this.tag(searching ? 'Searching' : 'Ranked', tx, ty, 'solid') + 8;
    tx += this.tag(`Party ${members.length} / ${slots}`, tx, ty, 'line', 'users') + 8;
    if (p.placement > 0) tx += this.tag(`${p.placement} placement left`, tx, ty, 'line') + 8;
    if ((p.streak ?? 0) >= 2) tx += this.tag(`${p.streak} win streak`, tx, ty, 'line', 'flame') + 8;
    if (tooBig) this.tag('Party too big', tx, ty, 'alert');

    const barH = 132;
    const barY = bottom - 22 - barH;
    const gap = 14;
    const cardY = top + 64;
    const cardH = barY - 18 - cardY;
    const selfW = 300;
    const PX = L + selfW + gap;
    const PW = W - selfW - gap;
    const colW = PW / Math.max(1, slots - 1);
    const panel = { x: PX, y: cardY, w: PW, h: cardH };
    ctx.fillStyle = 'rgba(18, 17, 19, 0.82)';
    this.round(panel, 16);
    ctx.fill();
    ctx.strokeStyle = C.line2;
    ctx.lineWidth = 1;
    this.round({ x: PX + 0.5, y: cardY + 0.5, w: PW - 1, h: cardH - 1 }, 16);
    ctx.stroke();
    for (let i = 0; i < slots; i += 1) {
      const appear = easeOut(clamp((now - this.pageAt - i * 50) / 380));
      if (appear < 1) wake = 0;
      ctx.save();
      ctx.globalAlpha *= appear;
      ctx.translate(0, (1 - appear) * 10);
      const column = { x: PX + (i - 1) * colW, y: cardY, w: colW, h: cardH };
      const member = members[i];
      if (i === 0 && member) this.memberCard(member, { x: L, y: cardY, w: selfW, h: cardH }, v, now);
      else if (member) this.memberCard(member, { x: column.x + 8, y: cardY + 8, w: colW - 16, h: cardH - 16 }, v, now);
      else this.openSlot(column, slots - members.length, i);
      if (i > 1) {
        ctx.fillStyle = C.line2;
        ctx.fillRect(column.x, cardY + 1, 1, cardH - 2);
      }
      ctx.restore();
    }

    const RW = v.modes.length > 3 ? 480 : 360;
    const RX = L + W - RW;
    wake = Math.min(wake, this.statsBar({ x: L, y: barY, w: W - RW - 18, h: barH }, v, now));

    const mh = 40;
    const mw = (RW - 8 * (v.modes.length - 1)) / Math.max(1, v.modes.length);
    v.modes.forEach((m, i) => {
      const mx = RX + i * (mw + 8);
      const id = `mode:${m.key}`;
      const on = activeMode === m.key;
      const hovered = this.isHover(id) && !searching;
      ctx.save();
      if (searching && !on) ctx.globalAlpha *= 0.4;
      if (on) {
        const fill = ctx.createLinearGradient(mx, barY, mx + mw, barY + mh);
        fill.addColorStop(0, '#C41024');
        fill.addColorStop(1, '#780B18');
        ctx.fillStyle = fill;
      } else ctx.fillStyle = hovered ? C.surface : '#121113';
      ctx.fillRect(mx, barY, mw, mh);
      ctx.strokeStyle = on ? C.goldHi : C.line2;
      ctx.lineWidth = 1;
      ctx.strokeRect(mx + 0.5, barY + 0.5, mw - 1, mh - 1);
      const ink = on || hovered ? C.text : C.muted;
      if (m.tag) {
        this.text(m.tag.toUpperCase(), mx + mw / 2, barY + 12, {
          font: F.small,
          color: on ? C.text : C.goldHi,
          spacing: 1.8,
          align: 'center',
        });
        this.text(m.label.toUpperCase(), mx + mw / 2, barY + 27, {
          font: F.chip,
          color: ink,
          spacing: 1.6,
          align: 'center',
        });
      } else {
        this.text(m.label.toUpperCase(), mx + mw / 2, barY + mh / 2 + 1, {
          font: F.chip,
          color: ink,
          spacing: 1.6,
          align: 'center',
        });
      }
      if (m.featured) {
        ctx.fillStyle = C.gold;
        ctx.beginPath();
        ctx.moveTo(mx + mw - 11, barY);
        ctx.lineTo(mx + mw, barY);
        ctx.lineTo(mx + mw, barY + 11);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
      this.zone({
        id,
        x: mx,
        y: barY,
        w: mw,
        h: mh,
        cursor: searching ? 'default' : 'pointer',
        click: () => {
          if (!searching && this.mode !== m.key) {
            playSound('select');
            this.mode = m.key;
          }
        },
      });
    });

    const py = barY + mh + 10;
    const ph = barH - mh - 10;
    wake = Math.min(
      wake,
      this.playButton(
        RX,
        py,
        RW,
        ph,
        v,
        searching,
        leader,
        tooBig,
        active ? this.modeLabel(active.key) : activeMode,
        now,
      ),
    );
    return wake;
  }

  private statsBar(r: Rect, v: View, now: number) {
    const ctx = this.ctx;
    let wake = Infinity;
    const p = v.profile;
    ctx.save();
    this.round(r, 14);
    ctx.clip();
    const wash = ctx.createLinearGradient(r.x, r.y, r.x + r.w, r.y + r.h);
    wash.addColorStop(0, 'rgba(140, 13, 27, 0.4)');
    wash.addColorStop(0.48, 'rgba(18, 17, 19, 0.94)');
    wash.addColorStop(1, 'rgba(69, 10, 18, 0.55)');
    ctx.fillStyle = C.base;
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.fillStyle = wash;
    ctx.fillRect(r.x, r.y, r.w, r.h);
    this.stripes(r, 'rgba(230, 25, 46, 0.2)', 70, 60);
    ctx.restore();
    ctx.strokeStyle = 'rgba(255, 53, 72, 0.22)';
    ctx.lineWidth = 1;
    this.round({ x: r.x + 0.5, y: r.y + 0.5, w: r.w - 1, h: r.h - 1 }, 14);
    ctx.stroke();

    const hx = r.x + 20;
    const hy = r.y + 22;
    ctx.fillStyle = C.gold;
    ctx.beginPath();
    ctx.arc(hx + 3, hy, 3, 0, Math.PI * 2);
    ctx.fill();
    const lw = this.label('MY STATS', hx + 14, hy, C.text);
    this.label(p.tier, hx + 14 + lw + 12, hy, C.faint);
    const games = p.wins + p.losses + p.draws;
    this.text(`${games} match${games === 1 ? '' : 'es'} played`, r.x + r.w - 20, hy, {
      font: F.sub,
      color: C.muted,
      align: 'right',
    });

    const winRate = games > 0 ? Math.round((p.wins / games) * 100) : 0;
    const shown = tween(this.ratingFrom, this.ratingTo, this.ratingAt, 900, now);
    if (!shown.done) wake = 0;
    const grow = tween(0, clamp(p.progress), this.openedAt + 250, 1200, now);
    if (!grow.done) wake = 0;
    const tiles: { lab: string; val: string; extra?: string; part?: number; wide?: boolean }[] = [
      {
        lab: 'Points',
        val: String(Math.round(shown.value)),
        extra: p.nextMin !== undefined ? ` / ${p.nextMin}` : '',
        part: grow.value,
        wide: true,
      },
      { lab: 'Kills', val: String(p.kills) },
      { lab: 'Deaths', val: String(p.deaths) },
      { lab: 'K / D', val: p.deaths > 0 ? (p.kills / p.deaths).toFixed(2) : p.kills.toFixed(2) },
      { lab: 'W / L', val: String(p.wins), extra: ` / ${p.losses}` },
      { lab: 'Win rate', val: `${winRate}%`, part: winRate / 100 },
    ];
    const tg = 10;
    const units = tiles.reduce((sum, t) => sum + (t.wide ? 1.45 : 1), 0);
    const unit = (r.w - 32 - tg * (tiles.length - 1)) / units;
    const y = r.y + 42;
    const h = r.h - 58;
    let x = r.x + 16;
    for (const t of tiles) {
      const w = unit * (t.wide ? 1.45 : 1);
      if (t.wide) {
        const fill = ctx.createLinearGradient(x, y, x + w, y + h);
        fill.addColorStop(0, 'rgba(196, 16, 36, 0.3)');
        fill.addColorStop(0.65, 'rgba(18, 17, 19, 0.72)');
        ctx.fillStyle = fill;
      } else ctx.fillStyle = 'rgba(18, 17, 19, 0.72)';
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = t.wide ? 'rgba(255, 53, 72, 0.3)' : C.line;
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
      this.text(t.lab.toUpperCase(), x + 14, y + 17, { font: F.small, color: C.faint, spacing: 2 });
      const vw = this.text(t.val, x + 14, y + h - (t.part === undefined ? 22 : 27), { font: F.tileVal, color: C.text });
      if (t.extra)
        this.text(t.extra, x + 14 + vw + 2, y + h - (t.part === undefined ? 20 : 25), {
          font: F.cardSub,
          color: C.faint,
        });
      if (t.part !== undefined) this.bar(x + 14, y + h - 11, w - 28, 3, t.part, C.goldHi, C.line2);
      x += w + tg;
    }
    return wake;
  }

  private progressFor(rating: number) {
    const tiers = this.tiers();
    const tier = this.tierOf(rating);
    const next = tiers[tiers.indexOf(tier) + 1];
    if (!next) return { tier, next: null as Tier | null, part: 1, left: 0 };
    return {
      tier,
      next,
      part: clamp((rating - tier.min) / Math.max(1, next.min - tier.min)),
      left: Math.max(0, next.min - rating),
    };
  }

  private face(url?: string | null) {
    return url && /^https:\/\/cdn\.discordapp\.com\//.test(url) ? this.image(url) : null;
  }

  private faceBackdrop(url: string | null | undefined, img: HTMLImageElement, r: Rect, radius = 0, dim = 0.7) {
    if (!url) return;
    let soft = this.blurred.get(url);
    if (!soft) {
      soft = document.createElement('canvas');
      soft.width = 96;
      soft.height = 96;
      const sc = soft.getContext('2d');
      if (!sc) return;
      sc.filter = 'blur(7px)';
      sc.drawImage(img, -12, -12, 120, 120);
      this.blurred.set(url, soft);
    }
    const ctx = this.ctx;
    const side = Math.max(r.w, r.h) * 1.15;
    ctx.save();
    this.round(r, radius);
    ctx.clip();
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(soft, r.x + (r.w - side) / 2, r.y + (r.h - side) / 2, side, side);
    const shade = ctx.createLinearGradient(0, r.y, 0, r.y + r.h);
    shade.addColorStop(0, `rgba(13, 12, 14, ${dim - 0.14})`);
    shade.addColorStop(0.55, `rgba(13, 12, 14, ${dim + 0.14})`);
    shade.addColorStop(1, `rgba(13, 12, 14, ${Math.min(0.94, dim + 0.3)})`);
    ctx.fillStyle = shade;
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.restore();
  }

  private faceFill(img: HTMLImageElement, cx: number, cy: number, radius: number) {
    const ctx = this.ctx;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(img, cx - radius, cy - radius, radius * 2, radius * 2);
    ctx.restore();
  }

  private faceDisc(img: HTMLImageElement, cx: number, cy: number, size: number, tierName?: string, color?: string) {
    const ctx = this.ctx;
    const radius = size / 2;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(img, cx - radius, cy - radius, size, size);
    ctx.restore();
    ctx.strokeStyle = 'rgba(236, 236, 236, 0.9)';
    ctx.lineWidth = Math.max(2, size * 0.03);
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 1;
    if (tierName && color) {
      const badge = size * 0.42;
      const bx = cx + radius * 0.72;
      const by = cy + radius * 0.72;
      ctx.fillStyle = C.base;
      ctx.beginPath();
      ctx.arc(bx, by, badge * 0.62, 0, Math.PI * 2);
      ctx.fill();
      emblem(ctx, tierName, color, bx, by + 1, badge * 0.86);
    }
  }

  private initialDisc(name: string, cx: number, cy: number, size: number) {
    const ctx = this.ctx;
    ctx.fillStyle = C.raised;
    ctx.beginPath();
    ctx.arc(cx, cy, size / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = C.line2;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.lineWidth = 1;
    this.text((Array.from(name)[0] ?? '?').toUpperCase(), cx, cy + 2, {
      font: size >= 120 ? F.tierName : F.tierSmall,
      color: C.text,
      align: 'center',
    });
  }

  private memberCard(m: Member, r: Rect, v: View, now: number) {
    if (r.h < 420) {
      this.memberWide(m, r, v, now);
      return;
    }
    if (r.w < 240) {
      this.memberCompact(m, r, v, now);
      return;
    }
    const ctx = this.ctx;
    const p = v.profile;
    const self = m.self;
    const tierName = self ? p.tier : m.tier;
    const pad = r.w >= 260 ? 24 : 16;
    ctx.fillStyle = self ? 'rgba(18, 17, 19, 0.9)' : 'rgba(255, 255, 255, 0.02)';
    this.round(r, 14);
    ctx.fill();
    if (self) {
      const wash = ctx.createLinearGradient(0, r.y, 0, r.y + r.h * 0.5);
      wash.addColorStop(0, 'rgba(69, 10, 18, 0.6)');
      wash.addColorStop(1, 'rgba(69, 10, 18, 0)');
      ctx.fillStyle = wash;
      this.round(r, 14);
      ctx.fill();
    }
    const face = this.face(m.avatar);
    if (face) this.faceBackdrop(m.avatar, face, r, 14, 0.5);
    ctx.strokeStyle = self ? 'rgba(255, 53, 72, 0.26)' : C.line2;
    ctx.lineWidth = 1;
    this.round({ x: r.x + 0.5, y: r.y + 0.5, w: r.w - 1, h: r.h - 1 }, 14);
    ctx.stroke();

    this.text(`#${m.src}`, r.x + pad, r.y + 40, { font: F.cardId, color: C.muted });
    if (self) {
      const bw = 70;
      const bx = r.x + r.w - pad - bw;
      ctx.fillStyle = C.gold;
      ctx.fillRect(bx, r.y + 24, bw, 32);
      icon(ctx, 'crown', bx + 10, r.y + 32, 16, C.ink, 2.2);
      this.text('YOU', bx + 32, r.y + 41, { font: F.badge, color: C.ink, spacing: 1.6 });
    }

    const tight = r.h < 610;
    const lift = tight ? 30 : 0;
    const es = tight ? Math.min(r.w * 0.5, 148) : Math.min(r.w * 0.56, 176);
    const intro = easeOut(clamp((now - this.openedAt - 80) / 600));
    ctx.save();
    ctx.translate(r.x + r.w / 2, r.y + 150 - lift * 0.4);
    ctx.scale(0.92 + 0.08 * intro, 0.92 + 0.08 * intro);
    const fs = es * 0.86;
    if (face) this.faceDisc(face, 0, 0, fs);
    else this.initialDisc(m.name, 0, 0, fs);
    ctx.restore();
    this.text(tierName.toUpperCase(), r.x + r.w / 2, r.y + 264 - lift, {
      font: r.w >= 260 ? F.tierName : F.tierSmall,
      color: C.text,
      spacing: 4,
      align: 'center',
    });
    ctx.fillStyle = C.line2;
    ctx.fillRect(r.x + r.w / 2 - 18, r.y + 290 - lift, 36, 2);

    const bx = r.x + pad;
    const bw = r.w - pad * 2;
    const by = r.y + 310 - lift;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.035)';
    ctx.fillRect(bx, by, bw, 72);
    this.text(m.name, bx + 18, by + 27, {
      font: F.cardName,
      color: C.text,
      max: bw - 36,
      rtl: isRtl(m.name) ? true : false,
      align: 'left',
    });
    this.text(`${self ? p.rating : m.rating} points`, bx + 18, by + 50, { font: F.cardSub, color: C.muted });

    const prog = self
      ? {
          part: clamp(p.progress),
          left: p.nextMin !== undefined ? Math.max(0, p.nextMin - p.rating) : 0,
          next: p.nextTier ? { name: p.nextTier } : null,
        }
      : this.progressFor(m.rating);
    const py = by + 96;
    const grow = tween(0, prog.part, this.openedAt + 250, 1100, now);
    this.bar(bx, py, bw, 4, grow.value, C.gold, 'rgba(255, 255, 255, 0.08)');
    this.text(`${Math.round(prog.part * 100)}%`, bx, py + 24, { font: F.pct, color: C.gold });
    if (prog.next) {
      const name = prog.next.name;
      const nw = this.text(name, bx + bw, py + 24, { font: F.pctB, color: C.soft, align: 'right' });
      this.text(`${prog.left} to `, bx + bw - nw, py + 24, { font: F.pct, color: C.muted, align: 'right' });
    } else this.text('Top rank', bx + bw, py + 24, { font: F.pct, color: C.muted, align: 'right' });

    const tiles: [string, string][] = self
      ? [
          ['Kills', String(p.kills)],
          ['K/D', p.deaths > 0 ? (p.kills / p.deaths).toFixed(2) : p.kills.toFixed(2)],
          ['Deaths', String(p.deaths)],
        ]
      : [
          ['Rating', String(m.rating)],
          ['Rank', String(this.tiers().findIndex((t) => t.name === m.tier) + 1 || '0')],
          ['To next', prog.next ? String(prog.left) : 'MAX'],
        ];
    const tg = 8;
    const tw = (bw - tg * 2) / 3;
    const tyy = py + 50;
    (tight ? [] : tiles).forEach(([lab, val], i) => {
      const x = bx + i * (tw + tg);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.035)';
      ctx.fillRect(x, tyy, tw, 76);
      this.text(val, x + tw / 2, tyy + 32, {
        font: tw >= 80 ? F.tileVal : F.tileSmall,
        color: C.text,
        align: 'center',
      });
      this.text(lab.toUpperCase(), x + tw / 2, tyy + 56, {
        font: F.small,
        color: C.faint,
        spacing: 2,
        align: 'center',
      });
    });

    const fw = Math.min(bw, 312);
    const fx = r.x + (r.w - fw) / 2;
    const fy = r.y + r.h - 74;
    if (m.leader) {
      ctx.fillStyle = C.raised;
      ctx.fillRect(fx, fy, fw, 54);
      ctx.strokeStyle = C.line2;
      ctx.strokeRect(fx + 0.5, fy + 0.5, fw - 1, 53);
      const lw = this.width(F.foot, 'SQUAD LEADER', 2);
      const sx = fx + (fw - lw - 26) / 2;
      icon(ctx, 'crown', sx, fy + 18, 18, C.text, 2.2);
      this.text('SQUAD LEADER', sx + 26, fy + 28, { font: F.foot, color: C.text, spacing: 2 });
    } else if (self) {
      const id = 'party:leave:card';
      const on = this.isHover(id);
      ctx.fillStyle = on ? alpha(C.loss, 0.16) : 'rgba(255, 255, 255, 0.035)';
      ctx.fillRect(fx, fy, fw, 54);
      ctx.strokeStyle = on ? alpha(C.loss, 0.6) : C.line2;
      ctx.strokeRect(fx + 0.5, fy + 0.5, fw - 1, 53);
      this.text('LEAVE PARTY', fx + fw / 2, fy + 28, {
        font: F.foot,
        color: on ? C.loss : C.muted,
        spacing: 2,
        align: 'center',
      });
      this.zone({
        id,
        x: fx,
        y: fy,
        w: fw,
        h: 54,
        cursor: 'pointer',
        click: () => {
          void this.run('leaveParty');
        },
      });
    } else {
      ctx.strokeStyle = C.line2;
      ctx.strokeRect(fx + 0.5, fy + 0.5, fw - 1, 53);
      this.text('MEMBER', fx + fw / 2, fy + 28, { font: F.foot, color: C.faint, spacing: 2, align: 'center' });
    }
  }

  private memberCompact(m: Member, r: Rect, v: View, now: number) {
    const ctx = this.ctx;
    const p = v.profile;
    const self = m.self;
    const tierName = self ? p.tier : m.tier;
    const pad = 16;
    const cx = r.x + r.w / 2;
    const iw = r.w - pad * 2;
    ctx.fillStyle = self ? 'rgba(230, 25, 46, 0.035)' : 'rgba(255, 255, 255, 0.02)';
    ctx.fillRect(r.x, r.y, r.w, r.h);
    const face = this.face(m.avatar);
    if (face) this.faceBackdrop(m.avatar, face, r, 12, 0.5);
    ctx.strokeStyle = self ? C.goldLine : C.line2;
    ctx.lineWidth = 1;
    ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
    this.text(`#${m.src}`, r.x + pad, r.y + 32, { font: F.cardSub, color: C.muted });
    if (self) {
      const bw = 56;
      const bx = r.x + r.w - pad - bw;
      ctx.fillStyle = C.gold;
      ctx.fillRect(bx, r.y + 19, bw, 26);
      icon(ctx, 'crown', bx + 7, r.y + 25, 14, C.ink, 2.2);
      this.text('YOU', bx + 25, r.y + 32, { font: F.button, color: C.ink, spacing: 1.6 });
    }
    if (face) this.faceDisc(face, cx, r.y + 116, Math.min(iw * 0.6, 100));
    else this.initialDisc(m.name, cx, r.y + 116, Math.min(iw * 0.6, 100));
    this.text(tierName.toUpperCase(), cx, r.y + 204, {
      font: F.tierXs,
      color: C.text,
      spacing: 3,
      align: 'center',
      max: iw,
    });
    ctx.fillStyle = C.line2;
    ctx.fillRect(cx - 14, r.y + 224, 28, 2);
    this.text(m.name, cx, r.y + 252, {
      font: F.cardName,
      color: C.text,
      align: 'center',
      max: iw,
      rtl: isRtl(m.name) ? true : false,
    });
    this.text(`${self ? p.rating : m.rating} points`, cx, r.y + 275, {
      font: F.cardSub,
      color: C.muted,
      align: 'center',
    });

    const prog = self
      ? {
          part: clamp(p.progress),
          left: p.nextMin !== undefined ? Math.max(0, p.nextMin - p.rating) : 0,
          next: p.nextTier ? { name: p.nextTier } : null,
        }
      : this.progressFor(m.rating);
    const py = r.y + 302;
    const grow = tween(0, prog.part, this.openedAt + 250, 1100, now);
    this.bar(r.x + pad, py, iw, 4, grow.value, C.gold, 'rgba(255, 255, 255, 0.08)');
    this.text(`${Math.round(prog.part * 100)}%`, r.x + pad, py + 22, { font: F.pctB, color: C.gold });
    this.text(prog.next ? `${prog.left} to ${prog.next.name}` : 'Top rank', r.x + r.w - pad, py + 22, {
      font: F.pct,
      color: C.muted,
      align: 'right',
      max: iw - 44,
    });

    const rows: [string, string][] = self
      ? [
          ['Kills', String(p.kills)],
          ['K/D', p.deaths > 0 ? (p.kills / p.deaths).toFixed(2) : p.kills.toFixed(2)],
          ['Deaths', String(p.deaths)],
        ]
      : [
          ['Rating', String(m.rating)],
          ['Rank', String(this.tiers().findIndex((t) => t.name === m.tier) + 1 || '0')],
          ['To next', prog.next ? String(prog.left) : 'MAX'],
        ];
    const tg = 6;
    const tw = (iw - tg * 2) / 3;
    rows.forEach(([lab, val], i) => {
      const x = r.x + pad + i * (tw + tg);
      const y = py + 40;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.035)';
      ctx.fillRect(x, y, tw, 58);
      this.text(val, x + tw / 2, y + 24, { font: F.chip, color: C.text, align: 'center', max: tw - 6 });
      this.text(lab.toUpperCase(), x + tw / 2, y + 44, {
        font: F.small,
        color: C.faint,
        spacing: 1.4,
        align: 'center',
        max: tw - 6,
      });
    });

    const fy = r.y + r.h - 58;
    const fw = iw;
    const fx = r.x + pad;
    if (m.leader) {
      ctx.fillStyle = C.goldSoft;
      ctx.fillRect(fx, fy, fw, 44);
      ctx.strokeStyle = C.goldLine;
      ctx.strokeRect(fx + 0.5, fy + 0.5, fw - 1, 43);
      const lw = this.width(F.button, 'LEADER', 2);
      const sx = fx + (fw - lw - 22) / 2;
      icon(ctx, 'crown', sx, fy + 14, 15, C.gold, 2.2);
      this.text('LEADER', sx + 22, fy + 23, { font: F.button, color: C.gold, spacing: 2 });
    } else if (self) {
      const id = 'party:leave:card';
      const on = this.isHover(id);
      ctx.fillStyle = on ? alpha(C.loss, 0.16) : 'rgba(255, 255, 255, 0.035)';
      ctx.fillRect(fx, fy, fw, 44);
      ctx.strokeStyle = on ? alpha(C.loss, 0.6) : C.line2;
      ctx.strokeRect(fx + 0.5, fy + 0.5, fw - 1, 43);
      this.text('LEAVE', fx + fw / 2, fy + 23, {
        font: F.button,
        color: on ? C.loss : C.muted,
        spacing: 2,
        align: 'center',
      });
      this.zone({
        id,
        x: fx,
        y: fy,
        w: fw,
        h: 44,
        cursor: 'pointer',
        click: () => {
          void this.run('leaveParty');
        },
      });
    } else {
      ctx.strokeStyle = C.line2;
      ctx.strokeRect(fx + 0.5, fy + 0.5, fw - 1, 43);
      this.text('MEMBER', fx + fw / 2, fy + 23, { font: F.button, color: C.faint, spacing: 2, align: 'center' });
    }
  }

  private memberWide(m: Member, r: Rect, v: View, now: number) {
    const ctx = this.ctx;
    const p = v.profile;
    const self = m.self;
    const tierName = self ? p.tier : m.tier;
    const pad = 18;
    ctx.fillStyle = self ? 'rgba(230, 25, 46, 0.035)' : 'rgba(255, 255, 255, 0.02)';
    ctx.fillRect(r.x, r.y, r.w, r.h);
    const face = this.face(m.avatar);
    if (face) this.faceBackdrop(m.avatar, face, r, 12, 0.5);
    ctx.strokeStyle = self ? C.goldLine : C.line2;
    ctx.lineWidth = 1;
    ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
    this.text(`#${m.src}`, r.x + pad, r.y + 30, { font: F.cardSub, color: C.muted });
    if (self) {
      const bw = 60;
      const bx = r.x + r.w - pad - bw;
      ctx.fillStyle = C.gold;
      ctx.fillRect(bx, r.y + 16, bw, 28);
      icon(ctx, 'crown', bx + 8, r.y + 23, 14, C.ink, 2.2);
      this.text('YOU', bx + 27, r.y + 31, { font: F.button, color: C.ink, spacing: 1.6 });
    }

    const lw = Math.min(130, r.w * 0.36);
    const ecx = r.x + pad + lw / 2;
    const midY = r.y + 52 + (r.h - 52 - 74) / 2;
    const es = Math.min(lw * 0.82, r.h - 170, 110);
    if (face) this.faceDisc(face, ecx, midY - 14, es * 0.9);
    else this.initialDisc(m.name, ecx, midY - 14, es * 0.9);
    this.text(tierName.toUpperCase(), ecx, midY + 58, {
      font: F.tierXs,
      color: C.text,
      spacing: 3,
      align: 'center',
      max: lw,
    });

    const ix = r.x + pad + lw + 16;
    const iw = r.x + r.w - pad - ix;
    let y = midY - 62;
    this.text(m.name, ix, y, {
      font: F.cardName,
      color: C.text,
      max: iw,
      rtl: isRtl(m.name) ? true : false,
      align: 'left',
    });
    this.text(`${self ? p.rating : m.rating} points`, ix, y + 23, { font: F.cardSub, color: C.muted });
    const prog = self
      ? {
          part: clamp(p.progress),
          left: p.nextMin !== undefined ? Math.max(0, p.nextMin - p.rating) : 0,
          next: p.nextTier ? { name: p.nextTier } : null,
        }
      : this.progressFor(m.rating);
    y += 48;
    const grow = tween(0, prog.part, this.openedAt + 250, 1100, now);
    this.bar(ix, y, iw, 4, grow.value, C.gold, 'rgba(255, 255, 255, 0.08)');
    this.text(`${Math.round(prog.part * 100)}%`, ix, y + 20, { font: F.pctB, color: C.gold });
    this.text(prog.next ? `${prog.left} to ${prog.next.name}` : 'Top rank', ix + iw, y + 20, {
      font: F.pct,
      color: C.muted,
      align: 'right',
      max: iw - 44,
    });
    const tiles: [string, string][] = self
      ? [
          ['Kills', String(p.kills)],
          ['K/D', p.deaths > 0 ? (p.kills / p.deaths).toFixed(2) : p.kills.toFixed(2)],
          ['Deaths', String(p.deaths)],
        ]
      : [
          ['Rating', String(m.rating)],
          ['Rank', String(this.tiers().findIndex((t) => t.name === m.tier) + 1 || '0')],
          ['To next', prog.next ? String(prog.left) : 'MAX'],
        ];
    const tg = 6;
    const tw = (iw - tg * 2) / 3;
    y += 40;
    tiles.forEach(([lab, val], i) => {
      const x = ix + i * (tw + tg);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.035)';
      ctx.fillRect(x, y, tw, 58);
      this.text(val, x + tw / 2, y + 24, { font: F.chip, color: C.text, align: 'center', max: tw - 8 });
      this.text(lab.toUpperCase(), x + tw / 2, y + 44, {
        font: F.small,
        color: C.faint,
        spacing: 1.6,
        align: 'center',
      });
    });

    const fy = r.y + r.h - 58;
    const fx = r.x + pad;
    const fw = r.w - pad * 2;
    if (m.leader) {
      ctx.fillStyle = C.goldSoft;
      ctx.fillRect(fx, fy, fw, 40);
      ctx.strokeStyle = C.goldLine;
      ctx.strokeRect(fx + 0.5, fy + 0.5, fw - 1, 39);
      const tw2 = this.width(F.button, 'PARTY LEADER', 2);
      const sx = fx + (fw - tw2 - 22) / 2;
      icon(ctx, 'crown', sx, fy + 12, 15, C.gold, 2.2);
      this.text('PARTY LEADER', sx + 22, fy + 21, { font: F.button, color: C.gold, spacing: 2 });
    } else if (self) {
      const id = 'party:leave:card';
      const on = this.isHover(id);
      ctx.fillStyle = on ? alpha(C.loss, 0.16) : 'rgba(255, 255, 255, 0.035)';
      ctx.fillRect(fx, fy, fw, 40);
      ctx.strokeStyle = on ? alpha(C.loss, 0.6) : C.line2;
      ctx.strokeRect(fx + 0.5, fy + 0.5, fw - 1, 39);
      this.text('LEAVE PARTY', fx + fw / 2, fy + 21, {
        font: F.button,
        color: on ? C.loss : C.muted,
        spacing: 2,
        align: 'center',
      });
      this.zone({
        id,
        x: fx,
        y: fy,
        w: fw,
        h: 40,
        cursor: 'pointer',
        click: () => {
          void this.run('leaveParty');
        },
      });
    } else {
      ctx.strokeStyle = C.line2;
      ctx.strokeRect(fx + 0.5, fy + 0.5, fw - 1, 39);
      this.text('MEMBER', fx + fw / 2, fy + 21, { font: F.button, color: C.faint, spacing: 2, align: 'center' });
    }
  }

  private openSlot(r: Rect, open: number, index: number) {
    const ctx = this.ctx;
    const id = `slot:${index}`;
    const on = this.isHover(id);
    if (on) {
      const fill = ctx.createLinearGradient(0, r.y, 0, r.y + r.h);
      fill.addColorStop(0, 'rgba(230, 25, 46, 0)');
      fill.addColorStop(1, 'rgba(230, 25, 46, 0.12)');
      ctx.fillStyle = fill;
      ctx.fillRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2);
    }
    this.text(String(index).padStart(2, '0'), r.x + 22, r.y + 30, { font: F.sub, color: C.faint, spacing: 1.4 });
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2 - 26;
    const radius = Math.min(38, r.w / 2 - 24);
    ctx.fillStyle = on ? C.surface : C.raised;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = on ? C.goldLine : C.line2;
    ctx.lineWidth = 1;
    ctx.stroke();
    icon(ctx, 'plus', cx - 13, cy - 13, 26, on ? C.text : C.muted, 2);
    this.text('Invite player', cx, cy + radius + 34, {
      font: F.cardName,
      color: on ? C.text : C.muted,
      align: 'center',
    });
    this.text(`${open} slot${open === 1 ? '' : 's'} open`, cx, cy + radius + 60, {
      font: F.cardSub,
      color: C.faint,
      align: 'center',
    });
    this.zone({ id, x: r.x, y: r.y, w: r.w, h: r.h, cursor: 'pointer', click: () => this.openAsk() });
  }

  private drawRanks(S: Rect, v: View, now: number) {
    const ctx = this.ctx;
    let wake = Infinity;
    const p = v.profile;
    const tiers = this.tiers();
    const L = S.x + PAD;
    const top = S.y + HEAD_H;
    const bottomY = S.y + S.h - FOOT_H;
    const n = Math.max(1, tiers.length);
    const currentIndex = tiers.findIndex((t) => t.name === p.tier);
    const progress = currentIndex < 0 ? 0 : clamp(p.progress);
    const colorOf = (i: number) => safeColor(tiers[i]?.color, FALLBACK.color);
    const curColor = colorOf(Math.max(0, currentIndex));

    this.kicker('RANK LADDER', L, top + 34);
    this.text('RANKS', L, top + 98, { font: F.title, color: C.text, spacing: 0.5 });
    this.rich(
      [{ text: 'Win ranked matches to earn points and climb through every division', font: F.body, color: C.muted }],
      L,
      top + 138,
      380,
      25,
    );

    const cardY = top + 210;
    const cardW = 420;
    const cardH = bottomY - 36 - cardY;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.025)';
    ctx.fillRect(L, cardY, cardW, cardH);
    ctx.strokeStyle = C.line2;
    ctx.lineWidth = 1;
    ctx.strokeRect(L + 0.5, cardY + 0.5, cardW - 1, cardH - 1);
    ctx.fillStyle = curColor;
    ctx.fillRect(L, cardY, 3, cardH);
    const ecx = L + cardW / 2;
    const ecy = cardY + 120;
    const halo = ctx.createRadialGradient(ecx, ecy, 0, ecx, ecy, 150);
    halo.addColorStop(0, alpha(curColor, 0.22));
    halo.addColorStop(1, alpha(curColor, 0));
    ctx.fillStyle = halo;
    ctx.fillRect(ecx - 150, ecy - 150, 300, 300);
    if (tiers[Math.max(0, currentIndex)]) emblem(ctx, tiers[Math.max(0, currentIndex)].name, curColor, ecx, ecy, 130);
    this.text('CURRENT RANK', ecx, cardY + 232, { font: F.label, color: C.faint, spacing: 3, align: 'center' });
    this.text((p.tier || 'UNRANKED').toUpperCase(), ecx, cardY + 282, {
      font: F.big,
      color: curColor,
      spacing: 2,
      align: 'center',
      max: cardW - 40,
    });
    this.text(`${p.rating} PTS`, ecx, cardY + 318, { font: F.chip, color: C.text, spacing: 1.5, align: 'center' });
    const bx = L + 40;
    const bw = cardW - 80;
    const by = cardY + cardH - 74;
    const bar = tween(0, progress, this.pageAt + 200, 1100, now);
    if (!bar.done) wake = 0;
    ctx.fillStyle = C.raised;
    ctx.fillRect(bx, by, bw, 6);
    ctx.fillStyle = curColor;
    ctx.fillRect(bx, by, bw * bar.value, 6);
    this.text(p.nextTier ? `NEXT  ${p.nextTier.toUpperCase()}` : 'MAX RANK', bx, by - 16, {
      font: F.button,
      color: C.muted,
      spacing: 2,
    });
    this.text(`${Math.round(progress * 100)}%`, bx + bw, by - 14, { font: F.pctB, color: curColor, align: 'right' });
    const left = p.nextMin ? Math.max(0, p.nextMin - p.rating) : 0;
    this.text(p.nextTier ? `${left} PTS TO GO` : 'TOP OF THE LADDER', bx, by + 34, {
      font: F.sub,
      color: C.faint,
      spacing: 1.5,
    });

    const X0 = L + cardW + 60;
    const XR = S.x + S.w - PAD;
    const spine = (X0 + XR) / 2;
    const off = Math.min(170, (XR - X0) * 0.18);
    const pathTop = top + 40;
    const pathBot = bottomY - 34;
    const rowH = (pathBot - pathTop) / n;
    const R = Math.min(40, rowH * 0.36);
    const RC = R * 1.25;
    const nodeX = (i: number) => (n === 1 ? spine : spine + (i % 2 === 0 ? -off : off));
    const nodeY = (i: number) => pathBot - rowH * (i + 0.5);

    const pts: { x: number; y: number; d: number }[] = [];
    const segStart: number[] = [];
    const STEPS = 28;
    let dist = 0;
    for (let i = 0; i < n - 1; i += 1) {
      const ax = nodeX(i);
      const ay = nodeY(i);
      const bx2 = nodeX(i + 1);
      const by2 = nodeY(i + 1);
      const c1y = ay - rowH * 0.55;
      const c2y = by2 + rowH * 0.55;
      segStart.push(pts.length);
      for (let s = i === 0 ? 0 : 1; s <= STEPS; s += 1) {
        const t = s / STEPS;
        const u = 1 - t;
        const x = u * u * u * ax + 3 * u * u * t * ax + 3 * u * t * t * bx2 + t * t * t * bx2;
        const y = u * u * u * ay + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t * t * t * by2;
        const prev = pts[pts.length - 1];
        if (prev) dist += Math.hypot(x - prev.x, y - prev.y);
        pts.push({ x, y, d: dist });
      }
    }
    const pointAt = (seg: number, t: number) => {
      if (!pts.length) return 0;
      const base = seg === 0 ? 0 : segStart[seg] - 1;
      const idx = Math.min(pts.length - 1, base + Math.round(t * STEPS));
      return pts[idx].d;
    };
    const targetD =
      currentIndex <= 0 && progress === 0
        ? 0
        : currentIndex >= n - 1
          ? dist
          : pointAt(Math.max(0, currentIndex), progress);
    const fill = tween(0, targetD, this.pageAt + 200, 1300, now);
    if (!fill.done) wake = 0;

    const trace = (limit: number) => {
      ctx.beginPath();
      let last = pts[0];
      ctx.moveTo(last.x, last.y);
      for (const q of pts) {
        if (q.d > limit) {
          const k = (limit - last.d) / Math.max(0.001, q.d - last.d);
          ctx.lineTo(last.x + (q.x - last.x) * k, last.y + (q.y - last.y) * k);
          return { x: last.x + (q.x - last.x) * k, y: last.y + (q.y - last.y) * k };
        }
        ctx.lineTo(q.x, q.y);
        last = q;
      }
      return { x: last.x, y: last.y };
    };

    if (currentIndex >= 0) {
      const gx = nodeX(currentIndex);
      const gy = nodeY(currentIndex);
      const glow = ctx.createRadialGradient(gx, gy, 0, gx, gy, 260);
      glow.addColorStop(0, alpha(colorOf(currentIndex), 0.15));
      glow.addColorStop(1, alpha(colorOf(currentIndex), 0));
      ctx.fillStyle = glow;
      ctx.fillRect(gx - 260, gy - 260, 520, 520);
    }

    if (pts.length > 1) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      trace(dist);
      ctx.strokeStyle = C.raised;
      ctx.lineWidth = 14;
      ctx.stroke();
      ctx.strokeStyle = C.line2;
      ctx.lineWidth = 1;
      ctx.setLineDash([6, 10]);
      ctx.stroke();
      ctx.setLineDash([]);
      if (fill.value > 0) {
        const grad = ctx.createLinearGradient(0, pathBot, 0, pathTop);
        tiers.forEach((_, i) => grad.addColorStop(n === 1 ? 0 : i / (n - 1), colorOf(i)));
        const head = trace(fill.value);
        ctx.shadowColor = alpha(curColor, 0.7);
        ctx.shadowBlur = 16;
        ctx.strokeStyle = grad;
        ctx.lineWidth = 6;
        ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(head.x, head.y, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    tiers.forEach((tier, index) => {
      const next = tiers[index + 1];
      const cx = nodeX(index);
      const cy = nodeY(index);
      const current = index === currentIndex;
      const done = index < currentIndex;
      const locked = index > currentIndex;
      const color = colorOf(index);
      const r = current ? RC : R;
      const appear = easeOut(clamp((now - this.pageAt - index * 80) / 450));
      if (appear < 1) wake = 0;
      ctx.save();
      ctx.globalAlpha *= appear;
      ctx.translate(0, (1 - appear) * 12);

      const disc = ctx.createRadialGradient(cx, cy - r * 0.4, r * 0.1, cx, cy, r);
      disc.addColorStop(0, locked ? '#19171A' : mix(color, 13, 0.8));
      disc.addColorStop(1, '#0D0C0E');
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = disc;
      ctx.fill();
      ctx.lineWidth = current ? 3 : 2;
      ctx.strokeStyle = locked ? C.line2 : alpha(color, current ? 1 : 0.75);
      ctx.stroke();
      if (current) {
        ctx.beginPath();
        ctx.arc(cx, cy, r + 8, 0, Math.PI * 2);
        ctx.lineWidth = 1;
        ctx.strokeStyle = alpha(color, 0.35);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx, cy, r + 8, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
        ctx.lineWidth = 3;
        ctx.strokeStyle = color;
        ctx.stroke();
      }
      ctx.save();
      if (locked) ctx.globalAlpha *= 0.32;
      emblem(ctx, tier.name, color, cx, cy, r * 1.15);
      ctx.restore();

      const outward = n === 1 || cx >= spine ? 1 : -1;
      const align: CanvasTextAlign = outward > 0 ? 'left' : 'right';
      const lx = cx + outward * (r + (current ? 34 : 26));
      ctx.fillStyle = locked ? C.line2 : alpha(color, 0.6);
      ctx.fillRect(
        Math.min(cx + outward * (r + 6), lx - outward * 8),
        cy - 0.5,
        Math.abs(lx - outward * 8 - (cx + outward * (r + 6))),
        1,
      );

      this.text(String(index + 1).padStart(2, '0'), lx, cy - 20, {
        font: F.label,
        color: current ? color : C.faint,
        spacing: 2,
        align,
      });
      this.text(tier.name.toUpperCase(), lx, cy + 8, {
        font: current ? F.tierName : F.tierXs,
        color: locked ? C.muted : C.text,
        spacing: 3,
        align,
        max: 240,
      });
      const range = next ? `${tier.min} – ${next.min - 1}` : `${tier.min}+`;
      let status = '';
      let statusColor = C.faint;
      if (current) {
        status = 'YOU ARE HERE';
        statusColor = color;
      } else if (done) {
        status = 'COMPLETED';
        statusColor = color;
      } else if (locked) status = 'LOCKED';
      const sy = cy + 32;
      const iconName: IconName = current ? 'crown' : done ? 'check' : 'lock';
      if (outward > 0) {
        icon(ctx, iconName, lx, sy - 9, 14, statusColor, 2.2);
        this.text(status, lx + 20, sy + 1, { font: F.button, color: statusColor, spacing: 2 });
        this.text(range, lx + 20 + 12 + measure(ctx, F.button, status, 2), sy + 1, { font: F.sub, color: C.faint });
      } else {
        this.text(range, lx, sy + 1, { font: F.sub, color: C.faint, align: 'right' });
        const rw = measure(ctx, F.sub, range, 0) + 12;
        this.text(status, lx - rw, sy + 1, { font: F.button, color: statusColor, spacing: 2, align: 'right' });
        icon(ctx, iconName, lx - rw - measure(ctx, F.button, status, 2) - 20, sy - 9, 14, statusColor, 2.2);
      }
      ctx.restore();
    });
    return wake;
  }

  private playButton(
    x: number,
    y: number,
    w: number,
    h: number,
    v: View,
    searching: boolean,
    leader: boolean,
    tooBig: boolean,
    modeLabel: string,
    now: number,
  ) {
    const ctx = this.ctx;
    let wake = Infinity;
    const id = 'queue';
    const hovered = this.isHover(id);
    if (searching) {
      const danger = hovered && leader;
      ctx.fillStyle = danger ? alpha(C.loss, 0.14) : C.goldSoft;
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = danger ? alpha(C.loss, 0.7) : C.goldLine;
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
      const elapsed = Math.floor((now - this.searchAt) / 1000);
      this.text(`SEARCHING  ${clock(elapsed)}`, x + w / 2, y + h / 2 - 10, {
        font: F.play2,
        color: danger ? C.loss : C.gold,
        spacing: 3,
        align: 'center',
      });
      this.text(
        leader ? `${modeLabel.toUpperCase()}   CLICK TO CANCEL` : 'LEADER IS SEARCHING',
        x + w / 2,
        y + h / 2 + 18,
        { font: F.small, color: C.muted, spacing: 2.4, align: 'center' },
      );
      const k = (Math.sin(now / 750) + 1) / 2;
      ctx.fillStyle = C.gold;
      ctx.fillRect(x + k * w * 0.7, y + h - 2, w * 0.3, 2);
      wake = 0;
      this.zone({
        id,
        x,
        y,
        w,
        h,
        cursor: leader ? 'pointer' : 'default',
        click: () => {
          if (leader) void this.run('cancel');
        },
      });
      return wake;
    }
    const enabled = leader && !tooBig && v.banSeconds <= 0;
    const hold = this.holdAt ? clamp((now - this.holdAt) / HOLD_MS) : 0;
    if (this.holdAt) wake = 0;
    ctx.save();
    if (enabled) {
      const fill = ctx.createLinearGradient(x, y, x + w, y + h);
      fill.addColorStop(0, hovered ? '#FF3548' : '#E6192E');
      fill.addColorStop(0.55, hovered ? '#C41024' : '#A30D20');
      fill.addColorStop(1, '#780B18');
      ctx.fillStyle = fill;
    } else ctx.fillStyle = C.surface;
    ctx.fillRect(x, y, w, h);
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    if (enabled) this.stripes({ x, y, w, h }, 'rgba(45, 0, 8, 0.38)', 26, 30);
    if (hold > 0) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.fillRect(x, y, w * hold, h);
    }
    const ink = enabled ? C.ink : C.muted;
    const title = !leader ? 'WAITING' : tooBig ? 'PARTY TOO BIG' : this.holdAt ? 'HOLD...' : 'START MATCH';
    const sub = !leader ? 'PARTY LEADER STARTS THE QUEUE' : `HOLD TO QUEUE   ${modeLabel.toUpperCase()}`;
    const tw = this.width(F.play, title, 6);
    const gx = x + w / 2 - (tw + 46) / 2;
    icon(ctx, 'gamepad', gx, y + h / 2 - 23, 32, ink, 2.4);
    this.text(title, gx + 46, y + h / 2 - 7, { font: F.play, color: ink, spacing: 6, max: w - 80 });
    this.text(sub, x + w / 2, y + h / 2 + 22, {
      font: F.small,
      color: enabled ? 'rgba(245, 245, 245, 0.72)' : C.faint,
      spacing: 2.4,
      align: 'center',
    });
    ctx.restore();
    if (enabled) {
      ctx.strokeStyle = C.goldHi;
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    }
    this.zone({
      id,
      x,
      y,
      w,
      h,
      cursor: enabled ? 'pointer' : 'not-allowed',
      press: () => {
        if (enabled) this.startHold();
      },
    });
    return wake;
  }

  private drawFame(S: Rect, v: View) {
    const ctx = this.ctx;
    const p = v.profile;
    const L = S.x + PAD;
    const W = S.w - PAD * 2;
    const head = S.y + HEAD_H;
    const bottomY = S.y + S.h - FOOT_H;
    const info = BOARDS.find((b) => b.key === this.fameTab) ?? BOARDS[0];
    const listed = this.boards[info.key];
    const board = Array.isArray(listed) ? listed : info.key === 'rating' ? this.board : [];
    const selfName = v.party.members.find((m) => m.self)?.name;
    const myIndex = selfName ? board.findIndex((r) => r.name === selfName) : -1;

    this.kicker('SEASON STANDINGS', L, head + 34);
    this.text('LEADERBOARD', L, head + 98, { font: F.title, color: C.text, spacing: 0.5 });
    this.rich(
      [{ text: 'The best players of the season on every board', font: F.cardSub, color: C.muted }],
      L,
      head + 134,
      300,
      22,
    );

    const base = head + 296;
    const center = S.x + S.w / 2;
    const glow = ctx.createRadialGradient(center, base - 120, 0, center, base - 120, 380);
    glow.addColorStop(0, 'rgba(230, 25, 46, 0.10)');
    glow.addColorStop(1, 'rgba(230, 25, 46, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(center - 380, head, 760, base - head);
    const fade = ctx.createLinearGradient(center - 420, 0, center + 420, 0);
    fade.addColorStop(0, 'rgba(255, 255, 255, 0)');
    fade.addColorStop(0.5, C.line2);
    fade.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = fade;
    ctx.fillRect(center - 420, base, 840, 1);
    [1, 0, 2].forEach((i, slot) => {
      const row = board[i];
      const tier = row ? this.tierOf(row.rating) : FALLBACK;
      const color = row ? safeColor(tier.color, FALLBACK.color) : '#4a4a4f';
      const first = i === 0;
      const cx = center + (slot - 1) * 236;
      const pw = 214;
      const ph = first ? 104 : i === 1 ? 76 : 58;
      const pt = base - ph;
      const g = ctx.createLinearGradient(0, pt, 0, base);
      g.addColorStop(0, alpha(color, row ? 0.22 : 0.08));
      g.addColorStop(1, alpha(color, 0.02));
      ctx.fillStyle = g;
      ctx.fillRect(cx - pw / 2, pt, pw, ph);
      ctx.fillStyle = color;
      ctx.fillRect(cx - pw / 2, pt, pw, 3);
      this.text(ROMAN[i], cx, pt + ph / 2 + 6, {
        font: first ? F.big : F.stat,
        color: alpha(color, row ? 0.55 : 0.25),
        align: 'center',
      });
      const r = first ? 54 : 44;
      const mcy = pt - 70 - r;
      ctx.fillStyle = 'rgba(11, 11, 11, 0.6)';
      ctx.beginPath();
      ctx.arc(cx, mcy, r * 0.7, 0, Math.PI * 2);
      ctx.fill();
      medal(ctx, color, cx, mcy, r, 0, first ? 54 : 44);
      const podiumFace = row ? this.face(row.avatar) : null;
      if (podiumFace) this.faceDisc(podiumFace, cx, mcy, r * 1.18, tier.name, color);
      else if (row) emblem(ctx, tier.name, color, cx, mcy + 2, first ? 62 : 50);
      else icon(ctx, 'crown', cx - 13, mcy - 13, 26, C.faint, 2);
      this.text(row ? row.name : 'Unclaimed', cx, pt - 40, {
        font: first ? F.d26 : F.d22,
        color: row ? C.text : C.faint,
        align: 'center',
        max: pw - 10,
        rtl: row ? isRtl(row.name) : false,
      });
      this.text(row ? `${boardValue(row, info.key)} ${info.unit}` : PLACES[i], cx, pt - 15, {
        font: F.small,
        color: row ? (first ? C.gold : color) : C.faint,
        spacing: 2,
        align: 'center',
        max: pw - 10,
      });
    });

    const SW = 300;
    const sx = L + W - SW;
    const sy = head + 30;
    const sh = base - sy;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.025)';
    ctx.fillRect(sx, sy, SW, sh);
    ctx.strokeStyle = C.line2;
    ctx.lineWidth = 1;
    ctx.strokeRect(sx + 0.5, sy + 0.5, SW - 1, sh - 1);
    ctx.fillStyle = C.gold;
    ctx.fillRect(sx, sy, 3, sh);
    this.label('YOUR STANDING', sx + 22, sy + 28, C.gold);
    this.text(`ON ${info.label.toUpperCase()}`, sx + SW - 20, sy + 28, {
      font: F.label,
      color: C.faint,
      spacing: 2.6,
      align: 'right',
    });
    this.text(myIndex >= 0 ? `#${myIndex + 1}` : 'UNRANKED', sx + 22, sy + 82, {
      font: myIndex >= 0 ? F.big : F.stat,
      color: C.text,
      spacing: 0.5,
    });
    const games = p.wins + p.losses + p.draws;
    const winRate = games > 0 ? Math.round((p.wins / games) * 100) : 0;
    const kd = p.deaths > 0 ? (p.kills / p.deaths).toFixed(2) : p.kills.toFixed(2);
    const stats: [string, string][] = [
      ['Rating', String(p.rating)],
      ['Win rate', `${winRate}%`],
      ['K / D', kd],
    ];
    const cw = (SW - 44) / 3;
    stats.forEach(([lab, val], i) => {
      const x = sx + 22 + i * cw;
      if (i > 0) {
        ctx.fillStyle = C.line2;
        ctx.fillRect(x - 10, sy + 104, 1, 40);
      }
      this.label(lab, x, sy + 114);
      this.text(val, x, sy + 138, { font: F.d22, color: i === 0 ? C.gold : C.text, spacing: 0.5 });
    });
    const myId = 'fame:me';
    const myOn = this.isHover(myId);
    const my = { x: sx + 22, y: sy + sh - 20 - 40, w: SW - 44, h: 40 };
    ctx.fillStyle = myOn ? C.goldHi : C.gold;
    ctx.fillRect(my.x, my.y, my.w, my.h);
    this.text(this.profileBusy ? 'LOADING' : 'VIEW MY PROFILE', my.x + 18, my.y + my.h / 2 + 1, {
      font: F.button,
      color: C.ink,
      spacing: 2.4,
    });
    icon(ctx, 'chevronRight', my.x + my.w - 32, my.y + 10, 20, C.ink, 2);
    this.zone({
      id: myId,
      ...my,
      cursor: 'pointer',
      click: () => {
        void this.openProfile();
      },
    });

    let bx = L;
    const by = base + 24;
    BOARDS.forEach((b) => {
      const id = `fame:tab:${b.key}`;
      const on = b.key === info.key;
      const hovered = this.isHover(id);
      const text = b.label.toUpperCase();
      const bw = this.width(F.chip, text, 1.6) + 36;
      ctx.fillStyle = on ? C.goldSoft : hovered ? C.tileHover : C.tile;
      ctx.fillRect(bx, by, bw, 36);
      ctx.strokeStyle = on ? C.goldLine : C.line2;
      ctx.lineWidth = 1;
      ctx.strokeRect(bx + 0.5, by + 0.5, bw - 1, 35);
      if (on) {
        ctx.fillStyle = C.gold;
        ctx.fillRect(bx, by + 33, bw, 3);
      }
      this.text(text, bx + bw / 2, by + 19, {
        font: F.chip,
        color: on ? C.text : hovered ? C.text : C.muted,
        spacing: 1.6,
        align: 'center',
      });
      this.zone({
        id,
        x: bx,
        y: by,
        w: bw,
        h: 36,
        cursor: 'pointer',
        click: () => {
          if (this.fameTab !== b.key) {
            playSound('select');
            this.fameTab = b.key;
            this.boardScroll = 0;
          }
        },
      });
      bx += bw + 8;
    });
    this.text(`${board.length} PLAYERS`, L + W, by + 19, {
      font: F.label,
      color: C.faint,
      spacing: 2.6,
      align: 'right',
    });

    const X0 = L;
    const RW = W;
    const lt = by + 36;
    const cols = { num: X0 + 14, name: X0 + 72, rank: X0 + RW * 0.45, record: X0 + RW * 0.68, rating: X0 + RW - 14 };
    const hy = lt + 30;
    this.label('#', cols.num, hy);
    this.label('Player', cols.name, hy);
    this.label('Rank', cols.rank, hy);
    this.label(info.note, cols.record, hy);
    this.label(info.column, cols.rating, hy, C.faint, 'right');
    const listY = lt + 46;
    const listH = bottomY - 20 - listY;
    const tw = RW;
    const LX = X0;
    const max = Math.max(0, board.length * BOARD_ROW - listH);
    this.boardScroll = clamp(this.boardScroll, 0, max);
    if (board.length === 0) {
      icon(ctx, 'crown', LX + tw / 2 - 90, listY + 40, 20, C.faint, 2);
      this.text(
        info.key === 'rating' ? 'No ranked matches yet' : 'Nobody on this board yet',
        LX + tw / 2 - 62,
        listY + 50,
        { font: F.row, color: C.muted },
      );
      return;
    }
    ctx.save();
    ctx.beginPath();
    ctx.rect(LX, listY, tw, listH);
    ctx.clip();
    board.forEach((row, i) => {
      const ry = listY + i * BOARD_ROW - this.boardScroll;
      if (ry + BOARD_ROW < listY || ry > listY + listH) return;
      const tier = this.tierOf(row.rating);
      const color = safeColor(tier.color, FALLBACK.color);
      const top3 = i < 3;
      const rowId = `board:${row.id}`;
      const hovered = this.isHover(rowId);
      if (ry >= listY - 1 && ry + BOARD_ROW <= listY + listH + 1)
        this.zone({
          id: rowId,
          x: LX,
          y: ry,
          w: tw,
          h: BOARD_ROW - 4,
          cursor: 'pointer',
          click: () => {
            void this.openProfile(row.id);
          },
        });
      ctx.fillStyle = i === myIndex ? C.goldSoft : hovered ? C.tileHover : i % 2 === 0 ? C.tile : 'transparent';
      ctx.fillRect(LX, ry, tw, BOARD_ROW - 4);
      if (top3) {
        ctx.fillStyle = C.gold;
        ctx.fillRect(LX, ry, 2, BOARD_ROW - 4);
      }
      const cy = ry + (BOARD_ROW - 4) / 2;
      this.text(String(i + 1).padStart(2, '0'), cols.num, cy + 1, { font: F.d18, color: top3 ? C.gold : C.faint });
      const rowFace = this.face(row.avatar);
      if (rowFace) this.faceFill(rowFace, cols.name + 15, cy, 15);
      this.text(row.name, cols.name + (rowFace ? 42 : 0), cy, {
        font: F.row,
        color: C.text,
        max: cols.rank - cols.name - (rowFace ? 60 : 20),
      });
      emblem(ctx, tier.name, color, cols.rank + 13, cy, 28);
      this.text(tier.name.toUpperCase(), cols.rank + 36, cy + 1, { font: F.d18, color, spacing: 0.8 });
      this.text(boardNote(row, info.key), cols.record, cy + 1, { font: F.sub, color: C.muted, spacing: 1 });
      this.text(boardValue(row, info.key), cols.rating - (hovered ? 26 : 0), cy + 1, {
        font: F.d20,
        color: C.text,
        align: 'right',
        spacing: 0.5,
      });
      if (hovered) icon(ctx, 'chevronRight', cols.rating - 14, cy - 8, 16, C.gold, 2);
    });
    ctx.restore();
    if (max > 0) {
      const thumb = Math.max(30, listH * (listH / (board.length * BOARD_ROW)));
      ctx.fillStyle = C.line2;
      ctx.fillRect(LX + tw + 8, listY, 2, listH);
      ctx.fillStyle = C.gold;
      ctx.fillRect(LX + tw + 8, listY + (listH - thumb) * (this.boardScroll / max), 2, thumb);
    }
    this.zone({
      id: 'board:list',
      x: LX,
      y: listY,
      w: tw,
      h: listH,
      wheel: (dy) => {
        this.boardScroll = clamp(this.boardScroll + dy, 0, max);
      },
    });
  }

  private async openProfile(id?: number) {
    if (this.profileBusy) return;
    this.profileBusy = true;
    this.invalidate();
    const response = await this.run<PlayerProfile>('profile', id ? { id } : {});
    this.profileBusy = false;
    if (this.disposed) return;
    if (!response?.data) {
      this.invalidate();
      return;
    }
    this.player = response.data;
    this.profileScroll = 0;
    this.profileExpand = null;
    this.profileTab = 'history';
    if (this.page !== 'profile') {
      this.profileBack = this.page;
      this.go('profile');
    } else {
      playSound('select');
      this.pageAt = Date.now();
    }
    this.invalidate();
  }

  private modeLabel(key: string) {
    const mode = this.view?.modes.find((m) => m.key === key);
    return (mode ? (mode.tag ? `${mode.tag} ${mode.label}` : mode.label) : key).toUpperCase();
  }

  private drawProfile(S: Rect, now: number) {
    const pr = this.player;
    if (!pr) return Infinity;
    const ctx = this.ctx;
    const L = S.x + PAD;
    const W = S.w - PAD * 2;
    const top = S.y + HEAD_H + 20;
    const bottom = S.y + S.h - FOOT_H - 20;
    const wake = this.profileHero(pr, { x: L, y: top, w: W, h: 150 }, now);
    const fade = ctx.createLinearGradient(L, 0, L + W, 0);
    fade.addColorStop(0, C.line2);
    fade.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = fade;
    ctx.fillRect(L, top + 158, W, 1);
    this.profileTiles(pr, L, top + 178, W);

    const tabY = top + 270;
    const tabs: { key: 'history' | 'highlights' | 'rivals' | 'modes'; label: string }[] = [
      { key: 'history', label: 'Match history' },
      { key: 'highlights', label: 'Highlights' },
      { key: 'rivals', label: 'Rivals' },
      { key: 'modes', label: 'Modes & arenas' },
    ];
    let tx = L;
    tabs.forEach((t) => {
      const id = `profile:tab:${t.key}`;
      const on = this.profileTab === t.key;
      const hovered = this.isHover(id);
      const text = t.label.toUpperCase();
      const tw = this.width(F.chip, text, 1.6) + 36;
      ctx.fillStyle = on ? C.goldSoft : hovered ? C.tileHover : C.tile;
      ctx.fillRect(tx, tabY, tw, 36);
      ctx.strokeStyle = on ? C.goldLine : C.line2;
      ctx.lineWidth = 1;
      ctx.strokeRect(tx + 0.5, tabY + 0.5, tw - 1, 35);
      if (on) {
        ctx.fillStyle = C.gold;
        ctx.fillRect(tx, tabY + 33, tw, 3);
      }
      this.text(text, tx + tw / 2, tabY + 19, {
        font: F.chip,
        color: on || hovered ? C.text : C.muted,
        spacing: 1.6,
        align: 'center',
      });
      this.zone({
        id,
        x: tx,
        y: tabY,
        w: tw,
        h: 36,
        cursor: 'pointer',
        click: () => {
          if (this.profileTab !== t.key) {
            playSound('select');
            this.profileTab = t.key;
          }
        },
      });
      tx += tw + 8;
    });
    this.profileForm(pr, L + W, tabY + 18);

    const body: Rect = { x: L, y: tabY + 56, w: W, h: bottom - tabY - 56 };
    if (this.profileTab === 'history') this.profileHistory(pr, body);
    else if (this.profileTab === 'highlights') this.profileHighlights(pr, body);
    else if (this.profileTab === 'rivals') this.profileRivals(pr, body);
    else this.profileModes(pr, body);
    return wake;
  }

  private profileForm(pr: PlayerProfile, right: number, cy: number) {
    const ctx = this.ctx;
    const form = pr.form;
    const recent = Array.isArray(pr.recent) ? pr.recent : [];
    if (!form || form.games <= 0) return;
    const kd = form.deaths > 0 ? form.kills / form.deaths : form.kills;
    const delta = `${form.delta > 0 ? '+' : ''}${form.delta} PTS`;
    let cx = right;
    cx -=
      this.text(delta, cx, cy, {
        font: F.d18,
        color: form.delta >= 0 ? C.gain : C.loss,
        align: 'right',
        spacing: 0.5,
      }) + 10;
    cx -= this.label(`Last ${form.games}`, cx, cy, C.faint, 'right') + 26;
    cx -= this.text(kd.toFixed(2), cx, cy, { font: F.d18, color: C.text, align: 'right', spacing: 0.5 }) + 10;
    cx -= this.label('K / D', cx, cy, C.faint, 'right') + 26;
    recent
      .slice(0, 10)
      .reverse()
      .forEach((m, i, list) => {
        const bx = cx - (list.length - i) * 22;
        ctx.fillStyle = m.outcome === 'W' ? C.gain : m.outcome === 'L' ? C.loss : C.faint;
        ctx.fillRect(bx, cy - 9, 16, 18);
        this.text(m.outcome, bx + 8, cy + 1, { font: F.small, color: C.ink, align: 'center' });
      });
  }

  private profileHero(pr: PlayerProfile, r: Rect, now: number) {
    const ctx = this.ctx;
    const color = safeColor(pr.color, FALLBACK.color);
    this.iconButton('profile:back', 'chevronLeft', r.x, r.y + 4, 36, () => this.go(this.profileBack));

    const ax = r.x + 120;
    const ay = r.y + r.h / 2;
    const halo = ctx.createRadialGradient(ax, ay, 0, ax, ay, 140);
    halo.addColorStop(0, alpha(color, 0.2));
    halo.addColorStop(1, alpha(color, 0));
    ctx.fillStyle = halo;
    ctx.fillRect(ax - 140, ay - 140, 280, 280);
    ctx.fillStyle = mix(color, 16, 0.72);
    ctx.beginPath();
    ctx.arc(ax, ay, 60, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = alpha(color, 0.9);
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(ax, ay, 69, 0, Math.PI * 2);
    ctx.strokeStyle = alpha(color, 0.25);
    ctx.lineWidth = 1;
    ctx.stroke();
    const profileFace = this.face(pr.avatar);
    if (profileFace) this.faceFill(profileFace, ax, ay, 58);
    else this.text((Array.from(pr.name)[0] ?? '?').toUpperCase(), ax, ay + 2, { font: F.big, color, align: 'center' });
    ctx.fillStyle = '#121212';
    ctx.beginPath();
    ctx.arc(ax + 46, ay + 44, 24, 0, Math.PI * 2);
    ctx.fill();
    emblem(ctx, pr.tier, color, ax + 46, ay + 44, 38);

    const nx = r.x + 220;
    this.kicker('PLAYER PROFILE', nx, r.y + 22);
    this.text(pr.name, nx, r.y + 72, { font: F.title, color: C.text, max: 560, rtl: isRtl(pr.name), align: 'left' });
    let tx = nx;
    const sep = () => {
      ctx.fillStyle = C.line2;
      ctx.fillRect(tx + 12, r.y + 106, 1, 16);
      tx += 25;
    };
    tx += this.text(pr.tier.toUpperCase(), tx, r.y + 115, { font: F.chipName, color, spacing: 2.4 });
    sep();
    tx += this.text(pr.position ? `#${pr.position} GLOBAL` : 'UNRANKED', tx, r.y + 115, {
      font: F.chipName,
      color: pr.position && pr.position <= 3 ? C.gold : C.soft,
      spacing: 2.4,
    });
    sep();
    this.text(`${pr.matches} MATCHES`, tx, r.y + 115, { font: F.chipName, color: C.muted, spacing: 2.4 });

    const span = pr.nextMin !== undefined && pr.nextMin !== null ? Math.max(1, pr.nextMin - pr.tierMin) : 0;
    const part = span > 0 ? clamp((pr.rating - pr.tierMin) / span) : 1;
    const grow = tween(0, part, this.pageAt + 150, 900, now);
    this.bar(nx, r.y + 140, 420, 5, grow.value, color, 'rgba(255, 255, 255, 0.08)');
    const nextText =
      pr.nextTier && pr.nextMin !== undefined
        ? `${Math.max(0, pr.nextMin - pr.rating)} PTS TO ${pr.nextTier.toUpperCase()}`
        : 'TOP TIER REACHED';
    this.text(nextText, nx + 432, r.y + 143, { font: F.small, color: C.faint, spacing: 2 });

    const gw = 360;
    const gx = r.x + r.w - gw - 30;
    const rx = gx - 220;
    ctx.fillStyle = C.line2;
    ctx.fillRect(gx - 34, r.y + 20, 1, r.h - 40);
    this.label('Rating', rx, r.y + 34);
    this.text(
      String(Math.round(tween(Math.max(0, pr.rating - 150), pr.rating, this.pageAt + 100, 900, now).value)),
      rx,
      r.y + 96,
      { font: F.hero, color: C.gold, spacing: 0.5 },
    );
    this.text(`PEAK ${pr.peak}`, rx, r.y + 130, { font: F.sub, color: C.muted, spacing: 2 });

    this.label('Rating trend', gx, r.y + 34);
    const trend = Array.isArray(pr.trend) ? pr.trend : [];
    const gy = r.y + 52;
    const gh = 82;
    if (trend.length < 2) {
      this.text('PLAY MORE MATCHES', gx, gy + gh / 2, { font: F.small, color: C.faint, spacing: 2.4 });
    } else {
      const lo = Math.min(...trend);
      const hi = Math.max(...trend);
      const range = Math.max(1, hi - lo);
      const step = gw / (trend.length - 1);
      const k = grow.value / Math.max(part, 0.0001);
      const reveal = clamp(Number.isFinite(k) ? k : 1);
      const pts = trend.map((value, i) => ({ x: gx + i * step, y: gy + gh - ((value - lo) / range) * gh }));
      ctx.save();
      ctx.beginPath();
      ctx.rect(gx - 6, gy - 8, gw * reveal + 12, gh + 16);
      ctx.clip();
      ctx.beginPath();
      ctx.moveTo(pts[0].x, gy + gh);
      pts.forEach((pt) => ctx.lineTo(pt.x, pt.y));
      ctx.lineTo(pts[pts.length - 1].x, gy + gh);
      ctx.closePath();
      const fill = ctx.createLinearGradient(0, gy, 0, gy + gh);
      fill.addColorStop(0, 'rgba(230, 25, 46, 0.18)');
      fill.addColorStop(1, 'rgba(230, 25, 46, 0)');
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.beginPath();
      pts.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
      ctx.strokeStyle = C.gold;
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';
      ctx.stroke();
      const last = pts[pts.length - 1];
      ctx.fillStyle = C.gold;
      ctx.beginPath();
      ctx.arc(last.x, last.y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      this.text(String(hi), gx + gw + 8, gy, { font: F.small, color: C.faint, spacing: 1 });
      this.text(String(lo), gx + gw + 8, gy + gh, { font: F.small, color: C.faint, spacing: 1 });
    }
    return grow.done ? Infinity : 0;
  }

  private profileTiles(pr: PlayerProfile, x: number, y: number, w: number) {
    const ctx = this.ctx;
    const games = pr.wins + pr.losses + pr.draws;
    const winRate = games > 0 ? Math.round((pr.wins / games) * 100) : 0;
    const kd = pr.deaths > 0 ? pr.kills / pr.deaths : pr.kills;
    const tiles: [string, string, string][] = [
      ['Matches', String(pr.matches), C.text],
      ['Wins', String(pr.wins), C.gain],
      ['Losses', String(pr.losses), C.loss],
      ['Draws', String(pr.draws), C.soft],
      ['Win rate', `${winRate}%`, C.text],
      ['Kills', String(pr.kills), C.text],
      ['Deaths', String(pr.deaths), C.text],
      ['K / D', kd.toFixed(2), C.gold],
    ];
    const tw = w / tiles.length;
    tiles.forEach(([lab, val, color], i) => {
      const tx = x + i * tw;
      if (i > 0) {
        ctx.fillStyle = C.line2;
        ctx.fillRect(tx, y + 6, 1, 56);
      }
      const px = tx + (i === 0 ? 0 : 24);
      this.label(lab, px, y + 18);
      this.text(val, px, y + 54, { font: F.stat, color, spacing: 0.5, max: tw - 34 });
      if (lab === 'Win rate') this.bar(px, y + 70, tw - 48, 3, winRate / 100, C.gold, 'rgba(255, 255, 255, 0.08)');
    });
  }

  private profileHistory(pr: PlayerProfile, r: Rect) {
    const ctx = this.ctx;
    const recent = Array.isArray(pr.recent) ? pr.recent : [];
    const listY = r.y;
    const listH = r.h;
    const lx = r.x;
    const lw = r.w;
    if (recent.length === 0) {
      icon(ctx, 'clock', r.x + r.w / 2 - 12, listY + listH / 2 - 40, 24, C.faint, 2);
      this.text('No ranked matches yet', r.x + r.w / 2, listY + listH / 2, {
        font: F.row,
        color: C.muted,
        align: 'center',
      });
      return;
    }
    const ROW = 62;
    const heights = recent.map((m) => ROW + (this.profileExpand === m.id ? this.rosterHeight(m) : 0));
    const content = heights.reduce((a, b) => a + b + 8, 0) - 8;
    const max = Math.max(0, content - listH);
    this.profileScroll = clamp(this.profileScroll, 0, max);
    this.zone({
      id: 'profile:wheel',
      x: lx,
      y: listY,
      w: lw,
      h: listH,
      wheel: (dy) => {
        this.profileScroll = clamp(this.profileScroll + dy, 0, max);
      },
    });
    ctx.save();
    ctx.beginPath();
    ctx.rect(lx - 2, listY - 2, lw + 4, listH + 4);
    ctx.clip();
    let y = listY - this.profileScroll;
    recent.forEach((m, i) => {
      const h = heights[i];
      if (y + h >= listY && y <= listY + listH)
        this.matchRow(
          pr,
          m,
          { x: lx, y, w: lw - (max > 0 ? 14 : 0), h },
          y >= listY - 1 && y + ROW <= listY + listH + 1,
        );
      y += h + 8;
    });
    ctx.restore();
    if (max > 0) {
      const thumb = Math.max(30, listH * (listH / content));
      ctx.fillStyle = C.line2;
      ctx.fillRect(lx + lw - 4, listY, 3, listH);
      ctx.fillStyle = C.gold;
      ctx.fillRect(lx + lw - 4, listY + (listH - thumb) * (this.profileScroll / max), 3, thumb);
    }
  }

  private rosterHeight(m: ProfileMatch) {
    const allies = (Array.isArray(m.allies) ? m.allies.length : 0) + 1;
    const enemies = Array.isArray(m.enemies) ? m.enemies.length : 0;
    return 44 + Math.max(allies, enemies, 1) * 30 + 8;
  }

  private matchRow(pr: PlayerProfile, m: ProfileMatch, r: Rect, interactive: boolean) {
    const ctx = this.ctx;
    const id = `match:${m.id}`;
    const open = this.profileExpand === m.id;
    const hovered = this.isHover(id);
    const tone = m.outcome === 'W' ? C.gain : m.outcome === 'L' ? C.loss : C.muted;
    ctx.fillStyle = open ? '#1a1a1a' : hovered ? '#191919' : '#151515';
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.strokeStyle = open ? alpha(tone, 0.45) : hovered ? 'rgba(236, 236, 236, 0.2)' : C.line2;
    ctx.lineWidth = 1;
    ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
    ctx.fillStyle = tone;
    ctx.fillRect(r.x + 8, r.y + 12, 4, 38);
    if (interactive)
      this.zone({
        id,
        x: r.x,
        y: r.y,
        w: r.w,
        h: 62,
        cursor: 'pointer',
        click: () => {
          playSound('select');
          this.profileExpand = open ? null : m.id;
        },
      });

    const cy = r.y + 31;
    const title = m.left ? 'ABANDONED' : m.outcome === 'W' ? 'VICTORY' : m.outcome === 'L' ? 'DEFEAT' : 'DRAW';
    this.text(title, r.x + 26, cy - 9, { font: F.d20, color: tone, spacing: 1 });
    this.text(`${this.modeLabel(m.mode)}   ${m.arena.toUpperCase()}`, r.x + 26, cy + 14, {
      font: F.small,
      color: C.faint,
      spacing: 2,
      max: 170,
    });

    this.text(`${m.score} : ${m.against}`, r.x + r.w * 0.26, cy - 6, {
      font: F.d22,
      color: C.text,
      align: 'center',
      spacing: 1,
    });
    this.text('SCORE', r.x + r.w * 0.26, cy + 16, { font: F.small, color: C.faint, spacing: 2, align: 'center' });

    this.text(`${m.kills} / ${m.deaths}`, r.x + r.w * 0.38, cy - 6, {
      font: F.tileSmall,
      color: C.text,
      align: 'center',
    });
    this.text('K / D', r.x + r.w * 0.38, cy + 16, { font: F.small, color: C.faint, spacing: 2, align: 'center' });

    const enemies = Array.isArray(m.enemies) ? m.enemies : [];
    this.label('Against', r.x + r.w * 0.5, cy - 9);
    const names =
      enemies
        .slice(0, 2)
        .map((e) => e.name)
        .join('   ') + (enemies.length > 2 ? `   +${enemies.length - 2}` : '');
    this.text(names || 'Unknown', r.x + r.w * 0.5, cy + 12, { font: F.bodyB, color: C.soft, max: 200 });

    const delta = m.delta === 0 ? 'NO CHANGE' : `${m.delta > 0 ? '+' : ''}${m.delta} PTS`;
    this.text(delta, r.x + r.w - 150, cy - 6, {
      font: F.d18,
      color: m.delta > 0 ? C.gain : m.delta < 0 ? C.loss : C.faint,
      align: 'right',
      spacing: 0.5,
    });
    this.text(`${m.rating} PTS`, r.x + r.w - 150, cy + 16, {
      font: F.small,
      color: C.faint,
      spacing: 2,
      align: 'right',
    });
    this.text(agoText(pr.now - m.at), r.x + r.w - 46, cy + 1, {
      font: F.small,
      color: C.muted,
      spacing: 2,
      align: 'right',
    });
    icon(ctx, open ? 'chevronDown' : 'chevronRight', r.x + r.w - 36, cy - 8, 16, hovered || open ? C.text : C.faint, 2);

    if (!open) return;
    const by = r.y + 62;
    ctx.fillStyle = C.line;
    ctx.fillRect(r.x + 16, by, r.w - 32, 1);
    const colW = (r.w - 48) / 2;
    const me: ProfileMate = { id: pr.id, name: pr.name, team: 'A', kills: m.kills, deaths: m.deaths, tier: pr.tier };
    const allies = [me, ...(Array.isArray(m.allies) ? m.allies : [])];
    const sides: [string, ProfileMate[], string][] = [
      ['Your team', allies, C.gold],
      ['Enemy team', enemies, C.loss],
    ];
    sides.forEach(([head, list, color], side) => {
      const cx = r.x + 16 + side * (colW + 16);
      this.label(head, cx + 8, by + 24, color);
      this.label('K', cx + colW - 70, by + 24, C.faint, 'right');
      this.label('D', cx + colW - 20, by + 24, C.faint, 'right');
      list.forEach((p, i) => {
        const ry = by + 44 + i * 30;
        const rowId = `mate:${m.id}:${side}:${i}`;
        const self = p.id === pr.id;
        const on = !self && this.isHover(rowId);
        ctx.fillStyle = on ? C.tileHover : i % 2 === 0 ? C.tile : 'transparent';
        ctx.fillRect(cx, ry - 13, colW, 26);
        const tc = this.colorOf(p.tier);
        emblem(ctx, p.tier, tc, cx + 20, ry, 20);
        this.text(p.name, cx + 38, ry + 1, {
          font: F.row,
          color: self ? C.gold : on ? C.text : C.soft,
          max: colW - 150,
          rtl: isRtl(p.name),
        });
        this.text(String(p.kills), cx + colW - 70, ry + 1, { font: F.pctB, color: C.text, align: 'right' });
        this.text(String(p.deaths), cx + colW - 20, ry + 1, { font: F.pct, color: C.muted, align: 'right' });
        if (!self && interactive)
          this.zone({
            id: rowId,
            x: cx,
            y: ry - 13,
            w: colW,
            h: 26,
            cursor: 'pointer',
            click: () => {
              void this.openProfile(p.id);
            },
          });
      });
    });
  }

  private profileHighlights(pr: PlayerProfile, r: Rect) {
    const ctx = this.ctx;
    const arenas = Array.isArray(pr.arenas) ? pr.arenas : [];
    const streakText = pr.streak > 0 && pr.streakKind ? `${pr.streak}${pr.streakKind}` : '0';
    const items: [string, string, string, IconName][] = [
      ['Best streak', `${pr.bestStreak}W`, C.gold, 'trophy'],
      ['Current streak', streakText, pr.streakKind === 'W' ? C.gain : pr.streakKind === 'L' ? C.loss : C.text, 'bars'],
      ['Most kills in a match', String(pr.bestKills), C.text, 'target'],
      ['Peak rating', String(pr.peak), C.text, 'crown'],
      ['Top arena', arenas[0] ? arenas[0].name.toUpperCase() : 'NONE', C.text, 'users'],
      ['Left early', String(pr.leftEarly), pr.leftEarly > 0 ? C.loss : C.text, 'clock'],
    ];
    const gap = 14;
    const tw = (r.w - gap * 2) / 3;
    const th = Math.min(130, (r.h - gap) / 2);
    items.forEach(([lab, val, color, glyph], i) => {
      const tx = r.x + (i % 3) * (tw + gap);
      const ty = r.y + Math.floor(i / 3) * (th + gap);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.025)';
      ctx.fillRect(tx, ty, tw, th);
      ctx.strokeStyle = C.line2;
      ctx.lineWidth = 1;
      ctx.strokeRect(tx + 0.5, ty + 0.5, tw - 1, th - 1);
      ctx.fillStyle = i === 0 ? C.gold : C.line2;
      ctx.fillRect(tx, ty, 3, th);
      icon(ctx, glyph, tx + tw - 44, ty + 20, 22, i === 0 ? C.gold : C.faint, 2);
      this.label(lab, tx + 24, ty + 32);
      this.text(val, tx + 24, ty + th - 30, { font: F.big, color, spacing: 0.5, max: tw - 48 });
    });
  }

  private profileRivals(pr: PlayerProfile, r: Rect) {
    const ctx = this.ctx;
    const gap = 14;
    const half = (r.w - gap) / 2;
    const sides: [string, string, ProfileRival[], string, IconName][] = [
      ['Most killed', 'Your victims', Array.isArray(pr.victims) ? pr.victims : [], C.gain, 'target'],
      ['Nemesis', 'Killed you most', Array.isArray(pr.nemeses) ? pr.nemeses : [], C.loss, 'skull'],
    ];
    sides.forEach(([head, sub, list, color, glyph], side) => {
      const bx = r.x + side * (half + gap);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.025)';
      ctx.fillRect(bx, r.y, half, r.h);
      ctx.strokeStyle = C.line2;
      ctx.lineWidth = 1;
      ctx.strokeRect(bx + 0.5, r.y + 0.5, half - 1, r.h - 1);
      ctx.fillStyle = color;
      ctx.fillRect(bx, r.y, 3, r.h);
      const x = bx + 24;
      const w = half - 48;
      icon(ctx, glyph, x, r.y + 20, 20, color, 2);
      this.text(head.toUpperCase(), x + 30, r.y + 31, { font: F.chip, color: C.text, spacing: 2 });
      this.text(sub.toUpperCase(), x + w, r.y + 31, { font: F.label, color: C.faint, spacing: 2.6, align: 'right' });
      if (list.length === 0) {
        this.text('No data yet', x, r.y + 84, { font: F.row, color: C.faint });
        return;
      }
      const rowH = 42;
      list.slice(0, Math.max(1, Math.floor((r.h - 70) / rowH))).forEach((rival, i) => {
        const ry = r.y + 62 + i * rowH;
        const id = `rival:${side}:${rival.id}`;
        const on = this.isHover(id);
        ctx.fillStyle = on ? C.tileHover : i % 2 === 0 ? C.tile : 'transparent';
        ctx.fillRect(x - 10, ry, w + 20, rowH - 4);
        const cy = ry + (rowH - 4) / 2;
        this.text(String(i + 1).padStart(2, '0'), x, cy + 1, { font: F.d18, color: i === 0 ? color : C.faint });
        this.text(rival.name, x + 44, cy + 1, {
          font: F.row,
          color: on ? C.text : C.soft,
          max: w - 140,
          rtl: isRtl(rival.name),
        });
        this.text(`${rival.kills} KILLS`, x + w, cy + 1, {
          font: F.pctB,
          color: i === 0 ? color : C.muted,
          align: 'right',
        });
        if (rival.id !== pr.id)
          this.zone({
            id,
            x: x - 10,
            y: ry,
            w: w + 20,
            h: rowH - 4,
            cursor: 'pointer',
            click: () => {
              void this.openProfile(rival.id);
            },
          });
      });
    });
  }

  private profileModes(pr: PlayerProfile, r: Rect) {
    const ctx = this.ctx;
    const gap = 14;
    const half = (r.w - gap) / 2;
    const panel = (x: number, title: string) => {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.025)';
      ctx.fillRect(x, r.y, half, r.h);
      ctx.strokeStyle = C.line2;
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, r.y + 0.5, half - 1, r.h - 1);
      ctx.fillStyle = C.gold;
      ctx.fillRect(x, r.y, 3, r.h);
      this.text(title, x + 24, r.y + 31, { font: F.chip, color: C.text, spacing: 2 });
    };
    const modes = Array.isArray(pr.modes) ? pr.modes : [];
    const arenas = Array.isArray(pr.arenas) ? pr.arenas : [];
    const rowH = 42;
    const fit = Math.max(1, Math.floor((r.h - 90) / rowH));

    const mx = r.x;
    const mr = mx + half - 24;
    panel(mx, 'MODES');
    this.label('Games', mr - 300, r.y + 64, C.faint, 'right');
    this.label('Win rate', mr - 90, r.y + 64, C.faint, 'right');
    this.label('K / D', mr, r.y + 64, C.faint, 'right');
    modes.slice(0, fit).forEach((m, i) => {
      const y = r.y + 80 + i * rowH;
      const cy = y + (rowH - 4) / 2;
      ctx.fillStyle = i % 2 === 0 ? C.tile : 'transparent';
      ctx.fillRect(mx + 14, y, half - 28, rowH - 4);
      const rate = m.games > 0 ? m.wins / m.games : 0;
      const kd = m.deaths > 0 ? m.kills / m.deaths : m.kills;
      this.text((m.label || m.key).toUpperCase(), mx + 24, cy + 1, {
        font: F.chip,
        color: m.games > 0 ? C.text : C.faint,
        spacing: 1.4,
      });
      this.text(String(m.games), mr - 300, cy + 1, { font: F.pctB, color: C.muted, align: 'right' });
      this.bar(mr - 260, cy - 2, 110, 4, rate, C.gold, 'rgba(255, 255, 255, 0.08)');
      this.text(`${Math.round(rate * 100)}%`, mr - 90, cy + 1, {
        font: F.pctB,
        color: m.games > 0 ? C.gold : C.faint,
        align: 'right',
      });
      this.text(kd.toFixed(2), mr, cy + 1, { font: F.pctB, color: C.soft, align: 'right' });
    });
    if (modes.length === 0) this.text('No data yet', mx + 24, r.y + 100, { font: F.row, color: C.faint });

    const ax = r.x + half + gap;
    const ar = ax + half - 24;
    panel(ax, 'ARENAS');
    this.label('Games', ar - 200, r.y + 64, C.faint, 'right');
    this.label('Win rate', ar, r.y + 64, C.faint, 'right');
    arenas.slice(0, fit).forEach((a, i) => {
      const y = r.y + 80 + i * rowH;
      const cy = y + (rowH - 4) / 2;
      ctx.fillStyle = i % 2 === 0 ? C.tile : 'transparent';
      ctx.fillRect(ax + 14, y, half - 28, rowH - 4);
      const rate = a.games > 0 ? a.wins / a.games : 0;
      this.text(a.name.toUpperCase(), ax + 24, cy + 1, { font: F.chip, color: C.text, spacing: 1.4, max: half - 280 });
      this.text(String(a.games), ar - 200, cy + 1, { font: F.pctB, color: C.muted, align: 'right' });
      this.bar(ar - 170, cy - 2, 100, 4, rate, C.gold, 'rgba(255, 255, 255, 0.08)');
      this.text(`${Math.round(rate * 100)}%`, ar, cy + 1, { font: F.pctB, color: C.gold, align: 'right' });
    });
    if (arenas.length === 0) this.text('No data yet', ax + 24, r.y + 100, { font: F.row, color: C.faint });
  }

  private drawFriends(S: Rect, v: View) {
    const ctx = this.ctx;
    const leader = v.party.leader;
    const L = S.x + PAD;
    const W = S.w - PAD * 2;
    const head = S.y + HEAD_H;
    const bottom = S.y + S.h - FOOT_H - 26;
    const accepted = this.friends.filter((f) => f.status === 'accepted');
    const incoming = this.friends.filter((f) => f.status === 'incoming');
    const outgoing = this.friends.filter((f) => f.status === 'outgoing');
    const online = accepted.filter((f) => f.online);

    this.kicker('SOCIAL', L, head + 34);
    this.text('FRIENDS', L, head + 98, { font: F.title, color: C.text, spacing: 0.5 });
    const sub = `${online.length} online of ${accepted.length} friends`;
    ctx.fillStyle = online.length ? C.online : '#4a4a4f';
    ctx.beginPath();
    ctx.arc(L + 5, head + 132, 4, 0, Math.PI * 2);
    ctx.fill();
    this.text(sub, L + 18, head + 133, { font: F.cardSub, color: C.muted });

    const top = head + 26;
    const fx = L;
    const fw = W;
    const filters: { key: 'all' | 'online' | 'requests'; label: string; n: number }[] = [
      { key: 'all', label: 'ALL', n: this.friends.length },
      { key: 'online', label: 'ONLINE', n: online.length },
      { key: 'requests', label: 'REQUESTS', n: incoming.length + outgoing.length },
    ];
    let tx = fx + fw;
    [...filters].reverse().forEach((item) => {
      const id = `ffilter:${item.key}`;
      const on = this.friendFilter === item.key;
      const hovered = this.isHover(id);
      const lw = this.width(F.button, item.label, 2);
      const nw = this.width(F.button, String(item.n));
      const w = 18 + lw + 10 + nw + 12 + 18;
      tx -= w;
      ctx.fillStyle = on ? C.goldSoft : hovered ? C.tileHover : C.tile;
      ctx.fillRect(tx, top + 54, w, 36);
      ctx.strokeStyle = on ? C.goldLine : C.line2;
      ctx.strokeRect(tx + 0.5, top + 54.5, w - 1, 35);
      this.text(item.label, tx + 18, top + 73, {
        font: F.button,
        color: on ? C.gold : hovered ? C.text : C.muted,
        spacing: 2,
      });
      const bx = tx + 18 + lw + 10;
      ctx.fillStyle = on ? C.gold : 'rgba(255, 255, 255, 0.08)';
      ctx.fillRect(bx - 6, top + 63, nw + 12, 18);
      this.text(String(item.n), bx + nw / 2, top + 73, {
        font: F.button,
        color: on ? C.ink : C.soft,
        align: 'center',
      });
      this.zone({
        id,
        x: tx,
        y: top + 54,
        w,
        h: 36,
        cursor: 'pointer',
        click: () => {
          if (this.friendFilter !== item.key) {
            playSound('select');
            this.friendFilter = item.key;
            this.friendScroll = 0;
          }
        },
      });
      tx -= 8;
    });

    const active = v.modes.find((m) => m.key === (v.search?.mode ?? this.mode));
    const slots = Math.max(active?.size ?? 1, v.party.members.length);
    const sqY = head + 192;
    this.label('YOUR SQUAD', L, sqY, C.gold);
    const count = `${v.party.members.length} / ${slots}`;
    const lw0 = this.width(F.label, 'YOUR SQUAD', 2.6);
    this.text(count, L + lw0 + 14, sqY, { font: F.label, color: C.muted, spacing: 2.6 });
    this.text(leader ? 'You lead this party' : 'The party leader starts the queue', L + W, sqY, {
      font: F.label,
      color: C.faint,
      spacing: 2.6,
      align: 'right',
    });
    const leaveW = v.party.members.length > 1 ? 170 : 0;
    const rowH = 76;
    const seatGap = 12;
    const pw = Math.min(360, (W - leaveW - (leaveW ? seatGap : 0) - seatGap * (slots - 1)) / slots);
    let px = L;
    const my = sqY + 18;
    for (let i = 0; i < slots; i += 1) {
      const member = v.party.members[i];
      const cy = my + rowH / 2;
      if (member) {
        const color = this.colorOf(member.tier);
        ctx.fillStyle = member.self ? 'rgba(230, 25, 46, 0.05)' : '#151515';
        ctx.fillRect(px, my, pw, rowH);
        ctx.strokeStyle = member.self ? C.goldLine : C.line2;
        ctx.strokeRect(px + 0.5, my + 0.5, pw - 1, rowH - 1);
        const as = rowH - 24;
        ctx.fillStyle = mix(color, 16, 0.75);
        ctx.fillRect(px + 14, cy - as / 2, as, as);
        ctx.strokeStyle = alpha(color, 0.7);
        ctx.strokeRect(px + 14.5, cy - as / 2 + 0.5, as - 1, as - 1);
        const squadFace = this.face(member.avatar);
        if (squadFace) ctx.drawImage(squadFace, px + 15, cy - as / 2 + 1, as - 2, as - 2);
        else
          this.text((Array.from(member.name)[0] ?? '?').toUpperCase(), px + 14 + as / 2, cy + 1, {
            font: F.initial,
            color,
            align: 'center',
          });
        const nx = px + 14 + as + 16;
        this.text(member.name, nx, cy - 10, {
          font: F.cardName,
          color: C.text,
          max: pw - (nx - px) - 110,
          rtl: isRtl(member.name) ? true : false,
          align: 'left',
        });
        emblem(ctx, member.tier, color, nx + 8, cy + 14, 18);
        const tw = this.text(member.tier.toUpperCase(), nx + 22, cy + 14, { font: F.small, color, spacing: 2 });
        this.text(`${member.rating} PTS`, nx + 22 + tw + 10, cy + 14, { font: F.small, color: C.faint, spacing: 2 });
        const badge = member.leader ? 'LEADER' : member.self ? 'YOU' : '';
        if (badge) {
          const bw = this.width(F.button, badge, 2) + 26;
          const bx = px + pw - 14 - bw;
          if (member.leader) {
            ctx.fillStyle = C.gold;
            ctx.fillRect(bx, cy - 13, bw, 26);
          } else {
            ctx.strokeStyle = C.goldLine;
            ctx.strokeRect(bx + 0.5, cy - 12.5, bw - 1, 25);
          }
          this.text(badge, bx + bw / 2, cy + 1, {
            font: F.button,
            color: member.leader ? C.ink : C.gold,
            spacing: 2,
            align: 'center',
          });
        }
      } else {
        const id = `slot:party:${i}`;
        const on = this.isHover(id);
        ctx.save();
        ctx.setLineDash([4, 5]);
        ctx.strokeStyle = on ? C.goldLine : C.line2;
        ctx.strokeRect(px + 0.5, my + 0.5, pw - 1, rowH - 1);
        ctx.restore();
        const as = rowH - 24;
        ctx.save();
        ctx.setLineDash([3, 4]);
        ctx.strokeStyle = on ? C.gold : C.line2;
        ctx.strokeRect(px + 14.5, cy - as / 2 + 0.5, as - 1, as - 1);
        ctx.restore();
        icon(ctx, 'plus', px + 14 + as / 2 - 9, cy - 9, 18, on ? C.gold : C.faint, 2);
        this.text('OPEN SLOT', px + 14 + as + 16, cy - 9, { font: F.chip, color: on ? C.text : C.muted, spacing: 1.4 });
        this.text('INVITE AN ONLINE FRIEND', px + 14 + as + 16, cy + 13, { font: F.small, color: C.faint, spacing: 2 });
        this.zone({
          id,
          x: px,
          y: my,
          w: pw,
          h: rowH,
          cursor: 'pointer',
          click: () => {
            if (this.friendFilter !== 'online') {
              playSound('select');
              this.friendFilter = 'online';
              this.friendScroll = 0;
            }
          },
        });
      }
      px += pw + seatGap;
    }
    if (v.party.members.length > 1) {
      const on = this.isHover('party:leave');
      const by = my + (rowH - 46) / 2;
      const lx = L + W - leaveW;
      ctx.fillStyle = on ? alpha(C.loss, 0.14) : 'rgba(255, 255, 255, 0.035)';
      ctx.fillRect(lx, by, leaveW, 46);
      ctx.strokeStyle = on ? alpha(C.loss, 0.6) : C.line2;
      ctx.strokeRect(lx + 0.5, by + 0.5, leaveW - 1, 45);
      this.text('LEAVE PARTY', lx + leaveW / 2, by + 24, {
        font: F.button,
        color: on ? C.loss : C.muted,
        spacing: 2.6,
        align: 'center',
      });
      this.zone({
        id: 'party:leave',
        x: lx,
        y: by,
        w: leaveW,
        h: 46,
        cursor: 'pointer',
        click: () => {
          void this.run('leaveParty');
        },
      });
    }

    const lhY = my + rowH + 44;
    this.label('FRIENDS LIST', L, lhY, C.gold);
    ctx.fillStyle = C.line;
    ctx.fillRect(
      L + this.width(F.label, 'FRIENDS LIST', 2.6) + 16,
      lhY - 1,
      W - this.width(F.label, 'FRIENDS LIST', 2.6) - 16,
      1,
    );
    const sorted = [...accepted].sort((a, b) => Number(b.online) - Number(a.online) || Number(a.busy) - Number(b.busy));
    let entries: { f: Friend; kind: 'incoming' | 'accepted' | 'outgoing' }[] = [
      ...incoming.map((f) => ({ f, kind: 'incoming' as const })),
      ...sorted.map((f) => ({ f, kind: 'accepted' as const })),
      ...outgoing.map((f) => ({ f, kind: 'outgoing' as const })),
    ];
    if (this.friendFilter === 'online') entries = entries.filter((e) => e.kind === 'accepted' && e.f.online);
    if (this.friendFilter === 'requests') entries = entries.filter((e) => e.kind !== 'accepted');

    const listY = lhY + 22;
    const listH = bottom - 20 - listY;
    if (entries.length === 0) {
      const cx = fx + fw / 2;
      const cy = listY + listH / 2 - 30;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.035)';
      ctx.beginPath();
      ctx.arc(cx, cy, 44, 0, Math.PI * 2);
      ctx.fill();
      icon(ctx, this.friendFilter === 'requests' ? 'userPlus' : 'users', cx - 18, cy - 18, 36, C.muted, 1.8);
      const title =
        this.friendFilter === 'online'
          ? 'NOBODY ONLINE'
          : this.friendFilter === 'requests'
            ? 'NO REQUESTS'
            : 'NO FRIENDS YET';
      this.text(title, cx, cy + 74, { font: F.chip, color: C.text, spacing: 3, align: 'center' });
      this.text('Add someone with their player ID at the bottom', cx, cy + 100, {
        font: F.cardSub,
        color: C.muted,
        align: 'center',
      });
      return;
    }

    const cols = 3;
    const gap = 12;
    const cardW = (fw - gap * (cols - 1)) / cols;
    const cardH = 84;
    const rows = Math.ceil(entries.length / cols);
    const content = rows * (cardH + gap) - gap;
    const max = Math.max(0, content - listH);
    this.friendScroll = clamp(this.friendScroll, 0, max);
    if (max > 0)
      this.zone({
        id: 'friends:wheel',
        x: fx,
        y: listY,
        w: fw,
        h: listH,
        wheel: (dy) => {
          this.friendScroll = clamp(this.friendScroll + dy, 0, max);
        },
      });
    ctx.save();
    ctx.beginPath();
    ctx.rect(fx - 2, listY - 2, fw + 4, listH + 4);
    ctx.clip();
    entries.forEach(({ f, kind }, i) => {
      const x = fx + (i % cols) * (cardW + gap);
      const y = listY + Math.floor(i / cols) * (cardH + gap) - this.friendScroll;
      if (y + cardH < listY || y > listY + listH) return;
      this.friendCard(f, kind, { x, y, w: cardW, h: cardH }, leader, y >= listY - 1 && y + cardH <= listY + listH + 1);
    });
    ctx.restore();
    if (max > 0) {
      const thumb = Math.max(30, listH * (listH / content));
      ctx.fillStyle = C.line2;
      ctx.fillRect(fx + fw + 14, listY, 3, listH);
      ctx.fillStyle = C.gold;
      ctx.fillRect(fx + fw + 14, listY + (listH - thumb) * (this.friendScroll / max), 3, thumb);
    }
  }

  private friendCard(
    f: Friend,
    kind: 'incoming' | 'accepted' | 'outgoing',
    r: Rect,
    leader: boolean,
    interactive: boolean,
  ) {
    const ctx = this.ctx;
    const rowId = `friend:${f.id}`;
    const hovered = this.isHover(rowId);
    const color = this.colorOf(f.tier);
    const cy = r.y + r.h / 2;
    ctx.fillStyle = kind === 'incoming' ? 'rgba(230, 25, 46, 0.06)' : hovered ? '#1a1a1a' : '#151515';
    ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.strokeStyle = kind === 'incoming' ? C.goldLine : hovered ? 'rgba(236, 236, 236, 0.2)' : C.line2;
    ctx.lineWidth = 1;
    ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
    if (interactive)
      this.zone({
        id: rowId,
        x: r.x,
        y: r.y,
        w: r.w,
        h: r.h,
        cursor: kind === 'accepted' ? 'pointer' : undefined,
        click:
          kind === 'accepted'
            ? () => {
                void this.openProfile(f.id);
              }
            : undefined,
      });

    const faded = kind === 'outgoing' || (kind === 'accepted' && !f.online);
    ctx.save();
    if (faded) ctx.globalAlpha *= 0.6;
    const ax = r.x + 42;
    ctx.fillStyle = mix(color, 16, 0.72);
    ctx.beginPath();
    ctx.arc(ax, cy, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = alpha(color, 0.75);
    ctx.lineWidth = 1.5;
    ctx.stroke();
    const friendFace = this.face(f.avatar);
    if (friendFace) this.faceFill(friendFace, ax, cy, 25);
    else
      this.text((Array.from(f.name)[0] ?? '?').toUpperCase(), ax, cy + 1, { font: F.initial, color, align: 'center' });
    ctx.restore();
    const dot =
      kind === 'incoming' ? C.gold : kind === 'accepted' && f.online ? (f.busy ? C.busy : C.online) : '#4a4a4f';
    ctx.fillStyle = '#151515';
    ctx.beginPath();
    ctx.arc(ax + 19, cy + 19, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = dot;
    ctx.beginPath();
    ctx.arc(ax + 19, cy + 19, 5, 0, Math.PI * 2);
    ctx.fill();

    let status = 'OFFLINE';
    let statusColor: string = C.faint;
    if (kind === 'incoming') {
      status = 'WANTS TO BE FRIENDS';
      statusColor = C.gold;
    } else if (kind === 'outgoing') {
      status = 'REQUEST SENT';
      statusColor = C.muted;
    } else if (f.online && f.busy) {
      status = 'IN A MATCH';
      statusColor = C.busy;
    } else if (f.online) {
      status = 'ONLINE';
      statusColor = C.online;
    }

    let right = r.x + r.w - 16;
    const by = cy - 18;
    if (interactive) {
      if (kind === 'incoming') {
        this.iconButton(
          `decline:${f.id}`,
          'x',
          right - 36,
          by,
          36,
          () => {
            void this.updateFriends('friendRespond', { id: f.id, accept: false });
          },
          C.muted,
          true,
        );
        right -= 44;
        right -=
          this.pill(`accept:${f.id}`, 'ACCEPT', right, by, true, () => {
            void this.updateFriends('friendRespond', { id: f.id, accept: true });
          }) + 8;
      } else if (kind === 'outgoing') {
        this.iconButton(
          `cancel:${f.id}`,
          'x',
          right - 36,
          by,
          36,
          () => {
            void this.updateFriends('friendRemove', { id: f.id });
          },
          C.muted,
          true,
        );
        right -= 44;
      } else {
        this.iconButton(
          `remove:${f.id}`,
          'trash',
          right - 36,
          by,
          36,
          () => {
            void this.updateFriends('friendRemove', { id: f.id });
          },
          C.muted,
          true,
        );
        right -= 44;
        if (f.online && !f.busy && leader) {
          right -=
            this.pill(`invite:${f.id}`, 'INVITE', right, by, false, () => {
              void this.run('invite', { id: f.id }).then((res) => {
                if (res) playSound('success');
              });
            }) + 8;
        }
      }
    }

    const nx = r.x + 84;
    ctx.save();
    if (faded) ctx.globalAlpha *= 0.75;
    if (kind === 'accepted') {
      const tw = this.width(F.small, f.tier.toUpperCase(), 2);
      const pw = this.width(F.small, `${f.rating} PTS`, 2);
      const blockW = Math.max(tw, pw) + 34;
      if (right - blockW - 12 > nx + 120) {
        const bx = right - blockW;
        emblem(ctx, f.tier, color, bx + 12, cy, 26);
        this.text(f.tier.toUpperCase(), bx + 32, cy - 7, { font: F.small, color, spacing: 2 });
        this.text(`${f.rating} PTS`, bx + 32, cy + 9, { font: F.small, color: C.faint, spacing: 2 });
        right = bx - 12;
      }
    }
    this.text(f.name, nx, cy - 10, {
      font: F.cardName,
      color: C.text,
      max: right - nx - 6,
      rtl: isRtl(f.name) ? true : false,
      align: 'left',
    });
    this.text(status, nx, cy + 14, { font: F.small, color: statusColor, spacing: 2, max: right - nx - 6 });
    ctx.restore();
  }

  private pill(id: string, label: string, right: number, y: number, solid: boolean, onClick: () => void) {
    const ctx = this.ctx;
    const on = this.isHover(id);
    const w = this.width(F.button, label, 2.2) + 32;
    const x = right - w;
    ctx.fillStyle = solid ? (on ? C.goldHi : C.gold) : on ? C.gold : C.goldSoft;
    ctx.fillRect(x, y, w, 36);
    if (!solid) {
      ctx.strokeStyle = C.goldLine;
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, 35);
    }
    this.text(label, x + w / 2, y + 19, {
      font: F.button,
      color: solid || on ? C.ink : C.gold,
      spacing: 2.2,
      align: 'center',
    });
    this.zone({ id, x, y, w, h: 36, cursor: 'pointer', click: onClick });
    return w;
  }

  private resetVote(found: Found, now: number) {
    this.myVote = null;
    this.votes = countsOf(found.vote?.counts);
    this.chosen =
      found.vote?.resolved && found.map
        ? { key: found.vote.chosen ?? '', map: found.map, seconds: found.seconds }
        : null;
    this.chosenAt = now;
  }

  private castVote(key: string) {
    if (this.chosen || this.myVote === key) return;
    playSound('select');
    this.myVote = key;
    this.invalidate();
    void this.run<string>('vote', { key });
  }

  private drawFound(found: Found, now: number) {
    const vote = found.vote && Array.isArray(found.vote.choices) && found.vote.choices.length > 0 ? found.vote : null;
    if (vote) return this.drawVoteScreen(found, vote, now);
    const ctx = this.ctx;
    let wake = Infinity;
    const mine = found.team === 'A' ? found.teamA : found.teamB;
    const theirs = found.team === 'A' ? found.teamB : found.teamA;
    const rows = Math.max(mine.length, theirs.length, 1);
    const cardH = rows > 3 ? 52 : 68;
    const w = 1120;
    const h = 300 + rows * (cardH + 8);
    const S: Rect = { x: (this.vw - w) / 2, y: (this.vh - h) / 2, w, h };
    const t = easeOut(clamp((now - this.foundAt) / 360));
    if (t < 1) wake = 0;
    ctx.save();
    ctx.globalAlpha *= t;
    ctx.translate(0, (1 - t) * 16);
    this.backdrop(S);

    const L = S.x + PAD;
    let tx = L;
    tx += this.tag('Match found', tx, S.y + 36, 'solid') + 8;
    this.tag(`${found.mode} ranked`, tx, S.y + 36, 'line');
    this.kicker('ARENA', L, S.y + 92);
    this.text(String(found.map ?? '').toUpperCase(), L, S.y + 140, {
      font: F.title,
      color: C.text,
      spacing: 0.5,
      max: w - PAD * 2,
    });

    const colW = 420;
    const top = S.y + 192;
    const average = (list: Rostered[]) =>
      list.length ? Math.round(list.reduce((sum, p) => sum + p.rating, 0) / list.length) : 0;
    const column = (head: string, players: Rostered[], x: number, enemy: boolean) => {
      this.label(head, x, top, enemy ? C.loss : C.text);
      this.text(`AVG ${average(players)} PTS`, x + colW, top, {
        font: F.small,
        color: C.faint,
        spacing: 2,
        align: 'right',
      });
      ctx.fillStyle = C.line2;
      ctx.fillRect(x, top + 14, colW, 1);
      players.forEach((pl, i) => {
        const appear = easeOut(clamp((now - this.foundAt - 100 - i * 60) / 400));
        if (appear < 1) wake = 0;
        const y = top + 26 + i * (cardH + 8);
        const color = safeColor(pl.color, FALLBACK.color);
        ctx.save();
        ctx.globalAlpha *= appear;
        ctx.translate((1 - appear) * (enemy ? 14 : -14), 0);
        ctx.fillStyle = 'rgba(11, 11, 11, 0.75)';
        ctx.fillRect(x, y, colW, cardH);
        ctx.strokeStyle = enemy ? alpha(C.loss, 0.28) : C.line2;
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 0.5, y + 0.5, colW - 1, cardH - 1);
        ctx.fillStyle = enemy ? C.loss : color;
        ctx.fillRect(enemy ? x + colW - 2 : x, y, 2, cardH);
        const cy = y + cardH / 2;
        emblem(ctx, pl.tier, color, x + 38, cy, cardH - 18);
        const run = pl.streak ?? 0;
        this.text(String(pl.name ?? '').toUpperCase(), x + 72, cy - 9, {
          font: F.d22,
          color: C.text,
          spacing: 0.6,
          max: colW - (run > 0 ? 170 : 90),
        });
        if (run > 0) {
          const hot = run >= 3 ? C.gold : C.soft;
          const rw = this.text(String(run), x + colW - 18, cy - 8, {
            font: F.d26,
            color: hot,
            align: 'right',
            spacing: 0.5,
          });
          icon(ctx, 'flame', x + colW - 18 - rw - 26, cy - 19, 20, hot, 2);
          this.text('WIN STREAK', x + colW - 18, cy + 14, {
            font: F.small,
            color: C.faint,
            spacing: 2,
            align: 'right',
          });
        }
        const tw = this.text(String(pl.tier ?? '').toUpperCase(), x + 73, cy + 14, {
          font: F.small,
          color,
          spacing: 2,
        });
        this.text(`${pl.rating} PTS`, x + 73 + tw + 10, cy + 14, { font: F.small, color: C.faint, spacing: 2 });
        ctx.restore();
      });
    };
    column('Your team', mine, L, false);
    column('Enemy team', theirs, S.x + S.w - PAD - colW, true);

    const total = Math.max(1, found.seconds);
    const since = (now - this.foundAt) / 1000;
    const remain = Math.max(0, total - since);
    const left = Math.ceil(remain);
    const mid = S.x + S.w / 2;
    const vy = top + 26 + (rows * (cardH + 8)) / 2;
    this.text('VS', mid, vy - 40, { font: F.big, color: C.text, align: 'center' });
    const pulse = 1 - ((since * 1000) % 1000) / 1000;
    ctx.fillStyle = left <= 3 ? C.ember : C.gold;
    ctx.fillRect(mid - 32, vy - 4, 64, 50);
    ctx.save();
    ctx.translate(mid, vy + 22);
    const k = 1 + easeOut(pulse) * 0.12;
    ctx.scale(k, k);
    this.text(String(left), 0, 0, { font: F.stat, color: C.ink, align: 'center' });
    ctx.restore();
    this.text('STARTING', mid, vy + 66, { font: F.small, color: C.faint, spacing: 3, align: 'center' });

    this.bar(S.x, S.y + S.h - 3, S.w, 3, clamp(remain / total), C.gold, C.line2);
    ctx.restore();
    return Math.min(wake, 50);
  }

  private chevron(x: number, y: number, w: number, h: number, tip: number, first: boolean, last: boolean, rad = 10) {
    const ctx = this.ctx;
    const pts: [number, number][] = [[x, y]];
    if (last) pts.push([x + w, y], [x + w, y + h]);
    else pts.push([x + w - tip, y], [x + w, y + h / 2], [x + w - tip, y + h]);
    pts.push([x, y + h]);
    if (!first) pts.push([x + tip, y + h / 2]);
    const k = pts.length;
    const mid = (i: number) => {
      const [ax, ay] = pts[i];
      const [bx, by] = pts[(i + 1) % k];
      return [(ax + bx) / 2, (ay + by) / 2] as const;
    };
    ctx.beginPath();
    const start = mid(k - 1);
    ctx.moveTo(start[0], start[1]);
    for (let i = 0; i < k; i += 1) {
      const [px, py] = pts[i];
      const [nx, ny] = mid(i);
      ctx.arcTo(px, py, nx, ny, rad);
    }
    ctx.closePath();
  }

  private mapPreview(preview: MapPreview | undefined, r: Rect) {
    const ctx = this.ctx;
    const base = ctx.createLinearGradient(r.x, r.y, r.x + r.w, r.y + r.h);
    base.addColorStop(0, '#17181a');
    base.addColorStop(1, '#0d0d0e');
    ctx.fillStyle = base;
    ctx.fillRect(r.x, r.y, r.w, r.h);
    if (!preview || !(preview.w > 0) || !(preview.h > 0)) return;
    const pad = 46;
    const k = Math.min((r.w - pad * 2) / preview.w, (r.h - pad * 2) / preview.h);
    const fw = preview.w * k;
    const fh = preview.h * k;
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    const fx = cx - fw / 2;
    const fy = cy - fh / 2;
    const to = (pt: [number, number]) => [cx + pt[0] * k, cy - pt[1] * k] as const;
    const list = (value: unknown) =>
      Array.isArray(value) ? (value as [number, number][]).filter((pt) => Array.isArray(pt) && pt.length >= 2) : [];

    list(preview.l).forEach((pt) => {
      const [x, y] = to(pt);
      const glow = ctx.createRadialGradient(x, y, 0, x, y, 30 * Math.max(0.6, k / 3));
      glow.addColorStop(0, 'rgba(255, 186, 110, 0.16)');
      glow.addColorStop(1, 'rgba(255, 186, 110, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(x - 40, y - 40, 80, 80);
    });

    ctx.fillStyle = 'rgba(236, 236, 236, 0.035)';
    ctx.fillRect(fx, fy, fw, fh);
    ctx.save();
    ctx.beginPath();
    ctx.rect(fx, fy, fw, fh);
    ctx.clip();
    ctx.strokeStyle = 'rgba(236, 236, 236, 0.05)';
    ctx.lineWidth = 1;
    const cell = Math.max(8, 5 * k);
    ctx.beginPath();
    for (let x = fx + cell; x < fx + fw; x += cell) {
      ctx.moveTo(x, fy);
      ctx.lineTo(x, fy + fh);
    }
    for (let y = fy + cell; y < fy + fh; y += cell) {
      ctx.moveTo(fx, y);
      ctx.lineTo(fx + fw, y);
    }
    ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = 'rgba(236, 236, 236, 0.32)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(fx, fy, fw, fh);
    ctx.save();
    ctx.setLineDash([6, 6]);
    ctx.strokeStyle = 'rgba(236, 236, 236, 0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    if (fw >= fh) {
      ctx.moveTo(cx, fy);
      ctx.lineTo(cx, fy + fh);
    } else {
      ctx.moveTo(fx, cy);
      ctx.lineTo(fx + fw, cy);
    }
    ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = 'rgba(236, 236, 236, 0.16)';
    ctx.beginPath();
    ctx.arc(cx, cy, Math.min(fw, fh) * 0.16, 0, Math.PI * 2);
    ctx.stroke();

    list(preview.f).forEach((pt) => {
      const [x, y] = to(pt);
      ctx.fillStyle = 'rgba(236, 236, 236, 0.22)';
      ctx.beginPath();
      ctx.moveTo(x, y - 4);
      ctx.lineTo(x + 4, y);
      ctx.lineTo(x, y + 4);
      ctx.lineTo(x - 4, y);
      ctx.closePath();
      ctx.fill();
    });
    const spawns = (points: [number, number][], color: string) => {
      points.forEach((pt) => {
        const [x, y] = to(pt);
        ctx.fillStyle = alpha(color, 0.22);
        ctx.beginPath();
        ctx.arc(x, y, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x, y, 3, 0, Math.PI * 2);
        ctx.fill();
      });
    };
    spawns(list(preview.a), C.gold);
    spawns(list(preview.b), C.loss);
    this.text(`${Math.round(preview.w)} x ${Math.round(preview.h)} M`, fx + fw, fy + fh + 16, {
      font: F.small,
      color: C.faint,
      spacing: 2,
      align: 'right',
    });
  }

  private drawVoteScreen(found: Found, vote: NonNullable<Found['vote']>, now: number) {
    const ctx = this.ctx;
    let wake = 50;
    const w = 1500;
    const strip = 92;
    const h = 660 + strip;
    const S: Rect = { x: (this.vw - w) / 2, y: (this.vh - h) / 2, w, h };
    const t = easeOut(clamp((now - this.foundAt) / 360));
    if (t < 1) wake = 0;
    ctx.save();
    ctx.globalAlpha *= t;
    ctx.translate(0, (1 - t) * 16);
    this.backdrop(S);

    const chosen = this.chosen;
    const L = S.x + PAD;
    const W = S.w - PAD * 2;
    let tx = L;
    tx += this.tag('Match found', tx, S.y + 34, 'solid') + 8;
    this.tag(`${found.mode} ranked`, tx, S.y + 34, 'line');
    this.kicker(chosen ? 'ARENA SELECTED' : 'MAP VOTE', L, S.y + 88);
    if (chosen) {
      const k = easeOut(clamp((now - this.chosenAt) / 420));
      if (k < 1) wake = 0;
      ctx.save();
      ctx.globalAlpha *= k;
      this.text(chosen.map.toUpperCase(), L + (1 - k) * 18, S.y + 146, {
        font: F.title,
        color: C.gold,
        spacing: 0.5,
        max: W - 300,
      });
      ctx.restore();
    } else {
      this.text('CHOOSE THE ARENA', L, S.y + 146, { font: F.title, color: C.text, spacing: 0.5, max: W - 300 });
    }

    const total = chosen ? Math.max(1, chosen.seconds) : Math.max(1, vote.seconds);
    const since = (now - (chosen ? this.chosenAt : this.foundAt)) / 1000;
    const remain = Math.max(0, total - since);
    const left = Math.ceil(remain);
    const rx = S.x + S.w - PAD - 56;
    const ry = S.y + 104;
    ctx.strokeStyle = C.line2;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(rx, ry, 50, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = left <= 3 && !chosen ? C.ember : C.gold;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(rx, ry, 50, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(remain / total));
    ctx.stroke();
    ctx.lineCap = 'butt';
    this.text(String(left), rx, ry - 4, { font: F.stat, color: C.text, align: 'center' });
    this.text(chosen ? 'STARTING' : 'VOTING', rx, ry + 24, {
      font: F.small,
      color: C.faint,
      spacing: 2.6,
      align: 'center',
    });
    const cast = Object.values(this.votes).reduce((a, b) => a + (Number(b) || 0), 0);
    const voters = Math.max(cast, Number(vote.voters) || 0);
    this.text(voters > 0 ? `${cast} / ${voters} VOTED` : `${cast} VOTED`, rx - 76, ry - 8, {
      font: F.chipName,
      color: C.text,
      spacing: 2,
      align: 'right',
    });
    this.text('A TIE PICKS ANOTHER MAP', rx - 76, ry + 16, {
      font: F.small,
      color: C.faint,
      spacing: 2.4,
      align: 'right',
    });

    const choices = vote.choices;
    const n = choices.length;
    const tip = 36;
    const gap = 8;
    const cw = (W + (n - 1) * (tip - gap)) / n;
    const step = cw - tip + gap;
    const gy = S.y + 196;
    const ch = S.y + S.h - 44 - strip - gy;
    const squad = (title: string, players: Rostered[], y: number, enemy: boolean) => {
      this.text(title, L, y + 15, { font: F.small, color: enemy ? C.loss : C.gold, spacing: 2.4 });
      let px = L + 118;
      players.forEach((pl) => {
        const run = pl.streak ?? 0;
        const name = String(pl.name ?? '').toUpperCase();
        const nw = Math.min(150, this.width(F.chipName, name, 0.6));
        const rw = run > 0 ? this.width(F.chipName, String(run)) + 26 : 0;
        const pw = nw + rw + 28;
        if (px + pw > L + W) return;
        ctx.fillStyle = C.tile;
        ctx.fillRect(px, y, pw, 30);
        ctx.fillStyle = enemy ? C.loss : C.gold;
        ctx.fillRect(px, y, 2, 30);
        this.text(name, px + 14, y + 16, { font: F.chipName, color: C.text, spacing: 0.6, max: 150 });
        if (run > 0) {
          const hot = run >= 3 ? C.gold : C.soft;
          icon(ctx, 'flame', px + 14 + nw + 8, y + 7, 15, hot, 2);
          this.text(String(run), px + 14 + nw + 26, y + 16, { font: F.chipName, color: hot });
        }
        px += pw + 8;
      });
    };
    squad('YOUR TEAM', found.team === 'A' ? found.teamA : found.teamB, gy + ch + 18, false);
    squad('ENEMY TEAM', found.team === 'A' ? found.teamB : found.teamA, gy + ch + 56, true);
    choices.forEach((choice, index) => {
      const x = L + index * step;
      const first = index === 0;
      const last = index === n - 1;
      const id = `vote:${choice.key}`;
      const hovered = !chosen && this.isHover(id);
      const picked = this.myVote === choice.key;
      const winner = Boolean(chosen && (chosen.key ? chosen.key === choice.key : chosen.map === choice.name));
      const count = Number(this.votes[choice.key]) || 0;
      const part = cast > 0 ? count / cast : 0;
      const appear = easeOut(clamp((now - this.foundAt - 120 - index * 90) / 420));
      if (appear < 1) wake = 0;
      ctx.save();
      ctx.globalAlpha *= appear * (chosen && !winner ? 0.3 : 1);
      ctx.translate((1 - appear) * -14, 0);

      this.chevron(x, gy, cw, ch, tip, first, last);
      ctx.save();
      ctx.clip();
      const url = mapImage(choice.key);
      const img = this.image(url);
      if (img) {
        ctx.fillStyle = '#0d0d0e';
        ctx.fillRect(x, gy, cw, ch);
        this.cover(img, { x, y: gy, w: cw, h: ch }, hovered || picked || winner ? 1 : 0.82);
      } else {
        this.mapPreview(choice.preview, {
          x: x + (first ? 0 : tip),
          y: gy,
          w: cw - tip * (first || last ? 1 : 2),
          h: ch - 96,
        });
        ctx.fillStyle = '#0d0d0e';
        ctx.fillRect(x, gy + ch - 96, cw, 96);
      }
      const shade = ctx.createLinearGradient(0, gy + ch * 0.45, 0, gy + ch);
      shade.addColorStop(0, 'rgba(10, 10, 10, 0)');
      shade.addColorStop(1, 'rgba(10, 10, 10, 0.92)');
      ctx.fillStyle = shade;
      ctx.fillRect(x, gy, cw, ch);
      if (part > 0) {
        ctx.fillStyle = winner || picked ? 'rgba(230, 25, 46, 0.16)' : 'rgba(236, 236, 236, 0.07)';
        ctx.fillRect(x, gy + ch - 6, cw * part, 6);
        ctx.fillStyle = winner || picked ? C.gold : C.soft;
        ctx.fillRect(x, gy + ch - 3, cw * part, 3);
      }
      if (hovered) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.035)';
        ctx.fillRect(x, gy, cw, ch);
      }
      ctx.restore();

      this.chevron(x, gy, cw, ch, tip, first, last);
      ctx.strokeStyle = winner
        ? C.gold
        : picked
          ? alpha(C.gold, 0.85)
          : hovered
            ? 'rgba(236, 236, 236, 0.42)'
            : 'rgba(236, 236, 236, 0.22)';
      ctx.lineWidth = winner || picked ? 2 : 1.5;
      ctx.stroke();

      const ix = x + (first ? 26 : tip + 18);
      const iw = cw - (first ? 26 : tip + 18) - (last ? 26 : tip + 18);
      this.text(String(index + 1).padStart(2, '0'), ix, gy + 30, {
        font: F.cardId,
        color: winner || picked ? C.gold : C.muted,
      });
      if (winner || picked) {
        const label = winner ? 'SELECTED' : 'YOUR VOTE';
        const bw = this.width(F.tag, label, 2.2) + 26;
        const bx = ix + iw - bw;
        if (winner) {
          ctx.fillStyle = C.gold;
          ctx.fillRect(bx, gy + 17, bw, 26);
        } else {
          ctx.fillStyle = 'rgba(10, 10, 10, 0.7)';
          ctx.fillRect(bx, gy + 17, bw, 26);
          ctx.strokeStyle = C.goldLine;
          ctx.lineWidth = 1;
          ctx.strokeRect(bx + 0.5, gy + 17.5, bw - 1, 25);
        }
        this.text(label, bx + bw / 2, gy + 31, {
          font: F.tag,
          color: winner ? C.ink : C.gold,
          spacing: 2.2,
          align: 'center',
        });
      }
      this.text(choice.name.toUpperCase(), ix, gy + ch - 58, {
        font: F.fact,
        color: winner ? C.gold : C.text,
        spacing: 1,
        max: iw - 70,
      });
      this.text(`${count} ${count === 1 ? 'VOTE' : 'VOTES'}`, ix, gy + ch - 28, {
        font: F.small,
        color: C.muted,
        spacing: 2.4,
      });
      this.text(`${Math.round(part * 100)}%`, ix + iw, gy + ch - 50, {
        font: F.tileVal,
        color: winner || picked ? C.gold : part > 0 ? C.text : C.faint,
        align: 'right',
      });
      ctx.restore();
      if (!chosen)
        this.zone({
          id,
          x: x + (first ? 0 : tip),
          y: gy,
          w: cw - (first ? 0 : tip) - (last ? 0 : tip / 2),
          h: ch,
          cursor: 'pointer',
          click: () => this.castVote(choice.key),
        });
    });

    this.text(
      chosen ? 'GET READY' : 'CLICK A MAP TO VOTE   YOU CAN CHANGE YOUR VOTE UNTIL THE TIMER ENDS',
      S.x + S.w / 2,
      S.y + S.h - 20,
      { font: F.small, color: C.faint, spacing: 2.6, align: 'center' },
    );
    this.bar(S.x, S.y + S.h - 3, S.w, 3, clamp(remain / total), C.gold, C.line2);
    ctx.restore();
    return wake;
  }
}
