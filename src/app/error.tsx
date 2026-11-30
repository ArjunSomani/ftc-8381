"use client";

export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <div className="text-4xl">⬡</div>
      <h1 className="mt-3 text-xl font-bold">Something went off the rails</h1>
      <p className="mt-2 text-sm text-[var(--text-dim)]">
        A data source may be temporarily unavailable. This is usually transient.
      </p>
      <button
        onClick={reset}
        className="mt-4 rounded-md px-4 py-2 text-sm font-semibold"
        style={{ background: "var(--accent)", color: "var(--on-accent)" }}
      >
        Try again
      </button>
    </div>
  );
}
