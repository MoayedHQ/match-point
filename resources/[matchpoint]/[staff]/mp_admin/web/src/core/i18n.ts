import words from './ar.json';

type Lang = 'en' | 'ar';

const AR = words as Record<string, string>;
const ATTRS = ['placeholder', 'title', 'aria-label'];

let lang: Lang = 'en';
let observer: MutationObserver | null = null;
const original = new WeakMap<Text, string>();
const shown = new WeakMap<Text, string>();
const originalAttr = new WeakMap<Element, Record<string, string>>();

function lookup(value: string) {
  const key = value.trim();
  if (!key) return undefined;
  return AR[key] ?? AR[key.replace(/[.!]+$/, '')];
}

function translateText(node: Text) {
  const current = node.nodeValue ?? '';
  if (shown.get(node) === current) return;
  original.set(node, current);
  if (lang !== 'ar') return;
  const hit = lookup(current);
  if (!hit) return;
  const next = current.replace(current.trim(), hit);
  shown.set(node, next);
  node.nodeValue = next;
}

function restoreText(node: Text) {
  const source = original.get(node);
  if (source !== undefined && shown.get(node) === node.nodeValue) node.nodeValue = source;
  shown.delete(node);
}

function translateAttrs(el: Element) {
  let saved = originalAttr.get(el);
  for (const name of ATTRS) {
    const value = el.getAttribute(name);
    if (value === null) continue;
    if (saved?.[`~${name}`] === value) continue;
    saved = saved ?? {};
    saved[name] = value;
    originalAttr.set(el, saved);
    if (lang !== 'ar') continue;
    const hit = lookup(value);
    if (!hit) continue;
    saved[`~${name}`] = hit;
    el.setAttribute(name, hit);
  }
}

function restoreAttrs(el: Element) {
  const saved = originalAttr.get(el);
  if (!saved) return;
  for (const name of ATTRS) {
    if (saved[name] !== undefined && el.getAttribute(name) === saved[`~${name}`]) el.setAttribute(name, saved[name]);
    delete saved[`~${name}`];
  }
}

function walk(root: Node, restore: boolean) {
  if (root.nodeType === Node.TEXT_NODE) {
    if (restore) restoreText(root as Text);
    else translateText(root as Text);
    return;
  }
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  const el = root as Element;
  if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || el.tagName === 'TEXTAREA') return;
  if (restore) restoreAttrs(el);
  else translateAttrs(el);
  for (const child of Array.from(el.childNodes)) walk(child, restore);
}

function start() {
  if (observer) return;
  observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === 'characterData') translateText(record.target as Text);
      else if (record.type === 'attributes') translateAttrs(record.target as Element);
      else record.addedNodes.forEach((node) => walk(node, false));
    }
  });
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ATTRS,
  });
}

window.addEventListener('message', (event: MessageEvent) => {
  const message = event.data as { app?: string; type?: string; value?: string };
  if (!message || message.app !== '*' || message.type !== 'language') return;
  const next: Lang = message.value === 'ar' ? 'ar' : 'en';
  if (next === lang) return;
  lang = next;
  document.documentElement.lang = next;
  if (next === 'ar') {
    start();
    walk(document.body, false);
  } else {
    observer?.disconnect();
    observer = null;
    walk(document.body, true);
  }
});
