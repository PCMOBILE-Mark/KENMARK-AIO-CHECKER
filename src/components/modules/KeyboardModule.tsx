import { useCallback, useEffect, useRef, useState } from 'react';
import type { ModuleResult, TestStatus } from '../../types/diagnostics';
import { ModuleHeader } from '../shared/ModuleHeader';
import { MetricCell } from '../shared/MetricCell';

interface KeyDef {
  code: string;
  label: string;
  width?: number; // flex weight unit (1 = standard key)
}

const MAIN_ROWS: KeyDef[][] = [
  [
    { code: 'Escape', label: 'Esc', width: 1 },
    { code: 'F1', label: 'F1' },
    { code: 'F2', label: 'F2' },
    { code: 'F3', label: 'F3' },
    { code: 'F4', label: 'F4' },
    { code: 'F5', label: 'F5' },
    { code: 'F6', label: 'F6' },
    { code: 'F7', label: 'F7' },
    { code: 'F8', label: 'F8' },
    { code: 'F9', label: 'F9' },
    { code: 'F10', label: 'F10' },
    { code: 'F11', label: 'F11' },
    { code: 'F12', label: 'F12' },
    { code: 'Delete', label: 'Del', width: 1.2 },
  ],
  [
    { code: 'Backquote', label: '`' },
    { code: 'Digit1', label: '1' },
    { code: 'Digit2', label: '2' },
    { code: 'Digit3', label: '3' },
    { code: 'Digit4', label: '4' },
    { code: 'Digit5', label: '5' },
    { code: 'Digit6', label: '6' },
    { code: 'Digit7', label: '7' },
    { code: 'Digit8', label: '8' },
    { code: 'Digit9', label: '9' },
    { code: 'Digit0', label: '0' },
    { code: 'Minus', label: '-' },
    { code: 'Equal', label: '=' },
    { code: 'Backspace', label: 'Backspace', width: 2 },
  ],
  [
    { code: 'Tab', label: 'Tab', width: 1.5 },
    { code: 'KeyQ', label: 'Q' },
    { code: 'KeyW', label: 'W' },
    { code: 'KeyE', label: 'E' },
    { code: 'KeyR', label: 'R' },
    { code: 'KeyT', label: 'T' },
    { code: 'KeyY', label: 'Y' },
    { code: 'KeyU', label: 'U' },
    { code: 'KeyI', label: 'I' },
    { code: 'KeyO', label: 'O' },
    { code: 'KeyP', label: 'P' },
    { code: 'BracketLeft', label: '[' },
    { code: 'BracketRight', label: ']' },
    { code: 'Backslash', label: '\\', width: 1.5 },
  ],
  [
    { code: 'CapsLock', label: 'Caps', width: 1.8 },
    { code: 'KeyA', label: 'A' },
    { code: 'KeyS', label: 'S' },
    { code: 'KeyD', label: 'D' },
    { code: 'KeyF', label: 'F' },
    { code: 'KeyG', label: 'G' },
    { code: 'KeyH', label: 'H' },
    { code: 'KeyJ', label: 'J' },
    { code: 'KeyK', label: 'K' },
    { code: 'KeyL', label: 'L' },
    { code: 'Semicolon', label: ';' },
    { code: 'Quote', label: "'" },
    { code: 'Enter', label: 'Enter', width: 2.2 },
  ],
  [
    { code: 'ShiftLeft', label: 'Shift', width: 2.3 },
    { code: 'KeyZ', label: 'Z' },
    { code: 'KeyX', label: 'X' },
    { code: 'KeyC', label: 'C' },
    { code: 'KeyV', label: 'V' },
    { code: 'KeyB', label: 'B' },
    { code: 'KeyN', label: 'N' },
    { code: 'KeyM', label: 'M' },
    { code: 'Comma', label: ',' },
    { code: 'Period', label: '.' },
    { code: 'Slash', label: '/' },
    { code: 'ShiftRight', label: 'Shift', width: 2.7 },
  ],
  [
    { code: 'ControlLeft', label: 'Ctrl', width: 1.3 },
    { code: 'MetaLeft', label: 'Win/Cmd', width: 1.3 },
    { code: 'AltLeft', label: 'Alt', width: 1.3 },
    { code: 'Space', label: 'Space', width: 6.2 },
    { code: 'AltRight', label: 'Alt', width: 1.3 },
    { code: 'MetaRight', label: 'Cmd', width: 1.2 },
    { code: 'ContextMenu', label: 'Menu', width: 1.2 },
    { code: 'ControlRight', label: 'Ctrl', width: 1.3 },
  ],
];

