import { ReactNode, useEffect, useMemo, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Download, Gauge, Layers, Network, Users, Wallet, BadgeIndianRupee } from 'lucide-react';
import {
  ChevronLeft,
  ChevronRight,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldCheck,
  UserRound,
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
          { label: 'Home', to: '/admin', icon: <Gauge className="h-4 w-4" /> },
          { label: 'Members', to: '/admin/members', icon: <Users className="h-4 w-4" /> },
          { label: 'Plans', to: '/admin/plans', icon: <Layers className="h-4 w-4" /> },
          { label: 'Network', to: '/admin/network/matrix', icon: <Network className="h-4 w-4" /> },
        ]
      : [
          { label: 'Home', to: '/app', icon: <Gauge className="h-4 w-4" /> },
          { label: 'Network', to: '/app/network/matrix', icon: <Network className="h-4 w-4" /> },
          { label: 'Income', to: '/app/income', icon: <BadgeIndianRupee className="h-4 w-4" /> },
          { label: 'Wallet', to: '/app/wallet', icon: <Wallet className="h-4 w-4" /> },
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
      <div className={`flex h-12 items-center gap-2 border-b border-slate-200 px-3 ${collapsed ? 'justify-center' : ''}`}>
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-brand-600 text-[12px] font-bold text-white">
          MX
        </span>
        {!collapsed ? (
          <div className="min-w-0">
            <p className="truncate text-[13px] font-semibold text-slate-900">Sana EIC</p>
            <p className="truncate text-[10px] uppercase tracking-wide text-slate-400">
              {variant === 'admin' ? 'Administration' : 'Member portal'}
            </p>
          </div>
        ) : null}
      </div>

      <nav className="flex-1 overflow-y-auto px-2 py-2">
        {groups.map((group, groupIndex) => (
          <div key={group.title ?? `group-${groupIndex}`}>
            {group.title && !collapsed ? <p className="sidebar-group">{group.title}</p> : null}
            {group.title && collapsed ? <div className="my-2 border-t border-slate-100" /> : null}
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

      <div className="border-t border-slate-200 p-2">
        {!collapsed ? (
          <div className="mb-2 rounded-md bg-slate-50 px-2 py-1.5">
            <p className="truncate text-[12px] font-medium text-slate-800">{user?.fullName}</p>
            <p className="truncate text-[11px] text-slate-500">{user?.memberCode}</p>
            <div className="mt-1 flex items-center gap-1">
              <StatusBadge status={user?.status ?? 'INACTIVE'} />
              <span className="text-[10px] text-slate-400">{user?.role === 'SUPER_ADMIN' ? 'Admin' : 'Member'}</span>
            </div>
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
            className="btn-ghost justify-center text-red-600 hover:bg-red-50"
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
    <div className="flex min-h-screen bg-slate-50">
      <aside
        className={`hidden shrink-0 border-r border-slate-200 bg-white transition-all lg:block ${
          collapsed ? 'w-16' : 'w-56'
        }`}
      >
        <div className="sticky top-0 h-screen">{sidebar}</div>
      </aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/40" onClick={() => setMobileOpen(false)} />
          <div className="absolute left-0 top-0 h-full w-64 border-r border-slate-200 bg-white">
            <button
              type="button"
              className="absolute right-2 top-2 text-slate-400"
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
        <header className="sticky top-0 z-30 flex h-12 items-center justify-between gap-3 border-b border-slate-200 bg-white px-3 lg:px-5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="btn-ghost lg:hidden"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-1.5 text-[12px] text-slate-500">
              {variant === 'admin' ? <ShieldCheck className="h-3.5 w-3.5" /> : <UserRound className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{variant === 'admin' ? 'Admin' : 'Member'}</span>
              <ChevronRight className="h-3 w-3" />
              <span className="font-medium text-slate-800">{currentTitle}</span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {installPrompt && !isStandalone ? (
              <button
                type="button"
                onClick={handleInstall}
                className="btn-ghost hidden sm:inline-flex"
                title="Install app"
              >
                <Download className="h-4 w-4" />
                <span className="text-[12px]">Install</span>
              </button>
            ) : null}
            <Link to={variant === 'admin' ? '/admin/settings' : '/app/profile'} className="hidden text-[12px] text-slate-600 hover:text-slate-900 sm:block">
              {user?.memberCode}
            </Link>
            <StatusBadge status={user?.status ?? 'INACTIVE'} />
          </div>
        </header>
        <main className="flex-1 px-3 py-4 pb-20 lg:px-5 lg:pb-4">{children}</main>
        <footer className="hidden border-t border-slate-200 px-4 py-2 text-[11px] text-slate-400 lg:block">
          Sana EIC Â· {variant === 'admin' ? 'Administration console' : 'Member portal'} Â· Financial values in INR
        </footer>
      </div>

      {/* Mobile app-like bottom navigation */}
      <nav
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur lg:hidden"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        aria-label="Primary"
      >
        <div className="flex items-stretch justify-around">
          {bottomItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to.endsWith('/admin') || item.to.endsWith('/app')}
              className={({ isActive }) =>
                `flex flex-1 flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-medium ${
                  isActive ? 'text-brand-600' : 'text-slate-500'
                }`
              }
            >
              {item.icon}
              <span>{item.label}</span>
            </NavLink>
          ))}
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="flex flex-1 flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-medium text-slate-500"
            aria-label="More"
          >
            <Menu className="h-4 w-4" />
            <span>More</span>
          </button>
        </div>
      </nav>
    </div>
  );
}

export function BackLink({ to, label }: { to: string; label: string }) {
  return (
    <Link to={to} className="inline-flex items-center gap-1 text-[12px] text-slate-500 hover:text-slate-800">
      <ChevronLeft className="h-3.5 w-3.5" /> {label}
    </Link>
  );
}
