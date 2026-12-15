import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  LayoutGrid,
  FolderKanban,
  ListTodo,
  TrendingUp,
  FileBarChart2,
  KeyRound,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { useAuth } from '../auth';
import { OrgLogo } from '../components/OrgLogo';
import { roleBadgeClass, roleLabel } from '../lib/format';
import type { Role } from '../types';

export type View =
  | 'dashboard'
  | 'projects'
  | 'tasks'
  | 'progress'
  | 'reports'
  | 'password';

interface NavItem {
  id: View;
  label: string;
  icon: typeof LayoutGrid;
  roles: Role[];
}

const NAV: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutGrid, roles: ['Admin', 'Project_Manager', 'Coordinator'] },
  { id: 'projects', label: 'Projects', icon: FolderKanban, roles: ['Admin', 'Project_Manager', 'Coordinator'] },
  { id: 'tasks', label: 'Tasks', icon: ListTodo, roles: ['Admin', 'Project_Manager', 'Coordinator'] },
  { id: 'progress', label: 'Progress', icon: TrendingUp, roles: ['Admin', 'Project_Manager'] },
  { id: 'reports', label: 'Reports', icon: FileBarChart2, roles: ['Admin', 'Project_Manager'] },
  { id: 'password', label: 'Change Password', icon: KeyRound, roles: ['Admin', 'Project_Manager', 'Coordinator'] },
];

interface ShellProps {
  view: View;
  onView: (v: View) => void;
  children: ReactNode;
}

