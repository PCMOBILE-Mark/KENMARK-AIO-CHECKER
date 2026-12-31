import { useState } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { Cable, Play, CheckSquare, Square } from 'lucide-react';
import type { ModuleResult, SystemSpecs, TestStatus } from '../../types/diagnostics';
import { ModuleHeader } from '../shared/ModuleHeader';
import { MetricCell } from '../shared/MetricCell';

interface LanPortModuleProps {
  specs: SystemSpecs | null;
  result: ModuleResult;
  onUpdate: (patch: Partial<ModuleResult>) => void;
}

interface PacketPoint {
  seq: number;
  ms: number;
}

export function LanPortModule({ specs, result, onUpdate }: LanPortModuleProps) {
  const [running, setRunning] = useState(false);
  const [packets, setPackets] = useState<PacketPoint[]>([]);
  const [sent, setSent] = useState(0);
  const [lost, setLost] = useState(0);
  const [minMs, setMinMs] = useState<number | null>(null);
  const [maxMs, setMaxMs] = useState<number | null>(null);
  const [avgMs, setAvgMs] = useState<number | null>(null);
  const [jitterMs, setJitterMs] = useState<number | null>(null);
  const [localCandidateFound, setLocalCandidateFound] = useState<string>('Not probed');

  const [rj45Checks, setRj45Checks] = useState({
    latchClick: false,
    linkLedSolid: false,
    activityLedBlink: false,
    gigabitNegotiated: false,
    zeroDisconnectWiggle: false,
  });

  const runStabilityTest = async () => {
    setRunning(true);
    setPackets([]);
    setSent(0);
    setLost(0);
    const total = 20;
    const validTimes: number[] = [];
    let failed = 0;

    for (let i = 1; i <= total; i++) {
      setSent(i);
      const t0 = performance.now();
      try {
        await fetch(`${window.location.origin}/?lan_pkt=${Date.now()}_${i}`, {
          method: 'GET',
          cache: 'no-store',
        });
        const dt = +(performance.now() - t0).toFixed(1);
        validTimes.push(dt);
        setPackets((prev) => [...prev, { seq: i, ms: dt }]);
      } catch {
        failed += 1;
        setLost(failed);
      }

      if (validTimes.length > 0) {
        const sorted = [...validTimes].sort((a, b) => a - b);
        setMinMs(sorted[0]);
        setMaxMs(sorted[sorted.length - 1]);
        setAvgMs(+(validTimes.reduce((a, b) => a + b, 0) / validTimes.length).toFixed(1));
        if (validTimes.length > 1) {
          let jSum = 0;
          for (let j = 1; j < validTimes.length; j++) {
            jSum += Math.abs(validTimes[j] - validTimes[j - 1]);
          }
          setJitterMs(+(jSum / (validTimes.length - 1)).toFixed(1));
        }
      }
      await new Promise((r) => setTimeout(r, 90));
    }
    setRunning(false);
  };

  const probeWebRtcInterface = async () => {
    if (typeof RTCPeerConnection === 'undefined') {
      setLocalCandidateFound('WebRTC unavailable');
      return;
    }
    try {
      const pc = new RTCPeerConnection({ iceServers: [] });
      pc.createDataChannel('lan-probe');
      let foundHost = false;
      pc.onicecandidate = (e) => {
        if (e.candidate?.candidate?.includes('typ host')) {
          foundHost = true;
          const parts = e.candidate.candidate.split(' ');
          const addr = parts[4] || 'Local interface';
          setLocalCandidateFound(`Active host candidate (${addr.endsWith('.local') ? 'mDNS private' : addr})`);
        }
      };
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      setTimeout(() => {
        if (!foundHost) {
          setLocalCandidateFound('No host ICE candidate exposed by browser privacy settings');
        }
        pc.close();
      }, 1500);
    } catch {
      setLocalCandidateFound('Probe blocked by browser');
    }
  };

  const lossPct = sent > 0 ? +((lost / sent) * 100).toFixed(1) : 0;

  const handleSetStatus = (status: TestStatus) => {
    const checkedCount = Object.values(rj45Checks).filter(Boolean).length;
    onUpdate({
      status,
      summary: `${sent > 0 ? `${lossPct}% loss · Avg ${avgMs ?? '—'} ms · Jitter ${jitterMs ?? '—'} ms` : 'Probe not run'} · ${checkedCount}/5 RJ45 checks`,
      metrics: {
        'Packet Loss': `${lossPct}%`,
        'Avg / Max Latency': avgMs !== null ? `${avgMs} / ${maxMs} ms` : 'n/a',
        'Jitter': jitterMs !== null ? `${jitterMs} ms` : 'n/a',
        'RJ45 Checklist': `${checkedCount}/5`,
      },
      testedAt: new Date().toISOString(),
    });
  };

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="LAN Port & Ethernet Tester"
        description="Stress-test wired Ethernet link stability with 20 sequential latency probes, jitter calculation, WebRTC host interface check, and physical RJ45 verification."
        status={result.status}
        onSetStatus={handleSetStatus}
        onReset={() => {
          setPackets([]);
          setSent(0);
          setLost(0);
          setMinMs(null);
          setMaxMs(null);
          setAvgMs(null);
          setJitterMs(null);
          onUpdate({ status: 'untested', summary: 'Not tested yet', metrics: {}, testedAt: null });
        }}
        extraActions={
          <button
            type="button"
            onClick={runStabilityTest}
            disabled={running}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-cyan-600 hover:bg-cyan-500 text-white disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5" />
            {running ? `Sending ${sent}/20...` : 'Run 20-Packet Test'}
          </button>
        }
      />

      <div className="p-4 rounded-lg border border-slate-200 dark:border-[#222B3A] bg-white dark:bg-[#11161F] text-xs text-slate-600 dark:text-slate-400 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Cable className="w-4 h-4 text-cyan-500 shrink-0" />
          <span>
            Detected connection type: <strong className="font-mono text-slate-900 dark:text-slate-100">{specs?.connectionType || 'unknown'}</strong> · Turn off Wi-Fi before testing so traffic flows exclusively through the RJ45 LAN port.
          </span>
        </div>
        <button
          type="button"
          onClick={probeWebRtcInterface}
          className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-[#2A3547] bg-slate-50 dark:bg-[#161D29] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E2736] whitespace-nowrap"
        >
          Probe Host Interface
        </button>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 dark:bg-[#222B3A] border border-slate-200 dark:border-[#222B3A] rounded-lg overflow-hidden">
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell
            label="Packet Loss"
            value={sent > 0 ? lossPct : '—'}
            unit={sent > 0 ? '%' : undefined}
            sublabel={`${sent - lost}/${sent} responses`}
            tone={sent === 0 ? 'default' : lossPct === 0 ? 'pass' : 'fail'}
          />
        </div>
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell
            label="Average Latency"
            value={avgMs ?? '—'}
            unit={avgMs !== null ? 'ms' : undefined}
            tone="accent"
          />
        </div>
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell
            label="Min / Max RTT"
            value={minMs !== null ? `${minMs} / ${maxMs}` : '—'}
            unit={minMs !== null ? 'ms' : undefined}
          />
        </div>
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell
            label="Jitter"
            value={jitterMs ?? '—'}
            unit={jitterMs !== null ? 'ms' : undefined}
            tone={jitterMs === null ? 'default' : jitterMs < 15 ? 'pass' : 'warning'}
          />
        </div>
      </div>

      {/* Chart + RJ45 Physical Inspection */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section className="xl:col-span-7 rounded-lg border border-slate-200 dark:border-[#222B3A] bg-white dark:bg-[#11161F] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Wired Latency Stability (ms)
            </h2>
            <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
              Host: {localCandidateFound}
            </span>
          </div>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={packets}>
                <CartesianGrid strokeDasharray="3 3" stroke="#222B3A" opacity={0.4} />
                <XAxis
                  dataKey="seq"
                  tick={{ fontSize: 11, fill: '#94A3B8', fontFamily: 'IBM Plex Mono' }}
                />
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
                <Line
                  type="monotone"
                  dataKey="ms"
                  stroke="#22D3EE"
                  strokeWidth={2}
                  dot={{ r: 3, fill: '#22D3EE' }}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="xl:col-span-5 rounded-lg border border-slate-200 dark:border-[#222B3A] bg-white dark:bg-[#11161F] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Physical RJ45 Port Inspection
          </h2>
          <div className="space-y-1.5">
            {(
              [
                ['latchClick', 'RJ45 plug clicks securely into latch'],
                ['linkLedSolid', 'Solid green/amber link LED illuminates'],
                ['activityLedBlink', 'Activity LED flashes during packet test'],
                ['gigabitNegotiated', 'OS reports 1000 Mbps (Gigabit) link speed'],
                ['zeroDisconnectWiggle', 'No link drop on gentle cable wiggle test'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setRj45Checks((prev) => ({ ...prev, [k]: !prev[k] }))}
                className="w-full flex items-center gap-2.5 text-left py-1.5 text-xs text-slate-700 dark:text-slate-300"
              >
                {rj45Checks[k] ? (
                  <CheckSquare className="w-4 h-4 text-emerald-500 shrink-0" />
                ) : (
                  <Square className="w-4 h-4 text-slate-400 shrink-0" />
                )}
                <span>{label}</span>
              </button>
            ))}
          </div>

          <textarea
            value={result.notes}
            onChange={(e) => onUpdate({ notes: e.target.value })}
            rows={3}
            placeholder="Record bent pins, loose jack, 100 Mbps fallback, or cable fault..."
            className="w-full rounded-md border border-slate-200 dark:border-[#2A3547] bg-slate-50 dark:bg-[#0D1117] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500"
          />
        </section>
      </div>
    </div>
  );
}
