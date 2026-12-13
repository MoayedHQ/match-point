import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Slider, Spinner } from '../../components/Controls';
import { Icon } from '../../components/Icon';
import { call, type Result } from '../../core/nui';
import { playSound } from '../../core/audio';
import { t, useLang } from '../../core/i18n';
import {
  CAMERAS,
  CATEGORIES,
  EYE_NAMES,
  FACE_FEATURES,
  GROUPS,
  PARENT_NAMES,
  type Appearance,
  type Category,
  type ControlKind,
  type EditorState,
} from './model';
import styles from './editor.module.css';

const ERRORS: Record<string, string> = {
  invalid_value: 'That option is not available',
  invalid_model: 'That body type is not available',
  model_load_failed: 'Could not load that body type',
  save_failed: 'Could not save, try again',
  first_time: 'Finish your character first',
  unavailable: 'The editor is not responding',
  editor_closed: 'The editor is closed',
};

const BASE_W = 1920;
const BASE_H = 1080;
const pad = (v: number) => String(v).padStart(2, '0');

interface Track {
  key: string;
  label: string;
  value: number;
  min: number;
  max: number;
  names?: string[];
  pick: (v: number) => void;
}

const run = <T,>(action: string, data?: unknown): Promise<Result<T>> => call<T>('appearance', action, data);
const percent = (v: number) => `${Math.round(v * 100)}%`;
const signed = (v: number) => `${v > 0 ? '+' : ''}${Math.round(v * 100)}`;
const isFemale = (model: string) => model.includes('_f_');

function Swatches({
  label,
  colors,
  value,
  onChange,
}: {
  label: string;
  colors?: string[];
  value: number;
  onChange: (v: number) => void;
}) {
  if (!colors?.length) return null;
  return (
    <div className={styles.block}>
      <span className={styles.blockLabel}>{t(label)}</span>
      <div className={styles.swatches}>
        {colors.map((color, index) => (
          <button
            key={index}
            type="button"
            className={`${styles.swatch} ${value === index ? styles.swatchOn : ''}`}
            style={{ background: color }}
            aria-label={`${t(label)} ${index + 1}`}
            aria-pressed={value === index}
            onClick={() => {
              if (index !== value) {
                playSound('navigate');
                onChange(index);
              }
            }}
          />
        ))}
      </div>
    </div>
  );
}

function NumberBox({ track, base, className }: { track: Track; base: number; className: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const parsed = Number.parseInt(draft, 10) - base;
    setDraft(null);
    if (Number.isFinite(parsed) && parsed >= Math.max(0, track.min) && parsed <= track.max && parsed !== track.value) {
      playSound('navigate');
      track.pick(parsed);
    }
  };
  return (
    <input
      className={className}
      inputMode="numeric"
      aria-label={`${track.label} number`}
      value={draft ?? (track.value < 0 ? '' : String(track.value + base))}
      placeholder="-"
      onChange={(e) => setDraft(e.target.value.replace(/[^0-9]/g, '').slice(0, 4))}
      onFocus={(e) => e.target.select()}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
      }}
    />
  );
}

const PAGE = 16;
const thumbCache = new Map<string, string | null>();
const thumbWaiting = new Set<string>();

function useThumbs(keys: string[]) {
  const [, redraw] = useState(0);
  const joined = keys.join(',');
  useEffect(() => {
    const missing = keys.filter((k) => !thumbCache.has(k) && !thumbWaiting.has(k));
    if (!missing.length) return;
    missing.forEach((k) => thumbWaiting.add(k));
    let alive = true;
    run<Record<string, string>>('thumbs', { keys: missing }).then((result) => {
      for (const k of missing) {
        thumbWaiting.delete(k);
        if (!result.ok) continue;
        const data = result.data?.[k];
        thumbCache.set(k, typeof data === 'string' ? `data:image/webp;base64,${data}` : null);
      }
      if (alive) redraw((n) => n + 1);
    });
    return () => {
      alive = false;
    };
  }, [joined]);
  return (key: string) => thumbCache.get(key);
}

