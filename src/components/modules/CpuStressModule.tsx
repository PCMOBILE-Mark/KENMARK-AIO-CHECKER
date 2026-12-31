import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { Play, Square } from 'lucide-react';
import type { ModuleResult, TestStatus } from '../../types/diagnostics';
import { ModuleHeader } from '../shared/ModuleHeader';
import { MetricCell } from '../shared/MetricCell';

interface CpuStressModuleProps {
  result: ModuleResult;
  onUpdate: (patch: Partial<ModuleResult>) => void;
}

interface CpuPoint {
  sec: string;
  mops: number;
}

const WORKER_SCRIPT = `
let running = false;
self.onmessage = function(e) {
  if (e.data.cmd === 'start') {
    running = true;
    const intensity = e.data.intensity || 100;
    let ops = 0;
    let lastReport = performance.now();
    let acc = 1.0001;
    function cycle() {
      if (!running) return;
      const chunkStart = performance.now();
      const targetBusyMs = Math.max(4, Math.min(48, Math.round((intensity / 100) * 48)));
      while (performance.now() - chunkStart < targetBusyMs) {
        for (let i = 0; i < 4000; i++) {
          acc = Math.sin(acc) * Math.cos(acc + 0.13) + Math.sqrt(Math.abs(acc) + 1.0007);
          if (acc > 1e6 || acc < -1e6) acc = 1.0001;
        }
        ops += 4000;
      }
      const now = performance.now();
      if (now - lastReport >= 500) {
        self.postMessage({ ops, elapsedMs: now - lastReport });
        ops = 0;
        lastReport = now;
      }
      if (intensity < 100) {
        setTimeout(cycle, Math.max(1, 50 - targetBusyMs));
      } else {
        setTimeout(cycle, 0);
      }
    }
    cycle();
  } else if (e.data.cmd === 'stop') {
    running = false;
  }
};
`;

