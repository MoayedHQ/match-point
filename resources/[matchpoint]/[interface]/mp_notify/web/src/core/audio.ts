import infoUrl from '../assets/sounds/info.ogg';
import successUrl from '../assets/sounds/success.ogg';
import warningUrl from '../assets/sounds/warning.ogg';
import errorUrl from '../assets/sounds/error.ogg';

export type SoundName =
  | 'hover'
  | 'select'
  | 'navigate'
  | 'open'
  | 'close'
  | 'confirm'
  | 'cancel'
  | 'success'
  | 'error'
  | 'drop'
  | 'gulp'
  | 'shield';

interface Tone {
  freq: number;
  to?: number;
  start: number;
  duration: number;
  type?: OscillatorType;
  gain?: number;
}
interface Noise {
  start: number;
  duration: number;
  gain: number;
  filter: BiquadFilterType;
  freq: number;
  to?: number;
}
interface Recipe {
  tones: Tone[];
  noise?: Noise[];
  throttle: number;
}

const RECIPES: Record<SoundName, Recipe> = {
  hover: {
    tones: [{ freq: 2100, to: 1700, start: 0, duration: 0.03, gain: 0.1 }],
    noise: [{ start: 0, duration: 0.012, gain: 0.05, filter: 'highpass', freq: 5000 }],
    throttle: 60,
  },
  select: {
    tones: [
      { freq: 720, to: 1080, start: 0, duration: 0.07, type: 'triangle', gain: 0.3 },
      { freq: 1440, to: 2160, start: 0, duration: 0.05, gain: 0.08 },
    ],
    noise: [{ start: 0, duration: 0.014, gain: 0.1, filter: 'highpass', freq: 3500 }],
    throttle: 50,
  },
  navigate: {
    tones: [{ freq: 600, to: 760, start: 0, duration: 0.05, type: 'triangle', gain: 0.22 }],
    noise: [{ start: 0, duration: 0.01, gain: 0.06, filter: 'highpass', freq: 4000 }],
    throttle: 45,
  },
  open: {
    tones: [
      { freq: 392, to: 587, start: 0, duration: 0.13, gain: 0.24 },
      { freq: 784, to: 1175, start: 0.05, duration: 0.16, type: 'triangle', gain: 0.14 },
    ],
    noise: [{ start: 0, duration: 0.16, gain: 0.07, filter: 'bandpass', freq: 700, to: 3200 }],
    throttle: 150,
  },
  close: {
    tones: [
      { freq: 587, to: 392, start: 0, duration: 0.12, gain: 0.22 },
      { freq: 1175, to: 784, start: 0, duration: 0.1, type: 'triangle', gain: 0.1 },
    ],
    noise: [{ start: 0, duration: 0.13, gain: 0.06, filter: 'bandpass', freq: 3200, to: 700 }],
    throttle: 150,
  },
  confirm: {
    tones: [
      { freq: 660, start: 0, duration: 0.07, type: 'triangle', gain: 0.28 },
      { freq: 990, start: 0.055, duration: 0.09, type: 'triangle', gain: 0.26 },
      { freq: 1320, start: 0.11, duration: 0.16, gain: 0.2 },
    ],
    throttle: 120,
  },
  cancel: {
    tones: [{ freq: 520, to: 340, start: 0, duration: 0.11, type: 'triangle', gain: 0.24 }],
    throttle: 120,
  },
  success: {
    tones: [
      { freq: 523, start: 0, duration: 0.1, type: 'triangle', gain: 0.26 },
      { freq: 659, start: 0.06, duration: 0.1, type: 'triangle', gain: 0.26 },
      { freq: 784, start: 0.12, duration: 0.12, type: 'triangle', gain: 0.26 },
      { freq: 1047, start: 0.18, duration: 0.28, gain: 0.24 },
      { freq: 2093, start: 0.18, duration: 0.22, gain: 0.07 },
    ],
    noise: [{ start: 0.18, duration: 0.2, gain: 0.04, filter: 'highpass', freq: 6000 }],
    throttle: 250,
  },
  error: {
    tones: [
      { freq: 233, start: 0, duration: 0.09, type: 'sawtooth', gain: 0.16 },
      { freq: 220, start: 0, duration: 0.09, type: 'triangle', gain: 0.24 },
      { freq: 175, start: 0.11, duration: 0.15, type: 'sawtooth', gain: 0.16 },
      { freq: 165, start: 0.11, duration: 0.15, type: 'triangle', gain: 0.24 },
    ],
    throttle: 250,
  },
  drop: {
    tones: [{ freq: 190, to: 90, start: 0, duration: 0.08, gain: 0.4 }],
    noise: [{ start: 0, duration: 0.02, gain: 0.12, filter: 'lowpass', freq: 1800 }],
    throttle: 60,
  },
  gulp: {
    tones: [
      { freq: 430, to: 200, start: 0, duration: 0.1, gain: 0.34 },
      { freq: 390, to: 180, start: 0.2, duration: 0.1, gain: 0.3 },
    ],
    noise: [{ start: 0, duration: 0.3, gain: 0.03, filter: 'lowpass', freq: 600 }],
    throttle: 300,
  },
  shield: {
    tones: [
      { freq: 300, to: 1200, start: 0, duration: 0.34, gain: 0.22 },
      { freq: 880, start: 0.3, duration: 0.3, type: 'triangle', gain: 0.24 },
      { freq: 1320, start: 0.3, duration: 0.34, type: 'triangle', gain: 0.18 },
      { freq: 1760, start: 0.34, duration: 0.36, gain: 0.1 },
    ],
    noise: [{ start: 0, duration: 0.34, gain: 0.06, filter: 'bandpass', freq: 500, to: 5000 }],
    throttle: 400,
  },
};

