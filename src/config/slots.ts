/**
 * ───────────────────────────────────────────────────────────────────────────
 *  ADVANCEMENT SLOT ALLOCATION — EDIT THIS FILE WHEN OFFICIAL NUMBERS POST
 * ───────────────────────────────────────────────────────────────────────────
 *
 * NorCal publishes advancement numbers per event. Regional allocations post on
 * FTC-Events starting in early December. Until then, the values below are LAST
 * SEASON's observed allocation and are marked `official: false` so the UI shows
 * an "unofficial, set manually" banner.
 *
 * To update: set the per-event slot counts, flip `official` to true, and adjust
 * `note`. Nothing else in the app hardcodes these numbers.
 */
import type { SlotConfig } from "@/lib/advancement";
import { DEFAULT_SLOTS } from "@/lib/advancement";
import { EVENT_CODES } from "@/lib/constants";

/** Global, NorCal-wide allocation. */
export const SLOT_CONFIG: SlotConfig = {
  ...DEFAULT_SLOTS,
  // official: true,   // ← flip once allocations are published on FTC-Events
};

/**
 * Per-event advancement slot counts. Key = event code.
 * Defaults applied when an event is not listed here.
 */
export const EVENT_SLOTS: Record<string, number> = {
  [EVENT_CODES.norcalChampionship]: 24, // Regional Championship (placeholder)
  // League tournaments typically advance 2-3 teams; set the real LT code here.
};

export function slotsForEvent(eventCode: string): number {
  return EVENT_SLOTS[eventCode] ?? SLOT_CONFIG.leagueTournamentSlots;
}
