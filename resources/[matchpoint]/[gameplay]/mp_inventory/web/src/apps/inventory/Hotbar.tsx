import { useEffect, useRef, useState } from 'react';
import { subscribe } from '../../core/nui';
import { local, useLang } from '../../core/i18n';
import { HOTBAR_SLOTS, imageFor, type Catalog, type Item } from './types';
import styles from './inventory.module.css';

interface HotbarPayload {
  items: Item[];
  catalog: Catalog;
  imagePath: string;
  active?: number;
}

export function Hotbar() {
  useLang();
  const [data, setData] = useState<HotbarPayload | null>(null);
  const [visible, setVisible] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(
    () =>
      subscribe((message) => {
        if (message.app !== 'inventory' || message.type !== 'data' || message.action !== 'hotbar') return;
        setData(message.payload as HotbarPayload);
        setVisible(true);
        if (timer.current) window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => setVisible(false), 2600);
      }),
    [],
  );

  if (!data) return null;
  return (
    <div className={`${styles.hotbar} ${visible ? '' : styles.hotbarHidden}`}>
      {Array.from({ length: HOTBAR_SLOTS }, (_, i) => {
        const slot = i + 1;
        const item = data.items.find((x) => x.slot === slot);
        const def = item ? data.catalog[item.name] : undefined;
        return (
          <div key={slot} className={`glass ${styles.hotbarSlot} ${data.active === slot ? styles.hotbarActive : ''}`}>
            <span className={styles.hotkey}>{slot}</span>
            {item && (
              <>
                {item.count > 1 && <span className={styles.count}>{item.count}</span>}
                <img className={styles.image} src={imageFor(data.catalog, item.name, data.imagePath)} alt="" />
                <div className={styles.slotLabel}>{def ? local(def, 'label') : item.name}</div>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}
