import { useState } from 'react';
import {
  RefreshCw,
  ArrowRight,
  AlertTriangle,
  XCircle,
  Info,
  FileDown,
  Copy,
  Check,
  Terminal,
} from 'lucide-react';
import {
  MODULE_DEFINITIONS,
  type DiagnosticIssue,
  type ModuleId,
  type ModuleResult,
  type SystemSpecs,
} from '../../types/diagnostics';
import { MetricCell } from '../shared/MetricCell';
import { StatusText } from '../shared/ModuleHeader';

interface OverviewModuleProps {
  specs: SystemSpecs | null;
  loadingSpecs: boolean;
  results: Record<Exclude<ModuleId, 'overview' | 'reports'>, ModuleResult>;
  issues: DiagnosticIssue[];
  onRefreshSpecs: () => void;
  onOpenModule: (id: ModuleId) => void;
  onExportPDF: () => void;
}

const NATIVE_CMDS = {
  windows: {
    label: 'Windows (PowerShell)',
    cmd: 'Get-ComputerInfo | Select CsManufacturer,CsModel,OsName,OsVersion,CsProcessors,CsTotalPhysicalMemory; Get-PhysicalDisk | Select FriendlyName,MediaType,Size,HealthStatus; Get-CimInstance Win32_PhysicalMemory | Select Manufacturer,Capacity,Speed,ConfiguredClockSpeed',
  },
  macos: {
    label: 'macOS (Terminal)',
    cmd: 'system_profiler SPHardwareDataType SPDisplaysDataType SPStorageDataType SPPowerDataType',
  },
  linux: {
    label: 'Linux (Terminal)',
    cmd: 'lscpu | head -n 20; echo "---"; free -h; echo "---"; lsblk -d -o NAME,MODEL,SIZE,ROTA; echo "---"; lspci | grep -iE "vga|3d|network"',
  },
};