export function AppShell({ view, onView, children }: ShellProps) {
  const { user, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrollOffset, setScrollOffset] = useState(0);
  const lastScrollTop = useRef(0);
  const settleTimer = useRef<number | null>(null);

  useEffect(() => {
    const clamp = (val: number, min: number, max: number) =>
      Math.max(min, Math.min(max, val));

    // Only react to scroll events (window or inner scroll container)
    const handleScroll = (e: Event) => {
      const target = e.target as HTMLElement | Document;
      const currentTop =
        target instanceof Document
          ? window.scrollY
          : typeof target?.scrollTop === 'number'
            ? target.scrollTop
            : window.scrollY;

      const delta = currentTop - lastScrollTop.current;
      lastScrollTop.current = currentTop;

      if (delta !== 0) {
        setScrollOffset((prev) => clamp(prev + (delta > 0 ? 16 : -16), -44, 44));
        if (settleTimer.current) window.clearTimeout(settleTimer.current);
        settleTimer.current = window.setTimeout(() => {
          setScrollOffset(0);
        }, 280);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown' || e.key === 'PageDown' || e.key === ' ') {
        setScrollOffset((prev) => clamp(prev + 20, -44, 44));
      } else if (e.key === 'ArrowUp' || e.key === 'PageUp') {
        setScrollOffset((prev) => clamp(prev - 20, -44, 44));
      } else {
        return;
      }
      if (settleTimer.current) window.clearTimeout(settleTimer.current);
      settleTimer.current = window.setTimeout(() => {
        setScrollOffset(0);
      }, 280);
    };

    window.addEventListener('scroll', handleScroll, { passive: true, capture: true });
    window.addEventListener('keydown', handleKeyDown, { passive: true });

    return () => {
      window.removeEventListener('scroll', handleScroll, { capture: true });
      window.removeEventListener('keydown', handleKeyDown);
      if (settleTimer.current) window.clearTimeout(settleTimer.current);
    };
  }, []);

  if (!user) return null;

  const items = NAV.filter((n) => n.roles.includes(user.role));

  const handleNav = (v: View) => {
    onView(v);
    setMobileOpen(false);
  };

  return (
    <div className="outer-golden-frame animate-fade-in">
      <div className="inner-white-viewport">
        {/* Top Navigation Bar */}
        <header className="w-full print:hidden border-b border-border/70 bg-white sticky top-0 z-30 px-4 sm:px-8 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              className="md:hidden text-muted hover:text-charcoal cursor-pointer"
              onClick={() => setMobileOpen((o) => !o)}
              aria-label="Toggle navigation"
            >
              {mobileOpen ? <X size={22} /> : <Menu size={22} />}
            </button>
            <OrgLogo
              className="h-11 w-auto shrink-0"
              onClick={() => handleNav('dashboard')}
            />
            <div>
              <span className="text-[10px] tracking-widest uppercase text-muted font-semibold block">
                Sevavardhini Platform
              </span>
              <h2 className="text-lg sm:text-xl font-heading font-semibold text-charcoal leading-tight">
                Project Workspace
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className={`badge ${roleBadgeClass(user.role)} hidden sm:inline`}>
              {roleLabel(user.role)}
            </span>
            <div className="hidden sm:flex flex-col items-end leading-tight">
              <span className="text-sm font-medium text-charcoal">{user.user_name}</span>
              <span className="text-xs text-muted">{user.email}</span>
            </div>
            <button
              type="button"
              onClick={logout}
              className="w-9 h-9 rounded-xl bg-cream hover:bg-saffron hover:text-white text-muted flex items-center justify-center transition-colors cursor-pointer"
              aria-label="Sign out"
              title="Sign out"
            >
              <LogOut size={18} />
            </button>
          </div>
        </header>

        {/* Body Area */}
        <div className="flex-1 flex relative">
          {/* Desktop Floating Pill Sidebar (Scroll-only flow, zero cursor movement) */}
          <aside className="hidden md:block print:hidden w-20 shrink-0 z-20">
            <nav
              style={{ transform: `translateY(calc(-50% + ${scrollOffset}px))` }}
              className="fixed top-1/2 left-6 lg:left-8 flex flex-col items-center gap-3 bg-[#001CE8] text-white py-4 px-2.5 rounded-full shadow-lg transition-transform duration-300 ease-out will-change-transform"
            >
              {items.map((n) => {
                const Icon = n.icon;
                const active = view === n.id;
                return (
                  <button
                    key={n.id}
                    type="button"
                    title={n.label}
                    aria-label={n.label}
                    onClick={() => handleNav(n.id)}
                    className={`w-11 h-11 rounded-full flex items-center justify-center transition-all cursor-pointer ${
                      active
                        ? 'bg-white text-[#001CE8] shadow-sm scale-105'
                        : 'text-white/85 hover:text-white hover:bg-white/15'
                    }`}
                  >
                    <Icon size={21} strokeWidth={2.2} />
                  </button>
                );
              })}
            </nav>
          </aside>

          {/* Mobile drawer */}
          {mobileOpen && (
            <div className="md:hidden fixed inset-0 z-40 bg-charcoal/50" onClick={() => setMobileOpen(false)}>
              <div
                className="absolute left-0 top-0 bottom-0 w-64 bg-[#001CE8] text-white border-r border-white/15 p-4 animate-slide-up"
                onClick={(c) => c.stopPropagation()}
              >
                <div className="flex items-center justify-between mb-4">
                  <span className="text-sm font-heading font-semibold text-white">Navigation</span>
                  <button type="button" onClick={() => setMobileOpen(false)} className="text-white/80 hover:text-white">
                    <X size={18} />
                  </button>
                </div>
                <nav className="flex flex-col gap-1.5">
                  {items.map((n) => {
                    const Icon = n.icon;
                    const active = view === n.id;
                    return (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => handleNav(n.id)}
                        className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all cursor-pointer ${
                          active
                            ? 'bg-white text-[#001CE8] font-semibold shadow-sm'
                            : 'text-white/80 hover:text-white hover:bg-white/15'
                        }`}
                      >
                        <Icon size={18} />
                        <span>{n.label}</span>
                      </button>
                    );
                  })}
                </nav>
              </div>
            </div>
          )}

          {/* Main View Area */}
          <main className="flex-1 overflow-x-hidden p-4 sm:p-6 lg:p-8">{children}</main>
        </div>

        {/* Footer */}
        <footer className="w-full print:hidden px-6 sm:px-8 py-3 border-t border-border/60 bg-white flex items-center justify-between text-xs text-muted">
          <span className="text-[11px] font-semibold tracking-wider uppercase">
            {roleLabel(user.role)}
          </span>
          <span className="text-[11px] text-muted/60">
            Sevavardhini Project Management Platform
          </span>
        </footer>
      </div>
    </div>
  );
}