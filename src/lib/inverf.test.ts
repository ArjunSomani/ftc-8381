import { describe, it, expect } from "vitest";
import { inverf, erf, qualificationPhasePoints, ALPHA } from "./inverf";

describe("inverf / erf", () => {
  it("erf and inverf are inverses", () => {
    for (const x of [-0.9, -0.5, -0.1, 0, 0.1, 0.5, 0.9]) {
      expect(inverf(erf(x))).toBeCloseTo(x, 4);
    }
  });

  it("inverf(0) = 0 and is monotonic", () => {
    expect(inverf(0)).toBe(0);
    expect(inverf(0.5)).toBeGreaterThan(0);
    expect(inverf(-0.5)).toBeLessThan(0);
  });

  it("matches known value inverf(0.5) ≈ 0.4769", () => {
    expect(inverf(0.5)).toBeCloseTo(0.476936, 4);
  });
});

describe("qualificationPhasePoints (§4.1.1)", () => {
  it("awards 16 points at rank 1", () => {
    for (const N of [8, 16, 24, 40, 60]) {
      expect(qualificationPhasePoints(1, N)).toBe(16);
    }
  });

  it("awards the clamped minimum at the lowest rank, approaching 2", () => {
    // The (N-2R+2) numerator makes the bottom rank reach exactly 2 only
    // asymptotically; for a finite field the lowest rank clamps to ~3-4 and
    // the value decreases toward the floor of 2 as N grows. Always >= 2.
    for (const N of [8, 16, 24, 40]) {
      const low = qualificationPhasePoints(N, N);
      expect(low).toBeGreaterThanOrEqual(2);
      // Small fields bottom out higher (N=8 -> 6); larger fields approach 2.
      expect(low).toBeLessThanOrEqual(7);
    }
    // Larger events push the lowest rank closer to the floor than smaller ones.
    expect(qualificationPhasePoints(80, 80)).toBeLessThanOrEqual(
      qualificationPhasePoints(8, 8),
    );
  });

  it("is monotonically non-increasing from rank 1 to N", () => {
    const N = 30;
    let prev = Infinity;
    for (let r = 1; r <= N; r++) {
      const p = qualificationPhasePoints(r, N);
      expect(p).toBeLessThanOrEqual(prev);
      expect(p).toBeGreaterThanOrEqual(2);
      expect(p).toBeLessThanOrEqual(16);
      prev = p;
    }
  });

  it("places the middle rank near the center of the 2..16 range", () => {
    const N = 24;
    const top = qualificationPhasePoints(1, N); // 16
    const mid = qualificationPhasePoints(Math.ceil(N / 2), N);
    // Normal distribution: top pinned at 16, middle near the center (~9-10).
    expect(top).toBe(16);
    expect(mid).toBeGreaterThanOrEqual(8);
    expect(mid).toBeLessThanOrEqual(11);
  });

  it("uses alpha = 1.07", () => {
    expect(ALPHA).toBe(1.07);
  });
});
