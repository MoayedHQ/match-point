import { onBrand } from '../core/brand';
import { onLang } from '../core/i18n';
import { clamp, clearMeasure, drawText, measure, type Ctx, type TextStyle } from './paint';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Zone extends Rect {
  id: string;
  cursor?: string;
  click?: (x: number, y: number) => void;
  press?: () => void;
  wheel?: (dy: number) => void;
}

export interface Seg {
  text: string;
  font: string;
  color: string;
}

export const BASE_W = 1920;
export const BASE_H = 1080;

export abstract class Surface {
  protected readonly ctx: Ctx;
  protected scale = 1;
  protected dpr = 1;
  protected vw = BASE_W;
  protected vh = BASE_H;
  protected zones: Zone[] = [];
  protected hover: string | null = null;
  protected pressed: string | null = null;
  protected mouse = { x: -1e4, y: -1e4 };
  protected fontEpoch = 0;
  protected disposed = false;

  private raf = 0;
  private timer = 0;
  private readonly cleanup: (() => void)[] = [];
  private readonly images = new Map<string, HTMLImageElement | null>();
  private readonly boxes = new Map<HTMLElement, string>();

  constructor(
    protected readonly canvas: HTMLCanvasElement,
    interactive: boolean,
    fonts: string[],
  ) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is not available');
    this.ctx = ctx;
    rounded(ctx);
    this.resize();
    canvas.style.pointerEvents = interactive ? 'auto' : 'none';

    this.listen(window, 'resize', () => {
      this.resize();
      this.invalidate();
    });
    if (interactive) {
      this.listen(canvas, 'mousemove', (e) => this.onMove(e as MouseEvent));
      this.listen(canvas, 'mouseleave', () => {
        this.mouse = { x: -1e4, y: -1e4 };
        this.updateHover();
      });
      this.listen(canvas, 'mousedown', (e) => this.onDown(e as MouseEvent));
      this.listen(window, 'mouseup', (e) => this.onUp(e as MouseEvent));
      this.listen(canvas, 'contextmenu', (e) => e.preventDefault());
      this.listen(canvas, 'wheel', (e) => this.onWheel(e as WheelEvent), { passive: false });
    }

    this.cleanup.push(onLang(() => this.refreshFonts()) as () => void);
    this.cleanup.push(onBrand(() => this.invalidate()));

