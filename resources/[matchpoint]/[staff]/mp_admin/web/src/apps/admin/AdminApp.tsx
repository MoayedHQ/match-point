import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { call, subscribe } from '../../core/nui';
import { playSound } from '../../core/audio';
import { useDialog } from '../../components/Dialog';
import { Icon, type IconName } from '../../components/Icon';
import { pushSnack } from '../alerts/Alerts';
import { Ctx, type AdminContext, type ItemOption, type NameOptions, type Rank } from './shared';
import { MainMenu } from './menu/MainMenu';
import { PlayersPage } from './menu/PlayersPage';
import { PlayerModal } from './menu/PlayerModal';
import { PromptDialog, type Prompt } from './menu/PromptDialog';
import { Overview } from './pages/Overview';
import { Players } from './pages/Players';
import { PlayerPage } from './pages/PlayerPage';
import { Punishments } from './pages/Punishments';
import { Logs } from './pages/Logs';
import { Tools } from './pages/Tools';
import { World } from './pages/World';
import { Matches } from './pages/Matches';
import { Queue } from './pages/Queue';
import { Radio } from './pages/Radio';
import { Reports } from './pages/Reports';
import { Ranks } from './pages/Ranks';
import styles from './admin.module.css';
import menu from './menu/menu.module.css';

interface OpenPayload {
  permissions: string[];
  rank: string | null;
  ranks: Rank[];
  items: ItemOption[];
  self: number | null;
  imagePath?: string;
  nameOptions?: NameOptions;
  serverName?: string;
  maxPlayers?: number;
  mode?: 'noclip' | 'godmode' | 'superjump' | 'normal';
  target?: { accountId?: number; search?: string };
}

type Page =
  | 'overview'
  | 'ranks'
  | 'reports'
  | 'players'
  | 'player'
  | 'matches'
  | 'queue'
  | 'radio'
  | 'punishments'
  | 'logs'
  | 'world'
  | 'tools';
type Tab = 'main' | 'players' | 'panel';

const TABS: { id: Tab; label: string }[] = [
  { id: 'main', label: 'Main' },
  { id: 'players', label: 'Players' },
  { id: 'panel', label: 'Panel' },
];

const NAV: { group: string; items: { id: Page; label: string; icon: IconName; permission?: string }[] }[] = [
  { group: 'Monitoring', items: [{ id: 'overview', label: 'Dashboard', icon: 'dashboard' }] },
  {
    group: 'Players',
    items: [
      { id: 'reports', label: 'Reports', icon: 'megaphone', permission: 'report.view' },
      { id: 'players', label: 'All players', icon: 'users' },
      { id: 'punishments', label: 'Records', icon: 'shield' },
      { id: 'queue', label: 'Connection queue', icon: 'clock', permission: 'queue.manage' },
      { id: 'radio', label: 'Radio', icon: 'radio', permission: 'radio.manage' },
    ],
  },
  { group: 'Ranked', items: [{ id: 'matches', label: 'Matches', icon: 'target', permission: 'ranked.manage' }] },
  {
    group: 'System',
    items: [
      { id: 'ranks', label: 'Ranks', icon: 'crown', permission: 'admin.manageRoles' },
      { id: 'logs', label: 'Audit logs', icon: 'list', permission: 'admin.viewLogs' },
      { id: 'world', label: 'World', icon: 'cloudSun', permission: 'world.control' },
      { id: 'tools', label: 'Tools', icon: 'terminal' },
    ],
  },
];

const TITLES: Record<Page, string> = {
  overview: 'Dashboard',
  reports: 'Reports',
  players: 'All players',
  player: 'Player file',
  matches: 'Matches',
  queue: 'Connection queue',
  radio: 'Radio',
  punishments: 'Records',
  logs: 'Audit logs',
  world: 'World',
  tools: 'Tools',
  ranks: 'Ranks',
};

const isTyping = () => ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName ?? '');

