import { useCallback, useEffect, useRef, useState } from 'react';
import { Video, VideoOff, Camera, FlipHorizontal2, Grid3X3, Download } from 'lucide-react';
import type { ModuleResult, TestStatus } from '../../types/diagnostics';
import { ModuleHeader } from '../shared/ModuleHeader';
import { MetricCell } from '../shared/MetricCell';

interface CameraModuleProps {
  result: ModuleResult;
  onUpdate: (patch: Partial<ModuleResult>) => void;
}

interface Snapshot {
  id: number;
  url: string;
  label: string;
}

export function CameraModule({ result, onUpdate }: CameraModuleProps) {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [active, setActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mirror, setMirror] = useState(true);
  const [showGrid, setShowGrid] = useState(false);
  const [resolution, setResolution] = useState('—');
  const [fps, setFps] = useState<number | null>(null);
  const [avgLuma, setAvgLuma] = useState<number | null>(null);
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const histCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sampleTimerRef = useRef<number | null>(null);
  const snapSeqRef = useRef(1);

  const refreshDevices = useCallback(async () => {
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const cams = list.filter((d) => d.kind === 'videoinput');
      setDevices(cams);
      if (cams.length > 0 && !selectedDeviceId) {
        setSelectedDeviceId(cams[0].deviceId);
      }
    } catch {
      // Ignore
    }
  }, [selectedDeviceId]);

  const stopCamera = useCallback(() => {
    if (sampleTimerRef.current !== null) {
      window.clearInterval(sampleTimerRef.current);
      sampleTimerRef.current = null;
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setActive(false);
  }, []);

  useEffect(() => {
    refreshDevices();
    return () => stopCamera();
  }, [refreshDevices, stopCamera]);

  const startCamera = async () => {
    setError(null);
    stopCamera();
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Camera API is unavailable in this browser or context.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: selectedDeviceId
          ? { deviceId: { exact: selectedDeviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }
          : { width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      streamRef.current = stream;
      const track = stream.getVideoTracks()[0];
      const settings = track.getSettings();
      if (settings.width && settings.height) {
        setResolution(`${settings.width}×${settings.height}`);
      }
      if (settings.frameRate) {
        setFps(Math.round(settings.frameRate));
      }

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setActive(true);
      await refreshDevices();

      // Sample brightness histogram periodically
      const sampler = document.createElement('canvas');
      sampler.width = 160;
      sampler.height = 90;
      const sCtx = sampler.getContext('2d', { willReadFrequently: true });

      sampleTimerRef.current = window.setInterval(() => {
        const video = videoRef.current;
        if (!video || !sCtx || video.readyState < 2) return;
        setResolution(`${video.videoWidth}×${video.videoHeight}`);
        sCtx.drawImage(video, 0, 0, 160, 90);
        const data = sCtx.getImageData(0, 0, 160, 90).data;
        const bins = new Uint32Array(32);
        let lumaSum = 0;
        const pixelCount = data.length / 4;
        for (let i = 0; i < data.length; i += 4) {
          const luma = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          lumaSum += luma;
          const b = Math.min(31, Math.floor((luma / 256) * 32));
          bins[b] += 1;
        }
        setAvgLuma(Math.round(lumaSum / pixelCount));

        const hc = histCanvasRef.current;
        if (hc) {
          const ctx = hc.getContext('2d');
          if (ctx) {
            const w = hc.width;
            const h = hc.height;
            ctx.fillStyle = '#0D1117';
            ctx.fillRect(0, 0, w, h);
            let maxBin = 1;
            for (let i = 0; i < 32; i++) if (bins[i] > maxBin) maxBin = bins[i];
            const bw = w / 32;
            for (let i = 0; i < 32; i++) {
              const bh = Math.max(2, (bins[i] / maxBin) * (h - 8));
              ctx.fillStyle = '#22D3EE';
              ctx.fillRect(i * bw + 1, h - bh, bw - 2, bh);
            }
          }
        }
      }, 300);
    } catch (err) {
      setError(
        err instanceof Error
          ? `Could not access camera: ${err.message}`
          : 'Camera permission denied, shutter closed, or device unavailable.'
      );
    }
  };

  const captureSnapshot = () => {
    const video = videoRef.current;
    if (!video || !active) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    if (mirror) {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL('image/png');
    setSnapshots((prev) => [
      { id: snapSeqRef.current++, url, label: `${canvas.width}×${canvas.height}` },
      ...prev.slice(0, 5),
    ]);
  };

  const handleSetStatus = (status: TestStatus) => {
    onUpdate({
      status,
      summary: `${resolution} · ${fps ? `${fps} FPS` : 'FPS n/a'} · ${snapshots.length} snapshot(s)`,
      metrics: {
        Resolution: resolution,
        'Frame Rate': fps ? `${fps} FPS` : 'n/a',
        'Avg Brightness': avgLuma !== null ? `${avgLuma}/255` : 'n/a',
        Snapshots: snapshots.length,
      },
      testedAt: new Date().toISOString(),
    });
  };

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="Camera Tester"
        description="Verify webcam picture quality, physical shutter state, native resolution, exposure histogram, and capture diagnostic PNG snapshots."
        status={result.status}
        onSetStatus={handleSetStatus}
        onReset={() => {
          stopCamera();
          setSnapshots([]);
          setAvgLuma(null);
          onUpdate({ status: 'untested', summary: 'Not tested yet', metrics: {}, testedAt: null });
        }}
        extraActions={
          active ? (
            <button
              type="button"
              onClick={stopCamera}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-rose-600 hover:bg-rose-500 text-white transition-colors whitespace-nowrap shrink-0"
            >
              <VideoOff className="w-3.5 h-3.5" />
              Stop Camera
            </button>
          ) : (
            <button
              type="button"
              onClick={startCamera}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-cyan-600 hover:bg-cyan-500 text-white transition-colors whitespace-nowrap shrink-0"
            >
              <Video className="w-3.5 h-3.5" />
              Start Camera
            </button>
          )
        }
      />

      {error && (
        <div className="p-4 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Controls Bar */}
      <div className="rounded-lg border border-slate-200 dark:border-[#222B3A] bg-white dark:bg-[#11161F] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-1 min-w-[240px]">
          <label htmlFor="cam-select" className="text-xs font-medium text-slate-500 dark:text-slate-400 shrink-0">
            Video Device
          </label>
          <select
            id="cam-select"
            value={selectedDeviceId}
            onChange={(e) => setSelectedDeviceId(e.target.value)}
            className="flex-1 min-w-0 max-w-md rounded-md border border-slate-200 dark:border-[#2A3547] bg-slate-50 dark:bg-[#0D1117] px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500"
          >
            {devices.length === 0 ? (
              <option value="">Default Camera (grant permission to list)</option>
            ) : (
              devices.map((d, i) => (
                <option key={d.deviceId || i} value={d.deviceId}>
                  {d.label || `Camera ${i + 1}`}
                </option>
              ))
            )}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMirror((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
              mirror
                ? 'border-cyan-500/60 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300'
                : 'border-slate-200 dark:border-[#2A3547] text-slate-600 dark:text-slate-300'
            }`}
          >
            <FlipHorizontal2 className="w-3.5 h-3.5" />
            Mirror
          </button>
          <button
            type="button"
            onClick={() => setShowGrid((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
              showGrid
                ? 'border-cyan-500/60 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300'
                : 'border-slate-200 dark:border-[#2A3547] text-slate-600 dark:text-slate-300'
            }`}
          >
            <Grid3X3 className="w-3.5 h-3.5" />
            Focus Grid
          </button>
          <button
            type="button"
            onClick={captureSnapshot}
            disabled={!active}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-slate-800 dark:bg-slate-200 text-white dark:text-slate-900 hover:opacity-90 disabled:opacity-40 transition-opacity"
          >
            <Camera className="w-3.5 h-3.5" />
            Snapshot
          </button>
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 dark:bg-[#222B3A] border border-slate-200 dark:border-[#222B3A] rounded-lg overflow-hidden">
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell label="Active Resolution" value={resolution} tone="accent" />
        </div>
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell label="Frame Rate" value={fps ?? '—'} unit={fps ? 'FPS' : undefined} />
        </div>
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell
            label="Mean Luminance"
            value={avgLuma ?? '—'}
            unit={avgLuma !== null ? '/ 255' : undefined}
            sublabel={avgLuma !== null && avgLuma < 15 ? 'Very dark — check privacy shutter' : 'Exposure sample'}
            tone={avgLuma !== null && avgLuma < 15 ? 'warning' : 'default'}
          />
        </div>
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell label="Captured Snapshots" value={snapshots.length} />
        </div>
      </div>

      {/* Preview + Histogram */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-8 relative rounded-lg border border-slate-200 dark:border-[#222B3A] bg-[#070A0F] overflow-hidden aspect-video flex items-center justify-center">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`w-full h-full object-cover ${mirror ? '-scale-x-100' : ''} ${active ? 'block' : 'hidden'}`}
          />
          {!active && (
            <div className="text-center px-6 space-y-2">
              <VideoOff className="w-8 h-8 text-slate-600 mx-auto" />
              <p className="text-xs text-slate-400">
                Click &ldquo;Start Camera&rdquo; to request browser permission and inspect the live feed.
              </p>
            </div>
          )}
          {active && showGrid && (
            <div className="absolute inset-0 pointer-events-none grid grid-cols-3 grid-rows-3">
              {Array.from({ length: 9 }).map((_, i) => (
                <div key={i} className="border border-cyan-400/35" />
              ))}
            </div>
          )}
        </div>

        <div className="xl:col-span-4 space-y-6">
          <section className="rounded-lg border border-slate-200 dark:border-[#222B3A] bg-white dark:bg-[#11161F] p-4 space-y-2">
            <h2 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Luminance Histogram
            </h2>
            <canvas
              ref={histCanvasRef}
              width={320}
              height={110}
              className="w-full h-28 rounded bg-[#0D1117] border border-slate-200 dark:border-[#1E2633]"
            />
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              A flat bar on the far left indicates a closed privacy shutter, taped lens, or blocked sensor.
            </p>
          </section>

          <section className="rounded-lg border border-slate-200 dark:border-[#222B3A] bg-white dark:bg-[#11161F] p-4 space-y-2">
            <h2 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Technician Notes
            </h2>
            <textarea
              value={result.notes}
              onChange={(e) => onUpdate({ notes: e.target.value })}
              rows={4}
              placeholder="Note focus sharpness, dead sensor pixels, color cast, or shutter defects..."
              className="w-full rounded-md border border-slate-200 dark:border-[#2A3547] bg-slate-50 dark:bg-[#0D1117] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500"
            />
          </section>
        </div>
      </div>

      {/* Snapshots strip */}
      {snapshots.length > 0 && (
        <section className="rounded-lg border border-slate-200 dark:border-[#222B3A] bg-white dark:bg-[#11161F] p-4 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Test Snapshots
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
            {snapshots.map((snap) => (
              <div key={snap.id} className="rounded border border-slate-200 dark:border-[#222B3A] overflow-hidden">
                <img src={snap.url} alt={`Camera snapshot ${snap.id}`} className="w-full aspect-video object-cover" />
                <div className="px-2 py-1.5 flex items-center justify-between text-[11px] bg-slate-50 dark:bg-[#141A24]">
                  <span className="font-mono text-slate-500">{snap.label}</span>
                  <a
                    href={snap.url}
                    download={`kenmark-cam-${snap.id}.png`}
                    className="text-cyan-600 dark:text-cyan-400 hover:underline inline-flex items-center gap-0.5"
                  >
                    <Download className="w-3 h-3" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
