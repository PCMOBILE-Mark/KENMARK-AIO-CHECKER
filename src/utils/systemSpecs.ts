import type { DiagnosticIssue, ModuleId, ModuleResult, SystemSpecs } from '../types/diagnostics';

interface HighEntropyValues {
  architecture?: string;
  bitness?: string;
  model?: string;
  platform?: string;
  platformVersion?: string;
  fullVersionList?: Array<{ brand: string; version: string }>;
  formFactors?: string[];
  wow64?: boolean;
}

interface NavigatorExtended extends Omit<Navigator, 'gpu'> {
  deviceMemory?: number;
  connection?: {
    type?: string;
    effectiveType?: string;
    downlink?: number;
    rtt?: number;
    saveData?: boolean;
  };
  mozConnection?: NavigatorExtended['connection'];
  webkitConnection?: NavigatorExtended['connection'];
  getBattery?: () => Promise<BatteryManager>;
  bluetooth?: unknown;
  usb?: unknown;
  hid?: unknown;
  gpu?: {
    requestAdapter: () => Promise<{
      info?: {
        vendor?: string;
        architecture?: string;
        device?: string;
        description?: string;
      };
      requestAdapterInfo?: () => Promise<{
        vendor?: string;
        architecture?: string;
        device?: string;
        description?: string;
      }>;
    } | null>;
  };
  userAgentData?: {
    platform?: string;
    mobile?: boolean;
    brands?: Array<{ brand: string; version: string }>;
    getHighEntropyValues?: (hints: string[]) => Promise<HighEntropyValues>;
  };
}

interface PerformanceWithMemory extends Performance {
  memory?: {
    jsHeapSizeLimit: number;
    totalJSHeapSize: number;
    usedJSHeapSize: number;
  };
}

export interface BatteryManager extends EventTarget {
  charging: boolean;
  chargingTime: number;
  dischargingTime: number;
  level: number;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject): void;
}

function resolveAccurateOS(ua: string, platform: string, highEntropy?: HighEntropyValues | null): {
  os: string;
  detail: string;
} {
  const hePlatform = highEntropy?.platform || '';
  const pv = highEntropy?.platformVersion || '';

  // Chromium Client Hints accurately distinguishes Windows 11 (major >= 13) from Windows 10 (1..12)
  if (/Windows/i.test(hePlatform) && pv) {
    const major = parseInt(pv.split('.')[0], 10);
    if (!Number.isNaN(major)) {
      if (major >= 13) {
        return {
          os: 'Windows 11',
          detail: `Platform version ${pv}${highEntropy?.wow64 ? ' (WoW64)' : ''}`,
        };
      }
      if (major >= 1) {
        return {
          os: 'Windows 10',
          detail: `Platform version ${pv}${highEntropy?.wow64 ? ' (WoW64)' : ''}`,
        };
      }
    }
  }

  if (/macOS/i.test(hePlatform) && pv) {
    return { os: `macOS ${pv}`, detail: 'High-entropy client hint' };
  }

  if (/Windows NT 10\.0/i.test(ua)) {
    return { os: 'Windows 10 / 11', detail: 'User-Agent (exact build requires Chromium Client Hints)' };
  }
  if (/Windows NT 6\.3/i.test(ua)) return { os: 'Windows 8.1', detail: 'User-Agent NT 6.3' };
  if (/Windows NT 6\.1/i.test(ua)) return { os: 'Windows 7', detail: 'User-Agent NT 6.1' };
  if (/Mac OS X ([0-9_]+)/i.test(ua)) {
    const match = ua.match(/Mac OS X ([0-9_]+)/i);
    return {
      os: `macOS ${match ? match[1].replace(/_/g, '.') : ''}`.trim(),
      detail: 'User-Agent header',
    };
  }
  if (/CrOS/i.test(ua)) return { os: 'ChromeOS', detail: pv ? `Version ${pv}` : 'User-Agent header' };
  if (/Android ([0-9.]+)/i.test(ua)) {
    const match = ua.match(/Android ([0-9.]+)/i);
    return {
      os: `Android ${pv || match?.[1] || ''}`.trim(),
      detail: highEntropy?.model ? `Model hint: ${highEntropy.model}` : 'User-Agent header',
    };
  }
  if (/iPhone|iPad|iPod/i.test(ua)) {
    const match = ua.match(/OS ([0-9_]+)/i);
    return {
      os: `iOS ${match ? match[1].replace(/_/g, '.') : ''}`.trim(),
      detail: 'User-Agent header',
    };
  }
  if (/Linux/i.test(ua)) return { os: 'Linux', detail: pv ? `Version ${pv}` : 'User-Agent header' };
  return { os: hePlatform || platform || 'Unknown OS', detail: pv || 'Unavailable' };
}

