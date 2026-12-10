import { describe, it, expect } from "vitest";
import { createGame, step, autoController, AUTO_SECONDS } from "./engine";
import { buildProfileBot, DEFAULT_PROFILE } from "./profile";
import { LOADING_ZONE, inRect } from "./field";

describe("auto never freezes and parks", () => {
  it("keeps the robot moving through auto and ends parked", () => {
    const g = createGame(buildProfileBot(DEFAULT_PROFILE));
    g.phase = "auto";

    // Track the longest stretch (seconds) the robot sits still before the park
    // phase. The old auto fired its preloads then idled ~20s; guard against that.
    let stillSeconds = 0;
    let maxStill = 0;
    let prev = { x: g.robot.x, y: g.robot.y };
    const dt = 1 / 60;

    while (g.time < AUTO_SECONDS - 1) {
      step(g, autoController(g), dt);
      const moved = Math.hypot(g.robot.x - prev.x, g.robot.y - prev.y);
      prev = { x: g.robot.x, y: g.robot.y };
      // Only count idling before the final park approach.
      if (g.time < AUTO_SECONDS - 6) {
        if (moved < 0.02) stillSeconds += dt;
        else stillSeconds = 0;
        maxStill = Math.max(maxStill, stillSeconds);
      }
    }

    // It should never sit idle for more than a couple of seconds mid-auto.
    expect(maxStill).toBeLessThan(3);
    // It should finish in (or next to) the loading zone, ready for AUTO PARK.
    expect(inRect(g.robot.x, g.robot.y, LOADING_ZONE)).toBe(true);
    // And it should have been productive (several tips).
    expect(g.score.autoTips).toBeGreaterThanOrEqual(1);
  });
});
