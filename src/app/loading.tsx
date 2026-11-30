export default function Loading() {
  return (
    <div className="animate-pulse space-y-4">
      <div className="h-8 w-48 rounded-md" style={{ background: "var(--bg-sunken)" }} />
      <div className="grid gap-4 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-28 rounded-xl border" style={{ background: "var(--bg-elev)" }} />
        ))}
      </div>
      <div className="h-64 rounded-xl border" style={{ background: "var(--bg-elev)" }} />
    </div>
  );
}