export function AdminApp({ payload }: { payload: unknown }) {
  const open = payload as OpenPayload;
  const [tab, setTab] = useState<Tab>(open.target?.search ? 'players' : 'main');
  const [modal, setModal] = useState<number | null>(open.target?.accountId ?? null);
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const [page, setPage] = useState<Page>('overview');
  const [glide, setGlide] = useState<{ y: number; h: number } | null>(null);
  const navRef = useRef<HTMLElement>(null);
  const [playerId, setPlayerId] = useState<number | null>(null);
  const [reportCount, setReportCount] = useState(0);
  const { ask, element } = useDialog();

  const showFile = (accountId: number) => {
    setPlayerId(accountId);
    setPage('player');
    setModal(null);
    setTab('panel');
  };

  const ctx = useMemo<AdminContext>(() => {
    const permissions = open.permissions ?? [];
    return {
      permissions,
      rank: open.rank,
      ranks: open.ranks ?? [],
      items: open.items ?? [],
      self: open.self ?? null,
      imagePath: open.imagePath ?? 'nui://mp_inventory/web/images/',
      nameOptions: open.nameOptions ?? {
        fonts: [{ key: 'barlow', label: 'Barlow' }],
        maxName: 24,
        maxEmoji: 8,
        defaultColor: '#FFFFFF',
        defaultFont: 'barlow',
      },
      can: (p: string) => permissions.includes('*') || permissions.includes(p),
      ask,
      toast: (text, kind = 'info') => pushSnack(text, kind),
      openPlayer: (accountId: number) => {
        playSound('select');
        showFile(accountId);
      },
    };
  }, [open]);

  useEffect(() => {
    if (!ctx.can('report.view')) return undefined;
    call<{ reports: unknown[]; open: number }>('admin', 'reports', { filter: 'open' }).then((r) => {
      if (r.ok && r.data) setReportCount(r.data.open);
    });
    return subscribe((message) => {
      if (message.app === 'admin' && message.action === 'reportCount')
        setReportCount(Number((message.payload as { count: number }).count) || 0);
    });
  }, []);

  const needsInput = tab !== 'main' || modal !== null || prompt !== null || element !== null;
  useEffect(() => {
    call('admin', 'focus', { input: needsInput });
  }, [needsInput]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || (e.key === 'Backspace' && !isTyping())) {
        e.preventDefault();
        if (element) return;
        if (prompt) setPrompt(null);
        else if (modal !== null) setModal(null);
        else call('admin', 'close');
      } else if (e.key === 'Tab' && !element && !prompt && modal === null) {
        e.preventDefault();
        if (e.repeat) return;
        playSound('navigate');
        setTab((value) => TABS[(TABS.findIndex((t) => t.id === value) + 1) % TABS.length].id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [prompt, modal, element]);

  useLayoutEffect(() => {
    const active = navRef.current?.querySelector<HTMLElement>(`.${styles.navActive}`);
    setGlide(active ? { y: active.offsetTop, h: active.offsetHeight } : null);
  }, [page, tab]);

  const rankLabel = ctx.ranks.find((r) => r.name === ctx.rank)?.label ?? ctx.rank ?? 'Staff';

  return (
    <Ctx.Provider value={ctx}>
      <div className={menu.root}>
        <header className={menu.bar}>
          <div className={menu.brand}>
            <span className={menu.mark}>
              <Icon name="shield" size={20} />
            </span>
            <div>
              <div className={menu.logo}>
                Match<b>Point</b>
              </div>
              <p className={menu.who}>Staff panel</p>
            </div>
          </div>
          <div className={menu.pages} role="tablist">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                className={tab === t.id ? menu.pageOn : ''}
                onClick={() => {
                  playSound('navigate');
                  setTab(t.id);
                }}
              >
                {t.label}
                {t.id === 'panel' && reportCount > 0 && <em title="Open reports">{reportCount}</em>}
              </button>
            ))}
          </div>
          <div className={menu.chip}>
            <small>{rankLabel}</small>
            <b>{ctx.self ? `#${ctx.self}` : 'Staff'}</b>
          </div>
          <button type="button" className={menu.barClose} title="Close" onClick={() => call('admin', 'close')}>
            <Icon name="x" size={16} />
          </button>
        </header>

        {tab === 'main' && (
          <div className={menu.side}>
            <p className={menu.sideHead}>
              Quick actions<span>Arrows to move · Enter to use</span>
            </p>
            <MainMenu initialMode={open.mode ?? 'normal'} prompt={setPrompt} blocked={needsInput} />
          </div>
        )}

        {tab === 'players' && (
          <PlayersPage maxPlayers={open.maxPlayers ?? 48} search={open.target?.search ?? ''} onOpen={setModal} />
        )}

        {tab === 'panel' && (
          <div className={menu.panel}>
            <div className={`${styles.shell} ${menu.shell}`}>
              <aside className={styles.sidebar}>
                <nav ref={navRef} className={styles.nav}>
                  {glide && (
                    <i
                      className={styles.navGlider}
                      style={{ height: glide.h, transform: `translateY(${glide.y}px)` }}
                    />
                  )}
                  {NAV.map((section) => {
                    const items = section.items.filter((n) => !n.permission || ctx.can(n.permission));
                    if (items.length === 0) return null;
                    return (
                      <div key={section.group} className={styles.navGroup}>
                        <h3>{section.group}</h3>
                        {items.map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            className={`${styles.navItem} ${page === n.id || (n.id === 'players' && page === 'player') ? styles.navActive : ''}`}
                            onClick={() => {
                              playSound('navigate');
                              setPage(n.id);
                            }}
                          >
                            <Icon name={n.icon} size={16} />
                            <span>{n.label}</span>
                            {n.id === 'reports' && reportCount > 0 && (
                              <em className={styles.navCount}>{reportCount}</em>
                            )}
                          </button>
                        ))}
                      </div>
                    );
                  })}
                </nav>
              </aside>
              <div className={styles.frame}>
                <header className={styles.top}>
                  <h1 className={styles.topTitle}>{TITLES[page]}</h1>
                  <button type="button" className={styles.close} title="Close" onClick={() => call('admin', 'close')}>
                    <Icon name="x" size={16} />
                  </button>
                </header>
                <main key={page} className={styles.main}>
                  {page === 'overview' && <Overview />}
                  {page === 'reports' && <Reports />}
                  {page === 'players' && <Players />}
                  {page === 'player' && playerId !== null && (
                    <PlayerPage accountId={playerId} onBack={() => setPage('players')} />
                  )}
                  {page === 'matches' && <Matches />}
                  {page === 'queue' && <Queue />}
                  {page === 'radio' && <Radio />}
                  {page === 'punishments' && <Punishments />}
                  {page === 'logs' && <Logs />}
                  {page === 'world' && <World />}
                  {page === 'tools' && <Tools />}
                  {page === 'ranks' && <Ranks />}
                </main>
              </div>
            </div>
          </div>
        )}

        {modal !== null && (
          <PlayerModal
            key={modal}
            accountId={modal}
            prompt={setPrompt}
            onClose={() => setModal(null)}
            onFullProfile={() => showFile(modal)}
            onHide={() => call('admin', 'close')}
          />
        )}
        {prompt && (
          <PromptDialog
            prompt={prompt}
            onClose={() => setPrompt(null)}
            onEmpty={() => pushSnack('You cannot have an empty input.', 'error')}
          />
        )}
        {element}
      </div>
    </Ctx.Provider>
  );
}
