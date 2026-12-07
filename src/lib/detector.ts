import * as ort from 'onnxruntime-web';
import {
  BIN_ROUTING,
  MODEL_INPUT_SIZE,
  WASTE_CLASSES,
  type BinId,
  type ClassThresholds,
  type WasteClass,
} from './modelConfig';

export type InferenceBackend = 'WebGPU' | 'WASM';

export interface Detection {
  bbox: [number, number, number, number];
  score: number;
  classId: number;
  className: WasteClass;
  bin: BinId;
}

export interface InferenceResult {
  detections: Detection[];
  inferenceMs: number;
}

export type ModelSource = HTMLVideoElement | HTMLImageElement | HTMLCanvasElement | ImageBitmap;

interface LetterboxTransform {
  scale: number;
  padX: number;
  padY: number;
  srcWidth: number;
  srcHeight: number;
}

function getSourceDimensions(source: ModelSource): { width: number; height: number } {
  if (source instanceof HTMLVideoElement) {
    return { width: source.videoWidth, height: source.videoHeight };
  }
  if (source instanceof HTMLImageElement) {
    return { width: source.naturalWidth || source.width, height: source.naturalHeight || source.height };
  }
  return { width: source.width, height: source.height };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

async function fetchModelWithProgress(
  url: string,
  onProgress?: (progress: number) => void,
): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch ONNX model (${response.status} ${response.statusText})`);
  }

  const contentLengthHeader = response.headers.get('content-length');
  const totalBytes = contentLengthHeader ? Number.parseInt(contentLengthHeader, 10) : 0;

  if (!response.body) {
    const buffer = await response.arrayBuffer();
    onProgress?.(100);
    return new Uint8Array(buffer);
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let loadedBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      loadedBytes += value.byteLength;
      if (totalBytes > 0) {
        onProgress?.(Math.min(99, Math.round((loadedBytes / totalBytes) * 100)));
      }
    }
  }

  const combined = new Uint8Array(loadedBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  onProgress?.(100);
  return combined;
}

export class WasteDetector {
  private session: ort.InferenceSession | null = null;
  private backend: InferenceBackend | null = null;
  private readonly offscreenCanvas: HTMLCanvasElement;
  private readonly offscreenCtx: CanvasRenderingContext2D;
  private readonly inputBuffer: Float32Array;
  private isInferring = false;

  constructor() {
    this.offscreenCanvas = document.createElement('canvas');
    this.offscreenCanvas.width = MODEL_INPUT_SIZE;
    this.offscreenCanvas.height = MODEL_INPUT_SIZE;

    const ctx = this.offscreenCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      throw new Error('Unable to acquire 2D context for ONNX preprocessing canvas.');
    }
    this.offscreenCtx = ctx;
    this.inputBuffer = new Float32Array(3 * MODEL_INPUT_SIZE * MODEL_INPUT_SIZE);
  }

  get activeBackend(): InferenceBackend | null {
    return this.backend;
  }

  get isReady(): boolean {
    return this.session !== null;
  }

  async init(onProgress?: (progress: number) => void): Promise<InferenceBackend> {
    if (this.session && this.backend) {
      onProgress?.(100);
      return this.backend;
    }

    ort.env.wasm.wasmPaths = `${import.meta.env.BASE_URL}ort/`;
    ort.env.wasm.numThreads = 1;

    const modelUrl = `${import.meta.env.BASE_URL}models/best.onnx`;
    const modelBytes = await fetchModelWithProgress(modelUrl, onProgress);

    if ('gpu' in navigator) {
      let webgpuSession: ort.InferenceSession | null = null;
      try {
        webgpuSession = await ort.InferenceSession.create(modelBytes, {
          executionProviders: ['webgpu'],
        });
        await this.runWarmup(webgpuSession);
        this.session = webgpuSession;
        this.backend = 'WebGPU';
        return this.backend;
      } catch (err) {
        console.warn('WebGPU initialization or warm-up failed, falling back to WASM:', err);
        if (webgpuSession) {
          await webgpuSession.release().catch(() => {});
        }
      }
    }

    const wasmSession = await ort.InferenceSession.create(modelBytes, {
      executionProviders: ['wasm'],
    });
    await this.runWarmup(wasmSession);
    this.session = wasmSession;
    this.backend = 'WASM';
    return this.backend;
  }

  private async runWarmup(session: ort.InferenceSession): Promise<void> {
    const inputName = session.inputNames[0];
    const dummyData = new Float32Array(3 * MODEL_INPUT_SIZE * MODEL_INPUT_SIZE);
    const dummyTensor = new ort.Tensor('float32', dummyData, [
      1,
      3,
      MODEL_INPUT_SIZE,
      MODEL_INPUT_SIZE,
    ]);
    let outputs: ort.InferenceSession.OnnxValueMapType | null = null;

    try {
      outputs = await session.run({ [inputName]: dummyTensor });
    } finally {
      dummyTensor.dispose();
      if (outputs) {
        for (const tensor of Object.values(outputs)) {
          tensor.dispose();
        }
      }
    }
  }

  private preprocess(source: ModelSource): LetterboxTransform | null {
    const { width: srcWidth, height: srcHeight } = getSourceDimensions(source);
    if (srcWidth <= 0 || srcHeight <= 0) {
      return null;
    }

    const scale = Math.min(MODEL_INPUT_SIZE / srcWidth, MODEL_INPUT_SIZE / srcHeight);
    const scaledWidth = Math.round(srcWidth * scale);
    const scaledHeight = Math.round(srcHeight * scale);
    const padX = (MODEL_INPUT_SIZE - scaledWidth) / 2;
    const padY = (MODEL_INPUT_SIZE - scaledHeight) / 2;

    this.offscreenCtx.fillStyle = 'rgb(114, 114, 114)';
    this.offscreenCtx.fillRect(0, 0, MODEL_INPUT_SIZE, MODEL_INPUT_SIZE);
    this.offscreenCtx.drawImage(
      source,
      0,
      0,
      srcWidth,
      srcHeight,
      padX,
      padY,
      scaledWidth,
      scaledHeight,
    );

    const imageData = this.offscreenCtx.getImageData(
      0,
      0,
      MODEL_INPUT_SIZE,
      MODEL_INPUT_SIZE,
    ).data;

    const planeSize = MODEL_INPUT_SIZE * MODEL_INPUT_SIZE;
    const inv255 = 1 / 255;

    for (let i = 0; i < planeSize; i++) {
      const rgbaIdx = i * 4;
      this.inputBuffer[i] = imageData[rgbaIdx] * inv255;
      this.inputBuffer[planeSize + i] = imageData[rgbaIdx + 1] * inv255;
      this.inputBuffer[2 * planeSize + i] = imageData[rgbaIdx + 2] * inv255;
    }

    return { scale, padX, padY, srcWidth, srcHeight };
  }

  async detect(source: ModelSource, thresholds: ClassThresholds): Promise<InferenceResult | null> {
    if (!this.session || this.isInferring) {
      return null;
    }

    const transform = this.preprocess(source);
    if (!transform) {
      return null;
    }

    this.isInferring = true;
    const inputName = this.session.inputNames[0];
    const outputName = this.session.outputNames[0];
    const inputTensor = new ort.Tensor('float32', this.inputBuffer, [
      1,
      3,
      MODEL_INPUT_SIZE,
      MODEL_INPUT_SIZE,
    ]);
    let outputs: ort.InferenceSession.OnnxValueMapType | null = null;

    try {
      const t0 = performance.now();
      outputs = await this.session.run({ [inputName]: inputTensor });
      const inferenceMs = performance.now() - t0;

      const outputTensor = outputs[outputName];
      const detections = this.postprocess(outputTensor, transform, thresholds);
      return { detections, inferenceMs };
    } finally {
      inputTensor.dispose();
      if (outputs) {
        for (const tensor of Object.values(outputs)) {
          tensor.dispose();
        }
      }
      this.isInferring = false;
    }
  }

  private postprocess(
    outputTensor: ort.Tensor,
    transform: LetterboxTransform,
    thresholds: ClassThresholds,
  ): Detection[] {
    const data = outputTensor.data as Float32Array;
    const dims = outputTensor.dims;
    const stride = dims.length >= 2 ? dims[dims.length - 1] : 6;
    const numRows = dims.length >= 2 ? dims[dims.length - 2] : Math.floor(data.length / 6);

    if (stride < 6 || numRows <= 0) {
      return [];
    }

    const { scale, padX, padY, srcWidth, srcHeight } = transform;
    const detections: Detection[] = [];

    for (let i = 0; i < numRows; i++) {
      const base = i * stride;
      const rawX1 = data[base];
      const rawY1 = data[base + 1];
      const rawX2 = data[base + 2];
      const rawY2 = data[base + 3];
      const score = data[base + 4];
      const rawClassId = data[base + 5];

      if (
        !Number.isFinite(score) ||
        !Number.isFinite(rawClassId) ||
        !Number.isFinite(rawX1) ||
        !Number.isFinite(rawY1) ||
        !Number.isFinite(rawX2) ||
        !Number.isFinite(rawY2)
      ) {
        continue;
      }

      const classId = Math.round(rawClassId);
      if (classId < 0 || classId >= WASTE_CLASSES.length) {
        continue;
      }

      const className = WASTE_CLASSES[classId];
      if (score < thresholds[className]) {
        continue;
      }

      const x1 = clamp((rawX1 - padX) / scale, 0, srcWidth);
      const y1 = clamp((rawY1 - padY) / scale, 0, srcHeight);
      const x2 = clamp((rawX2 - padX) / scale, 0, srcWidth);
      const y2 = clamp((rawY2 - padY) / scale, 0, srcHeight);

      if (x2 - x1 < 2 || y2 - y1 < 2) {
        continue;
      }

      detections.push({
        bbox: [x1, y1, x2, y2],
        score,
        classId,
        className,
        bin: BIN_ROUTING[className],
      });
    }

    detections.sort((a, b) => b.score - a.score);
    return detections;
  }

  async dispose(): Promise<void> {
    if (this.session) {
      await this.session.release().catch(() => {});
      this.session = null;
      this.backend = null;
    }
  }
}
