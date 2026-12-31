export type ModuleId =
  | 'overview'
  | 'keyboard'
  | 'display'
  | 'mouse'
  | 'microphone'
  | 'camera'
  | 'network'
  | 'lan'
  | 'battery'
  | 'cpu'
  | 'gpu'
  | 'ram'
  | 'reports';

export type TestStatus = 'untested' | 'pass' | 'warning' | 'fail';

export interface ModuleResult {
  id: Exclude<ModuleId, 'overview' | 'reports'>;
  name: string;
  category: string;
  status: TestStatus;
  summary: string;
  notes: string;
  metrics: Record<string, string | number>;
  testedAt: string | null;
}

export interface DiagnosticIssue {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  component: string;
  title: string;
  detail: string;
  recommendation: string;
}

export interface SystemSpecs {
  capturedAt: string;
  os: string;
  osVersionDetail: string;
  platform: string;
  architecture: string;
  bitness: string;
  deviceModelHint: string;
  formFactor: string;
  browser: string;
  browserBrands: string;
  userAgent: string;
  language: string;
  languages: string;
  timezone: string;
  cpuCores: number;
  deviceMemoryGB: number | null;
  jsHeapLimitMB: number | null;
  jsHeapUsedMB: number | null;
  jsHeapTotalMB: number | null;
  gpuVendor: string;
  gpuRenderer: string;
  gpuClass: string;
  webglVersion: string;
  glslVersion: string;
  webgpuSupported: boolean;
  webgpuAdapterInfo: string;
  maxTextureSize: number | null;
  maxRenderbufferSize: number | null;
  maxViewportDims: string;
  maxTextureUnits: number | null;
  maxAnisotropy: number | null;
  isSoftwareRenderer: boolean;
  screenWidth: number;
  screenHeight: number;
  physicalWidth: number;
  physicalHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  availWidth: number;
  availHeight: number;
  devicePixelRatio: number;
  colorDepth: number;
  pixelDepth: number;
  colorGamut: string;
  hdrSupport: string;
  isExtendedDisplay: boolean | null;
  pointerType: string;
  hoverCapable: boolean;
  estimatedRefreshHz: number | null;
  measuredFrameMs: number | null;
  maxTouchPoints: number;
  storageQuotaGB: number | null;
  storageUsageGB: number | null;
  storagePersisted: boolean | null;
  online: boolean;
  connectionType: string;
  effectiveType: string;
  downlinkMbps: number | null;
  rttMs: number | null;
  saveData: boolean;
  batterySupported: boolean;
  batteryLevelPct: number | null;
  batteryCharging: boolean | null;
  bluetoothSupported: boolean;
  usbSupported: boolean;
  hidSupported: boolean;
  serialSupported: boolean;
  gamepadCount: number;
  mediaDevicesSupported: boolean;
  webWorkerSupported: boolean;
  sharedArrayBufferSupported: boolean;
  wasmSupported: boolean;
  offscreenCanvasSupported: boolean;
  secureContext: boolean;
  audioSampleRateHz: number | null;
  audioBaseLatencyMs: number | null;
  audioInputCount: number;
  videoInputCount: number;
  audioOutputCount: number;
  audioInputLabels: string[];
  videoInputLabels: string[];
  deviceType: 'Desktop / Laptop' | 'Tablet' | 'Mobile';
  hardwareConcurrencySource: string;
  osSpecImportNote: string;
}

export interface ReportMetadata {
  assetTag: string;
  deviceModel: string;
  serialNumber: string;
  customerName: string;
  technicianName: string;
  overallNotes: string;
}

export interface SavedDiagnosticReport {
  id: string;
  createdAt: string;
  metadata: ReportMetadata;
  specs: SystemSpecs;
  results: Record<Exclude<ModuleId, 'overview' | 'reports'>, ModuleResult>;
  issues: DiagnosticIssue[];
  overallStatus: TestStatus;
}

