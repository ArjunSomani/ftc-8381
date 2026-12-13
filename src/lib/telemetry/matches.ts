// Preloaded telemetry catalog for League Meet 1. The CSV payloads live in
// ./data/<slug>.json and are dynamically imported only when a segment is
// selected, so the gated page never ships all 5 MB up front.
import manifest from "./data/manifest.json";

export type Segment = "auto" | "teleop";
export type Alliance = "red" | "blue";

export interface SegmentEntry {
  slug: string;
  matchN: number;
  matchId: number;
  alliance: Alliance;
  segment: Segment;
  rows: number;
  kb: number;
}

export interface PreloadedMatch {
  matchN: number; // chronological order we played (1..5)
  matchId: number; // FTCScout quals matchId
  eventCode: string;
  eventName: string;
  alliance: Alliance;
  label: string; // "Match 1 - Quals 1"
  auto?: SegmentEntry;
  teleop?: SegmentEntry;
}

export const TELEMETRY_EVENT_CODE = "USCANOPNM1";
export const TELEMETRY_EVENT_NAME = "League Meet 1";
export const TELEMETRY_SEASON = 2026;

const entries = manifest as SegmentEntry[];

export const PRELOADED_MATCHES: PreloadedMatch[] = (() => {
  const byMatch = new Map<number, PreloadedMatch>();
  for (const entry of entries) {
    let match = byMatch.get(entry.matchN);
    if (!match) {
      match = {
        matchN: entry.matchN,
        matchId: entry.matchId,
        eventCode: TELEMETRY_EVENT_CODE,
        eventName: TELEMETRY_EVENT_NAME,
        alliance: entry.alliance,
        label: `Match ${entry.matchN} · Quals ${entry.matchId}`,
      };
      byMatch.set(entry.matchN, match);
    }
    if (entry.segment === "auto") match.auto = entry;
    else match.teleop = entry;
  }
  return [...byMatch.values()].sort((a, b) => a.matchN - b.matchN);
})();

/** Matches (by FTCScout matchId) that have preloaded telemetry, for the event. */
export const TELEMETRY_MATCH_IDS: number[] = PRELOADED_MATCHES.map((m) => m.matchId);

export function preloadedMatchById(eventCode: string, matchId: number): PreloadedMatch | undefined {
  if (eventCode !== TELEMETRY_EVENT_CODE) return undefined;
  return PRELOADED_MATCHES.find((m) => m.matchId === matchId);
}

const segmentCache = new Map<string, string>();

/** Lazily fetch the compacted CSV text for a segment slug. */
export async function loadSegmentCsv(slug: string): Promise<string> {
  const cached = segmentCache.get(slug);
  if (cached != null) return cached;
  const mod = (await import(`./data/${slug}.json`)) as { default: { csv: string } } | { csv: string };
  const csv = "default" in mod ? mod.default.csv : mod.csv;
  segmentCache.set(slug, csv);
  return csv;
}