const MASTER = 0.5;
let context: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;
const lastPlayed = new Map<SoundName, number>();

function noiseSource(ctx: AudioContext) {
  if (!noiseBuffer) {
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  }
  const source = ctx.createBufferSource();
  source.buffer = noiseBuffer;
  return source;
}

export function playSound(name: SoundName) {
  const recipe = RECIPES[name];
  if (!recipe) return;
  const now = performance.now();
  if (now - (lastPlayed.get(name) ?? 0) < recipe.throttle) return;
  lastPlayed.set(name, now);
  try {
    context ??= new AudioContext();
    const ctx = context;
    if (ctx.state === 'suspended') ctx.resume().catch(() => undefined);
    const master = ctx.createGain();
    master.gain.value = MASTER;
    master.connect(ctx.destination);
    const base = ctx.currentTime + 0.005;
    let end = 0;
    for (const tone of recipe.tones) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = tone.type ?? 'sine';
      const t0 = base + tone.start;
      const t1 = t0 + tone.duration;
      osc.frequency.setValueAtTime(tone.freq, t0);
      if (tone.to) osc.frequency.exponentialRampToValueAtTime(tone.to, t1);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(tone.gain ?? 0.2, t0 + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t1);
      osc.connect(gain).connect(master);
      osc.start(t0);
      osc.stop(t1 + 0.02);
      end = Math.max(end, tone.start + tone.duration);
    }
    for (const burst of recipe.noise ?? []) {
      const source = noiseSource(ctx);
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      const t0 = base + burst.start;
      const t1 = t0 + burst.duration;
      filter.type = burst.filter;
      filter.frequency.setValueAtTime(burst.freq, t0);
      if (burst.to) filter.frequency.exponentialRampToValueAtTime(burst.to, t1);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(burst.gain, t0 + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, t1);
      source.connect(filter).connect(gain).connect(master);
      source.start(t0);
      source.stop(t1 + 0.02);
      end = Math.max(end, burst.start + burst.duration);
    }
    window.setTimeout(() => master.disconnect(), (end + 0.2) * 1000);
  } catch {}
}

export type ChimeName = 'info' | 'success' | 'warning' | 'error';

interface Note {
  freq: number;
  at: number;
  length: number;
  gain: number;
}