function detectBrowser(ua: string, highEntropy?: HighEntropyValues | null): {
  browser: string;
  brands: string;
} {
  const list = highEntropy?.fullVersionList || [];
  const filtered = list.filter((b) => !/not.?a.?brand/i.test(b.brand));
  const brandsStr = filtered.map((b) => `${b.brand} ${b.version}`).join(' · ');

  const preferred = filtered.find((b) => /edge|chrome|opera|brave|firefox/i.test(b.brand));
  if (preferred) {
    return { browser: `${preferred.brand} ${preferred.version}`, brands: brandsStr };
  }
  if (/Edg\/([0-9.]+)/i.test(ua)) {
    return { browser: `Microsoft Edge ${ua.match(/Edg\/([0-9.]+)/i)?.[1] ?? ''}`.trim(), brands: brandsStr };
  }
  if (/OPR\/([0-9.]+)/i.test(ua)) {
    return { browser: `Opera ${ua.match(/OPR\/([0-9.]+)/i)?.[1] ?? ''}`.trim(), brands: brandsStr };
  }
  if (/Chrome\/([0-9.]+)/i.test(ua) && !/Chromium/i.test(ua)) {
    return { browser: `Google Chrome ${ua.match(/Chrome\/([0-9.]+)/i)?.[1] ?? ''}`.trim(), brands: brandsStr };
  }
  if (/Firefox\/([0-9.]+)/i.test(ua)) {
    return { browser: `Mozilla Firefox ${ua.match(/Firefox\/([0-9.]+)/i)?.[1] ?? ''}`.trim(), brands: brandsStr };
  }
  if (/Version\/([0-9.]+).*Safari/i.test(ua)) {
    return { browser: `Safari ${ua.match(/Version\/([0-9.]+).*Safari/i)?.[1] ?? ''}`.trim(), brands: brandsStr };
  }
  return { browser: 'Unknown Browser', brands: brandsStr };
}

function classifyGpu(renderer: string): { isSoftware: boolean; gpuClass: string } {
  if (/swiftshader|llvmpipe|software|basic render|warp/i.test(renderer)) {
    return { isSoftware: true, gpuClass: 'Software Rasterizer (No HW Acceleration)' };
  }
  if (/nvidia|geforce|rtx|gtx|quadro|radeon rx|radeon pro|arc a\d|arc b\d/i.test(renderer)) {
    return { isSoftware: false, gpuClass: 'Dedicated / Discrete GPU' };
  }
  if (/apple m\d|apple gpu/i.test(renderer)) {
    return { isSoftware: false, gpuClass: 'Apple Silicon Unified GPU' };
  }
  if (/intel|uhd|iris|radeon\(tm\)\s*graphics|vega|adreno|mali/i.test(renderer)) {
    return { isSoftware: false, gpuClass: 'Integrated GPU' };
  }
  return { isSoftware: false, gpuClass: 'Hardware Accelerated GPU' };
}

