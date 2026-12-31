import { useRef, useState } from 'react';
import { Play, Square } from 'lucide-react';
import type { ModuleResult, SystemSpecs, TestStatus } from '../../types/diagnostics';
import { ModuleHeader } from '../shared/ModuleHeader';
import { MetricCell } from '../shared/MetricCell';

interface RamDiagModuleProps {
  specs: SystemSpecs | null;
  result: ModuleResult;
  onUpdate: (patch: Partial<ModuleResult>) => void;
}

interface PatternStep {
  name: string;
  status: 'pending' | 'running' | 'pass' | 'fail';
  writeMBs: number | null;
  readMBs: number | null;
  errors: number;
}

const PATTERN_DEFS = [
  { name: 'All Zeros (0x00000000)', fill: () => 0x00000000 },
  { name: 'All Ones (0xFFFFFFFF)', fill: () => 0xffffffff >>> 0 },
  { name: 'Checkerboard (0xAAAAAAAA)', fill: () => 0xaaaaaaaa >>> 0 },
  { name: 'Inverse Checker (0x55555555)', fill: () => 0x55555555 >>> 0 },
  { name: 'Walking Ones (Shift)', fill: (i: number) => (1 << (i & 31)) >>> 0 },
  { name: 'XOR Address Hash', fill: (i: number) => ((i * 2654435761) ^ 0x9e3779b9) >>> 0 },
];

