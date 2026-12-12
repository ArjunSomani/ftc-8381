/**
 * On-demand cache refresh for the live site.
 *
 * The stats, league, matches and team pages are ISR: they serve cached data
 * and re-fetch FTCScout on a timer (matches within a minute, season aggregates
 * within an hour). Right after a competition you usually don't want to wait, so
 * this route flushes every cached FTCScout response at once by revalidating the
 * shared "ftcscout" cache tag. The next page view re-fetches fresh data.
 *
 * Usage (after a meet posts results):
 *   https://<your-site>/api/revalidate?secret=YOUR_SECRET
 *
 * Set REVALIDATE_SECRET in the Vercel project's Environment Variables first
 * (any hard-to-guess string). The secret keeps strangers from forcing repeated
 * re-fetches. Both GET (paste in a browser) and POST work.
 */
import { NextResponse, type NextRequest } from "next/server";
import { revalidateTag } from "next/cache";
import { FTCSCOUT_TAG } from "@/lib/ftcscout";

export const dynamic = "force-dynamic";

function handle(req: NextRequest) {
  const expected = process.env.REVALIDATE_SECRET;
  if (!expected) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "REVALIDATE_SECRET is not set. Add it in the Vercel project settings (Environment Variables), redeploy, then retry.",
      },
      { status: 500 },
    );
  }
  const provided =
    req.nextUrl.searchParams.get("secret") ??
    req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ??
    null;
  if (provided !== expected) {
    return NextResponse.json({ ok: false, error: "Bad or missing secret." }, { status: 401 });
  }
  revalidateTag(FTCSCOUT_TAG);
  return NextResponse.json({
    ok: true,
    revalidated: FTCSCOUT_TAG,
    message: "FTCScout data flushed. The next page view will re-fetch fresh stats.",
    now: new Date().toISOString(),
  });
}

export function GET(req: NextRequest) {
  return handle(req);
}

export function POST(req: NextRequest) {
  return handle(req);
}
