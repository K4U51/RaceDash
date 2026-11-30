import {
  BarChart3,
  Calendar,
  Flag,
  FlagTriangleRight,
  Home,
  Menu,
  Settings,
  Timer,
  Trophy,
  X,
} from 'lucide-react';
import type { CacheProvenance, ViewName } from '../types/motorsport';

interface SidebarProps {
  currentView: ViewName;
  onSelectView: (view: ViewName) => void;
  mobileOpen: boolean;
  onOpenMobile: () => void;
  onCloseMobile: () => void;
  liveConnected: boolean;
  provenance: CacheProvenance;
}

const NAV_ITEMS: Array<{ view: ViewName; label: string; icon: typeof Home }> = [
  { view: 'overview', label: 'Overview', icon: Home },
  { view: 'events', label: 'Events', icon: Flag },
  { view: 'standings', label: 'Standings', icon: Trophy },
  { view: 'timing', label: 'Timing', icon: Timer },
  { view: 'telemetry', label: 'Telemetry', icon: BarChart3 },
  { view: 'calendar', label: 'Calendar', icon: Calendar },
  { view: 'results', label: 'Results', icon: FlagTriangleRight },
  { view: 'api-inspector', label: 'Settings', icon: Settings },
];

export function Sidebar({
  currentView,
  onSelectView,
  mobileOpen,
  onOpenMobile,
  onCloseMobile,
  liveConnected,
  provenance,
}: SidebarProps) {
  const statusLabel =
    provenance === 'MEMORY_HIT' || provenance === 'SWR_REVALIDATING'
      ? 'Shield Cache Active'
      : liveConnected
        ? 'Multi-API Shield'
        : 'Fallback Shield';

  return (
    <>
      {/* Mobile Top Bar */}
      <div className="lg:hidden flex items-center justify-between px-4 py-3 bg-[#0d0f14] border-b border-white/10 sticky top-0 z-40">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            aria-label="Open navigation menu"
            onClick={onOpenMobile}
            className="p-2 rounded-lg bg-white/5 hover:bg-white/10 text-gray-200 focus:outline-none"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2">
            <svg className="w-8 h-5" viewBox="0 0 64 26" fill="none" aria-hidden="true">
              <path d="M6 3H16L13 9H3L6 3Z" fill="#ffffff" />
              <path d="M18 3H28L25 9H15L18 3Z" fill="#9ca3af" />
              <path d="M3 11H13L10 17H0L3 11Z" fill="#9ca3af" />
              <path d="M15 11H25L22 17H12L15 11Z" fill="#ffffff" />
              <path d="M31 3H61L57 9H28L31 3Z" fill="#e10600" />
              <path d="M28 11H45L42 17H25L28 11Z" fill="#e10600" />
              <path d="M48 11H55L51 23H44L48 11Z" fill="#e10600" />
            </svg>
            <span className="font-display font-extrabold tracking-wider text-base uppercase leading-none italic">
              Motorsport <span className="text-[#e10600]">Dashboard</span>
            </span>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-semibold">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-live-dot" /> Live
        </span>
      </div>

      {/* Left Carbon Fiber Sidebar */}
      <aside
        aria-label="Primary navigation"
        className={`fixed inset-y-0 left-0 z-50 w-56 carbon-sidebar border-r border-white/10 flex flex-col justify-between transform transition-transform duration-300 ease-out lg:translate-x-0 lg:static lg:shrink-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div>
          <div className="px-5 pt-5 pb-4 flex flex-col items-center text-center border-b border-white/5 relative">
            <button
              type="button"
              aria-label="Close navigation menu"
              onClick={onCloseMobile}
              className="lg:hidden absolute right-3 top-3 p-1.5 text-gray-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
            <svg className="w-24 h-9 mb-1.5" viewBox="0 0 84 30" fill="none" aria-hidden="true">
              <path d="M10 4H22L18 11H6L10 4Z" fill="#ffffff" />
              <path d="M24 4H36L32 11H20L24 4Z" fill="#6b7280" />
              <path d="M6 13H18L14 20H2L6 13Z" fill="#6b7280" />
              <path d="M20 13H32L28 20H16L20 13Z" fill="#ffffff" />
              <path d="M40 4H78L73 11H36L40 4Z" fill="#e10600" />
              <path d="M36 13H58L54 20H32L36 13Z" fill="#e10600" />
              <path d="M63 13H72L66 27H57L63 13Z" fill="#e10600" />
            </svg>
            <div className="font-display font-extrabold text-[17px] tracking-wider leading-none text-white italic">
              MOTORSPORT
            </div>
            <div className="font-display font-bold text-[15px] tracking-widest leading-tight text-gray-200 italic">
              DASHBOARD
            </div>
          </div>

          <nav className="mt-3 px-2.5 space-y-1">
            {NAV_ITEMS.map(({ view, label, icon: Icon }) => {
              const active = currentView === view;
              return (
                <button
                  key={view}
                  type="button"
                  onClick={() => {
                    onSelectView(view);
                    onCloseMobile();
                  }}
                  className={
                    active
                      ? 'w-full flex items-center gap-3.5 px-3.5 py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-[#e10600]/40 via-[#e10600]/15 to-transparent border-l-4 border-[#e10600] transition-all'
                      : 'w-full flex items-center gap-3.5 px-3.5 py-2.5 rounded-xl text-sm font-medium text-gray-400 hover:text-white hover:bg-white/5 border-l-4 border-transparent transition-all'
                  }
                >
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : ''}`} />
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Sidebar Footer */}
        <div className="relative pt-14 pb-5 px-5 overflow-hidden">
          <div className="checkered-fade absolute inset-0 pointer-events-none opacity-75" />
          <div className="relative z-10">
            <p className="font-display font-bold italic tracking-widest text-xs text-gray-400 uppercase leading-snug mb-2">
              RACING
              <br />
              IN REAL TIME
            </p>
            <button
              type="button"
              onClick={() => {
                onSelectView('api-inspector');
                onCloseMobile();
              }}
              className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-black/70 border border-white/10 hover:border-white/25 text-[10px] font-medium text-gray-300 transition-colors"
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  liveConnected ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                }`}
              />
              <span>{statusLabel}</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Backdrop */}
      {mobileOpen && (
        <div
          aria-hidden="true"
          onClick={onCloseMobile}
          className="fixed inset-0 bg-black/70 backdrop-blur-sm z-40 lg:hidden"
        />
      )}
    </>
  );
}