export const MODULE_DEFINITIONS: Array<{
  id: Exclude<ModuleId, 'overview' | 'reports'>;
  name: string;
  shortName: string;
  category: 'Input & Display' | 'Peripherals & Power' | 'Network' | 'Stress & Compute';
  description: string;
}> = [
  {
    id: 'keyboard',
    name: 'Keyboard Checker',
    shortName: 'Keyboard',
    category: 'Input & Display',
    description: 'Verify every key switch, modifier, rollover count, and key chatter timing.',
  },
  {
    id: 'display',
    name: 'Dead Pixel Test',
    shortName: 'Display Pixels',
    category: 'Input & Display',
    description: 'Fullscreen color sweep, banding, checkerboard sharpness, and pixel defect mapper.',
  },
  {
    id: 'mouse',
    name: 'Mouse & Trackpad',
    shortName: 'Mouse',
    category: 'Input & Display',
    description: 'Test buttons, double-click bounce, scroll wheel, drag continuity, and polling Hz.',
  },
  {
    id: 'microphone',
    name: 'Microphone Tester',
    shortName: 'Microphone',
    category: 'Peripherals & Power',
    description: 'Live oscilloscope waveform, FFT spectrum, dB levels, and loopback playback.',
  },
  {
    id: 'camera',
    name: 'Camera Tester',
    shortName: 'Camera',
    category: 'Peripherals & Power',
    description: 'Verify webcam feed, resolution, FPS, exposure histogram, and test snapshots.',
  },
  {
    id: 'battery',
    name: 'Battery Health',
    shortName: 'Battery',
    category: 'Peripherals & Power',
    description: 'Live charge telemetry, drain rate monitor, and design-vs-full wear calculator.',
  },
  {
    id: 'network',
    name: 'WiFi & Bluetooth',
    shortName: 'WiFi & BT',
    category: 'Network',
    description: 'Analyze wireless link metrics, HTTP throughput/latency, and Web Bluetooth scan.',
  },
  {
    id: 'lan',
    name: 'LAN Port Tester',
    shortName: 'LAN Port',
    category: 'Network',
    description: 'Probe Ethernet link latency, jitter, packet loss, and RJ45 physical checklist.',
  },
  {
    id: 'cpu',
    name: 'CPU Stress Test',
    shortName: 'CPU Stress',
    category: 'Stress & Compute',
    description: 'Multi-threaded Web Worker workload measuring throughput and throttling drops.',
  },
  {
    id: 'gpu',
    name: 'GPU Burn Test',
    shortName: 'GPU Burn',
    category: 'Stress & Compute',
    description: 'WebGL fragment shader load testing frame stability, FPS lows, and driver resets.',
  },
  {
    id: 'ram',
    name: 'RAM Diagnostic',
    shortName: 'RAM Test',
    category: 'Stress & Compute',
    description: 'ArrayBuffer allocation with bit-pattern verification and bandwidth checks.',
  },
];

export function createInitialResults(): Record<
  Exclude<ModuleId, 'overview' | 'reports'>,
  ModuleResult
> {
  const map = {} as Record<Exclude<ModuleId, 'overview' | 'reports'>, ModuleResult>;
  for (const def of MODULE_DEFINITIONS) {
    map[def.id] = {
      id: def.id,
      name: def.name,
      category: def.category,
      status: 'untested',
      summary: 'Not tested yet',
      notes: '',
      metrics: {},
      testedAt: null,
    };
  }
  return map;
}

export function computeOverallStatus(
  results: Record<Exclude<ModuleId, 'overview' | 'reports'>, ModuleResult>,
  issues: DiagnosticIssue[]
): TestStatus {
  const list = Object.values(results);
  const hasFail = list.some((r) => r.status === 'fail');
  const hasCriticalIssue = issues.some((i) => i.severity === 'critical');
  if (hasFail || hasCriticalIssue) return 'fail';

  const hasWarning = list.some((r) => r.status === 'warning');
  const hasWarningIssue = issues.some((i) => i.severity === 'warning');
  if (hasWarning || hasWarningIssue) return 'warning';

  const anyTested = list.some((r) => r.status === 'pass');
  return anyTested ? 'pass' : 'untested';
}
