import { useEffect, useRef, useState, type DragEvent, type PointerEvent } from 'react';
import {
  AlertTriangle,
  Camera,
  CameraOff,
  FileUp,
  Pause,
  Play,
  RefreshCw,
  Upload,
} from 'lucide-react';
import {
  BIN_METADATA,
  BIN_ORDER,
  CLASS_DISPLAY_NAMES,
  type BinId,
} from '../lib/modelConfig';
import type { Detection } from '../lib/detector';
import type { TriggerDirection } from '../lib/tracker';
import type { InputMode, ModelStatus } from './HeaderBar';

interface ViewportStageProps {
  mode: InputMode;
  modelStatus: ModelStatus;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  imageRef: React.RefObject<HTMLImageElement | null>;
  overlayCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  cameraActive: boolean;
  facingMode: 'environment' | 'user';
  cameraError: string | null;
  videoUrl: string | null;
  videoName: string | null;
  videoPlaying: boolean;
  imageUrl: string | null;
  imageName: string | null;
  imageDetections: Detection[];
  triggerXRatio: number;
  triggerDirection: TriggerDirection;
  onStartCamera: () => void;
  onStopCamera: () => void;
  onToggleFacingMode: () => void;
  onSelectVideoFile: (file: File) => void;
  onToggleVideoPlay: () => void;
  onClearVideo: () => void;
  onVideoEndedOrSeeked: () => void;
  onSelectImageFile: (file: File) => void;
  onClearImage: () => void;
  onImageLoaded: () => void;
  onTriggerXChange: (ratio: number) => void;
  onTriggerDirectionChange: (dir: TriggerDirection) => void;
  onRedrawOverlay: () => void;
}

