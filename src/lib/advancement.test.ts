import { describe, it, expect } from "vitest";
import {
  allianceSelectionPoints,
  playoffPoints,
  awardPoints,
  computeAdvancement,
} from "./advancement";

describe("alliance selection points (21 - N)", () => {
  it("lead #3 -> 18", () => {
    expect(allianceSelectionPoints({ kind: "lead", number: 3 })).toBe(18);
  });
  it("third drafted -> 18", () => {
    expect(allianceSelectionPoints({ kind: "drafted", number: 3 })).toBe(18);
  });
  it("not picked -> 0", () => {
    expect(allianceSelectionPoints({ kind: "not-picked" })).toBe(0);
  });
});

describe("playoff points", () => {
  it("40/20/10/5", () => {
    expect(playoffPoints(1)).toBe(40);
    expect(playoffPoints(2)).toBe(20);
    expect(playoffPoints(3)).toBe(10);
    expect(playoffPoints(4)).toBe(5);
    expect(playoffPoints(null)).toBe(0);
  });
});

describe("award points", () => {
  it("Inspire 60/30/15", () => {
    expect(awardPoints({ name: "Inspire", place: 1, isInspire: true, eligible: true })).toBe(60);
    expect(awardPoints({ name: "Inspire", place: 2, isInspire: true, eligible: true })).toBe(30);
    expect(awardPoints({ name: "Inspire", place: 3, isInspire: true, eligible: true })).toBe(15);
  });
  it("other eligible awards 12/6/3", () => {
    expect(awardPoints({ name: "Design", place: 1, isInspire: false, eligible: true })).toBe(12);
    expect(awardPoints({ name: "Design", place: 2, isInspire: false, eligible: true })).toBe(6);
    expect(awardPoints({ name: "Design", place: 3, isInspire: false, eligible: true })).toBe(3);
  });
  it("ineligible awards (Dean's List etc.) score 0", () => {
    expect(awardPoints({ name: "Dean's List", place: 1, isInspire: false, eligible: false })).toBe(0);
  });
});

describe("computeAdvancement total", () => {
  it("sums all four categories", () => {
    const r = computeAdvancement({
      qualRank: 1,
      qualTeamCount: 24,
      allianceSelection: { kind: "lead", number: 1 }, // 20
      playoffPlace: 1, // 40
      awards: [{ name: "Inspire", place: 2, isInspire: true, eligible: true }], // 30
    });
    expect(r.qualification).toBe(16);
    expect(r.allianceSelection).toBe(20);
    expect(r.playoff).toBe(40);
    expect(r.awards).toBe(30);
    expect(r.total).toBe(16 + 20 + 40 + 30);
  });
});