function probeWebGLDetails() {
  try {
    const canvas = document.createElement('canvas');
    const gl =
      (canvas.getContext('webgl2') as WebGL2RenderingContext | null) ||
      (canvas.getContext('webgl') as WebGLRenderingContext | null);
    if (!gl) {
      return {
        vendor: 'Unavailable',
        renderer: 'WebGL not supported or disabled',
        version: 'None',
        glslVersion: 'None',
        maxTextureSize: null,
        maxRenderbufferSize: null,
        maxViewportDims: 'Unavailable',
        maxTextureUnits: null,
        maxAnisotropy: null,
        isSoftware: true,
        gpuClass: 'Unavailable',
      };
    }

    const version = gl instanceof WebGL2RenderingContext ? 'WebGL 2.0' : 'WebGL 1.0';
    let vendor = String(gl.getParameter(gl.VENDOR) || 'Unknown');
    let renderer = String(gl.getParameter(gl.RENDERER) || 'Unknown');
    const glslVersion = String(gl.getParameter(gl.SHADING_LANGUAGE_VERSION) || 'Unknown');

    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (dbg) {
      const uv = gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL);
      const ur = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL);
      if (typeof uv === 'string' && uv.trim()) vendor = uv;
      if (typeof ur === 'string' && ur.trim()) renderer = ur;
    }

    const maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || null;
    const maxRenderbufferSize = Number(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)) || null;
    const vpDims = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array | number[] | null;
    const maxViewportDims = vpDims && vpDims.length >= 2 ? `${vpDims[0]} × ${vpDims[1]}` : 'Unavailable';
    const maxTextureUnits = Number(gl.getParameter(gl.MAX_COMBINED_TEXTURE_IMAGE_UNITS)) || null;

    let maxAnisotropy: number | null = null;
    const anisoExt =
      gl.getExtension('EXT_texture_filter_anisotropic') ||
      gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
    if (anisoExt) {
      maxAnisotropy = Number(gl.getParameter(anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT)) || null;
    }

    const { isSoftware, gpuClass } = classifyGpu(renderer);
    const loseExt = gl.getExtension('WEBGL_lose_context');
    loseExt?.loseContext();

    return {
      vendor,
      renderer,
      version,
      glslVersion,
      maxTextureSize,
      maxRenderbufferSize,
      maxViewportDims,
      maxTextureUnits,
      maxAnisotropy,
      isSoftware,
      gpuClass,
    };
  } catch {
    return {
      vendor: 'Unavailable',
      renderer: 'Error querying WebGL renderer',
      version: 'None',
      glslVersion: 'None',
      maxTextureSize: null,
      maxRenderbufferSize: null,
      maxViewportDims: 'Unavailable',
      maxTextureUnits: null,
      maxAnisotropy: null,
      isSoftware: true,
      gpuClass: 'Unavailable',
    };
  }
}

async function probeWebGPU(nav: NavigatorExtended): Promise<{ supported: boolean; info: string }> {
  if (!nav.gpu || typeof nav.gpu.requestAdapter !== 'function') {
    return { supported: false, info: 'Not supported in this browser' };
  }
  try {
    const adapter = await nav.gpu.requestAdapter();
    if (!adapter) return { supported: true, info: 'No compatible adapter exposed' };
    const info =
      adapter.info ||
      (typeof adapter.requestAdapterInfo === 'function' ? await adapter.requestAdapterInfo() : null);
    if (!info) return { supported: true, info: 'Adapter active (info masked)' };
    const parts = [info.vendor, info.architecture, info.description || info.device].filter(Boolean);
    return { supported: true, info: parts.length > 0 ? parts.join(' · ') : 'Adapter active' };
  } catch {
    return { supported: true, info: 'Adapter query restricted' };
  }
}

function detectColorGamut(): string {
  if (typeof window.matchMedia !== 'function') return 'Unknown';
  if (window.matchMedia('(color-gamut: rec2020)').matches) return 'Rec.2020 (Wide HDR)';
  if (window.matchMedia('(color-gamut: p3)').matches) return 'Display-P3 (Wide Gamut)';
  if (window.matchMedia('(color-gamut: srgb)').matches) return 'sRGB (Standard)';
  return 'Standard';
}

export function measureRefreshRate(sampleFrames = 55): Promise<{
  hz: number | null;
  frameMs: number | null;
}> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame !== 'function') {
      resolve({ hz: null, frameMs: null });
      return;
    }
    const timestamps: number[] = [];
    let count = 0;

    const tick = (now: number) => {
      timestamps.push(now);
      count += 1;
      if (count < sampleFrames) {
        requestAnimationFrame(tick);
      } else {
        const deltas: number[] = [];
        for (let i = 6; i < timestamps.length; i++) {
          const d = timestamps[i] - timestamps[i - 1];
          if (d > 2 && d < 50) deltas.push(d);
        }
        if (deltas.length < 6) {
          resolve({ hz: null, frameMs: null });
          return;
        }
        deltas.sort((a, b) => a - b);
        const median = deltas[Math.floor(deltas.length / 2)];
        const rawHz = 1000 / median;
        const standardRates = [60, 75, 90, 100, 120, 144, 165, 180, 240, 300, 360];
        const closest = standardRates.reduce((prev, curr) =>
          Math.abs(curr - rawHz) < Math.abs(prev - rawHz) ? curr : prev
        );
        resolve({
          hz: Math.abs(closest - rawHz) <= 6 ? closest : Math.round(rawHz),
          frameMs: +median.toFixed(2),
        });
      }
    };

    requestAnimationFrame(tick);
  });
}

