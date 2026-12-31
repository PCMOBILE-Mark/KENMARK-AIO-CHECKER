import {
  LayoutDashboard,
  Keyboard,
  Monitor,
  MousePointer2,
  Mic,
  Camera,
  BatteryCharging,
  Wifi,
  Cable,
  Cpu,
  Flame,
  MemoryStick,
  FileText,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Sun,
  Moon,
  X,
} from 'lucide-react';
import {
  MODULE_DEFINITIONS,
  type ModuleId,
  type ModuleResult,
  type TestStatus,
} from '../types/diagnostics';

interface SidebarProps {
  activeModule: ModuleId;
  onSelect: (id: ModuleId) => void;
  results: Record<Exclude<ModuleId, 'overview' | 'reports'>, ModuleResult>;
  issueCount: number;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const ICONS: Record<ModuleId, React.ComponentType<{ className?: string }>> = {
  overview: LayoutDashboard,
  keyboard: Keyboard,
  display: Monitor,
  mouse: MousePointer2,
  microphone: Mic,
  camera: Camera,
  battery: BatteryCharging,
  network: Wifi,
  lan: Cable,
  cpu: Cpu,
  gpu: Flame,
  ram: MemoryStick,
  reports: FileText,
};

function StatusGlyph({ status }: { status: TestStatus }) {
  if (status === 'pass') return <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />;
  if (status === 'warning') return <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />;
  if (status === 'fail') return <XCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />;
  return null;
}

const CATEGORIES: Array<'Input & Display' | 'Peripherals & Power' | 'Network' | 'Stress & Compute'> = [
  'Input & Display',
  'Peripherals & Power',
  'Network',
  'Stress & Compute',
];

export function Sidebar({
  activeModule,
  onSelect,
  results,
  issueCount,
  theme,
  onToggleTheme,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const testedCount = Object.values(results).filter((r) => r.status !== 'untested').length;
  const totalCount = MODULE_DEFINITIONS.length;

  const handleNav = (id: ModuleId) => {
    onSelect(id);
    onCloseMobile();
  };

  const navContent = (
    <div className="flex flex-col h-full bg-white dark:bg-[#0D1117] border-r border-slate-200 dark:border-[#1E2633]">
      {/* Brand header */}
      <div className="h-14 px-5 flex items-center justify-between border-b border-slate-200 dark:border-[#1E2633] shrink-0">
        <button
          type="button"
          onClick={() => handleNav('overview')}
          className="text-left whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 rounded"
        >
          <span className="text-[15px] font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            KenMark AIO Checker
          </span>
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close menu"
          className="lg:hidden p-1.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation scroll area */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Diagnostic modules">
        <div className="space-y-0.5">
          <button
            type="button"
            onClick={() => handleNav('overview')}
            className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-md text-sm transition-colors ${
              activeModule === 'overview'
                ? 'bg-cyan-500/12 text-cyan-700 dark:text-cyan-300 font-medium'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#161D28] hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <LayoutDashboard className="w-4 h-4 shrink-0" />
              <span className="truncate">System Overview</span>
            </span>
            {issueCount > 0 && (
              <span className="font-mono text-xs tabular-nums text-amber-600 dark:text-amber-400 shrink-0">
                {issueCount}
              </span>
            )}
          </button>
        </div>

        {CATEGORIES.map((category) => (
          <div key={category} className="space-y-0.5">
            <div className="px-3 pb-1 text-xs font-medium text-slate-400 dark:text-slate-500">
              {category}
            </div>
            {MODULE_DEFINITIONS.filter((m) => m.category === category).map((mod) => {
              const Icon = ICONS[mod.id];
              const isActive = activeModule === mod.id;
              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => handleNav(mod.id)}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-md text-sm transition-colors ${
                    isActive
                      ? 'bg-cyan-500/12 text-cyan-700 dark:text-cyan-300 font-medium'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#161D28] hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{mod.shortName}</span>
                  </span>
                  <StatusGlyph status={results[mod.id].status} />
                </button>
              );
            })}
          </div>
        ))}

        <div className="pt-3 border-t border-slate-200 dark:border-[#1E2633] space-y-0.5">
          <button
            type="button"
            onClick={() => handleNav('reports')}
            className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-md text-sm transition-colors ${
              activeModule === 'reports'
                ? 'bg-cyan-500/12 text-cyan-700 dark:text-cyan-300 font-medium'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#161D28] hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <FileText className="w-4 h-4 shrink-0" />
              <span className="truncate">Reports & PDF</span>
            </span>
          </button>
        </div>
      </nav>

      {/* Bottom progress & theme switch */}
      <div className="px-4 py-3.5 border-t border-slate-200 dark:border-[#1E2633] space-y-3 shrink-0">
        <div>
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-1.5">
            <span>Session Progress</span>
            <span className="font-mono tabular-nums">
              {testedCount} / {totalCount}
            </span>
          </div>
          <div className="h-1.5 rounded-full bg-slate-200 dark:bg-[#1C2432] overflow-hidden">
            <div
              className="h-full bg-cyan-500 transition-transform duration-300 origin-left"
              style={{ transform: `scaleX(${testedCount / totalCount})` }}
            />
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          className="w-full flex items-center justify-between px-3 py-2 rounded-md text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-[#222B3A] bg-slate-50 dark:bg-[#121822] hover:bg-slate-100 dark:hover:bg-[#18202D] transition-colors"
        >
          <span>{theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}</span>
          {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen">
        {navContent}
      </aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative w-72 max-w-[85vw] h-full z-10">{navContent}</div>
        </div>
      )}
    </>
  );
}
