import { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  FolderOpen,
  Globe,
  HardDrive,
  Home,
  Info,
  Moon,
  Redo2,
  Save,
  Settings,
  Sliders,
  Sun,
  Undo2,
} from 'lucide-react';
import type { AppSection, SupportedLocale } from '../types/palstudio';

interface AppShellProps {
  activeSection: AppSection;
  onSelectSection: (section: AppSection) => void;
  savePath: string | null;
  unsavedChanges: number;
  onSaveChanges: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  locale: SupportedLocale;
  onChangeLocale: (locale: SupportedLocale) => void;
  onOpenAbout: () => void;
  children: React.ReactNode;
}

const NAV_ITEMS: { id: AppSection; label: string; icon: typeof Home }[] = [
  { id: 'home', label: 'Open Save', icon: Home },
  { id: 'editor', label: 'Player Editor', icon: Sliders },
  { id: 'gps', label: 'Global Pal Storage', icon: Globe },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function AppShell({
  activeSection,
  onSelectSection,
  savePath,
  unsavedChanges,
  onSaveChanges,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  theme,
  onToggleTheme,
  locale,
  onChangeLocale,
  onOpenAbout,
  children,
}: AppShellProps) {
  const [sidebarExpanded, setSidebarExpanded] = useState(false);

  return (
    <div className="studio-canvas flex min-h-screen flex-col text-slate-900 dark:text-slate-100">
      {/* Slim PalStudio top bar */}
      <header className="sticky top-0 z-30 flex h-11 shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white/90 px-3 backdrop-blur-md dark:border-[#1e2330] dark:bg-[#0d1017]/92">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={() => onSelectSection('home')}
            className="flex shrink-0 items-center gap-2 whitespace-nowrap rounded px-1 py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="h-4.5 w-4.5 text-sky-600 dark:text-blue-400"
            >
              <circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" strokeWidth="2" />
              <path d="M2.5 12h6m7 0h6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              <circle cx="12" cy="12" r="2.6" fill="currentColor" />
            </svg>
            <span className="font-display text-sm font-bold tracking-[0.06em] text-slate-900 dark:text-white">
              PALSTUDIO
            </span>
          </button>

          {savePath && (
            <div className="hidden min-w-0 items-center gap-1.5 border-l border-slate-200 pl-3 font-mono text-[11px] text-slate-500 dark:border-[#232938] dark:text-slate-400 md:flex">
              <HardDrive className="h-3 w-3 shrink-0 text-slate-400" />
              <span className="truncate">{savePath}</span>
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {savePath && (
            <>
              <button
                type="button"
                disabled={!canUndo}
                onClick={onUndo}
                title="Undo last change"
                aria-label="Undo"
                className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-35 dark:border-[#272e3f] dark:bg-[#151923] dark:text-slate-300 dark:hover:bg-[#1d2230]"
              >
                <Undo2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Undo</span>
              </button>
              <button
                type="button"
                disabled={!canRedo}
                onClick={onRedo}
                title="Redo last undone change"
                aria-label="Redo"
                className="inline-flex h-7 items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-35 dark:border-[#272e3f] dark:bg-[#151923] dark:text-slate-300 dark:hover:bg-[#1d2230]"
              >
                <Redo2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Redo</span>
              </button>
              <button
                type="button"
                onClick={onSaveChanges}
                title="Write changes to .sav / export archive"
                className={`inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-[11px] font-semibold transition-colors ${
                  unsavedChanges > 0
                    ? 'bg-blue-600 text-white hover:bg-blue-500 dark:bg-blue-500 dark:hover:bg-blue-400'
                    : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-[#272e3f] dark:bg-[#151923] dark:text-slate-300 dark:hover:bg-[#1d2230]'
                }`}
              >
                <Save className="h-3 w-3" />
                <span>{unsavedChanges > 0 ? `Save (${unsavedChanges})` : 'Save'}</span>
              </button>
            </>
          )}

          <select
            aria-label="Language"
            value={locale}
            onChange={(e) => onChangeLocale(e.target.value as SupportedLocale)}
            className="h-7 rounded-md border border-slate-200 bg-slate-50 px-1.5 font-mono text-[11px] uppercase text-slate-700 focus:outline-none dark:border-[#272e3f] dark:bg-[#151923] dark:text-slate-300"
          >
            <option value="en">en</option>
            <option value="es">es</option>
            <option value="de">de</option>
            <option value="fr">fr</option>
            <option value="ja">ja</option>
          </select>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Toggle theme"
            className="flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-slate-600 transition-colors hover:bg-slate-100 dark:border-[#272e3f] dark:bg-[#151923] dark:text-slate-300 dark:hover:bg-[#1d2230]"
          >
            {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onClick={onOpenAbout}
            aria-label="About and attribution"
            className="flex h-7 w-7 items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-slate-600 transition-colors hover:bg-slate-100 dark:border-[#272e3f] dark:bg-[#151923] dark:text-slate-300 dark:hover:bg-[#1d2230]"
          >
            <Info className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* Main layout: collapsible left icon rail + viewport */}
      <div className="flex min-h-0 flex-1">
        <aside
          aria-label="Workspace navigation"
          className={`sticky top-11 flex h-[calc(100vh-2.75rem)] shrink-0 flex-col border-r border-slate-200 bg-white/85 py-2 backdrop-blur-sm transition-all duration-150 dark:border-[#1e2330] dark:bg-[#0d1017]/90 ${
            sidebarExpanded ? 'w-52 px-2' : 'w-12 items-center px-1'
          }`}
        >
          <button
            type="button"
            onClick={() => setSidebarExpanded((prev) => !prev)}
            title={sidebarExpanded ? 'Collapse sidebar' : 'Expand sidebar'}
            className={`mb-2 flex h-8 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-[#1a1f2c] dark:hover:text-white ${
              sidebarExpanded ? 'w-full justify-between px-2.5' : 'w-8'
            }`}
          >
            {sidebarExpanded && (
              <span className="text-[11px] font-medium tracking-wide text-slate-400">
                Navigation
              </span>
            )}
            {sidebarExpanded ? (
              <ChevronLeft className="h-4 w-4" />
            ) : (
              <ChevronRight className="h-4 w-4" />
            )}
          </button>

          <nav className="flex flex-1 flex-col gap-1 overflow-y-auto">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectSection(item.id)}
                  title={item.label}
                  className={`flex h-9 shrink-0 items-center gap-2.5 rounded-md transition-colors ${
                    sidebarExpanded ? 'w-full px-2.5 text-left' : 'w-9 justify-center'
                  } ${
                    active
                      ? 'bg-blue-600/15 text-blue-700 ring-1 ring-inset ring-blue-500/35 dark:bg-blue-500/20 dark:text-blue-300 dark:ring-blue-400/30'
                      : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-[#181d29] dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {sidebarExpanded && (
                    <span className="truncate text-xs font-medium">{item.label}</span>
                  )}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => onSelectSection('home')}
            title="Switch save file"
            className={`mt-2 flex h-8 items-center gap-2 rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-[#1a1f2c] dark:hover:text-white ${
              sidebarExpanded ? 'w-full px-2.5 text-left' : 'w-8 justify-center'
            }`}
          >
            <FolderOpen className="h-4 w-4 shrink-0" />
            {sidebarExpanded && <span className="truncate text-xs">Open Save</span>}
          </button>
        </aside>

        <main className="relative min-w-0 flex-1 overflow-x-clip">
          {/* Subtle decorative wireframe triangle matching PalStudio dark backdrop */}
          <svg
            aria-hidden="true"
            viewBox="0 0 600 480"
            className="pointer-events-none fixed bottom-[-40px] left-1/2 -z-0 hidden h-[420px] w-[520px] -translate-x-1/2 opacity-[0.06] dark:block"
          >
            <polygon
              points="300,30 560,440 40,440"
              fill="none"
              stroke="#cbd5e1"
              strokeWidth="1.2"
            />
            <polygon
              points="300,110 475,410 125,410"
              fill="none"
              stroke="#60a5fa"
              strokeWidth="0.9"
            />
          </svg>

          <div className="relative z-10 h-full">{children}</div>
        </main>
      </div>
    </div>
  );
}
