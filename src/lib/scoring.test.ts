import { describe, it, expect } from "vitest";
import {
  calculateMatch,
  rpForAlliance,
  DEFAULT_THRESHOLDS,
  type AllianceScoringInput,
  POINTS,
} from "./scoring";

const BLANK: AllianceScoringInput = {
  autoLeaveCount: 0,
  autoParkCount: 0,
  autoTips: 0,
  teleopParkCount: 0,
  teleopTips: 0,
  cellElements: 0,
  flowerElements: 0,
  bottomNectarFlowers: 0,
  gardenElements: 0,
  minorFoulsCommitted: 0,
  majorFoulsCommitted: 0,
};

describe("RP threshold logic", () => {
  it("SWARM triggers at exactly 16 combined LEAVE+PARK points, not below", () => {
    // 2 LEAVE (6) + 2 auto PARK (10) = 16 -> SWARM
    const at16 = rpForAlliance({ swarmValue: 16, totalTips: 0, totalPoints: 50 }, 10, DEFAULT_THRESHOLDS);
    expect(at16.swarm).toBe(true);
    const at15 = rpForAlliance({ swarmValue: 15, totalTips: 0, totalPoints: 50 }, 10, DEFAULT_THRESHOLDS);
    expect(at15.swarm).toBe(false);
  });

  it("POLLINATOR 1 at 4 TIPS, POLLINATOR 2 at 7 TIPS", () => {
    const t4 = rpForAlliance({ swarmValue: 0, totalTips: 4, totalPoints: 1 }, 0, DEFAULT_THRESHOLDS);
    expect(t4.pollinator1).toBe(true);
    expect(t4.pollinator2).toBe(false);
    const t7 = rpForAlliance({ swarmValue: 0, totalTips: 7, totalPoints: 1 }, 0, DEFAULT_THRESHOLDS);
    expect(t7.pollinator1).toBe(true);
    expect(t7.pollinator2).toBe(true);
  });

  it("win = 3 RP, tie = 1 RP, and bonuses stack", () => {
    const win = rpForAlliance({ swarmValue: 16, totalTips: 7, totalPoints: 100 }, 50, DEFAULT_THRESHOLDS);
    expect(win.total).toBe(3 + 1 + 1 + 1); // win + swarm + poll1 + poll2
    const tie = rpForAlliance({ swarmValue: 0, totalTips: 0, totalPoints: 50 }, 50, DEFAULT_THRESHOLDS);
    expect(tie.total).toBe(1);
  });

  it("TBA (null) thresholds never award the bonus", () => {
    const rp = rpForAlliance(
      { swarmValue: 999, totalTips: 999, totalPoints: 100 },
      0,
      { swarm: null, pollinator1: null, pollinator2: null },
    );
    expect(rp.swarm).toBe(false);
    expect(rp.pollinator1).toBe(false);
    expect(rp.bonusRp).toBe(0);
  });
});

describe("fouls credit the opponent", () => {
  it("a committed foul is added to the OTHER alliance's total", () => {
    const red = { ...BLANK, cellElements: 10 }; // 20 teleop pts
    const blue = { ...BLANK, majorFoulsCommitted: 1 }; // credits 20 to red
    const r = calculateMatch(red, blue);
    expect(r.red.ownPoints).toBe(20);
    expect(r.red.foulCredit).toBe(POINTS.majorFoul); // 20 credited FROM blue's foul
    expect(r.red.totalPoints).toBe(40);
    expect(r.blue.foulCredit).toBe(0);
  });

  it("minor foul credits 5 points to the opponent", () => {
    const r = calculateMatch({ ...BLANK, minorFoulsCommitted: 2 }, { ...BLANK });
    expect(r.blue.totalPoints).toBe(2 * POINTS.minorFoul); // 10 to blue
    expect(r.red.totalPoints).toBe(0);
  });
});

describe("scoreAlliance point values", () => {
  it("TIP = 20, LEAVE = 3, PARK = 5", () => {
    const r = calculateMatch(
      { ...BLANK, autoTips: 1, autoLeaveCount: 2, autoParkCount: 2 },
      { ...BLANK },
    );
    // auto: 1 tip (20) + 2 leave (6) + 2 park (10) = 36
    expect(r.red.autoPoints).toBe(36);
    expect(r.red.swarmValue).toBe(6 + 10); // leave + auto park
  });
});
