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
  discord?: { name?: string; username?: string; avatar?: string } | null;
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
type View = 'quick' | 'online' | Page;

const NAV: { group: string; items: { id: View; label: string; icon: IconName; permission?: string }[] }[] = [
  {
    group: 'Control',
    items: [
      { id: 'quick', label: 'Quick actions', icon: 'bolt' },
      { id: 'online', label: 'Online players', icon: 'idCard' },
    ],
  },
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

const TITLES: Record<View, string> = {
  quick: 'Quick actions',
  online: 'Online players',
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
  const [view, setView] = useState<View>(open.target?.search ? 'online' : 'quick');
  const [modal, setModal] = useState<number | null>(open.target?.accountId ?? null);
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const [glide, setGlide] = useState<{ y: number; h: number } | null>(null);
  const navRef = useRef<HTMLElement>(null);
  const [playerId, setPlayerId] = useState<number | null>(null);
  const [reportCount, setReportCount] = useState(0);
  const { ask, element } = useDialog();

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

  useLayoutEffect(() => {
    const active = navRef.current?.querySelector<HTMLElement>(`.${menu.railOn}`);
    setGlide(active ? { y: active.offsetTop, h: active.offsetHeight } : null);
  }, [current, groups]);

  const section = groups.find((g) => g.items.some((n) => n.id === current))?.group ?? 'Players';
  const number = String(order.indexOf(current) + 1).padStart(2, '0');
  const rankLabel = ctx.ranks.find((r) => r.name === ctx.rank)?.label ?? ctx.rank ?? 'Staff';

  return (
    <Ctx.Provider value={ctx}>
      <div className={`${menu.root} ${menu.scene}`}>
        <div className={menu.win}>
          <i className={menu.sweep} />

          <aside className={menu.rail}>
            <div className={menu.railBrand}>
              <span className={menu.railMark}>
                <Icon name="shield" size={20} />
              </span>
              <div>
                <strong>
                  Match<b>Point</b>
                </strong>
                <small>Staff panel</small>
              </div>
            </div>

            <nav ref={navRef} className={menu.railNav}>
              {glide && (
                <i className={menu.railGlider} style={{ height: glide.h, transform: `translateY(${glide.y}px)` }} />
              )}
              {groups.map((g) => (
                <div key={g.group} className={menu.railGroup}>
                  <h3>{g.group}</h3>
                  {g.items.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      className={`${menu.railItem} ${current === n.id ? menu.railOn : ''}`}
                      style={{ animationDelay: `${80 + order.indexOf(n.id) * 28}ms` }}
                      onClick={() => {
                        if (view === n.id) return;
                        playSound('navigate');
                        setView(n.id);
                      }}
                    >
                      <span className={menu.railIcon}>
                        <Icon name={n.icon} size={16} />
                      </span>
                      <span className={menu.railLabel}>{n.label}</span>
                      {n.id === 'reports' && reportCount > 0 ? (
                        <em title="Open reports">{reportCount}</em>
                      ) : (
                        <small>{String(order.indexOf(n.id) + 1).padStart(2, '0')}</small>
                      )}
                    </button>
                  ))}
                </div>
              ))}
            </nav>

            <div className={menu.railUser}>
              <span className={menu.railAvatar}>
                {open.discord?.avatar ? <img src={open.discord.avatar} alt="" /> : <Icon name="user" size={16} />}
              </span>
              <div>
                <strong>{open.discord?.name ?? (ctx.self ? `Account #${ctx.self}` : 'Staff')}</strong>
                <small>{open.discord?.username ? `@${open.discord.username}` : 'Discord not linked'}</small>
              </div>
              <em>{rankLabel}</em>
            </div>
          </aside>

          <section className={menu.stage}>
            <header className={menu.stageHead}>
              <span key={`n-${current}`} className={menu.stageNumber}>
                {number}
              </span>
              <div key={`t-${view}`} className={menu.stageTitle}>
                <small>{section}</small>
                <h1>{TITLES[view]}</h1>
              </div>
              <span className={menu.stageKeys}>
                <kbd>TAB</kbd> Next <kbd>ESC</kbd> Close
              </span>
              <button type="button" className={menu.stageClose} title="Close" onClick={() => call('admin', 'close')}>
                <Icon name="x" size={16} />
              </button>
              <i key={`l-${view}`} className={menu.stageLine} />
            </header>

            <div key={view} className={menu.stageBody}>
              {view === 'quick' && (
                <div className={menu.quick}>
                  <MainMenu initialMode={open.mode ?? 'normal'} prompt={setPrompt} blocked={layered} />
                </div>
              )}
              {view === 'online' && (
                <PlayersPage maxPlayers={open.maxPlayers ?? 48} search={open.target?.search ?? ''} onOpen={setModal} />
              )}
              {view !== 'quick' && view !== 'online' && (
                <div className={menu.panel}>
                  <div className={`${styles.shell} ${menu.shell}`}>
                    <div className={styles.frame}>
                      <main className={styles.main}>
                        {view === 'overview' && <Overview />}
                        {view === 'reports' && <Reports />}
                        {view === 'players' && <Players />}
                        {view === 'player' && playerId !== null && (
                          <PlayerPage accountId={playerId} onBack={() => setView('players')} />
                        )}
                        {view === 'matches' && <Matches />}
                        {view === 'queue' && <Queue />}
                        {view === 'radio' && <Radio />}
                        {view === 'punishments' && <Punishments />}
                        {view === 'logs' && <Logs />}
                        {view === 'world' && <World />}
                        {view === 'tools' && <Tools />}
                        {view === 'ranks' && <Ranks />}
                      </main>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>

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
