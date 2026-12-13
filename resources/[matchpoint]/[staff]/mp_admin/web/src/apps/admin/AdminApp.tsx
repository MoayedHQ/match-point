import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';

import { BrandMark } from '../../components/BrandMark';
import { useBrand } from '../../core/brand';
import { call, subscribe } from '../../core/nui';
import { playSound } from '../../core/audio';
import { useDialog } from '../../components/Dialog';
import { Icon, type IconName } from '../../components/Icon';
import { pushSnack } from '../alerts/Alerts';
import { Ctx, type AdminContext, type ItemOption, type NameOptions, type Rank } from './shared';
import { OrbitBlock } from './menu/Orbit';
import { MainMenu } from './menu/MainMenu';
import { PlayersPage } from './menu/PlayersPage';
import { PlayerModal } from './menu/PlayerModal';
import { PromptDialog, type Prompt } from './menu/PromptDialog';
import { Home } from './pages/Home';
import { LiveMap } from './pages/LiveMap';
import { Players } from './pages/Players';
import { PlayerPage } from './pages/PlayerPage';
import { Punishments } from './pages/Punishments';
import { Logs } from './pages/Logs';
import { World } from './pages/World';
import { Matches } from './pages/Matches';
import { Queue } from './pages/Queue';
import { Radio } from './pages/Radio';
import { Reports } from './pages/Reports';
import { Ranks } from './pages/Ranks';
import { Resources, ServerControl } from './pages/Server';
import styles from './admin.module.css';
import menu from './menu/menu.module.css';
import side from './menu/side.module.css';
import shell from './shell.module.css';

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
  discord?: { name?: string; username?: string; avatar?: string } | null;
}

type Page =
  | 'overview'
  | 'map'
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
  | 'server'
  | 'resources';
type View = 'quick' | 'online' | Page;

const NAV: {
  group: string;
  items: { id: View; note: string; label: string; icon: IconName; permission?: string }[];
}[] = [
  {
    group: 'Overview',
    items: [
      { id: 'overview', note: 'Server numbers at a glance', label: 'Dashboard', icon: 'dashboard' },
      { id: 'map', note: 'Where every player is, live', label: 'Live Map', icon: 'map' },
      {
        id: 'reports',
        note: 'Reports waiting for staff',
        label: 'Reports',
        icon: 'megaphone',
        permission: 'report.view',
      },
      {
        id: 'logs',
        note: 'Every staff action recorded',
        label: 'Logs',
        icon: 'list',
        permission: 'admin.viewLogs',
      },
    ],
  },
  {
    group: 'Players',
    items: [
      { id: 'online', note: 'Everyone connected right now', label: 'Online Players', icon: 'users' },
      { id: 'players', note: 'Search every account', label: 'All Accounts', icon: 'idCard' },
      { id: 'punishments', note: 'Bans, jails, mutes and warns', label: 'Records', icon: 'shield' },
      { id: 'matches', note: 'Live ranked matches', label: 'Matches', icon: 'target', permission: 'ranked.manage' },
      {
        id: 'queue',
        note: 'Who is waiting to join',
        label: 'Connection Queue',
        icon: 'clock',
        permission: 'queue.manage',
      },
      {
        id: 'radio',
        note: 'Blocked and restricted',
        label: 'Radio',
        icon: 'radio',
        permission: 'radio.manage',
      },
    ],
  },
  {
    group: 'Tools',
    items: [
      { id: 'quick', note: 'Your own modes and tools', label: 'Actions', icon: 'bolt' },
      { id: 'world', note: 'Time and weather', label: 'World', icon: 'cloudSun', permission: 'world.control' },
      {
        id: 'server',
        note: 'Restart and hurricane times',
        label: 'Hurricane',
        icon: 'storm',
        permission: 'server.control',
      },
    ],
  },
  {
    group: 'Server',
    items: [
      {
        id: 'resources',
        note: 'Start, stop and restart',
        label: 'Resources',
        icon: 'box',
        permission: 'server.control',
      },
      {
        id: 'ranks',
        note: 'Staff ranks and permissions',
        label: 'Permissions',
        icon: 'crown',
        permission: 'admin.manageRoles',
      },
    ],
  },
];

const isTyping = () => ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName ?? '');