    const set = document.fonts;
    if (set) {
      Promise.all(fonts.map((f) => set.load(f).catch(() => []))).then(() => this.refreshFonts());
      this.listen(set, 'loadingdone', () => this.refreshFonts());
    }
  }

  protected abstract draw(now: number): number;

  protected onRelease(): void {}

  protected zoom() {
    return 1;
  }

  dispose() {
    this.disposed = true;
    window.cancelAnimationFrame(this.raf);
    window.clearTimeout(this.timer);
    for (const off of this.cleanup) off();
  }

  protected listen(
    target: EventTarget,
    type: string,
    fn: (e: Event) => void,
    options?: boolean | AddEventListenerOptions,
  ) {
    target.addEventListener(type, fn, options);
    this.cleanup.push(() => target.removeEventListener(type, fn, options));
  }

  protected later(fn: () => void, ms: number) {
    const id = window.setTimeout(() => {
      if (!this.disposed) fn();
    }, ms);
    this.cleanup.push(() => window.clearTimeout(id));
    return id;
  }

  protected every(fn: () => void, ms: number) {
    const id = window.setInterval(() => {
      if (!this.disposed) fn();
    }, ms);
    this.cleanup.push(() => window.clearInterval(id));
    return id;
  }

  private refreshFonts() {
    if (this.disposed) return;
    clearMeasure();
    this.fontEpoch += 1;
    this.invalidate();
  }

  private resize() {
    this.dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    this.scale = Math.min(w / BASE_W, h / BASE_H) * this.zoom();
    this.vw = w / this.scale;
    this.vh = h / this.scale;
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.boxes.clear();
  }

  invalidate = () => {
    if (this.raf || this.disposed) return;
    window.clearTimeout(this.timer);
    this.timer = 0;
    this.raf = window.requestAnimationFrame(this.frame);
  };

  private frame = () => {
    this.raf = 0;
    if (this.disposed) return;
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(this.dpr * this.scale, 0, 0, this.dpr * this.scale, 0, 0);
    ctx.globalAlpha = 1;
    this.zones = [];
    let wake = this.draw(Date.now());
    const z = this.hit(this.mouse.x, this.mouse.y);
    if ((z?.id ?? null) !== this.hover) {
      this.hover = z?.id ?? null;
      this.canvas.style.cursor = z?.cursor ?? 'default';
      wake = 0;
    }
    if (wake <= 16) this.invalidate();
    else if (Number.isFinite(wake)) this.timer = window.setTimeout(this.invalidate, wake);
  };

  protected zone(zone: Zone) {
    this.zones.push(zone);
  }

  protected hit(x: number, y: number) {
    for (let i = this.zones.length - 1; i >= 0; i -= 1) {
      const z = this.zones[i];
      if (x >= z.x && x < z.x + z.w && y >= z.y && y < z.y + z.h) return z;
    }
    return null;
  }

  protected isHover(id: string) {
    return this.hover === id;
  }

  private point(e: MouseEvent) {
    return { x: e.clientX / this.scale, y: e.clientY / this.scale };
  }

  private updateHover() {
    const z = this.hit(this.mouse.x, this.mouse.y);
    this.canvas.style.cursor = z?.cursor ?? 'default';
    const id = z?.id ?? null;
    if (id !== this.hover) {
      this.hover = id;
      if (this.pressed && this.pressed !== id) this.release();
      this.invalidate();
    }
  }

  private onMove(e: MouseEvent) {
    this.mouse = this.point(e);
    this.updateHover();
  }

  private onDown(e: MouseEvent) {
    if (e.button !== 0) return;
    e.preventDefault();
    this.mouse = this.point(e);
    const z = this.hit(this.mouse.x, this.mouse.y);
    this.pressed = z?.id ?? null;
    z?.press?.();
    this.focusAfterDown(z);
    this.invalidate();
  }

  protected focusAfterDown(_zone: Zone | null): void {}

  private onUp(e: MouseEvent) {
    if (e.button !== 0) return;
    const id = this.pressed;
    this.release();
    if (!id) return;
    const { x, y } = this.point(e);
    const z = this.hit(x, y);
    if (z && z.id === id) z.click?.(x, y);
    this.invalidate();
  }

  private release() {
    if (this.pressed === null) return;
    this.pressed = null;
    this.onRelease();
  }

  private onWheel(e: WheelEvent) {
    e.preventDefault();
    const { x, y } = this.point(e);
    const dy = e.deltaMode === 1 ? e.deltaY * 20 : e.deltaY;
    for (let i = this.zones.length - 1; i >= 0; i -= 1) {
      const z = this.zones[i];
      if (x < z.x || x >= z.x + z.w || y < z.y || y >= z.y + z.h) continue;
      if (z.wheel) {
        z.wheel(dy);
        this.invalidate();
        return;
      }
    }
  }

  protected image(url?: string | null) {
    if (!url) return null;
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

  protected place(el: HTMLElement, box: Rect | null) {
    const s = this.scale;
    const key = box
      ? `${Math.round(box.x * s)},${Math.round(box.y * s)},${Math.round(box.w * s)},${Math.round(box.h * s)}`
      : 'off';
    if (this.boxes.get(el) === key) return;
    this.boxes.set(el, key);
    const r = box ?? { x: -100, y: -100, w: 1, h: 1 };
    el.style.left = `${r.x * s}px`;
    el.style.top = `${r.y * s}px`;
    el.style.width = `${r.w * s}px`;
    el.style.height = `${r.h * s}px`;
  }

  protected text(value: string, x: number, y: number, style: TextStyle) {
    return drawText(this.ctx, value, x, y, style);
  }

  protected width(font: string, value: string, spacing = 0) {
    return measure(this.ctx, font, value, spacing);
  }

  protected rich(segs: Seg[], x: number, y: number, max: number, lineH: number) {
    const ctx = this.ctx;
    const tokens: { text: string; font: string; color: string; w: number; space: boolean }[] = [];
    for (const seg of segs) {
      for (const part of seg.text.split(/(\s+)/)) {
        if (!part) continue;
        tokens.push({
          text: part,
          font: seg.font,
          color: seg.color,
          w: measure(ctx, seg.font, part),
          space: !part.trim(),
        });
      }
    }
    let line = 0;
    let cx = 0;
    for (const t of tokens) {
      if (t.space) {
        if (cx > 0) cx += t.w;
        continue;
      }
      if (cx > 0 && cx + t.w > max) {
        line += 1;
        cx = 0;
      }
      drawText(ctx, t.text, x + cx, y + line * lineH + lineH / 2, { font: t.font, color: t.color });
      cx += t.w;
    }
    return (line + 1) * lineH;
  }

  protected cover(img: CanvasImageSource & { width: number; height: number }, r: Rect, opacity: number) {
    const ctx = this.ctx;
    const k = Math.max(r.w / img.width, r.h / img.height);
    const w = img.width * k;
    const h = img.height * k;
    ctx.save();
    ctx.globalAlpha *= opacity;
    ctx.beginPath();
    ctx.rect(r.x, r.y, r.w, r.h);
    ctx.clip();
    ctx.drawImage(img, r.x + (r.w - w) / 2, r.y + (r.h - h) / 2, w, h);
    ctx.restore();
  }

  protected bar(x: number, y: number, w: number, h: number, part: number, color: string, track: string) {
    const ctx = this.ctx;
    ctx.fillStyle = track;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w * clamp(part), h);
  }
}

export function tween(from: number, to: number, start: number, duration: number, now: number) {
  const t = clamp((now - start) / duration);
  return { value: from + (to - from) * (1 - (1 - t) ** 3), done: t >= 1 };
}

function corner(w: number, h: number) {
  const side = Math.min(Math.abs(w), Math.abs(h));
  if (side < 2) return 0;
  if (side <= 6) return side / 2;
  return Math.min(8, side / 4);
}

function rounded(ctx: CanvasRenderingContext2D) {
  if (typeof ctx.roundRect !== 'function') return;
  const fillRect = ctx.fillRect.bind(ctx);
  const strokeRect = ctx.strokeRect.bind(ctx);
  const rect = ctx.rect.bind(ctx);
  ctx.fillRect = (x: number, y: number, w: number, h: number) => {
    const r = corner(w, h);
    if (!r || w <= 0 || h <= 0) {
      fillRect(x, y, w, h);
      return;
    }
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fill();
  };
  ctx.strokeRect = (x: number, y: number, w: number, h: number) => {
    const r = corner(w, h);
    if (!r || w <= 0 || h <= 0) {
      strokeRect(x, y, w, h);
      return;
    }
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.stroke();
  };
  ctx.rect = (x: number, y: number, w: number, h: number) => {
    const r = corner(w, h);
    if (!r || w <= 0 || h <= 0) {
      rect(x, y, w, h);
      return;
    }
    ctx.roundRect(x, y, w, h, r);
  };
}
