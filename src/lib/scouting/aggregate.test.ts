import { describe, it, expect } from "vitest";
import { summarizeTeam, summarizeAll, pickScore } from "./aggregate";
import type { MatchEntry } from "./types";

function m(partial: Partial<MatchEntry>): MatchEntry {
  return {
    id: Math.random().toString(36).slice(2),
    scout: "s",
    meet: "LM1",
    team: 8381,
    match: 1,
    alliance: "red",
    autoLeave: false,
    autoPark: false,
    autoTips: 0,
    teleopTips: 0,
    flowers: 0,
    garden: 0,
    teleopPark: false,
    defense: false,
    brokeDown: false,
    driving: 0,
    notes: "",
    ts: 0,
    ...partial,
  };
}

describe("summarizeTeam", () => {
  it("averages counts and computes rates over a team's matches", () => {
    const entries = [
      m({ team: 8381, autoTips: 1, teleopTips: 3, flowers: 2, autoLeave: true, teleopPark: true, driving: 4, brokeDown: false, ts: 10 }),
      m({ team: 8381, autoTips: 1, teleopTips: 1, flowers: 0, autoLeave: true, teleopPark: false, driving: 2, brokeDown: true, ts: 20 }),
      m({ team: 999, autoTips: 5, teleopTips: 5 }), // other team, ignored
    ];
    const s = summarizeTeam(8381, entries);
    expect(s.matchesScouted).toBe(2);
    expect(s.avgAutoTips).toBe(1);
    expect(s.avgTeleopTips).toBe(2);
    expect(s.avgTips).toBe(3); // (1+3)+(1+1) = 4+2 -> mean 3
    expect(s.avgFlowers).toBe(1);
    expect(s.leaveRate).toBe(1); // both left
    expect(s.parkRate).toBe(0.5); // one parked
    expect(s.brokeRate).toBe(0.5);
    expect(s.avgDriving).toBe(3); // (4+2)/2
    expect(s.lastSeen).toBe(20);
  });

  it("ignores unrated driving (0) in the driver average", () => {
    const s = summarizeTeam(1, [m({ team: 1, driving: 0 }), m({ team: 1, driving: 5 })]);
    expect(s.avgDriving).toBe(5);
  });

  it("returns zeros for a team with no matches", () => {
    const s = summarizeTeam(42, []);
    expect(s.matchesScouted).toBe(0);
    expect(s.avgTips).toBe(0);
    expect(s.leaveRate).toBe(0);
  });
});

describe("summarizeAll", () => {
  it("builds one summary per distinct team", () => {
    const all = summarizeAll([m({ team: 1 }), m({ team: 1 }), m({ team: 2 })]);
    expect(all.size).toBe(2);
    expect(all.get(1)?.matchesScouted).toBe(2);
    expect(all.get(2)?.matchesScouted).toBe(1);
  });
});

describe("pickScore", () => {
  it("is zero with no data and rewards tips over a defenseless no-show", () => {
    expect(pickScore(summarizeTeam(1, []))).toBe(0);
    const strong = summarizeTeam(1, [m({ team: 1, autoTips: 1, teleopTips: 3, driving: 5, autoLeave: true, teleopPark: true })]);
    const weak = summarizeTeam(2, [m({ team: 2, teleopTips: 0, driving: 1, brokeDown: true })]);
    expect(pickScore(strong)).toBeGreaterThan(pickScore(weak));
  });
});
