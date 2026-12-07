import { useState } from 'react';
import { ChevronDown, ChevronUp, Download, RotateCcw, SlidersHorizontal } from 'lucide-react';
import {
  BIN_METADATA,
  BIN_ORDER,
  CLASS_DISPLAY_NAMES,
  DEFAULT_THRESHOLDS,
  WASTE_CLASSES,
  type BinId,
  type ClassThresholds,
  type WasteClass,
} from '../lib/modelConfig';
import type { SegregationEvent, TriggerDirection } from '../lib/tracker';
import type { InputMode } from './HeaderBar';

interface TelemetryRailProps {
  binCounts: Record<BinId, number>;
  flashedBins: Partial<Record<BinId, number>>;
  events: SegregationEvent[];
  thresholds: ClassThresholds;
  triggerXRatio: number;
  triggerDirection: TriggerDirection;
  mode: InputMode;
  onThresholdChange: (cls: WasteClass, value: number) => void;
  onTriggerXChange: (value: number) => void;
  onTriggerDirectionChange: (direction: TriggerDirection) => void;
  onResetDefaults: () => void;
  onExportCsv: () => void;
}

export function TelemetryRail({
  binCounts,
  flashedBins,
  events,
  thresholds,
  triggerXRatio,
  triggerDirection,
  mode,
  onThresholdChange,
  onTriggerXChange,
  onTriggerDirectionChange,
  onResetDefaults,
  onExportCsv,
}: TelemetryRailProps) {
  const [calibrationOpen, setCalibrationOpen] = useState(false);

  const totalDispatched = BIN_ORDER.reduce((sum, binId) => sum + (binCounts[binId] ?? 0), 0);

  return (
    <aside className="flex flex-col gap-4">
      {/* 5-Bin Segregation Counters */}
      <section className="glass-panel rounded-xl p-4">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Segregation Bins
            </h2>
            <p className="mt-0.5 text-[11px] text-zinc-500">
              Dispatched via virtual gate
            </p>
          </div>
          <span className="font-mono-tabular rounded-md border border-white/10 bg-white/[0.03] px-2 py-0.5 text-xs text-zinc-300">
            Total {totalDispatched}
          </span>
        </div>

        <div className="flex flex-col gap-2">
          {BIN_ORDER.map((binId) => {
            const meta = BIN_METADATA[binId];
            const count = binCounts[binId] ?? 0;
            const isFlashing = Boolean(flashedBins[binId]);

            return (
              <div
                key={binId}
                className={`flex items-center justify-between rounded-lg border px-3 py-2.5 transition-all duration-300 ${
                  isFlashing
                    ? `${meta.borderClass} bg-white/[0.09] shadow-[0_0_18px_rgba(255,255,255,0.06)]`
                    : 'border-white/[0.07] bg-white/[0.02]'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${meta.dotClass}`} />
                  <div className="min-w-0">
                    <div className="font-mono-tabular truncate text-xs font-medium text-zinc-100">
                      {meta.label}
                    </div>
                    <div className="truncate text-[11px] text-zinc-500">{meta.streamSummary}</div>
                  </div>
                </div>
                <div className={`font-mono-tabular text-lg font-semibold ${meta.textClass}`}>
                  {count}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Compact Scrollable Event Log */}
      <section className="glass-panel flex flex-col rounded-xl p-4">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Event Log
            </h2>
            <p className="mt-0.5 text-[11px] text-zinc-500">
              {events.length} {events.length === 1 ? 'event' : 'events'} recorded
            </p>
          </div>

          <button
            type="button"
            onClick={onExportCsv}
            disabled={events.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:border-white/20 hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export CSV</span>
          </button>
        </div>

        <div className="max-h-60 overflow-y-auto rounded-lg border border-white/[0.06] bg-black/30">
          {events.length === 0 ? (
            <div className="px-3 py-8 text-center text-xs text-zinc-500">
              No gate crossings logged yet. Run Live Camera or Video File to record events.
            </div>
          ) : (
            <table className="w-full border-collapse text-left font-mono-tabular text-[11px]">
              <thead className="sticky top-0 bg-[#0D1015] text-[10px] uppercase tracking-wider text-zinc-500">
                <tr className="border-b border-white/[0.07]">
                  <th className="px-2.5 py-2 font-medium">Time</th>
                  <th className="px-2 py-2 font-medium">ID</th>
                  <th className="px-2 py-2 font-medium">Class</th>
                  <th className="px-2 py-2 font-medium">Conf</th>
                  <th className="px-2.5 py-2 font-medium text-right">Bin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04]">
                {events.map((ev) => {
                  const meta = BIN_METADATA[ev.bin];
                  const timeStr = new Date(ev.timestamp).toLocaleTimeString([], {
                    hour12: false,
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  });

                  return (
                    <tr key={ev.id} className="hover:bg-white/[0.03]">
                      <td className="whitespace-nowrap px-2.5 py-1.5 text-zinc-400">{timeStr}</td>
                      <td className="whitespace-nowrap px-2 py-1.5 text-zinc-300">#{ev.trackId}</td>
                      <td className="max-w-[100px] truncate px-2 py-1.5 text-zinc-200">
                        {ev.className}
                      </td>
                      <td className="whitespace-nowrap px-2 py-1.5 text-zinc-300">
                        {(ev.confidence * 100).toFixed(0)}%
                      </td>
                      <td className={`whitespace-nowrap px-2.5 py-1.5 text-right ${meta.textClass}`}>
                        {ev.bin.replace('BIN_', 'B').replace('_CHUTE', '')}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* Collapsible Calibration Drawer (closed by default) */}
      <section className="glass-panel rounded-xl">
        <button
          type="button"
          onClick={() => setCalibrationOpen((prev) => !prev)}
          aria-expanded={calibrationOpen}
          className="flex w-full items-center justify-between px-4 py-3 text-left transition-colors hover:bg-white/[0.02] cursor-pointer"
        >
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-3.5 w-3.5 text-zinc-400" />
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
              Calibration
            </span>
          </div>
          {calibrationOpen ? (
            <ChevronUp className="h-4 w-4 text-zinc-400" />
          ) : (
            <ChevronDown className="h-4 w-4 text-zinc-400" />
          )}
        </button>

        {calibrationOpen && (
          <div className="border-t border-white/[0.07] px-4 py-3.5">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-[11px] text-zinc-400">
                Per-class confidence thresholds
              </span>
              <button
                type="button"
                onClick={onResetDefaults}
                className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] font-medium text-zinc-300 transition-colors hover:bg-white/[0.08] hover:text-white cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Reset Defaults</span>
              </button>
            </div>

            <div className="flex flex-col gap-2.5">
              {WASTE_CLASSES.map((cls) => {
                const value = thresholds[cls];
                const defaultVal = DEFAULT_THRESHOLDS[cls];
                return (
                  <label key={cls} className="flex flex-col gap-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-zinc-300">{CLASS_DISPLAY_NAMES[cls]}</span>
                      <span className="font-mono-tabular text-zinc-200">
                        {value.toFixed(2)}
                        {Math.abs(value - defaultVal) > 0.001 && (
                          <span className="text-zinc-500"> ({defaultVal.toFixed(2)})</span>
                        )}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={0.9}
                      step={0.01}
                      value={value}
                      onChange={(e) => onThresholdChange(cls, Number.parseFloat(e.target.value))}
                      className="h-1.5 w-full cursor-pointer accent-cyan-400"
                    />
                  </label>
                );
              })}
            </div>

            {mode !== 'image' && (
              <div className="mt-4 border-t border-white/[0.07] pt-3.5">
                <label className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-zinc-300">Virtual Gate Position</span>
                    <span className="font-mono-tabular text-cyan-300">
                      {Math.round(triggerXRatio * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.15}
                    max={0.85}
                    step={0.01}
                    value={triggerXRatio}
                    onChange={(e) => onTriggerXChange(Number.parseFloat(e.target.value))}
                    className="h-1.5 w-full cursor-pointer accent-cyan-400"
                  />
                </label>

                <div className="mt-3 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-zinc-300">Crossing Direction</span>
                  <div className="inline-flex rounded-md border border-white/10 bg-black/40 p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => onTriggerDirectionChange('ltr')}
                      className={`rounded px-2 py-1 font-mono-tabular transition-colors cursor-pointer ${
                        triggerDirection === 'ltr'
                          ? 'bg-cyan-500/20 text-cyan-300'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      Left -&gt; Right
                    </button>
                    <button
                      type="button"
                      onClick={() => onTriggerDirectionChange('rtl')}
                      className={`rounded px-2 py-1 font-mono-tabular transition-colors cursor-pointer ${
                        triggerDirection === 'rtl'
                          ? 'bg-cyan-500/20 text-cyan-300'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      Right -&gt; Left
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </aside>
  );
}