export function ViewportStage({
  mode,
  modelStatus,
  videoRef,
  imageRef,
  overlayCanvasRef,
  cameraActive,
  facingMode,
  cameraError,
  videoUrl,
  videoName,
  videoPlaying,
  imageUrl,
  imageName,
  imageDetections,
  triggerXRatio,
  triggerDirection,
  onStartCamera,
  onStopCamera,
  onToggleFacingMode,
  onSelectVideoFile,
  onToggleVideoPlay,
  onClearVideo,
  onVideoEndedOrSeeked,
  onSelectImageFile,
  onClearImage,
  onImageLoaded,
  onTriggerXChange,
  onTriggerDirectionChange,
  onRedrawOverlay,
}: ViewportStageProps) {
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const stageBoxRef = useRef<HTMLDivElement | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [draggingGate, setDraggingGate] = useState(false);
  const [nearGate, setNearGate] = useState(false);

  // Keep overlay canvas crisp on viewport resize
  useEffect(() => {
    const el = stageBoxRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      onRedrawOverlay();
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [onRedrawOverlay]);

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;

    if (mode === 'video') {
      onSelectVideoFile(file);
    } else if (mode === 'image') {
      onSelectImageFile(file);
    }
  };

  const handlePointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    if (mode === 'image') return;
    const canvas = overlayCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0) return;

    const clickRatio = (e.clientX - rect.left) / rect.width;
    const gatePixelDelta = Math.abs(clickRatio - triggerXRatio) * rect.width;
    if (gatePixelDelta <= 18) {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDraggingGate(true);
    }
  };

  const handlePointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (mode === 'image') return;
    const canvas = overlayCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0) return;

    const ratio = (e.clientX - rect.left) / rect.width;
    if (draggingGate) {
      const clamped = Math.max(0.15, Math.min(0.85, ratio));
      onTriggerXChange(Number(clamped.toFixed(2)));
    } else {
      const gatePixelDelta = Math.abs(ratio - triggerXRatio) * rect.width;
      setNearGate(gatePixelDelta <= 14);
    }
  };

  const handlePointerUp = (e: PointerEvent<HTMLCanvasElement>) => {
    if (draggingGate) {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      setDraggingGate(false);
    }
  };

  const imageBinSummary = imageDetections.reduce<Partial<Record<BinId, number>>>((acc, det) => {
    acc[det.bin] = (acc[det.bin] ?? 0) + 1;
    return acc;
  }, {});

  const showMediaElement =
    (mode === 'camera' && cameraActive) ||
    (mode === 'video' && Boolean(videoUrl)) ||
    (mode === 'image' && Boolean(imageUrl));

  return (
    <div className="flex flex-col gap-4">
      {/* Main Media Stage Card */}
      <section className="glass-panel flex flex-col overflow-hidden rounded-xl">
        {/* Stage Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-white/[0.07] px-4 py-2.5">
          <div className="flex items-center gap-2">
            <span className="font-mono-tabular text-xs font-medium uppercase tracking-wider text-zinc-400">
              {mode === 'camera' && 'Live Optical Feed'}
              {mode === 'video' && (videoName ? `Stream · ${videoName}` : 'Video Playback Stream')}
              {mode === 'image' && (imageName ? `Frame · ${imageName}` : 'Single-Frame Inspector')}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {mode !== 'image' && (
              <div className="hidden sm:flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.02] px-2.5 py-1 text-[11px] text-zinc-400">
                <span>Gate:</span>
                <span className="font-mono-tabular text-cyan-300">
                  {Math.round(triggerXRatio * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onTriggerDirectionChange(triggerDirection === 'ltr' ? 'rtl' : 'ltr')
                  }
                  className="ml-1 rounded bg-white/[0.06] px-1.5 py-0.5 font-mono-tabular text-[10px] text-zinc-200 hover:bg-white/15 cursor-pointer"
                  title="Toggle crossing direction"
                >
                  {triggerDirection === 'ltr' ? 'L -> R' : 'R -> L'}
                </button>
              </div>
            )}

            {mode === 'camera' && (
              <>
                <button
                  type="button"
                  onClick={onToggleFacingMode}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/[0.08] cursor-pointer"
                  title="Switch front/rear camera"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>{facingMode === 'environment' ? 'Rear Cam' : 'Front Cam'}</span>
                </button>

                <button
                  type="button"
                  disabled={modelStatus !== 'ready'}
                  onClick={cameraActive ? onStopCamera : onStartCamera}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 ${
                    cameraActive
                      ? 'border-rose-500/35 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25'
                      : 'border-cyan-500/35 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25'
                  }`}
                >
                  {cameraActive ? (
                    <>
                      <CameraOff className="h-3.5 w-3.5" />
                      <span>Stop Camera</span>
                    </>
                  ) : (
                    <>
                      <Camera className="h-3.5 w-3.5" />
                      <span>Start Camera</span>
                    </>
                  )}
                </button>
              </>
            )}

            {mode === 'video' && videoUrl && (
              <>
                <button
                  type="button"
                  onClick={onToggleVideoPlay}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/30 bg-cyan-500/15 px-3 py-1.5 text-xs font-medium text-cyan-200 transition-colors hover:bg-cyan-500/25 cursor-pointer"
                >
                  {videoPlaying ? (
                    <>
                      <Pause className="h-3.5 w-3.5" />
                      <span>Pause</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5" />
                      <span>Play</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => videoInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/[0.08] cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Replace</span>
                </button>
                <button
                  type="button"
                  onClick={onClearVideo}
                  className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs text-zinc-400 hover:bg-white/[0.08] hover:text-zinc-200 cursor-pointer"
                >
                  Clear
                </button>
              </>
            )}

            {mode === 'image' && imageUrl && (
              <>
                <button
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/[0.08] cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Upload New</span>
                </button>
                <button
                  type="button"
                  onClick={onClearImage}
                  className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs text-zinc-400 hover:bg-white/[0.08] hover:text-zinc-200 cursor-pointer"
                >
                  Clear
                </button>
              </>
            )}
          </div>
        </div>

        {/* Camera Error Banner */}
        {mode === 'camera' && cameraError && (
          <div className="flex items-start gap-2.5 border-b border-rose-500/25 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <div>
              <div className="font-medium text-rose-100">Camera Unavailable</div>
              <p className="mt-0.5 text-rose-200/80">{cameraError}</p>
            </div>
          </div>
        )}

        {/* Hidden File Inputs */}
        <input
          ref={videoInputRef}
          type="file"
          accept="video/mp4,video/webm,video/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onSelectVideoFile(file);
            e.target.value = '';
          }}
        />
        <input
          ref={imageInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onSelectImageFile(file);
            e.target.value = '';
          }}
        />

        {/* Viewport Canvas Area */}
        <div
          ref={stageBoxRef}
          onDragOver={(e) => {
            if (mode !== 'camera') {
              e.preventDefault();
              setIsDragOver(true);
            }
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={handleDrop}
          className={`relative flex min-h-[380px] w-full items-center justify-center bg-[#06080B] p-3 transition-colors lg:min-h-[520px] ${
            isDragOver ? 'ring-2 ring-inset ring-cyan-400/60 bg-cyan-950/15' : ''
          }`}
        >
          {/* Active Media + Aligned Canvas Overlay */}
          <div
            className={`relative inline-flex max-h-[64vh] max-w-full items-center justify-center overflow-hidden rounded-lg border border-white/[0.06] bg-black ${
              showMediaElement ? 'flex' : 'hidden'
            }`}
          >
            <video
              ref={videoRef}
              src={mode === 'video' ? (videoUrl ?? undefined) : undefined}
              playsInline
              muted={mode === 'camera'}
              controls={mode === 'video'}
              loop={mode === 'video'}
              onEnded={onVideoEndedOrSeeked}
              onSeeked={onVideoEndedOrSeeked}
              className={`max-h-[64vh] max-w-full w-auto h-auto object-contain ${
                mode === 'camera' || mode === 'video' ? 'block' : 'hidden'
              }`}
            />

            <img
              ref={imageRef}
              src={mode === 'image' ? (imageUrl ?? undefined) : undefined}
              alt={imageName ?? 'Uploaded waste test frame'}
              onLoad={onImageLoaded}
              className={`max-h-[64vh] max-w-full w-auto h-auto object-contain ${
                mode === 'image' && imageUrl ? 'block' : 'hidden'
              }`}
            />

            <canvas
              ref={overlayCanvasRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className={`absolute inset-0 h-full w-full ${
                mode === 'image'
                  ? 'pointer-events-none'
                  : draggingGate || nearGate
                    ? 'cursor-ew-resize'
                    : 'cursor-default'
              }`}
            />
          </div>

          {/* Empty States */}
          {mode === 'camera' && !cameraActive && (
            <div className="flex max-w-md flex-col items-center px-4 text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04]">
                <Camera className="h-5 w-5 text-cyan-400" />
              </div>
              <h3 className="text-sm font-medium text-zinc-100">Live Camera Ready</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
                Start optical capture to run real-time YOLO26s detection, persistent IoU tracking,
                and virtual gate segregation in your browser.
              </p>
              <button
                type="button"
                disabled={modelStatus !== 'ready'}
                onClick={onStartCamera}
                className="mt-4 inline-flex items-center gap-2 rounded-lg border border-cyan-500/35 bg-cyan-500/15 px-4 py-2 text-xs font-medium text-cyan-200 transition-colors hover:bg-cyan-500/25 disabled:cursor-not-allowed disabled:opacity-45 cursor-pointer"
              >
                <Camera className="h-3.5 w-3.5" />
                <span>{modelStatus === 'ready' ? 'Start Camera' : 'Waiting for Model...'}</span>
              </button>
            </div>
          )}

          {mode === 'video' && !videoUrl && (
            <div
              onClick={() => videoInputRef.current?.click()}
              className="flex w-full max-w-lg cursor-pointer flex-col items-center rounded-xl border border-dashed border-white/15 bg-white/[0.02] px-6 py-12 text-center transition-colors hover:border-cyan-400/40 hover:bg-white/[0.04]"
            >
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04]">
                <FileUp className="h-5 w-5 text-cyan-400" />
              </div>
              <h3 className="text-sm font-medium text-zinc-100">Drop Video Clip (.mp4 / .webm)</h3>
              <p className="mt-1.5 text-xs text-zinc-400">
                Runs full frame-by-frame detection, majority-vote class stabilization, and gate
                counting.
              </p>
            </div>
          )}

          {mode === 'image' && !imageUrl && (
            <div
              onClick={() => imageInputRef.current?.click()}
              className="flex w-full max-w-lg cursor-pointer flex-col items-center rounded-xl border border-dashed border-white/15 bg-white/[0.02] px-6 py-12 text-center transition-colors hover:border-cyan-400/40 hover:bg-white/[0.04]"
            >
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04]">
                <Upload className="h-5 w-5 text-cyan-400" />
              </div>
              <h3 className="text-sm font-medium text-zinc-100">
                Drop Test Image (.jpg / .png / .webp)
              </h3>
              <p className="mt-1.5 text-xs text-zinc-400">
                Executes single-frame ONNX inference with bounding boxes, confidence scores, and
                bin routing breakdown.
              </p>
            </div>
          )}
        </div>
      </section>

      {/* Image Test Itemized Detection Table & Bin Routing Summary */}
      {mode === 'image' && imageUrl && (
        <section className="glass-panel rounded-xl p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Frame Detections & Bin Routing
              </h2>
              <p className="mt-0.5 text-[11px] text-zinc-500">
                {imageDetections.length}{' '}
                {imageDetections.length === 1 ? 'object detected' : 'objects detected'} above
                calibrated thresholds
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {BIN_ORDER.map((binId) => {
                const count = imageBinSummary[binId] ?? 0;
                if (count === 0) return null;
                const meta = BIN_METADATA[binId];
                return (
                  <span
                    key={binId}
                    className={`font-mono-tabular inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] ${meta.badgeClass}`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
                    <span>{meta.label}</span>
                    <span className="font-semibold">×{count}</span>
                  </span>
                );
              })}
            </div>
          </div>

          {imageDetections.length === 0 ? (
            <div className="rounded-lg border border-white/[0.06] bg-black/25 px-4 py-6 text-center text-xs text-zinc-400">
              No waste objects exceeded the current per-class confidence thresholds in this frame.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-white/[0.06] bg-black/25">
              <table className="w-full border-collapse text-left font-mono-tabular text-xs">
                <thead className="border-b border-white/[0.07] bg-white/[0.02] text-[10px] uppercase tracking-wider text-zinc-500">
                  <tr>
                    <th className="px-3 py-2 font-medium">#</th>
                    <th className="px-3 py-2 font-medium">Class</th>
                    <th className="px-3 py-2 font-medium">Confidence</th>
                    <th className="px-3 py-2 font-medium">BBox (px)</th>
                    <th className="px-3 py-2 font-medium text-right">Target Bin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.04]">
                  {imageDetections.map((det, idx) => {
                    const meta = BIN_METADATA[det.bin];
                    return (
                      <tr key={`${det.className}-${idx}`} className="hover:bg-white/[0.02]">
                        <td className="px-3 py-2 text-zinc-500">{idx + 1}</td>
                        <td className="px-3 py-2 text-zinc-100">
                          {CLASS_DISPLAY_NAMES[det.className]}
                        </td>
                        <td className="px-3 py-2 text-zinc-200">{(det.score * 100).toFixed(1)}%</td>
                        <td className="px-3 py-2 text-zinc-400">
                          [{det.bbox.map((v) => Math.round(v)).join(', ')}]
                        </td>
                        <td className="px-3 py-2 text-right">
                          <span
                            className={`inline-block rounded border px-2 py-0.5 text-[11px] ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
