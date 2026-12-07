import { Camera, Film, Image as ImageIcon, RotateCcw } from 'lucide-react';
import type { InferenceBackend } from '../lib/detector';

export type InputMode = 'camera' | 'video' | 'image';
export type ModelStatus = 'loading' | 'ready' | 'error';

interface HeaderBarProps {
  modelStatus: ModelStatus;
  loadProgress: number;
  backend: InferenceBackend | null;
  modelError: string | null;
  inferenceMs: number | null;
  fps: number;
  mode: InputMode;
  onModeChange: (mode: InputMode) => void;
  onResetSession: () => void;
}

const MODE_ITEMS: Array<{ id: InputMode; label: string; Icon: typeof Camera }> = [
  { id: 'camera', label: 'Live Camera', Icon: Camera },
  { id: 'video', label: 'Video File', Icon: Film },
  { id: 'image', label: 'Image Test', Icon: ImageIcon },
];

export function HeaderBar({
  modelStatus,
  loadProgress,
  backend,
  modelError,
  inferenceMs,
  fps,
  mode,
  onModeChange,
  onResetSession,
}: HeaderBarProps) {
  const overBudget = inferenceMs !== null && inferenceMs > 33.3;

  return (
    <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#090B0E]/85 px-4 py-3 backdrop-blur-xl lg:px-6">
      <div className="mx-auto flex max-w-[1680px] flex-wrap items-center justify-between gap-3">
        {/* Brand & Model Status */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-2.5 w-2.5 rounded-full bg-cyan-400 shadow-[0_0_10px_rgba(34,211,238,0.65)]" />
            <div>
              <h1 className="text-sm font-semibold tracking-tight text-zinc-100 sm:text-base">
                Waste Segregation Telemetry
              </h1>
              <p className="font-mono-tabular text-[11px] text-zinc-400">
                YOLO26s · 640×640 · NMS-Free ONNX
              </p>
            </div>
          </div>

          <div className="h-5 w-px bg-white/10 hidden sm:block" />

          {/* Model Status Pill */}
          {modelStatus === 'loading' && (
            <div className="flex items-center gap-2.5 rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-1.5">
              <span className="h-2 w-2 animate-pulse rounded-full bg-amber-400" />
              <span className="font-mono-tabular text-xs text-amber-200">
                Loading Model {loadProgress}%
              </span>
              <div className="h-1.5 w-20 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full bg-amber-400 transition-all duration-150"
                  style={{ width: `${Math.max(4, loadProgress)}%` }}
                />
              </div>
            </div>
          )}

          {modelStatus === 'ready' && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              <span className="font-mono-tabular text-xs font-medium text-emerald-300">
                Ready [{backend ?? 'WASM'}]
              </span>
            </div>
          )}

          {modelStatus === 'error' && (
            <div
              className="flex items-center gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1"
              title={modelError ?? 'Model load error'}
            >
              <span className="h-2 w-2 rounded-full bg-rose-400" />
              <span className="font-mono-tabular text-xs font-medium text-rose-300">
                Model Error
              </span>
            </div>
          )}

          {/* Live Telemetry Pills */}
          <div className="flex items-center gap-2">
            <div
              className={`rounded-lg border px-2.5 py-1 font-mono-tabular text-xs ${
                overBudget
                  ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                  : 'border-white/10 bg-white/[0.03] text-zinc-300'
              }`}
              title="Inference latency vs 33.3ms (30 FPS) frame budget"
            >
              <span className="text-zinc-500">Infer </span>
              <span>{inferenceMs !== null ? `${inferenceMs.toFixed(1)}ms` : '--'}</span>
              <span className="text-zinc-500"> / 33.3ms</span>
            </div>

            <div className="rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 font-mono-tabular text-xs text-zinc-300">
              <span className="text-zinc-500">FPS </span>
              <span>{fps > 0 ? fps.toFixed(1) : '--'}</span>
            </div>
          </div>
        </div>

        {/* Mode Segmented Control & Session Reset */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div
            role="tablist"
            aria-label="Input mode"
            className="inline-flex rounded-lg border border-white/10 bg-black/40 p-1"
          >
            {MODE_ITEMS.map(({ id, label, Icon }) => {
              const active = mode === id;
              return (
                <button
                  key={id}
                  role="tab"
                  aria-selected={active}
                  type="button"
                  onClick={() => onModeChange(id)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-white/12 text-white shadow-sm'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onResetSession}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:border-white/20 hover:bg-white/[0.08] hover:text-white cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset Session</span>
          </button>
        </div>
      </div>
    </header>
  );
}