const CHIMES: Record<ChimeName, { notes: Note[]; thud?: number }> = {
  info: {
    notes: [
      { freq: 783.99, at: 0, length: 0.5, gain: 0.5 },
      { freq: 1174.66, at: 0.09, length: 0.75, gain: 0.46 },
    ],
  },
  success: {
    notes: [
      { freq: 1046.5, at: 0, length: 0.4, gain: 0.42 },
      { freq: 1318.51, at: 0.075, length: 0.45, gain: 0.42 },
      { freq: 1567.98, at: 0.15, length: 0.85, gain: 0.44 },
    ],
  },
  warning: {
    notes: [
      { freq: 880, at: 0, length: 0.3, gain: 0.48 },
      { freq: 880, at: 0.15, length: 0.6, gain: 0.48 },
    ],
  },
  error: {
    notes: [
      { freq: 659.25, at: 0, length: 0.35, gain: 0.46 },
      { freq: 523.25, at: 0.12, length: 0.7, gain: 0.46 },
    ],
    thud: 0.3,
  },
};

const PARTIALS: [number, number, number][] = [
  [1, 1, 1],
  [2, 0.32, 0.55],
  [3.01, 0.1, 0.3],
  [4.18, 0.045, 0.18],
];

let lastChime = 0;

export function playChime(name: ChimeName) {
  const chime = CHIMES[name];
  if (!chime) return;
  const stamp = performance.now();
  if (stamp - lastChime < 140) return;
  lastChime = stamp;
  try {
    context ??= new AudioContext();
    const ctx = context;
    if (ctx.state === 'suspended') ctx.resume().catch(() => undefined);
    const out = ctx.createGain();
    out.gain.value = 0.34;
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 7000;
    const echo = ctx.createDelay(0.5);
    echo.delayTime.value = 0.11;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.26;
    const wet = ctx.createGain();
    wet.gain.value = 0.2;
    tone.connect(out);
    tone.connect(echo);
    echo.connect(feedback).connect(echo);
    echo.connect(wet).connect(out);
    out.connect(ctx.destination);

    const base = ctx.currentTime + 0.01;
    let end = 0;
    for (const note of chime.notes) {
      const t0 = base + note.at;
      for (const [ratio, level, life] of PARTIALS) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const t1 = t0 + note.length * life;
        osc.type = 'sine';
        osc.frequency.value = note.freq * ratio;
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.exponentialRampToValueAtTime(note.gain * level, t0 + 0.004);
        gain.gain.exponentialRampToValueAtTime(0.0001, t1);
        osc.connect(gain).connect(tone);
        osc.start(t0);
        osc.stop(t1 + 0.02);
      }
      end = Math.max(end, note.at + note.length);
    }
    if (chime.thud) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(150, base);
      osc.frequency.exponentialRampToValueAtTime(70, base + 0.14);
      gain.gain.setValueAtTime(0.0001, base);
      gain.gain.exponentialRampToValueAtTime(chime.thud, base + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, base + 0.16);
      osc.connect(gain).connect(out);
      osc.start(base);
      osc.stop(base + 0.18);
    }
    window.setTimeout(() => out.disconnect(), (end + 1.2) * 1000);
  } catch {}
}

const CLIPS: Record<ChimeName, string> = { info: infoUrl, success: successUrl, warning: warningUrl, error: errorUrl };
const clipBuffers = new Map<ChimeName, AudioBuffer | null>();
const clipLoads = new Map<ChimeName, Promise<AudioBuffer | null>>();
let lastClip = 0;

function loadClip(name: ChimeName) {
  let pending = clipLoads.get(name);
  if (!pending) {
    pending = fetch(CLIPS[name])
      .then((response) => response.arrayBuffer())
      .then((data) => {
        context ??= new AudioContext();
        return context.decodeAudioData(data);
      })
      .catch(() => null)
      .then((buffer) => {
        clipBuffers.set(name, buffer);
        return buffer;
      });
    clipLoads.set(name, pending);
  }
  return pending;
}

export function preloadNotifySounds() {
  (Object.keys(CLIPS) as ChimeName[]).forEach((name) => void loadClip(name));
}

export function playNotifySound(name: ChimeName) {
  const stamp = performance.now();
  if (stamp - lastClip < 140) return;
  lastClip = stamp;
  void loadClip(name).then((buffer) => {
    if (!buffer || !context) {
      playChime(name);
      return;
    }
    try {
      const ctx = context;
      if (ctx.state === 'suspended') ctx.resume().catch(() => undefined);
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      source.buffer = buffer;
      gain.gain.value = 0.55;
      source.connect(gain).connect(ctx.destination);
      source.onended = () => gain.disconnect();
      source.start();
    } catch {
      playChime(name);
    }
  });
}
