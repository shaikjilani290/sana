import { ReactNode, useEffect, useMemo, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  BadgeIndianRupee,
  ChevronRight,
  Download,
  Gauge,
  Layers,
  LogOut,
  Menu,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
  UserRound,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { StatusBadge } from '../components/ui';

export interface NavItem {
  label: string;
  to: string;
  icon: ReactNode;
  end?: boolean;
}

export interface NavGroup {
  title?: string;
  items: NavItem[];
}

function initials(name: string | undefined): string {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function AppShell({
  groups,
  children,
  variant,
}: {
  groups: NavGroup[];
  children: ReactNode;
  variant: 'admin' | 'member';
}) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('sana-eic.sidebar') === 'collapsed');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<any>(null);
  const [isStandalone, setIsStandalone] = useState(false);

  useEffect(() => {
    const handler = (event: any) => {
      event.preventDefault();
      setInstallPrompt(event);
    };
    window.addEventListener('beforeinstallprompt', handler);
    setIsStandalone(window.matchMedia('(display-mode: standalone)').matches);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstall = async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  };

  const bottomItems =
    variant === 'admin'
      ? [
          { label: 'Home', to: '/admin', icon: <Gauge className="h-[18px] w-[18px]" /> },
          { label: 'Members', to: '/admin/members', icon: <Users className="h-[18px] w-[18px]" /> },
          { label: 'Plans', to: '/admin/plans', icon: <Layers className="h-[18px] w-[18px]" /> },
          { label: 'Network', to: '/admin/network/matrix', icon: <Network className="h-[18px] w-[18px]" /> },
        ]
      : [
          { label: 'Home', to: '/app', icon: <Gauge className="h-[18px] w-[18px]" /> },
          { label: 'Network', to: '/app/network/matrix', icon: <Network className="h-[18px] w-[18px]" /> },
          { label: 'Income', to: '/app/income', icon: <BadgeIndianRupee className="h-[18px] w-[18px]" /> },
          { label: 'Wallet', to: '/app/wallet', icon: <Wallet className="h-[18px] w-[18px]" /> },
        ];

  useEffect(() => {
    localStorage.setItem('sana-eic.sidebar', collapsed ? 'collapsed' : 'expanded');
  }, [collapsed]);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  const currentTitle = useMemo(() => {
    const flat = groups.flatMap((group) => group.items);
    const match = flat
      .filter((item) => location.pathname === item.to || location.pathname.startsWith(`${item.to}/`))
      .sort((a, b) => b.to.length - a.to.length)[0];
    return match?.label ?? (variant === 'admin' ? 'Administration' : 'Member area');
  }, [groups, location.pathname, variant]);

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className={`flex h-16 items-center gap-2.5 border-b border-slate-100 ${collapsed ? 'justify-center px-2' : 'px-4'}`}>
        <span className="brand-mark">S</span>
        {!collapsed ? (
          <div className="min-w-0">
            <p className="truncate text-[14px] font-semibold tracking-tight text-slate-900">Sana EIC</p>
            <p className="truncate text-[10px] font-medium uppercase tracking-wider text-slate-400">
              {variant === 'admin' ? 'Administration' : 'Member portal'}
            </p>
          </div>
        ) : null}
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-2.5 py-3">
        {groups.map((group, groupIndex) => (
          <div key={group.title ?? `group-${groupIndex}`}>
            {group.title && !collapsed ? <p className="sidebar-group">{group.title}</p> : null}
            {group.title && collapsed ? <div className="mx-1 my-2 border-t border-slate-100" /> : null}
            <div className="space-y-0.5">
              {group.items.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  title={collapsed ? item.label : undefined}
                  className={({ isActive }) =>
                    `sidebar-link ${isActive ? 'sidebar-link-active' : ''} ${collapsed ? 'justify-center px-2' : ''}`
                  }
                >
                  <span className="shrink-0">{item.icon}</span>
                  {!collapsed ? <span className="truncate">{item.label}</span> : null}
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-slate-100 p-2.5">
        {!collapsed ? (
          <div className="mb-2 flex items-center gap-2.5 rounded-xl border border-slate-100 bg-slate-50/70 px-2.5 py-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-[11px] font-semibold text-brand-700 ring-1 ring-slate-200">
              {initials(user?.fullName)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[12px] font-semibold text-slate-800">{user?.fullName}</p>
              <p className="truncate text-[10px] text-slate-500">{user?.memberCode}</p>
            </div>
            <StatusBadge status={user?.status ?? 'INACTIVE'} />
          </div>
        ) : null}
        <div className={`flex ${collapsed ? 'flex-col' : ''} gap-1`}>
          <button
            type="button"
            onClick={() => setCollapsed((value) => !value)}
            className="btn-ghost flex-1 justify-center"
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
            {!collapsed ? <span className="text-[12px]">Collapse</span> : null}
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="btn-ghost justify-center text-slate-500 hover:bg-red-50 hover:text-red-600"
            title="Logout"
          >
            <LogOut className="h-4 w-4" />
            {!collapsed ? <span className="text-[12px]">Logout</span> : null}
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50/80">
      <aside
        className={`hidden shrink-0 border-r border-slate-200/70 bg-white/95 transition-all duration-200 lg:block ${
          collapsed ? 'w-[68px]' : 'w-64'
        }`}
      >
        <div className="sticky top-0 h-screen">{sidebar}</div>
      </aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
          <div className="absolute left-0 top-0 h-full w-72 border-r border-slate-200 bg-white shadow-pop">
            <button
              type="button"
              className="absolute right-2.5 top-2.5 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              onClick={() => setMobileOpen(false)}
              aria-label="Close menu"
            >
              <X className="h-4 w-4" />
            </button>
            {sidebar}
          </div>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="topbar-blur sticky top-0 z-30 flex h-14 items-center justify-between gap-3 px-4 lg:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              className="btn-ghost -ml-1 lg:hidden"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <span className="hidden items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500 sm:inline-flex">
              {variant === 'admin' ? <ShieldCheck className="h-3 w-3 text-brand-600" /> : <UserRound className="h-3 w-3 text-brand-600" />}
              {variant === 'admin' ? 'Admin' : 'Member'}
            </span>
            <ChevronRight className="hidden h-3.5 w-3.5 text-slate-300 sm:block" />
            <span className="truncate text-[13px] font-semibold text-slate-800">{currentTitle}</span>
          </div>
          <div className="flex items-center gap-2">
            {installPrompt && !isStandalone ? (
              <button type="button" onClick={handleInstall} className="btn-secondary btn-sm hidden sm:inline-flex" title="Install app">
                <Download className="h-3.5 w-3.5" />
                <span className="text-[12px]">Install</span>
              </button>
            ) : null}
            <Link
              to={variant === 'admin' ? '/admin/settings' : '/app/profile'}
              className="hidden truncate rounded-full bg-slate-100 px-2.5 py-1 font-mono text-[11px] text-slate-500 transition-colors hover:bg-slate-200 hover:text-slate-700 sm:block"
            >
              {user?.memberCode}
            </Link>
            <StatusBadge status={user?.status ?? 'INACTIVE'} />
            <Link
              to={variant === 'admin' ? '/admin/settings' : '/app/profile'}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-brand-700 text-[11px] font-semibold text-white shadow-sm shadow-brand-600/20"
              title={user?.fullName}
            >
              {initials(user?.fullName)}
            </Link>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-5 pb-24 lg:px-6 lg:py-6 lg:pb-6">{children}</main>

        <footer className="mx-auto flex w-full max-w-[1400px] items-center justify-between px-4 pb-4 text-[11px] text-slate-400 lg:px-6 lg:pb-6">
          <span>Sana EIC · {variant === 'admin' ? 'Administration console' : 'Member portal'}</span>
          <span className="hidden sm:block">Financial values in INR · All amounts in paise</span>
        </footer>
      </div>

      {/* Mobile app-style bottom navigation */}
      <nav
        className="fixed inset-x-3 bottom-3 z-40 rounded-2xl border border-slate-200/80 bg-white/90 shadow-pop backdrop-blur-xl lg:hidden"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        aria-label="Primary"
      >
        <div className="flex items-stretch justify-around px-1">
          {bottomItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to.endsWith('/admin') || item.to.endsWith('/app')}
              className={({ isActive }) =>
                `flex flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-2 text-[10px] font-medium transition-colors ${
                  isActive ? 'text-brand-700' : 'text-slate-500'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span className={`rounded-lg p-1 ${isActive ? 'bg-brand-50' : ''}`}>{item.icon}</span>
                  <span>{item.label}</span>
                </>
              )}
            </NavLink>
          ))}
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="flex flex-1 flex-col items-center justify-center gap-0.5 px-1 py-2 text-[10px] font-medium text-slate-500"
            aria-label="More"
          >
            <span className="rounded-lg p-1">
              <Menu className="h-[18px] w-[18px]" />
            </span>
            <span>More</span>
          </button>
        </div>
      </nav>
    </div>
  );
}

export function BackLink({ to, label }: { to: string; label: string }) {
  return (
    <Link
      to={to}
      className="inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 text-[12px] font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800"
    >
      <ChevronRight className="h-3.5 w-3.5 rotate-180" /> {label}
    </Link>
  );
}
