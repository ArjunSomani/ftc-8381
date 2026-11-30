import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <div className="text-4xl">⬡</div>
      <h1 className="mt-3 text-xl font-bold">Not found</h1>
      <p className="mt-2 text-sm text-[var(--text-dim)]">
        That page, match, or event doesn&apos;t exist.
      </p>
      <Link
        href="/"
        className="mt-4 inline-block rounded-md px-4 py-2 text-sm font-semibold"
        style={{ background: "var(--accent)", color: "var(--on-accent)" }}
      >
        Back to dashboard
      </Link>
    </div>
  );
}
