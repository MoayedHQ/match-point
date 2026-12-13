import { FONT, clamp, easeOut, font, isRtl } from '../../canvas/paint';
import { Surface, type Rect } from '../../canvas/surface';

interface InvitePayload {
  name?: unknown;
  avatar?: unknown;
  seconds?: unknown;
  accept?: unknown;
  decline?: unknown;
}

const F = {
  label: font(700, 12, FONT.cond),
  name: font(400, 26, FONT.display),
  body: font(500, 15, FONT.text),
  key: font(700, 13, FONT.cond),
  action: font(700, 13, FONT.cond),
  time: font(600, 13, FONT.cond),
  initial: font(400, 26, FONT.display),
};

const FONTS = Object.values(F);
const W = 468;
const H = 150;
const TOP = 46;

export class InviteScene extends Surface {
  private readonly name: string;
  private readonly avatar: string | null;
  private readonly seconds: number;
  private readonly accept: string;
  private readonly decline: string;
  private readonly openedAt = Date.now();

  constructor(canvas: HTMLCanvasElement, payload: unknown) {
    super(canvas, false, FONTS);
    const data = (payload ?? {}) as InvitePayload;
    this.name = String(data.name ?? 'Player').slice(0, 32);
    const avatar = typeof data.avatar === 'string' ? data.avatar : '';
    this.avatar = /^https:\/\/cdn\.discordapp\.com\//.test(avatar) ? avatar : null;
    this.seconds = clamp(Number(data.seconds) || 60, 5, 300);
    this.accept = String(data.accept ?? 'Y')
      .slice(0, 6)
      .toUpperCase();
    this.decline = String(data.decline ?? 'N')
      .slice(0, 6)
      .toUpperCase();
    this.every(() => this.invalidate(), 250);
    this.invalidate();
  }

  private round(r: Rect, radius: number) {
    const ctx = this.ctx;
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') ctx.roundRect(r.x, r.y, r.w, r.h, radius);
    else ctx.rect(r.x, r.y, r.w, r.h);
  }

  private keycap(label: string, x: number, cy: number, primary: boolean) {
    const ctx = this.ctx;
    const w = Math.max(26, this.width(F.key, label) + 16);
    const r: Rect = { x, y: cy - 13, w, h: 26 };
    ctx.fillStyle = primary ? 'rgba(13, 12, 14, 0.34)' : '#0D0C0E';
    this.round(r, 6);
    ctx.fill();
    ctx.strokeStyle = primary ? 'rgba(255, 255, 255, 0.32)' : '#302C30';
    ctx.lineWidth = 1;
    this.round({ x: r.x + 0.5, y: r.y + 0.5, w: r.w - 1, h: r.h - 1 }, 6);
    ctx.stroke();
    this.text(label, x + w / 2, cy + 1, { font: F.key, color: '#F5F5F5', align: 'center' });
    return w;
  }

  private action(key: string, label: string, r: Rect, primary: boolean) {
    const ctx = this.ctx;
    ctx.save();
    this.round(r, 8);
    ctx.clip();
    if (primary) {
      const fill = ctx.createLinearGradient(r.x, r.y, r.x + r.w, r.y + r.h);
      fill.addColorStop(0, '#C41024');
      fill.addColorStop(1, '#780B18');
      ctx.fillStyle = fill;
      ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.fillStyle = 'rgba(45, 0, 8, 0.38)';
      for (const [off, w] of [
        [50, 18],
        [22, 9],
      ]) {
        const x = r.x + r.w - off;
        ctx.beginPath();
        ctx.moveTo(x, r.y);
        ctx.lineTo(x + w, r.y);
        ctx.lineTo(x + w - r.h * 0.9, r.y + r.h);
        ctx.lineTo(x - r.h * 0.9, r.y + r.h);
        ctx.closePath();
        ctx.fill();
      }
    } else {
      ctx.fillStyle = '#1E1C1F';
      ctx.fillRect(r.x, r.y, r.w, r.h);
    }
    ctx.restore();
    ctx.strokeStyle = primary ? '#FF3548' : '#302C30';
    ctx.lineWidth = 1;
    this.round({ x: r.x + 0.5, y: r.y + 0.5, w: r.w - 1, h: r.h - 1 }, 8);
    ctx.stroke();
    const cy = r.y + r.h / 2;
    const kw = this.keycap(key, r.x + 8, cy, primary);
    this.text(label, r.x + 8 + kw + 12, cy + 1, {
      font: F.action,
      color: primary ? '#F5F5F5' : '#B3B0B4',
      spacing: 1.6,
    });
  }

