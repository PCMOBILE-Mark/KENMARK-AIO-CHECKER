import { useCallback, useEffect, useRef, useState } from 'react';
import { Maximize2, ChevronLeft, ChevronRight, X, Trash2 } from 'lucide-react';
import type { ModuleResult, TestStatus } from '../../types/diagnostics';
import { ModuleHeader } from '../shared/ModuleHeader';
import { MetricCell } from '../shared/MetricCell';

interface DisplayPattern {
  id: string;
  name: string;
  kind: 'solid' | 'gradient' | 'checker' | 'grid';
  color?: string;
  note: string;
}

const PATTERNS: DisplayPattern[] = [
  { id: 'black', name: 'Pure Black', kind: 'solid', color: '#000000', note: 'Spot bright/stuck subpixels and IPS backlight bleed.' },
  { id: 'white', name: 'Pure White', kind: 'solid', color: '#FFFFFF', note: 'Spot dead black pixels, yellowing, dust, or pressure marks.' },
  { id: 'red', name: 'Pure Red', kind: 'solid', color: '#FF0000', note: 'Isolates dead red subpixels.' },
  { id: 'green', name: 'Pure Green', kind: 'solid', color: '#00FF00', note: 'Isolates dead green subpixels.' },
  { id: 'blue', name: 'Pure Blue', kind: 'solid', color: '#0000FF', note: 'Isolates dead blue subpixels.' },
  { id: 'cyan', name: 'Cyan', kind: 'solid', color: '#00FFFF', note: 'Mix of green + blue subpixels.' },
  { id: 'magenta', name: 'Magenta', kind: 'solid', color: '#FF00FF', note: 'Mix of red + blue subpixels.' },
  { id: 'yellow', name: 'Yellow', kind: 'solid', color: '#FFFF00', note: 'Mix of red + green subpixels.' },
  { id: 'gray50', name: '50% Gray', kind: 'solid', color: '#808080', note: 'Checks uniformity, vertical banding, and dirty screen effect.' },
  { id: 'gradient', name: 'Grayscale Gradient', kind: 'gradient', note: 'Checks color banding and smooth 8-bit/10-bit transitions.' },
  { id: 'checker', name: 'Checkerboard', kind: 'checker', note: 'Tests panel sharpness, inversion, and pixel crosstalk.' },
  { id: 'grid', name: 'Alignment Grid', kind: 'grid', note: 'Checks geometry, scaling, and edge overscan.' },
];

interface DefectMark {
  id: number;
  xPct: number;
  yPct: number;
  pattern: string;
}

interface DisplayModuleProps {
  result: ModuleResult;
  onUpdate: (patch: Partial<ModuleResult>) => void;
}

