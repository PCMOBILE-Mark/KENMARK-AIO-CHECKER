import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { Flame, Square } from 'lucide-react';
import type { ModuleResult, SystemSpecs, TestStatus } from '../../types/diagnostics';
import { ModuleHeader } from '../shared/ModuleHeader';
import { MetricCell } from '../shared/MetricCell';

interface GpuBurnModuleProps {
  specs: SystemSpecs | null;
  result: ModuleResult;
  onUpdate: (patch: Partial<ModuleResult>) => void;
}

const VERT_SHADER = `
attribute vec2 a_pos;
void main() {
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const FRAG_SHADER = `
precision highp float;
uniform vec2 u_res;
uniform float u_time;
uniform int u_iters;

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * u_res) / min(u_res.x, u_res.y);
  vec3 ro = vec3(0.0, 0.0, u_time * 0.65);
  vec3 rd = normalize(vec3(uv, 1.35));

  float c = cos(u_time * 0.18), s = sin(u_time * 0.18);
  rd.xy = mat2(c, -s, s, c) * rd.xy;

  float t = 0.0;
  float glow = 0.0;
  vec3 col = vec3(0.02, 0.03, 0.06);

  for (int i = 0; i < 120; i++) {
    if (i >= u_iters) break;
    vec3 p = ro + rd * t;
    vec3 q = mod(p, 2.2) - 1.1;
    float d = length(q) - 0.42 + 0.08 * sin(p.x * 5.0 + u_time) * cos(p.y * 5.0 - u_time);
    float torus = length(vec2(length(q.xz) - 0.58, q.y)) - 0.11;
    d = min(d, torus);
    glow += 0.015 / (0.04 + abs(d));
    t += max(0.025, d * 0.65);
    if (t > 24.0) break;
  }

  vec3 tint = 0.5 + 0.5 * cos(vec3(0.0, 1.6, 3.2) + t * 0.35 + u_time * 0.4);
  col += tint * glow * 0.24;
  col = col / (1.0 + col);
  gl_FragColor = vec4(col, 1.0);
}
`;

export function GpuBurnModule({ specs, result, onUpdate }: GpuBurnModuleProps) {
  const [running, setRunning] = useState(false);
  const [complexity, setComplexity] = useState(64);
  const [scale, setScale] = useState(1);
  const [fps, setFps] = useState(0);
  const [avgFrameMs, setAvgFrameMs] = useState(0);
  const [low1PctFps, setLow1PctFps] = useState(0);
  const [gpixPerSec, setGpixPerSec] = useState(0);
  const [contextLost, setContextLost] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [history, setHistory] = useState<Array<{ t: string; fps: number; ms: number }>>([]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const glRef = useRef<WebGLRenderingContext | null>(null);
  const frameTimesRef = useRef<number[]>([]);
  const runningRef = useRef(false);

  const stopBurn = useCallback(() => {
    runningRef.current = false;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setRunning(false);
  }, []);

  useEffect(() => {
    return () => stopBurn();
  }, [stopBurn]);

  const startBurn = () => {
    setError(null);
    setContextLost(false);
    frameTimesRef.current = [];
    setHistory([]);
    setElapsedSec(0);

    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl =
      (canvas.getContext('webgl2', { antialias: false, powerPreference: 'high-performance' }) as WebGLRenderingContext | null) ||
      canvas.getContext('webgl', { antialias: false, powerPreference: 'high-performance' });
    if (!gl) {
      setError('WebGL is not supported or disabled in this browser.');
      return;
    }
    glRef.current = gl;

    const handleLost = (ev: Event) => {
      ev.preventDefault();
      setContextLost(true);
      stopBurn();
    };
    canvas.addEventListener('webglcontextlost', handleLost, { once: true });

    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type);
      if (!sh) return null;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        const msg = gl.getShaderInfoLog(sh) || 'Shader compile error';
        gl.deleteShader(sh);
        throw new Error(msg);
      }
      return sh;
    };

    try {
      const vs = compile(gl.VERTEX_SHADER, VERT_SHADER);
      const fs = compile(gl.FRAGMENT_SHADER, FRAG_SHADER);
      if (!vs || !fs) throw new Error('Failed to create shaders.');
      const prog = gl.createProgram();
      if (!prog) throw new Error('Failed to create program.');
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(prog) || 'Program link failed.');
      }
      gl.useProgram(prog);

      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
        gl.STATIC_DRAW
      );
      const posLoc = gl.getAttribLocation(prog, 'a_pos');
      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

      const resLoc = gl.getUniformLocation(prog, 'u_res');
      const timeLoc = gl.getUniformLocation(prog, 'u_time');
      const itersLoc = gl.getUniformLocation(prog, 'u_iters');

      const rect = canvas.getBoundingClientRect();
      const width = Math.max(320, Math.round(rect.width * scale));
      const height = Math.max(180, Math.round(rect.height * scale));
      canvas.width = width;
      canvas.height = height;
      gl.viewport(0, 0, width, height);

      runningRef.current = true;
      setRunning(true);

      const tStart = performance.now();
      let lastFrame = tStart;
      let lastStatUpdate = tStart;
      let windowFrames = 0;

      const loop = (now: number) => {
        if (!runningRef.current) return;
        const dt = now - lastFrame;
        lastFrame = now;
        if (dt > 0 && dt < 2000) {
          frameTimesRef.current.push(dt);
          if (frameTimesRef.current.length > 300) frameTimesRef.current.shift();
          windowFrames += 1;
        }

        const timeSec = (now - tStart) / 1000;
        gl.uniform2f(resLoc, width, height);
        gl.uniform1f(timeLoc, timeSec);
        gl.uniform1i(itersLoc, complexity);
        gl.drawArrays(gl.TRIANGLES, 0, 6);

        if (now - lastStatUpdate >= 500) {
          const spanSec = (now - lastStatUpdate) / 1000;
          const liveFps = Math.round(windowFrames / spanSec);
          const avgMs = frameTimesRef.current.length
            ? frameTimesRef.current.reduce((a, b) => a + b, 0) / frameTimesRef.current.length
            : 0;
          const sorted = [...frameTimesRef.current].sort((a, b) => b - a);
          const p99Ms = sorted[Math.floor(sorted.length * 0.01)] || avgMs;
          const low1 = p99Ms > 0 ? Math.round(1000 / p99Ms) : 0;
          const gpix = +((width * height * liveFps) / 1_000_000_000).toFixed(2);

          setFps(liveFps);
          setAvgFrameMs(+avgMs.toFixed(1));
          setLow1PctFps(low1);
          setGpixPerSec(gpix);
          setElapsedSec(Math.floor(timeSec));
          setHistory((prev) => [
            ...prev.slice(-39),
            { t: `${Math.floor(timeSec)}s`, fps: liveFps, ms: +avgMs.toFixed(1) },
          ]);

          windowFrames = 0;
          lastStatUpdate = now;
        }

        rafRef.current = requestAnimationFrame(loop);
      };

      rafRef.current = requestAnimationFrame(loop);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to initialize WebGL GPU test.');
      stopBurn();
    }
  };

  const handleSetStatus = (status: TestStatus) => {
    onUpdate({
      status,
      summary: `${fps} FPS · 1% Low ${low1PctFps} FPS · ${avgFrameMs} ms · ${contextLost ? 'Context Lost!' : 'Stable'}`,
      metrics: {
        'Peak/Last FPS': fps,
        '1% Low FPS': low1PctFps,
        'Frame Time': `${avgFrameMs} ms`,
        'Throughput': `${gpixPerSec} GPix/s`,
        'Context Lost': contextLost ? 'YES' : 'No',
      },
      testedAt: new Date().toISOString(),
    });
  };

  return (
    <div className="space-y-6">
      <ModuleHeader
        title="GPU Burn Test"
        description="Execute a live WebGL raymarching fragment shader to stress graphics cores, track frame-time spikes, and detect GPU driver resets or artifacts."
        status={result.status}
        onSetStatus={handleSetStatus}
        onReset={() => {
          stopBurn();
          setHistory([]);
          setFps(0);
          setLow1PctFps(0);
          setAvgFrameMs(0);
          setGpixPerSec(0);
          setContextLost(false);
          onUpdate({ status: 'untested', summary: 'Not tested yet', metrics: {}, testedAt: null });
        }}
        extraActions={
          running ? (
            <button
              type="button"
              onClick={stopBurn}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-rose-600 hover:bg-rose-500 text-white transition-colors whitespace-nowrap shrink-0"
            >
              <Square className="w-3.5 h-3.5" />
              Stop GPU Burn
            </button>
          ) : (
            <button
              type="button"
              onClick={startBurn}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-cyan-600 hover:bg-cyan-500 text-white transition-colors whitespace-nowrap shrink-0"
            >
              <Flame className="w-3.5 h-3.5" />
              Start GPU Burn
            </button>
          )
        }
      />

      {specs?.isSoftwareRenderer && (
        <div className="p-4 rounded-lg border border-amber-500/40 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-300">
          Warning: Active WebGL renderer is a software fallback ({specs.gpuRenderer}). FPS will be low because the CPU is rasterizing shaders.
        </div>
      )}

      {contextLost && (
        <div className="p-4 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300">
          Critical: WebGL context was lost during stress testing. This often indicates GPU driver timeout (TDR), unstable overclock, or thermal/hardware failure.
        </div>
      )}

      {error && (
        <div className="p-4 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Controls */}
      <div className="rounded-lg border border-slate-200 dark:border-[#222B3A] bg-white dark:bg-[#11161F] p-5 grid grid-cols-1 md:grid-cols-2 gap-5">
        <div>
          <div className="flex justify-between text-xs mb-1.5">
            <span className="font-medium text-slate-600 dark:text-slate-300">Shader Raymarch Steps</span>
            <span className="font-mono text-cyan-600 dark:text-cyan-400 tabular-nums">
              {complexity} iterations
            </span>
          </div>
          <input
            type="range"
            min={24}
            max={120}
            step={8}
            value={complexity}
            disabled={running}
            onChange={(e) => setComplexity(Number(e.target.value))}
            className="w-full accent-cyan-500"
          />
        </div>
        <div>
          <div className="flex justify-between text-xs mb-1.5">
            <span className="font-medium text-slate-600 dark:text-slate-300">Internal Render Scale</span>
            <span className="font-mono text-cyan-600 dark:text-cyan-400 tabular-nums">
              {scale}×
            </span>
          </div>
          <input
            type="range"
            min={0.5}
            max={2}
            step={0.25}
            value={scale}
            disabled={running}
            onChange={(e) => setScale(Number(e.target.value))}
            className="w-full accent-cyan-500"
          />
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 dark:bg-[#222B3A] border border-slate-200 dark:border-[#222B3A] rounded-lg overflow-hidden">
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell
            label="Live Frame Rate"
            value={fps}
            unit="FPS"
            sublabel={`Elapsed: ${elapsedSec}s`}
            tone="accent"
          />
        </div>
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell
            label="1% Low FPS"
            value={low1PctFps}
            unit="FPS"
            tone={low1PctFps > 0 && low1PctFps < 15 ? 'warning' : 'default'}
          />
        </div>
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell label="Avg Frame Time" value={avgFrameMs} unit="ms" />
        </div>
        <div className="bg-white dark:bg-[#11161F] p-4">
          <MetricCell label="Pixel Throughput" value={gpixPerSec} unit="GPix/s" />
        </div>
      </div>

      {/* Viewport + Frame chart */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-7 rounded-lg border border-slate-200 dark:border-[#222B3A] bg-[#06090F] overflow-hidden relative aspect-video">
          <canvas ref={canvasRef} className="w-full h-full block" />
          {!running && (
            <div className="absolute inset-0 flex items-center justify-center bg-[#06090F]/75 text-center p-6">
              <div>
                <Flame className="w-7 h-7 text-cyan-500 mx-auto mb-2" />
                <p className="text-xs text-slate-300">
                  {specs?.gpuRenderer || 'Click Start GPU Burn to launch the WebGL shader stress workload.'}
                </p>
              </div>
            </div>
          )}
        </div>

        <div className="xl:col-span-5 space-y-6">
          <section className="rounded-lg border border-slate-200 dark:border-[#222B3A] bg-white dark:bg-[#11161F] p-4 space-y-2">
            <h2 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Frame Rate Stability (FPS)
            </h2>
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={history}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#222B3A" opacity={0.4} />
                  <XAxis dataKey="t" hide />
                  <YAxis
                    width={36}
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
                    dataKey="fps"
                    stroke="#F59E0B"
                    strokeWidth={2}
                    dot={false}
                    isAnimationActive={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="rounded-lg border border-slate-200 dark:border-[#222B3A] bg-white dark:bg-[#11161F] p-4 space-y-2">
            <h2 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Technician Notes
            </h2>
            <textarea
              value={result.notes}
              onChange={(e) => onUpdate({ notes: e.target.value })}
              rows={3}
              placeholder="Watch for visual artifacting, green/pink squares, flickering, or driver crashes..."
              className="w-full rounded-md border border-slate-200 dark:border-[#2A3547] bg-slate-50 dark:bg-[#0D1117] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500"
            />
          </section>
        </div>
      </div>
    </div>
  );
}
