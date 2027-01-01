// Runs AUTO headless over many seeds and reports tips, LEAVE and PARK.
import { createGame, step, autoController, AUTO_SECONDS } from "../../src/lib/practice/engine.ts";
import { buildProfileBot, DEFAULT_PROFILE } from "../../src/lib/practice/profile.ts";
import { FLOWERS, START_X, START_Y } from "../../src/lib/practice/field.ts";

// the four places the routine is meant to come to a stop
const MARKS = [
  { x: START_X, y: START_Y - 6 },
  { x: 34, y: 9 },
  { x: FLOWERS[0].x, y: FLOWERS[0].y + 12 },
  { x: 14.3, y: 19.4 },
];
const atAMark = (x: number, y: number) =>
  MARKS.some((m) => Math.hypot(x - m.x, y - m.y) < 14);

const bot = buildProfileBot(DEFAULT_PROFILE);
const N = Number(process.argv[2] ?? 60);
const tips: Record<number, number> = {};
let parked = 0, leave = 0, worstIdle = 0, worstSeed = 0;
let t1 = 0, t1n = 0, t2 = 0, t2n = 0;

for (let seed = 1; seed <= N; seed++) {
  const s = createGame(bot);
  (s as unknown as { rngState?: number }).rngState = seed;
  s.phase = "auto";
  let lastMove = 0, idle = 0;
  let px = s.robot.x, py = s.robot.y;
  let firstTip = 0, secondTip = 0, prevTips = 0;
  const dt = 1 / 60;
  for (let t = 0; t < AUTO_SECONDS; t += dt) {
    step(s, autoController(s), dt);
    const moved = Math.hypot(s.robot.x - px, s.robot.y - py);
    // only stillness away from a mark counts: standing on its mark feeding
    // the shooter is the routine working, not stranding
    if (moved > 0.02 || atAMark(s.robot.x, s.robot.y)) lastMove = t;
    else idle = Math.max(idle, t - lastMove);
    px = s.robot.x; py = s.robot.y;
    const n = s.score.autoTips;
    if (n > prevTips) {
      if (prevTips === 0) firstTip = t;
      if (n >= 2 && !secondTip) secondTip = t;
      prevTips = n;
    }
  }
  tips[s.score.autoTips] = (tips[s.score.autoTips] ?? 0) + 1;
  if (s.score.autoLeave > 0) leave++;
  if (s.score.autoPark > 0) parked++;
  if (idle > worstIdle) { worstIdle = idle; worstSeed = seed; }
  if (firstTip) { t1 += firstTip; t1n++; }
  if (secondTip) { t2 += secondTip; t2n++; }
}
console.log(`tips ${JSON.stringify(tips)}  parked ${parked}/${N}  leave ${leave}/${N}  worst stranded ${worstIdle.toFixed(1)}s (seed ${worstSeed})`);
console.log(`mean 1st tip ${(t1 / Math.max(1, t1n)).toFixed(1)}s (real ~3.5s)   mean 2nd tip ${(t2 / Math.max(1, t2n)).toFixed(1)}s`);
