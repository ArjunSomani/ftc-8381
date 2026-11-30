"use client";

import { useState, useRef } from "react";

/**
 * A small "?" affordance that reveals a one-line explainer. Every stat that
 * could be misread (OPR, RP, advancement points, the 10-match divisor) gets one.
 * Works on tap (mobile pits) and hover.
 */
export default function InfoTip({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  return (
    <span
      className="relative inline-flex"
      onMouseEnter={() => {
        if (timer.current) clearTimeout(timer.current);
        setOpen(true);
      }}
      onMouseLeave={() => {
        timer.current = setTimeout(() => setOpen(false), 80);
      }}
    >
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((o) => !o);
        }}
        className="grid h-3.5 w-3.5 place-items-center rounded-full border text-[9px] font-bold leading-none text-[var(--text-faint)] transition-colors hover:text-[var(--accent)]"
        aria-label="More info"
      >
        ?
      </button>
      {open && (
        <span
          role="tooltip"
          className="absolute left-1/2 top-full z-50 mt-1.5 w-56 -translate-x-1/2 rounded-lg border px-3 py-2 text-[11px] font-normal normal-case leading-snug tracking-normal shadow-lg"
          style={{ background: "var(--bg-elev)", color: "var(--text)" }}
        >
          {text}
        </span>
      )}
    </span>
  );
}
