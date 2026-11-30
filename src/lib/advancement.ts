/**
 * Advancement math (Appendix B of the spec).
 *
 * Four categories of advancement points (Table 4-1):
 *   1. Qualification performance  — InvERF normal distribution, 16..2
 *   2. Alliance selection         — lead (21 - lead#) or draft (21 - accept#)
 *   3. Playoff advancement        — 1st 40 / 2nd 20 / 3rd 10 / 4th 5
 *   4. Team Judged Awards         — Inspire 60/30/15; others 12/6/3
 *
 * Teams advance only from their first THREE chronological entry-level events.
 */
import { qualificationPhasePoints } from "./inverf";

export interface AllianceSelectionResult {
  kind: "lead" | "drafted" | "not-picked";
  /** lead number or acceptance (draft) number, 1-based. */
  number?: number;
}

export interface AwardResult {
  /** Which award, display name. */
  name: string;
  /** 1 | 2 | 3 — placement. */
  place: 1 | 2 | 3;
  /** Is this the Inspire Award (60/30/15)? Others are 12/6/3. */
  isInspire: boolean;
  /** Is this award eligible for advancement (a Team Judged Award)? */
  eligible: boolean;
}

export interface AdvancementInput {
  qualRank: number | null;
  qualTeamCount: number | null;
  allianceSelection: AllianceSelectionResult;
  /** Playoff finish place: 1-4, or null if did not reach playoffs. */
  playoffPlace: 1 | 2 | 3 | 4 | null;
  awards: AwardResult[];
}

export interface AdvancementBreakdown {
  qualification: number;
  allianceSelection: number;
  playoff: number;
  awards: number;
  total: number;
  /** For tiebreaker display. */
  judgedAwardPoints: number;
}

export function allianceSelectionPoints(sel: AllianceSelectionResult): number {
  if (sel.kind === "not-picked" || !sel.number) return 0;
  // Lead #N -> 21 - N ; drafted (accepted) #N -> 21 - N
  return Math.max(0, 21 - sel.number);
}

export function playoffPoints(place: 1 | 2 | 3 | 4 | null): number {
  switch (place) {
    case 1:
      return 40;
    case 2:
      return 20;
    case 3:
      return 10;
    case 4:
      return 5;
    default:
      return 0;
  }
}

export function awardPoints(award: AwardResult): number {
  if (!award.eligible) return 0;
  if (award.isInspire) return award.place === 1 ? 60 : award.place === 2 ? 30 : 15;
  return award.place === 1 ? 12 : award.place === 2 ? 6 : 3;
}

export function computeAdvancement(input: AdvancementInput): AdvancementBreakdown {
  const qualification =
    input.qualRank && input.qualTeamCount
      ? qualificationPhasePoints(input.qualRank, input.qualTeamCount)
      : 0;
  const allianceSelection = allianceSelectionPoints(input.allianceSelection);
  const playoff = playoffPoints(input.playoffPlace);
  const judgedAwardPoints = input.awards.reduce((a, aw) => a + awardPoints(aw), 0);
  const awards = judgedAwardPoints;
  return {
    qualification,
    allianceSelection,
    playoff,
    awards,
    judgedAwardPoints,
    total: qualification + allianceSelection + playoff + awards,
  };
}

/** Advancement tiebreakers (Table 4-2), highest-priority first. */
export const ADVANCEMENT_TIEBREAKERS: string[] = [
  "Total advancement points",
  "Judged team award points",
  "Playoff advancement points",
  "Alliance selection results points",
  "Qualification phase performance points",
  "Average qualification match points (excluding fouls)",
  "Average qualification AUTO points",
  "Highest individual qualification match points (excluding fouls)",
  "Second-highest individual qualification match points (excluding fouls)",
  "Random selection by the Event Management System",
];

/**
 * Slot-allocation config. NorCal numbers are published on FTC-Events starting
 * early December; until then these are LAST SEASON's observed values and must
 * be shown as "unofficial, set manually".
 */
export interface SlotConfig {
  /** Advancement slots at this kind of event (overridable per event). */
  leagueTournamentSlots: number;
  norcalTotalSlots: number;
  reservedChampionshipSlots: number;
  official: boolean;
  note: string;
}

export const DEFAULT_SLOTS: SlotConfig = {
  leagueTournamentSlots: 3, // Peninsula-style LTs advanced 2-3 teams each
  norcalTotalSlots: 24,
  reservedChampionshipSlots: 10,
  official: false,
  note: "Defaults from last season's observed NorCal allocation. Regional allocations post on FTC-Events starting early December — override in src/config/slots.ts once published.",
};
