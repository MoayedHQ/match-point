import { useEffect, useRef, useState } from 'react';
import { call, subscribe } from '../../core/nui';
import { playSound } from '../../core/audio';
import { isAr, t, useLang } from '../../core/i18n';
import styles from './radio.module.css';

interface Member {
  src: number;
  name: string;
  talking: boolean;
}

interface RadioState {
  frequency: number;
  label?: string;
  restricted: boolean;
  members: Member[];
  talking: boolean;
  volume: number;
  last: number;
  min: number;
  max: number;
  talkKey: string;
}

const EMPTY: RadioState = {
  frequency: 0,
  restricted: false,
  members: [],
  talking: false,
  volume: 60,
  last: 10,
  min: 10,
  max: 5000,
  talkKey: 'ALT',
};

const WAVE_BARS = 4;

const OPEN_SCALE = 0.56;

const format = (tenths: number) => (tenths / 10).toFixed(1);

const parse = (text: string) => {
  const value = Number(text);
  return text !== '' && Number.isFinite(value) ? Math.round(value * 10) : NaN;
};

function Wave() {
  return (
    <div className={styles.wave}>
      {Array.from({ length: WAVE_BARS }, (_, index) => (
        <i key={index} style={{ animationDelay: `${index * 90}ms` }} />
      ))}
    </div>
  );
}

export function RadioApp() {
  useLang();
  const [radio, setRadio] = useState<RadioState>(EMPTY);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [scale, setScale] = useState(() => window.innerHeight / 1080);
  const live = useRef({ draft, radio, busy });
  live.current = { draft, radio, busy };

  useEffect(() => {
    const resize = () => setScale(window.innerHeight / 1080);
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);

  useEffect(
    () =>
      subscribe((message) => {
        if (message.app !== 'radio') return;
        if (message.type === 'open') {
          const next = { ...EMPTY, ...(message.payload as Partial<RadioState>) };
          setRadio(next);
          setDraft(format(next.frequency || next.last));
          setError(null);
          setOpen(true);
          playSound('open');
        } else if (message.type === 'close') {
          setOpen(false);
        } else if (message.action === 'state') {
          setRadio({ ...EMPTY, ...(message.payload as Partial<RadioState>) });
        }
      }),
    [],
  );

  const join = async () => {
    const { draft: text, radio: current, busy: working } = live.current;
    if (working) return;
    const tenths = parse(text);
    if (!Number.isFinite(tenths) || tenths < current.min || tenths > current.max) {
      setError(`${format(current.min)} - ${format(current.max)} ${t('only')}`);
      playSound('error');
      return;
    }
    setBusy(true);
    const result = await call('radio', 'join', { frequency: tenths });
    setBusy(false);
    if (result.ok) {
      setError(null);
      setDraft(format(tenths));
      playSound('confirm');
    } else {
      setError(t(result.error ?? 'Could not join'));
      playSound('error');
    }
  };

  const leave = async () => {
    if (live.current.busy) return;
    setBusy(true);
    await call('radio', 'leave');
    setBusy(false);
    setError(null);
    playSound('cancel');
  };

  const press = (key: string) => {
    setError(null);
    playSound('navigate');
    setDraft((text) => {
      if (key === 'DEL') return text.slice(0, -1);
      if (key === '.') return text.includes('.') || text === '' ? text : `${text}.`;
      const next = text + key;
      const [whole, decimal = ''] = next.split('.');
      if (whole.length > 3 || decimal.length > 1) return text;
      return next;
    });
  };

  const step = (amount: number) => {
    const { draft: text, radio: current } = live.current;
    const tenths = parse(text);
    const base = Number.isFinite(tenths) ? tenths : current.last;
    setDraft(format(Math.min(current.max, Math.max(current.min, base + amount))));
    setError(null);
    playSound('navigate');
  };

  const volume = (amount: number) => {
    const value = Math.min(100, Math.max(0, live.current.radio.volume + amount));
    setRadio((current) => ({ ...current, volume: value }));
    call('radio', 'volume', { value });
    playSound('navigate');
  };

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') call('radio', 'close');
      else if (event.key === 'Enter') join();
      else if (event.key === 'Backspace') press('DEL');
      else if (event.key === '.' || event.key === ',') press('.');
      else if (/^[0-9]$/.test(event.key)) press(event.key);
      else if (event.key === 'ArrowUp') step(1);
      else if (event.key === 'ArrowDown') step(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const connected = radio.frequency > 0;
  if (!open && !connected) return null;

  const speakers = radio.members.filter((member) => member.talking);
  const someoneTalking = speakers.length > 0 || radio.talking;
  const editing = open && parse(draft) !== radio.frequency;
  const shown = open ? draft : format(radio.frequency);
  const speaker = radio.talking ? t('You') : speakers[0]?.name;

  if (!open) {
    return (
      <div
        className={`${styles.badge} ${someoneTalking ? styles.badgeTalk : ''}`}
        style={{ transform: `scale(${scale})` }}
      >
        <b>{format(radio.frequency)}</b>
        <small>MHz</small>
      </div>
    );
  }

  return (
    <div className={styles.anchor} style={{ transform: `scale(${scale * OPEN_SCALE})` }}>
      <div className={styles.device}>
        <div className={`${styles.screen} ${connected ? styles.screenOn : ''}`}>
          <div className={styles.screenTop}>
            <span className={styles.status}>
              <i />
              {connected ? (radio.label ?? t(radio.restricted ? 'Restricted' : 'Connected')) : t('Offline')}
            </span>
            <span>{connected ? `${radio.members.length} ${t('online')}` : `${t('Vol')} ${radio.volume}`}</span>
          </div>
          <div className={styles.frequency}>
            <b>
              {shown || '\u00a0'}
              {editing && <u />}
            </b>
            <small>MHz</small>
          </div>
          <div className={`${styles.screenFoot} ${error ? styles.footError : ''} ${speaker ? styles.footTalk : ''}`}>
            {speaker && <Wave />}
            <span>
              {error ??
                (speaker
                  ? speaker
                  : connected
                    ? isAr()
                      ? `اضغط ${radio.talkKey} مطولا للكلام`
                      : `Hold ${radio.talkKey} to talk`
                    : t('Type a frequency'))}
            </span>
          </div>
        </div>

        <div className={styles.controls}>
          <div className={styles.row}>
            <button type="button" onClick={() => volume(-10)}>
              {t('Vol')} -
            </button>
            <button type="button" onClick={() => volume(10)}>
              {t('Vol')} +
            </button>
          </div>
          <button type="button" className={styles.connect} disabled={busy} onClick={join}>
            {t('Connect')}
          </button>
          <button type="button" className={styles.leave} disabled={busy || !connected} onClick={leave}>
            {t('Leave')}
          </button>
        </div>
      </div>
    </div>
  );
}
