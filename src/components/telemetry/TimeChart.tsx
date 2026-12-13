"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import type { TelemetryPoint, CounterEvent } from "@/lib/telemetry/core";
import { formatTimeAxis, nearestIndex } from "@/lib/telemetry/core";
import { fitCanvas, readPalette, resolveColor, useThemeTick } from "./theme";

export interface SeriesSpec {
  key: string;
  label: string;
  color: string; // token or hex
  values: (number | null)[];
  axis?: "left" | "right";
  dashed?: boolean;
  step?: boolean;
  hidden?: boolean;
}

export interface TimeView {
  start: number;
  end: number;
}

export interface TimeChartProps {
  points: TelemetryPoint[];
  series: SeriesSpec[];
  view: TimeView;
  bounds: { min: number; max: number };
  minWindow?: number;
  cursorIndex: number | null;
  stateBands: boolean;
  shots?: CounterEvent[];
  leftUnit?: string;
  rightUnit?: string;
  height?: number;
  onCursor?: (index: number | null) => void;
  onLock?: (index: number | null) => void;
  onView?: (view: TimeView) => void;
}

const PAD = { top: 10, right: 54, bottom: 22, left: 52 };

function niceStep(range: number, targetTicks: number): number {
  if (!(range > 0)) return 1;
  const rough = range / Math.max(1, targetTicks);
  const mag = Math.pow(10, Math.floor(Math.log10(rough)));
  const norm = rough / mag;
  const step = norm >= 5 ? 5 : norm >= 2 ? 2 : 1;
  return step * mag;
}

function domainFor(series: SeriesSpec[], axis: "left" | "right", lo: number, hi: number): [number, number] | null {
  let min = Infinity;
  let max = -Infinity;
  for (const s of series) {
    if (s.hidden || (s.axis ?? "left") !== axis) continue;
    for (let i = lo; i <= hi; i += 1) {
      const v = s.values[i];
      if (Number.isFinite(v)) {
        min = Math.min(min, v as number);
        max = Math.max(max, v as number);
      }
    }
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) return null;
  if (min === max) {
    const pad = Math.max(0.5, Math.abs(min) * 0.1);
    return [min - pad, max + pad];
  }
  const pad = (max - min) * 0.08;
  return [min - pad, max + pad];
}

