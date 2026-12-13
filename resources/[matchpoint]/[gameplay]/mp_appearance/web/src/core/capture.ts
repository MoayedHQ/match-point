import { nui } from './nui';

const SIZE = 256;
const QUALITY = 0.86;
const WORK = 768;
const KEY_HARD = 0.1;
const KEY_SOFT = 0.2;
const MIN_AREA = 600;
const MIN_SHARE = 0.03;
const SOLID = 96;
const RETRIES = 4;
const PADDING = 0.08;

const VERTEX = `
attribute vec2 a_position;
attribute vec2 a_texcoord;
varying vec2 v_texcoord;
void main() {
  gl_Position = vec4(a_position, 0.0, 1.0);
  v_texcoord = a_texcoord;
}`;

const FRAGMENT = `
varying highp vec2 v_texcoord;
uniform sampler2D u_texture;
void main() {
  gl_FragColor = texture2D(u_texture, v_texcoord);
}`;

interface GameView {
  canvas: HTMLCanvasElement;
  draw: () => void;
}

let view: GameView | null = null;
let overlay: HTMLDivElement | null = null;

function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type)!;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return shader;
}

function createGameView(): GameView | null {
  const canvas = document.createElement('canvas');
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  const gl = canvas.getContext('webgl', {
    antialias: false,
    depth: false,
    stencil: false,
    alpha: false,
    preserveDrawingBuffer: true,
    failIfMajorPerformanceCaveat: false,
  });
  if (!gl) return null;

  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 255, 255]));
  gl.texParameterf(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameterf(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameterf(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameterf(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameterf(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
  gl.texParameterf(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  gl.texParameterf(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  const program = gl.createProgram()!;
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, VERTEX));
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, FRAGMENT));
  gl.linkProgram(program);
  gl.useProgram(program);

  const positions = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, positions);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const aPosition = gl.getAttribLocation(program, 'a_position');
  gl.enableVertexAttribArray(aPosition);
  gl.vertexAttribPointer(aPosition, 2, gl.FLOAT, false, 0, 0);

  const texcoords = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, texcoords);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const aTexcoord = gl.getAttribLocation(program, 'a_texcoord');
  gl.enableVertexAttribArray(aTexcoord);
  gl.vertexAttribPointer(aTexcoord, 2, gl.FLOAT, false, 0, 0);

  gl.uniform1i(gl.getUniformLocation(program, 'u_texture'), 0);
  gl.viewport(0, 0, canvas.width, canvas.height);

  return {
    canvas,
    draw: () => {
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.finish();
    },
  };
}

function nextFrame() {
  return new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
}

function grab(target: GameView) {
  const side = Math.min(target.canvas.width, target.canvas.height);
  const sx = (target.canvas.width - side) / 2;
  const sy = (target.canvas.height - side) / 2;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = WORK;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(target.canvas, sx, sy, side, side, 0, 0, WORK, WORK);
  return { canvas, ctx, image: ctx.getImageData(0, 0, WORK, WORK) };
}

function isolate(image: ImageData) {
  const px = image.data;
  const corners = [0, WORK - 1, WORK * (WORK - 1), WORK * WORK - 1];
  let kr = 0;
  let kg = 0;
  let kb = 0;
  for (const corner of corners) {
    const i = corner * 4;
    const sum = px[i] + px[i + 1] + px[i + 2] || 1;
    if (px[i + 1] / sum < 0.6) return 'retry' as const;
    kr += px[i] / sum;
    kg += px[i + 1] / sum;
    kb += px[i + 2] / sum;
  }
  kr /= corners.length;
  kg /= corners.length;
  kb /= corners.length;

  for (let i = 0; i < px.length; i += 4) {
    const sum = px[i] + px[i + 1] + px[i + 2];
    if (sum < 24) continue;
    const dr = px[i] / sum - kr;
    const dg = px[i + 1] / sum - kg;
    const db = px[i + 2] / sum - kb;
    const distance = Math.sqrt(dr * dr + dg * dg + db * db);
    if (distance <= KEY_HARD) {
      px[i + 3] = 0;
    } else if (distance < KEY_SOFT) {
      px[i + 3] = Math.min(px[i + 3], Math.round(((distance - KEY_HARD) / (KEY_SOFT - KEY_HARD)) * 255));
      px[i + 1] = Math.min(px[i + 1], Math.max(px[i], px[i + 2]));
    }
  }

  const total = WORK * WORK;
  const labels = new Int32Array(total);
  const sizes: number[] = [0];
  const stack: number[] = [];
  for (let start = 0; start < total; start += 1) {
    if (labels[start] !== 0 || px[start * 4 + 3] < SOLID) continue;
    const label = sizes.length;
    let size = 0;
    labels[start] = label;
    stack.push(start);
    while (stack.length) {
      const p = stack.pop()!;
      size += 1;
      const x = p % WORK;
      if (x > 0 && labels[p - 1] === 0 && px[(p - 1) * 4 + 3] >= SOLID) {
        labels[p - 1] = label;
        stack.push(p - 1);
      }
      if (x < WORK - 1 && labels[p + 1] === 0 && px[(p + 1) * 4 + 3] >= SOLID) {
        labels[p + 1] = label;
        stack.push(p + 1);
      }
      if (p >= WORK && labels[p - WORK] === 0 && px[(p - WORK) * 4 + 3] >= SOLID) {
        labels[p - WORK] = label;
        stack.push(p - WORK);
      }
      if (p < total - WORK && labels[p + WORK] === 0 && px[(p + WORK) * 4 + 3] >= SOLID) {
        labels[p + WORK] = label;
        stack.push(p + WORK);
      }
    }
    sizes.push(size);
  }

  const largest = sizes.reduce((a, b) => (b > a ? b : a), 0);
  if (largest < MIN_AREA) return null;
  const keep = Math.max(MIN_AREA, largest * MIN_SHARE);

  let minX = WORK;
  let minY = WORK;
  let maxX = -1;
  let maxY = -1;
  for (let p = 0; p < total; p += 1) {
    const label = labels[p];
    if (label === 0) {
      if (px[p * 4 + 3] !== 0 && !nearKept(labels, sizes, keep, p)) px[p * 4 + 3] = 0;
      continue;
    }
    if (sizes[label] < keep) {
      px[p * 4 + 3] = 0;
      continue;
    }
    const x = p % WORK;
    const y = (p - x) / WORK;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  if (maxX < 0) return null;
  return { minX, minY, maxX, maxY };
}

function nearKept(labels: Int32Array, sizes: number[], keep: number, p: number) {
  const x = p % WORK;
  const y = (p - x) / WORK;
  for (let dy = -2; dy <= 2; dy += 1) {
    const ny = y + dy;
    if (ny < 0 || ny >= WORK) continue;
    for (let dx = -2; dx <= 2; dx += 1) {
      const nx = x + dx;
      if (nx < 0 || nx >= WORK) continue;
      const label = labels[ny * WORK + nx];
      if (label !== 0 && sizes[label] >= keep) return true;
    }
  }
  return false;
}

interface Circle {
  x: number;
  y: number;
  r: number;
}

function erase(image: ImageData, circles: Circle[], width: number, height: number) {
  const px = image.data;
  const side = Math.min(width, height);
  const offsetX = (width - side) / 2;
  const offsetY = (height - side) / 2;
  const scale = WORK / side;
  for (const circle of circles) {
    const cx = (circle.x * width - offsetX) * scale;
    const cy = (circle.y * height - offsetY) * scale;
    const radius = circle.r * height * scale;
    const x0 = Math.max(0, Math.floor(cx - radius - 2));
    const x1 = Math.min(WORK - 1, Math.ceil(cx + radius + 2));
    const y0 = Math.max(0, Math.floor(cy - radius - 2));
    const y1 = Math.min(WORK - 1, Math.ceil(cy + radius + 2));
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        const distance = Math.hypot(x - cx, y - cy) - radius;
        if (distance >= 2) continue;
        const i = (y * WORK + x) * 4 + 3;
        px[i] = distance <= 0 ? 0 : Math.min(px[i], Math.round((distance / 2) * 255));
      }
    }
  }
}

