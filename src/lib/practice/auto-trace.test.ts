import { describe, it, expect, afterEach } from "vitest";
import { createGame, step, autoController, AUTO_SECONDS } from "./engine";
import { buildProfileBot, DEFAULT_PROFILE } from "./profile";
import { FLOWERS, START_X, START_Y } from "./field";

/**
 * The scripted AUTO is deterministic by design (every lob lands, see the
 * `sure` branch in the engine), so this needs no seeding. It is kept as a
 * guard against the routine stranding itself.
 */
describe("our AUTO holds its marks and never strands itself", () => {
  const realRandom = Math.random;
  afterEach(() => {
    Math.random = realRandom;
  });

  // Everywhere the routine is supposed to come to a stop, from the team's own
  // description: the starting TILE, the shooting spot beside the far FLOWER,
  // square in front of that FLOWER, and the corner of the LOADING ZONE.
  const MARKS = [
    { name: "starting TILE", x: START_X, y: START_Y - 6 },
    { name: "far shooting spot", x: 34, y: 9 },
    { name: "in front of the FLOWER", x: FLOWERS[0].x, y: FLOWERS[0].y + 12 },
    { name: "LOADING ZONE corner", x: 14.3, y: 19.4 },
  ];
  const atAMark = (x: number, y: number) =>
    MARKS.some((m) => Math.hypot(x - m.x, y - m.y) < 14);

  it("only ever stands still on one of its marks", () => {
    const g = createGame(buildProfileBot(DEFAULT_PROFILE));
    g.phase = "auto";
    const dt = 1 / 60;
    let prev = { x: g.robot.x, y: g.robot.y };
    let still = 0;
    let strandedFor = 0;

    // Run through the AUTO -> TELEOP boundary so the engine assesses AUTO PARK.
    while (g.phase === "auto") {
      step(g, autoController(g), dt);
      const moved = Math.hypot(g.robot.x - prev.x, g.robot.y - prev.y);
      prev = { x: g.robot.x, y: g.robot.y };
      if (moved < 0.02) still += dt;
      else still = 0;
      // Standing still out in the open, away from every mark, is the failure
      // we care about: that is the robot hung up on something or out of ideas.
      if (!atAMark(g.robot.x, g.robot.y)) strandedFor = Math.max(strandedFor, still);
    }

    expect(strandedFor).toBeLessThan(1);
  });

  it("delivers the same two TIPS, LEAVE and PARK every single run", () => {
    // The whole point of the AUTO being deterministic is that a driver gets the
    // same FIELD to take over every time they practise.
    for (let run = 0; run < 5; run++) {
      const g = createGame(buildProfileBot(DEFAULT_PROFILE));
      g.phase = "auto";
      while (g.phase === "auto") step(g, autoController(g), 1 / 60);
      expect(g.score.autoTips).toBe(2);
      expect(g.score.autoLeave).toBeGreaterThan(0);
      expect(g.score.autoPark).toBeGreaterThan(0);
    }
  });

  it("fires exactly twelve lobs, in three fours", () => {
    const g = createGame(buildProfileBot(DEFAULT_PROFILE));
    g.phase = "auto";
    let fired = 0;
    while (g.phase === "auto") {
      step(g, autoController(g), 1 / 60);
      if (g.justShot) fired++;
    }
    expect(fired).toBe(12);
  });
});
