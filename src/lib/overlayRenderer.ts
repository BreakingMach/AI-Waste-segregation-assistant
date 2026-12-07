import { BIN_METADATA } from './modelConfig';
import type { Detection } from './detector';
import type { TrackedObject, TriggerDirection } from './tracker';

export interface OverlayRenderOptions {
  srcWidth: number;
  srcHeight: number;
  tracks?: TrackedObject[];
  detections?: Detection[];
  showTriggerLine: boolean;
  triggerXRatio: number;
  triggerDirection: TriggerDirection;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export function renderOverlay(
  canvas: HTMLCanvasElement,
  options: OverlayRenderOptions,
): void {
  const rect = canvas.getBoundingClientRect();
  const cssW = rect.width;
  const cssH = rect.height;
  if (cssW <= 0 || cssH <= 0 || options.srcWidth <= 0 || options.srcHeight <= 0) {
    return;
  }

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const targetW = Math.round(cssW * dpr);
  const targetH = Math.round(cssH * dpr);

  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, cssW, cssH);

  const scaleX = cssW / options.srcWidth;
  const scaleY = cssH / options.srcHeight;

  // Draw virtual segregation trigger line in Camera / Video modes
  if (options.showTriggerLine) {
    const lineX = Math.round(options.triggerXRatio * cssW) + 0.5;

    ctx.save();
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.78)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(lineX, 0);
    ctx.lineTo(lineX, cssH);
    ctx.stroke();

    // Subtle directional zone glow
    const gradWidth = 28;
    const grad =
      options.triggerDirection === 'ltr'
        ? ctx.createLinearGradient(lineX, 0, lineX + gradWidth, 0)
        : ctx.createLinearGradient(lineX, 0, lineX - gradWidth, 0);
    grad.addColorStop(0, 'rgba(34, 211, 238, 0.14)');
    grad.addColorStop(1, 'rgba(34, 211, 238, 0)');
    ctx.fillStyle = grad;
    if (options.triggerDirection === 'ltr') {
      ctx.fillRect(lineX, 0, gradWidth, cssH);
    } else {
      ctx.fillRect(lineX - gradWidth, 0, gradWidth, cssH);
    }

    // Trigger badge pill at top of line
    const dirSymbol = options.triggerDirection === 'ltr' ? '>>' : '<<';
    const pillText = `GATE ${Math.round(options.triggerXRatio * 100)}% ${dirSymbol}`;
    ctx.setLineDash([]);
    ctx.font = '600 10px "JetBrains Mono", ui-monospace, monospace';
    const textMetrics = ctx.measureText(pillText);
    const pillW = textMetrics.width + 14;
    const pillH = 20;
    const pillX = Math.min(Math.max(lineX - pillW / 2, 6), cssW - pillW - 6);
    const pillY = 10;

    drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 5);
    ctx.fillStyle = 'rgba(9, 11, 14, 0.85)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.55)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#67e8f9';
    ctx.textBaseline = 'middle';
    ctx.fillText(pillText, pillX + 7, pillY + pillH / 2 + 0.5);
    ctx.restore();
  }

  // Draw TrackedObjects (Camera / Video) or raw Detections (Image Test)
  const items = options.tracks
    ? options.tracks.map((track) => ({
        bbox: track.bbox,
        score: track.latestScore,
        className: track.stabilizedClass ?? track.latestClass,
        bin: track.targetBin,
        trackId: track.id,
        stabilized: track.stabilizedClass !== null,
        dispatched: track.dispatched,
      }))
    : (options.detections ?? []).map((det) => ({
        bbox: det.bbox,
        score: det.score,
        className: det.className,
        bin: det.bin,
        trackId: null as number | null,
        stabilized: true,
        dispatched: false,
      }));

  for (const item of items) {
    const [rx1, ry1, rx2, ry2] = item.bbox;
    const x = rx1 * scaleX;
    const y = ry1 * scaleY;
    const w = Math.max(2, (rx2 - rx1) * scaleX);
    const h = Math.max(2, (ry2 - ry1) * scaleY);
    const meta = BIN_METADATA[item.bin];

    // Bounding box
    ctx.save();
    ctx.strokeStyle = meta.accentHex;
    ctx.lineWidth = item.dispatched ? 2.25 : 1.75;
    if (!item.stabilized) {
      ctx.setLineDash([4, 3]);
    }
    ctx.strokeRect(x, y, w, h);

    // Subtle interior tint
    ctx.fillStyle = meta.accentRgba;
    ctx.globalAlpha = 0.25;
    ctx.fillRect(x, y, w, h);
    ctx.globalAlpha = 1;

    // Centroid dot for tracked streams
    if (item.trackId !== null) {
      const cx = x + w / 2;
      const cy = y + h / 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = meta.accentHex;
      ctx.fill();
      ctx.strokeStyle = '#090b0e';
      ctx.lineWidth = 1.25;
      ctx.stroke();
    }

    // Label pill
    const idPrefix = item.trackId !== null ? `#${item.trackId} ` : '';
    const confStr = `${Math.round(item.score * 100)}%`;
    const statusMark = item.dispatched ? ' [OK]' : item.stabilized ? '' : ' [~]';
    const primaryLabel = `${idPrefix}${item.className} ${confStr}${statusMark}`;
    const binTag = item.bin;

    ctx.font = '600 11px "JetBrains Mono", ui-monospace, monospace';
    const primaryW = ctx.measureText(primaryLabel).width;
    ctx.font = '500 10px "JetBrains Mono", ui-monospace, monospace';
    const binW = ctx.measureText(binTag).width;

    const labelW = primaryW + binW + 22;
    const labelH = 20;
    const labelX = Math.min(Math.max(x, 4), Math.max(4, cssW - labelW - 4));
    const labelY = y >= labelH + 4 ? y - labelH - 4 : y + 4;

    drawRoundedRect(ctx, labelX, labelY, labelW, labelH, 4);
    ctx.fillStyle = 'rgba(9, 11, 14, 0.88)';
    ctx.fill();
    ctx.strokeStyle = meta.accentHex;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.textBaseline = 'middle';
    ctx.font = '600 11px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillStyle = '#f4f4f5';
    ctx.fillText(primaryLabel, labelX + 6, labelY + labelH / 2 + 0.5);

    ctx.font = '500 10px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillStyle = meta.accentHex;
    ctx.fillText(binTag, labelX + primaryW + 14, labelY + labelH / 2 + 0.5);
    ctx.restore();
  }

  ctx.restore();
}
