import type { Incoming } from '../../core/nui';
import { playSound } from '../../core/audio';
import { C, FONT, clamp, easeOut, font, icon, safeColor } from '../../canvas/paint';
import { alpha, emblem } from '../../canvas/emblem';
import { Surface, tween, type Rect } from '../../canvas/surface';
import type { Kill, MatchView, Objective, Result, ScorePlayer } from '../../canvas/types';
import gridUrl from '../../assets/ranked/grid.webp';

const KILL_MS = 6000;
const FADE_MS = 400;
const FIGHT_MS = 1200;

const F = {
  title: font(700, 72, FONT.text),
  tier: font(700, 26, FONT.text),
  tile: font(700, 26, FONT.text),
  pct: font(600, 15, FONT.text),
  pctB: font(700, 15, FONT.text),
  mega: font(400, 120, FONT.display),
  banner: font(400, 64, FONT.display),
  board: font(400, 88, FONT.display),
  big: font(400, 58, FONT.display),
  score: font(400, 40, FONT.display),
  clock: font(400, 30, FONT.display),
  fact: font(400, 28, FONT.display),
  d24: font(400, 24, FONT.display),
  d22: font(400, 22, FONT.display),
  d18: font(400, 18, FONT.display),
  label: font(700, 11, FONT.cond),
  small: font(700, 10, FONT.cond),
  tag: font(700, 11, FONT.cond),
  feed: font(600, 15, FONT.text),
  feedB: font(700, 15, FONT.text),
  name: font(600, 17, FONT.text),
  sub: font(600, 13, FONT.cond),
  num: font(700, 18, FONT.cond),
  hint: font(500, 14, FONT.text),
};