const favoritesKey = (prefix: string) => `mp_appearance_fav_${prefix}`;

function readFavorites(prefix: string): number[] {
  try {
    const value = JSON.parse(localStorage.getItem(favoritesKey(prefix)) ?? '[]');
    return Array.isArray(value) ? value.filter((v) => Number.isInteger(v)) : [];
  } catch {
    return [];
  }
}

function RangeRow({ track, label }: { track: Track; label: string }) {
  const empty = track.max <= track.min;
  return (
    <div className={styles.rangeRow}>
      <b>{t(label)}</b>
      <span>
        {track.value < 0 ? t('None') : track.value} / {track.max}
      </span>
      <input
        type="range"
        className={styles.rangeInput}
        min={track.min}
        max={Math.max(track.max, track.min)}
        value={track.value}
        disabled={empty}
        style={
          { '--fill': `${empty ? 0 : ((track.value - track.min) / (track.max - track.min)) * 100}%` } as CSSProperties
        }
        onChange={(e) => track.pick(Number(e.target.value))}
      />
    </div>
  );
}

function ThumbGrid({
  prefix,
  style,
  color,
  onReset,
}: {
  prefix: string;
  style: Track;
  color?: Track;
  onReset?: () => void;
}) {
  const [query, setQuery] = useState('');
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [favorites, setFavorites] = useState<number[]>(() => readFavorites(prefix));
  const [page, setPage] = useState(0);

  const ids = useMemo(() => {
    const all: number[] = [];
    const wanted = query.trim();
    const favoriteSet = new Set(favorites);
    for (let v = style.min; v <= style.max; v += 1) {
      if (onlyFavorites && !favoriteSet.has(v)) continue;
      if (wanted && !(v < 0 ? 'none' : String(v)).includes(wanted.toLowerCase())) continue;
      all.push(v);
    }
    return all;
  }, [style.min, style.max, query, onlyFavorites, favorites]);

  const pages = Math.max(1, Math.ceil(ids.length / PAGE));
  const current = Math.min(page, pages - 1);

  useEffect(() => {
    const index = ids.indexOf(style.value);
    if (index >= 0) setPage(Math.floor(index / PAGE));
  }, [style.value, prefix]);

  useEffect(() => {
    setPage(0);
  }, [query, onlyFavorites]);

  const visible = ids.slice(current * PAGE, current * PAGE + PAGE);
  const thumb = useThumbs(visible.filter((v) => v >= 0).map((v) => `${prefix}_${v}`));

  const toggleFavorite = (id: number) => {
    setFavorites((list) => {
      const next = list.includes(id) ? list.filter((v) => v !== id) : [...list, id];
      localStorage.setItem(favoritesKey(prefix), JSON.stringify(next));
      return next;
    });
  };

  const turn = (delta: number) => {
    playSound('navigate');
    setPage((((current + delta) % pages) + pages) % pages);
  };

  return (
    <div className={styles.gallery}>
      <div className={styles.ranges}>
        <RangeRow track={style} label="Style" />
        {color ? (
          <RangeRow track={color} label="Color" />
        ) : (
          <RangeRow
            track={{ key: 'color', label: 'Color', value: 0, min: 0, max: 0, pick: () => undefined }}
            label="Color"
          />
        )}
      </div>
      <div className={styles.finder}>
        <label className={styles.search}>
          <Icon name="search" size={16} />
          <input
            value={query}
            maxLength={5}
            inputMode="numeric"
            placeholder={t('Search by number')}
            onChange={(e) => setQuery(e.target.value.replace(/[^0-9a-z]/gi, ''))}
          />
        </label>
        <button
          type="button"
          aria-pressed={onlyFavorites}
          className={`${styles.favFilter} ${onlyFavorites ? styles.favFilterOn : ''}`}
          onClick={() => setOnlyFavorites((v) => !v)}
          aria-label={t('Show favorites')}
        >
          <Icon name="star" size={18} />
        </button>
        {onReset && (
          <button type="button" className={styles.favFilter} onClick={onReset} aria-label="Reset">
            <Icon name="reset" size={17} />
          </button>
        )}
      </div>
      {visible.length ? (
        <div className={styles.grid}>
          {visible.map((id) => {
            const on = id === style.value;
            const src = id >= 0 ? thumb(`${prefix}_${id}`) : null;
            const favorite = favorites.includes(id);
            return (
              <div key={id} className={`${styles.tile} ${on ? styles.tileOn : ''}`}>
                <button
                  type="button"
                  className={styles.tilePick}
                  aria-pressed={on}
                  onClick={() => {
                    if (on) return;
                    playSound('navigate');
                    style.pick(id);
                  }}
                >
                  {src ? (
                    <img src={src} alt="" draggable={false} />
                  ) : (
                    <i className={styles.tileEmpty}>
                      {id < 0 ? (
                        <Icon name="x" size={26} />
                      ) : src === undefined ? null : (
                        <Icon name="shirt" size={30} />
                      )}
                    </i>
                  )}
                  {on && (
                    <em className={styles.tileCheck}>
                      <Icon name="check" size={14} />
                    </em>
                  )}
                  <b className={styles.tileNumber}>{id < 0 ? t('None') : String(id).padStart(3, '0')}</b>
                </button>
                {id >= 0 && (
                  <button
                    type="button"
                    className={`${styles.tileStar} ${favorite ? styles.tileStarOn : ''}`}
                    aria-label={t(favorite ? 'Remove favorite' : 'Add favorite')}
                    onClick={() => toggleFavorite(id)}
                  >
                    <Icon name="star" size={13} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <p className={styles.galleryEmpty}>{t(onlyFavorites ? 'No favorites yet' : 'Nothing matches that number')}</p>
      )}
      <div className={styles.pager}>
        <button type="button" disabled={pages < 2} onClick={() => turn(-1)} aria-label="Previous page">
          <Icon name="chevronLeft" size={18} />
        </button>
        <span>
          <b>{current + 1}</b> / {pages}
        </span>
        <button type="button" disabled={pages < 2} onClick={() => turn(1)} aria-label="Next page">
          <Icon name="chevronRight" size={18} />
        </button>
      </div>
    </div>
  );
}

function Stepper({ track, onStep }: { track: Track; onStep: (delta: number) => void }) {
  const raw = track.value < 0 ? 'None' : track.names?.[track.value];
  const name = raw === undefined ? undefined : t(raw);
  const base = track.names ? 1 : 0;
  const single = track.max - track.min < 1;
  return (
    <div className={styles.pick}>
      <div className={styles.stepper} onWheel={(e) => onStep(e.deltaY > 0 ? 1 : -1)}>
        <button
          type="button"
          className={styles.arrow}
          disabled={single}
          aria-label="Previous"
          onClick={() => onStep(-1)}
        >
          <Icon name="chevronLeft" size={26} />
        </button>
        <div className={styles.value}>
          {name ? <strong>{name}</strong> : <NumberBox track={track} base={base} className={styles.number} />}
        </div>
        <button type="button" className={styles.arrow} disabled={single} aria-label="Next" onClick={() => onStep(1)}>
          <Icon name="chevronRight" size={26} />
        </button>
      </div>
      <p className={styles.caption}>
        <b>{t(track.label)}</b>
        {name ? (
          <>
            {t('Number')} <NumberBox track={track} base={base} className={styles.numberSmall} /> {t('of')}{' '}
            {track.max + base}
          </>
        ) : (
          <>
            {t('Type a number,')} {track.min < 0 ? 0 : track.min} {t('to')} {track.max}
          </>
        )}
      </p>
    </div>
  );
}

function summary(category: Category, appearance: Appearance) {
  const control = category.sections[0].control;
  if (category.sections.length > 1) return '';
  if (control.type === 'body') return t(isFemale(appearance.model) ? 'Female' : 'Male');
  if (control.type === 'piece') {
    const piece = appearance[control.kind][control.id];
    if (!piece) return '';
    return piece.d < 0 ? t('None') : `${piece.d}`;
  }
  if (control.type === 'hair') return `${appearance.hair.style}`;
  if (control.type === 'overlay') {
    const overlay = appearance.overlays[control.id];
    return !overlay || overlay.style < 0 ? t('None') : `${overlay.style}`;
  }
  if (control.type === 'eyes') return t(EYE_NAMES[appearance.eyeColor] ?? `${appearance.eyeColor}`);
  return '';
}

export function AppearanceApp({ payload }: { payload: unknown }) {
  const firstTime = (payload as { firstTime?: boolean })?.firstTime === true;
  useLang();
  const [state, setState] = useState<EditorState | null>(null);
  const [categoryKey, setCategoryKey] = useState(CATEGORIES[0].key);
  const [sectionKey, setSectionKey] = useState(CATEGORIES[0].sections[0].key);
  const [trackKey, setTrackKey] = useState('');
  const [scale, setScale] = useState(1);
  const [camera, setCamera] = useState('full');
  const [textures, setTextures] = useState<Record<string, number>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const dragging = useRef<number | null>(null);
  const zoom = useRef(0);
  const rotatedBack = useRef(false);
  const requested = useRef(new Set<string>());

  const categoryIndex = Math.max(
    0,
    CATEGORIES.findIndex((c) => c.key === categoryKey),
  );
  const category = CATEGORIES[categoryIndex];
  const groupIndex = Math.max(
    0,
    GROUPS.findIndex((g) => g.items.includes(category)),
  );
  const group = GROUPS[groupIndex];
  const section = category.sections.find((s) => s.key === sectionKey) ?? category.sections[0];

  const fail = (code?: string) => {
    playSound('error');
    setError(t(ERRORS[code ?? ''] ?? 'Something went wrong, try again'));
  };

  useEffect(() => {
    if (!error) return;
    const timer = window.setTimeout(() => setError(null), 4000);
    return () => window.clearTimeout(timer);
  }, [error]);

  useEffect(() => {
    let alive = true;
    run<EditorState>('state').then((result) => {
      if (!alive) return;
      if (result.ok && result.data) {
        setState(result.data);
        setCamera(result.data.camera);
      } else fail(result.error);
    });
    return () => {
      alive = false;
    };
  }, []);

  const apply = (result: Result<{ appearance?: Appearance }>) => {
    if (!result.ok) return fail(result.error);
    const appearance = result.data?.appearance;
    if (appearance) setState((s) => (s ? { ...s, appearance } : s));
  };

  const set = async (groupName: string, field: string | undefined, value: number, id?: string | number) => {
    apply(await run('set', { group: groupName, field, value, id }));
  };

  const goCamera = (preset: string, showcase?: string) => {
    setCamera(preset);
    run('camera', { preset, showcase: showcase ?? null });
  };

  useEffect(() => {
    const fit = () => setScale(Math.min(window.innerWidth / BASE_W, window.innerHeight / BASE_H));
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  const selectCategory = (next: Category) => {
    if (next.key === category.key) return;
    playSound('select');
    const needsBack = next.rotateBack === true;
    if (needsBack !== rotatedBack.current) {
      run('rotate', { delta: 180 });
      rotatedBack.current = needsBack;
    }
    setCategoryKey(next.key);
    setSectionKey(next.sections[0].key);
    setTrackKey('');
    goCamera(next.camera, next.showcase);
  };

  const moveCategory = (delta: number) => {
    const next = CATEGORIES[categoryIndex + delta];
    if (next) selectCategory(next);
  };

  const textureCount = useCallback((kind: 'component' | 'prop' | 'hair', id: string, drawable: number) => {
    const key = `${kind}:${id}:${drawable}`;
    if (drawable < 0 || requested.current.has(key)) return;
    requested.current.add(key);
    run<{ count: number }>('textures', { kind, id, drawable }).then((result) => {
      if (result.ok && result.data) setTextures((p) => ({ ...p, [key]: result.data!.count }));
      else requested.current.delete(key);
    });
  }, []);

  useEffect(() => {
    if (!state) return;
    const control = section.control;
    if (control.type === 'piece') {
      const piece = state.appearance[control.kind][control.id];
      if (piece) textureCount(control.kind === 'props' ? 'prop' : 'component', control.id, piece.d);
    } else if (control.type === 'hair') {
      textureCount('hair', '2', state.appearance.hair.style);
    }
  }, [state?.appearance, section, textureCount]);

  const cancel = () => {
    if (firstTime) return;
    playSound('cancel');
    run('cancel');
  };

  const save = async () => {
    if (saving || !state) return;
    setSaving(true);
    const result = await run('save');
    setSaving(false);
    if (!result.ok) return fail(result.error);
    playSound('confirm');
  };

  const switchModel = async (model: string) => {
    if (!state || model === state.appearance.model) return;
    playSound('select');
    const result = await run<EditorState>('setModel', { model });
    if (result.ok && result.data) {
      setState(result.data);
      requested.current.clear();
      setTextures({});
    } else fail(result.error);
  };

  const reset = async (groupName: string, id?: string) => {
    playSound('cancel');
    apply(await run('resetCategory', { group: groupName, id }));
  };

  const resetView = () => {
    zoom.current = 0;
    rotatedBack.current = false;
    setCamera('full');
    run('resetCamera');
  };

  const tracksFor = (control: ControlKind): Track[] => {
    if (!state) return [];
    const { appearance, options } = state;
    switch (control.type) {
      case 'body':
        return [
          {
            key: 'body',
            label: 'Body',
            value: state.models.indexOf(appearance.model),
            min: 0,
            max: state.models.length - 1,
            names: state.models.map((model) => (isFemale(model) ? 'Female' : 'Male')),
            pick: (v) => switchModel(state.models[v]),
          },
        ];
      case 'piece': {
        const piece = appearance[control.kind][control.id];
        if (!piece) return [];
        const isProp = control.kind === 'props';
        const count = (isProp ? options.props : options.components)[control.id] ?? 0;
        const textureMax = Math.max(
          0,
          (textures[`${isProp ? 'prop' : 'component'}:${control.id}:${piece.d}`] ?? 1) - 1,
        );
        const list: Track[] = [
          {
            key: 'style',
            label: 'Style',
            value: piece.d,
            min: isProp ? -1 : 0,
            max: count - 1,
            pick: (v) => set(control.kind, 'd', v, control.id),
          },
        ];
        if (piece.d >= 0 && textureMax > 0)
          list.push({
            key: 'color',
            label: 'Color',
            value: piece.t,
            min: 0,
            max: textureMax,
            pick: (v) => set(control.kind, 't', v, control.id),
          });
        return list;
      }
      case 'hair': {
        const textureMax = Math.max(0, (textures[`hair:2:${appearance.hair.style}`] ?? 1) - 1);
        const list: Track[] = [
          {
            key: 'style',
            label: 'Style',
            value: appearance.hair.style,
            min: 0,
            max: options.hairStyles - 1,
            pick: (v) => set('hair', 'style', v),
          },
        ];
        if (textureMax > 0)
          list.push({
            key: 'variant',
            label: 'Variant',
            value: appearance.hair.texture,
            min: 0,
            max: textureMax,
            pick: (v) => set('hair', 'texture', v),
          });
        return list;
      }
      case 'overlay': {
        const overlay = appearance.overlays[control.id];
        if (!overlay) return [];
        return [
          {
            key: 'style',
            label: 'Style',
            value: overlay.style,
            min: -1,
            max: (options.overlays[control.id] ?? 0) - 1,
            pick: (v) => set('overlays', 'style', v, control.id),
          },
        ];
      }
      case 'parents': {
        const blend = appearance.headBlend;
        const first = control.part === 'shape' ? 'shapeFirst' : 'skinFirst';
        const second = control.part === 'shape' ? 'shapeSecond' : 'skinSecond';
        return [
          {
            key: 'mother',
            label: 'Mother',
            value: blend[first],
            min: 0,
            max: options.parents - 1,
            names: PARENT_NAMES,
            pick: (v) => set('headBlend', first, v),
          },
          {
            key: 'father',
            label: 'Father',
            value: blend[second],
            min: 0,
            max: options.parents - 1,
            names: PARENT_NAMES,
            pick: (v) => set('headBlend', second, v),
          },
        ];
      }
      case 'eyes':
        return [
          {
            key: 'color',
            label: 'Color',
            value: appearance.eyeColor,
            min: 0,
            max: options.eyeColors - 1,
            names: EYE_NAMES,
            pick: (v) => set('eyeColor', undefined, v),
          },
        ];
      default:
        return [];
    }
  };

  const tracks = tracksFor(section.control);
  const track = tracks.find((t) => t.key === trackKey) ?? tracks[0];
  const galleryPrefix = (() => {
    if (!state) return null;
    const code = isFemale(state.appearance.model) ? 'f' : 'm';
    const control = section.control;
    if (control.type === 'piece') return `${code}_${control.kind === 'props' ? 'p' : 'c'}${control.id}`;
    if (control.type === 'hair') return `${code}_c2`;
    return null;
  })();

  const stepTrack = (delta: number) => {
    if (!track) return;
    const span = track.max - track.min + 1;
    if (span < 2) return;
    playSound('navigate');
    track.pick(((((track.value - track.min + delta) % span) + span) % span) + track.min);
  };

  const keys = useRef({ moveCategory, cancel, stepTrack });
  keys.current = { moveCategory, cancel, stepTrack };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.target as HTMLElement)?.tagName === 'INPUT') return;
      const key = event.key.toLowerCase();
      if (key === 'a') run('rotate', { delta: -15 });
      else if (key === 'd') run('rotate', { delta: 15 });
      else if (key === 'arrowup') {
        event.preventDefault();
        keys.current.moveCategory(-1);
      } else if (key === 'arrowdown') {
        event.preventDefault();
        keys.current.moveCategory(1);
      } else if (key === 'arrowleft') {
        event.preventDefault();
        keys.current.stepTrack(-1);
      } else if (key === 'arrowright') {
        event.preventDefault();
        keys.current.stepTrack(1);
      } else if (key === 'escape') keys.current.cancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const resetTarget = (control: ControlKind): { group: string; id?: string } | null => {
    switch (control.type) {
      case 'piece':
        return { group: control.kind, id: control.id };
      case 'hair':
        return { group: 'hair' };
      case 'overlay':
        return { group: 'overlays', id: control.id };
      case 'parents':
        return { group: 'headBlend' };
      case 'features':
        return { group: 'faceFeatures' };
      case 'eyes':
        return { group: 'eyeColor' };
      default:
        return null;
    }
  };

  const renderExtras = (control: ControlKind) => {
    if (!state) return null;
    const { appearance, options } = state;
    switch (control.type) {
      case 'hair':
        return (
          <>
            <Swatches
              label="Color"
              colors={options.hairRgb}
              value={appearance.hair.color}
              onChange={(v) => set('hair', 'color', v)}
            />
            <Swatches
              label="Highlights"
              colors={options.hairRgb}
              value={appearance.hair.highlight}
              onChange={(v) => set('hair', 'highlight', v)}
            />
          </>
        );
      case 'overlay': {
        const overlay = appearance.overlays[control.id];
        if (!overlay || overlay.style < 0) return null;
        return (
          <>
            <Slider
              label="Strength"
              value={overlay.opacity}
              min={0}
              max={1}
              format={percent}
              onChange={(v) => set('overlays', 'opacity', v, control.id)}
            />
            {control.color && (
              <Swatches
                label="Color"
                colors={control.color === 'makeup' ? options.makeupRgb : options.hairRgb}
                value={overlay.color}
                onChange={(v) => set('overlays', 'color', v, control.id)}
              />
            )}
          </>
        );
      }
      case 'parents': {
        const mix = control.part === 'shape' ? 'shapeMix' : 'skinMix';
        return (
          <Slider
            label={control.part === 'shape' ? 'Looks more like' : 'Skin tone closer to'}
            value={appearance.headBlend[mix]}
            min={0}
            max={1}
            format={(v) => (v < 0.5 ? `${t('Mother')} ${percent(1 - v)}` : `${t('Father')} ${percent(v)}`)}
            onChange={(v) => set('headBlend', mix, v)}
          />
        );
      }
      case 'features':
        return (
          <div className={styles.sliders}>
            {FACE_FEATURES.slice(control.from, control.to + 1).map((label, offset) => {
              const index = control.from + offset;
              return (
                <Slider
                  key={index}
                  label={label}
                  centered
                  value={appearance.faceFeatures[index] ?? 0}
                  min={-1}
                  max={1}
                  format={signed}
                  onChange={(v) => set('faceFeatures', undefined, v, index + 1)}
                />
              );
            })}
          </div>
        );
      default:
        return null;
    }
  };

  const target = resetTarget(section.control);
  const rootStyle = { transform: `translate(-50%, -50%) scale(${scale})` } as CSSProperties;

  return (
    <div className={styles.backdrop}>
      <div className={styles.shade} />
      <div
        className={styles.stage}
        onPointerDown={(e) => {
          dragging.current = e.clientX;
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (dragging.current === null) return;
          const delta = e.clientX - dragging.current;
          if (Math.abs(delta) < 6) return;
          dragging.current = e.clientX;
          run('rotate', { delta: delta * 0.6 });
        }}
        onPointerUp={() => {
          dragging.current = null;
        }}
        onPointerCancel={() => {
          dragging.current = null;
        }}
        onWheel={(e) => {
          zoom.current = Math.max(-0.4, Math.min(0.45, zoom.current + (e.deltaY < 0 ? 0.08 : -0.08)));
          run('zoom', { value: zoom.current });
        }}
      />

      <div className={styles.root} style={rootStyle}>
        <header className={styles.head}>
          <div className={styles.brand}>
            <b>{t('Character')}</b>
            <span>{t(firstTime ? 'Create your look' : 'Edit your look')}</span>
          </div>
          <div className={styles.views}>
            {CAMERAS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                aria-pressed={camera === preset.id}
                className={camera === preset.id ? styles.viewOn : ''}
                onClick={() => {
                  playSound('navigate');
                  goCamera(preset.id);
                }}
              >
                {t(preset.label)}
              </button>
            ))}
            <button
              type="button"
              title={t('Turn left')}
              aria-label={t('Turn left')}
              onClick={() => run('rotate', { delta: -25 })}
            >
              <Icon name="rotateLeft" size={18} />
            </button>
            <button
              type="button"
              title={t('Turn right')}
              aria-label={t('Turn right')}
              onClick={() => run('rotate', { delta: 25 })}
            >
              <Icon name="rotateRight" size={18} />
            </button>
            <button type="button" title={t('Reset view')} aria-label={t('Reset view')} onClick={resetView}>
              <Icon name="reset" size={18} />
            </button>
          </div>
          {!firstTime && (
            <button type="button" className={styles.close} onClick={cancel}>
              Esc
            </button>
          )}
        </header>

        <nav className={styles.rail} aria-label="Sections">
          {GROUPS.map((g) => (
            <div key={g.key} className={styles.group}>
              <button
                type="button"
                className={`${styles.tab} ${g === group ? styles.tabOn : ''}`}
                onClick={() => selectCategory(g.items[0])}
              >
                <b>{t(g.label)}</b>
              </button>
              <ul className={styles.parts}>
                {g.items.map((item) => (
                  <li key={item.key}>
                    <button
                      type="button"
                      aria-pressed={item === category}
                      className={`${styles.part} ${item === category ? styles.partOn : ''}`}
                      onClick={() => selectCategory(item)}
                    >
                      <span>{t(item.label)}</span>
                      {state && <em>{summary(item, state.appearance)}</em>}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        {!state ? (
          <div className={styles.loading}>
            <Spinner label="Loading" />
          </div>
        ) : (
          <>
            <section className={styles.info} key={category.key}>
              <header className={styles.infoHead}>
                <div>
                  <span className={styles.kicker}>{t(group.label)}</span>
                  <h1>{t(category.label)}</h1>
                </div>
                <span className={styles.count}>
                  <b>{pad(group.items.indexOf(category) + 1)}</b> / {pad(group.items.length)}
                </span>
              </header>
              <div className={styles.infoBody}>
                {(category.sections.length > 1 || (!galleryPrefix && (tracks.length > 1 || target))) && (
                  <div className={styles.pills}>
                    {category.sections.length > 1 &&
                      category.sections.map((s) => (
                        <button
                          key={s.key}
                          type="button"
                          aria-pressed={s === section}
                          className={`${styles.pill} ${s === section ? styles.pillOn : ''}`}
                          onClick={() => {
                            playSound('navigate');
                            setSectionKey(s.key);
                            setTrackKey('');
                          }}
                        >
                          {t(s.label)}
                        </button>
                      ))}
                    {tracks.length > 1 &&
                      !galleryPrefix &&
                      tracks.map((tr) => (
                        <button
                          key={tr.key}
                          type="button"
                          aria-pressed={tr === track}
                          className={`${styles.pill} ${styles.pillAlt} ${tr === track ? styles.pillOn : ''}`}
                          onClick={() => {
                            playSound('navigate');
                            setTrackKey(tr.key);
                          }}
                        >
                          {t(tr.label)}
                        </button>
                      ))}
                    {target && !galleryPrefix && (
                      <button type="button" className={styles.reset} onClick={() => reset(target.group, target.id)}>
                        <Icon name="reset" size={14} /> {t('Reset')}
                      </button>
                    )}
                  </div>
                )}
                {galleryPrefix && tracks[0] ? (
                  <ThumbGrid
                    key={galleryPrefix}
                    prefix={galleryPrefix}
                    style={tracks[0]}
                    color={tracks[1]}
                    onReset={target ? () => reset(target.group, target.id) : undefined}
                  />
                ) : (
                  track && <Stepper key={`${section.key}:${track.key}`} track={track} onStep={stepTrack} />
                )}
                <div className={styles.extras} key={section.key}>
                  {renderExtras(section.control)}
                </div>
              </div>
              <footer className={styles.infoFoot}>
                <button type="button" className={styles.action} disabled={saving} onClick={save}>
                  <b>{t(saving ? 'Saving' : firstTime ? 'Finish' : 'Save')}</b>
                </button>
              </footer>
            </section>
          </>
        )}

        <p className={styles.keys}>
          <kbd>{t('Drag')}</kbd> {t('Turn')} <kbd>{t('Scroll')}</kbd> {t('Zoom')} <kbd>←</kbd>
          <kbd>→</kbd> {t('Change')} <kbd>↑</kbd>
          <kbd>↓</kbd> {t('Part')}
        </p>
        {error && (
          <p className={styles.error} role="alert">
            <Icon name="alert" size={18} /> {error}
          </p>
        )}
      </div>
    </div>
  );
}
