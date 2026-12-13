// Preloaded telemetry catalog across all league meets. The CSV payloads live in
// ./data/<slug>.json and are dynamically imported only when a segment is
// selected, so the gated page never ships the full ~10 MB up front.
import manifest from "./data/manifest.json";

export type Segment = "auto" | "teleop";
export type Alliance = "red" | "blue";

export interface SegmentEntry {
  slug: string;
  eventCode: string;
  eventName: string;
  matchN: number;
  matchId: number;
  alliance: Alliance;
  segment: Segment;
  rows: number;
  kb: number;
}

export interface PreloadedMatch {
  /** Unique across events, e.g. "USCANOPNM2-m4". */
  id: string;
  matchN: number; // chronological order we played at that meet (1..5)
  matchId: number; // FTCScout quals matchId (NOT unique across events)
  eventCode: string;
  eventName: string;
  alliance: Alliance;
  label: string; // "Quals 16"
  auto?: SegmentEntry;
  teleop?: SegmentEntry;
}

export interface PreloadedEvent {
  eventCode: string;
  eventName: string;
  matches: PreloadedMatch[];
}

export const TELEMETRY_SEASON = 2026;

const entries = manifest as SegmentEntry[];

const matchKey = (eventCode: string, matchN: number) => `${eventCode}:${matchN}`;
const matchUid = (eventCode: string, matchN: number) => `${eventCode}-m${matchN}`;

export const PRELOADED_MATCHES: PreloadedMatch[] = (() => {
  const byKey = new Map<string, PreloadedMatch>();
  for (const entry of entries) {
    const key = matchKey(entry.eventCode, entry.matchN);
    let match = byKey.get(key);
    if (!match) {
      match = {
        id: matchUid(entry.eventCode, entry.matchN),
        matchN: entry.matchN,
        matchId: entry.matchId,
        eventCode: entry.eventCode,
        eventName: entry.eventName,
        alliance: entry.alliance,
        label: `Quals ${entry.matchId}`,
      };
      byKey.set(key, match);
    }
    if (entry.segment === "auto") match.auto = entry;
    else match.teleop = entry;
  }
  // Newest event first, then chronological match order within the event.
  return [...byKey.values()].sort(
    (a, b) => b.eventCode.localeCompare(a.eventCode) || a.matchN - b.matchN,
  );
})();

/** Matches grouped by event, for a grouped picker. Newest event first. */
export const PRELOADED_EVENTS: PreloadedEvent[] = (() => {
  const byEvent = new Map<string, PreloadedEvent>();
  for (const m of PRELOADED_MATCHES) {
    let ev = byEvent.get(m.eventCode);
    if (!ev) {
      ev = { eventCode: m.eventCode, eventName: m.eventName, matches: [] };
      byEvent.set(m.eventCode, ev);
    }
    ev.matches.push(m);
  }
  return [...byEvent.values()].sort((a, b) => b.eventCode.localeCompare(a.eventCode));
})();

export function preloadedMatchByUid(id: string): PreloadedMatch | undefined {
  return PRELOADED_MATCHES.find((m) => m.id === id);
}

/** Look up a preloaded match by its event + FTCScout matchId (matchId alone is
 * not unique across events). */
export function preloadedMatchById(eventCode: string, matchId: number): PreloadedMatch | undefined {
  return PRELOADED_MATCHES.find((m) => m.eventCode === eventCode && m.matchId === matchId);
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
