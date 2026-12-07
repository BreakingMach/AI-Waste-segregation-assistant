import {
  BIN_ROUTING,
  createEmptyBinCounts,
  type BinId,
  type WasteClass,
} from './modelConfig';
import type { Detection } from './detector';

export type TriggerDirection = 'ltr' | 'rtl';

export interface TrackedObject {
  id: number;
  bbox: [number, number, number, number];
  centroidX: number;
  centroidY: number;
  prevCentroidX: number;
  latestScore: number;
  latestClass: WasteClass;
  stabilizedClass: WasteClass | null;
  targetBin: BinId;
  votes: Partial<Record<WasteClass, number>>;
  totalVotes: number;
  missedFrames: number;
  dispatched: boolean;
}

export interface SegregationEvent {
  id: string;
  timestamp: string;
  trackId: number;
  className: WasteClass;
  confidence: number;
  bin: BinId;
}

export interface TrackerStepResult {
  activeTracks: TrackedObject[];
  newEvents: SegregationEvent[];
}

export interface StoredSessionState {
  binCounts: Record<BinId, number>;
  events: SegregationEvent[];
}

const IOU_THRESHOLD = 0.35;
const MAX_AGE_FRAMES = 20;
const STALE_EVICT_FRAMES = 100;
const MIN_VOTES = 3;

const STORAGE_BINS_KEY = 'waste_segregation_bins_v1';
const STORAGE_EVENTS_KEY = 'waste_segregation_events_v1';

function computeIoU(
  a: [number, number, number, number],
  b: [number, number, number, number],
): number {
  const interX1 = Math.max(a[0], b[0]);
  const interY1 = Math.max(a[1], b[1]);
  const interX2 = Math.min(a[2], b[2]);
  const interY2 = Math.min(a[3], b[3]);

  const interW = Math.max(0, interX2 - interX1);
  const interH = Math.max(0, interY2 - interY1);
  const interArea = interW * interH;
  if (interArea <= 0) return 0;

  const areaA = Math.max(0, a[2] - a[0]) * Math.max(0, a[3] - a[1]);
  const areaB = Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);
  const unionArea = areaA + areaB - interArea;

  return unionArea > 0 ? interArea / unionArea : 0;
}

function getMajorityClass(
  votes: Partial<Record<WasteClass, number>>,
  totalVotes: number,
): WasteClass | null {
  if (totalVotes < MIN_VOTES) {
    return null;
  }

  let bestClass: WasteClass | null = null;
  let bestCount = -1;
  for (const [cls, count] of Object.entries(votes) as [WasteClass, number][]) {
    if (count > bestCount) {
      bestCount = count;
      bestClass = cls;
    }
  }
  return bestClass;
}

export class WasteTracker {
  private tracks = new Map<number, TrackedObject>();
  private nextTrackId = 1;

  reset(): void {
    this.tracks.clear();
    this.nextTrackId = 1;
  }

