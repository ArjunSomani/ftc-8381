import { describe, it, expect } from "vitest";
import { computeOpr, solveSymmetric } from "./opr";

describe("solveSymmetric", () => {
  it("solves a 3x3 SPD system", () => {
    // [[2,1,1],[1,2,1],[1,1,2]] x = [70,80,90] -> x = [10,20,30]
    const M = [
      [2, 1, 1],
      [1, 2, 1],
      [1, 1, 2],
    ];
    const x = solveSymmetric(M, [70, 80, 90]);
    expect(x[0]).toBeCloseTo(10, 4);
    expect(x[1]).toBeCloseTo(20, 4);
    expect(x[2]).toBeCloseTo(30, 4);
  });
});

describe("computeOpr - hand-computed 3-team case", () => {
  it("recovers true OPRs 10/20/30 from pairwise alliance scores", () => {
    // True OPRs: team1=10, team2=20, team3=30.
    // Alliances: (1,2)=30, (1,3)=40, (2,3)=50.
    const obs = [
      { teams: [1, 2], score: 30, opponentScore: 0 },
      { teams: [1, 3], score: 40, opponentScore: 0 },
      { teams: [2, 3], score: 50, opponentScore: 0 },
    ];
    const r = computeOpr(obs);
    expect(r.opr.get(1)).toBeCloseTo(10, 3);
    expect(r.opr.get(2)).toBeCloseTo(20, 3);
    expect(r.opr.get(3)).toBeCloseTo(30, 3);
  });

  it("CCWM = OPR - DPR", () => {
    const obs = [
      { teams: [1, 2], score: 30, opponentScore: 25 },
      { teams: [1, 3], score: 40, opponentScore: 20 },
      { teams: [2, 3], score: 50, opponentScore: 15 },
    ];
    const r = computeOpr(obs);
    for (const t of [1, 2, 3]) {
      expect(r.ccwm.get(t)).toBeCloseTo((r.opr.get(t) ?? 0) - (r.dpr.get(t) ?? 0), 6);
    }
  });
});
