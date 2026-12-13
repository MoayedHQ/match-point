export interface Item {
  slot: number;
  name: string;
  count: number;
  metadata: Record<string, unknown> | unknown[];
}

export interface Inventory {
  id: string;
  kind: 'player' | 'drop' | string;
  slots: number;
  maxWeight: number;
  weight: number;
  items: Item[];
}

export interface ItemDef {
  label: string;
  labelAr?: string;
  descriptionAr?: string;
  weight: number;
  stack: boolean;
  description?: string;
  usable?: boolean;
  image?: string;
}

export type Catalog = Record<string, ItemDef>;

export const HOTBAR_SLOTS = 5;

export function meta(item: Item): Record<string, unknown> {
  return Array.isArray(item.metadata) ? {} : (item.metadata ?? {});
}

export function imageFor(catalog: Catalog, name: string, base: string) {
  const def = catalog[name];
  return `${base}${def?.image ?? `${name}.png`}`;
}

export const kg = (grams: number) => (grams / 1000).toFixed(grams % 1000 === 0 ? 1 : 2);
