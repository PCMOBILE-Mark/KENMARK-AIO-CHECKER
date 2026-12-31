import { useCallback, useEffect, useMemo, useState } from 'react';
import { Menu, FileDown } from 'lucide-react';
import {
  computeOverallStatus,
  createInitialResults,
  MODULE_DEFINITIONS,
  type ModuleId,
  type ModuleResult,
  type ReportMetadata,
  type SavedDiagnosticReport,
  type SystemSpecs,
} from './types/diagnostics';
import { detectSystemIssues, gatherSystemSpecs } from './utils/systemSpecs';
import { exportDiagnosticPDF } from './utils/pdfReport';
import { BackgroundWatermark } from './components/BackgroundWatermark';
import { Sidebar } from './components/Sidebar';
import { OverviewModule } from './components/modules/OverviewModule';
import { KeyboardModule } from './components/modules/KeyboardModule';
import { DisplayModule } from './components/modules/DisplayModule';
import { MouseModule } from './components/modules/MouseModule';
import { MicrophoneModule } from './components/modules/MicrophoneModule';
import { CameraModule } from './components/modules/CameraModule';
import { BatteryModule } from './components/modules/BatteryModule';
import { NetworkModule } from './components/modules/NetworkModule';
import { LanPortModule } from './components/modules/LanPortModule';
import { CpuStressModule } from './components/modules/CpuStressModule';
import { GpuBurnModule } from './components/modules/GpuBurnModule';
import { RamDiagModule } from './components/modules/RamDiagModule';
import { ReportsModule } from './components/modules/ReportsModule';

const STORAGE_RESULTS_KEY = 'kenmark_aio_results_v1';
const STORAGE_META_KEY = 'kenmark_aio_metadata_v1';
const STORAGE_HISTORY_KEY = 'kenmark_aio_history_v1';
const STORAGE_THEME_KEY = 'kenmark_aio_theme_v1';

