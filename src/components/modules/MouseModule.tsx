import { useEffect, useRef, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import type { ModuleResult, TestStatus } from '../../types/diagnostics';
import { ModuleHeader } from '../shared/ModuleHeader';
import { MetricCell } from '../shared/MetricCell';

interface MouseModuleProps {
  result: ModuleResult;
  onUpdate: (patch: Partial<ModuleResult>) => void;
}

const BUTTON_LABELS = ['Left', 'Middle', 'Right', 'Back', 'Forward'];

export function MouseModule({ result, onUpdate }: MouseModuleProps) {
  const [coords, setCoords] = useState({ x: 0, y: 0 });
  const [activeButtons, setActiveButtons] = useState<Set<number>>(new Set());
  const [buttonCounts, setButtonCounts] = useState<number[]>([0, 0, 0, 0, 0]);
  const [doubleClickAlerts, setDoubleClickAlerts] = useState(0);
  const [lastClickGapMs, setLastClickGapMs] = useState<number | null>(null);
  const [scrollUp, setScrollUp] = useState(0);
  const [scrollDown, setScrollDown] = useState(0);
  const [scrollDeltaTotal, setScrollDeltaTotal] = useState(0);
  const [currentHz, setCurrentHz] = useState(0);
  const [peakHz, setPeakHz] = useState(0);
  const [hzHistory, setHzHistory] = useState<Array<{ t: string; hz: number }>>([]);
  const [isDragging, setIsDragging] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const moveTimesRef = useRef<number[]>([]);
  const lastClickTimeRef = useRef<number[]>([0, 0, 0, 0, 0]);
  const lastSamplePushRef = useRef<number>(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      const ctx = canvas.getContext('2d');
      ctx?.scale(dpr, dpr);
    };
    resize();
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.round(e.clientX - rect.left);
    const y = Math.round(e.clientY - rect.top);
    setCoords({ x, y });

    // Polling rate estimate using coalesced events when available
    const nativeEvent = e.nativeEvent as PointerEvent;
    const events =
      typeof nativeEvent.getCoalescedEvents === 'function'
        ? nativeEvent.getCoalescedEvents()
        : [nativeEvent];
    const now = performance.now();
    for (const ev of events) {
      moveTimesRef.current.push(ev.timeStamp || now);
    }
    const cutoff = now - 500;
    moveTimesRef.current = moveTimesRef.current.filter((t) => t >= cutoff);
    const hz = Math.round(moveTimesRef.current.length * 2);
    setCurrentHz(hz);
    setPeakHz((p) => Math.max(p, hz));

    if (now - lastSamplePushRef.current > 180) {
      lastSamplePushRef.current = now;
      setHzHistory((prev) => [
        ...prev.slice(-29),
        { t: `${prev.length}`, hz },
      ]);
    }

    if (isDragging && canvasRef.current) {
      const ctx = canvasRef.current.getContext('2d');
      if (ctx) {
        if (lastPointRef.current) {
          ctx.strokeStyle = '#22D3EE';
          ctx.lineWidth = 2;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(lastPointRef.current.x, lastPointRef.current.y);
          ctx.lineTo(x, y);
          ctx.stroke();
        }
        lastPointRef.current = { x, y };
      }
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const btn = e.button;
    const now = performance.now();
    if (btn >= 0 && btn <= 4) {
      const prevTime = lastClickTimeRef.current[btn];
      if (prevTime > 0) {
        const gap = Math.round(now - prevTime);
        setLastClickGapMs(gap);
        // Very fast unintended bounce (< 80 ms) indicates microswitch chatter
        if (gap < 80) {
          setDoubleClickAlerts((c) => c + 1);
        }
      }
      lastClickTimeRef.current[btn] = now;
      setButtonCounts((prev) => {
        const next = [...prev];
        next[btn] += 1;
        return next;
      });
      setActiveButtons((prev) => {
        const next = new Set(prev);
        next.add(btn);
        return next;
      });
    }
    if (btn === 0) {
      const rect = e.currentTarget.getBoundingClientRect();
      lastPointRef.current = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      setIsDragging(true);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    setActiveButtons((prev) => {
      const next = new Set(prev);
      next.delete(e.button);
      return next;
    });
    if (e.button === 0) {
      setIsDragging(false);
      lastPointRef.current = null;
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (e.deltaY < 0) setScrollUp((c) => c + 1);
    else if (e.deltaY > 0) setScrollDown((c) => c + 1);
    setScrollDeltaTotal((c) => Math.round(c + Math.abs(e.deltaY)));
  };

  const resetTest = () => {
    setButtonCounts([0, 0, 0, 0, 0]);
    setDoubleClickAlerts(0);
    setLastClickGapMs(null);
    setScrollUp(0);
    setScrollDown(0);
    setScrollDeltaTotal(0);
    setCurrentHz(0);
    setPeakHz(0);
    setHzHistory([]);
    moveTimesRef.current = [];
    lastClickTimeRef.current = [0, 0, 0, 0, 0];
    clearCanvas();
    onUpdate({
      status: 'untested',
      summary: 'Not tested yet',
      metrics: {},
      testedAt: null,
    });
  };

  const handleSetStatus = (status: TestStatus) => {
    onUpdate({
      status,
      summary: `Peak ${peakHz} Hz · ${buttonCounts.reduce((a, b) => a + b, 0)} clicks · ${doubleClickAlerts} chatter alert(s)`,
      metrics: {
        'Peak Polling Rate': `${peakHz} Hz`,
        'Left / Right Clicks': `${buttonCounts[0]} / ${buttonCounts[2]}`,
        'Scroll Events': scrollUp + scrollDown,
        'Switch Bounce Alerts': doubleClickAlerts,
      },
      testedAt: new Date().toISOString(),
    });
  };

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="Mouse & Trackpad Checker"
        description="Test left/middle/right/side buttons, detect sub-80 ms double-click chatter, measure polling rate in Hz, and draw to check drag continuity."
        status={result.status}
        onSetStatus={handleSetStatus}
        onReset={resetTest}
        extraActions={
          <button
            type="button"
            onClick={clearCanvas}
            className="px-3 py-2 text-xs font-medium rounded-md border border-slate-200 dark:border-[#2A3547] bg-white dark:bg-[#141A24] text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1B2330] transition-colors whitespace-nowrap shrink-0"
          >
            Clear Trace
          </button>
        }
      />

      {/* Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 dark:bg-[#222B3A] border border-slate-200 dark:border-[#222B3A] rounded-lg overflow-hidden">
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell
            label="Polling Rate (Live)"
            value={currentHz}
            unit="Hz"
            sublabel={`Peak: ${peakHz} Hz`}
            tone="accent"
          />
        </div>
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell
            label="Last Click Interval"
            value={lastClickGapMs ?? '—'}
            unit={lastClickGapMs !== null ? 'ms' : undefined}
            sublabel="Flags < 80 ms switch bounce"
          />
        </div>
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell
            label="Chatter Alerts"
            value={doubleClickAlerts}
            tone={doubleClickAlerts > 0 ? 'fail' : 'pass'}
          />
        </div>
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell
            label="Scroll Wheel Events"
            value={scrollUp + scrollDown}
            sublabel={`↑ ${scrollUp} · ↓ ${scrollDown} · ${scrollDeltaTotal} px`}
          />
        </div>
      </div>

      {/* Button Status Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        {BUTTON_LABELS.map((label, idx) => {
          const isDown = activeButtons.has(idx);
          const count = buttonCounts[idx];
          return (
            <div
              key={label}
              className={`rounded-md border px-4 py-3 transition-colors ${
                isDown
                  ? 'border-cyan-400 bg-cyan-500/20 text-cyan-800 dark:text-cyan-200'
                  : count > 0
                    ? 'border-emerald-500/40 bg-emerald-500/5 text-slate-900 dark:text-slate-100'
                    : 'border-slate-200 dark:border-[#222B3A] bg-white dark:bg-[#11161F] text-slate-500 dark:text-slate-400'
              }`}
            >
              <div className="text-xs font-medium">{label} Button</div>
              <div className="mt-1 font-mono text-lg font-semibold tabular-nums">
                {count}
              </div>
            </div>
          );
        })}
      </div>

      {/* Interactive Pointer Stage */}
      <div
        onPointerMove={handlePointerMove}
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          setIsDragging(false);
          lastPointRef.current = null;
        }}
        onWheel={handleWheel}
        onContextMenu={(e) => e.preventDefault()}
        className="relative h-72 rounded-lg border border-slate-200 dark:border-[#222B3A] bg-white dark:bg-[#0D1117] overflow-hidden cursor-crosshair select-none"
      >
        <canvas ref={canvasRef} className="absolute inset-0 w-full h-full pointer-events-none" />
        <div className="absolute top-3 left-4 pointer-events-none text-xs text-slate-500 dark:text-slate-400">
          Move cursor rapidly to measure Hz · Click any button (including right/middle/side) · Scroll wheel here · Hold Left &amp; drag to draw continuity line
        </div>
        <div className="absolute bottom-3 right-4 pointer-events-none font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
          X {coords.x} · Y {coords.y}
        </div>
      </div>

      {/* Chart + Notes */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-8 rounded-lg border border-slate-200 dark:border-[#222B3A] bg-white dark:bg-[#11161F] p-5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
            Polling Rate Timeline (Hz)
          </h2>
          <div className="h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={hzHistory}>
                <CartesianGrid strokeDasharray="3 3" stroke="#222B3A" opacity={0.4} />
                <XAxis dataKey="t" hide />
                <YAxis
                  width={42}
                  tick={{ fontSize: 11, fill: '#94A3B8', fontFamily: 'IBM Plex Mono' }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#11161F',
                    borderColor: '#2A3547',
                    fontSize: 12,
                    fontFamily: 'IBM Plex Mono',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="hz"
                  stroke="#22D3EE"
                  fill="#22D3EE"
                  fillOpacity={0.15}
                  strokeWidth={2}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-[#222B3A] bg-white dark:bg-[#11161F] p-5 space-y-2.5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Technician Notes
          </h2>
          <textarea
            value={result.notes}
            onChange={(e) => onUpdate({ notes: e.target.value })}
            rows={6}
            placeholder="Record skipped scroll steps, erratic cursor jitter, double-click faults, or dead side buttons..."
            className="w-full rounded-md border border-slate-200 dark:border-[#2A3547] bg-slate-50 dark:bg-[#0D1117] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500"
          />
        </section>
      </div>
    </div>
  );
}