const NAV_CLUSTER: KeyDef[][] = [
  [
    { code: 'Home', label: 'Home' },
    { code: 'End', label: 'End' },
    { code: 'PageUp', label: 'PgUp' },
    { code: 'PageDown', label: 'PgDn' },
  ],
  [
    { code: 'ArrowUp', label: '↑' },
    { code: 'ArrowLeft', label: '←' },
    { code: 'ArrowDown', label: '↓' },
    { code: 'ArrowRight', label: '→' },
  ],
];

const NUMPAD_ROWS: KeyDef[][] = [
  [
    { code: 'NumLock', label: 'Num' },
    { code: 'NumpadDivide', label: '/' },
    { code: 'NumpadMultiply', label: '*' },
    { code: 'NumpadSubtract', label: '-' },
  ],
  [
    { code: 'Numpad7', label: '7' },
    { code: 'Numpad8', label: '8' },
    { code: 'Numpad9', label: '9' },
    { code: 'NumpadAdd', label: '+' },
  ],
  [
    { code: 'Numpad4', label: '4' },
    { code: 'Numpad5', label: '5' },
    { code: 'Numpad6', label: '6' },
    { code: 'NumpadEnter', label: 'Ent' },
  ],
  [
    { code: 'Numpad1', label: '1' },
    { code: 'Numpad2', label: '2' },
    { code: 'Numpad3', label: '3' },
    { code: 'NumpadDecimal', label: '.' },
  ],
  [{ code: 'Numpad0', label: '0', width: 4 }],
];

interface KeyEventLog {
  id: number;
  code: string;
  key: string;
  location: number;
  repeat: boolean;
  deltaMs: number | null;
  chatter: boolean;
}

interface KeyboardModuleProps {
  result: ModuleResult;
  onUpdate: (patch: Partial<ModuleResult>) => void;
}

