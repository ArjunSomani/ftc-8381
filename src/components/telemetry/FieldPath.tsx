"use client";

import { useEffect, useRef, useState } from "react";
import type { CounterEvent } from "@/lib/telemetry/core";
import type { FieldPose } from "@/lib/telemetry/analyze";
import type { TimeView } from "./TimeChart";
import { fitCanvas, readPalette, resolveColor, useThemeTick } from "./theme";

const FIELD_SIZE = 141;
const IMAGE_SRC = "/telemetry/field.png";

export interface FieldPathProps {
  path: FieldPose[];
  view: TimeView;
  cursorTime: number | null;
  shots?: CounterEvent[];
}

export default function FieldPath({ path, view, cursorTime, shots }: FieldPathProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [imgReady, setImgReady] = useState(false);
  const themeTick = useThemeTick();

  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      setImgReady(true);
    };
    img.src = IMAGE_SRC;
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const { w, dpr } = fitCanvas(canvas, canvas.clientWidth || 360);
    const size = w;
    // keep square
    if (canvas.height !== Math.round(size * dpr)) canvas.height = Math.round(size * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const pal = readPalette();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);

    // Field coordinate (0..141, y up) -> canvas pixel.
    const fx = (x: number) => (x / FIELD_SIZE) * size;
    const fy = (y: number) => size - (y / FIELD_SIZE) * size;

    if (imgRef.current) {
      ctx.globalAlpha = 0.9;
      ctx.drawImage(imgRef.current, 0, 0, size, size);
      ctx.globalAlpha = 1;
    } else {
      ctx.fillStyle = pal.panel;
      ctx.fillRect(0, 0, size, size);
    }
    // Border
    ctx.strokeStyle = pal.grid;
    ctx.strokeRect(0.5, 0.5, size - 1, size - 1);

    if (!path.length) return;

    // Full path (dim).
    ctx.strokeStyle = resolveColor("text-faint");
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = 1;
    ctx.beginPath();
    path.forEach((p, i) => {
      const cx = fx(p.x);
      const cy = fy(p.y);
      if (i === 0) ctx.moveTo(cx, cy);
      else ctx.lineTo(cx, cy);
    });
    ctx.stroke();
    ctx.globalAlpha = 1;

    // In-window path (bright).
    const inWindow = path.filter((p) => p.time >= view.start && p.time <= view.end);
    if (inWindow.length) {
      ctx.strokeStyle = resolveColor("accent");
      ctx.lineWidth = 2;
      ctx.beginPath();
      inWindow.forEach((p, i) => {
        const cx = fx(p.x);
        const cy = fy(p.y);
        if (i === 0) ctx.moveTo(cx, cy);
        else ctx.lineTo(cx, cy);
      });
      ctx.stroke();

      // Start (green) and end (red) of the window.
      const start = inWindow[0];
      const end = inWindow[inWindow.length - 1];
      ctx.fillStyle = resolveColor("good");
      ctx.beginPath();
      ctx.arc(fx(start.x), fy(start.y), 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = resolveColor("bad");
      ctx.beginPath();
      ctx.arc(fx(end.x), fy(end.y), 4, 0, Math.PI * 2);
      ctx.fill();
    }

    // Shot locations (nearest pose by time).
    if (shots && shots.length && path.length) {
      ctx.fillStyle = resolveColor("warn");
      ctx.strokeStyle = resolveColor("bg-elev");
      ctx.lineWidth = 1;
      for (const e of shots) {
        const pose = nearestPoseByTime(path, e.time);
        if (!pose) continue;
        ctx.beginPath();
        ctx.arc(fx(pose.x), fy(pose.y), 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Robot marker at cursor.
    if (cursorTime != null) {
      const pose = nearestPoseByTime(path, cursorTime);
      if (pose) {
        const cx = fx(pose.x);
        const cy = fy(pose.y);
        ctx.fillStyle = resolveColor("text");
        ctx.strokeStyle = resolveColor("accent-bright");
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy, 5, 0, Math.PI * 2);
        ctx.fill();
        if (pose.theta != null) {
          // Field heading: 0 deg points +Y (up), increases clockwise on the canvas compass.
          const rad = (pose.theta * Math.PI) / 180;
          const hx = cx + Math.sin(rad) * 16;
          const hy = cy - Math.cos(rad) * 16;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(hx, hy);
          ctx.stroke();
        }
      }
    }
  }, [path, view, cursorTime, shots, imgReady, themeTick]);

  return (
    <div style={{ width: "100%", aspectRatio: "1 / 1", position: "relative" }}>
      <canvas ref={canvasRef} style={{ width: "100%", height: "100%", display: "block", borderRadius: 8 }} />
    </div>
  );
}

function nearestPoseByTime(path: FieldPose[], time: number): FieldPose | null {
  if (!path.length) return null;
  let low = 0;
  let high = path.length - 1;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (path[mid].time < time) low = mid + 1;
    else high = mid;
  }
  if (low > 0 && Math.abs(path[low - 1].time - time) <= Math.abs(path[low].time - time)) return path[low - 1];
  return path[low];
}