export async function gatherSystemSpecs(): Promise<SystemSpecs> {
  const nav = navigator as NavigatorExtended;
  const ua = navigator.userAgent;

  // High-entropy Client Hints (real Windows 11 detection, CPU arch, bitness, model, full browser version)
  let highEntropy: HighEntropyValues | null = null;
  if (nav.userAgentData && typeof nav.userAgentData.getHighEntropyValues === 'function') {
    try {
      highEntropy = await nav.userAgentData.getHighEntropyValues([
        'architecture',
        'bitness',
        'model',
        'platform',
        'platformVersion',
        'fullVersionList',
        'formFactors',
        'wow64',
      ]);
    } catch {
      highEntropy = null;
    }
  }

  const platform = highEntropy?.platform || nav.userAgentData?.platform || navigator.platform || 'Unknown';
  const osResolved = resolveAccurateOS(ua, platform, highEntropy);
  const browserResolved = detectBrowser(ua, highEntropy);
  const gl = probeWebGLDetails();
  const webgpu = await probeWebGPU(nav);
  const conn = nav.connection || nav.mozConnection || nav.webkitConnection;

  // Memory heap (Chromium)
  const perfMem = (performance as PerformanceWithMemory).memory;
  const jsHeapLimitMB = perfMem ? Math.round(perfMem.jsHeapSizeLimit / 1024 ** 2) : null;
  const jsHeapUsedMB = perfMem ? Math.round(perfMem.usedJSHeapSize / 1024 ** 2) : null;
  const jsHeapTotalMB = perfMem ? Math.round(perfMem.totalJSHeapSize / 1024 ** 2) : null;

  // Storage quota + persistence
  let storageQuotaGB: number | null = null;
  let storageUsageGB: number | null = null;
  let storagePersisted: boolean | null = null;
  if (navigator.storage && typeof navigator.storage.estimate === 'function') {
    try {
      const est = await navigator.storage.estimate();
      if (typeof est.quota === 'number') storageQuotaGB = +(est.quota / 1024 ** 3).toFixed(2);
      if (typeof est.usage === 'number') storageUsageGB = +(est.usage / 1024 ** 3).toFixed(4);
      if (typeof navigator.storage.persisted === 'function') {
        storagePersisted = await navigator.storage.persisted();
      }
    } catch {
      // Ignore
    }
  }

  // AudioContext default sample rate & latency
  let audioSampleRateHz: number | null = null;
  let audioBaseLatencyMs: number | null = null;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      const ctx = new AudioCtx();
      audioSampleRateHz = ctx.sampleRate;
      if (typeof ctx.baseLatency === 'number' && ctx.baseLatency > 0) {
        audioBaseLatencyMs = +(ctx.baseLatency * 1000).toFixed(2);
      }
      await ctx.close().catch(() => {});
    }
  } catch {
    // Ignore autoplay restriction
  }

  // Media devices + labels (populated once permissions granted)
  let audioInputCount = 0;
  let videoInputCount = 0;
  let audioOutputCount = 0;
  const audioInputLabels: string[] = [];
  const videoInputLabels: string[] = [];
  if (navigator.mediaDevices && typeof navigator.mediaDevices.enumerateDevices === 'function') {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const mics = devices.filter((d) => d.kind === 'audioinput');
      const cams = devices.filter((d) => d.kind === 'videoinput');
      const outs = devices.filter((d) => d.kind === 'audiooutput');
      audioInputCount = mics.length;
      videoInputCount = cams.length;
      audioOutputCount = outs.length;
      mics.forEach((m) => {
        if (m.label) audioInputLabels.push(m.label);
      });
      cams.forEach((c) => {
        if (c.label) videoInputLabels.push(c.label);
      });
    } catch {
      // Ignore
    }
  }

  // Battery quick snapshot
  let batteryLevelPct: number | null = null;
  let batteryCharging: boolean | null = null;
  if (typeof nav.getBattery === 'function') {
    try {
      const bat = await nav.getBattery();
      batteryLevelPct = Math.round(bat.level * 100);
      batteryCharging = bat.charging;
    } catch {
      // Ignore
    }
  }

  // Connected gamepads
  let gamepadCount = 0;
  try {
    if (typeof navigator.getGamepads === 'function') {
      gamepadCount = navigator.getGamepads().filter(Boolean).length;
    }
  } catch {
    gamepadCount = 0;
  }

  const refresh = await measureRefreshRate(55);
  const dpr = +(window.devicePixelRatio || 1).toFixed(2);
  const isMobile = /Mobi|Android.*Mobile|iPhone/i.test(ua);
  const isTablet = /iPad|Tablet|Android(?!.*Mobile)/i.test(ua);
  const screenExt = (window.screen as Screen & { isExtended?: boolean }).isExtended;
  const hdrSupport =
    typeof window.matchMedia === 'function' && window.matchMedia('(dynamic-range: high)').matches
      ? 'HDR Capable'
      : 'SDR (Standard)';
  const pointerType =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: fine)').matches
      ? 'Fine (Mouse / Trackpad)'
      : typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
        ? 'Coarse (Touchscreen)'
        : 'Standard';
  const hoverCapable =
    typeof window.matchMedia === 'function' ? window.matchMedia('(hover: hover)').matches : true;

  // Architecture fallback from UA string
  let arch = highEntropy?.architecture || '';
  let bits = highEntropy?.bitness || '';
  if (!arch) {
    if (/arm64|aarch64/i.test(ua)) {
      arch = 'arm';
      bits = bits || '64';
    } else if (/x86_64|win64|wow64|amd64/i.test(ua)) {
      arch = 'x86';
      bits = bits || '64';
    } else {
      arch = 'Unavailable';
    }
  }

  return {
    capturedAt: new Date().toISOString(),
    os: osResolved.os,
    osVersionDetail: osResolved.detail,
    platform,
    architecture: arch.toUpperCase(),
    bitness: bits ? `${bits}-bit` : 'Unknown',
    deviceModelHint: highEntropy?.model || 'Not exposed by browser',
    formFactor:
      highEntropy?.formFactors && highEntropy.formFactors.length > 0
        ? highEntropy.formFactors.join(', ')
        : isMobile
          ? 'Mobile'
          : isTablet
            ? 'Tablet'
            : 'Desktop / Laptop',
    browser: browserResolved.browser,
    browserBrands: browserResolved.brands || browserResolved.browser,
    userAgent: ua,
    language: navigator.language || 'en-US',
    languages: (navigator.languages || [navigator.language]).join(', '),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    cpuCores: navigator.hardwareConcurrency || 0,
    deviceMemoryGB: typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null,
    jsHeapLimitMB,
    jsHeapUsedMB,
    jsHeapTotalMB,
    gpuVendor: gl.vendor,
    gpuRenderer: gl.renderer,
    gpuClass: gl.gpuClass,
    webglVersion: gl.version,
    glslVersion: gl.glslVersion,
    webgpuSupported: webgpu.supported,
    webgpuAdapterInfo: webgpu.info,
    maxTextureSize: gl.maxTextureSize,
    maxRenderbufferSize: gl.maxRenderbufferSize,
    maxViewportDims: gl.maxViewportDims,
    maxTextureUnits: gl.maxTextureUnits,
    maxAnisotropy: gl.maxAnisotropy,
    isSoftwareRenderer: gl.isSoftware,
    screenWidth: window.screen.width,
    screenHeight: window.screen.height,
    physicalWidth: Math.round(window.screen.width * dpr),
    physicalHeight: Math.round(window.screen.height * dpr),
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
    availWidth: window.screen.availWidth,
    availHeight: window.screen.availHeight,
    devicePixelRatio: dpr,
    colorDepth: window.screen.colorDepth || 24,
    pixelDepth: window.screen.pixelDepth || 24,
    colorGamut: detectColorGamut(),
    hdrSupport,
    isExtendedDisplay: typeof screenExt === 'boolean' ? screenExt : null,
    pointerType,
    hoverCapable,
    estimatedRefreshHz: refresh.hz,
    measuredFrameMs: refresh.frameMs,
    maxTouchPoints: navigator.maxTouchPoints || 0,
    storageQuotaGB,
    storageUsageGB,
    storagePersisted,
    online: navigator.onLine,
    connectionType: conn?.type || 'unknown',
    effectiveType: conn?.effectiveType || 'unknown',
    downlinkMbps: typeof conn?.downlink === 'number' ? conn.downlink : null,
    rttMs: typeof conn?.rtt === 'number' ? conn.rtt : null,
    saveData: Boolean(conn?.saveData),
    batterySupported: typeof nav.getBattery === 'function',
    batteryLevelPct,
    batteryCharging,
    bluetoothSupported: Boolean(nav.bluetooth),
    usbSupported: Boolean(nav.usb),
    hidSupported: Boolean(nav.hid),
    serialSupported: Boolean(nav.serial),
    gamepadCount,
    mediaDevicesSupported: Boolean(navigator.mediaDevices?.getUserMedia),
    webWorkerSupported: typeof Worker !== 'undefined',
    sharedArrayBufferSupported: typeof SharedArrayBuffer !== 'undefined',
    wasmSupported: typeof WebAssembly !== 'undefined',
    offscreenCanvasSupported: typeof OffscreenCanvas !== 'undefined',
    secureContext: window.isSecureContext,
    audioSampleRateHz,
    audioBaseLatencyMs,
    audioInputCount,
    videoInputCount,
    audioOutputCount,
    audioInputLabels,
    videoInputLabels,
    deviceType: isMobile ? 'Mobile' : isTablet ? 'Tablet' : 'Desktop / Laptop',
    hardwareConcurrencySource: navigator.hardwareConcurrency
      ? 'navigator.hardwareConcurrency'
      : 'Unavailable',
    osSpecImportNote:
      'Browser sandboxes mask exact CPU model strings, physical DIMM slots/DDR speed, SSD SMART health, and motherboard serials. Use the built-in PowerShell/Terminal helper to pull those full native specs.',
  };
}