export function KeyboardModule({ result, onUpdate }: KeyboardModuleProps) {
  const [pressedCodes, setPressedCodes] = useState<Set<string>>(new Set());
  const [testedCodes, setTestedCodes] = useState<Set<string>>(new Set());
  const [chatterCodes, setChatterCodes] = useState<Set<string>>(new Set());
  const [maxRollover, setMaxRollover] = useState(0);
  const [totalPresses, setTotalPresses] = useState(0);
  const [showNumpad, setShowNumpad] = useState(false);
  const [captureKeys, setCaptureKeys] = useState(true);
  const [logs, setLogs] = useState<KeyEventLog[]>([]);

  const lastUpTimeRef = useRef<Map<string, number>>(new Map());
  const seqRef = useRef(1);
  const totalKeysVisible =
    MAIN_ROWS.flat().length + NAV_CLUSTER.flat().length + (showNumpad ? NUMPAD_ROWS.flat().length : 0);

  const resetTest = useCallback(() => {
    setPressedCodes(new Set());
    setTestedCodes(new Set());
    setChatterCodes(new Set());
    setMaxRollover(0);
    setTotalPresses(0);
    setLogs([]);
    lastUpTimeRef.current.clear();
    onUpdate({
      status: 'untested',
      summary: 'Not tested yet',
      metrics: {},
      testedAt: null,
    });
  }, [onUpdate]);

  useEffect(() => {
    if (!captureKeys) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      e.preventDefault();
      const now = performance.now();
      const lastUp = lastUpTimeRef.current.get(e.code);
      const deltaMs = !e.repeat && lastUp !== undefined ? Math.round(now - lastUp) : null;
      const isChatter = deltaMs !== null && deltaMs < 45;

      setPressedCodes((prev) => {
        const next = new Set(prev);
        next.add(e.code);
        setMaxRollover((m) => Math.max(m, next.size));
        return next;
      });

      setTestedCodes((prev) => {
        const next = new Set(prev);
        next.add(e.code);
        return next;
      });

      if (isChatter) {
        setChatterCodes((prev) => {
          const next = new Set(prev);
          next.add(e.code);
          return next;
        });
      }

      if (!e.repeat) {
        setTotalPresses((c) => c + 1);
      }

      setLogs((prev) => [
        {
          id: seqRef.current++,
          code: e.code,
          key: e.key === ' ' ? 'Space' : e.key,
          location: e.location,
          repeat: e.repeat,
          deltaMs,
          chatter: isChatter,
        },
        ...prev.slice(0, 14),
      ]);
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      lastUpTimeRef.current.set(e.code, performance.now());
      setPressedCodes((prev) => {
        const next = new Set(prev);
        next.delete(e.code);
        return next;
      });
    };

    const handleBlur = () => setPressedCodes(new Set());

    window.addEventListener('keydown', handleKeyDown, { passive: false });
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [captureKeys]);

  const handleSetStatus = (status: TestStatus) => {
    onUpdate({
      status,
      summary: `${testedCodes.size} unique keys tested · Max rollover ${maxRollover} · ${chatterCodes.size} chatter alert(s)`,
      metrics: {
        'Keys Tested': testedCodes.size,
        'Max Rollover': `${maxRollover} keys`,
        'Total Presses': totalPresses,
        'Chatter Alerts': chatterCodes.size,
      },
      testedAt: new Date().toISOString(),
    });
  };

  const renderKey = (k: KeyDef) => {
    const isPressed = pressedCodes.has(k.code);
    const isTested = testedCodes.has(k.code);
    const isChatter = chatterCodes.has(k.code);

    let keyStyle =
      'bg-slate-50 dark:bg-[#141A24] border-slate-200 dark:border-[#263042] text-slate-700 dark:text-slate-300';
    if (isPressed) {
      keyStyle = 'bg-cyan-500 border-cyan-400 text-slate-950 font-semibold scale-[0.97]';
    } else if (isChatter) {
      keyStyle =
        'bg-rose-500/20 border-rose-500/70 text-rose-700 dark:text-rose-300 font-medium';
    } else if (isTested) {
      keyStyle =
        'bg-emerald-500/15 border-emerald-500/50 text-emerald-700 dark:text-emerald-300';
    }

    return (
      <div
        key={k.code}
        style={{ flex: k.width ?? 1 }}
        title={k.code}
        className={`h-10 sm:h-11 min-w-[26px] px-1 rounded border flex items-center justify-center font-mono text-[11px] select-none transition-all duration-75 ${keyStyle}`}
      >
        <span className="truncate">{k.label}</span>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="Keyboard Checker"
        description="Press every physical key to verify switch registration, simultaneous key rollover, and sub-45 ms bounce/chatter defects."
        status={result.status}
        onSetStatus={handleSetStatus}
        onReset={resetTest}
        extraActions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowNumpad((v) => !v)}
              className={`px-3 py-2 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                showNumpad
                  ? 'border-cyan-500/60 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300'
                  : 'border-slate-200 dark:border-[#2A3547] bg-white dark:bg-[#141A24] text-slate-600 dark:text-slate-300'
              }`}
            >
              {showNumpad ? 'Hide Numpad' : 'Show Numpad'}
            </button>
            <button
              type="button"
              onClick={() => setCaptureKeys((v) => !v)}
              className={`px-3 py-2 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                captureKeys
                  ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-slate-200 dark:border-[#2A3547] bg-white dark:bg-[#141A24] text-slate-600 dark:text-slate-300'
              }`}
            >
              {captureKeys ? 'Capture Active' : 'Capture Paused'}
            </button>
          </div>
        }
      />

      {/* Metrics bar */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 dark:bg-[#222B3A] border border-slate-200 dark:border-[#222B3A] rounded-lg overflow-hidden">
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell
            label="Unique Keys Tested"
            value={testedCodes.size}
            unit={`/ ${totalKeysVisible}`}
            tone="accent"
          />
        </div>
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell
            label="Currently Held"
            value={pressedCodes.size}
            unit="keys"
            sublabel={`Max rollover: ${maxRollover} keys`}
          />
        </div>
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell label="Total Key Presses" value={totalPresses} />
        </div>
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell
            label="Chatter Alerts (<45 ms)"
            value={chatterCodes.size}
            tone={chatterCodes.size > 0 ? 'fail' : 'pass'}
            sublabel={chatterCodes.size > 0 ? 'Check highlighted red keys' : 'No bounce detected'}
          />
        </div>
      </div>

      {/* Keyboard Matrix */}
      <div className="rounded-lg border border-slate-200 dark:border-[#222B3A] bg-white dark:bg-[#11161F] p-4 sm:p-5 overflow-x-auto">
        <div className={`flex gap-4 ${showNumpad ? 'min-w-[960px]' : 'min-w-[720px]'}`}>
          <div className="flex-1 space-y-1.5">
            {MAIN_ROWS.map((row, idx) => (
              <div key={idx} className="flex gap-1.5">
                {row.map(renderKey)}
              </div>
            ))}
          </div>

          {showNumpad && (
            <div className="w-52 shrink-0 space-y-1.5">
              {NUMPAD_ROWS.map((row, idx) => (
                <div key={idx} className="flex gap-1.5">
                  {row.map(renderKey)}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Navigation & Arrow strip */}
        <div className="mt-3 pt-3 border-t border-slate-100 dark:border-[#1E2633] flex flex-wrap gap-3 min-w-[600px]">
          {NAV_CLUSTER.map((group, idx) => (
            <div key={idx} className="flex gap-1.5 w-56">
              {group.map(renderKey)}
            </div>
          ))}
          <div className="ml-auto flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
            <span>Blue: Active</span>
            <span>·</span>
            <span>Green: Verified</span>
            <span>·</span>
            <span>Red: Chatter Alert</span>
          </div>
        </div>
      </div>

      {/* Event inspector + technician notes */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-8 rounded-lg border border-slate-200 dark:border-[#222B3A] bg-white dark:bg-[#11161F] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-[#222B3A] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Recent Key Event Log
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Last {logs.length} events
            </span>
          </div>
          {logs.length === 0 ? (
            <div className="p-5 text-xs text-slate-500 dark:text-slate-400">
              Press any key on your keyboard to inspect event codes, key labels, and inter-press latency.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left font-mono">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-[#1E2633] text-slate-500 dark:text-slate-400">
                    <th className="py-2 px-4">Code</th>
                    <th className="py-2 px-4">Key</th>
                    <th className="py-2 px-4">Repeat</th>
                    <th className="py-2 px-4 text-right">Re-press ms</th>
                    <th className="py-2 px-4">Check</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#1C2432] tabular-nums">
                  {logs.map((entry) => (
                    <tr key={entry.id}>
                      <td className="py-2 px-4 text-slate-900 dark:text-slate-100">{entry.code}</td>
                      <td className="py-2 px-4 text-slate-600 dark:text-slate-300">{entry.key}</td>
                      <td className="py-2 px-4 text-slate-500">{entry.repeat ? 'Yes' : 'No'}</td>
                      <td className="py-2 px-4 text-right text-slate-600 dark:text-slate-300">
                        {entry.deltaMs !== null ? `${entry.deltaMs} ms` : '—'}
                      </td>
                      <td className="py-2 px-4">
                        {entry.chatter ? (
                          <span className="text-rose-600 dark:text-rose-400 font-medium">
                            Chatter
                          </span>
                        ) : (
                          <span className="text-emerald-600 dark:text-emerald-400">OK</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="lg:col-span-4 rounded-lg border border-slate-200 dark:border-[#222B3A] bg-white dark:bg-[#11161F] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Technician Notes
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            Note that OS-reserved combinations such as Ctrl+Alt+Del, Fn hardware toggles, or Power buttons cannot be intercepted by browsers and should be checked directly.
          </p>
          <textarea
            value={result.notes}
            onChange={(e) => onUpdate({ notes: e.target.value })}
            rows={4}
            placeholder="Record stuck, sticky, double-typing, or missing keys..."
            className="w-full rounded-md border border-slate-200 dark:border-[#2A3547] bg-slate-50 dark:bg-[#0D1117] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500"
          />
        </section>
      </div>
    </div>
  );
}
