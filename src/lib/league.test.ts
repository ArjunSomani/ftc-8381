import { describe, it, expect } from "vitest";
import {
  meetPhaseAverageRp,
  projectedMeetSeasonRp,
  bestNRpSum,
  finalStandingAverageRp,
  effectiveDivisor,
} from "./league";

describe("league 10-match normalization (meet phase)", () => {
  it("divides by a constant 10 regardless of matches played", () => {
    // 8381's real baseline: 22 RP over 5 matches shows as 2.20, not 4.40.
    expect(meetPhaseAverageRp(22)).toBeCloseTo(2.2, 6);
  });

  it("projects the full-season total at the current pace", () => {
    // 22 RP / 5 played = 4.4/match -> projected 44 total over 10.
    expect(projectedMeetSeasonRp(22, 5)).toBeCloseTo(44, 6);
  });

  it("handles zero matches played", () => {
    expect(projectedMeetSeasonRp(0, 0)).toBe(0);
  });
});

describe("league tournament final standings (best 10 meets + tournament)", () => {
  it("selects the best 10 meet-match RP values", () => {
    const perMatch = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 4]; // 12 meet matches
    // best 10 = drop the two lowest (0 and 1) -> sum = (2+...+10) + 4 = 54 + 4 = 58
    expect(bestNRpSum(perMatch, 10)).toBe(58);
  });

  it("divides by 15 (best 10 meets + 5 tournament matches)", () => {
    const meets = [4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4]; // all 4s, best 10 sum = 40
    const tourney = [5, 5, 5, 5, 5]; // 5 matches, sum = 25
    const r = finalStandingAverageRp(meets, tourney);
    expect(r.divisor).toBe(15);
    expect(r.bestMeetRp).toBe(40);
    expect(r.tournamentRp).toBe(25);
    expect(r.averageRp).toBeCloseTo((40 + 25) / 15, 6);
  });

  it("respects the EMS matchesCounted when provided", () => {
    expect(effectiveDivisor(10, "meet")).toBe(10);
    expect(effectiveDivisor(15, "tournament")).toBe(15);
    expect(effectiveDivisor(undefined, "meet")).toBe(10);
    expect(effectiveDivisor(undefined, "tournament")).toBe(15);
  });
});
