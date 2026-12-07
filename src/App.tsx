import { useCallback, useEffect, useRef, useState } from 'react';
import { HeaderBar, type InputMode, type ModelStatus } from './components/HeaderBar';
import { TelemetryRail } from './components/TelemetryRail';
import { ViewportStage } from './components/ViewportStage';
import { WasteDetector, type Detection, type InferenceBackend } from './lib/detector';
import {
  createEmptyBinCounts,
  DEFAULT_THRESHOLDS,
  type BinId,
  type ClassThresholds,
  type WasteClass,
} from './lib/modelConfig';
import { renderOverlay } from './lib/overlayRenderer';
import {
  clearStoredSession,
  exportEventsToCsv,
  loadStoredSession,
  saveStoredSession,
  WasteTracker,
  type SegregationEvent,
  type TrackedObject,
  type TriggerDirection,
} from './lib/tracker';

export function App() {
  const [modelStatus, setModelStatus] = useState<ModelStatus>('loading');
  const [loadProgress, setLoadProgress] = useState(0);
  const [backend, setBackend] = useState<InferenceBackend | null>(null);
  const [modelError, setModelError] = useState<string | null>(null);

  const [mode, setMode] = useState<InputMode>('camera');
  const [inferenceMs, setInferenceMs] = useState<number | null>(null);
  const [fps, setFps] = useState<number>(0);

  const [thresholds, setThresholds] = useState<ClassThresholds>(() => ({ ...DEFAULT_THRESHOLDS }));
  const [triggerXRatio, setTriggerXRatio] = useState<number>(0.65);
  const [triggerDirection, setTriggerDirection] = useState<TriggerDirection>('ltr');

  const initialSession = useRef(loadStoredSession());
  const [binCounts, setBinCounts] = useState<Record<BinId, number>>(
    initialSession.current.binCounts,
  );
  const [events, setEvents] = useState<SegregationEvent[]>(initialSession.current.events);
  const [flashedBins, setFlashedBins] = useState<Partial<Record<BinId, number>>>({});

  // Camera state
  const [cameraActive, setCameraActive] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraError, setCameraError] = useState<string | null>(null);

  // Video state
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoName, setVideoName] = useState<string | null>(null);
  const [videoPlaying, setVideoPlaying] = useState(false);

  // Image state
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imageName, setImageName] = useState<string | null>(null);
  const [imageDetections, setImageDetections] = useState<Detection[]>([]);

  // Media & runtime refs
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectorRef = useRef<WasteDetector | null>(null);
  const trackerRef = useRef<WasteTracker>(new WasteTracker());
  const rafRef = useRef<number | null>(null);

  // Latest state refs for rAF loop
  const thresholdsRef = useRef(thresholds);
  const triggerXRatioRef = useRef(triggerXRatio);
  const triggerDirectionRef = useRef(triggerDirection);
  const lastTracksRef = useRef<TrackedObject[]>([]);
  const lastImageDetsRef = useRef<Detection[]>([]);

  thresholdsRef.current = thresholds;
  triggerXRatioRef.current = triggerXRatio;
  triggerDirectionRef.current = triggerDirection;

  // Persist bin counts and events in localStorage
  useEffect(() => {
    saveStoredSession(binCounts, events);
  }, [binCounts, events]);

  // Initialize ONNX model once on mount
  useEffect(() => {
    let cancelled = false;
    const detector = new WasteDetector();
    detectorRef.current = detector;

    detector
      .init((progress) => {
        if (!cancelled) setLoadProgress(progress);
      })
      .then((activeBackend) => {
        if (cancelled) return;
        setBackend(activeBackend);
        setModelStatus('ready');
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const message = err instanceof Error ? err.message : 'Failed to initialize ONNX model.';
        console.error('Model init error:', err);
        setModelError(message);
        setModelStatus('error');
      });

    return () => {
      cancelled = true;
      void detector.dispose();
    };
  }, []);

  const flashBins = useCallback((bins: BinId[]) => {
    if (bins.length === 0) return;
    const now = Date.now();
    setFlashedBins((prev) => {
      const next = { ...prev };
      for (const b of bins) next[b] = now;
      return next;
    });

    window.setTimeout(() => {
      setFlashedBins((prev) => {
        const next = { ...prev };
        for (const b of bins) {
          if (next[b] === now) delete next[b];
        }
        return next;
      });
    }, 650);
  }, []);

  const stopCameraStream = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current && mode === 'camera') {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setFps(0);
  }, [mode]);

  const startCameraStream = useCallback(
    async (requestedFacing: 'environment' | 'user') => {
      setCameraError(null);
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError(
          'Browser media capture API is unavailable. Ensure you are on HTTPS or localhost.',
        );
        return;
      }

      stopCameraStream();
      trackerRef.current.reset();
      lastTracksRef.current = [];

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: requestedFacing },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });

        streamRef.current = stream;
        const videoEl = videoRef.current;
        if (videoEl) {
          videoEl.srcObject = stream;
          await videoEl.play();
        }
        setCameraActive(true);
      } catch (err: unknown) {
        if (err instanceof DOMException) {
          if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
            setCameraError(
              'Camera permission was denied. Allow webcam access in browser settings and retry.',
            );
          } else if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
            setCameraError(
              'No camera device was detected. Connect a webcam or switch to Video File / Image Test.',
            );
          } else {
            setCameraError(`Unable to start camera (${err.name}): ${err.message}`);
          }
        } else {
          setCameraError('Unable to access camera device.');
        }
      }
    },
    [stopCameraStream],
  );

  // Cleanup camera and object URLs on unmount
  useEffect(() => {
    return () => {
      if (streamRef.current) {
        for (const track of streamRef.current.getTracks()) track.stop();
      }
      if (videoUrl) URL.revokeObjectURL(videoUrl);
      if (imageUrl) URL.revokeObjectURL(imageUrl);
    };
  }, [videoUrl, imageUrl]);

  const redrawOverlay = useCallback(() => {
    const canvas = overlayCanvasRef.current;
    if (!canvas) return;

    if (mode === 'image') {
      const imgEl = imageRef.current;
      if (!imgEl || !imgEl.naturalWidth || !imgEl.naturalHeight) return;
      renderOverlay(canvas, {
        srcWidth: imgEl.naturalWidth,
        srcHeight: imgEl.naturalHeight,
        detections: lastImageDetsRef.current,
        showTriggerLine: false,
        triggerXRatio: triggerXRatioRef.current,
        triggerDirection: triggerDirectionRef.current,
      });
    } else {
      const videoEl = videoRef.current;
      if (!videoEl || !videoEl.videoWidth || !videoEl.videoHeight) return;
      renderOverlay(canvas, {
        srcWidth: videoEl.videoWidth,
        srcHeight: videoEl.videoHeight,
        tracks: lastTracksRef.current,
        showTriggerLine: true,
        triggerXRatio: triggerXRatioRef.current,
        triggerDirection: triggerDirectionRef.current,
      });
    }
  }, [mode]);

  // Redraw trigger line immediately when slider/drag changes
  useEffect(() => {
    redrawOverlay();
  }, [triggerXRatio, triggerDirection, redrawOverlay]);

  // Inference loop for Live Camera and Video File modes
  useEffect(() => {
    if (mode === 'image' || modelStatus !== 'ready') {
      return;
    }

    const active = mode === 'camera' ? cameraActive : Boolean(videoUrl);
    if (!active) {
      return;
    }

    let cancelled = false;
    let frameTimes: number[] = [];

    const step = async () => {
      if (cancelled) return;

      const videoEl = videoRef.current;
      const detector = detectorRef.current;
      const canvas = overlayCanvasRef.current;

      if (
        videoEl &&
        detector &&
        canvas &&
        videoEl.readyState >= 2 &&
        videoEl.videoWidth > 0 &&
        videoEl.videoHeight > 0 &&
        !videoEl.paused &&
        !videoEl.ended
      ) {
        const result = await detector.detect(videoEl, thresholdsRef.current);
        if (cancelled) return;

        if (result) {
          setInferenceMs(result.inferenceMs);

          const now = performance.now();
          frameTimes.push(now);
          frameTimes = frameTimes.filter((t) => now - t <= 1000);
          setFps(frameTimes.length);

          const { activeTracks, newEvents } = trackerRef.current.update(
            result.detections,
            videoEl.videoWidth,
            videoEl.videoHeight,
            triggerXRatioRef.current,
            triggerDirectionRef.current,
          );
          lastTracksRef.current = activeTracks;

          if (newEvents.length > 0) {
            setEvents((prev) => [...newEvents.reverse(), ...prev].slice(0, 500));
            setBinCounts((prev) => {
              const next = { ...prev };
              for (const ev of newEvents) {
                next[ev.bin] = (next[ev.bin] ?? 0) + 1;
              }
              return next;
            });
            flashBins(newEvents.map((ev) => ev.bin));
          }

          renderOverlay(canvas, {
            srcWidth: videoEl.videoWidth,
            srcHeight: videoEl.videoHeight,
            tracks: activeTracks,
            showTriggerLine: true,
            triggerXRatio: triggerXRatioRef.current,
            triggerDirection: triggerDirectionRef.current,
          });
        }
      } else if (videoEl && canvas && videoEl.videoWidth > 0 && videoEl.videoHeight > 0) {
        // Keep trigger line visible even when video is paused
        renderOverlay(canvas, {
          srcWidth: videoEl.videoWidth,
          srcHeight: videoEl.videoHeight,
          tracks: lastTracksRef.current,
          showTriggerLine: true,
          triggerXRatio: triggerXRatioRef.current,
          triggerDirection: triggerDirectionRef.current,
        });
      }

      if (!cancelled) {
        rafRef.current = requestAnimationFrame(() => {
          void step();
        });
      }
    };

    rafRef.current = requestAnimationFrame(() => {
      void step();
    });

    return () => {
      cancelled = true;
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [mode, modelStatus, cameraActive, videoUrl, flashBins]);

  // Run single-frame detection in Image Test mode
  const runImageInference = useCallback(async () => {
    const imgEl = imageRef.current;
    const detector = detectorRef.current;
    const canvas = overlayCanvasRef.current;
    if (!imgEl || !detector || !detector.isReady || !canvas) return;
    if (!imgEl.complete || imgEl.naturalWidth === 0 || imgEl.naturalHeight === 0) return;

    const result = await detector.detect(imgEl, thresholdsRef.current);
    if (!result) return;

    setInferenceMs(result.inferenceMs);
    setFps(0);
    lastImageDetsRef.current = result.detections;
    setImageDetections(result.detections);

    renderOverlay(canvas, {
      srcWidth: imgEl.naturalWidth,
      srcHeight: imgEl.naturalHeight,
      detections: result.detections,
      showTriggerLine: false,
      triggerXRatio: triggerXRatioRef.current,
      triggerDirection: triggerDirectionRef.current,
    });
  }, []);

  // Re-run image inference if model becomes ready or thresholds change while viewing an image
  useEffect(() => {
    if (mode === 'image' && modelStatus === 'ready' && imageUrl) {
      void runImageInference();
    }
  }, [mode, modelStatus, imageUrl, thresholds, runImageInference]);

  const handleModeChange = (nextMode: InputMode) => {
    if (nextMode === mode) return;
    stopCameraStream();
    if (videoRef.current && mode === 'video') {
      videoRef.current.pause();
      setVideoPlaying(false);
    }
    trackerRef.current.reset();
    lastTracksRef.current = [];
    setFps(0);
    setMode(nextMode);
  };

  const handleResetSession = () => {
    trackerRef.current.reset();
    lastTracksRef.current = [];
    clearStoredSession();
    setBinCounts(createEmptyBinCounts());
    setEvents([]);
    setFlashedBins({});
    redrawOverlay();
  };

  const handleSelectVideoFile = (file: File) => {
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    trackerRef.current.reset();
    lastTracksRef.current = [];
    const nextUrl = URL.createObjectURL(file);
    setVideoUrl(nextUrl);
    setVideoName(file.name);
    setVideoPlaying(true);

    requestAnimationFrame(() => {
      const videoEl = videoRef.current;
      if (videoEl) {
        videoEl.srcObject = null;
        videoEl.play().catch(() => setVideoPlaying(false));
      }
    });
  };

  const handleToggleVideoPlay = () => {
    const videoEl = videoRef.current;
    if (!videoEl) return;
    if (videoEl.paused || videoEl.ended) {
      videoEl
        .play()
        .then(() => setVideoPlaying(true))
        .catch(() => {});
    } else {
      videoEl.pause();
      setVideoPlaying(false);
    }
  };

  const handleClearVideo = () => {
    if (videoRef.current) videoRef.current.pause();
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    setVideoUrl(null);
    setVideoName(null);
    setVideoPlaying(false);
    setFps(0);
    trackerRef.current.reset();
    lastTracksRef.current = [];
  };

  const handleSelectImageFile = (file: File) => {
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    const nextUrl = URL.createObjectURL(file);
    lastImageDetsRef.current = [];
    setImageDetections([]);
    setImageUrl(nextUrl);
    setImageName(file.name);
  };

  const handleClearImage = () => {
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    lastImageDetsRef.current = [];
    setImageDetections([]);
    setImageUrl(null);
    setImageName(null);
  };

  const handleThresholdChange = (cls: WasteClass, value: number) => {
    setThresholds((prev) => ({ ...prev, [cls]: value }));
  };

  const handleResetDefaults = () => {
    setThresholds({ ...DEFAULT_THRESHOLDS });
    setTriggerXRatio(0.65);
    setTriggerDirection('ltr');
  };

  const handleToggleFacingMode = () => {
    const nextFacing = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextFacing);
    if (cameraActive) {
      void startCameraStream(nextFacing);
    }
  };

  return (
    <div className="min-h-screen bg-[#090B0E] text-zinc-100">
      <HeaderBar
        modelStatus={modelStatus}
        loadProgress={loadProgress}
        backend={backend}
        modelError={modelError}
        inferenceMs={inferenceMs}
        fps={fps}
        mode={mode}
        onModeChange={handleModeChange}
        onResetSession={handleResetSession}
      />

      <main className="mx-auto grid max-w-[1680px] grid-cols-1 gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_360px] lg:p-6 xl:grid-cols-[minmax(0,1fr)_390px]">
        <ViewportStage
          mode={mode}
          modelStatus={modelStatus}
          videoRef={videoRef}
          imageRef={imageRef}
          overlayCanvasRef={overlayCanvasRef}
          cameraActive={cameraActive}
          facingMode={facingMode}
          cameraError={cameraError}
          videoUrl={videoUrl}
          videoName={videoName}
          videoPlaying={videoPlaying}
          imageUrl={imageUrl}
          imageName={imageName}
          imageDetections={imageDetections}
          triggerXRatio={triggerXRatio}
          triggerDirection={triggerDirection}
          onStartCamera={() => void startCameraStream(facingMode)}
          onStopCamera={stopCameraStream}
          onToggleFacingMode={handleToggleFacingMode}
          onSelectVideoFile={handleSelectVideoFile}
          onToggleVideoPlay={handleToggleVideoPlay}
          onClearVideo={handleClearVideo}
          onVideoEndedOrSeeked={() => {
            trackerRef.current.reset();
            lastTracksRef.current = [];
          }}
          onSelectImageFile={handleSelectImageFile}
          onClearImage={handleClearImage}
          onImageLoaded={() => void runImageInference()}
          onTriggerXChange={setTriggerXRatio}
          onTriggerDirectionChange={setTriggerDirection}
          onRedrawOverlay={redrawOverlay}
        />

        <TelemetryRail
          binCounts={binCounts}
          flashedBins={flashedBins}
          events={events}
          thresholds={thresholds}
          triggerXRatio={triggerXRatio}
          triggerDirection={triggerDirection}
          mode={mode}
          onThresholdChange={handleThresholdChange}
          onTriggerXChange={setTriggerXRatio}
          onTriggerDirectionChange={setTriggerDirection}
          onResetDefaults={handleResetDefaults}
          onExportCsv={() => exportEventsToCsv(events)}
        />
      </main>
    </div>
  );
}

export default App;
