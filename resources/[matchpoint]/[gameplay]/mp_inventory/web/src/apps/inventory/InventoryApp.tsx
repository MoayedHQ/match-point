import { useEffect, useRef, useState } from 'react';
import { call, subscribe } from '../../core/nui';
import { playSound } from '../../core/audio';
import { Icon } from '../../components/Icon';
import { local, t, useLang } from '../../core/i18n';
import { HOTBAR_SLOTS, imageFor, kg, meta, type Catalog, type Inventory, type Item } from './types';
import styles from './inventory.module.css';

interface OpenPayload {
  inventory: Inventory;
  items: Catalog;
  nearby: { serverId: number; label: string }[];
  imagePath: string;
}

interface Drag {
  slot: number;
  item: Item;
  x: number;
  y: number;
  moved: boolean;
}

const ERRORS: Record<string, string> = {
  too_heavy: 'Too heavy',
  no_space: 'Not enough space',
  stack_full: 'Stack is full',
  slot_occupied: 'Slot is occupied',
  cooldown: 'Slow down',
  weapons_blocked: 'Weapons are blocked right now',
  not_usable: 'This item cannot be used',
  shield_full: 'Your shield is already full',
  busy: 'Already using an item',
  too_far: 'Player is too far away',
  not_giveable: 'Starter items cannot be given away',
  target_unavailable: 'Player unavailable',
  no_weapon_equipped: 'Equip a weapon first',
  wrong_ammo: 'Wrong ammo type',
  weapon_full: 'Weapon is full',
  rate_limited: 'Slow down',
  timeout: 'Server did not respond',
  inventory_unavailable: 'Inventory unavailable',
};

function errorText(code?: string) {
  return code && ERRORS[code] ? t(ERRORS[code]) : `${t('Action failed')}${code ? ` (${code})` : ''}`;
}

