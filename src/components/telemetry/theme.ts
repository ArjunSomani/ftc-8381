"use client";

import { useEffect, useState } from "react";

// Canvas cannot use CSS variables directly, so we resolve them to concrete
// colors at draw time and force a redraw whenever the theme flips.

export function useThemeTick(): number {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const bump = () => setTick((t) => t + 1);
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    media.addEventListener("change", bump);
    const observer = new MutationObserver(bump);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "class"] });
    return () => {
      media.removeEventListener("change", bump);
      observer.disconnect();
    };
  }, []);
  return tick;
}

const FALLBACK: Record<string, string> = {
  bg: "#090b11",
  "bg-elev": "#121724",
  "bg-sunken": "#0c0f18",
  border: "#1f2635",
  "border-strong": "#2d3850",
  text: "#e8ecf5",
  "text-dim": "#97a2b8",
  "text-faint": "#58637a",
  accent: "#5296ff",
  "accent-bright": "#6aa6ff",
  good: "#2dd4bf",
  bad: "#f26d6d",
  warn: "#e6a23c",
};

/** Resolve a CSS custom-property token (e.g. "accent") or pass through a hex. */
export function resolveColor(token: string): string {
  if (token.startsWith("#") || token.startsWith("rgb") || token.startsWith("hsl")) return token;
  if (typeof window === "undefined") return FALLBACK[token] ?? "#888";
  const value = getComputedStyle(document.documentElement).getPropertyValue(`--${token}`).trim();
  return value || FALLBACK[token] || "#888";
}

export interface Palette {
  bg: string;
  panel: string;
  grid: string;
  gridStrong: string;
  text: string;
  textDim: string;
  textFaint: string;
  band: string;
}

export function readPalette(): Palette {
  return {
    bg: resolveColor("bg-elev"),
    panel: resolveColor("bg-sunken"),
    grid: resolveColor("border"),
    gridStrong: resolveColor("border-strong"),
    text: resolveColor("text"),
    textDim: resolveColor("text-dim"),
    textFaint: resolveColor("text-faint"),
    band: resolveColor("accent"),
  };
}

/** Size a canvas's backing store to its CSS box at the device pixel ratio. */
export function fitCanvas(canvas: HTMLCanvasElement, cssHeight?: number): { w: number; h: number; dpr: number } {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth || 600;
  const h = cssHeight ?? canvas.clientHeight ?? 220;
  const bw = Math.round(w * dpr);
  const bh = Math.round(h * dpr);
  if (canvas.width !== bw) canvas.width = bw;
  if (canvas.height !== bh) canvas.height = bh;
  return { w, h, dpr };
}
