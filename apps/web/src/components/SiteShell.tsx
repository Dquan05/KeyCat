import * as Dialog from '@radix-ui/react-dialog';
import { useContext, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import type { IconType } from 'react-icons';
import {
  TbAlertTriangle,
  TbArrowLeft,
  TbArrowRight,
  TbArrowUpRight,
  TbBook2,
  TbChevronDown,
  TbCompass,
  TbFileText,
  TbFlame,
  TbGift,
  TbHistory,
  TbHome,
  TbKeyboard,
  TbKey,
  TbLayoutDashboard,
  TbLayoutSidebarLeftCollapse,
  TbLayoutSidebarLeftExpand,
  TbLogout,
  TbMoon,
  TbPlus,
  TbSettings,
  TbShield,
  TbShoppingBag,
  TbStarFilled,
  TbStopwatch,
  TbSun,
  TbTrophy,
  TbUser,
} from 'react-icons/tb';
import { LocaleContext, useT } from '../Locale';
import { useShopLoadout } from '../cat-house/shop-context';
import { RewardCodeDialog } from '../cat-house/RewardCodeDialog';
import '../cat-house/commerce.css';
import { adminGroups, adminOverview } from '../admin/admin-navigation';
import type { Session } from '../RequireSession';
import { apiRequest, type Account } from '../auth/auth-api';
import type { Settings } from '../profile/ProfilePage';
import { Button } from './ui/Button';
import { Sheet } from './ui/Sheet';

type Label = Parameters<ReturnType<typeof useT>>[0];
type NavigationEntry = {
  to: string;
  label: Label;
  icon: IconType;
  exact?: boolean;
  alternatePath?: string;
};
type ShellProps = {
  session: Account | Session | null;
  onLogout: () => Promise<void>;
  settings: Settings;
  saveSettings: (changes: Partial<Settings>) => Promise<void>;
};

const community: NavigationEntry[] = [
  { to: '/explore', label: 'explore', icon: TbCompass },
  { to: '/leaderboards', label: 'leaderboards', icon: TbTrophy },
];
const publicNav: NavigationEntry[] = [
  { to: '/', label: 'home', icon: TbHome, exact: true },
  ...community,
];
const shopNavigation = {
  to: '/cat-house',
  label: 'catHouse',
  icon: TbShoppingBag,
} as const;
const memberGroups: { title: Label; items: NavigationEntry[] }[] = [
  {
    title: 'navLearning',
    items: [
      { to: '/dashboard', label: 'dashboard', icon: TbLayoutDashboard },
      { to: '/lessons', label: 'lessons', icon: TbBook2 },
      {
        to: '/speed-test',
        alternatePath: '/typing-assessment',
        label: 'typingCheck',
        icon: TbStopwatch,
      },
    ],
  },
  {
    title: 'navProgress',
    items: [
      { to: '/history', label: 'history', icon: TbHistory },
      { to: '/templates', label: 'myTemplates', icon: TbFileText },
    ],
  },
  {
    title: 'navCommunity',
    items: [...community, { to: '/duels', label: 'duels', icon: TbTrophy }],
  },
];

const ambientStars = Array.from({ length: 28 }, (_, index) => ({
  id: index,
  top: `${((index * 37) % 88) + 4}%`,
  left: `${((index * 53) % 94) + 3}%`,
  size: `${(index % 3) * 0.7 + 1.2}px`,
  dur: `${2.8 + (index % 4) * 0.8}s`,
  delay: `${(index % 5) * 0.65}s`,
}));

function KeyCatRoundEmblem() {
  return (
    <img
      src="/brand/logo-tron.png"
      width="40"
      height="40"
      alt=""
      className="kc-brand-emblem"
    />
  );
}

function Brand({
  to = '/',
  subtitle,
}: {
  to?: string;
  subtitle?: string;
}) {
  return (
    <Link className="brand shell-brand" to={to} aria-label="KeyCat">
      <span className="kc-brand-icon">
        <KeyCatRoundEmblem />
      </span>
      <span className="kc-brand-text shell-wordmark">
        <strong>
          Key<span>Cat</span>
        </strong>
        {subtitle && <small>{subtitle}</small>}
      </span>
    </Link>
  );
}

function NavItems({
  items,
  onNavigate,
  compact,
}: {
  items: NavigationEntry[];
  onNavigate?: () => void;
  compact?: boolean;
}) {
  const t = useT();
  const { pathname } = useLocation();
  return items.map(({ to, label, icon: Icon, exact, alternatePath }) => (
    <NavLink
      to={to}
      key={to}
      end={exact}
      className={alternatePath === pathname ? 'active' : undefined}
      aria-current={alternatePath === pathname ? 'page' : undefined}
      title={compact ? t(label) : undefined}
      aria-label={compact ? t(label) : undefined}
      onClick={onNavigate}
    >
      <Icon size={19} aria-hidden="true" />
      <span>{t(label)}</span>
    </NavLink>
  ));
}

function Appearance({
  settings,
  saveSettings,
  showTheme = true,
}: Pick<ShellProps, 'settings' | 'saveSettings'> & { showTheme?: boolean }) {
  const t = useT();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const dark = settings.theme === 'dark';

  async function change(changes: Partial<Settings>) {
    setSaving(true);
    setError(false);
    try {
      await saveSettings(changes);
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <label className="header-setting">
        <span className="sr-only">{t('language')}</span>
        <select
          value={settings.uiLanguage}
          disabled={saving}
          onChange={(event) =>
            void change({
              uiLanguage: event.target.value as Settings['uiLanguage'],
            })
          }
        >
          <option value="vi">VI</option>
          <option value="en">EN</option>
        </select>
      </label>
      {showTheme && (
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="kc-theme-toggle"
          aria-label={t('theme')}
          aria-pressed={dark}
          title={t(dark ? 'themeBlackCat' : 'themeWhiteCat')}
          disabled={saving}
          onClick={() => void change({ theme: dark ? 'light' : 'dark' })}
        >
          {dark ? (
            <TbMoon size={19} aria-hidden="true" />
          ) : (
            <TbSun size={19} aria-hidden="true" />
          )}
        </Button>
      )}
      {error && (
        <p className="notice notice-error shell-alert" role="alert">
          {t('appearanceFailure')}
        </p>
      )}
    </>
  );
}

function TopbarStats() {
  const t = useT();
  const locale = useContext(LocaleContext);
  const { collection } = useShopLoadout();
  const fmt = new Intl.NumberFormat(locale);
  const score = collection ? fmt.format(collection.totalScore ?? 0) : '–';
  const fish = collection ? fmt.format(collection.balance) : '–';
  const streak = collection ? fmt.format(collection.onlineStreak ?? 0) : '–';

  return (
    <div className="kc-topbar-stats">
      <div className="kc-topbar-stat-group">
        <span
          className="kc-topbar-stat"
          role="group"
          title={t('onlineStreak')}
          aria-label={`${t('onlineStreak')}: ${streak} ${t('streakDays')}`}
        >
          <TbFlame className="kc-topbar-flame" size={17} aria-hidden="true" />
          <span className="font-mono-typing">{streak}</span>
          <span className="kc-topbar-streak-unit">{t('streakDays')}</span>
        </span>
        <Link
          to="/leaderboards"
          className="kc-topbar-stat kc-topbar-stat--score"
          title={t('accumulatedScore')}
          aria-label={`${t('accumulatedScore')}: ${score}`}
        >
          <span className="kc-topbar-star-icon" aria-hidden="true">
            <TbStarFilled size={16} />
          </span>
          <span className="font-mono-typing">{score}</span>
        </Link>
      </div>
      <div
        className="kc-topbar-stat kc-topbar-stat--fish"
        title={t('fishCoins')}
      >
        <img
          src="/brand/fish-coin.png"
          alt=""
          className="kc-topbar-fish-icon"
          aria-hidden="true"
        />
        <span className="font-mono-typing" role="group" aria-label={`${t('fishCoins')}: ${fish}`}>
          {fish}
        </span>
        <Link to="/cat-house/payments" className="kc-topbar-topup" aria-label={t('payments')} title={t('payments')}>
          <TbPlus size={16} aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}

function AccountMenu({
  session,
  onLogout,
}: {
  session: Account | Session;
  onLogout: ShellProps['onLogout'];
}) {
  const t = useT();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  const [redeemOpen, setRedeemOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const person = 'username' in session ? session : null;
  const name = person?.displayName || person?.username || t('account');
  const avatar = person?.avatarUrl;
  const [failedAvatar, setFailedAvatar] = useState<string | null>(null);

  async function signOut() {
    setError(false);
    setPending(true);
    try {
      await onLogout();
    } catch {
      setError(true);
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="account-menu">
      <Dialog.Root modal={false}>
        <Dialog.Trigger asChild>
          <Button
            ref={trigger}
            type="button"
            variant="ghost"
            className="account-trigger"
            aria-label={t('accountMenu')}
          >
            <span className="account-avatar">
              {avatar && avatar !== failedAvatar ? (
                <img
                  src={avatar}
                  alt=""
                  onError={() => setFailedAvatar(avatar)}
                />
              ) : (
                <TbUser size={18} aria-hidden="true" />
              )}
            </span>
            <TbChevronDown size={15} aria-hidden="true" />
          </Button>
        </Dialog.Trigger>
        <Dialog.Content className="account-panel" aria-describedby={undefined}>
          <Dialog.Title>{name}</Dialog.Title>
          <Dialog.Close asChild>
            <Link to="/profile">
              <TbUser size={17} aria-hidden="true" />
              {t('profile')}
            </Link>
          </Dialog.Close>
          <Dialog.Close asChild>
            <Link to="/settings">
              <TbSettings size={17} aria-hidden="true" />
              {t('accountSettings')}
            </Link>
          </Dialog.Close>
          <Dialog.Close asChild>
            <Link to="/settings/password">
              <TbKey size={17} aria-hidden="true" />
              {t('password')}
            </Link>
          </Dialog.Close>
          <Dialog.Close asChild>
            <Button type="button" variant="ghost" onClick={() => setRedeemOpen(true)}>
              <TbGift size={17} aria-hidden="true" />
              {t('redeemRewardCode')}
            </Button>
          </Dialog.Close>
          <Button
            type="button"
            variant="ghost"
            disabled={pending}
            onClick={() => void signOut()}
          >
            <TbLogout size={17} aria-hidden="true" />
            {t('logout')}
          </Button>
          {error && (
            <p className="notice notice-error" role="alert">
              {t('logoutFailure')}
            </p>
          )}
        </Dialog.Content>
      </Dialog.Root>
      <RewardCodeDialog
        open={redeemOpen}
        onOpenChange={setRedeemOpen}
        restoreFocus={() => trigger.current?.focus()}
      />
    </div>
  );
}

function ShellMain() {
  return (
    <main id="main-content" tabIndex={-1}>
      <Outlet />
    </main>
  );
}

function SkipLink() {
  const t = useT();
  return (
    <a className="skip-link" href="#main-content">
      {t('skip')}
    </a>
  );
}

const AUTH_ROUTES = new Set([
  '/login',
  '/admin/login',
  '/register',
  '/forgot-password',
  '/reset-password',
  '/verify-email',
  '/resend-verification',
]);

type PublicSiteConfig = {
  maintenanceNotice: string;
  footerText: string;
};

let cachedSiteConfig: PublicSiteConfig | null = null;

function usePublicSiteConfig(): PublicSiteConfig | null {
  const [config, setConfig] = useState<PublicSiteConfig | null>(
    cachedSiteConfig,
  );
  useEffect(() => {
    if (cachedSiteConfig) return;
    let active = true;
    void apiRequest<PublicSiteConfig>('/public/site-config')
      .then((res) => {
        cachedSiteConfig = res.data;
        if (active) setConfig(res.data);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);
  return config;
}

function MaintenanceBar({ notice }: { notice?: string }) {
  const t = useT();
  if (!notice?.trim()) return null;
  return (
    <div className="kc-maintenance-bar" role="status">
      <TbAlertTriangle size={16} aria-hidden="true" />
      <span>
        <strong>{t('maintenanceNoticePrefix')}</strong> {notice}
      </span>
    </div>
  );
}

export function PublicShell({
  session,
  settings,
  saveSettings,
  onLogout,
}: ShellProps) {
  const t = useT();
  const { pathname } = useLocation();
  const landing = pathname === '/';
  const authPage = AUTH_ROUTES.has(pathname.replace(/\/+$/, '').toLowerCase());
  const [menuOpen, setMenuOpen] = useState(false);
  const siteConfig = usePublicSiteConfig();

  function guestActions(close?: () => void) {
    return (
      <>
        <Button variant="ghost" asChild>
          <Link to="/login" onClick={close}>
            {t('login')}
          </Link>
        </Button>
        <Button variant="accent" asChild>
          <Link to="/register" onClick={close}>
            {t('register')}
          </Link>
        </Button>
      </>
    );
  }

  if (authPage) {
    return (
      <div
        className="shell public-shell public-shell--auth"
        data-shell="public"
        data-theme={settings.theme}
      >
        <SkipLink />
        <div className="kc-auth-floating-tools">
          <Link to="/" className="kc-auth-back-home">
            <TbArrowLeft size={16} aria-hidden="true" />
            <span>{t('home')}</span>
          </Link>
          <Appearance settings={settings} saveSettings={saveSettings} />
        </div>
        <ShellMain />
      </div>
    );
  }

  return (
    <div
      className={
        landing
          ? 'shell public-shell public-shell--landing'
          : 'shell public-shell'
      }
      data-shell="public"
      data-theme={landing ? 'dark' : settings.theme}
    >
      <SkipLink />
      <header className="site-header">
        <div className="site-header__row">
          <Brand subtitle={landing ? t('brandTagline') : undefined} />
          <nav className="primary-nav" aria-label={t('navLabel')}>
            {landing && (
              <>
                <a href="#demo">{t('landingTry')}</a>
                <a href="#features">{t('landingPaths')}</a>
                <a href="#app-themes">{t('landingNavThemes')}</a>
              </>
            )}
            <NavItems items={landing ? community : publicNav} />
          </nav>
          <div className="header-tools">
            <Appearance
              settings={settings}
              saveSettings={saveSettings}
              showTheme={!landing}
            />
            {session ? (
              <>
                <Button
                  variant="accent"
                  asChild
                  className="public-dashboard-link"
                >
                  <Link to="/dashboard">
                    {t('dashboard')}
                    <TbArrowRight size={16} aria-hidden="true" />
                  </Link>
                </Button>
                <AccountMenu session={session} onLogout={onLogout} />
              </>
            ) : (
              <div className="desktop-account">{guestActions()}</div>
            )}
            <Sheet
              title={t('navLabel')}
              closeLabel={t('closeMenu')}
              open={menuOpen}
              onOpenChange={setMenuOpen}
              theme={landing ? 'dark' : settings.theme}
            >
              <nav aria-label={t('navLabel')}>
                {landing && (
                  <>
                    <a href="#demo" onClick={() => setMenuOpen(false)}>
                      {t('landingTry')}
                    </a>
                    <a href="#features" onClick={() => setMenuOpen(false)}>
                      {t('landingPaths')}
                    </a>
                    <a href="#app-themes" onClick={() => setMenuOpen(false)}>
                      {t('landingNavThemes')}
                    </a>
                  </>
                )}
                <NavItems
                  items={publicNav}
                  onNavigate={() => setMenuOpen(false)}
                />
              </nav>
              <div className="sheet-account">
                {session ? (
                  <Button variant="accent" asChild>
                    <Link to="/dashboard" onClick={() => setMenuOpen(false)}>
                      {t('dashboard')}
                    </Link>
                  </Button>
                ) : (
                  guestActions(() => setMenuOpen(false))
                )}
              </div>
            </Sheet>
          </div>
        </div>
      </header>
      <MaintenanceBar notice={siteConfig?.maintenanceNotice} />
      <ShellMain />
      <footer
        className={landing ? 'site-footer landing-footer' : 'site-footer'}
      >
        <div>
          <Brand />
          <span>{siteConfig?.footerText?.trim() || t('footer')}</span>
        </div>
        <nav aria-label={t('footerNav')}>
          {landing && (
            <div>
              <strong>{t('navLearning')}</strong>
              <a href="#demo">{t('landingTry')}</a>
              <Link to={session ? '/lessons' : '/login'}>{t('lessons')}</Link>
              <Link to={session ? '/speed-test' : '/login'}>
                {t('speedTest')}
              </Link>
            </div>
          )}
          <div>
            {landing && <strong>{t('navCommunity')}</strong>}
            <Link to="/explore">{t('explore')}</Link>
            <Link to="/leaderboards">{t('leaderboards')}</Link>
          </div>
        </nav>
      </footer>
    </div>
  );
}

const sidebarKey = 'keycat-sidebar-collapsed';

export function WorkspaceShell({
  session,
  settings,
  saveSettings,
  onLogout,
  admin = false,
}: ShellProps & { admin?: boolean }) {
  const t = useT();
  const { pathname } = useLocation();
  const practicing = !admin && /^\/practice\/[^/]+\/?$/.test(pathname);
  const [menuOpen, setMenuOpen] = useState(false);
  const siteConfig = usePublicSiteConfig();
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(sidebarKey) === 'true';
    } catch {
      return false;
    }
  });
  const groups: { title: Label; items: NavigationEntry[] }[] = admin
    ? [{ title: 'admin' as const, items: [adminOverview] }, ...adminGroups]
    : memberGroups;
  const label = t(admin ? 'admin' : 'memberNav');
  const sections = groups.flatMap(({ items }) => items);
  if (!admin) sections.push(shopNavigation);
  const active = sections.find(
    ({ to, exact, alternatePath }) =>
      pathname === alternatePath || pathname === to || (!exact && pathname.startsWith(to + '/')),
  );
  let title = active ? t(active.label) : label;
  if (practicing) title = t('practice');
  else if (pathname.startsWith('/results/')) title = t('result');
  else if (pathname === '/cat-house/payments') title = t('payments');
  else if (pathname.startsWith('/settings')) title = t('accountSettings');
  else if (pathname === '/profile') title = t('profile');

  function toggleSidebar() {
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem(sidebarKey, String(next));
    } catch {
      // Keep usable when storage is unavailable.
    }
  }

  function navigation(compact = false, onNavigate?: () => void) {
    return (
      <nav className="workspace-nav" aria-label={label}>
        {groups.map(({ title: group, items }) => (
          <div className="workspace-nav-group" key={group}>
            <p>{t(group)}</p>
            <NavItems items={items} compact={compact} onNavigate={onNavigate} />
          </div>
        ))}
        {!admin && (
          <div className="workspace-nav-store">
            <NavItems items={[shopNavigation]} compact={compact} onNavigate={onNavigate} />
          </div>
        )}
        {admin && (
          <div className="kc-admin-sidebar-footer">
            <Link
              to="/dashboard"
              className="kc-admin-practice-link"
              title={compact ? t('backToLearning') : undefined}
              aria-label={compact ? t('backToLearning') : undefined}
              onClick={onNavigate}
            >
              <TbKeyboard size={19} aria-hidden="true" />
              <span>{t('backToLearning')}</span>
              <TbArrowUpRight
                size={16}
                className="kc-admin-practice-link__arrow"
                aria-hidden="true"
              />
            </Link>
          </div>
        )}
        {!admin && session?.role === 'ADMIN' && (
          <NavItems
            items={[{ to: '/admin', label: 'admin', icon: TbShield }]}
            compact={compact}
            onNavigate={onNavigate}
          />
        )}
      </nav>
    );
  }

  return (
    <div
      className="shell workspace-shell"
      data-shell={admin ? 'admin' : 'member'}
      data-collapsed={collapsed}
      data-practicing={practicing || undefined}
    >
      {!admin && (
        <div className="kc-workspace-ambient" aria-hidden="true">
          <div className="kc-ambient-dots" />
          <div className="kc-ambient-blob kc-ambient-blob--a" />
          <div className="kc-ambient-blob kc-ambient-blob--b" />
          <div className="kc-ambient-stars">
            {ambientStars.map((star) => (
              <span
                key={star.id}
                className="kc-star-dot"
                style={{
                  top: star.top,
                  left: star.left,
                  width: star.size,
                  height: star.size,
                  animationDuration: star.dur,
                  animationDelay: star.delay,
                }}
              />
            ))}
          </div>
        </div>
      )}

      <SkipLink />
      {!practicing && (
        <aside className="workspace-sidebar" id="workspace-sidebar">
          <div className="workspace-brand">
            <Brand
              to={admin ? '/admin' : '/dashboard'}
              subtitle={admin ? t('admin') : t('brandShortSub')}
            />
          </div>
          {navigation(collapsed)}
        </aside>
      )}
      <div className="workspace-body">
        <header className="workspace-topbar">
          <div className="workspace-heading">
            {practicing ? (
              <Brand to="/dashboard" />
            ) : (
              <>
                <Button
                  className="sidebar-toggle"
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-controls="workspace-sidebar"
                  aria-expanded={!collapsed}
                  aria-label={t(
                    collapsed ? 'expandSidebar' : 'collapseSidebar',
                  )}
                  onClick={toggleSidebar}
                >
                  {collapsed ? (
                    <TbLayoutSidebarLeftExpand size={20} aria-hidden="true" />
                  ) : (
                    <TbLayoutSidebarLeftCollapse size={20} aria-hidden="true" />
                  )}
                </Button>
                <Sheet
                  title={label}
                  closeLabel={t('closeMenu')}
                  open={menuOpen}
                  onOpenChange={setMenuOpen}
                >
                  {navigation(false, () => setMenuOpen(false))}
                </Sheet>
              </>
            )}
            <span>{title}</span>
          </div>
          <div className="header-tools">
            {!admin && session && <TopbarStats />}
            <Appearance settings={settings} saveSettings={saveSettings} />
            {session && <AccountMenu session={session} onLogout={onLogout} />}
          </div>
        </header>
        {!admin && !practicing && (
          <MaintenanceBar notice={siteConfig?.maintenanceNotice} />
        )}
        <ShellMain />
      </div>
    </div>
  );
}