function ItemImage({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  if (failed)
    return (
      <span className={styles.imageFallback}>
        <Icon name="box" size={26} />
      </span>
    );
  return <img className={styles.image} src={src} alt="" draggable={false} onError={() => setFailed(true)} />;
}

export function InventoryApp({ payload }: { payload: unknown }) {
  const open = payload as OpenPayload;
  useLang();
  const [player, setPlayer] = useState<Inventory>(open.inventory);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [hover, setHover] = useState<{ item: Item; x: number; y: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const catalog = open.items ?? {};
  const base = open.imagePath ?? 'nui://mp_inventory/web/images/';

  useEffect(
    () =>
      subscribe((message) => {
        if (message.app !== 'inventory' || message.type !== 'data' || message.action !== 'update') return;
        const data = message.payload as { inventory?: Inventory };
        if (data?.inventory) setPlayer(data.inventory);
      }),
    [],
  );

  const run = async (action: string, data: unknown) => {
    const result = await call('inventory', action, data);
    if (!result.ok) {
      playSound('error');
      setError(errorText(result.error));
      window.setTimeout(() => setError(null), 2600);
      return false;
    }
    return true;
  };

  const use = (item: Item) => {
    playSound('confirm');
    run('use', { slot: item.slot });
  };

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const current = dragRef.current;
      if (!current) return;
      const moved = current.moved || Math.abs(e.clientX - current.x) + Math.abs(e.clientY - current.y) > 4;
      const next = { ...current, x: e.clientX, y: e.clientY, moved };
      dragRef.current = next;
      setDrag(next);
    };
    const onUp = (e: MouseEvent) => {
      const current = dragRef.current;
      dragRef.current = null;
      setDrag(null);
      if (!current || !current.moved) return;
      const hit = document.elementFromPoint(e.clientX, e.clientY);
      const target = hit?.closest('[data-slot]') as HTMLElement | null;
      if (!target) return;
      const toSlot = Number(target.dataset.slot);
      if (toSlot === current.slot) return;
      playSound('drop');
      run('move', { fromKind: 'player', fromSlot: current.slot, toKind: 'player', toSlot });
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Tab' || e.key === 'F2') {
        e.preventDefault();
        call('inventory', 'close');
      }
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  const renderSlot = (slot: number) => {
    const item = player.items.find((i) => i.slot === slot);
    const def = item ? catalog[item.name] : undefined;
    const m = item ? meta(item) : {};
    const isDragging = drag?.moved && drag.slot === slot;
    return (
      <div
        key={slot}
        data-slot={slot}
        className={`${styles.slot} ${item ? styles.filled : ''} ${isDragging ? styles.ghosted : ''}`}
        onMouseDown={(e) => {
          if (e.button !== 0 || !item) return;
          const start: Drag = { slot, item, x: e.clientX, y: e.clientY, moved: false };
          dragRef.current = start;
          setDrag(start);
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          if (!item) return;
          setHover(null);
          use(item);
        }}
        onMouseEnter={(e) => {
          if (item) {
            playSound('hover');
            setHover({ item, x: e.clientX, y: e.clientY });
          }
        }}
        onMouseMove={(e) => {
          if (item) setHover({ item, x: e.clientX, y: e.clientY });
        }}
        onMouseLeave={() => setHover(null)}
      >
        {slot <= HOTBAR_SLOTS && <span className={styles.hotkey}>{slot}</span>}
        {item && (
          <>
            {item.count > 1 && <span className={styles.count}>{item.count}</span>}
            <ItemImage src={imageFor(catalog, item.name, base)} />
            {typeof m.ammo === 'number' && <span className={styles.ammo}>{m.ammo as number}</span>}
            <div className={styles.slotLabel}>{def ? local(def, 'label') : item.name}</div>
          </>
        )}
      </div>
    );
  };

  const ratio = Math.min(1, player.weight / Math.max(1, player.maxWeight));

  const hoverDef = hover ? catalog[hover.item.name] : undefined;
  const hoverMeta = hover ? Object.entries(meta(hover.item)).filter(([k]) => k !== 'uid') : [];

  return (
    <div className={styles.root}>
      <section className={styles.panel}>
        <header className={styles.head}>
          <h2>{t('Inventory')}</h2>
          <b className={styles.weight}>
            {kg(player.weight)}
            <small>
              / {kg(player.maxWeight)} {t('kg')}
            </small>
          </b>
        </header>
        <div className={styles.weightBar}>
          <i style={{ width: `${ratio * 100}%` }} className={ratio > 0.9 ? styles.weightFull : ''} />
        </div>
        <div className={styles.body}>
          <div className={styles.quick}>
            {Array.from({ length: Math.min(HOTBAR_SLOTS, player.slots) }, (_, i) => renderSlot(i + 1))}
          </div>
          <span className={styles.divider} />
          <div className={styles.pack}>
            {Array.from({ length: Math.max(0, player.slots - HOTBAR_SLOTS) }, (_, i) =>
              renderSlot(i + HOTBAR_SLOTS + 1),
            )}
          </div>
        </div>
      </section>

      {error && <div className={styles.error}>{error}</div>}

      {drag?.moved && (
        <div className={styles.dragGhost} style={{ left: drag.x, top: drag.y }}>
          <ItemImage src={imageFor(catalog, drag.item.name, base)} />
        </div>
      )}

      {hover && !drag?.moved && (
        <div className={styles.tooltip} style={{ left: hover.x + 18, top: hover.y + 18 }}>
          <strong>{hoverDef ? local(hoverDef, 'label') : hover.item.name}</strong>
          {hoverDef?.description && <p>{local(hoverDef, 'description')}</p>}
          <div className={styles.tooltipMeta}>
            <span>{t('Weight')}</span>
            <span>
              {kg((hoverDef?.weight ?? 0) * hover.item.count)} {t('kg')}
            </span>
            <span>{t('Count')}</span>
            <span>{hover.item.count}</span>
            {hoverMeta.map(([k, v]) => (
              <span key={k} className={styles.metaRow}>
                <span>{t(k)}</span>
                <span>{String(v)}</span>
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
