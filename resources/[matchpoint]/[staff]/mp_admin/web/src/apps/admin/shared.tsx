import { createContext, useContext, type ReactNode } from 'react';
import { call, type Result } from '../../core/nui';
import { playSound } from '../../core/audio';
import type { DialogOptions } from '../../components/Dialog';
import { Icon, type IconName } from '../../components/Icon';
import styles from './admin.module.css';

export interface Rank {
  name: string;
  label: string;
  level: number;
  color?: string;
}
export interface ItemOption {
  name: string;
  label: string;
  image?: string;
}

export interface AdminContext {
  permissions: string[];
  rank: string | null;
  ranks: Rank[];
  items: ItemOption[];
  self: number | null;
  imagePath: string;
  nameOptions: NameOptions;
  can: (permission: string) => boolean;
  ask: (options: DialogOptions) => Promise<string | boolean | null>;
  toast: (message: string, kind?: 'success' | 'error' | 'info') => void;
  openPlayer: (accountId: number) => void;
}

export interface NameOptions {
  fonts: { key: string; label: string }[];
  maxName: number;
  maxEmoji: number;
  defaultColor: string;
  defaultFont: string;
}

export const Ctx = createContext<AdminContext | null>(null);
export const useAdmin = () => useContext(Ctx)!;

export async function api<T = unknown>(action: string, data?: unknown): Promise<Result<T>> {
  return call<T>('admin', action, data);
}

export async function runAction(
  ctx: AdminContext,
  accountId: number,
  action: string,
  params?: Record<string, unknown>,
  label?: string,
) {
  const result = await api('action', { action, accountId, params: params ?? {} });
  if (result.ok) {
    playSound('success');
    ctx.toast(`${label ?? action} completed`, 'success');
  } else {
    playSound('error');
    ctx.toast(`${label ?? action} failed: ${result.error ?? 'unknown error'}`, 'error');
  }
  return result.ok;
}

export function readable(color?: string | null) {
  const hex = /^#?([0-9a-f]{6})$/i.exec(color ?? '')?.[1];
  if (!hex) return '#f2d40c';
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b < 90 ? '#f2d40c' : `#${hex}`;
}

export function RankBadge({ name }: { name: string | null | undefined }) {
  const ctx = useAdmin();
  if (!name) return null;
  const rank = ctx.ranks.find((r) => r.name === name);
  if (rank && rank.level === 0) return null;
  return (
    <span
      className={`${styles.badge} ${styles.badge_muted}`}
      style={{ color: readable(rank?.color), borderColor: readable(rank?.color) }}
    >
      {rank?.label ?? name}
    </span>
  );
}

export function fmtDate(value: unknown) {
  if (value === null || value === undefined) return '—';
  const date = new Date(typeof value === 'number' ? value : String(value));
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString();
}

export function fmtAgo(value: unknown) {
  const date = new Date(typeof value === 'number' ? value : String(value));
  if (Number.isNaN(date.getTime())) return '—';
  const s = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export function fmtDuration(seconds: number | null | undefined) {
  if (seconds === null || seconds === undefined) return 'Permanent';
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return [d && `${d}d`, h && `${h}h`, m && `${m}m`].filter(Boolean).join(' ') || `${seconds}s`;
}

export function Card({
  title,
  icon,
  action,
  children,
  className,
}: {
  title?: string;
  icon?: IconName;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`${styles.card} ${className ?? ''}`}>
      {title && (
        <header className={styles.cardHead}>
          <span className={styles.cardTitle}>
            {icon && <Icon name={icon} size={15} />}
            {title}
          </span>
          {action}
        </header>
      )}
      <div className={styles.cardBody}>{children}</div>
    </section>
  );
}

export function Badge({
  children,
  tone,
}: {
  children: ReactNode;
  tone?: 'accent' | 'danger' | 'success' | 'warning' | 'muted';
}) {
  return <span className={`${styles.badge} ${styles[`badge_${tone ?? 'muted'}`]}`}>{children}</span>;
}

export function Empty({ text }: { text: string }) {
  return <div className={styles.empty}>{text}</div>;
}

export function Table<T>({
  columns,
  rows,
  empty,
  onRow,
}: {
  columns: { label: string; render: (row: T) => ReactNode; width?: string }[];
  rows: T[] | undefined | null;
  empty?: string;
  onRow?: (row: T) => void;
}) {
  if (!rows || rows.length === 0) return <Empty text={empty ?? 'Nothing here yet'} />;
  return (
    <table className={styles.table}>
      <thead>
        <tr>
          {columns.map((c) => (
            <th key={c.label} style={{ width: c.width }}>
              {c.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, i) => (
          <tr key={i} className={onRow ? styles.clickable : ''} onClick={onRow ? () => onRow(row) : undefined}>
            {columns.map((c) => (
              <td key={c.label}>{c.render(row)}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function prettyDetails(raw: unknown) {
  if (typeof raw !== 'string' || raw === '') return '';
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return Object.entries(parsed as Record<string, unknown>)
        .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
        .join(' · ');
    }
  } catch {
    return raw;
  }
  return raw;
}