export function AdminApp({ payload }: { payload: unknown }) {
  const brand = useBrand();
  const open = payload as OpenPayload;
  const [view, setView] = useState<View>(open.target?.search ? 'online' : 'overview');
  const [query, setQuery] = useState(open.target?.search ?? '');
  const [typed, setTyped] = useState('');
  const searchBox = useRef<HTMLInputElement>(null);
  const [modal, setModal] = useState<number | null>(open.target?.accountId ?? null);
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const [playerId, setPlayerId] = useState<number | null>(null);
  const [reportCount, setReportCount] = useState(0);
  const { ask, element } = useDialog();
  const [frame, setFrame] = useState<CSSProperties>({});

  useLayoutEffect(() => {
    const fit = () => {
      const scale = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
      setFrame({
        '--s': scale,
        '--w': `${window.innerWidth / scale}px`,
        '--h': `${window.innerHeight / scale}px`,
      } as CSSProperties);
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  const showFile = (accountId: number) => {
    setPlayerId(accountId);
    setView('player');
    setModal(null);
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

  const groups = useMemo(
    () =>
      NAV.map((section) => ({
        group: section.group,
        items: section.items.filter((n) => !n.permission || ctx.can(n.permission)),
      })).filter((section) => section.items.length > 0),
    [ctx],
  );
  const order = useMemo(() => groups.flatMap((section) => section.items.map((n) => n.id)), [groups]);
  const current: View = view === 'player' ? 'players' : view;
  const layered = modal !== null || prompt !== null || element !== null;

  useEffect(() => {
    call('admin', 'focus', { input: true });
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || (e.key === 'Backspace' && !isTyping())) {
        e.preventDefault();
        if (element) return;
        if (prompt) setPrompt(null);
        else if (modal !== null) setModal(null);
        else call('admin', 'close');
      } else if (e.key === '/' && !layered && !isTyping() && searchBox.current) {
        e.preventDefault();
        searchBox.current.focus();
      } else if (e.key === 'Tab' && !layered) {
        e.preventDefault();
        if (e.repeat || order.length === 0) return;
        playSound('navigate');
        const step = e.shiftKey ? -1 : 1;
        setView(order[(Math.max(0, order.indexOf(current)) + step + order.length) % order.length]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [prompt, modal, element, layered, order, current]);

  const go = (id: View) => {
    if (view === id && modal === null) return;
    playSound('navigate');
    setModal(null);
    setView(id);
  };
  const currentItem = groups.flatMap((g) => g.items).find((n) => n.id === current);
  const currentLabel = currentItem?.label ?? '';
  const currentNote = currentItem?.note ?? '';
  const rankLabel = ctx.ranks.find((r) => r.name === ctx.rank)?.label ?? ctx.rank ?? 'Staff';

  const pages = (
    <>
      {view === 'quick' && <MainMenu initialMode={open.mode ?? 'normal'} prompt={setPrompt} />}
      {view === 'online' && (
        <PlayersPage key={query} maxPlayers={open.maxPlayers ?? 48} search={query} onOpen={setModal} />
      )}
      {view === 'map' && <LiveMap onOpen={setModal} />}
      {view === 'reports' && <Reports />}
      {view === 'players' && <Players />}
      {view === 'matches' && <Matches />}
      {view === 'queue' && <Queue />}
      {view === 'radio' && <Radio />}
      {view === 'punishments' && <Punishments />}
      {view === 'logs' && <Logs />}
      {view === 'world' && <World />}
      {view === 'server' && <ServerControl />}
      {view === 'resources' && <Resources />}
      {view === 'ranks' && <Ranks />}
    </>
  );
  const playerLayer = modal !== null && (
    <PlayerModal
      key={modal}
      accountId={modal}
      prompt={setPrompt}
      onClose={() => setModal(null)}
      onFullProfile={() => showFile(modal)}
      onHide={() => call('admin', 'close')}
    />
  );
  const layers = (
    <>
      {playerLayer}
      {prompt && (
        <PromptDialog
          prompt={prompt}
          onClose={() => setPrompt(null)}
          onEmpty={() => pushSnack('You cannot have an empty input.', 'error')}
        />
      )}
      {element}
    </>
  );

  const runSearch = () => {
    playSound('select');
    setQuery(typed.trim());
    setView('online');
    searchBox.current?.blur();
  };
  const home = view === 'overview';

  return (
    <Ctx.Provider value={ctx}>
      <div className={`${menu.root} ${side.root}`} data-layout="panel" style={frame}>
        <div className={shell.shade} />
        <div className={`${menu.hud} ${side.panel} ${side.wide} ${shell.win}`}>
          <header className={shell.bar}>
            <div className={shell.brand}>
              <BrandMark className={shell.logo} />
              <div>
                <b>{brand.name ? brand.name.toUpperCase() : 'ADMIN PANEL'}</b>
                {brand.name && <small>ADMIN PANEL</small>}
              </div>
            </div>
            <label className={shell.search}>
              <Icon name="search" size={18} />
              <input
                ref={searchBox}
                value={typed}
                placeholder="Search online players by name or ID..."
                maxLength={40}
                spellCheck={false}
                onChange={(e) => setTyped(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') runSearch();
                }}
              />
              <kbd>/</kbd>
            </label>
            <div className={shell.who}>
              <div>
                <strong>{open.discord?.name ?? (ctx.self ? `Account #${ctx.self}` : 'Staff')}</strong>
                <em>{rankLabel}</em>
              </div>
              <span>
                {open.discord?.avatar ? <img src={open.discord.avatar} alt="" /> : <Icon name="user" size={18} />}
              </span>
            </div>
            {ctx.can('report.view') && (
              <button type="button" className={shell.tool} title="Reports" onClick={() => go('reports')}>
                <Icon name="megaphone" size={20} />
                {reportCount > 0 && <em>{reportCount}</em>}
              </button>
            )}
            <button type="button" className={shell.tool} title="Close" onClick={() => call('admin', 'close')}>
              <Icon name="x" size={20} />
            </button>
          </header>

          <nav className={shell.nav}>
            {groups.map((g, gi) => (
              <div key={g.group} style={{ display: 'contents' }}>
                <span className={shell.navTitle} style={{ '--i': gi * 3 } as CSSProperties}>
                  {g.group}
                </span>
                {g.items.map((n, ni) => (
                  <button
                    key={n.id}
                    type="button"
                    data-nav={n.label}
                    style={{ '--i': gi * 3 + ni + 1 } as CSSProperties}
                    className={`${shell.navItem} ${current === n.id ? shell.navOn : ''}`}
                    onClick={() => go(n.id)}
                  >
                    <Icon name={n.icon} size={20} />
                    {n.label}
                    {n.id === 'reports' && reportCount > 0 && <em>{reportCount}</em>}
                  </button>
                ))}
              </div>
            ))}
          </nav>

          <section className={`${side.body} ${shell.main}`}>
            {home ? (
              <Home key="home" reportCount={reportCount} go={go} prompt={setPrompt} />
            ) : (
              <>
                <header key={`head-${view}`} className={shell.pageHead}>
                  <h1>{view === 'player' ? 'Player file' : currentLabel}</h1>
                  <p>{view === 'player' ? 'Full record and actions for one player' : currentNote}</p>
                </header>
                <div key={view} className={side.content}>
                  <OrbitBlock.Provider value={layered}>
                    {view === 'player' ? (
                      <div className={`${menu.panel} ${menu.oScope}`}>
                        <div className={`${styles.shell} ${menu.shell} ${styles.pSide} ${styles.pWide}`}>
                          <div className={styles.frame}>
                            <main className={styles.main}>
                              {playerId !== null && (
                                <PlayerPage accountId={playerId} onBack={() => setView('players')} />
                              )}
                            </main>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className={`${side.page} ${styles.pWide}`}>{pages}</div>
                    )}
                  </OrbitBlock.Provider>
                </div>
                <footer className={side.hints}>
                  <span>
                    <kbd>Tab</kbd>Next section
                  </span>
                  <span>
                    <kbd>↑</kbd>
                    <kbd>↓</kbd>Select
                  </span>
                  <span>
                    <kbd>Enter</kbd>Run
                  </span>
                  <span>
                    <kbd>Esc</kbd>Close
                  </span>
                </footer>
              </>
            )}
          </section>
        </div>

        {layers}
      </div>
    </Ctx.Provider>
  );
}