async function shoot(key: string, mask?: Circle[], minSize = 0) {
  view ??= createGameView();
  if (!view) return nui('capture', { key, image: null });

  await nextFrame();
  await nextFrame();
  view.draw();
  let shot = grab(view);
  if (mask?.length) erase(shot.image, mask, view.canvas.width, view.canvas.height);
  let box = isolate(shot.image);
  for (let attempt = 0; box === 'retry' && attempt < RETRIES; attempt += 1) {
    for (let i = 0; i < 8; i += 1) await nextFrame();
    view.draw();
    shot = grab(view);
    if (mask?.length) erase(shot.image, mask, view.canvas.width, view.canvas.height);
    box = isolate(shot.image);
  }
  if (!box || box === 'retry') return nui('capture', { key, image: null });
  const width = box.maxX - box.minX + 1;
  const height = box.maxY - box.minY + 1;
  if (Math.max(width, height) < minSize) return nui('capture', { key, image: null });
  shot.ctx.putImageData(shot.image, 0, 0);

  const side = Math.max(width, height) * (1 + PADDING * 2);
  const cx = (box.minX + box.maxX + 1) / 2;
  const cy = (box.minY + box.maxY + 1) / 2;

  const out = document.createElement('canvas');
  out.width = out.height = SIZE;
  const ctx = out.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(shot.canvas, cx - side / 2, cy - side / 2, side, side, 0, 0, SIZE, SIZE);

  const url = out.toDataURL('image/webp', QUALITY);
  const image = url.startsWith('data:image/webp;base64,') ? url.slice(23) : null;
  return nui('capture', { key, image });
}

function status(text: string | null) {
  if (!text) {
    overlay?.remove();
    overlay = null;
    return;
  }
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.style.cssText =
      "position:fixed;left:32px;bottom:32px;padding:12px 18px;border:1px solid #302c30;border-left:3px solid #e6192e;background:#121113;color:#f5f5f5;font:600 18px 'Barlow Semi Condensed',sans-serif;letter-spacing:0.04em;z-index:9999";
    document.body.appendChild(overlay);
  }
  overlay.textContent = text;
}

window.addEventListener('message', (event: MessageEvent) => {
  const message = event.data as {
    app?: string;
    type?: string;
    key?: string;
    mask?: Circle[];
    minSize?: number;
    label?: string;
    done?: number;
    total?: number;
    saved?: number;
    failed?: number;
  };
  if (!message || message.app !== 'capture') return;
  if (message.type === 'shot' && typeof message.key === 'string') {
    void shoot(
      message.key,
      Array.isArray(message.mask) ? message.mask : undefined,
      typeof message.minSize === 'number' ? message.minSize : 0,
    );
  } else if (message.type === 'progress') {
    status(`Capturing ${message.label ?? ''}  ${message.done ?? 0} / ${message.total ?? 0}`);
  } else if (message.type === 'done') {
    status(`Capture finished: ${message.saved ?? 0} saved, ${message.failed ?? 0} failed`);
    window.setTimeout(() => status(null), 6000);
    view = null;
  }
});