  protected draw(now: number) {
    const ctx = this.ctx;
    const t = easeOut(clamp((now - this.openedAt) / 360));
    const left = clamp(1 - (now - this.openedAt) / (this.seconds * 1000));
    const P: Rect = { x: (this.vw - W) / 2, y: TOP - (1 - t) * 40, w: W, h: H };
    ctx.save();
    ctx.globalAlpha = t;

    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 28;
    ctx.shadowOffsetY = 10;
    ctx.fillStyle = '#181719';
    this.round(P, 14);
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    ctx.save();
    this.round(P, 14);
    ctx.clip();
    const wash = ctx.createLinearGradient(P.x, P.y, P.x + P.w * 0.7, P.y + P.h);
    wash.addColorStop(0, 'rgba(69, 10, 18, 0.7)');
    wash.addColorStop(1, 'rgba(69, 10, 18, 0)');
    ctx.fillStyle = wash;
    ctx.fillRect(P.x, P.y, P.w, P.h);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.fillRect(P.x, P.y + P.h - 3, P.w, 3);
    ctx.fillStyle = '#E6192E';
    ctx.fillRect(P.x, P.y + P.h - 3, P.w * left, 3);
    ctx.restore();
    ctx.strokeStyle = '#302C30';
    ctx.lineWidth = 1;
    this.round({ x: P.x + 0.5, y: P.y + 0.5, w: P.w - 1, h: P.h - 1 }, 14);
    ctx.stroke();

    const ax = P.x + 22;
    const ay = P.y + 20;
    const size = 54;
    const face = this.avatar ? this.image(this.avatar) : null;
    ctx.save();
    ctx.beginPath();
    ctx.arc(ax + size / 2, ay + size / 2, size / 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#262326';
    ctx.fillRect(ax, ay, size, size);
    if (face) ctx.drawImage(face, ax, ay, size, size);
    ctx.restore();
    if (!face)
      this.text((Array.from(this.name)[0] ?? '?').toUpperCase(), ax + size / 2, ay + size / 2 + 2, {
        font: F.initial,
        color: '#F5F5F5',
        align: 'center',
      });
    ctx.strokeStyle = 'rgba(255, 53, 72, 0.7)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ax + size / 2, ay + size / 2, size / 2, 0, Math.PI * 2);
    ctx.stroke();

    const tx = ax + size + 16;
    ctx.fillStyle = '#E6192E';
    ctx.beginPath();
    ctx.arc(tx + 3, P.y + 28, 3, 0, Math.PI * 2);
    ctx.fill();
    this.text('PARTY INVITE', tx + 14, P.y + 29, { font: F.label, color: '#FF3548', spacing: 2.4 });
    this.text(`${Math.max(0, Math.ceil(left * this.seconds))}s`, P.x + P.w - 22, P.y + 29, {
      font: F.time,
      color: '#777378',
      align: 'right',
    });
    this.text(this.name, tx, P.y + 54, {
      font: F.name,
      color: '#F5F5F5',
      max: P.w - (tx - P.x) - 22,
      rtl: isRtl(this.name),
      align: 'left',
    });
    this.text('invited you to join their party', tx, P.y + 78, { font: F.body, color: '#B3B0B4' });

    const by = P.y + 98;
    const gap = 10;
    const bw = (P.w - 44 - gap) / 2;
    this.action(this.accept, 'ACCEPT', { x: P.x + 22, y: by, w: bw, h: 36 }, true);
    this.action(this.decline, 'DECLINE', { x: P.x + 22 + bw + gap, y: by, w: bw, h: 36 }, false);
    ctx.restore();
    return t < 1 ? 0 : 250;
  }
}
