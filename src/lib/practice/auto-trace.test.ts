import { describe, it, expect, afterEach } from "vitest";
import { createGame, step, autoController, AUTO_SECONDS } from "./engine";
import { buildProfileBot, DEFAULT_PROFILE } from "./profile";
import { LOADING_ZONE } from "./field";

/** Deterministic PRNG so the scripted auto (which uses make-rate randomness) is
 * reproducible in the test and does not flake on timing. */
function seedRandom(seed: number) {
  let a = seed >>> 0;
  Math.random = () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("auto never freezes and parks", () => {
  const realRandom = Math.random;
  afterEach(() => {
    Math.random = realRandom;
  });

  it("keeps the robot moving through auto and ends parked", () => {
    seedRandom(12345);
    const g = createGame(buildProfileBot(DEFAULT_PROFILE));
    g.phase = "auto";

    // Track the longest stretch (seconds) the robot sits still while stranded
    // mid-field. The old bug fired the preloads then idled ~20s out of ammo in
    // the open; guard against that. Sitting still is fine once the robot has
    // reached the loading zone (that is PARKING, not a freeze), and while it is
    // tucked up against a flower extracting pollen (an "eat" burst).
    let stillSeconds = 0;
    let maxStill = 0;
    let prev = { x: g.robot.x, y: g.robot.y };
    const dt = 1 / 60;
    const nearPark =
      () =>
        g.robot.x <= LOADING_ZONE.x + LOADING_ZONE.w + 10 &&
        g.robot.y >= LOADING_ZONE.y - 10 &&
        g.robot.y <= LOADING_ZONE.y + LOADING_ZONE.h + 10;

    // Run through the AUTO->TELEOP boundary so the engine assesses AUTO PARK.
    while (g.phase === "auto") {
      step(g, autoController(g), dt);
      const moved = Math.hypot(g.robot.x - prev.x, g.robot.y - prev.y);
      prev = { x: g.robot.x, y: g.robot.y };
      // Only count idling in the open field before the final park window.
      if (g.time < AUTO_SECONDS - 4 && !nearPark()) {
        if (moved < 0.02) stillSeconds += dt;
        else stillSeconds = 0;
        maxStill = Math.max(maxStill, stillSeconds);
      }
    }

    // It should never sit idle stranded in the open for more than a few seconds.
    expect(maxStill).toBeLessThan(4);
    // It should finish parked: the engine awarded AUTO PARK at the buzzer.
    expect(g.score.autoPark).toBeGreaterThan(0);
    // And it should have been productive (at least one tip).
    expect(g.score.autoTips).toBeGreaterThanOrEqual(1);
  });
});