export default function TimeChart(props: TimeChartProps) {
  const { points, series, view, cursorIndex, stateBands, shots, leftUnit, rightUnit, height = 200 } = props;
  const baseRef = useRef<HTMLCanvasElement | null>(null);
  const overlayRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const themeTick = useThemeTick();
  const dragRef = useRef<{ x: number; startView: TimeView; moved: boolean } | null>(null);

  // Geometry shared between draw passes and pointer math.
  const geomRef = useRef({ w: 600, h: height, plotW: 1, plotH: 1 });

  const windowIndexRange = useMemo((): [number, number] => {
    if (!points.length) return [0, -1];
    let lo = nearestIndex(points, view.start);
    let hi = nearestIndex(points, view.end);
    // widen by one so partial edges draw
    lo = Math.max(0, lo - 1);
    hi = Math.min(points.length - 1, hi + 1);
    return [lo, hi];
  }, [points, view.start, view.end]);

  const timeToX = useCallback(
    (t: number) => {
      const { plotW } = geomRef.current;
      const span = view.end - view.start || 1;
      return PAD.left + ((t - view.start) / span) * plotW;
    },
    [view.start, view.end],
  );

  const xToTime = useCallback(
    (x: number) => {
      const { plotW } = geomRef.current;
      const span = view.end - view.start || 1;
      return view.start + ((x - PAD.left) / plotW) * span;
    },
    [view.start, view.end],
  );

  // Base layer: axes, bands, traces, shot markers.
  useEffect(() => {
    const canvas = baseRef.current;
    if (!canvas) return;
    const { w, h, dpr } = fitCanvas(canvas, height);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const plotW = Math.max(1, w - PAD.left - PAD.right);
    const plotH = Math.max(1, h - PAD.top - PAD.bottom);
    geomRef.current = { w, h, plotW, plotH };
    const pal = readPalette();

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, w, h);

    const [lo, hi] = windowIndexRange;
    const left = domainFor(series, "left", Math.max(0, lo), Math.max(0, hi));
    const right = domainFor(series, "right", Math.max(0, lo), Math.max(0, hi));

    const yLeft = (v: number) => {
      if (!left) return PAD.top + plotH / 2;
      return PAD.top + plotH - ((v - left[0]) / (left[1] - left[0])) * plotH;
    };
    const yRight = (v: number) => {
      if (!right) return PAD.top + plotH / 2;
      return PAD.top + plotH - ((v - right[0]) / (right[1] - right[0])) * plotH;
    };

    // State bands (alternating by state name).
    if (stateBands && points.length) {
      let i = Math.max(0, lo);
      let runStart = i;
      let bandIndex = 0;
      const drawBand = (from: number, to: number, idx: number) => {
        const x0 = timeToX(points[from].time);
        const x1 = timeToX(points[to].time);
        ctx.fillStyle = idx % 2 === 0 ? "rgba(82,150,255,0.07)" : "rgba(82,150,255,0.02)";
        ctx.fillRect(Math.max(PAD.left, x0), PAD.top, Math.min(PAD.left + plotW, x1) - Math.max(PAD.left, x0), plotH);
      };
      for (i = Math.max(0, lo) + 1; i <= hi; i += 1) {
        if (points[i].state !== points[runStart].state) {
          drawBand(runStart, i, bandIndex);
          bandIndex += 1;
          runStart = i;
        }
      }
      drawBand(runStart, hi, bandIndex);
    }

    // Grid + time axis.
    ctx.strokeStyle = pal.grid;
    ctx.fillStyle = pal.textFaint;
    ctx.lineWidth = 1;
    ctx.font = "10px ui-monospace, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    const tSpan = view.end - view.start || 1;
    const tStep = niceStep(tSpan, 6);
    const tStart = Math.ceil(view.start / tStep) * tStep;
    for (let t = tStart; t <= view.end + 1e-6; t += tStep) {
      const x = timeToX(t);
      ctx.globalAlpha = 0.5;
      ctx.beginPath();
      ctx.moveTo(x, PAD.top);
      ctx.lineTo(x, PAD.top + plotH);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.fillText(formatTimeAxis(t, tStep), x, PAD.top + plotH + 4);
    }

    // Left / right axis ticks.
    const drawYAxis = (domain: [number, number] | null, side: "left" | "right", unit?: string) => {
      if (!domain) return;
      const step = niceStep(domain[1] - domain[0], 5);
      const first = Math.ceil(domain[0] / step) * step;
      ctx.textAlign = side === "left" ? "right" : "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = pal.textFaint;
      for (let v = first; v <= domain[1] + 1e-9; v += step) {
        const y = side === "left" ? yLeft(v) : yRight(v);
        if (side === "left") {
          ctx.strokeStyle = pal.grid;
          ctx.globalAlpha = 0.35;
          ctx.beginPath();
          ctx.moveTo(PAD.left, y);
          ctx.lineTo(PAD.left + plotW, y);
          ctx.stroke();
          ctx.globalAlpha = 1;
          ctx.fillText(formatAxisValue(v, step), PAD.left - 5, y);
        } else {
          ctx.fillText(formatAxisValue(v, step), PAD.left + plotW + 5, y);
        }
      }
      if (unit) {
        ctx.save();
        ctx.fillStyle = pal.textFaint;
        ctx.textAlign = "center";
        if (side === "left") {
          ctx.translate(11, PAD.top + plotH / 2);
          ctx.rotate(-Math.PI / 2);
        } else {
          ctx.translate(PAD.left + plotW + 44, PAD.top + plotH / 2);
          ctx.rotate(Math.PI / 2);
        }
        ctx.fillText(unit, 0, 0);
        ctx.restore();
      }
    };
    drawYAxis(left, "left", leftUnit);
    drawYAxis(right, "right", rightUnit);

    // Zero line on left axis if domain crosses zero.
    if (left && left[0] < 0 && left[1] > 0) {
      ctx.strokeStyle = pal.gridStrong;
      ctx.globalAlpha = 0.6;
      ctx.beginPath();
      ctx.moveTo(PAD.left, yLeft(0));
      ctx.lineTo(PAD.left + plotW, yLeft(0));
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Traces.
    ctx.lineWidth = 1.4;
    for (const s of series) {
      if (s.hidden) continue;
      const axis = s.axis ?? "left";
      const yFor = axis === "left" ? yLeft : yRight;
      const dom = axis === "left" ? left : right;
      if (!dom) continue;
      ctx.strokeStyle = resolveColor(s.color);
      ctx.setLineDash(s.dashed ? [5, 4] : []);
      ctx.beginPath();
      let drawing = false;
      let prevY = 0;
      for (let i = Math.max(0, lo); i <= hi; i += 1) {
        const v = s.values[i];
        if (!Number.isFinite(v)) {
          drawing = false;
          continue;
        }
        const x = timeToX(points[i].time);
        const y = yFor(v as number);
        if (!drawing) {
          ctx.moveTo(x, y);
          drawing = true;
        } else if (s.step) {
          ctx.lineTo(x, prevY);
          ctx.lineTo(x, y);
        } else {
          ctx.lineTo(x, y);
        }
        prevY = y;
      }
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Shot markers.
    if (shots && shots.length) {
      ctx.strokeStyle = resolveColor("warn");
      ctx.fillStyle = resolveColor("warn");
      ctx.font = "9px ui-monospace, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      for (const e of shots) {
        if (e.time < view.start || e.time > view.end) continue;
        const x = timeToX(e.time);
        ctx.globalAlpha = 0.55;
        ctx.setLineDash([2, 3]);
        ctx.beginPath();
        ctx.moveTo(x, PAD.top);
        ctx.lineTo(x, PAD.top + plotH);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
        ctx.fillText(String(e.count), x, PAD.top + 9);
      }
    }

    // Frame.
    ctx.strokeStyle = pal.grid;
    ctx.strokeRect(PAD.left, PAD.top, plotW, plotH);
  }, [points, series, view, stateBands, shots, leftUnit, rightUnit, height, themeTick, windowIndexRange, timeToX]);

  // Overlay layer: cursor line + dots.
  useEffect(() => {
    const canvas = overlayRef.current;
    if (!canvas) return;
    const { w, h, dpr } = fitCanvas(canvas, height);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (cursorIndex == null || !points[cursorIndex]) return;
    const { plotH, plotW } = geomRef.current;
    const t = points[cursorIndex].time;
    if (t < view.start || t > view.end) return;
    const x = timeToX(t);
    const pal = readPalette();
    ctx.strokeStyle = pal.text;
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, PAD.top);
    ctx.lineTo(x, PAD.top + plotH);
    ctx.stroke();
    ctx.globalAlpha = 1;

    const [lo, hi] = windowIndexRange;
    const left = domainFor(series, "left", Math.max(0, lo), Math.max(0, hi));
    const right = domainFor(series, "right", Math.max(0, lo), Math.max(0, hi));
    for (const s of series) {
      if (s.hidden) continue;
      const v = s.values[cursorIndex];
      if (!Number.isFinite(v)) continue;
      const axis = s.axis ?? "left";
      const dom = axis === "left" ? left : right;
      if (!dom) continue;
      const y = PAD.top + plotH - ((v as number - dom[0]) / (dom[1] - dom[0])) * plotH;
      ctx.fillStyle = resolveColor(s.color);
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    void plotW;
  }, [cursorIndex, points, series, view, height, themeTick, windowIndexRange, timeToX]);

  // Pointer interaction.
  const { bounds, minWindow = 0.5 } = props;

  const handleMove = useCallback(
    (e: React.PointerEvent) => {
      const wrap = wrapRef.current;
      if (!wrap) return;
      const rect = wrap.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const drag = dragRef.current;
      if (drag) {
        const span = drag.startView.end - drag.startView.start;
        const dx = x - drag.x;
        const { plotW } = geomRef.current;
        if (Math.abs(dx) > 3) drag.moved = true;
        const dt = -(dx / plotW) * span;
        let start = drag.startView.start + dt;
        start = Math.max(bounds.min, Math.min(bounds.max - span, start));
        props.onView?.({ start, end: start + span });
        return;
      }
      const t = xToTime(x);
      if (!points.length) return;
      const idx = nearestIndex(points, Math.max(view.start, Math.min(view.end, t)));
      props.onCursor?.(idx);
    },
    [points, view, xToTime, props, bounds],
  );

  const handleDown = useCallback(
    (e: React.PointerEvent) => {
      const wrap = wrapRef.current;
      if (!wrap) return;
      (e.target as Element).setPointerCapture?.(e.pointerId);
      const rect = wrap.getBoundingClientRect();
      dragRef.current = { x: e.clientX - rect.left, startView: { ...view }, moved: false };
    },
    [view],
  );

  const handleUp = useCallback(
    (e: React.PointerEvent) => {
      const drag = dragRef.current;
      dragRef.current = null;
      if (drag && !drag.moved) {
        const wrap = wrapRef.current;
        if (wrap) {
          const rect = wrap.getBoundingClientRect();
          const t = xToTime(e.clientX - rect.left);
          const idx = nearestIndex(points, Math.max(view.start, Math.min(view.end, t)));
          props.onLock?.(idx);
        }
      }
    },
    [points, view, xToTime, props],
  );

  const onView = props.onView;
  // Native non-passive wheel listener so zooming does not also scroll the page.
  useEffect(() => {
    const canvas = overlayRef.current;
    if (!canvas || !onView) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const centerTime = xToTime(e.clientX - rect.left);
      const factor = e.deltaY > 0 ? 1.2 : 1 / 1.2;
      const span = view.end - view.start;
      const maxSpan = bounds.max - bounds.min;
      const nextSpan = Math.max(minWindow, Math.min(maxSpan, span * factor));
      const frac = span > 0 ? (centerTime - view.start) / span : 0.5;
      let start = centerTime - frac * nextSpan;
      start = Math.max(bounds.min, Math.min(bounds.max - nextSpan, start));
      onView({ start, end: start + nextSpan });
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, [onView, xToTime, view, bounds, minWindow]);

  const handleLeave = useCallback(() => {
    if (!dragRef.current) props.onCursor?.(null);
  }, [props]);

  return (
    <div className="tc-wrap" ref={wrapRef} style={{ position: "relative", width: "100%", height }}>
      <canvas ref={baseRef} style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} />
      <canvas
        ref={overlayRef}
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", touchAction: "none", cursor: "crosshair" }}
        onPointerMove={handleMove}
        onPointerDown={handleDown}
        onPointerUp={handleUp}
        onPointerLeave={handleLeave}
      />
    </div>
  );
}

function formatAxisValue(v: number, step: number): string {
  const decimals = step < 1 ? Math.min(3, Math.ceil(-Math.log10(step))) : 0;
  if (Math.abs(v) >= 10000) return `${(v / 1000).toFixed(0)}k`;
  return v.toFixed(decimals);
}