  update(
    detections: Detection[],
    frameWidth: number,
    frameHeight: number,
    triggerXRatio: number,
    direction: TriggerDirection,
  ): TrackerStepResult {
    if (frameWidth <= 0 || frameHeight <= 0) {
      return { activeTracks: [], newEvents: [] };
    }

    const candidateTrackIds: number[] = [];
    for (const [id, track] of this.tracks.entries()) {
      if (track.missedFrames <= MAX_AGE_FRAMES) {
        candidateTrackIds.push(id);
      }
    }

    // Score all candidate pairs and greedily assign highest-IoU matches
    const pairs: Array<{ trackId: number; detIdx: number; iou: number }> = [];
    for (const trackId of candidateTrackIds) {
      const track = this.tracks.get(trackId)!;
      for (let detIdx = 0; detIdx < detections.length; detIdx++) {
        const iou = computeIoU(track.bbox, detections[detIdx].bbox);
        if (iou >= IOU_THRESHOLD) {
          pairs.push({ trackId, detIdx, iou });
        }
      }
    }
    pairs.sort((a, b) => b.iou - a.iou);

    const matchedTracks = new Set<number>();
    const matchedDetections = new Set<number>();
    const newEvents: SegregationEvent[] = [];

    for (const pair of pairs) {
      if (matchedTracks.has(pair.trackId) || matchedDetections.has(pair.detIdx)) {
        continue;
      }

      matchedTracks.add(pair.trackId);
      matchedDetections.add(pair.detIdx);

      const track = this.tracks.get(pair.trackId)!;
      const det = detections[pair.detIdx];
      const [x1, y1, x2, y2] = det.bbox;
      const normCx = (x1 + x2) / 2 / frameWidth;
      const normCy = (y1 + y2) / 2 / frameHeight;

      track.prevCentroidX = track.centroidX;
      track.centroidX = normCx;
      track.centroidY = normCy;
      track.bbox = det.bbox;
      track.latestScore = det.score;
      track.latestClass = det.className;
      track.missedFrames = 0;

      track.votes[det.className] = (track.votes[det.className] ?? 0) + 1;
      track.totalVotes += 1;

      const stabilized = getMajorityClass(track.votes, track.totalVotes);
      track.stabilizedClass = stabilized;
      track.targetBin = BIN_ROUTING[stabilized ?? det.className];

      if (stabilized && !track.dispatched) {
        const crossed =
          direction === 'ltr'
            ? track.prevCentroidX < triggerXRatio && track.centroidX >= triggerXRatio
            : track.prevCentroidX > triggerXRatio && track.centroidX <= triggerXRatio;

        if (crossed) {
          track.dispatched = true;
          const bin = BIN_ROUTING[stabilized];
          newEvents.push({
            id: `${Date.now()}-${track.id}-${Math.random().toString(36).slice(2, 6)}`,
            timestamp: new Date().toISOString(),
            trackId: track.id,
            className: stabilized,
            confidence: det.score,
            bin,
          });
        }
      }
    }

    // Increment missedFrames for unmatched tracks and evict stale tracks
    for (const [id, track] of this.tracks.entries()) {
      if (!matchedTracks.has(id)) {
        track.missedFrames += 1;
        if (track.missedFrames > STALE_EVICT_FRAMES) {
          this.tracks.delete(id);
        }
      }
    }

    // Spawn new tracks for unmatched detections
    for (let detIdx = 0; detIdx < detections.length; detIdx++) {
      if (matchedDetections.has(detIdx)) continue;
      const det = detections[detIdx];
      const [x1, y1, x2, y2] = det.bbox;
      const normCx = (x1 + x2) / 2 / frameWidth;
      const normCy = (y1 + y2) / 2 / frameHeight;

      const id = this.nextTrackId++;
      this.tracks.set(id, {
        id,
        bbox: det.bbox,
        centroidX: normCx,
        centroidY: normCy,
        prevCentroidX: normCx,
        latestScore: det.score,
        latestClass: det.className,
        stabilizedClass: null,
        targetBin: det.bin,
        votes: { [det.className]: 1 },
        totalVotes: 1,
        missedFrames: 0,
        dispatched: false,
      });
    }

    const activeTracks = Array.from(this.tracks.values()).filter(
      (track) => track.missedFrames === 0,
    );

    return { activeTracks, newEvents };
  }
}

export function loadStoredSession(): StoredSessionState {
  const defaultBins = createEmptyBinCounts();
  try {
    const rawBins = localStorage.getItem(STORAGE_BINS_KEY);
    const rawEvents = localStorage.getItem(STORAGE_EVENTS_KEY);

    const parsedBins = rawBins ? (JSON.parse(rawBins) as Partial<Record<BinId, number>>) : {};
    const binCounts = { ...defaultBins };
    for (const key of Object.keys(defaultBins) as BinId[]) {
      const val = parsedBins[key];
      if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
        binCounts[key] = val;
      }
    }

    const parsedEvents = rawEvents ? (JSON.parse(rawEvents) as SegregationEvent[]) : [];
    const events = Array.isArray(parsedEvents) ? parsedEvents : [];
    return { binCounts, events };
  } catch {
    return { binCounts: defaultBins, events: [] };
  }
}

export function saveStoredSession(binCounts: Record<BinId, number>, events: SegregationEvent[]): void {
  try {
    localStorage.setItem(STORAGE_BINS_KEY, JSON.stringify(binCounts));
    localStorage.setItem(STORAGE_EVENTS_KEY, JSON.stringify(events.slice(0, 500)));
  } catch {
    // Ignore storage quota errors in restricted environments
  }
}

export function clearStoredSession(): void {
  try {
    localStorage.removeItem(STORAGE_BINS_KEY);
    localStorage.removeItem(STORAGE_EVENTS_KEY);
  } catch {
    // Ignore storage errors
  }
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportEventsToCsv(events: SegregationEvent[]): void {
  const header = ['timestamp', 'track_id', 'class_name', 'confidence', 'target_bin'];
  const rows = events.map((ev) =>
    [
      escapeCsvCell(ev.timestamp),
      escapeCsvCell(ev.trackId),
      escapeCsvCell(ev.className),
      escapeCsvCell(ev.confidence.toFixed(4)),
      escapeCsvCell(ev.bin),
    ].join(','),
  );

  const csvContent = [header.join(','), ...rows].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `waste-segregation-events-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