export function detectSystemIssues(
  specs: SystemSpecs,
  results: Record<Exclude<ModuleId, 'overview' | 'reports'>, ModuleResult>,
  batteryInfo?: { level: number; charging: boolean } | null
): DiagnosticIssue[] {
  const issues: DiagnosticIssue[] = [];

  if (!specs.online) {
    issues.push({
      id: 'offline',
      severity: 'critical',
      component: 'Network',
      title: 'Device is offline',
      detail: 'No active internet connection is reported by the browser.',
      recommendation: 'Check Wi-Fi toggle, Ethernet cable link LED, or router DHCP lease.',
    });
  }

  if (specs.isSoftwareRenderer) {
    issues.push({
      id: 'gpu-software',
      severity: 'warning',
      component: 'Graphics / GPU',
      title: 'Software rendering detected',
      detail: `Active renderer reported as "${specs.gpuRenderer}". Hardware acceleration may be disabled or GPU drivers missing.`,
      recommendation: 'Install vendor GPU drivers and verify hardware acceleration is enabled in browser settings.',
    });
  }

  if (specs.deviceMemoryGB !== null && specs.deviceMemoryGB <= 4) {
    issues.push({
      id: 'low-ram',
      severity: 'warning',
      component: 'Memory (RAM)',
      title: 'Low reported system memory',
      detail: `Browser reports approximately ${specs.deviceMemoryGB} GB RAM (Chromium caps this API at 8 GB for privacy).`,
      recommendation: 'Consider upgrading RAM if experiencing sluggish multitasking or heavy swapping.',
    });
  }

  if (specs.cpuCores > 0 && specs.cpuCores <= 2) {
    issues.push({
      id: 'low-cores',
      severity: 'warning',
      component: 'Processor (CPU)',
      title: 'Low logical core count',
      detail: `Only ${specs.cpuCores} logical CPU threads were reported.`,
      recommendation: 'Verify BIOS settings did not disable cores and check background startup load.',
    });
  }

  if (specs.audioInputCount === 0 && specs.mediaDevicesSupported) {
    issues.push({
      id: 'no-mic',
      severity: 'warning',
      component: 'Audio Input',
      title: 'No microphone detected',
      detail: 'Zero audio input devices returned by device enumeration.',
      recommendation: 'Verify headset/internal mic is enabled in OS Sound Settings and not muted by hardware switch.',
    });
  }

  if (specs.videoInputCount === 0 && specs.mediaDevicesSupported) {
    issues.push({
      id: 'no-cam',
      severity: 'info',
      component: 'Camera',
      title: 'No camera detected',
      detail: 'Zero video input devices returned by device enumeration.',
      recommendation: 'Check physical webcam privacy shutter, Fn camera key, or USB connection.',
    });
  }

  if (specs.rttMs !== null && specs.rttMs >= 200) {
    issues.push({
      id: 'high-rtt',
      severity: 'warning',
      component: 'Network',
      title: 'High baseline network latency',
      detail: `Estimated round-trip time is ${specs.rttMs} ms.`,
      recommendation: 'Move closer to the Wi-Fi access point or test using a wired LAN connection.',
    });
  }

  const batLevel =
    batteryInfo?.level ?? (specs.batteryLevelPct !== null ? specs.batteryLevelPct / 100 : null);
  const batCharging = batteryInfo?.charging ?? specs.batteryCharging ?? false;
  if (batLevel !== null && !batCharging && batLevel <= 0.2) {
    issues.push({
      id: 'low-battery',
      severity: 'warning',
      component: 'Battery & Power',
      title: 'Battery charge below 20%',
      detail: `Current charge is ${Math.round(batLevel * 100)}% and discharging.`,
      recommendation: 'Connect AC power before running CPU stress, GPU burn, or RAM diagnostics.',
    });
  }

  if (!specs.bluetoothSupported) {
    issues.push({
      id: 'bt-api-unavailable',
      severity: 'info',
      component: 'Bluetooth',
      title: 'Web Bluetooth API not supported in this browser',
      detail: 'Automated browser-side Bluetooth scanning requires Chrome, Edge, or Opera over HTTPS.',
      recommendation: 'Verify Bluetooth hardware directly in OS Device Manager / System Settings.',
    });
  }

  if (specs.estimatedRefreshHz !== null && specs.estimatedRefreshHz < 55) {
    issues.push({
      id: 'low-refresh',
      severity: 'warning',
      component: 'Display',
      title: `Low display refresh rate (${specs.estimatedRefreshHz} Hz)`,
      detail: `Measured median frame interval is ${specs.measuredFrameMs ?? '—'} ms, below standard 60 Hz.`,
      recommendation: 'Check OS Display Settings refresh rate and disable power-saving frame caps while plugged in.',
    });
  }

  if (!specs.secureContext) {
    issues.push({
      id: 'insecure-context',
      severity: 'warning',
      component: 'Browser Security',
      title: 'Non-HTTPS context detected',
      detail: 'Camera, microphone, Bluetooth, USB, and HID APIs require HTTPS or localhost.',
      recommendation: 'Open KenMark AIO Checker over HTTPS for complete hardware diagnostics.',
    });
  }

  for (const res of Object.values(results)) {
    if (res.status === 'fail') {
      issues.push({
        id: `mod-fail-${res.id}`,
        severity: 'critical',
        component: res.name,
        title: `${res.name} marked as Failed`,
        detail: res.notes || res.summary || 'Hardware check did not pass verification.',
        recommendation: 'Inspect physical component, reseat connectors, or replace faulty hardware module.',
      });
    } else if (res.status === 'warning') {
      issues.push({
        id: `mod-warn-${res.id}`,
        severity: 'warning',
        component: res.name,
        title: `${res.name} flagged with Warning`,
        detail: res.notes || res.summary || 'Minor anomaly observed during testing.',
        recommendation: 'Re-run module under normal thermal and power conditions to confirm behavior.',
      });
    }
  }

  return issues;
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${(bytes / Math.pow(k, i)).toFixed(i >= 2 ? 1 : 0)} ${sizes[i]}`;
}