export function RamDiagModule({ specs, result, onUpdate }: RamDiagModuleProps) {
  const [sizeMB, setSizeMB] = useState(128);
  const [running, setRunning] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [totalErrors, setTotalErrors] = useState(0);
  const [avgWriteMBs, setAvgWriteMBs] = useState<number | null>(null);
  const [avgReadMBs, setAvgReadMBs] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [steps, setSteps] = useState<PatternStep[]>(
    PATTERN_DEFS.map((p) => ({ name: p.name, status: 'pending', writeMBs: null, readMBs: null, errors: 0 }))
  );

  const cancelRef = useRef(false);

  const stopTest = () => {
    cancelRef.current = true;
    setRunning(false);
  };

  const runRamTest = async () => {
    cancelRef.current = false;
    setRunning(true);
    setErrorMsg(null);
    setTotalErrors(0);
    setProgressPct(0);
    setAvgWriteMBs(null);
    setAvgReadMBs(null);

    const freshSteps: PatternStep[] = PATTERN_DEFS.map((p) => ({
      name: p.name,
      status: 'pending',
      writeMBs: null,
      readMBs: null,
      errors: 0,
    }));
    setSteps(freshSteps);

    let buffer: ArrayBuffer | null = null;
    try {
      buffer = new ArrayBuffer(sizeMB * 1024 * 1024);
    } catch {
      setErrorMsg(
        `Failed to allocate ${sizeMB} MB contiguous memory in this browser tab. Try a smaller test block.`
      );
      setRunning(false);
      return;
    }

    const view = new Uint32Array(buffer);
    const len = view.length;

    const writeSpeeds: number[] = [];
    const readSpeeds: number[] = [];
    let accumErrors = 0;

    for (let pIdx = 0; pIdx < PATTERN_DEFS.length; pIdx++) {
      if (cancelRef.current) break;
      const pattern = PATTERN_DEFS[pIdx];

      freshSteps[pIdx] = { ...freshSteps[pIdx], status: 'running' };
      setSteps([...freshSteps]);
      await new Promise((r) => setTimeout(r, 20));

      // Write pass
      const wStart = performance.now();
      const isStatic = pIdx < 4;
      if (isStatic) {
        view.fill(pattern.fill(0));
      } else {
        for (let i = 0; i < len; i++) {
          view[i] = pattern.fill(i);
        }
      }
      const wSec = Math.max(0.001, (performance.now() - wStart) / 1000);
      const writeMBs = Math.round(sizeMB / wSec);
      writeSpeeds.push(writeMBs);

      await new Promise((r) => setTimeout(r, 15));
      if (cancelRef.current) break;

      // Read & verify pass
      let errors = 0;
      const rStart = performance.now();
      if (isStatic) {
        const expected = pattern.fill(0);
        for (let i = 0; i < len; i++) {
          if (view[i] !== expected) errors += 1;
        }
      } else {
        for (let i = 0; i < len; i++) {
          if (view[i] !== pattern.fill(i)) errors += 1;
        }
      }
      const rSec = Math.max(0.001, (performance.now() - rStart) / 1000);
      const readMBs = Math.round(sizeMB / rSec);
      readSpeeds.push(readMBs);

      accumErrors += errors;
      setTotalErrors(accumErrors);

      freshSteps[pIdx] = {
        ...freshSteps[pIdx],
        status: errors === 0 ? 'pass' : 'fail',
        writeMBs,
        readMBs,
        errors,
      };
      setSteps([...freshSteps]);
      setProgressPct(Math.round(((pIdx + 1) / PATTERN_DEFS.length) * 100));
      setAvgWriteMBs(Math.round(writeSpeeds.reduce((a, b) => a + b, 0) / writeSpeeds.length));
      setAvgReadMBs(Math.round(readSpeeds.reduce((a, b) => a + b, 0) / readSpeeds.length));
    }

    // Release reference so GC can reclaim promptly
    buffer = null;
    setRunning(false);
  };

  const handleSetStatus = (status: TestStatus) => {
    onUpdate({
      status,
      summary: `${sizeMB} MB block · ${totalErrors} bit-flip error(s) · W ${avgWriteMBs ?? '—'} / R ${avgReadMBs ?? '—'} MB/s`,
      metrics: {
        'Allocated Block': `${sizeMB} MB`,
        'Bit-Flip Errors': totalErrors,
        'Avg Write Speed': avgWriteMBs !== null ? `${avgWriteMBs} MB/s` : 'n/a',
        'Avg Read Speed': avgReadMBs !== null ? `${avgReadMBs} MB/s` : 'n/a',
      },
      testedAt: new Date().toISOString(),
    });
  };

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="RAM Diagnostic"
        description="Allocate a contiguous typed-array block and verify 6 deterministic bit patterns (zeros, ones, checkerboard, walking-1s, XOR hash) to catch bit-flip errors and measure throughput."
        status={result.status}
        onSetStatus={handleSetStatus}
        onReset={() => {
          stopTest();
          setProgressPct(0);
          setTotalErrors(0);
          setAvgWriteMBs(null);
          setAvgReadMBs(null);
          setErrorMsg(null);
          setSteps(PATTERN_DEFS.map((p) => ({ name: p.name, status: 'pending', writeMBs: null, readMBs: null, errors: 0 })));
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
              Stop Test
            </button>
          ) : (
            <button
              type="button"
              onClick={runRamTest}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-cyan-600 hover:bg-cyan-500 text-white transition-colors whitespace-nowrap shrink-0"
            >
              <Play className="w-3.5 h-3.5" />
              Run Pattern Verification
            </button>
          )
        }
      />

      {errorMsg && (
        <div className="p-4 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

      {/* Block size selector */}
      <div className="rounded-lg border border-slate-200 dark:border-[#222B3A] bg-white dark:bg-[#11161F] p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs font-medium text-slate-700 dark:text-slate-200">
            Test Allocation Block Size
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Reported system memory: {specs?.deviceMemoryGB ? `~${specs.deviceMemoryGB} GB` : 'Unavailable'}. For full unmapped physical DIMM testing, pair with MemTest86 on boot media.
          </p>
        </div>

        <div className="inline-flex items-center p-0.5 rounded-md border border-slate-200 dark:border-[#2A3547] bg-slate-100 dark:bg-[#0D1117] shrink-0">
          {[64, 128, 256, 512, 768].map((mb) => (
            <button
              key={mb}
              type="button"
              disabled={running}
              onClick={() => setSizeMB(mb)}
              className={`px-3 py-1.5 text-xs font-mono font-medium rounded transition-colors whitespace-nowrap ${
                sizeMB === mb
                  ? 'bg-white dark:bg-[#1E2736] text-slate-900 dark:text-slate-50 shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              {mb} MB
            </button>
          ))}
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 dark:bg-[#222B3A] border border-slate-200 dark:border-[#222B3A] rounded-lg overflow-hidden">
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell label="Progress" value={progressPct} unit="%" tone="accent" />
        </div>
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell
            label="Bit-Flip Errors"
            value={totalErrors}
            tone={totalErrors > 0 ? 'fail' : 'pass'}
          />
        </div>
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell
            label="Avg Write Speed"
            value={avgWriteMBs ?? '—'}
            unit={avgWriteMBs !== null ? 'MB/s' : undefined}
          />
        </div>
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell
            label="Avg Read Speed"
            value={avgReadMBs ?? '—'}
            unit={avgReadMBs !== null ? 'MB/s' : undefined}
          />
        </div>
      </div>

      {/* Progress Bar */}
      <div className="h-2 rounded-full bg-slate-200 dark:bg-[#1C2432] overflow-hidden">
        <div
          className={`h-full transition-transform duration-200 origin-left ${
            totalErrors > 0 ? 'bg-rose-500' : 'bg-cyan-500'
          }`}
          style={{ transform: `scaleX(${progressPct / 100})` }}
        />
      </div>

      {/* Pattern table + Notes */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section className="xl:col-span-8 rounded-lg border border-slate-200 dark:border-[#222B3A] bg-white dark:bg-[#11161F] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-[#222B3A]">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Memory Pattern Verification Passes
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-[#1E2633] text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-5">Pattern</th>
                  <th className="py-2.5 px-4">Result</th>
                  <th className="py-2.5 px-4 text-right">Write MB/s</th>
                  <th className="py-2.5 px-4 text-right">Read MB/s</th>
                  <th className="py-2.5 px-5 text-right">Errors</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1C2432] font-mono tabular-nums">
                {steps.map((s) => (
                  <tr key={s.name}>
                    <td className="py-2.5 px-5 font-sans text-slate-900 dark:text-slate-100">
                      {s.name}
                    </td>
                    <td className="py-2.5 px-4 font-sans">
                      {s.status === 'pass' ? (
                        <span className="text-emerald-600 dark:text-emerald-400 font-medium">Pass</span>
                      ) : s.status === 'fail' ? (
                        <span className="text-rose-600 dark:text-rose-400 font-medium">Fail</span>
                      ) : s.status === 'running' ? (
                        <span className="text-cyan-600 dark:text-cyan-400 font-medium">Testing...</span>
                      ) : (
                        <span className="text-slate-400">Pending</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right text-slate-600 dark:text-slate-300">
                      {s.writeMBs !== null ? s.writeMBs : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-right text-slate-600 dark:text-slate-300">
                      {s.readMBs !== null ? s.readMBs : '—'}
                    </td>
                    <td
                      className={`py-2.5 px-5 text-right font-semibold ${
                        s.errors > 0 ? 'text-rose-500' : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {s.errors}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="xl:col-span-4 rounded-lg border border-slate-200 dark:border-[#222B3A] bg-white dark:bg-[#11161F] p-5 space-y-2.5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Technician Notes
          </h2>
          <textarea
            value={result.notes}
            onChange={(e) => onUpdate({ notes: e.target.value })}
            rows={7}
            placeholder="Note DIMM slot configuration, XMP/EXPO profile, BSOD history, or MemTest86 boot scan results..."
            className="w-full rounded-md border border-slate-200 dark:border-[#2A3547] bg-slate-50 dark:bg-[#0D1117] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500"
          />
        </section>
      </div>
    </div>
  );
}
