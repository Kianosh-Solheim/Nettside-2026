import React, { useEffect, useMemo, useState } from 'react';
import { Activity, Cpu, Gauge, X } from 'lucide-react';
import type { WorkerPerformanceSnapshot } from '../../utils/epubLocalAppleConverter';

interface ConversionPerformanceMonitorProps {
  snapshot: WorkerPerformanceSnapshot | null;
  onDismiss?: () => void;
}

interface ObservedMeasureStats {
  count: number;
  lastDurationMs: number;
  avgDurationMs: number;
}

const PHASE_LABELS: Record<WorkerPerformanceSnapshot['phase'], string> = {
  unpacking: 'Pakker ut EPUB',
  decoding: 'Dekoder lydspor',
  encoding: 'Parallell MP3-koding',
  packaging: 'Pakker EPUB3',
  done: 'Fullført',
};

export const ConversionPerformanceMonitor: React.FC<ConversionPerformanceMonitorProps> = ({
  snapshot,
  onDismiss,
}) => {
  const [cpuHistory, setCpuHistory] = useState<number[]>([]);
  const [measureStats, setMeasureStats] = useState<ObservedMeasureStats>({
    count: 0,
    lastDurationMs: 0,
    avgDurationMs: 0,
  });

  // Reset history & PerformanceObserver counters when a fresh conversion starts
  useEffect(() => {
    if (!snapshot) {
      setCpuHistory([]);
      setMeasureStats({ count: 0, lastDurationMs: 0, avgDurationMs: 0 });
      return;
    }
    if (snapshot.isRunning && snapshot.phase === 'unpacking' && snapshot.elapsedMs < 400) {
      setCpuHistory([]);
      setMeasureStats({ count: 0, lastDurationMs: 0, avgDurationMs: 0 });
    }
  }, [snapshot?.isRunning, snapshot?.phase]);

  // Append CPU usage readings to rolling history
  useEffect(() => {
    if (!snapshot) return;
    setCpuHistory((prev) => {
      const next = [...prev, snapshot.cpuUsagePercent];
      return next.length > 32 ? next.slice(next.length - 32) : next;
    });
  }, [snapshot?.elapsedMs, snapshot?.cpuUsagePercent]);

  // Subscribe to Performance API 'measure' entries via PerformanceObserver
  useEffect(() => {
    if (typeof PerformanceObserver === 'undefined') return;

    let totalDuration = 0;
    let totalCount = 0;

    const observer = new PerformanceObserver((list) => {
      const entries = list.getEntries();
      let updated = false;
      let latest = 0;

      for (const entry of entries) {
        if (entry.name.startsWith('epub-worker-encode-')) {
          totalCount += 1;
          totalDuration += entry.duration;
          latest = entry.duration;
          updated = true;
        }
      }

      if (updated) {
        setMeasureStats({
          count: totalCount,
          lastDurationMs: Math.round(latest),
          avgDurationMs: Math.round(totalDuration / totalCount),
        });
      }
    });

    try {
      observer.observe({ entryTypes: ['measure'] });
    } catch {
      // Fallback for browsers with strict observe options
      try {
        observer.observe({ type: 'measure', buffered: false });
      } catch {
        // Ignore unsupported PerformanceObserver
      }
    }

    return () => {
      observer.disconnect();
    };
  }, [snapshot?.isRunning]);

  const sparklineGeometry = useMemo(() => {
    const width = 200;
    const height = 40;
    const points = cpuHistory.length > 0 ? cpuHistory : [0];
    const step = points.length > 1 ? width / (points.length - 1) : width;

    const coords = points.map((val, idx) => {
      const x = Number((idx * step).toFixed(1));
      const clamped = Math.max(0, Math.min(100, val));
      const y = Number((height - 2 - (clamped / 100) * (height - 6)).toFixed(1));
      return `${x},${y}`;
    });

    const linePoints = coords.join(' ');
    const areaPoints = `0,${height} ${linePoints} ${
      points.length > 1 ? width : 0
    },${height}`;

    return { width, height, linePoints, areaPoints };
  }, [cpuHistory]);

  if (!snapshot) return null;

  const activeColorClass =
    snapshot.cpuUsagePercent >= 70
      ? 'text-emerald-600 dark:text-emerald-400'
      : snapshot.cpuUsagePercent >= 30
      ? 'text-amber-600 dark:text-amber-400'
      : 'text-sky-600 dark:text-sky-400';

  const strokeColor =
    snapshot.cpuUsagePercent >= 70
      ? '#10b981'
      : snapshot.cpuUsagePercent >= 30
      ? '#f59e0b'
      : '#0ea5e9';

  const elapsedSec = (snapshot.elapsedMs / 1000).toFixed(1);
  const measuredLastMs = measureStats.lastDurationMs || Math.round(snapshot.lastMeasureMs);

  return (
    <div className="rounded-2xl border border-ink/15 bg-paper/90 p-3.5 sm:p-4 space-y-3 text-xs shadow-sm">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              snapshot.isRunning ? 'bg-emerald-500 animate-pulse' : 'bg-ink/35'
            }`}
          />
          <Activity size={14} className="text-accent shrink-0" />
          <span className="font-semibold text-ink">
            Ytelsesmonitor (Performance API)
          </span>
          <span className="text-[11px] text-ink/55 truncate">
            · {PHASE_LABELS[snapshot.phase]}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span className="font-mono text-[11px] text-ink/60 tabular-nums">
            {elapsedSec}s
          </span>
          {!snapshot.isRunning && onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Lukk ytelsesmonitor"
              className="p-1 rounded-lg text-ink/50 hover:text-ink hover:bg-ink/5 cursor-pointer"
            >
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      {/* Primary KPIs + Live Sparkline */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        {/* Active Web Worker Threads */}
        <div className="rounded-xl border border-ink/10 bg-surface/70 px-3 py-2.5 flex items-center justify-between gap-2">
          <div className="space-y-0.5">
            <div className="text-[10px] uppercase tracking-wider text-ink/55 font-medium">
              Aktive Web Workers
            </div>
            <div className="text-base font-mono font-bold text-ink tabular-nums">
              {snapshot.activeThreads} / {snapshot.totalThreads}{' '}
              <span className="text-[11px] font-normal text-ink/60">tråder</span>
            </div>
          </div>
          <Cpu size={18} className={snapshot.activeThreads > 0 ? 'text-emerald-500' : 'text-ink/35'} />
        </div>

        {/* Worker CPU Usage Percentage */}
        <div className="rounded-xl border border-ink/10 bg-surface/70 px-3 py-2.5 flex items-center justify-between gap-2">
          <div className="space-y-0.5 flex-1 min-w-0">
            <div className="text-[10px] uppercase tracking-wider text-ink/55 font-medium">
              CPU-bruk (Workers)
            </div>
            <div className={`text-base font-mono font-bold tabular-nums ${activeColorClass}`}>
              {snapshot.cpuUsagePercent}%
            </div>
            <svg
              viewBox="0 0 100 6"
              preserveAspectRatio="none"
              className="w-full h-1.5 rounded-full overflow-hidden bg-ink/10"
              aria-hidden="true"
            >
              <rect
                x="0"
                y="0"
                width={Math.max(0, Math.min(100, snapshot.cpuUsagePercent))}
                height="6"
                rx="3"
                fill={strokeColor}
              />
            </svg>
          </div>
          <Gauge size={18} className={activeColorClass} />
        </div>

        {/* Real-time CPU History Graph */}
        <div className="rounded-xl border border-ink/10 bg-surface/70 px-3 py-2 flex flex-col justify-between">
          <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-ink/55 font-medium">
            <span>Belastning over tid</span>
            <span className="font-mono tabular-nums text-ink/70">
              {snapshot.completedJobs}/{Math.max(snapshot.totalJobs, snapshot.completedJobs)} jobber
            </span>
          </div>
          <svg
            viewBox={`0 0 ${sparklineGeometry.width} ${sparklineGeometry.height}`}
            preserveAspectRatio="none"
            className="w-full h-9 mt-1"
            aria-label="Sanntids CPU-belastning for Web Workers"
          >
            <polygon points={sparklineGeometry.areaPoints} fill={strokeColor} fillOpacity="0.16" />
            <polyline
              points={sparklineGeometry.linePoints}
              fill="none"
              stroke={strokeColor}
              strokeWidth="2"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          </svg>
        </div>
      </div>

      {/* Per-Thread Live Load Bars */}
      {snapshot.perThreadLoad.length > 0 && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[10px] text-ink/55">
            <span>Belastning per Web Worker-tråd</span>
            <span className="font-mono tabular-nums">
              {measureStats.count > 0
                ? `${measureStats.count} PerformanceObserver-målinger · snitt ${measureStats.avgDurationMs} ms`
                : measuredLastMs > 0
                ? `Siste worker-måling: ${measuredLastMs} ms`
                : 'Klar til måling'}
            </span>
          </div>
          <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
            {snapshot.perThreadLoad.map((load, idx) => {
              const barHeight = Math.max(4, Math.round((Math.min(100, load) / 100) * 24));
              const barFill =
                load >= 70 ? '#10b981' : load >= 25 ? '#f59e0b' : '#94a3b8';
              return (
                <div
                  key={idx}
                  className="rounded-lg border border-ink/10 bg-surface/60 px-2 py-1.5 flex flex-col items-center gap-1"
                >
                  <svg viewBox="0 0 16 26" className="w-4 h-6" aria-hidden="true">
                    <rect x="2" y="1" width="12" height="24" rx="3" fill="currentColor" className="text-ink/10" />
                    <rect
                      x="2"
                      y={25 - barHeight}
                      width="12"
                      height={barHeight}
                      rx="3"
                      fill={barFill}
                    />
                  </svg>
                  <div className="flex items-center justify-between w-full text-[10px] font-mono tabular-nums">
                    <span className="text-ink/55">T{idx + 1}</span>
                    <span className="font-semibold text-ink">{load}%</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
