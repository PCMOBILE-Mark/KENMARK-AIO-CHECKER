import { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Square, CircleDot, Play } from 'lucide-react';
import type { ModuleResult, TestStatus } from '../../types/diagnostics';
import { ModuleHeader } from '../shared/ModuleHeader';
import { MetricCell } from '../shared/MetricCell';

interface MicrophoneModuleProps {
  result: ModuleResult;
  onUpdate: (patch: Partial<ModuleResult>) => void;
}

export function MicrophoneModule({ result, onUpdate }: MicrophoneModuleProps) {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [active, setActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rmsDb, setRmsDb] = useState(-60);
  const [peakDb, setPeakDb] = useState(-60);
  const [sampleRate, setSampleRate] = useState<number | null>(null);
  const [channelCount, setChannelCount] = useState<number | null>(null);
  const [maxPeakDb, setMaxPeakDb] = useState(-60);
  const [recording, setRecording] = useState(false);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const waveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fftCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordTimerRef = useRef<number | null>(null);

  const refreshDevices = useCallback(async () => {
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const inputs = list.filter((d) => d.kind === 'audioinput');
      setDevices(inputs);
      if (inputs.length > 0 && !selectedDeviceId) {
        setSelectedDeviceId(inputs[0].deviceId);
      }
    } catch {
      // Ignore enumeration errors before permission
    }
  }, [selectedDeviceId]);

  const stopStream = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (recordTimerRef.current !== null) {
      window.clearTimeout(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setRecording(false);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
      audioCtxRef.current.close().catch(() => {});
    }
    audioCtxRef.current = null;
    analyserRef.current = null;
    setActive(false);
  }, []);

  useEffect(() => {
    refreshDevices();
    return () => {
      stopStream();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return () => {
      if (recordedUrl) URL.revokeObjectURL(recordedUrl);
    };
  }, [recordedUrl]);

  const drawLoop = useCallback(() => {
    const analyser = analyserRef.current;
    if (!analyser) return;

    const timeData = new Float32Array(analyser.fftSize);
    analyser.getFloatTimeDomainData(timeData);

    let sumSq = 0;
    let peak = 0;
    for (let i = 0; i < timeData.length; i++) {
      const v = timeData[i];
      sumSq += v * v;
      const av = Math.abs(v);
      if (av > peak) peak = av;
    }
    const rms = Math.sqrt(sumSq / timeData.length);
    const dbRms = Math.max(-60, Math.round(20 * Math.log10(Math.max(rms, 1e-6))));
    const dbPeak = Math.max(-60, Math.round(20 * Math.log10(Math.max(peak, 1e-6))));

    setRmsDb(dbRms);
    setPeakDb(dbPeak);
    setMaxPeakDb((prev) => Math.max(prev, dbPeak));

    // Waveform canvas
    const wc = waveCanvasRef.current;
    if (wc) {
      const ctx = wc.getContext('2d');
      if (ctx) {
        const w = wc.width;
        const h = wc.height;
        ctx.fillStyle = '#0D1117';
        ctx.fillRect(0, 0, w, h);

        ctx.strokeStyle = 'rgba(34, 43, 58, 0.7)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, h / 2);
        ctx.lineTo(w, h / 2);
        ctx.stroke();

        ctx.strokeStyle = '#22D3EE';
        ctx.lineWidth = 2;
        ctx.beginPath();
        const step = w / timeData.length;
        for (let i = 0; i < timeData.length; i++) {
          const x = i * step;
          const y = h / 2 - timeData[i] * (h * 0.44);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }

    // FFT spectrum canvas
    const fc = fftCanvasRef.current;
    if (fc) {
      const ctx = fc.getContext('2d');
      if (ctx) {
        const bins = new Uint8Array(analyser.frequencyBinCount);
        analyser.getByteFrequencyData(bins);
        const w = fc.width;
        const h = fc.height;
        ctx.fillStyle = '#0D1117';
        ctx.fillRect(0, 0, w, h);

        const bars = 64;
        const binStep = Math.max(1, Math.floor(bins.length / bars));
        const barW = w / bars;
        for (let i = 0; i < bars; i++) {
          const val = bins[i * binStep] / 255;
          const barH = Math.max(2, val * (h - 12));
          ctx.fillStyle = val > 0.8 ? '#F59E0B' : val > 0.5 ? '#22D3EE' : '#0E7490';
          ctx.fillRect(i * barW + 1, h - barH, barW - 2, barH);
        }
      }
    }

    rafRef.current = requestAnimationFrame(drawLoop);
  }, []);

  const startMic = async () => {
    setError(null);
    stopStream();
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Microphone API is unavailable in this browser or context.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: selectedDeviceId
          ? { deviceId: { exact: selectedDeviceId }, echoCancellation: false, noiseSuppression: false }
          : { echoCancellation: false, noiseSuppression: false },
      });
      streamRef.current = stream;
      const track = stream.getAudioTracks()[0];
      const settings = track.getSettings();
      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      setSampleRate(settings.sampleRate ?? ctx.sampleRate);
      setChannelCount(settings.channelCount ?? 1);

      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.72;
      source.connect(analyser);
      analyserRef.current = analyser;

      setActive(true);
      setMaxPeakDb(-60);
      await refreshDevices();
      drawLoop();
    } catch (err) {
      setError(
        err instanceof Error
          ? `Could not access microphone: ${err.message}`
          : 'Microphone permission denied or device unavailable.'
      );
    }
  };

  const recordLoopback = () => {
    if (!streamRef.current || recording) return;
    if (recordedUrl) {
      URL.revokeObjectURL(recordedUrl);
      setRecordedUrl(null);
    }
    const chunks: Blob[] = [];
    try {
      const recorder = new MediaRecorder(streamRef.current);
      recorderRef.current = recorder;
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        setRecordedUrl(URL.createObjectURL(blob));
        setRecording(false);
      };
      recorder.start();
      setRecording(true);
      recordTimerRef.current = window.setTimeout(() => {
        if (recorder.state !== 'inactive') recorder.stop();
      }, 4000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start audio recording.');
    }
  };

  const handleSetStatus = (status: TestStatus) => {
    onUpdate({
      status,
      summary: `Peak ${maxPeakDb} dB · ${sampleRate ? `${sampleRate} Hz` : 'Rate n/a'} · ${channelCount ?? '?'} ch`,
      metrics: {
        'Peak Captured': `${maxPeakDb} dB`,
        'Sample Rate': sampleRate ? `${sampleRate} Hz` : 'n/a',
        'Channels': channelCount ?? 'n/a',
      },
      testedAt: new Date().toISOString(),
    });
  };

  const levelPct = Math.max(0, Math.min(100, ((rmsDb + 60) / 60) * 100));
  const peakPct = Math.max(0, Math.min(100, ((peakDb + 60) / 60) * 100));

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="Microphone Tester"
        description="Test live audio input with real-time oscilloscope waveform, FFT frequency bars, peak dB monitoring, and 4-second loopback playback."
        status={result.status}
        onSetStatus={handleSetStatus}
        onReset={() => {
          stopStream();
          setMaxPeakDb(-60);
          setRmsDb(-60);
          setPeakDb(-60);
          onUpdate({ status: 'untested', summary: 'Not tested yet', metrics: {}, testedAt: null });
        }}
        extraActions={
          active ? (
            <button
              type="button"
              onClick={stopStream}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-rose-600 hover:bg-rose-500 text-white transition-colors whitespace-nowrap shrink-0"
            >
              <MicOff className="w-3.5 h-3.5" />
              Stop Mic
            </button>
          ) : (
            <button
              type="button"
              onClick={startMic}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-cyan-600 hover:bg-cyan-500 text-white transition-colors whitespace-nowrap shrink-0"
            >
              <Mic className="w-3.5 h-3.5" />
              Start Microphone
            </button>
          )
        }
      />

      {error && (
        <div className="p-4 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Device selector & Loopback control */}
      <div className="rounded-lg border border-slate-200 dark:border-[#222B3A] bg-white dark:bg-[#11161F] p-4 flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
        <div className="flex items-center gap-3 flex-1 min-w-0">
          <label htmlFor="mic-select" className="text-xs font-medium text-slate-500 dark:text-slate-400 shrink-0">
            Input Device
          </label>
          <select
            id="mic-select"
            value={selectedDeviceId}
            onChange={(e) => setSelectedDeviceId(e.target.value)}
            className="flex-1 min-w-0 max-w-md rounded-md border border-slate-200 dark:border-[#2A3547] bg-slate-50 dark:bg-[#0D1117] px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500"
          >
            {devices.length === 0 ? (
              <option value="">Default Microphone (grant permission to list)</option>
            ) : (
              devices.map((d, i) => (
                <option key={d.deviceId || i} value={d.deviceId}>
                  {d.label || `Microphone ${i + 1}`}
                </option>
              ))
            )}
          </select>
        </div>

        <button
          type="button"
          onClick={recordLoopback}
          disabled={!active || recording}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-slate-200 dark:border-[#2A3547] bg-slate-50 dark:bg-[#161D29] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E2736] disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
        >
          {recording ? (
            <>
              <Square className="w-3.5 h-3.5 text-rose-500" />
              Recording 4s...
            </>
          ) : (
            <>
              <CircleDot className="w-3.5 h-3.5 text-rose-500" />
              Record 4s Test Clip
            </>
          )}
        </button>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 dark:bg-[#222B3A] border border-slate-200 dark:border-[#222B3A] rounded-lg overflow-hidden">
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell label="Live RMS Level" value={rmsDb} unit="dBFS" tone="accent" />
        </div>
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell
            label="Session Max Peak"
            value={maxPeakDb}
            unit="dBFS"
            tone={maxPeakDb > -3 ? 'warning' : maxPeakDb > -45 ? 'pass' : 'default'}
            sublabel={maxPeakDb > -3 ? 'Near clipping threshold' : maxPeakDb > -45 ? 'Signal verified' : 'Speak near mic'}
          />
        </div>
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell label="Sample Rate" value={sampleRate ?? '—'} unit={sampleRate ? 'Hz' : undefined} />
        </div>
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell label="Channels" value={channelCount ?? '—'} />
        </div>
      </div>

      {/* Level Meter Bar */}
      <div className="rounded-lg border border-slate-200 dark:border-[#222B3A] bg-white dark:bg-[#11161F] p-5 space-y-2.5">
        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>Input Gain Meter</span>
          <span className="font-mono tabular-nums">
            RMS {rmsDb} dB · Peak {peakDb} dB
          </span>
        </div>
        <div className="relative h-4 rounded bg-slate-200 dark:bg-[#0D1117] overflow-hidden border border-slate-300/60 dark:border-[#222B3A]">
          <div
            className={`h-full transition-[width] duration-75 ${
              peakDb > -3 ? 'bg-amber-500' : 'bg-cyan-500'
            }`}
            style={{ width: `${levelPct}%` }}
          />
          <div
            className="absolute top-0 bottom-0 w-0.5 bg-white"
            style={{ left: `${peakPct}%` }}
          />
        </div>
        <div className="flex justify-between font-mono text-[10px] text-slate-400 tabular-nums">
          <span>-60 dB</span>
          <span>-40 dB</span>
          <span>-20 dB</span>
          <span>-6 dB</span>
          <span>0 dB</span>
        </div>
      </div>

      {/* Visualizers */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-lg border border-slate-200 dark:border-[#222B3A] bg-white dark:bg-[#11161F] p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
            Time-Domain Waveform (Oscilloscope)
          </div>
          <canvas
            ref={waveCanvasRef}
            width={640}
            height={180}
            className="w-full h-44 rounded bg-[#0D1117] border border-slate-200 dark:border-[#1E2633]"
          />
        </section>
        <section className="rounded-lg border border-slate-200 dark:border-[#222B3A] bg-white dark:bg-[#11161F] p-4">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
            Frequency Spectrum (FFT)
          </div>
          <canvas
            ref={fftCanvasRef}
            width={640}
            height={180}
            className="w-full h-44 rounded bg-[#0D1117] border border-slate-200 dark:border-[#1E2633]"
          />
        </section>
      </div>

      {/* Playback & Notes */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-6 rounded-lg border border-slate-200 dark:border-[#222B3A] bg-white dark:bg-[#11161F] p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <Play className="w-4 h-4 text-cyan-500" />
            Loopback Playback
          </div>
          {recordedUrl ? (
            <audio src={recordedUrl} controls className="w-full" />
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Start the microphone and click &ldquo;Record 4s Test Clip&rdquo; to verify clarity, static, hum, and background noise.
            </p>
          )}
        </section>
        <section className="lg:col-span-6 rounded-lg border border-slate-200 dark:border-[#222B3A] bg-white dark:bg-[#11161F] p-5 space-y-2.5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Technician Notes
          </h2>
          <textarea
            value={result.notes}
            onChange={(e) => onUpdate({ notes: e.target.value })}
            rows={3}
            placeholder="Note static/crackling, low gain, muted hardware switch, or distorted audio..."
            className="w-full rounded-md border border-slate-200 dark:border-[#2A3547] bg-slate-50 dark:bg-[#0D1117] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500"
          />
        </section>
      </div>
    </div>
  );
}
