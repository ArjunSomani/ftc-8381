import { describe, it, expect } from "vitest";
import {
  importTelemetry,
  mapPoseToField,
  unwrapDegrees,
  counterEvents,
  classifyActivity,
  formatSeconds,
  buildHistogram,
  normalizeHeader,
} from "./core";

describe("telemetry core: CSV import", () => {
  const csv = [
    "Runtime, Loop time, State, X, Y, theta, FWVel, Shot count, xVelocity, IntakeVel",
    "0.0, 20, start, 10, 20, 0, 0, 0, 0, 0",
    "0.5, 21, run, 11, 21, 90, 1400, 1, 30, -800",
    "1.0, 19, run, 12, 22, 180, 1450, 2, 0, 0",
    "121.0, 22, done, 0, 0, 0, 0, 2, 0, 0",
    "Stop method invoked at runtime: 125.0",
  ].join("\n");

  it("parses rows, resolves aliases, and skips out-of-window and non-numeric rows", () => {
    const data = importTelemetry(csv);
    expect(data.points).toHaveLength(3); // 121s row ignored, Stop line skipped
    expect(data.ignoredAfterLimit).toBe(1);
    expect(data.skippedRows).toBe(1);
    expect(data.available.flywheelVelocity).toBe(true);
    expect(data.available.shotCount).toBe(true);
    expect(data.startTime).toBeCloseTo(0);
    // endTime reflects the source's max runtime capped at 120, not the last
    // analyzed point, so a post-2:00 row pins it at 120.
    expect(data.endTime).toBe(120);
    expect(data.sourceEndTime).toBe(121);
  });

  it("throws when there is no runtime column", () => {
    expect(() => importTelemetry("Foo,Bar\n1,2")).toThrow(/Runtime/);
  });

  it("normalizes headers ignoring case/space/punctuation", () => {
    expect(normalizeHeader("Loop Time (ms)")).toBe("looptimems");
    expect(normalizeHeader(" Shot Count ")).toBe("shotcount");
  });
});

describe("telemetry core: field transform", () => {
  it("plots red directly and mirrors+rotates blue", () => {
    const red = mapPoseToField(10, 20, 0, "red");
    expect(red).toEqual({ x: 10, y: 20, theta: 0 });
    const blue = mapPoseToField(10, 20, 0, "blue");
    expect(blue?.x).toBe(131);
    expect(blue?.y).toBe(121);
    expect(blue?.theta).toBe(180);
  });
});

describe("telemetry core: angle unwrap", () => {
  it("removes 360-degree wrap discontinuities", () => {
    const unwrapped = unwrapDegrees([170, -170, 170]);
    expect(unwrapped[0]).toBe(170);
    expect(unwrapped[1]).toBeCloseTo(190); // +20 across the +/-180 seam
    expect(unwrapped[2]).toBeCloseTo(170);
  });
});

describe("telemetry core: counter events", () => {
  it("emits an event on each increase", () => {
    const data = importTelemetry(
      ["Runtime, Shot count", "0,0", "1,1", "2,1", "3,3"].join("\n"),
    );
    const events = counterEvents(data.points, "shotCount");
    expect(events.map((e) => e.count)).toEqual([1, 3]);
  });
});

describe("telemetry core: activity classification", () => {
  it("labels shooting, intaking, driving and idle", () => {
    const data = importTelemetry(
      [
        "Runtime, xVelocity, IntakeVel, FWVel",
        "0, 0, 0, 0", // idle
        "0.1, 40, 0, 0", // driving
        "0.2, 0, -900, 0", // intaking
        "0.3, 0, 0, 1500", // shooting
      ].join("\n"),
    );
    const cats = classifyActivity(data.points);
    expect(cats[0]).toBe("stationary");
    expect(cats[1]).toBe("drivingOnly");
    expect(cats[2]).toBe("intakingOnly");
    expect(cats[3]).toBe("shootingOnly");
  });
});

describe("telemetry core: formatSeconds", () => {
  it("carries rounding into the minutes field", () => {
    expect(formatSeconds(119.96)).toBe("2:00");
    expect(formatSeconds(65)).toBe("1:05.0");
    expect(formatSeconds(5.2)).toBe("5.20 s");
  });
});

describe("telemetry core: histogram", () => {
  it("bins finite values and ignores nulls", () => {
    const hist = buildHistogram([1, 2, 2, 3, null, NaN, 5]);
    expect(hist).not.toBeNull();
    expect(hist?.total).toBe(5);
    const counted = hist?.bins.reduce((s, b) => s + b.count, 0);
    expect(counted).toBe(5);
  });
});
