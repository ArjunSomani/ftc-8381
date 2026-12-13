"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import type { TelemetryPoint, ActivityKey } from "@/lib/telemetry/core";
import { summarizeActivity, nearestIndex, formatSeconds } from "@/lib/telemetry/core";
import { ACTIVITY_COLORS, ACTIVITY_LABELS } from "@/lib/telemetry/analyze";
import type { TimeView } from "./TimeChart";
import { fitCanvas, readPalette, useThemeTick } from "./theme";

export interface ActivityPanelProps {
  points: TelemetryPoint[];
  activity: ActivityKey[];
  view: TimeView;
  cursorIndex: number | null;
  onCursor?: (index: number | null) => void;
  onLock?: (index: number | null) => void;
}

const ORDER: ActivityKey[] = [
  "drivingOnly",
  "drivingIntaking",
  "drivingShooting",
  "intakingOnly",
  "shootingOnly",
  "stationary",
];

export default function ActivityPanel({ points, activity, view, cursorIndex, onCursor, onLock }: ActivityPanelProps) {
  const pieRef = useRef<HTMLCanvasElement | null>(null);
  const timelineRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const themeTick = useThemeTick();

  const summary = useMemo(
    () => summarizeActivity(points, activity, view.start, view.end),
    [points, activity, view.start, view.end],
  );

  // Pie chart.
  useEffect(() => {
    const canvas = pieRef.current;
    if (!canvas) return;
    const { w, dpr } = fitCanvas(canvas, canvas.clientWidth || 160);
    const size = w;
    if (canvas.height !== Math.round(size * dpr)) canvas.height = Math.round(size * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const pal = readPalette();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    const cx = size / 2;
    const cy = size / 2;
    const r = size / 2 - 4;
    const total = summary.total || 1;
    let angle = -Math.PI / 2;
    for (const key of ORDER) {
      const frac = (summary.durations[key] || 0) / total;
      if (frac <= 0) continue;
      const next = angle + frac * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, r, angle, next);
      ctx.closePath();
      ctx.fillStyle = ACTIVITY_COLORS[key];
      ctx.fill();
      angle = next;
    }
    // Donut hole.
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.56, 0, Math.PI * 2);
    ctx.fillStyle = pal.bg;
    ctx.fill();
    ctx.fillStyle = pal.text;
    ctx.font = "600 13px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(formatSeconds(summary.total), cx, cy - 6);
    ctx.fillStyle = pal.textFaint;
    ctx.font = "10px system-ui, sans-serif";
    ctx.fillText("in window", cx, cy + 9);
  }, [summary, themeTick]);

  // Banded timeline.
  useEffect(() => {
    const canvas = timelineRef.current;
    if (!canvas) return;
    const { w, h, dpr } = fitCanvas(canvas, 34);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (!points.length) return;
    const span = view.end - view.start || 1;
    const xFor = (t: number) => ((t - view.start) / span) * w;
    let i = 0;
    while (i + 1 < points.length && points[i + 1].time <= view.start) i += 1;
    for (; i < points.length; i += 1) {
      const t0 = Math.max(view.start, points[i].time);
      const t1 = Math.min(view.end, i + 1 < points.length ? points[i + 1].time : view.end);
      if (t1 <= t0) {
        if (points[i].time > view.end) break;
        continue;
      }
      ctx.fillStyle = ACTIVITY_COLORS[activity[i]] || "#64748b";
      ctx.fillRect(xFor(t0), 0, Math.max(0.5, xFor(t1) - xFor(t0)), h);
      if (points[i].time > view.end) break;
    }
    // Cursor.
    if (cursorIndex != null && points[cursorIndex]) {
      const t = points[cursorIndex].time;
      if (t >= view.start && t <= view.end) {
        const pal = readPalette();
        ctx.strokeStyle = pal.text;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(xFor(t), 0);
        ctx.lineTo(xFor(t), h);
        ctx.stroke();
      }
    }
  }, [points, activity, view, cursorIndex, themeTick]);

  const timeAtX = useCallback(
    (clientX: number) => {
      const wrap = timelineRef.current;
      if (!wrap) return null;
      const rect = wrap.getBoundingClientRect();
      const span = view.end - view.start || 1;
      return view.start + ((clientX - rect.left) / rect.width) * span;
    },
    [view],
  );

  return (
    <div ref={wrapRef}>
      <div style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap" }}>
        <canvas ref={pieRef} style={{ width: 150, height: 150, flex: "0 0 auto" }} />
        <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 4, flex: "1 1 180px" }}>
          {ORDER.map((key) => {
            const secs = summary.durations[key] || 0;
            const pct = summary.total ? (secs / summary.total) * 100 : 0;
            return (
              <li key={key} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12 }}>
                <span style={{ width: 12, height: 12, borderRadius: 3, background: ACTIVITY_COLORS[key], flex: "0 0 auto" }} />
                <span style={{ flex: 1, color: "var(--text-dim)" }}>{ACTIVITY_LABELS[key]}</span>
                <span style={{ fontVariantNumeric: "tabular-nums", color: "var(--text)" }}>{formatSeconds(secs)}</span>
                <span style={{ fontVariantNumeric: "tabular-nums", color: "var(--text-faint)", width: 40, textAlign: "right" }}>
                  {pct.toFixed(0)}%
                </span>
              </li>
            );
          })}
        </ul>
      </div>
      <canvas
        ref={timelineRef}
        style={{ width: "100%", height: 34, marginTop: 10, borderRadius: 6, cursor: "crosshair", touchAction: "none" }}
        onPointerMove={(e) => {
          const t = timeAtX(e.clientX);
          if (t == null || !points.length) return;
          onCursor?.(nearestIndex(points, Math.max(view.start, Math.min(view.end, t))));
        }}
        onPointerLeave={() => onCursor?.(null)}
        onPointerDown={(e) => {
          const t = timeAtX(e.clientX);
          if (t == null || !points.length) return;
          onLock?.(nearestIndex(points, Math.max(view.start, Math.min(view.end, t))));
        }}
      />
    </div>
  );
}
