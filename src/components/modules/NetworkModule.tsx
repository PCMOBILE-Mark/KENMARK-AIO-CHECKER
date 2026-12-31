import { useEffect, useState } from 'react';
import { Wifi, Bluetooth, Activity, CheckSquare, Square } from 'lucide-react';
import type { ModuleResult, SystemSpecs, TestStatus } from '../../types/diagnostics';
import { ModuleHeader } from '../shared/ModuleHeader';
import { MetricCell } from '../shared/MetricCell';

interface NetworkModuleProps {
  specs: SystemSpecs | null;
  result: ModuleResult;
  onUpdate: (patch: Partial<ModuleResult>) => void;
}

interface BtDeviceItem {
  id: string;
  name: string;
}

interface BluetoothNavigator {
  bluetooth?: {
    requestDevice: (options: { acceptAllDevices: boolean }) => Promise<{ id?: string; name?: string }>;
    getAvailability?: () => Promise<boolean>;
  };
}

export function NetworkModule({ specs, result, onUpdate }: NetworkModuleProps) {
  const [online, setOnline] = useState(navigator.onLine);
  const [probing, setProbing] = useState(false);
  const [latencyAvg, setLatencyAvg] = useState<number | null>(null);
  const [jitterMs, setJitterMs] = useState<number | null>(null);
  const [samples, setSamples] = useState<number[]>([]);
  const [probeError, setProbeError] = useState<string | null>(null);

  const [btSupported, setBtSupported] = useState(false);
  const [btAvailable, setBtAvailable] = useState<boolean | null>(null);
  const [btScanning, setBtScanning] = useState(false);
  const [btMessage, setBtMessage] = useState<string | null>(null);
  const [btDevices, setBtDevices] = useState<BtDeviceItem[]>([]);

  const [checks, setChecks] = useState({
    wifiVisible: false,
    band5Ghz: false,
    btToggle: false,
    btAudioPair: false,
  });

  useEffect(() => {
    const syncOnline = () => setOnline(navigator.onLine);
    window.addEventListener('online', syncOnline);
    window.addEventListener('offline', syncOnline);

    const nav = navigator as Navigator & BluetoothNavigator;
    const hasBt = Boolean(nav.bluetooth);
    setBtSupported(hasBt);
    if (hasBt && typeof nav.bluetooth?.getAvailability === 'function') {
      nav.bluetooth
        .getAvailability()
        .then((avail) => setBtAvailable(avail))
        .catch(() => setBtAvailable(null));
    }

    return () => {
      window.removeEventListener('online', syncOnline);
      window.removeEventListener('offline', syncOnline);
    };
  }, []);

  const runLatencyProbe = async () => {
    setProbing(true);
    setProbeError(null);
    const times: number[] = [];
    const target = `${window.location.origin}/?km_probe=${Date.now()}`;

    for (let i = 0; i < 8; i++) {
      const start = performance.now();
      try {
        await fetch(`${target}_${i}`, { method: 'GET', cache: 'no-store' });
        const elapsed = performance.now() - start;
        times.push(+elapsed.toFixed(1));
      } catch {
        setProbeError('Probe request blocked or device is offline.');
        break;
      }
      await new Promise((r) => setTimeout(r, 80));
    }

    if (times.length > 0) {
      setSamples(times);
      const avg = times.reduce((a, b) => a + b, 0) / times.length;
      let jitterSum = 0;
      for (let i = 1; i < times.length; i++) {
        jitterSum += Math.abs(times[i] - times[i - 1]);
      }
      setLatencyAvg(+avg.toFixed(1));
      setJitterMs(times.length > 1 ? +(jitterSum / (times.length - 1)).toFixed(1) : 0);
    }
    setProbing(false);
  };

  const scanBluetooth = async () => {
    const nav = navigator as Navigator & BluetoothNavigator;
    if (!nav.bluetooth) {
      setBtMessage('Web Bluetooth API is not supported in this browser.');
      return;
    }
    setBtScanning(true);
    setBtMessage(null);
    try {
      const device = await nav.bluetooth.requestDevice({ acceptAllDevices: true });
      const item: BtDeviceItem = {
        id: device.id || String(Date.now()),
        name: device.name || 'Unnamed Bluetooth Device',
      };
      setBtDevices((prev) =>
        prev.some((d) => d.id === item.id) ? prev : [item, ...prev]
      );
      setBtMessage(`Paired/discovered: ${item.name}`);
    } catch (err) {
      setBtMessage(
        err instanceof Error
          ? err.name === 'NotFoundError'
            ? 'Bluetooth chooser closed without selecting a device.'
            : `Bluetooth scan error: ${err.message}`
          : 'Bluetooth adapter unavailable or permission denied.'
      );
    } finally {
      setBtScanning(false);
    }
  };

  const toggleCheck = (key: keyof typeof checks) => {
    setChecks((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSetStatus = (status: TestStatus) => {
    onUpdate({
      status,
      summary: `${online ? 'Online' : 'Offline'} · ${specs?.effectiveType ?? 'unknown'}${
        latencyAvg !== null ? ` · Avg RTT ${latencyAvg} ms` : ''
      } · BT devices: ${btDevices.length}`,
      metrics: {
        'Connection State': online ? 'Online' : 'Offline',
        'Network Profile': specs?.effectiveType ?? 'n/a',
        'Measured Latency': latencyAvg !== null ? `${latencyAvg} ms` : 'n/a',
        'Jitter': jitterMs !== null ? `${jitterMs} ms` : 'n/a',
        'BT Discovered': btDevices.length,
      },
      testedAt: new Date().toISOString(),
    });
  };

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="WiFi & Bluetooth Checker"
        description="Inspect wireless network profile, run live HTTP latency/jitter probes, and test your Bluetooth radio using the Web Bluetooth device scanner."
        status={result.status}
        onSetStatus={handleSetStatus}
        onReset={() => {
          setSamples([]);
          setLatencyAvg(null);
          setJitterMs(null);
          setBtDevices([]);
          setBtMessage(null);
          onUpdate({ status: 'untested', summary: 'Not tested yet', metrics: {}, testedAt: null });
        }}
      />

      {/* Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 dark:bg-[#222B3A] border border-slate-200 dark:border-[#222B3A] rounded-lg overflow-hidden">
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell
            label="Link Status"
            value={online ? 'Online' : 'Offline'}
            tone={online ? 'pass' : 'fail'}
            sublabel={`Type: ${specs?.connectionType || 'unknown'}`}
          />
        </div>
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell
            label="Estimated Downlink"
            value={specs?.downlinkMbps ?? '—'}
            unit={specs?.downlinkMbps !== null && specs?.downlinkMbps !== undefined ? 'Mbps' : undefined}
            sublabel={`Profile: ${specs?.effectiveType || 'n/a'}`}
          />
        </div>
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell
            label="Probe Avg Latency"
            value={latencyAvg ?? '—'}
            unit={latencyAvg !== null ? 'ms' : undefined}
            sublabel={jitterMs !== null ? `Jitter: ±${jitterMs} ms` : 'Run probe below'}
            tone="accent"
          />
        </div>
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell
            label="Bluetooth Radio"
            value={
              !btSupported
                ? 'API Restricted'
                : btAvailable === true
                  ? 'Available'
                  : btAvailable === false
                    ? 'No Adapter'
                    : 'Ready'
            }
            tone={btSupported && btAvailable !== false ? 'pass' : 'warning'}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* WiFi Probe Panel */}
        <section className="rounded-lg border border-slate-200 dark:border-[#222B3A] bg-white dark:bg-[#11161F] p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Wifi className="w-4 h-4 text-cyan-500" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Wireless Latency & Jitter Probe
              </h2>
            </div>
            <button
              type="button"
              onClick={runLatencyProbe}
              disabled={probing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-cyan-600 hover:bg-cyan-500 text-white disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <Activity className="w-3.5 h-3.5" />
              {probing ? 'Probing...' : 'Run 8× Probe'}
            </button>
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            Sends 8 uncached HTTP requests to the application host to measure real round-trip latency and jitter. Note: Browsers cannot read Wi-Fi SSID names or raw dBm RSSI values.
          </p>

          {probeError && (
            <div className="text-xs text-rose-600 dark:text-rose-400">{probeError}</div>
          )}

          {samples.length > 0 && (
            <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
              {samples.map((ms, i) => (
                <div
                  key={i}
                  className="p-2 rounded border border-slate-200 dark:border-[#222B3A] bg-slate-50 dark:bg-[#0D1117] text-center"
                >
                  <div className="text-[10px] text-slate-400">#{i + 1}</div>
                  <div className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                    {ms}
                  </div>
                  <div className="text-[10px] text-slate-500">ms</div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Bluetooth Scanner Panel */}
        <section className="rounded-lg border border-slate-200 dark:border-[#222B3A] bg-white dark:bg-[#11161F] p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Bluetooth className="w-4 h-4 text-cyan-500" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Bluetooth Radio Scanner
              </h2>
            </div>
            <button
              type="button"
              onClick={scanBluetooth}
              disabled={!btSupported || btScanning}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-[#2A3547] bg-slate-50 dark:bg-[#161D29] text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-[#1F293B] disabled:opacity-45 transition-colors whitespace-nowrap"
            >
              {btScanning ? 'Scanning...' : 'Scan BT Devices'}
            </button>
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            {btSupported
              ? 'Opens the browser Bluetooth chooser to verify that the local radio discovers nearby BLE peripherals.'
              : 'Web Bluetooth scanning requires Chrome, Edge, or Opera over HTTPS. Verify Bluetooth adapter discovery directly in OS Settings.'}
          </p>

          {btMessage && (
            <div className="p-3 rounded-md border border-slate-200 dark:border-[#222B3A] bg-slate-50 dark:bg-[#0D1117] text-xs text-slate-700 dark:text-slate-300">
              {btMessage}
            </div>
          )}

          {btDevices.length > 0 && (
            <ul className="divide-y divide-slate-100 dark:divide-[#1C2432] border border-slate-200 dark:border-[#222B3A] rounded-md text-xs">
              {btDevices.map((d) => (
                <li key={d.id} className="px-3.5 py-2 flex items-center justify-between">
                  <span className="font-medium text-slate-900 dark:text-slate-100">{d.name}</span>
                  <span className="font-mono text-emerald-600 dark:text-emerald-400">Detected</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Physical checklist + notes */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-6 rounded-lg border border-slate-200 dark:border-[#222B3A] bg-white dark:bg-[#11161F] p-5 space-y-2.5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-2">
            Technician Verification Checklist
          </h2>
          {(
            [
              ['wifiVisible', 'Nearby 2.4 GHz Wi-Fi networks appear normally'],
              ['band5Ghz', '5 GHz / 6 GHz wireless band connects stably'],
              ['btToggle', 'Bluetooth radio toggle turns on without OS errors'],
              ['btAudioPair', 'Test headset or mouse pairs and stays connected'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => toggleCheck(key)}
              className="w-full flex items-center gap-2.5 text-left py-1.5 text-xs text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
            >
              {checks[key] ? (
                <CheckSquare className="w-4 h-4 text-emerald-500 shrink-0" />
              ) : (
                <Square className="w-4 h-4 text-slate-400 shrink-0" />
              )}
              <span>{label}</span>
            </button>
          ))}
        </section>

        <section className="lg:col-span-6 rounded-lg border border-slate-200 dark:border-[#222B3A] bg-white dark:bg-[#11161F] p-5 space-y-2.5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Technician Notes
          </h2>
          <textarea
            value={result.notes}
            onChange={(e) => onUpdate({ notes: e.target.value })}
            rows={5}
            placeholder="Record signal strength observations, antenna damage, dropouts, or missing drivers..."
            className="w-full rounded-md border border-slate-200 dark:border-[#2A3547] bg-slate-50 dark:bg-[#0D1117] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500"
          />
        </section>
      </div>
    </div>
  );
}