const DEFAULT_META: ReportMetadata = {
  assetTag: '',
  deviceModel: '',
  serialNumber: '',
  customerName: '',
  technicianName: '',
  overallNotes: '',
};

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [activeModule, setActiveModule] = useState<ModuleId>('overview');
  const [mobileOpen, setMobileOpen] = useState(false);

  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = loadJson<'dark' | 'light'>(STORAGE_THEME_KEY, 'dark');
    return saved === 'light' ? 'light' : 'dark';
  });

  const [specs, setSpecs] = useState<SystemSpecs | null>(null);
  const [loadingSpecs, setLoadingSpecs] = useState(true);
  const [batteryInfo, setBatteryInfo] = useState<{ level: number; charging: boolean } | null>(null);

  const [results, setResults] = useState<
    Record<Exclude<ModuleId, 'overview' | 'reports'>, ModuleResult>
  >(() => {
    const initial = createInitialResults();
    const saved = loadJson<Partial<Record<Exclude<ModuleId, 'overview' | 'reports'>, ModuleResult>>>(
      STORAGE_RESULTS_KEY,
      {}
    );
    for (const def of MODULE_DEFINITIONS) {
      if (saved[def.id]) {
        initial[def.id] = { ...initial[def.id], ...saved[def.id] };
      }
    }
    return initial;
  });

  const [metadata, setMetadata] = useState<ReportMetadata>(() => ({
    ...DEFAULT_META,
    ...loadJson<Partial<ReportMetadata>>(STORAGE_META_KEY, {}),
  }));

  const [history, setHistory] = useState<SavedDiagnosticReport[]>(() =>
    loadJson<SavedDiagnosticReport[]>(STORAGE_HISTORY_KEY, [])
  );

  // Sync dark/light class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
      root.classList.remove('light');
    } else {
      root.classList.remove('dark');
      root.classList.add('light');
    }
    try {
      localStorage.setItem(STORAGE_THEME_KEY, JSON.stringify(theme));
    } catch {
      // Ignore storage quota errors
    }
  }, [theme]);

  // Persist results, metadata, and history
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_RESULTS_KEY, JSON.stringify(results));
    } catch {
      // Ignore
    }
  }, [results]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_META_KEY, JSON.stringify(metadata));
    } catch {
      // Ignore
    }
  }, [metadata]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_HISTORY_KEY, JSON.stringify(history));
    } catch {
      // Ignore
    }
  }, [history]);

  const scanHardware = useCallback(async () => {
    setLoadingSpecs(true);
    try {
      const data = await gatherSystemSpecs();
      setSpecs(data);
    } finally {
      setLoadingSpecs(false);
    }
  }, []);

  useEffect(() => {
    scanHardware();
  }, [scanHardware]);

  const issues = useMemo(
    () => (specs ? detectSystemIssues(specs, results, batteryInfo) : []),
    [specs, results, batteryInfo]
  );

  const updateModule = useCallback(
    (id: Exclude<ModuleId, 'overview' | 'reports'>, patch: Partial<ModuleResult>) => {
      setResults((prev) => ({
        ...prev,
        [id]: { ...prev[id], ...patch },
      }));
    },
    []
  );

  const handleExportPDF = useCallback(() => {
    if (!specs) return;
    exportDiagnosticPDF({ metadata, specs, results, issues });
  }, [metadata, specs, results, issues]);

  const handleSaveSnapshot = useCallback(() => {
    if (!specs) return;
    const snap: SavedDiagnosticReport = {
      id: `rep_${Date.now()}`,
      createdAt: new Date().toISOString(),
      metadata: { ...metadata },
      specs: { ...specs },
      results: JSON.parse(JSON.stringify(results)),
      issues: [...issues],
      overallStatus: computeOverallStatus(results, issues),
    };
    setHistory((prev) => [snap, ...prev].slice(0, 25));
  }, [specs, metadata, results, issues]);

  const handleDeleteSnapshot = useCallback((id: string) => {
    setHistory((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const currentLabel =
    activeModule === 'overview'
      ? 'System Overview'
      : activeModule === 'reports'
        ? 'Reports & PDF Export'
        : MODULE_DEFINITIONS.find((m) => m.id === activeModule)?.name ?? 'Diagnostic';

  const testedCount = Object.values(results).filter((r) => r.status !== 'untested').length;

  return (
    <div className="relative min-h-screen flex bg-slate-50 dark:bg-[#0A0D12] text-slate-900 dark:text-slate-100">
      <BackgroundWatermark />
      <div className="relative z-10 flex w-full min-h-screen">
      <Sidebar
        activeModule={activeModule}
        onSelect={setActiveModule}
        results={results}
        issueCount={issues.length}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Top Bar */}
        <header className="sticky top-0 z-30 h-14 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 border-b border-slate-200 dark:border-[#1E2633] bg-white/95 dark:bg-[#0D1117]/95 backdrop-blur-sm">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-1.5 -ml-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#161D28]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
              {currentLabel}
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <span className="hidden sm:inline font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
              {testedCount} / {MODULE_DEFINITIONS.length} checked
            </span>
            <button
              type="button"
              onClick={handleExportPDF}
              disabled={!specs}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white transition-colors whitespace-nowrap shrink-0"
            >
              <FileDown className="w-3.5 h-3.5" />
              Export PDF
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 w-full max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          {activeModule === 'overview' && (
            <OverviewModule
              specs={specs}
              loadingSpecs={loadingSpecs}
              results={results}
              issues={issues}
              onRefreshSpecs={scanHardware}
              onOpenModule={setActiveModule}
              onExportPDF={handleExportPDF}
            />
          )}
          {activeModule === 'keyboard' && (
            <KeyboardModule
              result={results.keyboard}
              onUpdate={(p) => updateModule('keyboard', p)}
            />
          )}
          {activeModule === 'display' && (
            <DisplayModule
              result={results.display}
              onUpdate={(p) => updateModule('display', p)}
            />
          )}
          {activeModule === 'mouse' && (
            <MouseModule
              result={results.mouse}
              onUpdate={(p) => updateModule('mouse', p)}
            />
          )}
          {activeModule === 'microphone' && (
            <MicrophoneModule
              result={results.microphone}
              onUpdate={(p) => updateModule('microphone', p)}
            />
          )}
          {activeModule === 'camera' && (
            <CameraModule
              result={results.camera}
              onUpdate={(p) => updateModule('camera', p)}
            />
          )}
          {activeModule === 'battery' && (
            <BatteryModule
              result={results.battery}
              onUpdate={(p) => updateModule('battery', p)}
              onBatteryTelemetry={setBatteryInfo}
            />
          )}
          {activeModule === 'network' && (
            <NetworkModule
              specs={specs}
              result={results.network}
              onUpdate={(p) => updateModule('network', p)}
            />
          )}
          {activeModule === 'lan' && (
            <LanPortModule
              specs={specs}
              result={results.lan}
              onUpdate={(p) => updateModule('lan', p)}
            />
          )}
          {activeModule === 'cpu' && (
            <CpuStressModule
              result={results.cpu}
              onUpdate={(p) => updateModule('cpu', p)}
            />
          )}
          {activeModule === 'gpu' && (
            <GpuBurnModule
              specs={specs}
              result={results.gpu}
              onUpdate={(p) => updateModule('gpu', p)}
            />
          )}
          {activeModule === 'ram' && (
            <RamDiagModule
              specs={specs}
              result={results.ram}
              onUpdate={(p) => updateModule('ram', p)}
            />
          )}
          {activeModule === 'reports' && (
            <ReportsModule
              specs={specs}
              results={results}
              issues={issues}
              metadata={metadata}
              onChangeMetadata={(patch) => setMetadata((prev) => ({ ...prev, ...patch }))}
              history={history}
              onSaveSnapshot={handleSaveSnapshot}
              onDeleteSnapshot={handleDeleteSnapshot}
              onExportPDF={handleExportPDF}
              onOpenModule={setActiveModule}
            />
          )}
        </main>
      </div>
      </div>
    </div>
  );
}
