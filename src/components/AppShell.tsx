import { ReactNode } from 'react';
import {
  Home,
  LayoutGrid,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  WifiOff,
} from 'lucide-react';
import { TabRoute } from '../types';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { PWAInstallButton } from './PWAInstallButton';

interface AppShellProps {
  activeTab: TabRoute;
  onSelectTab: (tab: TabRoute) => void;
  candidateCount: number;
  protectedCount: number;
  trashCount: number;
  simulationMode: boolean;
  onOpenTrash: () => void;
  children: ReactNode;
}

const NAV_ITEMS: Array<{ id: TabRoute; label: string; icon: typeof Home }> = [
  { id: 'home', label: 'Inicio', icon: Home },
  { id: 'review', label: 'Revisar', icon: LayoutGrid },
  { id: 'protected', label: 'Protegidas', icon: ShieldCheck },
  { id: 'settings', label: 'Ajustes', icon: SlidersHorizontal },
];

export function AppShell({
  activeTab,
  onSelectTab,
  candidateCount,
  protectedCount,
  trashCount,
  simulationMode,
  onOpenTrash,
  children,
}: AppShellProps) {
  const isOnline = useOnlineStatus();

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0B1117] text-slate-900 dark:text-slate-100 flex flex-col lg:flex-row">
      {/* Desktop Left Navigation Rail */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen border-r border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#101720] px-4 py-6">
        <div className="flex items-center gap-3 px-2 mb-8">
          <img
            src="/icon.svg"
            alt="Smart Gallery Cleaner"
            className="w-9 h-9 rounded-xl shrink-0"
          />
          <span className="text-[15px] font-semibold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap truncate">
            Smart Gallery Cleaner
          </span>
        </div>

        <nav className="flex-1 space-y-1.5" aria-label="Navegación principal">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            const count =
              item.id === 'review' ? candidateCount : item.id === 'protected' ? protectedCount : 0;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`w-full min-h-[44px] flex items-center justify-between gap-3 px-3 rounded-xl text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-teal-50 text-teal-800 dark:bg-teal-950/60 dark:text-teal-200'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="w-[18px] h-[18px] shrink-0" strokeWidth={active ? 2.25 : 1.75} />
                  <span className="truncate">{item.label}</span>
                </span>
                {count > 0 && (
                  <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="pt-4 mt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
          <button
            type="button"
            onClick={onOpenTrash}
            className="w-full min-h-[44px] flex items-center justify-between gap-2 px-3 rounded-xl text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <Trash2 className="w-4 h-4 shrink-0" />
              <span>Papelera</span>
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {trashCount}
            </span>
          </button>

          <PWAInstallButton />

          <p className="px-2 pt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            {simulationMode ? 'Modo simulación activo' : 'Solo procesamiento local'}
            {!isOnline && ' · Sin conexión'}
          </p>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Compact Mobile Top App Bar (<= 52px to respect 15% mobile sticky cap) */}
        <header className="lg:hidden sticky top-0 z-30 h-[52px] pt-safe bg-white/95 dark:bg-[#101720]/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 px-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <img src="/icon.svg" alt="" className="w-7 h-7 rounded-lg shrink-0" />
            <span className="text-[15px] font-semibold tracking-tight text-slate-900 dark:text-slate-100 truncate whitespace-nowrap">
              {activeTab === 'home' && 'Smart Gallery Cleaner'}
              {activeTab === 'review' && 'Revisar'}
              {activeTab === 'protected' && 'Protegidas'}
              {activeTab === 'settings' && 'Ajustes'}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {!isOnline && (
              <span
                className="inline-flex items-center gap-1 text-xs text-amber-700 dark:text-amber-300 mr-1"
                title="Sin conexión: funcionando 100% local"
              >
                <WifiOff className="w-3.5 h-3.5" />
              </span>
            )}
            <button
              type="button"
              onClick={onOpenTrash}
              aria-label="Abrir papelera"
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 relative cursor-pointer"
            >
              <Trash2 className="w-[18px] h-[18px]" />
              {trashCount > 0 && (
                <span className="text-[10px] font-mono tabular-nums font-semibold ml-0.5 text-teal-700 dark:text-teal-300">
                  {trashCount}
                </span>
              )}
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-24 lg:pb-10">
          {children}
        </main>

        {/* Mobile Bottom Navigation Bar (56px, 4 tabs) */}
        <nav
          aria-label="Navegación inferior"
          className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-14 pb-safe bg-white/95 dark:bg-[#101720]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid grid-cols-4 items-center"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`h-full min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                  active
                    ? 'text-teal-700 dark:text-teal-300'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <Icon className="w-5 h-5" strokeWidth={active ? 2.4 : 1.75} />
                <span className={`text-[11px] leading-none whitespace-nowrap ${active ? 'font-semibold' : 'font-medium'}`}>
                  {item.label}
                </span>
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
