import { describe, expect, it } from "vitest";
import {
  bests,
  leaderboard,
  placeOf,
  recordsFor,
  sameDriver,
  type PracticeRun,
} from "./scores";

function run(p: Partial<PracticeRun> & { total: number }): PracticeRun {
  return {
    id: p.id ?? `r${p.total}-${p.driver ?? ""}-${p.tips ?? 0}`,
    ts: p.ts ?? "2026-12-20T00:00:00.000Z",
    driver: p.driver ?? "",
    total: p.total,
    auto: p.auto ?? 0,
    teleop: p.teleop ?? p.total,
    tips: p.tips ?? 0,
    cells: p.cells ?? 0,
    flowers: p.flowers ?? 0,
    garden: p.garden ?? 0,
    bottomNectar: p.bottomNectar ?? 0,
    rp: p.rp ?? 0,
    parked: p.parked ?? false,
  };
}

describe("practice best scores", () => {
  it("treats the same name written differently as one driver", () => {
    expect(sameDriver("Zoe", "zoe ")).toBe(true);
    expect(sameDriver(" Arjun ", "arjun")).toBe(true);
    expect(sameDriver("Zoe", "Nakul")).toBe(false);
  });

  it("finds the best run in each category independently", () => {
    const runs = [
      run({ total: 120, auto: 43, teleop: 77, tips: 2 }),
      run({ total: 90, auto: 50, teleop: 40, tips: 4 }),
    ];
    const b = bests(runs);
    expect(b.total?.total).toBe(120);
    // the highest auto and the most tips came from the LOWER scoring run, and
    // a best-of board that only tracked the total would miss both
    expect(b.auto?.auto).toBe(50);
    expect(b.tips?.tips).toBe(4);
    expect(b.teleop?.teleop).toBe(77);
  });

  it("keeps the earlier run when two tie, since matching is not beating", () => {
    const first = run({ id: "first", total: 100 });
    const second = run({ id: "second", total: 100 });
    expect(bests([first, second]).total?.id).toBe("first");
  });

  it("gives a driver one place on the board however many runs they take", () => {
    const runs = [
      run({ driver: "Zoe", total: 80 }),
      run({ driver: "Zoe", total: 140 }),
      run({ driver: "zoe", total: 110 }),
      run({ driver: "Nakul", total: 130 }),
    ];
    const board = leaderboard(runs);
    expect(board).toHaveLength(2);
    expect(board[0].driver.toLowerCase()).toBe("zoe");
    expect(board[0].best.total).toBe(140);
    expect(board[0].runs).toBe(3);
    expect(board[1].driver).toBe("Nakul");
  });

  it("still shows unnamed runs rather than dropping them", () => {
    const board = leaderboard([run({ total: 70 }), run({ total: 95 })]);
    expect(board).toHaveLength(1);
    expect(board[0].best.total).toBe(95);
    expect(board[0].runs).toBe(2);
  });

  it("places a tie behind the score it tied", () => {
    const runs = [run({ driver: "Zoe", total: 140 }), run({ driver: "Nakul", total: 100 })];
    expect(placeOf(runs, 141)).toBe(1);
    expect(placeOf(runs, 140)).toBe(2);
    expect(placeOf(runs, 120)).toBe(2);
    expect(placeOf(runs, 10)).toBe(3);
    expect(placeOf([], 1)).toBe(1);
  });

  it("calls the first run of all a record in everything", () => {
    const r = recordsFor({ total: 88, tips: 2, driver: "Ella" }, []);
    expect(r.personalTotal).toBe(true);
    expect(r.teamTotal).toBe(true);
    expect(r.personalTips).toBe(true);
    expect(r.overPrevious).toBeNull();
  });

  it("separates a personal best from a team best", () => {
    const previous = [
      run({ driver: "Ella", total: 100, tips: 3 }),
      run({ driver: "Kalin", total: 150, tips: 5 }),
    ];
    const r = recordsFor({ total: 120, tips: 2, driver: "Ella" }, previous);
    // better than she has ever done, but still short of the team's best
    expect(r.personalTotal).toBe(true);
    expect(r.teamTotal).toBe(false);
    expect(r.overPrevious).toBe(20);
    // and fewer tips than her own best, so that is not a record
    expect(r.personalTips).toBe(false);
  });

  it("does not call matching your own best a new record", () => {
    const previous = [run({ driver: "Ayan", total: 110 })];
    const r = recordsFor({ total: 110, tips: 0, driver: "Ayan" }, previous);
    expect(r.personalTotal).toBe(false);
    expect(r.overPrevious).toBe(0);
  });

  it("does not credit one driver with another's best", () => {
    const previous = [run({ driver: "Brandon", total: 200 })];
    const r = recordsFor({ total: 60, tips: 0, driver: "Anya" }, previous);
    expect(r.personalTotal).toBe(true);
    expect(r.teamTotal).toBe(false);
    expect(bests(previous, "Anya").total).toBeNull();
  });
});