const FONTS = [F.banner, F.label, F.feed, F.feedB, F.name, F.sub, F.num];

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, s) % 60).padStart(2, '0')}`;
const ratio = (p: ScorePlayer) => ((p.deaths ?? 0) > 0 ? (p.kills ?? 0) / (p.deaths ?? 1) : (p.kills ?? 0)).toFixed(2);

function progressOf(rating: number, min?: number, next?: number) {
  if (min === undefined || next === undefined || next <= min) return 1;
  return clamp((rating - min) / (next - min));
}

export class MatchScene extends Surface {
  private view: MatchView;
  private timeBase: number;
  private syncAt = Date.now();
  private result: Result | null = null;
  private resultAt = 0;
  private banner: { text: string; at: number; until: number } | null = null;
  private spectating: { name?: string; count?: number; at: number } = { at: 0 };
  private kills: Kill[] = [];
  private killSeq = 0;
  private board = false;
  private boardAt = 0;
  private objective: Objective | null = null;
  private objectiveAt = Date.now();
  private respawnUntil = 0;

  constructor(canvas: HTMLCanvasElement, payload: unknown) {
    super(canvas, false, FONTS);
    this.view = payload as MatchView;
    this.timeBase = this.view.roundEndsIn ?? this.view.prepSeconds ?? 0;
    this.objective = this.view.objective ?? null;
    if (this.view.phase === 'live' && this.view.respawnIn) this.respawnUntil = Date.now() + this.view.respawnIn * 1000;
    this.every(() => this.invalidate(), 1000);
    this.invalidate();
  }

  receive(message: Incoming) {
    const now = Date.now();
    switch (message.action) {
      case 'sync': {
        const next = message.payload as MatchView;
        if (!next || typeof next !== 'object') break;
        this.view = next;
        this.timeBase = next.roundEndsIn ?? next.prepSeconds ?? 0;
        this.syncAt = now;
        this.objective = next.objective ?? null;
        this.objectiveAt = now;
        this.respawnUntil = next.phase === 'live' && next.respawnIn ? now + next.respawnIn * 1000 : 0;
        if (next.phase === 'prep') this.banner = { text: `Round ${next.round}`, at: now, until: Infinity };
        if (next.phase === 'paused') this.banner = { text: 'Paused', at: now, until: Infinity };
        if (next.phase === 'live' && (!next.delivery || (this.banner && !Number.isFinite(this.banner.until))))
          this.banner = { text: next.delivery ? 'Grab the package' : 'Fight', at: now, until: now + FIGHT_MS };
        if (next.phase === 'round_end') {
          const won = next.roundWinner === next.team;
          this.banner = {
            text: next.roundWinner ? (won ? 'Round won' : 'Round lost') : 'Round draw',
            at: now,
            until: Infinity,
          };
          playSound(won ? 'success' : 'error');
        }
        break;
      }
      case 'objective':
        if (message.payload && typeof message.payload === 'object' && this.view.delivery) {
          const next = message.payload as Objective;
          const prev = this.objective;
          if (prev && (prev.state !== next.state || prev.team !== next.team))
            playSound(next.team === this.view.team ? 'select' : 'navigate');
          this.objective = next;
          this.objectiveAt = now;
        }
        break;
      case 'scoreboard': {
        const show = Boolean((message.payload as { show?: boolean } | undefined)?.show);
        if (show !== this.board) {
          this.board = show;
          this.boardAt = now;
        }
        break;
      }
      case 'kill':
        if (message.payload && typeof message.payload === 'object') {
          this.killSeq += 1;
          this.kills = [
            ...this.kills.slice(-4),
            { ...(message.payload as Omit<Kill, 'id' | 'at'>), id: this.killSeq, at: now },
          ];
        }
        break;
      case 'spectate': {
        const data = (message.payload ?? {}) as { name?: string; count?: number };
        this.spectating = {
          name: data.name,
          count: data.count,
          at: data.name && data.name !== this.spectating.name ? now : this.spectating.at,
        };
        break;
      }
      case 'result':
        if (message.payload && typeof message.payload === 'object') {
          this.result = message.payload as Result;
          this.resultAt = now;
          playSound(this.result.won ? 'success' : 'error');
        }
        break;
      default:
        break;
    }
    this.invalidate();
  }

  protected draw(now: number) {
    let wake = Infinity;
    const need = (ms: number) => {
      wake = Math.min(wake, Math.max(0, ms));
    };
    const v = this.view;
    const own = v.team === 'A' ? v.scoreA : v.scoreB;
    const enemy = v.team === 'A' ? v.scoreB : v.scoreA;
    const allies = (v.team === 'A' ? v.teamA : v.teamB) ?? [];
    const enemies = (v.team === 'A' ? v.teamB : v.teamA) ?? [];
    const elapsed = Math.floor((now - this.syncAt) / 1000);
    const time = Math.max(0, this.timeBase - elapsed);
    need(1000 - ((now - this.syncAt) % 1000));

    if (this.result) {
      need(this.drawOutcome(this.result, now));
      return wake;
    }
    if (!this.board) need(this.drawScore(v, own, enemy, allies, enemies, time, now));
    if (!this.board && v.delivery && this.objective && v.phase !== 'prep')
      need(this.drawObjective(v, this.objective, now));
    if (!this.board && this.respawnUntil > now) need(this.drawRespawn(now));
    need(this.drawFeed(now));
    if (this.board) need(this.drawBoard(own, enemy, allies, enemies, now));
    else if (this.banner) need(this.drawBanner(now));
    if (this.spectating.name) need(this.drawSpectate(now));
    return wake;
  }

  private drawScore(
    v: MatchView,
    own: number,
    enemy: number,
    allies: ScorePlayer[],
    enemies: ScorePlayer[],
    time: number,
    now: number,
  ) {
    const ctx = this.ctx;
    let wake = Infinity;
    const cx = this.vw / 2;
    const y = 16;
    const h = 62;
    const mid = 128;
    const side = 196;
    const x0 = cx - mid / 2 - side;
    const x1 = cx + mid / 2 + side;

    ctx.fillStyle = C.hud;
    ctx.beginPath();
    ctx.moveTo(x0 - 18, y);
    ctx.lineTo(x1 + 18, y);
    ctx.lineTo(x1, y + h);
    ctx.lineTo(x0, y + h);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.fillRect(cx - mid / 2, y, mid, h);
    ctx.fillStyle = C.text;
    ctx.fillRect(x0 - 18 + 6, y, 60, 2);
    ctx.fillStyle = C.ember;
    ctx.fillRect(x1 + 18 - 66, y, 60, 2);

    const urgent = v.phase === 'live' && time <= 10;
    const beat = urgent ? 1 + 0.08 * (1 - ((now - this.syncAt) % 1000) / 1000) : 1;
    if (urgent) wake = 0;
    ctx.save();
    ctx.translate(cx, y + 26);
    ctx.scale(beat, beat);
    this.text(clock(time), 0, 0, { font: F.clock, color: urgent ? C.ember : C.text, align: 'center', spacing: 0.6 });
    ctx.restore();
    this.text(v.phase === 'prep' ? 'GET READY' : `ROUND ${v.round}`, cx, y + 50, {
      font: F.small,
      color: C.faint,
      align: 'center',
      spacing: 2.6,
    });

    this.text(String(own), cx - mid / 2 - 24, y + h / 2 + 2, { font: F.score, color: C.text, align: 'right' });
    this.text(String(enemy), cx + mid / 2 + 24, y + h / 2 + 2, { font: F.score, color: C.ember, align: 'left' });

    const faces = (list: ScorePlayer[], right: boolean, color: string) => {
      const n = list.length;
      const size = Math.max(14, Math.min(28, Math.floor(120 / Math.max(1, n)) - 4));
      const step = size + 4;
      const r = size / 2;
      list.forEach((p, i) => {
        const up = p.alive && !p.left;
        const px = right ? cx + mid / 2 + 70 + i * step : cx - mid / 2 - 70 - (n - i) * step + 4;
        const py = y + (h - size) / 2;
        ctx.save();
        ctx.globalAlpha *= up ? 1 : 0.3;
        ctx.beginPath();
        ctx.arc(px + r, py + r, r, 0, Math.PI * 2);
        ctx.closePath();
        ctx.fillStyle = '#1c1c1f';
        ctx.fill();
        ctx.save();
        ctx.clip();
        const img = this.image(p.avatar);
        if (img) {
          const crop = Math.min(img.naturalWidth, img.naturalHeight);
          ctx.drawImage(
            img,
            (img.naturalWidth - crop) / 2,
            (img.naturalHeight - crop) / 2,
            crop,
            crop,
            px,
            py,
            size,
            size,
          );
        } else {
          ctx.fillStyle = 'rgba(236, 236, 236, 0.6)';
          ctx.beginPath();
          ctx.arc(px + r, py + size * 0.4, size * 0.19, 0, Math.PI * 2);
          ctx.fill();
          ctx.beginPath();
          ctx.ellipse(px + r, py + size * 1.02, size * 0.36, size * 0.34, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(px + r, py + r, r - 0.75, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      });
    };
    faces(allies, false, C.text);
    faces(enemies, true, C.ember);

    const race = (count: number, right: boolean, color: string) => {
      const total = Math.max(1, v.roundsToWin);
      const seg = 16;
      const gap = 3;
      for (let i = 0; i < total; i += 1) {
        const won = i < count;
        const sx = right ? cx + 54 + i * (seg + gap) : cx - 54 - (i + 1) * (seg + gap) + gap;
        ctx.fillStyle = won ? color : 'rgba(11, 11, 12, 0.7)';
        ctx.fillRect(sx, y + h + 10, seg, 4);
      }
    };
    race(own, false, C.text);
    race(enemy, true, C.ember);
    this.text(`FIRST TO ${v.roundsToWin}`, cx, y + h + 12, {
      font: F.small,
      color: C.soft,
      align: 'center',
      spacing: 1.6,
    });
    return wake;
  }

  private drawObjective(v: MatchView, o: Objective, now: number) {
    const ctx = this.ctx;
    const since = now - this.objectiveAt;
    const mine = o.team === v.team;
    const color = !o.team ? C.text : mine ? C.gold : C.ember;
    const running = o.state === 'planted' && !o.contested && v.phase === 'live';
    const held = clamp((o.held + (running ? since : 0)) / Math.max(1, o.total));
    const left = Math.ceil((o.total * (1 - held)) / 1000);
    const who = (o.name ?? 'Player').toUpperCase();
    let title = 'PACKAGE AT CENTER';
    let sub = 'TAKE IT TO YOUR BASE';
    if (o.state === 'carried') {
      title = `${who} HAS THE PACKAGE`;
      sub = mine ? 'ESCORT IT TO YOUR BASE' : 'STOP THE CARRIER';
    } else if (o.state === 'dropped') {
      title = 'PACKAGE DROPPED';
      sub = `RETURNS TO CENTER IN ${Math.max(0, Math.ceil(((o.returnIn ?? 0) - since) / 1000))}`;
    } else if (o.state === 'planted') {
      title = `${mine ? 'DEFEND' : 'STEAL IT'}   ${clock(left)}`;
      sub = o.steal
        ? mine
          ? 'ENEMY IS STEALING IT'
          : 'STEALING'
        : o.contested
          ? 'CONTESTED   TIMER PAUSED'
          : mine
            ? 'HOLD YOUR BASE'
            : 'STAND ON THE PACKAGE';
    }
    if (o.overtime) sub = `OVERTIME   ${sub}`;

    const w = 420;
    const h = 54;
    const x = this.vw / 2 - w / 2;
    const y = 112;
    ctx.fillStyle = C.hud;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = color;
    ctx.fillRect(x, y, 3, h);
    this.text(title, x + w / 2, y + 20, { font: F.d22, color, align: 'center', spacing: 1, max: w - 36 });
    this.text(sub, x + w / 2, y + 40, {
      font: F.small,
      color: o.contested || o.steal ? C.ember : C.soft,
      align: 'center',
      spacing: 2.2,
    });
    if (o.state === 'planted') {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
      ctx.fillRect(x, y + h, w, 4);
      ctx.fillStyle = color;
      ctx.fillRect(x, y + h, w * held, 4);
      if (o.steal) {
        const steal = clamp((o.steal + since) / Math.max(1, o.stealTotal));
        ctx.fillStyle = mine ? C.ember : C.gold;
        ctx.fillRect(x, y + h + 6, w * steal, 3);
      }
      return running || o.steal ? 0 : Infinity;
    }
    return o.state === 'dropped' ? 250 : Infinity;
  }

  private drawRespawn(now: number) {
    const left = Math.max(1, Math.ceil((this.respawnUntil - now) / 1000));
    const cx = this.vw / 2;
    const cy = this.vh * 0.62;
    this.text('RESPAWNING IN', cx, cy - 34, { font: F.label, color: C.soft, align: 'center', spacing: 2.6 });
    this.text(String(left), cx, cy, { font: F.big, color: C.text, align: 'center' });
    return 250;
  }

  private drawFeed(now: number) {
    const ctx = this.ctx;
    let wake = Infinity;
    this.kills = this.kills.filter((k) => now - k.at < KILL_MS);
    const team = this.view.team;
    const right = this.vw - 24;
    this.kills.forEach((k, i) => {
      const age = now - k.at;
      const t = easeOut(clamp(age / 180));
      const out = clamp((KILL_MS - age) / FADE_MS);
      if (t < 1 || out < 1) wake = 0;
      else wake = Math.min(wake, KILL_MS - FADE_MS - age);
      const y = 20 + i * 38;
      const killerColor = k.killerTeam === team ? C.text : C.ember;
      const victimColor = k.victimTeam === team ? C.text : C.ember;
      const multi = (k.count ?? 0) > 1 ? `x${k.count}` : '';
      const kw = k.killer ? this.width(F.feedB, k.killer) : 0;
      const mw = multi ? this.width(F.sub, multi) + 6 : 0;
      const vw = this.width(F.feedB, k.victim);
      const w = 14 + (k.killer ? kw + mw + 10 : 0) + 18 + 10 + vw + 14;
      const x = right - w + (1 - t) * 24;
      ctx.save();
      ctx.globalAlpha *= t * out;
      ctx.fillStyle = C.hud;
      ctx.fillRect(x, y, w, 32);
      ctx.fillStyle = k.victimTeam === team ? C.ember : C.text;
      ctx.fillRect(x + w - 2, y, 2, 32);
      let tx = x + 14;
      if (k.killer) {
        tx += this.text(k.killer, tx, y + 16, { font: F.feedB, color: killerColor }) + 6;
        if (multi) tx += this.text(multi, tx - 2, y + 17, { font: F.sub, color: C.gold }) + 4;
        tx += 4;
      }
      icon(ctx, 'skull', tx, y + 7, 18, C.muted, 1.8);
      tx += 28;
      this.text(k.victim, tx, y + 16, { font: F.feedB, color: victimColor });
      ctx.restore();
    });
    return wake;
  }

  private drawBanner(now: number) {
    const ctx = this.ctx;
    const b = this.banner;
    if (!b) return Infinity;
    if (now >= b.until) {
      this.banner = null;
      return Infinity;
    }
    let wake = Number.isFinite(b.until) ? b.until - now : Infinity;
    const t = clamp((now - b.at) / 340);
    if (t < 1) wake = 0;
    const k = easeOut(t);
    const out = Number.isFinite(b.until) ? clamp((b.until - now) / 250) : 1;
    if (out < 1) wake = 0;
    const cx = this.vw / 2;
    const cy = this.vh * 0.19;
    ctx.save();
    ctx.globalAlpha *= k * out;
    ctx.translate(cx, cy);
    const s = 1.35 - 0.35 * k;
    ctx.scale(s, s);
    ctx.shadowColor = 'rgba(0, 0, 0, 0.7)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 4;
    this.text(b.text.toUpperCase(), 0, 0, { font: F.banner, color: C.text, align: 'center', spacing: 3 });
    ctx.restore();
    const grow = easeOut(clamp((now - b.at) / 500));
    if (grow < 1) wake = 0;
    ctx.save();
    ctx.globalAlpha *= out;
    ctx.fillStyle = C.ember;
    ctx.fillRect(cx - 32 * grow, cy + 44, 64 * grow, 3);
    ctx.restore();
    return wake;
  }

  private drawSpectate(now: number) {
    const ctx = this.ctx;
    const s = this.spectating;
    const name = s.name ?? '';
    const t = easeOut(clamp((now - s.at) / 260));
    const multi = (s.count ?? 0) > 1;
    const hint = 'Left / right click to switch';
    const lw = this.width(F.label, 'SPECTATING', 2.6);
    const nw = this.width(F.d22, name.toUpperCase(), 0.6);
    const hw = multi ? this.width(F.hint, hint) + 28 : 0;
    const w = 20 + 16 + 10 + lw + 14 + nw + hw + 20;
    const x = this.vw / 2 - w / 2;
    const y = this.vh - this.vh * 0.07 - 48 + (1 - t) * 10;
    ctx.save();
    ctx.globalAlpha *= t;
    ctx.fillStyle = C.hud;
    ctx.fillRect(x, y, w, 48);
    ctx.fillStyle = C.ember;
    ctx.fillRect(x, y, 2, 48);
    let tx = x + 20;
    icon(ctx, 'eye', tx, y + 16, 16, C.ember, 2);
    tx += 26;
    tx += this.label('SPECTATING', tx, y + 25, C.ember) + 14;
    tx += this.text(name.toUpperCase(), tx, y + 24, { font: F.d22, color: C.text, spacing: 0.6, rtl: false }) + 14;
    if (multi) {
      ctx.fillStyle = C.line2;
      ctx.fillRect(tx, y + 14, 1, 20);
      this.text(hint, tx + 14, y + 25, { font: F.hint, color: C.muted });
    }
    ctx.restore();
    return t < 1 ? 0 : Infinity;
  }

  private label(value: string, x: number, y: number, color: string = C.faint, align: CanvasTextAlign = 'left') {
    return this.text(value.toUpperCase(), x, y, { font: F.label, color, spacing: 2.6, align });
  }

  private drawBoard(own: number, enemy: number, allies: ScorePlayer[], enemies: ScorePlayer[], now: number) {
    const ctx = this.ctx;
    let wake = Infinity;
    const t = easeOut(clamp((now - this.boardAt) / 240));
    if (t < 1) wake = 0;
    ctx.save();
    ctx.globalAlpha *= t;
    ctx.fillStyle = 'rgba(5, 5, 6, 0.72)';
    ctx.fillRect(0, 0, this.vw, this.vh);

    const cx = this.vw / 2;
    const teamW = 600;
    const gap = 40;
    const rows = Math.max(allies.length, enemies.length, 1);
    const rowH = 56;
    const blockH = 120 + 74 + rows * (rowH + 6);
    const top = (this.vh - blockH) / 2;

    this.text('YOUR TEAM', cx - 120, top + 46, { font: F.label, color: C.muted, spacing: 2.6, align: 'right' });
    this.text(String(own), cx - 40, top + 46, { font: F.board, color: C.text, align: 'right' });
    ctx.save();
    ctx.translate(cx, top + 46);
    ctx.rotate((14 * Math.PI) / 180);
    ctx.fillStyle = C.ember;
    ctx.fillRect(-1, -36, 2, 72);
    ctx.restore();
    this.text(String(enemy), cx + 40, top + 46, { font: F.board, color: C.ember });
    this.text('ENEMY TEAM', cx + 120, top + 46, { font: F.label, color: C.muted, spacing: 2.6 });

    const topKills = Math.max(0, ...[...allies, ...enemies].map((p) => p.kills ?? 0));
    const ty = top + 120;
    wake = Math.min(wake, this.team('Your team', allies, cx - gap / 2 - teamW, ty, teamW, rowH, false, topKills, now));
    wake = Math.min(wake, this.team('Enemy team', enemies, cx + gap / 2, ty, teamW, rowH, true, topKills, now));
    ctx.restore();
    return wake;
  }

  private team(
    title: string,
    players: ScorePlayer[],
    x: number,
    y: number,
    w: number,
    rowH: number,
    enemy: boolean,
    topKills: number,
    now: number,
  ) {
    const ctx = this.ctx;
    let wake = Infinity;
    const tone = enemy ? C.ember : C.text;
    const sorted = [...players].sort((a, b) => (b.kills ?? 0) - (a.kills ?? 0));
    const alive = players.filter((p) => p.alive && !p.left).length;
    ctx.fillStyle = tone;
    ctx.fillRect(x, y, 3, 30);
    this.text(title.toUpperCase(), x + 16, y + 16, { font: F.d24, color: C.text, spacing: 0.8 });
    this.text(`${alive} OF ${players.length} ALIVE`, x + w, y + 17, {
      font: F.small,
      color: C.faint,
      align: 'right',
      spacing: 2.2,
    });
    const cols = { k: x + w - 236, d: x + w - 176, kd: x + w - 106, ping: x + w - 16 };
    const hy = y + 52;
    this.label('Player', x + 16, hy);
    this.label('K', cols.k, hy, C.faint, 'center');
    this.label('D', cols.d, hy, C.faint, 'center');
    this.label('K/D', cols.kd, hy, C.faint, 'center');
    this.label('Ping', cols.ping, hy, C.faint, 'right');
    sorted.forEach((p, i) => {
      const appear = easeOut(clamp((now - this.boardAt - i * 35) / 300));
      if (appear < 1) wake = 0;
      const ry = y + 70 + i * (rowH + 6);
      const color = safeColor(p.color, '#84848a');
      ctx.save();
      ctx.globalAlpha *= appear * (p.left ? 0.4 : p.alive ? 1 : 0.6);
      ctx.translate(0, (1 - appear) * 8);
      ctx.fillStyle = 'rgba(14, 14, 15, 0.92)';
      ctx.fillRect(x, ry, w, rowH);
      if (topKills > 0) {
        ctx.fillStyle = alpha(enemy ? C.ember : '#ececec', 0.5);
        ctx.fillRect(x, ry + rowH - 2, w * ((p.kills ?? 0) / topKills), 2);
      }
      const cy = ry + rowH / 2;
      emblem(ctx, p.tier ?? 'Bronze', color, x + 30, cy, 34);
      const fx = x + 56;
      ctx.fillStyle = '#121215';
      ctx.fillRect(fx, cy - 17, 34, 34);
      const img = this.image(p.avatar);
      if (img) {
        const side = Math.min(img.naturalWidth, img.naturalHeight);
        ctx.drawImage(
          img,
          (img.naturalWidth - side) / 2,
          (img.naturalHeight - side) / 2,
          side,
          side,
          fx,
          cy - 17,
          34,
          34,
        );
      } else {
        this.text((Array.from(String(p.name ?? '?'))[0] ?? '?').toUpperCase(), fx + 17, cy + 1, {
          font: F.num,
          color: C.muted,
          align: 'center',
        });
      }
      ctx.strokeStyle = alpha(color, 0.6);
      ctx.lineWidth = 1;
      ctx.strokeRect(fx + 0.5, cy - 16.5, 33, 33);
      const run = p.streak ?? 0;
      const nw = this.text(String(p.name ?? ''), fx + 48, cy - 9, {
        font: F.name,
        color: C.text,
        max: cols.k - fx - (run > 0 ? 130 : 80),
        rtl: false,
      });
      if (run > 0) {
        const hot = run >= 3 ? C.gold : C.soft;
        icon(ctx, 'flame', fx + 48 + nw + 10, cy - 17, 15, hot, 2);
        this.text(String(run), fx + 48 + nw + 28, cy - 8, { font: F.num, color: hot });
      }
      const status = p.left ? 'LEFT THE MATCH' : p.alive ? (p.tier ?? 'Fighter').toUpperCase() : 'ELIMINATED';
      const sw = this.text(status, fx + 48, cy + 13, {
        font: F.small,
        color: p.left || !p.alive ? (p.left ? C.faint : C.loss) : color,
        spacing: 2,
      });
      if (p.label) this.text(`#${p.label}`, fx + 48 + sw + 8, cy + 13, { font: F.small, color: C.faint, spacing: 1.4 });
      this.text(String(p.kills ?? 0), cols.k, cy + 1, { font: F.num, color: C.text, align: 'center' });
      this.text(String(p.deaths ?? 0), cols.d, cy + 1, { font: F.num, color: C.soft, align: 'center' });
      this.text(ratio(p), cols.kd, cy + 1, { font: F.sub, color: C.muted, align: 'center' });
      const ping = p.ping ?? 0;
      this.text(String(ping), cols.ping, cy + 1, {
        font: F.sub,
        color: ping > 150 ? C.loss : ping > 90 ? C.busy : C.muted,
        align: 'right',
      });
      if (!p.alive && !p.left) icon(ctx, 'skull', cols.k - 56, cy - 8, 16, C.loss, 1.8);
      ctx.restore();
    });
    return wake;
  }

  private drawOutcome(r: Result, now: number) {
    const ctx = this.ctx;
    let wake = 0;
    const lost = !r.won && !r.draw;
    const title = r.draw ? 'DRAW' : r.won ? 'VICTORY' : 'DEFEAT';
    const ownScore = r.team === 'A' ? r.scoreA : r.scoreB;
    const enemyScore = r.team === 'A' ? r.scoreB : r.scoreA;
    const changed = r.fromTier !== undefined && r.fromTier !== r.tier;
    const promoted = changed && r.delta > 0;
    const toNext = r.nextMin !== undefined ? Math.max(0, r.nextMin - r.rating) : 0;
    const note = changed
      ? promoted
        ? `PROMOTED TO ${r.tier.toUpperCase()}`
        : `DEMOTED TO ${r.tier.toUpperCase()}`
      : r.nextTier
        ? `${toNext} PTS TO ${r.nextTier.toUpperCase()}`
        : 'TOP RANK';
    const tierColor = safeColor(r.color, C.gold);
    const accent = lost ? C.loss : r.won ? C.gold : C.text;

    ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
    ctx.fillRect(0, 0, this.vw, this.vh);
    const w = 780;
    const h = 600;
    const S: Rect = { x: (this.vw - w) / 2, y: (this.vh - h) / 2, w, h };
    const t = easeOut(clamp((now - this.resultAt) / 420));
    ctx.save();
    ctx.globalAlpha *= t;
    ctx.translate(0, (1 - t) * 18);
    ctx.fillStyle = C.base;
    ctx.fillRect(S.x, S.y, S.w, S.h);
    const grid = this.image(gridUrl);
    if (grid) this.cover(grid, S, 1);
    const line = easeOut(clamp((now - this.resultAt - 200) / 700));
    ctx.fillStyle = accent;
    ctx.fillRect(S.x + 24 + ((S.w - 48) * (1 - line)) / 2, S.y + 1, (S.w - 48) * line, 3);
    ctx.strokeStyle = 'rgba(236, 236, 236, 0.24)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(S.x + 0.75, S.y + 0.75, S.w - 1.5, S.h - 1.5);

    const cx = S.x + S.w / 2;
    const tags = ['MATCH COMPLETE', `SCORE ${ownScore} : ${enemyScore}`];
    const tw = tags.map((v) => this.width(F.tag, v, 2.2) + 24);
    let tx = cx - (tw[0] + tw[1] + 8) / 2;
    tags.forEach((v, i) => {
      if (i === 0) {
        ctx.fillStyle = accent;
        ctx.fillRect(tx, S.y + 34, tw[i], 26);
      } else {
        ctx.strokeStyle = C.line2;
        ctx.strokeRect(tx + 0.5, S.y + 34.5, tw[i] - 1, 25);
      }
      this.text(v, tx + 12, S.y + 48, { font: F.tag, color: i === 0 ? C.base : C.muted, spacing: 2.2 });
      tx += tw[i] + 8;
    });

    const stamp = easeOut(clamp((now - this.resultAt - 120) / 420));
    ctx.save();
    ctx.globalAlpha *= stamp;
    ctx.translate(cx, S.y + 108);
    const k = 1.15 - 0.15 * stamp;
    ctx.scale(k, k);
    this.text(title, 0, 0, {
      font: F.title,
      color: lost ? C.loss : r.won ? C.gold : C.text,
      spacing: 12,
      align: 'center',
    });
    ctx.restore();
    this.text('RANKED MATCH', cx, S.y + 150, {
      font: F.small,
      color: C.faint,
      spacing: 3,
      align: 'center',
    });

    const rcy = S.y + 248;
    const radius = 70;
    ctx.fillStyle = '#0c0c0c';
    ctx.beginPath();
    ctx.arc(cx, rcy, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.lineWidth = 5;
    ctx.stroke();
    const sameTier = !r.fromTier || r.fromTier === r.tier;
    const target = progressOf(r.rating, r.tierMin, r.nextMin);
    const start = sameTier && r.before !== undefined ? progressOf(r.before, r.tierMin, r.nextMin) : r.delta < 0 ? 1 : 0;
    const ring = tween(start, target, this.resultAt + 900, 1200, now);
    if (ring.value > 0) {
      ctx.strokeStyle = C.gold;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(cx, rcy, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ring.value);
      ctx.stroke();
      ctx.lineCap = 'butt';
    }
    const pop = easeOut(clamp((now - this.resultAt - 300) / 700));
    ctx.save();
    ctx.translate(cx, rcy + 2);
    const ps = changed ? 0.7 + pop * 0.3 : 0.92 + pop * 0.08;
    ctx.scale(ps, ps);
    emblem(ctx, r.tier, tierColor, 0, 0, 92);
    ctx.restore();
    this.text(r.tier.toUpperCase(), cx, S.y + 348, { font: F.tier, color: C.text, spacing: 4, align: 'center' });
    this.text(note, cx, S.y + 374, {
      font: F.small,
      color: promoted ? C.gold : changed ? C.loss : C.muted,
      spacing: 2.2,
      align: 'center',
    });

    const from = Math.max(0, r.before ?? r.rating - r.delta);
    const count = tween(from, r.rating, this.resultAt + 600, 1200, now);
    const kd = (r.deaths > 0 ? r.kills / r.deaths : r.kills).toFixed(2);
    const gain = r.delta >= 0;
    const tiles: [string, string, string][] = [
      ['Points', `${Math.round(count.value)}`, C.gold],
      ['Change', `${gain ? '+' : ''}${r.delta}`, gain ? C.gain : C.loss],
      ['Kills', String(r.kills), C.text],
      ['Deaths', String(r.deaths), C.text],
      ['K/D', kd, C.text],
    ];
    if (r.coins) tiles.push(['Coins', `+${r.coins}`, C.gold]);
    const L = S.x + 40;
    const W = S.w - 80;
    const tg = 8;
    const tW = (W - tg * (tiles.length - 1)) / tiles.length;
    const ty = S.y + 406;
    tiles.forEach(([lab, val, color], i) => {
      const x = L + i * (tW + tg);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.035)';
      ctx.fillRect(x, ty, tW, 84);
      const vw = this.text(val, x + tW / 2, ty + 34, { font: F.tile, color, align: 'center' });
      if (lab === 'Points' || lab === 'Change')
        this.text('PTS', x + tW / 2 + vw / 2 + 4, ty + 38, { font: F.small, color: C.faint, spacing: 1.4 });
      this.text(lab.toUpperCase(), x + tW / 2, ty + 62, { font: F.small, color: C.faint, spacing: 2, align: 'center' });
    });

    const by = S.y + 528;
    this.bar(L, by, W, 4, ring.value, C.gold, 'rgba(255, 255, 255, 0.08)');
    this.text(`${Math.round(ring.value * 100)}%`, L, by + 24, { font: F.pctB, color: C.gold });
    this.text(r.nextTier ? `${toNext} pts to ${r.nextTier}` : 'Top rank', L + W, by + 24, {
      font: F.pct,
      color: C.muted,
      align: 'right',
    });
    ctx.restore();
    if (count.done && ring.done && pop >= 1 && line >= 1) wake = Infinity;
    return wake;
  }
}
