import { useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import type { ModuleResult, TestStatus } from '../../types/diagnostics';
import type { BatteryManager } from '../../utils/systemSpecs';
import { ModuleHeader } from '../shared/ModuleHeader';
import { MetricCell } from '../shared/MetricCell';

interface BatteryModuleProps {
  result: ModuleResult;
  onUpdate: (patch: Partial<ModuleResult>) => void;
  onBatteryTelemetry?: (info: { level: number; charging: boolean } | null) => void;
}

interface BatterySample {
  time: string;
  pct: number;
}

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return 'Calculating...';
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  return hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
}

export function BatteryModule({ result, onUpdate, onBatteryTelemetry }: BatteryModuleProps) {
  const [supported, setSupported] = useState<boolean | null>(null);
  const [levelPct, setLevelPct] = useState<number | null>(null);
  const [charging, setCharging] = useState<boolean>(false);
  const [chargingTime, setChargingTime] = useState<number>(Infinity);
  const [dischargingTime, setDischargingTime] = useState<number>(Infinity);
  const [history, setHistory] = useState<BatterySample[]>([]);
  const [events, setEvents] = useState<string[]>([]);

  // Technician manual OS battery wear-level calculator (from powercfg /batteryreport or macOS profiler)
  const [designCap, setDesignCap] = useState<string>('');
  const [fullCap, setFullCap] = useState<string>('');
  const [cycleCount, setCycleCount] = useState<string>('');

  useEffect(() => {
    const nav = navigator as Navigator & { getBattery?: () => Promise<BatteryManager> };
    if (typeof nav.getBattery !== 'function') {
      setSupported(false);
      onBatteryTelemetry?.(null);
      return;
    }

    let batteryObj: BatteryManager | null = null;
    let mounted = true;

    const sync = (msg?: string) => {
      if (!batteryObj || !mounted) return;
      const pct = Math.round(batteryObj.level * 100);
      setLevelPct(pct);
      setCharging(batteryObj.charging);
      setChargingTime(batteryObj.chargingTime);
      setDischargingTime(batteryObj.dischargingTime);
      onBatteryTelemetry?.({ level: batteryObj.level, charging: batteryObj.charging });

      const stamp = new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      setHistory((prev) => [...prev.slice(-29), { time: stamp, pct }]);
      if (msg) {
        setEvents((prev) => [`${stamp} · ${msg} (${pct}%)`, ...prev.slice(0, 9)]);
      }
    };

    const onCharge = () => sync(batteryObj?.charging ? 'AC Charger Connected' : 'Running on Battery');
    const onLevel = () => sync('Charge Level Changed');
    const onTimeChange = () => sync();

    nav
      .getBattery()
      .then((bat) => {
        if (!mounted) return;
        batteryObj = bat;
        setSupported(true);
        sync('Telemetry Initialized');
        bat.addEventListener('chargingchange', onCharge);
        bat.addEventListener('levelchange', onLevel);
        bat.addEventListener('chargingtimechange', onTimeChange);
        bat.addEventListener('dischargingtimechange', onTimeChange);
      })
      .catch(() => {
        setSupported(false);
      });

    return () => {
      mounted = false;
      if (batteryObj) {
        batteryObj.removeEventListener('chargingchange', onCharge);
        batteryObj.removeEventListener('levelchange', onLevel);
        batteryObj.removeEventListener('chargingtimechange', onTimeChange);
        batteryObj.removeEventListener('dischargingtimechange', onTimeChange);
      }
    };
  }, [onBatteryTelemetry]);

  const designNum = parseFloat(designCap);
  const fullNum = parseFloat(fullCap);
  const validWear = designNum > 0 && fullNum > 0;
  const healthPct = validWear ? Math.min(100, +((fullNum / designNum) * 100).toFixed(1)) : null;
  const wearPct = validWear ? Math.max(0, +(100 - (fullNum / designNum) * 100).toFixed(1)) : null;

  const handleSetStatus = (status: TestStatus) => {
    const metrics: Record<string, string | number> = {};
    if (levelPct !== null) {
      metrics['Charge Level'] = `${levelPct}%`;
      metrics['Power State'] = charging ? 'Charging (AC)' : 'Discharging';
    }
    if (healthPct !== null) {
      metrics['Calculated Health'] = `${healthPct}%`;
      metrics['Wear Level'] = `${wearPct}%`;
    }
    if (cycleCount) {
      metrics['Cycle Count'] = cycleCount;
    }

    onUpdate({
      status,
      summary:
        healthPct !== null
          ? `Health ${healthPct}% (Wear ${wearPct}%)${levelPct !== null ? ` · Charge ${levelPct}%` : ''}`
          : levelPct !== null
            ? `Charge ${levelPct}% · ${charging ? 'AC Charging' : 'Discharging'}`
            : 'Manual battery check logged',
      metrics,
      testedAt: new Date().toISOString(),
    });
  };

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="Battery Health Monitor"
        description="Monitor live browser battery telemetry and calculate exact cell wear percentage using Design vs. Full Charge capacity from OS reports."
        status={result.status}
        onSetStatus={handleSetStatus}
        onReset={() => {
          setDesignCap('');
          setFullCap('');
          setCycleCount('');
          onUpdate({ status: 'untested', summary: 'Not tested yet', metrics: {}, testedAt: null });
        }}
      />

      {supported === false && (
        <div className="p-4 rounded-lg border border-amber-500/40 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
          The browser Battery Status API is not exposed in this browser (Safari and Firefox disable it for privacy). Use the OS capacity wear calculator below with values from{' '}
          <code className="font-mono">powercfg /batteryreport</code> (Windows) or System Information → Power (macOS).
        </div>
      )}

      {/* Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 dark:bg-[#222B3A] border border-slate-200 dark:border-[#222B3A] rounded-lg overflow-hidden">
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell
            label="Current Charge"
            value={levelPct ?? '—'}
            unit={levelPct !== null ? '%' : undefined}
            tone={
              levelPct === null
                ? 'default'
                : levelPct <= 20
                  ? 'fail'
                  : levelPct <= 40
                    ? 'warning'
                    : 'pass'
            }
          />
        </div>
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell
            label="Power Source"
            value={supported ? (charging ? 'AC Power' : 'Battery') : 'Unavailable'}
            tone="accent"
          />
        </div>
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell
            label={charging ? 'Time to Full' : 'Est. Remaining'}
            value={
              supported
                ? charging
                  ? levelPct === 100
                    ? 'Full'
                    : formatDuration(chargingTime)
                  : formatDuration(dischargingTime)
                : '—'
            }
          />
        </div>
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell
            label="Calculated Health"
            value={healthPct ?? '—'}
            unit={healthPct !== null ? '%' : undefined}
            sublabel={wearPct !== null ? `${wearPct}% wear level` : 'Enter mWh below'}
            tone={
              healthPct === null
                ? 'default'
                : healthPct >= 80
                  ? 'pass'
                  : healthPct >= 65
                    ? 'warning'
                    : 'fail'
            }
          />
        </div>
      </div>

      {/* Live Charge Bar */}
      {levelPct !== null && (
        <div className="rounded-lg border border-slate-200 dark:border-[#222B3A] bg-white dark:bg-[#11161F] p-5 space-y-2">
          <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Battery Charge Level</span>
            <span className="font-mono tabular-nums">
              {levelPct}% · {charging ? 'Charging' : 'Discharging'}
            </span>
          </div>
          <div className="h-3.5 rounded bg-slate-200 dark:bg-[#0D1117] overflow-hidden border border-slate-300/50 dark:border-[#222B3A]">
            <div
              className={`h-full transition-[width] duration-300 ${
                levelPct <= 20 ? 'bg-rose-500' : charging ? 'bg-emerald-500' : 'bg-cyan-500'
              }`}
              style={{ width: `${levelPct}%` }}
            />
          </div>
        </div>
      )}

      {/* Chart + Wear Level Calculator */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section className="xl:col-span-7 rounded-lg border border-slate-200 dark:border-[#222B3A] bg-white dark:bg-[#11161F] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Live Charge History (%)
          </h2>
          <div className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={history}>
                <CartesianGrid strokeDasharray="3 3" stroke="#222B3A" opacity={0.4} />
                <XAxis
                  dataKey="time"
                  tick={{ fontSize: 10, fill: '#94A3B8', fontFamily: 'IBM Plex Mono' }}
                />
                <YAxis
                  domain={[0, 100]}
                  width={38}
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
                  dataKey="pct"
                  stroke="#34D399"
                  fill="#34D399"
                  fillOpacity={0.15}
                  strokeWidth={2}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-[#1E2633]">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
              Power Event Log
            </div>
            {events.length === 0 ? (
              <p className="text-xs text-slate-500">Plug or unplug the charger to verify AC detection.</p>
            ) : (
              <ul className="space-y-1 font-mono text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                {events.map((ev, i) => (
                  <li key={i}>{ev}</li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="xl:col-span-5 rounded-lg border border-slate-200 dark:border-[#222B3A] bg-white dark:bg-[#11161F] p-5 space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              OS Capacity Wear Calculator
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Enter exact values from <code className="font-mono">powercfg /batteryreport</code> (Windows) or <code className="font-mono">upower</code> (Linux) to calculate wear level accurately for the PDF report.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="design-cap" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Design Capacity (mWh / mAh)
              </label>
              <input
                id="design-cap"
                type="number"
                value={designCap}
                onChange={(e) => setDesignCap(e.target.value)}
                placeholder="e.g. 56000"
                className="w-full rounded-md border border-slate-200 dark:border-[#2A3547] bg-slate-50 dark:bg-[#0D1117] px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500"
              />
            </div>
            <div>
              <label htmlFor="full-cap" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Full Charge Capacity
              </label>
              <input
                id="full-cap"
                type="number"
                value={fullCap}
                onChange={(e) => setFullCap(e.target.value)}
                placeholder="e.g. 46200"
                className="w-full rounded-md border border-slate-200 dark:border-[#2A3547] bg-slate-50 dark:bg-[#0D1117] px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500"
              />
            </div>
          </div>

          <div>
            <label htmlFor="cycle-count" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Cycle Count (optional)
            </label>
            <input
              id="cycle-count"
              type="number"
              value={cycleCount}
              onChange={(e) => setCycleCount(e.target.value)}
              placeholder="e.g. 240"
              className="w-full rounded-md border border-slate-200 dark:border-[#2A3547] bg-slate-50 dark:bg-[#0D1117] px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500"
            />
          </div>

          {healthPct !== null && (
            <div className="p-3.5 rounded-md border border-slate-200 dark:border-[#222B3A] bg-slate-50 dark:bg-[#0D1117] text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-500">Retained Capacity</span>
                <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {healthPct}%
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Calculated Wear</span>
                <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  {wearPct}%
                </span>
              </div>
              <div className="pt-1 text-slate-600 dark:text-slate-400">
                {healthPct >= 80
                  ? 'Healthy — suitable for regular daily portable use.'
                  : healthPct >= 65
                    ? 'Moderate wear — monitor runtime and consider replacement soon.'
                    : 'Degraded — battery replacement recommended.'}
              </div>
            </div>
          )}

          <div>
            <label htmlFor="bat-notes" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Technician Notes
            </label>
            <textarea
              id="bat-notes"
              value={result.notes}
              onChange={(e) => onUpdate({ notes: e.target.value })}
              rows={3}
              placeholder="Note swelling, sudden shutoffs, loose DC jack, or charger wattage..."
              className="w-full rounded-md border border-slate-200 dark:border-[#2A3547] bg-slate-50 dark:bg-[#0D1117] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500"
            />
          </div>
        </section>
      </div>
    </div>
  );
}
