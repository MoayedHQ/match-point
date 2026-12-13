import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '../../../components/Icon';
import { playSound } from '../../../core/audio';
import admin from '../admin.module.css';
import styles from './menu.module.css';
import side from './side.module.css';

export interface OrbitAction {
  name: string;
  text?: ReactNode;
  icon?: IconName;
  locked?: boolean;
  disabled?: boolean;
  danger?: boolean;
  run: () => void;
}
export interface OrbitNode {
  key: string | number;
  label: string;
  icon?: IconName;
  mark?: string | number;
  color?: string;
  flag?: 'live' | 'warn' | 'danger';
  title?: string;
  sub?: string;
  text?: ReactNode;
  extra?: ReactNode;
  hint?: string;
  locked?: boolean;
  actions?: OrbitAction[];
  run?: () => void;
  detail?: () => ReactNode;
}

export const OrbitBlock = createContext(false);


const TYPING = ['INPUT', 'TEXTAREA', 'SELECT'];
const full = (n: OrbitNode) => Boolean(n.text) && (typeof n.text !== 'string' ? !n.sub : !n.sub && n.text.length > 54);

export function Scoped({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={`${styles.panel} ${className ?? ''}`}>
      <div className={`${admin.shell} ${styles.shell}`}>
        <div className={admin.frame}>
          <main className={admin.main}>{children}</main>
        </div>
      </div>
    </div>
  );
}

function ListOrbit({
  nodes,
  head,
  roster = false,
  open = false,
  empty,
}: {
  nodes: OrbitNode[];
  head?: ReactNode;
  wing?: boolean;
  roster?: boolean;
  open?: boolean;
  per?: number;
  empty?: ReactNode;
}) {
  const blocked = useContext(OrbitBlock);
  const [selKey, setSelKey] = useState<string | number | undefined>(nodes[0]?.key);
  const [picked, setPicked] = useState<Record<string, number>>({});
  const last = useRef(0);
  const rows = useRef<HTMLDivElement>(null);

  const found = nodes.findIndex((n) => n.key === selKey);
  const sel = nodes.length === 0 ? -1 : found >= 0 ? found : Math.min(last.current, nodes.length - 1);
  last.current = Math.max(0, sel);
  const node = sel >= 0 ? nodes[sel] : undefined;

  const actionOf = (n: OrbitNode) =>
    n.actions?.length ? n.actions[Math.min(picked[n.key] ?? 0, n.actions.length - 1)] : undefined;
  const select = (index: number, quiet = false) => {
    if (nodes.length === 0) return;
    const next = nodes[(index + nodes.length) % nodes.length];
    if (next.key === node?.key) return;
    setSelKey(next.key);
    if (!quiet) playSound('navigate');
  };
  const leaf = (n: OrbitNode, dir: number) => {
    const count = n.actions?.length ?? 0;
    if (count < 2) return;
    setPicked((value) => ({ ...value, [n.key]: ((value[n.key] ?? 0) + dir + count) % count }));
    playSound('navigate');
  };
  const fire = (n: OrbitNode, action?: OrbitAction) => {
    if (action) {
      if (action.disabled) return;
      action.run();
    } else n.run?.();
  };

  useEffect(() => {
    if (blocked) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (!node || TYPING.includes(document.activeElement?.tagName ?? '')) return;
      const key = event.key;
      if (key === 'ArrowDown' || key === 'ArrowUp') select(sel + (key === 'ArrowDown' ? 1 : -1));
      else if (key === 'ArrowRight' || key === 'ArrowLeft') leaf(node, key === 'ArrowRight' ? 1 : -1);
      else if (!roster && /^[1-9]$/.test(key) && Number(key) <= nodes.length) select(Number(key) - 1);
      else if (key === 'Enter') {
        if (!event.repeat) fire(node, actionOf(node));
      } else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  useEffect(() => {
    rows.current?.querySelector('[data-on]')?.scrollIntoView({ block: 'nearest' });
  }, [selKey]);

  return (
    <div className={side.list}>
      {head && <div className={side.head}>{head}</div>}
      <div ref={rows} className={side.rows}>
        {nodes.length === 0 && <div className={side.empty}>{empty ?? 'Nothing to show'}</div>}
        {nodes.map((n, index) => {
          const on = n.key === node?.key;
          const action = actionOf(n);
          const many = (n.actions?.length ?? 0) > 0;
          const mark = n.mark === undefined ? '' : String(n.mark);
          const info = n.sub ?? (typeof n.text === 'string' ? n.text : undefined);
          return (
            <div
              key={n.key}
              data-on={on ? '' : undefined}
              className={`${side.row} ${on ? side.rowOn : ''} ${on && n.detail ? side.rowFull : ''}`}
            >
              <div className={side.rowHead} onClick={() => select(index, true)}>
                <span
                  className={`${side.chip} ${n.flag ? side[`chip_${n.flag}`] : ''}`}
                  style={n.color ? { borderColor: n.color, color: n.color } : undefined}
                >
                  {n.locked ? (
                    <Icon name="lock" size={15} />
                  ) : mark ? (
                    <b className={mark.length > 3 ? side.chipSm : ''}>{mark}</b>
                  ) : (
                    <Icon name={n.icon ?? action?.icon ?? 'chevronRight'} size={15} />
                  )}
                </span>
                <span className={side.rowText}>
                  <strong>{n.label}</strong>
                  {info && <small>{info}</small>}
                </span>
                {!many && n.run && (
                  <button
                    type="button"
                    tabIndex={-1}
                    className={side.go}
                    onClick={(event) => {
                      event.stopPropagation();
                      select(index, true);
                      fire(n);
                    }}
                  >
                    {n.hint ?? 'Run'}
                  </button>
                )}
              </div>
              {many && (open || on) && (
                <div className={side.actions}>
                  {n.actions!.map((option, i) => (
                    <button
                      key={option.name}
                      type="button"
                      tabIndex={-1}
                      disabled={option.disabled}
                      title={typeof option.text === 'string' ? option.text : undefined}
                      className={`${side.act} ${on && option === action ? side.actOn : ''} ${option.danger ? side.actDanger : ''}`}
                      onClick={() => {
                        select(index, true);
                        setPicked((value) => ({ ...value, [n.key]: i }));
                        fire(n, option);
                      }}
                    >
                      <Icon name={option.locked ? 'lock' : (option.icon ?? 'chevronRight')} size={14} />
                      <span>{option.name}</span>
                    </button>
                  ))}
                </div>
              )}
              {on && (n.extra || n.detail || full(n)) && (
                <div className={`${side.more} ${n.detail ? side.moreWide : ''}`}>
                  {full(n) && <p>{n.text}</p>}
                  {n.extra && <div className={side.extra}>{n.extra}</div>}
                  {n.detail && <Scoped className={styles.oScope}>{n.detail()}</Scoped>}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function Orbit(props: Parameters<typeof ListOrbit>[0]) {
  return <ListOrbit {...props} />;
}

export function OnSelect({ id, run }: { id: string | number; run: () => void }) {
  useEffect(() => {
    run();
  }, [id]);
  return null;
}