export function OverviewModule({
  specs,
  loadingSpecs,
  results,
  issues,
  onRefreshSpecs,
  onOpenModule,
  onExportPDF,
}: OverviewModuleProps) {
  const [cmdOs, setCmdOs] = useState<'windows' | 'macos' | 'linux'>('windows');
  const [copiedCmd, setCopiedCmd] = useState(false);

  const resultList = Object.values(results);
  const testedCount = resultList.filter((r) => r.status !== 'untested').length;
  const passCount = resultList.filter((r) => r.status === 'pass').length;
  const failCount = resultList.filter((r) => r.status === 'fail').length;
  const warnCount = resultList.filter((r) => r.status === 'warning').length;

  const handleCopyCmd = async () => {
    try {
      await navigator.clipboard.writeText(NATIVE_CMDS[cmdOs].cmd);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const specSections: Array<{ title: string; rows: Array<[string, string]> }> = specs
    ? [
        {
          title: 'System, OS & Processor',
          rows: [
            ['Device Form Factor', `${specs.formFactor} · ${specs.deviceType}`],
            ['Operating System', `${specs.os} (${specs.osVersionDetail})`],
            ['CPU Architecture', `${specs.architecture} · ${specs.bitness}`],
            ['Logical CPU Threads', `${specs.cpuCores > 0 ? specs.cpuCores : 'Unavailable'} (${specs.hardwareConcurrencySource})`],
            ['Device Model Hint', specs.deviceModelHint],
            ['Browser Engine', specs.browser],
            ['Browser Brands', specs.browserBrands],
            ['Timezone / Locale', `${specs.timezone} · ${specs.language}`],
            ['Accepted Languages', specs.languages],
          ],
        },
        {
          title: 'Graphics / GPU (WebGL & WebGPU)',
          rows: [
            ['Active GPU Renderer', specs.gpuRenderer],
            ['GPU Classification', specs.gpuClass],
            ['Unmasked GPU Vendor', specs.gpuVendor],
            ['WebGL / GLSL Version', `${specs.webglVersion} · ${specs.glslVersion}`],
            [
              'WebGPU Status',
              specs.webgpuSupported ? specs.webgpuAdapterInfo : 'Not supported in this browser',
            ],
            [
              'Max Texture / Renderbuffer',
              specs.maxTextureSize
                ? `${specs.maxTextureSize} px / ${specs.maxRenderbufferSize ?? '—'} px`
                : 'Unavailable',
            ],
            ['Max Viewport Dimensions', specs.maxViewportDims],
            [
              'Texture Units / Anisotropy',
              `${specs.maxTextureUnits ?? '—'} units · ${specs.maxAnisotropy ? `${specs.maxAnisotropy}×` : 'n/a'}`,
            ],
          ],
        },
        {
          title: 'Display, Color & Pointer',
          rows: [
            ['Logical Resolution', `${specs.screenWidth} × ${specs.screenHeight} px`],
            ['Physical Pixel Resolution', `${specs.physicalWidth} × ${specs.physicalHeight} px (${specs.devicePixelRatio}× DPR)`],
            ['Active Viewport / Available', `${specs.viewportWidth} × ${specs.viewportHeight} / ${specs.availWidth} × ${specs.availHeight} px`],
            [
              'Measured Refresh Rate',
              specs.estimatedRefreshHz
                ? `~${specs.estimatedRefreshHz} Hz (median ${specs.measuredFrameMs ?? '—'} ms frame)`
                : 'Unavailable',
            ],
            ['Color & Pixel Depth', `${specs.colorDepth}-bit color · ${specs.pixelDepth}-bit pixel`],
            ['Color Gamut / HDR', `${specs.colorGamut} · ${specs.hdrSupport}`],
            [
              'Multi-Monitor Extended',
              specs.isExtendedDisplay === null
                ? 'Not exposed by browser'
                : specs.isExtendedDisplay
                  ? 'Yes (multiple displays detected)'
                  : 'No (single active display)',
            ],
            [
              'Pointer / Touch',
              `${specs.pointerType} · Hover: ${specs.hoverCapable ? 'Yes' : 'No'} · Touch: ${specs.maxTouchPoints} pts`,
            ],
          ],
        },
        {
          title: 'Memory & Storage',
          rows: [
            [
              'System RAM (Browser API)',
              specs.deviceMemoryGB !== null
                ? `~${specs.deviceMemoryGB} GB (Chromium privacy cap: 8 GB max)`
                : 'Not exposed by browser',
            ],
            [
              'JS Heap Limit / Allocated',
              specs.jsHeapLimitMB !== null
                ? `${specs.jsHeapLimitMB} MB max · ${specs.jsHeapTotalMB ?? 0} MB alloc · ${specs.jsHeapUsedMB ?? 0} MB used`
                : 'Unavailable (non-Chromium browser)',
            ],
            [
              'Browser Storage Quota',
              specs.storageQuotaGB !== null
                ? `${specs.storageQuotaGB} GB allocated · ${specs.storageUsageGB ?? 0} GB used`
                : 'Unavailable',
            ],
            [
              'Persistent Storage Grant',
              specs.storagePersisted === null
                ? 'Unavailable'
                : specs.storagePersisted
                  ? 'Granted'
                  : 'Standard temporary quota',
            ],
          ],
        },
        {
          title: 'Audio, Media & Hardware APIs',
          rows: [
            [
              'Detected Media Counts',
              `${specs.audioInputCount} mic · ${specs.videoInputCount} camera · ${specs.audioOutputCount} output`,
            ],
            [
              'Audio Engine Baseline',
              specs.audioSampleRateHz
                ? `${specs.audioSampleRateHz} Hz${specs.audioBaseLatencyMs !== null ? ` · ${specs.audioBaseLatencyMs} ms base latency` : ''}`
                : 'Unavailable',
            ],
            [
              'Detected Mic Labels',
              specs.audioInputLabels.length > 0
                ? specs.audioInputLabels.join(', ')
                : 'Run Microphone Test to grant label access',
            ],
            [
              'Detected Camera Labels',
              specs.videoInputLabels.length > 0
                ? specs.videoInputLabels.join(', ')
                : 'Run Camera Test to grant label access',
            ],
            [
              'Peripheral Interfaces',
              `BT: ${specs.bluetoothSupported ? 'Yes' : 'No'} · USB: ${specs.usbSupported ? 'Yes' : 'No'} · HID: ${specs.hidSupported ? 'Yes' : 'No'} · Serial: ${specs.serialSupported ? 'Yes' : 'No'} · Gamepads: ${specs.gamepadCount}`,
            ],
          ],
        },
        {
          title: 'Network, Power & Runtime Flags',
          rows: [
            [
              'Connection Baseline',
              `${specs.online ? 'Online' : 'Offline'} · Type: ${specs.connectionType} · Profile: ${specs.effectiveType}`,
            ],
            [
              'Link Throughput / RTT',
              `${specs.downlinkMbps !== null ? `${specs.downlinkMbps} Mbps` : 'n/a'} · RTT: ${specs.rttMs !== null ? `${specs.rttMs} ms` : 'n/a'} · Save-Data: ${specs.saveData ? 'On' : 'Off'}`,
            ],
            [
              'Battery Snapshot',
              specs.batteryLevelPct !== null
                ? `${specs.batteryLevelPct}% · ${specs.batteryCharging ? 'Charging (AC)' : 'Discharging'}`
                : specs.batterySupported
                  ? 'Supported (check Battery tab)'
                  : 'API restricted in this browser',
            ],
            [
              'Compute & Sandbox Flags',
              `WASM: ${specs.wasmSupported ? 'Yes' : 'No'} · Workers: ${specs.webWorkerSupported ? 'Yes' : 'No'} · SharedArrayBuffer: ${specs.sharedArrayBufferSupported ? 'Yes' : 'No'} · OffscreenCanvas: ${specs.offscreenCanvasSupported ? 'Yes' : 'No'}`,
            ],
            ['Secure Context (HTTPS)', specs.secureContext ? 'Yes' : 'No (some device APIs blocked)'],
          ],
        },
      ]
    : [];

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between pb-5 border-b border-slate-200 dark:border-[#222B3A]">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
            System Overview & Full Specs
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
            High-entropy hardware specification scan, automated anomaly detection, and diagnostic checklist.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onRefreshSpecs}
            disabled={loadingSpecs}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-slate-200 dark:border-[#2A3547] bg-white/90 dark:bg-[#141A24]/90 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#1B2330] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingSpecs ? 'animate-spin' : ''}`} />
            Rescan Hardware
          </button>
          <button
            type="button"
            onClick={onExportPDF}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-cyan-600 hover:bg-cyan-500 text-white transition-colors whitespace-nowrap shrink-0"
          >
            <FileDown className="w-3.5 h-3.5" />
            Export PDF
          </button>
        </div>
      </div>

      {/* Primary KPI summary row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 dark:bg-[#222B3A] border border-slate-200 dark:border-[#222B3A] rounded-lg overflow-hidden">
        <div className="bg-white/95 dark:bg-[#11161F]/92 backdrop-blur-[1px] p-5">
          <MetricCell
            label="Checks Completed"
            value={`${testedCount}/${MODULE_DEFINITIONS.length}`}
            sublabel={`${passCount} passed · ${warnCount} warn · ${failCount} fail`}
            tone="accent"
          />
        </div>
        <div className="bg-white/95 dark:bg-[#11161F]/92 backdrop-blur-[1px] p-5">
          <MetricCell
            label="CPU Threads"
            value={specs?.cpuCores ? specs.cpuCores : '—'}
            unit="threads"
            sublabel={specs ? `${specs.os} · ${specs.architecture}` : 'Detecting OS...'}
          />
        </div>
        <div className="bg-white/95 dark:bg-[#11161F]/92 backdrop-blur-[1px] p-5">
          <MetricCell
            label="Display Panel"
            value={specs ? `${specs.physicalWidth}×${specs.physicalHeight}` : '—'}
            unit={specs?.estimatedRefreshHz ? `${specs.estimatedRefreshHz}Hz` : undefined}
            sublabel={specs ? `${specs.colorGamut} · ${specs.hdrSupport}` : 'Scanning...'}
          />
        </div>
        <div className="bg-white/95 dark:bg-[#11161F]/92 backdrop-blur-[1px] p-5">
          <MetricCell
            label="Detected Issues"
            value={issues.length}
            sublabel={
              issues.some((i) => i.severity === 'critical')
                ? 'Critical issue requires attention'
                : issues.length > 0
                  ? 'Review warnings below'
                  : 'No issues detected'
            }
            tone={
              issues.some((i) => i.severity === 'critical')
                ? 'fail'
                : issues.length > 0
                  ? 'warning'
                  : 'pass'
            }
          />
        </div>
      </div>

      {/* Categorized Full Hardware Specs + Automated Issue Scanner */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 space-y-5">
          {loadingSpecs && !specs ? (
            <div className="rounded-lg border border-slate-200 dark:border-[#222B3A] bg-white/95 dark:bg-[#11161F]/92 p-6 text-sm text-slate-500 dark:text-slate-400">
              Scanning device capabilities, GPU limits, display color profile, and runtime APIs...
            </div>
          ) : (
            specSections.map((section) => (
              <section
                key={section.title}
                className="rounded-lg border border-slate-200 dark:border-[#222B3A] bg-white/95 dark:bg-[#11161F]/92 backdrop-blur-[1px] overflow-hidden"
              >
                <div className="px-5 py-3 border-b border-slate-200 dark:border-[#222B3A] flex items-center justify-between">
                  <h2 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {section.title}
                  </h2>
                  {section.title === 'System, OS & Processor' && specs && (
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      Scanned {new Date(specs.capturedAt).toLocaleTimeString()}
                    </span>
                  )}
                </div>
                <dl className="divide-y divide-slate-100 dark:divide-[#1C2432] text-sm">
                  {section.rows.map(([label, val]) => (
                    <div
                      key={label}
                      className="px-5 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-4"
                    >
                      <dt className="text-slate-500 dark:text-slate-400 shrink-0 text-xs">{label}</dt>
                      <dd className="font-mono text-xs text-slate-900 dark:text-slate-100 sm:text-right break-words tabular-nums">
                        {val}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))
          )}
        </div>

        {/* Right column: Problem Scanner + Native Full-Spec Helper */}
        <div className="xl:col-span-4 space-y-5">
          <section className="rounded-lg border border-slate-200 dark:border-[#222B3A] bg-white/95 dark:bg-[#11161F]/92 backdrop-blur-[1px] overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-[#222B3A] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Automated Problem Scanner
              </h2>
              <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {issues.length} found
              </span>
            </div>
            {issues.length === 0 ? (
              <div className="p-6 text-sm text-emerald-600 dark:text-emerald-400">
                No hardware problems or warnings detected in the initial system probe. Run the interactive modules below to verify physical components.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-[#1C2432]">
                {issues.map((issue) => (
                  <div key={issue.id} className="p-4 space-y-1.5">
                    <div className="flex items-start gap-2.5">
                      {issue.severity === 'critical' ? (
                        <XCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                      ) : issue.severity === 'warning' ? (
                        <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                      ) : (
                        <Info className="w-4 h-4 text-cyan-500 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                            {issue.title}
                          </span>
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            · {issue.component}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                          {issue.detail}
                        </p>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-500">
                          Action: {issue.recommendation}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-lg border border-slate-200 dark:border-[#222B3A] bg-white/95 dark:bg-[#11161F]/92 backdrop-blur-[1px] p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Terminal className="w-4 h-4 text-cyan-500" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Full Native OS Spec Command
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              For physical details blocked by browser privacy sandboxes (exact CPU model, DIMM slot DDR speed, NVMe/SSD health, motherboard serial), run this read-only command:
            </p>
            <div className="grid grid-cols-3 gap-1 p-0.5 rounded-md border border-slate-200 dark:border-[#2A3547] bg-slate-100 dark:bg-[#0D1117]">
              {(['windows', 'macos', 'linux'] as const).map((osKey) => (
                <button
                  key={osKey}
                  type="button"
                  onClick={() => setCmdOs(osKey)}
                  className={`py-1.5 text-xs font-medium rounded transition-colors capitalize ${
                    cmdOs === osKey
                      ? 'bg-white dark:bg-[#1E2736] text-slate-900 dark:text-slate-50 shadow-sm'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {osKey === 'macos' ? 'macOS' : osKey}
                </button>
              ))}
            </div>
            <pre className="p-3 rounded-md bg-slate-100 dark:bg-[#0B0F16] border border-slate-200 dark:border-[#1E2633] text-[11px] font-mono text-slate-700 dark:text-cyan-200/90 overflow-x-auto whitespace-pre-wrap break-all leading-relaxed">
              {NATIVE_CMDS[cmdOs].cmd}
            </pre>
            <button
              type="button"
              onClick={handleCopyCmd}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-200 dark:border-[#2A3547] bg-slate-50 dark:bg-[#161D29] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1F293B] transition-colors"
            >
              {copiedCmd ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedCmd ? 'Command Copied' : `Copy ${NATIVE_CMDS[cmdOs].label} Command`}
            </button>
          </section>
        </div>
      </div>

      {/* Diagnostic Modules Launch Table */}
      <section className="rounded-lg border border-slate-200 dark:border-[#222B3A] bg-white/95 dark:bg-[#11161F]/92 backdrop-blur-[1px] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-[#222B3A]">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Diagnostic Suite Checklist
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-[#1E2633] text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 px-5">Module</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Result</th>
                <th className="py-3 px-4">Summary</th>
                <th className="py-3 px-5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#1C2432]">
              {MODULE_DEFINITIONS.map((def) => {
                const res = results[def.id];
                return (
                  <tr
                    key={def.id}
                    className="hover:bg-slate-50 dark:hover:bg-[#151C28] transition-colors"
                  >
                    <td className="py-3 px-5 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {def.name}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {def.category}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <StatusText status={res.status} />
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400 max-w-md truncate">
                      {res.summary}
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onOpenModule(def.id)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-cyan-600 dark:text-cyan-400 hover:text-cyan-500 transition-colors"
                      >
                        Run Test
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