export function DisplayModule({ result, onUpdate }: DisplayModuleProps) {
  const [patternIdx, setPatternIdx] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showHud, setShowHud] = useState(true);
  const [marks, setMarks] = useState<DefectMark[]>([]);
  const [viewedIds, setViewedIds] = useState<Set<string>>(new Set([PATTERNS[0].id]));
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const markIdRef = useRef(1);

  const current = PATTERNS[patternIdx];

  const selectPattern = useCallback((idx: number) => {
    const wrapped = (idx + PATTERNS.length) % PATTERNS.length;
    setPatternIdx(wrapped);
    setViewedIds((prev) => {
      const next = new Set(prev);
      next.add(PATTERNS[wrapped].id);
      return next;
    });
  }, []);

  const enterFullscreen = async (idx?: number) => {
    if (typeof idx === 'number') selectPattern(idx);
    setIsFullscreen(true);
    setShowHud(true);
    try {
      await document.documentElement.requestFullscreen?.();
    } catch {
      // Fallback overlay still covers viewport cleanly
    }
  };

  const exitFullscreen = useCallback(async () => {
    setIsFullscreen(false);
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen?.();
      }
    } catch {
      // Ignore
    }
  }, []);

  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement && isFullscreen) {
        setIsFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, [isFullscreen]);

  useEffect(() => {
    if (!isFullscreen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        exitFullscreen();
      } else if (e.key === 'ArrowRight' || e.key === ' ') {
        e.preventDefault();
        selectPattern(patternIdx + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        selectPattern(patternIdx - 1);
      } else if (e.key.toLowerCase() === 'h') {
        setShowHud((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isFullscreen, patternIdx, selectPattern, exitFullscreen]);

  const handleSurfaceClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.shiftKey) {
      const rect = e.currentTarget.getBoundingClientRect();
      const xPct = +(((e.clientX - rect.left) / rect.width) * 100).toFixed(1);
      const yPct = +(((e.clientY - rect.top) / rect.height) * 100).toFixed(1);
      setMarks((prev) => [
        ...prev,
        { id: markIdRef.current++, xPct, yPct, pattern: current.name },
      ]);
      return;
    }
    selectPattern(patternIdx + 1);
  };

  const renderPatternStyle = (p: DisplayPattern): React.CSSProperties => {
    if (p.kind === 'solid') return { backgroundColor: p.color };
    if (p.kind === 'gradient') {
      return {
        backgroundImage: 'linear-gradient(90deg, #000000 0%, #808080 50%, #FFFFFF 100%)',
      };
    }
    if (p.kind === 'checker') {
      return {
        backgroundColor: '#000000',
        backgroundImage:
          'linear-gradient(45deg, #FFFFFF 25%, transparent 25%), linear-gradient(-45deg, #FFFFFF 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #FFFFFF 75%), linear-gradient(-45deg, transparent 75%, #FFFFFF 75%)',
        backgroundSize: '24px 24px',
        backgroundPosition: '0 0, 0 12px, 12px -12px, -12px 0px',
      };
    }
    return {
      backgroundColor: '#05070B',
      backgroundImage:
        'linear-gradient(to right, rgba(34,211,238,0.45) 1px, transparent 1px), linear-gradient(to bottom, rgba(34,211,238,0.45) 1px, transparent 1px)',
      backgroundSize: '48px 48px',
    };
  };

  const handleSetStatus = (status: TestStatus) => {
    onUpdate({
      status,
      summary: `${viewedIds.size}/${PATTERNS.length} patterns checked · ${marks.length} defect mark(s) logged`,
      metrics: {
        'Patterns Viewed': `${viewedIds.size}/${PATTERNS.length}`,
        'Resolution': `${window.screen.width}×${window.screen.height}`,
        'Pixel Ratio': `${window.devicePixelRatio}×`,
        'Logged Defects': marks.length,
      },
      testedAt: new Date().toISOString(),
    });
  };

  const resetTest = () => {
    setMarks([]);
    setPatternIdx(0);
    setViewedIds(new Set([PATTERNS[0].id]));
    onUpdate({
      status: 'untested',
      summary: 'Not tested yet',
      metrics: {},
      testedAt: null,
    });
  };

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="Dead Pixel & Screen Test"
        description="Inspect the panel in fullscreen using solid color sweeps, gradients, and sharpness patterns. Shift+Click anywhere on a test pattern to log a suspect pixel."
        status={result.status}
        onSetStatus={handleSetStatus}
        onReset={resetTest}
        extraActions={
          <button
            type="button"
            onClick={() => enterFullscreen()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-cyan-600 hover:bg-cyan-500 text-white transition-colors whitespace-nowrap shrink-0"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            Start Fullscreen Sweep
          </button>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 dark:bg-[#222B3A] border border-slate-200 dark:border-[#222B3A] rounded-lg overflow-hidden">
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell
            label="Native Screen Size"
            value={`${window.screen.width}×${window.screen.height}`}
            unit="px"
          />
        </div>
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell
            label="Device Pixel Ratio"
            value={`${(window.devicePixelRatio || 1).toFixed(2)}`}
            unit="×"
          />
        </div>
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell
            label="Patterns Viewed"
            value={`${viewedIds.size}/${PATTERNS.length}`}
            tone="accent"
          />
        </div>
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell
            label="Logged Defect Marks"
            value={marks.length}
            tone={marks.length > 0 ? 'warning' : 'pass'}
          />
        </div>
      </div>

      {/* Preview surface */}
      <div className="rounded-lg border border-slate-200 dark:border-[#222B3A] bg-white dark:bg-[#11161F] overflow-hidden">
        <div
          className="relative h-72 sm:h-96 w-full cursor-crosshair select-none"
          style={renderPatternStyle(current)}
          onClick={handleSurfaceClick}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight' || e.key === ' ') {
              e.preventDefault();
              selectPattern(patternIdx + 1);
            } else if (e.key === 'ArrowLeft') {
              selectPattern(patternIdx - 1);
            }
          }}
          aria-label={`Display test pattern: ${current.name}. Click for next pattern or Shift+Click to mark defect.`}
        >
          {marks.map((m) => (
            <div
              key={m.id}
              className="absolute w-5 h-5 -ml-2.5 -mt-2.5 rounded-full border-2 border-rose-500 bg-rose-500/20 pointer-events-none"
              style={{ left: `${m.xPct}%`, top: `${m.yPct}%` }}
            />
          ))}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-[#222B3A] flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
              {current.name} ({patternIdx + 1}/{PATTERNS.length})
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">{current.note}</div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => selectPattern(patternIdx - 1)}
              className="p-2 rounded-md border border-slate-200 dark:border-[#2A3547] hover:bg-slate-50 dark:hover:bg-[#1B2330] text-slate-700 dark:text-slate-200"
              aria-label="Previous pattern"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => selectPattern(patternIdx + 1)}
              className="p-2 rounded-md border border-slate-200 dark:border-[#2A3547] hover:bg-slate-50 dark:hover:bg-[#1B2330] text-slate-700 dark:text-slate-200"
              aria-label="Next pattern"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Swatch grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
        {PATTERNS.map((p, idx) => (
          <button
            key={p.id}
            type="button"
            onClick={() => selectPattern(idx)}
            onDoubleClick={() => enterFullscreen(idx)}
            className={`text-left rounded-md border overflow-hidden transition-colors ${
              idx === patternIdx
                ? 'border-cyan-500 ring-1 ring-cyan-500'
                : 'border-slate-200 dark:border-[#222B3A] hover:border-slate-400 dark:hover:border-slate-500'
            }`}
          >
            <div className="h-12 w-full" style={renderPatternStyle(p)} />
            <div className="px-2.5 py-2 bg-white dark:bg-[#11161F] text-xs font-medium text-slate-700 dark:text-slate-200 truncate">
              {p.name}
            </div>
          </button>
        ))}
      </div>

      {/* Logged defect marks & Notes */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 rounded-lg border border-slate-200 dark:border-[#222B3A] bg-white dark:bg-[#11161F] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-[#222B3A] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Logged Pixel Defects
            </h2>
            {marks.length > 0 && (
              <button
                type="button"
                onClick={() => setMarks([])}
                className="text-xs text-rose-600 dark:text-rose-400 hover:underline inline-flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear all
              </button>
            )}
          </div>
          {marks.length === 0 ? (
            <div className="p-5 text-xs text-slate-500 dark:text-slate-400">
              No defects marked. Hold <kbd className="font-mono px-1 py-0.5 rounded bg-slate-100 dark:bg-[#1A2230]">Shift</kbd> and click on the pattern surface above (or in fullscreen) to mark suspected dead or stuck pixels.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-[#1C2432] text-xs font-mono">
              {marks.map((m) => (
                <li key={m.id} className="px-5 py-2.5 flex items-center justify-between">
                  <span className="text-slate-800 dark:text-slate-200">
                    #{m.id} · X {m.xPct}% / Y {m.yPct}% · {m.pattern}
                  </span>
                  <button
                    type="button"
                    onClick={() => setMarks((prev) => prev.filter((item) => item.id !== m.id))}
                    className="text-slate-400 hover:text-rose-500"
                    aria-label="Remove mark"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="lg:col-span-5 rounded-lg border border-slate-200 dark:border-[#222B3A] bg-white dark:bg-[#11161F] p-5 space-y-2.5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Technician Notes
          </h2>
          <textarea
            value={result.notes}
            onChange={(e) => onUpdate({ notes: e.target.value })}
            rows={4}
            placeholder="Document backlight bleed, dead/stuck pixel counts, color tint, or pressure marks..."
            className="w-full rounded-md border border-slate-200 dark:border-[#2A3547] bg-slate-50 dark:bg-[#0D1117] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500"
          />
        </section>
      </div>

      {/* Fullscreen Overlay */}
      {isFullscreen && (
        <div
          ref={overlayRef}
          className="fixed inset-0 z-[100] cursor-crosshair select-none"
          style={renderPatternStyle(current)}
          onClick={handleSurfaceClick}
        >
          {marks.map((m) => (
            <div
              key={m.id}
              className="absolute w-6 h-6 -ml-3 -mt-3 rounded-full border-2 border-rose-500 bg-rose-500/20 pointer-events-none"
              style={{ left: `${m.xPct}%`, top: `${m.yPct}%` }}
            />
          ))}

          {showHud && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="fixed bottom-6 left-1/2 -translate-x-1/2 flex items-center gap-3 px-4 py-2.5 rounded-lg bg-slate-950/85 border border-slate-700/80 text-slate-100 text-xs backdrop-blur-sm"
            >
              <button
                type="button"
                onClick={() => selectPattern(patternIdx - 1)}
                className="p-1 hover:text-cyan-400"
                aria-label="Previous"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="font-medium whitespace-nowrap">
                {current.name} ({patternIdx + 1}/{PATTERNS.length})
              </span>
              <button
                type="button"
                onClick={() => selectPattern(patternIdx + 1)}
                className="p-1 hover:text-cyan-400"
                aria-label="Next"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <span className="text-slate-500 hidden sm:inline">|</span>
              <span className="text-slate-300 hidden sm:inline whitespace-nowrap">
                Click: Next · Shift+Click: Mark · H: Hide HUD · Esc: Exit
              </span>
              <button
                type="button"
                onClick={exitFullscreen}
                className="ml-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-white whitespace-nowrap"
              >
                Exit
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