export function CpuStressModule({ result, onUpdate }: CpuStressModuleProps) {
  const maxThreads = Math.max(1, navigator.hardwareConcurrency || 4);
  const [threads, setThreads] = useState(maxThreads);
  const [durationSec, setDurationSec] = useState(30);
  const [intensity, setIntensity] = useState(100);
  const [running, setRunning] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [currentMops, setCurrentMops] = useState(0);
  const [peakMops, setPeakMops] = useState(0);
  const [avgMops, setAvgMops] = useState(0);
  const [throttleDropPct, setThrottleDropPct] = useState(0);
  const [uiLagMs, setUiLagMs] = useState(0);
  const [history, setHistory] = useState<CpuPoint[]>([]);

  const workersRef = useRef<Worker[]>([]);
  const workerUrlRef = useRef<string | null>(null);
  const opsBucketRef = useRef(0);
  const tickTimerRef = useRef<number | null>(null);
  const lagTimerRef = useRef<number | null>(null);
  const startTimeRef = useRef(0);
  const samplesRef = useRef<number[]>([]);
  const peakRef = useRef(0);

  const stopTest = useCallback(() => {
    workersRef.current.forEach((w) => {
      try {
        w.postMessage({ cmd: 'stop' });
        w.terminate();
      } catch {
        // Ignore
      }
    });
    workersRef.current = [];
    if (workerUrlRef.current) {
      URL.revokeObjectURL(workerUrlRef.current);
      workerUrlRef.current = null;
    }
    if (tickTimerRef.current !== null) {
      window.clearInterval(tickTimerRef.current);
      tickTimerRef.current = null;
    }
    if (lagTimerRef.current !== null) {
      window.clearInterval(lagTimerRef.current);
      lagTimerRef.current = null;
    }
    setRunning(false);
  }, []);

  useEffect(() => {
    return () => stopTest();
  }, [stopTest]);

  const startTest = () => {
    stopTest();
    opsBucketRef.current = 0;
    samplesRef.current = [];
    peakRef.current = 0;
    setHistory([]);
    setElapsedSec(0);
    setCurrentMops(0);
    setPeakMops(0);
    setAvgMops(0);
    setThrottleDropPct(0);

    const blob = new Blob([WORKER_SCRIPT], { type: 'application/javascript' });
    const url = URL.createObjectURL(blob);
    workerUrlRef.current = url;

    const list: Worker[] = [];
    for (let i = 0; i < threads; i++) {
      const worker = new Worker(url);
      worker.onmessage = (ev) => {
        opsBucketRef.current += ev.data.ops || 0;
      };
      worker.postMessage({ cmd: 'start', intensity });
      list.push(worker);
    }
    workersRef.current = list;
    startTimeRef.current = performance.now();
    setRunning(true);

    // UI lag probe
    let expected = performance.now() + 250;
    lagTimerRef.current = window.setInterval(() => {
      const now = performance.now();
      const lag = Math.max(0, Math.round(now - expected));
      setUiLagMs(lag);
      expected = now + 250;
    }, 250);

    tickTimerRef.current = window.setInterval(() => {
      const secElapsed = Math.floor((performance.now() - startTimeRef.current) / 1000);
      setElapsedSec(secElapsed);

      const mops = +(opsBucketRef.current / 1_000_000).toFixed(2);
      opsBucketRef.current = 0;
      setCurrentMops(mops);
      if (secElapsed >= 1 && mops > 0) {
        samplesRef.current.push(mops);
        peakRef.current = Math.max(peakRef.current, mops);
        setPeakMops(peakRef.current);
        const avg = samplesRef.current.reduce((a, b) => a + b, 0) / samplesRef.current.length;
        setAvgMops(+avg.toFixed(2));
        if (samplesRef.current.length >= 6) {
          const recent = samplesRef.current.slice(-3);
          const recentAvg = recent.reduce((a, b) => a + b, 0) / recent.length;
          const drop = Math.max(0, ((peakRef.current - recentAvg) / peakRef.current) * 100);
          setThrottleDropPct(+drop.toFixed(1));
        }
      }

      setHistory((prev) => [...prev.slice(-59), { sec: `${secElapsed}s`, mops }]);

      if (durationSec > 0 && secElapsed >= durationSec) {
        stopTest();
      }
    }, 1000);
  };

  const handleSetStatus = (status: TestStatus) => {
    onUpdate({
      status,
      summary: `${threads} threads · Peak ${peakMops} Mops/s · Avg ${avgMops} Mops/s · Drop ${throttleDropPct}%`,
      metrics: {
        Threads: `${threads}/${maxThreads}`,
        'Peak Throughput': `${peakMops} Mops/s`,
        'Avg Throughput': `${avgMops} Mops/s`,
        'Throttle Drop': `${throttleDropPct}%`,
      },
      testedAt: new Date().toISOString(),
    });
  };

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="CPU Stress Test"
        description="Load all logical processor cores with dedicated Web Workers running continuous floating-point math to detect thermal throttling and instability."
        status={result.status}
        onSetStatus={handleSetStatus}
        onReset={() => {
          stopTest();
          setHistory([]);
          setElapsedSec(0);
          setCurrentMops(0);
          setPeakMops(0);
          setAvgMops(0);
          setThrottleDropPct(0);
          onUpdate({ status: 'untested', summary: 'Not tested yet', metrics: {}, testedAt: null });
        }}
        extraActions={
          running ? (
            <button
              type="button"
              onClick={stopTest}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-rose-600 hover:bg-rose-500 text-white transition-colors whitespace-nowrap shrink-0"
            >
              <Square className="w-3.5 h-3.5" />
              Stop Stress Test
            </button>
          ) : (
            <button
              type="button"
              onClick={startTest}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-cyan-600 hover:bg-cyan-500 text-white transition-colors whitespace-nowrap shrink-0"
            >
              <Play className="w-3.5 h-3.5" />
              Start CPU Stress
            </button>
          )
        }
      />

      {/* Config panel */}
      <div className="rounded-lg border border-slate-200 dark:border-[#222B3A] bg-white dark:bg-[#11161F] p-5 grid grid-cols-1 md:grid-cols-3 gap-5">
        <div>
          <div className="flex justify-between text-xs mb-1.5">
            <span className="font-medium text-slate-600 dark:text-slate-300">Worker Threads</span>
            <span className="font-mono text-cyan-600 dark:text-cyan-400 tabular-nums">
              {threads} / {maxThreads}
            </span>
          </div>
          <input
            type="range"
            min={1}
            max={maxThreads}
            value={threads}
            disabled={running}
            onChange={(e) => setThreads(Number(e.target.value))}
            className="w-full accent-cyan-500"
          />
        </div>

        <div>
          <div className="flex justify-between text-xs mb-1.5">
            <span className="font-medium text-slate-600 dark:text-slate-300">Load Intensity</span>
            <span className="font-mono text-cyan-600 dark:text-cyan-400 tabular-nums">
              {intensity}%
            </span>
          </div>
          <input
            type="range"
            min={25}
            max={100}
            step={5}
            value={intensity}
            disabled={running}
            onChange={(e) => setIntensity(Number(e.target.value))}
            className="w-full accent-cyan-500"
          />
        </div>

        <div>
          <div className="text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
            Duration Preset
          </div>
          <div className="grid grid-cols-4 gap-1 p-0.5 rounded-md border border-slate-200 dark:border-[#2A3547] bg-slate-100 dark:bg-[#0D1117]">
            {[
              { label: '15s', val: 15 },
              { label: '30s', val: 30 },
              { label: '60s', val: 60 },
              { label: 'Manual', val: 0 },
            ].map((opt) => (
              <button
                key={opt.label}
                type="button"
                disabled={running}
                onClick={() => setDurationSec(opt.val)}
                className={`py-1.5 text-xs font-medium rounded transition-colors ${
                  durationSec === opt.val
                    ? 'bg-white dark:bg-[#1E2736] text-slate-900 dark:text-slate-50 shadow-sm'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 dark:bg-[#222B3A] border border-slate-200 dark:border-[#222B3A] rounded-lg overflow-hidden">
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell
            label="Live Throughput"
            value={currentMops.toFixed(2)}
            unit="Mops/s"
            sublabel={`Elapsed: ${elapsedSec}s${durationSec > 0 ? ` / ${durationSec}s` : ''}`}
            tone="accent"
          />
        </div>
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell
            label="Peak / Average"
            value={peakMops.toFixed(2)}
            unit="Mops/s"
            sublabel={`Avg: ${avgMops.toFixed(2)} Mops/s`}
          />
        </div>
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell
            label="Throughput Drop"
            value={throttleDropPct.toFixed(1)}
            unit="%"
            sublabel={
              throttleDropPct > 18
                ? 'Possible thermal throttling'
                : 'Within steady thermal range'
            }
            tone={throttleDropPct > 18 ? 'warning' : 'pass'}
          />
        </div>
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell
            label="UI Event Lag"
            value={uiLagMs}
            unit="ms"
            tone={uiLagMs > 80 ? 'warning' : 'default'}
          />
        </div>
      </div>

      {/* Chart + Notes */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section className="xl:col-span-8 rounded-lg border border-slate-200 dark:border-[#222B3A] bg-white dark:bg-[#11161F] p-5 space-y-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Multi-Core Compute Throughput (Mops/s)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Note: Web apps cannot read CPU die temperature directly. Sustained throughput drops above ~18% indicate likely thermal or power-limit throttling.
          </p>
          <div className="h-56 w-full pt-2">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={history}>
                <CartesianGrid strokeDasharray="3 3" stroke="#222B3A" opacity={0.4} />
                <XAxis
                  dataKey="sec"
                  tick={{ fontSize: 10, fill: '#94A3B8', fontFamily: 'IBM Plex Mono' }}
                />
                <YAxis
                  width={46}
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
                  dataKey="mops"
                  stroke="#22D3EE"
                  fill="#22D3EE"
                  fillOpacity={0.18}
                  strokeWidth={2}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="xl:col-span-4 rounded-lg border border-slate-200 dark:border-[#222B3A] bg-white dark:bg-[#11161F] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Technician Notes
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            Listen for abnormal fan whine/rattling, observe exhaust heat, and check whether the laptop powers off or freezes under sustained load.
          </p>
          <textarea
            value={result.notes}
            onChange={(e) => onUpdate({ notes: e.target.value })}
            rows={6}
            placeholder="Record fan noise, external chassis heat, clock throttling, or crashes..."
            className="w-full rounded-md border border-slate-200 dark:border-[#2A3547] bg-slate-50 dark:bg-[#0D1117] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500"
          />
        </section>
      </div>
    </div>
  );
}
