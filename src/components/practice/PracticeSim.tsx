"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import BestScores from "./BestScores";
import {
  addRun,
  bests,
  fetchRuns,
  loadDriver,
  placeOf,
  recordsFor,
  type PracticeRun,
  type Records,
} from "@/lib/practice/scores";
import { type BotSpec } from "@/lib/practice/bots";
import {
  createGame,
  step,
  autoController,
  totalScore,
  rpState,
  nectarAvailable,
  nectarFeedBlocked,
  FLYWHEEL_READY,
  AUTO_SECONDS,
  MATCH_SECONDS,
  SOLO_SWARM,
  NO_INPUT,
  type GameState,
  type Input,
  type Phase,
  type Score,
} from "@/lib/practice/engine";
import { ROBOT } from "@/lib/practice/robot-model";
import { FIELD } from "@/lib/practice/field";
import { buildTeamBot, STRAIGHT_CAP, STRAFE_CAP } from "@/lib/practice/profile";
import { DEFAULT_THRESHOLDS } from "@/lib/scoring";
import { SectionTitle, InfoTip } from "@/components/ui";
import { draw } from "./render";
import type { Renderer3D } from "./three-field";

const DEAD = 0.16;
function dz(v: number): number {
  return Math.abs(v) < DEAD ? 0 : v;
}
function fmtClock(t: number): string {
  const left = Math.max(0, Math.ceil(MATCH_SECONDS - t));
  const m = Math.floor(left / 60);
  const s = left % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

interface Hud {
  time: number;
  phase: Phase;
  auto: number;
  teleop: number;
  total: number;
  projected: number;
  tips: number;
  held: number;
  cap: number;
  swarmValue: number;
  swarm: boolean;
  p1: boolean;
  p2: boolean;
  score: Score;
  turret: boolean;
  locked: boolean;
  spun: boolean;
  nectarEntered: number;
  nectarAvail: number;
  nectarBlocked: boolean;
}

export default function PracticeSim() {
  const [screen, setScreen] = useState<"menu" | "play">("menu");
  const [isTouch, setIsTouch] = useState(false);
  const [paused, setPaused] = useState(false);
  const [hud, setHud] = useState<Hud | null>(null);
  const [done, setDone] = useState<Hud | null>(null);
  const [view, setView] = useState<"2d" | "3d">("3d");
  const [driver, setDriver] = useState("");
  /** Runs recorded before the one being driven, which is what a record beats. */
  const [history, setHistory] = useState<PracticeRun[]>([]);
  const [records, setRecords] = useState<Records | null>(null);
  const [place, setPlace] = useState<number | null>(null);
  const [boardKey, setBoardKey] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const gameRef = useRef<GameState | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastRef = useRef<number>(0);
  const keysRef = useRef<Set<string>>(new Set());
  const mouseRef = useRef({ x: 0, y: 0, active: false, down: false });
  const touchRef = useRef({ dx: 0, dy: 0, ax: 0, ay: 0, aimActive: false, shoot: false, deposit: false });
  const pausedRef = useRef(false);
  const hudTick = useRef(0);
  const threeRef = useRef<HTMLDivElement | null>(null);
  const r3dRef = useRef<Renderer3D | null>(null);
  const viewRef = useRef<"2d" | "3d">("3d");

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    viewRef.current = view;
  }, [view]);

  useEffect(() => {
    setIsTouch(typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches);
    setDriver(loadDriver());
  }, []);

  // The board as it stood before this run, so the buzzer can say what was
  // beaten. Pulled again after each run rather than patched, so a score set on
  // somebody else's laptop counts too.
  useEffect(() => {
    let live = true;
    fetchRuns().then((r) => {
      if (live) setHistory(r.runs);
    });
    return () => {
      live = false;
    };
  }, [boardKey]);

  // The sim is locked to team 8381's real robot.
  const activeBot = useCallback((): BotSpec => buildTeamBot(), []);

  const readInput = useCallback((): Input => {
    const g = gameRef.current;
    if (!g) return NO_INPUT;
    let fwd = 0,
      strafe = 0,
      turn = 0;
    let shoot = false,
      deposit = false;
    let aim: number | null = null;
    const k = keysRef.current;

    if (k.has("w") || k.has("arrowup")) fwd += 1;
    if (k.has("s") || k.has("arrowdown")) fwd -= 1;
    if (k.has("d")) strafe += 1;
    if (k.has("a")) strafe -= 1;
    if (k.has("e")) turn += 1;
    if (k.has("q")) turn -= 1;
    if (k.has("arrowright") && !k.has("d")) turn += 1;
    if (k.has("arrowleft") && !k.has("a")) turn -= 1;
    if (k.has(" ")) shoot = true;
    if (k.has("f")) deposit = true;

    const m = mouseRef.current;
    const r = g.robot;
    if (m.active) aim = Math.atan2(m.y - r.y, m.x - r.x);
    if (m.down) shoot = true;

    // Gamepad: first connected pad.
    const pads = typeof navigator !== "undefined" && navigator.getGamepads ? navigator.getGamepads() : [];
    for (const gp of pads) {
      if (!gp) continue;
      strafe += dz(gp.axes[0] ?? 0);
      fwd += -dz(gp.axes[1] ?? 0);
      const rx = dz(gp.axes[2] ?? 0);
      const ry = dz(gp.axes[3] ?? 0);
      if (Math.hypot(rx, ry) > 0.35) aim = Math.atan2(ry, rx);
      else turn += rx;
      const btn = (i: number) => gp.buttons[i] && gp.buttons[i].value > 0.3;
      if (btn(7) || btn(0)) shoot = true;
      if (btn(6) || btn(1)) deposit = true;
      break;
    }

    const t = touchRef.current;
    strafe += t.dx;
    fwd += t.dy;
    if (t.aimActive) aim = Math.atan2(t.ay, t.ax);
    if (t.shoot) shoot = true;
    if (t.deposit) deposit = true;

    return {
      fwd: Math.max(-1, Math.min(1, fwd)),
      strafe: Math.max(-1, Math.min(1, strafe)),
      turn: Math.max(-1, Math.min(1, turn)),
      aimHeading: aim,
      shoot,
      deposit,
    };
  }, []);

  /**
   * Bank a finished run. Guarded by a ref rather than by `done`, because the
   * loop can tick again before React has re-rendered with it and we would
   * record the same match twice.
   */
  const savedRef = useRef(false);
  const recordRun = useCallback(
    (snap: Hud) => {
      if (savedRef.current) return;
      savedRef.current = true;
      const rp = (snap.swarm ? 1 : 0) + (snap.p1 ? 1 : 0) + (snap.p2 ? 1 : 0);
      const row = {
        driver: driver.trim(),
        total: snap.total,
        auto: snap.auto,
        teleop: snap.teleop,
        tips: snap.tips,
        cells: snap.score.cellsRemaining,
        flowers: snap.score.flowerElements,
        garden: snap.score.garden,
        bottomNectar: snap.score.bottomNectar,
        rp,
        parked: snap.score.teleopPark > 0,
      };
      // judged against the board as it stood BEFORE this run
      setRecords(recordsFor(row, history));
      setPlace(placeOf(history, snap.total));
      addRun(row).then(() => setBoardKey((k) => k + 1));
    },
    [driver, history],
  );

  const loop = useCallback(
    (now: number) => {
      const g = gameRef.current;
      if (!g) return;
      const dt = Math.min(0.05, (now - lastRef.current) / 1000 || 0);
      lastRef.current = now;
      const is3d = viewRef.current === "3d";

      if (!pausedRef.current && g.phase !== "done" && g.phase !== "pre") {
        let input = g.phase === "auto" ? autoController(g) : readInput();
        // Drive is robot-centric (relative to the chassis), so it is the same in
        // both views. In the 3D view the mouse is over a perspective canvas, so
        // its field-plane aim is meaningless; drop it (keyboard/stick turn still
        // rotates the robot).
        if (is3d && g.phase !== "auto") {
          input = { ...input, aimHeading: null };
        }
        step(g, input, dt);
      }

      if (is3d && r3dRef.current) {
        r3dRef.current.update(g);
        r3dRef.current.render();
      } else {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext("2d");
        if (canvas && ctx) {
          // Self-heal the backing-store size to the element's CSS size. The 2D
          // canvas only mounts when its view is active, so a one-time sizing can
          // miss it; keeping it in sync here avoids a cropped/zoomed field.
          const dpr = window.devicePixelRatio || 1;
          const cssW = Math.round((canvas.clientWidth || 540) * dpr);
          if (cssW > 0 && canvas.width !== cssW) {
            canvas.width = cssW;
            canvas.height = cssW;
          }
          const px = canvas.width / dpr;
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, px, px);
          draw(ctx, g, px);
        }
      }

      hudTick.current++;
      if (hudTick.current % 6 === 0) {
        const ts = totalScore(g.score, g.phase === "done");
        const rp = rpState(g.score);
        const snap: Hud = {
          time: g.time,
          phase: g.phase,
          auto: ts.auto,
          teleop: ts.teleop,
          total: ts.total,
          projected: ts.projected,
          tips: ts.tips,
          held: g.held.length,
          cap: g.bot.intake.capacity,
          swarmValue: rp.swarmValue,
          swarm: rp.swarm,
          p1: rp.pollinator1,
          p2: rp.pollinator2,
          score: { ...g.score },
          turret: Boolean(g.bot.turret),
          locked: g.turretLocked,
          spun: g.flywheel >= FLYWHEEL_READY,
          nectarEntered: g.nectarEntered,
          nectarAvail: nectarAvailable(g),
          nectarBlocked: nectarFeedBlocked(g),
        };
        setHud(snap);
        if (g.phase === "done" && !done) {
          setDone(snap);
          recordRun(snap);
        }
      }

      rafRef.current = requestAnimationFrame(loop);
    },
    [readInput, done, recordRun],
  );

  const startGame = useCallback(() => {
    const bot = activeBot();
    const g = createGame(bot);
    g.phase = "auto";
    if (bot.sprite) {
      const im = new Image();
      im.src = bot.sprite;
      g.spriteImg = im;
    }
    gameRef.current = g;
    savedRef.current = false;
    setDone(null);
    setRecords(null);
    setPlace(null);
    setPaused(false);
    setScreen("play");
    lastRef.current = performance.now();
    // size canvas
    requestAnimationFrame(() => {
      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = window.devicePixelRatio || 1;
        const css = canvas.clientWidth || 540;
        canvas.width = css * dpr;
        canvas.height = css * dpr;
      }
      rafRef.current = requestAnimationFrame(loop);
    });
  }, [activeBot, loop]);

  // 3D driver-view renderer lifecycle (lazy-loaded so 2D doesn't pay for Three)
  useEffect(() => {
    if (screen !== "play" || view !== "3d") return;
    let disposed = false;
    import("./three-field")
      .then(({ Renderer3D }) => {
        if (disposed || !threeRef.current) return;
        const bot = gameRef.current?.bot ?? activeBot();
        r3dRef.current = new Renderer3D(threeRef.current, bot);
      })
      .catch(() => {});
    const onResize = () => r3dRef.current?.resize();
    window.addEventListener("resize", onResize);
    return () => {
      disposed = true;
      window.removeEventListener("resize", onResize);
      r3dRef.current?.dispose();
      r3dRef.current = null;
    };
  }, [screen, view, activeBot]);

  // keyboard
  useEffect(() => {
    if (screen !== "play") return;
    const down = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) e.preventDefault();
      if (key === "p") setPaused((p) => !p);
      keysRef.current.add(key);
    };
    const up = (e: KeyboardEvent) => keysRef.current.delete(e.key.toLowerCase());
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, [screen]);

  // cleanup RAF
  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const toField = (e: React.PointerEvent | React.MouseEvent) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * FIELD,
      y: ((e.clientY - rect.top) / rect.height) * FIELD,
    };
  };

  // What this run is chasing: the driver's own best, so the number on screen
  // is one they have actually hit rather than somebody else's.
  const myBest = bests(history, driver).total;
  const target = myBest?.total ?? null;
  const beating = target != null && (hud?.projected ?? 0) > target;

  const quit = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    setScreen("menu");
    setHud(null);
    setDone(null);
  };

  if (screen === "menu") {
    return (
      <div className="space-y-5">
        <BestScores
          driver={driver}
          onDriver={setDriver}
          reloadKey={boardKey}
        />
        <Menu onStart={startGame} isTouch={isTouch} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* View toggle */}
      <div className="flex items-center gap-2">
        <span className="text-xs text-[var(--text-faint)]">View</span>
        <div className="flex gap-1 rounded-lg border p-0.5" style={{ background: "var(--bg-elev)" }}>
          <ViewBtn active={view === "3d"} onClick={() => setView("3d")}>Driver (3D)</ViewBtn>
          <ViewBtn active={view === "2d"} onClick={() => setView("2d")}>Top-down (2D)</ViewBtn>
        </div>
        {view === "3d" && (
          <span className="text-[11px] text-[var(--text-faint)]">
            You are in our ALLIANCE AREA on the left wall, beside the LOADING ZONE. Drive is
            robot-centric: forward follows the robot&apos;s nose.
          </span>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
        {/* Field */}
        <div className="relative">
          {view === "3d" ? (
            <div
              ref={threeRef}
              className="w-full touch-none overflow-hidden rounded-xl border"
              style={{ aspectRatio: "4 / 3", background: "#0a0e17", maxWidth: 720 }}
            />
          ) : (
            <canvas
              ref={canvasRef}
              className="w-full touch-none rounded-xl border"
              style={{ aspectRatio: "1 / 1", background: "#0a0e17", maxWidth: 620 }}
              onMouseMove={(e) => {
                const p = toField(e);
                mouseRef.current.x = p.x;
                mouseRef.current.y = p.y;
                mouseRef.current.active = true;
              }}
              onMouseLeave={() => (mouseRef.current.active = false)}
              onMouseDown={() => (mouseRef.current.down = true)}
              onMouseUp={() => (mouseRef.current.down = false)}
              onContextMenu={(e) => e.preventDefault()}
            />
          )}

          {/* Phase banner */}
          {hud && hud.phase !== "done" && (
            <div
              className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wider"
              style={{
                background: hud.phase === "auto" ? "rgba(242,183,5,0.9)" : "rgba(45,212,191,0.9)",
                color: "#0a0e17",
              }}
            >
              {hud.phase === "auto" ? "Autonomous · watch" : "Tele-op · drive!"}
            </div>
          )}

          {isTouch && hud && hud.phase === "teleop" && (
            <TouchControls touchRef={touchRef} />
          )}

          {/* Results */}
          {done && (
            <Results
              hud={done}
              bot={activeBot()}
              onReplay={startGame}
              onMenu={quit}
              records={records}
              place={place}
            />
          )}
        </div>

        {/* HUD sidebar */}
        <HudPanel hud={hud} bot={activeBot()} paused={paused} onPause={() => setPaused((p) => !p)} onQuit={quit} isTouch={isTouch} target={target} beating={beating} />
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------- Menu */

function Menu({
  onStart,
  isTouch,
}: {
  onStart: () => void;
  isTouch: boolean;
}) {
  const bot = buildTeamBot();
  const foot = bot.footprint ?? { w: ROBOT.width, h: ROBOT.length };
  return (
    <div className="space-y-5">
      {/* Our robot (the sim is locked to team 8381's real machine) */}
      <div className="rounded-xl border p-4" style={{ background: "var(--bg-elev)" }}>
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2 font-semibold">
            <span className="inline-block h-3.5 w-3.5 rounded-sm" style={{ background: bot.color }} />
            {bot.name}
          </span>
          <span className="text-[10px] uppercase tracking-wide text-[var(--text-faint)]">Our robot</span>
        </div>
        <p className="mt-1 text-xs text-[var(--text-dim)]">{bot.blurb}</p>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--text-faint)]">
          <span>
            {foot.w}&quot; wide &times; {foot.h}&quot; long
          </span>
          <span>
            {bot.drive.maxSpeed} in/s forward at {STRAIGHT_CAP}
          </span>
          <span>
            {Math.round(bot.drive.maxSpeed * (bot.drive.strafeFactor ?? 1))} in/s strafe at{" "}
            {STRAFE_CAP}
          </span>
          <span>{Math.round(bot.drive.turnSpeed)}&deg;/s turn</span>
          <span>auto-aim turret &middot; 65&deg; lob</span>
        </div>
        <StatBars bot={bot} />
      </div>

      {/* Autonomous */}
      <div className="rounded-xl border p-3" style={{ background: "var(--bg-sunken)" }}>
        <div className="mb-2 flex items-center gap-1.5">
          <span className="text-sm font-semibold text-[var(--text)]">Autonomous</span>
          <InfoTip text="The sim runs our real two-tip auto: twelve lobs in three fours, the routine from League Meet 2 quals 8, our red-side log. It runs flat out rather than to the real robot's clock, so both tips are banked by about 15 seconds and it parks early. Every auto lob lands on purpose, so both tips happen every run and you take over from the same field each time. It is the only auto here on purpose: practice reps should start from the same place a real match does." />
        </div>
        <ol className="space-y-1 text-xs text-[var(--text-dim)]">
          <li><span className="font-medium text-[var(--text)]">1</span> Flywheel to 1500, then shoot all 4 pre-loaded POLLEN into our CELL from the starting TILE. The 4th tips it.</li>
          <li><span className="font-medium text-[var(--text)]">2</span> Run our own wall to the GARDEN and scoop its 4 POLLEN.</li>
          <li><span className="font-medium text-[var(--text)]">3</span> Cross the FIELD, because the TIP swung the mouth to face the far end.</li>
          <li><span className="font-medium text-[var(--text)]">4</span> Shoot those 4 from against the end wall, beside the FLOWER on it, on the LOADING ZONE side.</li>
          <li><span className="font-medium text-[var(--text)]">5</span> Come off the wall, square up in front of the FLOWER, proboscis out for its 4 POLLEN.</li>
          <li><span className="font-medium text-[var(--text)]">6</span> Back to the same spot and shoot those 4. That is 8 in a fresh CELL, and the 8th tips it.</li>
          <li><span className="font-medium text-[var(--text)]">7</span> Park on the CORNER of the LOADING ZONE, only a bit of the chassis inside it.</li>
        </ol>
        <p className="mt-2 border-t pt-2 text-[11px] text-[var(--text-faint)]">
          In TELEOP your human player enters one of the five ALLIANCE NECTAR per HIVE TIP, and all
          that are left once a minute remains. G427 says it has to touch the TILE in our LOADING
          ZONE first, so it lands there as a loose element and you drive the nose onto it to collect
          it. Camping your own LOADING ZONE leaves them nowhere to put it.
        </p>
      </div>

      {/* Controls legend + start */}
      <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-center">
        <div className="rounded-xl border p-3 text-xs text-[var(--text-dim)]" style={{ background: "var(--bg-sunken)" }}>
          <div className="mb-1 font-semibold text-[var(--text)]">Controls</div>
          {isTouch ? (
            <p>Left stick drives, right stick aims. Buttons shoot and drop. Drive is robot-centric, so forward follows the robot&apos;s heading, like the real robot.</p>
          ) : (
            <p>
              <Kbd>W</Kbd> <Kbd>A</Kbd> <Kbd>S</Kbd> <Kbd>D</Kbd> drive (robot-centric: <Kbd>W</Kbd> is the robot&apos;s
              forward) · <Kbd>Q</Kbd> <Kbd>E</Kbd> turn · mouse aims · <Kbd>space</Kbd> / click shoots ·{" "}
              <Kbd>F</Kbd> drops into a flower or garden · <Kbd>P</Kbd> pauses. A controller works too: left stick
              drives, right stick aims, triggers shoot and drop.
            </p>
          )}
        </div>
        <button
          onClick={onStart}
          className="rounded-xl px-6 py-3 text-base font-bold"
          style={{ background: "var(--accent)", color: "var(--on-accent)" }}
        >
          Start 2:30 match →
        </button>
      </div>
    </div>
  );
}

function StatBars({ bot }: { bot: BotSpec }) {
  const rows = [
    { label: "Drive", v: (bot.drive.maxSpeed - 42) / 32 },
    { label: "Intake", v: (bot.intake.level - 0) / 5 },
    { label: "Shooter", v: bot.shooter.level / 5 },
  ];
  return (
    <div className="mt-2 space-y-1">
      {rows.map((r) => (
        <div key={r.label} className="flex items-center gap-2">
          <span className="w-12 text-[10px] uppercase tracking-wide text-[var(--text-faint)]">{r.label}</span>
          <div className="h-1.5 flex-1 overflow-hidden rounded-full" style={{ background: "var(--bg-sunken)" }}>
            <div className="h-full rounded-full" style={{ width: `${Math.max(3, Math.min(100, r.v * 100))}%`, background: "var(--accent)" }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function ViewBtn({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className="rounded-md px-2.5 py-1 text-xs font-semibold transition-colors"
      style={active ? { background: "var(--accent)", color: "var(--on-accent)" } : { color: "var(--text-dim)" }}
    >
      {children}
    </button>
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="rounded border px-1 py-0.5 font-mono text-[10px]" style={{ background: "var(--bg-elev)" }}>
      {children}
    </kbd>
  );
}

/* ------------------------------------------------------------- HUD panel */

function HudPanel({ hud, bot, paused, onPause, onQuit, isTouch, target, beating }: { hud: Hud | null; bot: BotSpec; paused: boolean; onPause: () => void; onQuit: () => void; isTouch: boolean; target: number | null; beating: boolean }) {
  const s = hud?.score;
  return (
    <div className="space-y-3">
      <div className="rounded-xl border p-3" style={{ background: "var(--bg-elev)" }}>
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2 text-sm font-semibold">
            <span className="inline-block h-3 w-3 rounded-sm" style={{ background: bot.color }} />
            {bot.name}
          </span>
          <span className="tnum text-2xl font-bold" style={{ color: "var(--accent)" }}>
            {hud ? fmtClock(hud.time) : "2:30"}
          </span>
        </div>
        {hud?.turret && (
          <div className="mt-2 flex items-center gap-1.5 text-[11px]">
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{
                background: hud.locked && hud.spun ? "var(--good)" : "var(--text-faint)",
              }}
            />
            <span
              style={{ color: hud.locked && hud.spun ? "var(--good)" : "var(--text-faint)" }}
            >
              {!hud.spun
                ? "Flywheel coming up to speed"
                : hud.locked
                ? "Turret locked, fire away"
                : "No shot: get to the end of the FIELD the CELL mouth faces, about 4 feet out, back to it"}
            </span>
          </div>
        )}
      </div>

      <div className="rounded-xl border p-3" style={{ background: "var(--bg-elev)" }}>
        <div className="flex items-baseline justify-between">
          <span className="text-xs uppercase tracking-wide text-[var(--text-faint)]">
            {hud?.phase === "done" ? "Final score" : "Banked score"}
          </span>
          <span className="stat-figure text-3xl">{hud?.total ?? 0}</span>
        </div>
        {hud?.phase !== "done" && (
          <div className="mt-0.5 flex items-baseline justify-between text-xs text-[var(--text-dim)]">
            <span>Projected at buzzer</span>
            <span className="stat-figure text-base">{hud?.projected ?? 0}</span>
          </div>
        )}
        {target != null && (
          <div
            className="mt-0.5 flex items-baseline justify-between text-xs"
            style={{ color: beating ? "var(--good)" : "var(--text-faint)" }}
          >
            <span>{beating ? "Ahead of your best" : "Your best to beat"}</span>
            <span className="stat-figure text-base">{target}</span>
          </div>
        )}
        <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
          <Row label="Auto" value={hud?.auto ?? 0} />
          <Row label="Teleop" value={hud?.teleop ?? 0} />
          <Row label="HIVE tips" value={hud?.tips ?? 0} />
          <Row label="Held" value={`${hud?.held ?? 0}/${hud?.cap ?? bot.intake.capacity}`} />
        </div>
        {s && (
          <div className="mt-2 space-y-0.5 border-t pt-2 text-[11px] text-[var(--text-dim)]">
            <Mini label="In your hive cell" v={s.cellsRemaining} />
            <Mini label="Flower elements" v={s.flowerElements} />
            <Mini label="Bottom-NECTAR bonus" v={s.bottomNectar} />
            <Mini label="Garden" v={s.garden} />
            <Mini label="NECTAR entered" v={`${hud?.nectarEntered ?? 0}/${hud?.nectarAvail ?? 0}`} />
            {hud?.nectarBlocked && (
              <p className="pt-1 text-[10px] text-[var(--warn)]">
                Your human player has a NECTAR ready but no room to put it down. Clear out of the
                LOADING ZONE and it lands on the tile for you to collect.
              </p>
            )}
            <p className="pt-1 text-[10px] text-[var(--text-faint)]">
              Cells, flowers, garden and park are assessed at the buzzer, so they count toward
              Projected now and bank into the Final at the end.
            </p>
          </div>
        )}
      </div>

      <div className="rounded-xl border p-3" style={{ background: "var(--bg-elev)" }}>
        <div className="mb-2 text-xs uppercase tracking-wide text-[var(--text-faint)]">Ranking points</div>
        <div className="space-y-1.5">
          <RpRow ok={hud?.swarm ?? false} label={`SWARM · ${hud?.swarmValue ?? 0}/${SOLO_SWARM} pts`} />
          <RpRow ok={hud?.p1 ?? false} label={`POLLINATOR 1 · ${hud?.tips ?? 0}/${DEFAULT_THRESHOLDS.pollinator1} tips`} />
          <RpRow ok={hud?.p2 ?? false} label={`POLLINATOR 2 · ${hud?.tips ?? 0}/${DEFAULT_THRESHOLDS.pollinator2} tips`} />
        </div>
        <p className="mt-2 text-[10px] text-[var(--text-faint)]">SWARM bar is solo-sized, since the real one is an alliance total.</p>
      </div>

      <div className="flex gap-2">
        {!isTouch && (
          <button onClick={onPause} className="flex-1 rounded-lg border px-3 py-2 text-sm font-medium" style={{ background: "var(--bg-elev)" }}>
            {paused ? "Resume" : "Pause"}
          </button>
        )}
        <button onClick={onQuit} className="flex-1 rounded-lg border px-3 py-2 text-sm font-medium" style={{ background: "var(--bg-elev)" }}>
          Change bot
        </button>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="flex items-center justify-between rounded-md px-2 py-1" style={{ background: "var(--bg-sunken)" }}>
      <span className="text-[var(--text-faint)]">{label}</span>
      <span className="tnum font-semibold">{value}</span>
    </div>
  );
}

function Mini({ label, v }: { label: string; v: number | string }) {
  return (
    <div className="flex justify-between">
      <span>{label}</span>
      <span className="tnum">{v}</span>
    </div>
  );
}

function RpRow({ ok, label }: { ok: boolean; label: string }) {
  return (
    <div className="flex items-center gap-2 text-xs">
      <span
        className="grid h-4 w-4 shrink-0 place-items-center rounded-full text-[9px] font-bold"
        style={{
          background: ok ? "color-mix(in srgb, var(--good) 25%, transparent)" : "var(--bg-sunken)",
          color: ok ? "var(--good)" : "var(--text-faint)",
        }}
      >
        {ok ? "✓" : "·"}
      </span>
      <span className={ok ? "text-[var(--text)]" : "text-[var(--text-dim)]"}>{label}</span>
    </div>
  );
}

/* ------------------------------------------------------------- Results */

function Results({
  hud,
  bot,
  onReplay,
  onMenu,
  records,
  place,
}: {
  hud: Hud;
  bot: BotSpec;
  onReplay: () => void;
  onMenu: () => void;
  records: Records | null;
  place: number | null;
}) {
  const rp = (hud.swarm ? 1 : 0) + (hud.p1 ? 1 : 0) + (hud.p2 ? 1 : 0);
  return (
    <div className="absolute inset-0 grid place-items-center rounded-xl p-4" style={{ background: "rgba(5,8,14,0.82)" }}>
      <div className="w-full max-w-sm rounded-xl border p-5 text-center" style={{ background: "var(--bg-elev)" }}>
        <div className="text-xs uppercase tracking-wider text-[var(--text-faint)]">Match complete · {bot.name}</div>
        <div className="stat-figure my-2 text-5xl" style={{ color: "var(--accent)" }}>
          {hud.total}
        </div>
        <div className="grid grid-cols-3 gap-2 text-sm">
          <Stat label="Auto" v={hud.auto} />
          <Stat label="Teleop" v={hud.teleop} />
          <Stat label="RP" v={`${rp}/3`} />
        </div>
        <div className="mt-3 text-xs text-[var(--text-dim)]">
          {hud.tips} HIVE tips · {hud.score.flowerElements} flower elements · {hud.score.garden} garden
        </div>
        {records && (
          <div className="mt-3 border-t pt-3 text-xs">
            {records.teamTotal ? (
              <p className="font-semibold" style={{ color: "var(--accent)" }}>
                Best run on the board.
              </p>
            ) : records.personalTotal ? (
              <p className="font-semibold" style={{ color: "var(--good)" }}>
                Your new best
                {records.overPrevious != null && records.overPrevious > 0
                  ? `, by ${records.overPrevious}`
                  : ""}
                .
              </p>
            ) : (
              <p className="text-[var(--text-dim)]">
                {records.overPrevious != null
                  ? `${Math.abs(records.overPrevious)} short of your best.`
                  : "Recorded."}
              </p>
            )}
            <p className="mt-0.5 text-[11px] text-[var(--text-faint)]">
              {place != null ? `Ranks ${ordinal(place)} on the board` : "Recorded"}
              {records.personalTips ? " · most HIVE tips you have managed" : ""}
            </p>
          </div>
        )}
        <div className="mt-4 flex gap-2">
          <button onClick={onReplay} className="flex-1 rounded-lg px-4 py-2 text-sm font-bold" style={{ background: "var(--accent)", color: "var(--on-accent)" }}>
            Run it again
          </button>
          <button onClick={onMenu} className="flex-1 rounded-lg border px-4 py-2 text-sm font-medium" style={{ background: "var(--bg-sunken)" }}>
            Change bot
          </button>
        </div>
      </div>
    </div>
  );
}

/** 1 becomes "1st", 2 "2nd", 11 "11th". */
function ordinal(n: number): string {
  const rem100 = n % 100;
  if (rem100 >= 11 && rem100 <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
}

function Stat({ label, v }: { label: string; v: number | string }) {
  return (
    <div className="rounded-lg px-2 py-2" style={{ background: "var(--bg-sunken)" }}>
      <div className="tnum text-lg font-bold">{v}</div>
      <div className="text-[10px] uppercase tracking-wide text-[var(--text-faint)]">{label}</div>
    </div>
  );
}

/* --------------------------------------------------------- Touch controls */

function TouchControls({ touchRef }: { touchRef: React.MutableRefObject<{ dx: number; dy: number; ax: number; ay: number; aimActive: boolean; shoot: boolean; deposit: boolean }> }) {
  return (
    <>
      <Stick
        side="left"
        onMove={(x, y) => {
          touchRef.current.dx = x;
          touchRef.current.dy = -y;
        }}
        onEnd={() => {
          touchRef.current.dx = 0;
          touchRef.current.dy = 0;
        }}
      />
      <Stick
        side="right"
        onMove={(x, y) => {
          touchRef.current.ax = x;
          touchRef.current.ay = y;
          touchRef.current.aimActive = Math.hypot(x, y) > 0.3;
        }}
        onEnd={() => {
          touchRef.current.aimActive = false;
        }}
      />
      <button
        className="absolute bottom-24 right-4 h-16 w-16 rounded-full text-xs font-bold"
        style={{ background: "rgba(82,150,255,0.85)", color: "#06101f" }}
        onPointerDown={() => (touchRef.current.shoot = true)}
        onPointerUp={() => (touchRef.current.shoot = false)}
        onPointerLeave={() => (touchRef.current.shoot = false)}
      >
        SHOOT
      </button>
      <button
        className="absolute bottom-4 right-24 h-14 w-14 rounded-full text-[10px] font-bold"
        style={{ background: "rgba(45,212,191,0.85)", color: "#06101f" }}
        onPointerDown={() => (touchRef.current.deposit = true)}
        onPointerUp={() => (touchRef.current.deposit = false)}
        onPointerLeave={() => (touchRef.current.deposit = false)}
      >
        DROP
      </button>
    </>
  );
}

function Stick({ side, onMove, onEnd }: { side: "left" | "right"; onMove: (x: number, y: number) => void; onEnd: () => void }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const active = useRef(false);

  const handle = (e: React.PointerEvent) => {
    if (!active.current || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = (e.clientX - cx) / (rect.width / 2);
    let dy = (e.clientY - cy) / (rect.height / 2);
    const m = Math.hypot(dx, dy);
    if (m > 1) {
      dx /= m;
      dy /= m;
    }
    setKnob({ x: dx * 28, y: dy * 28 });
    onMove(dx, dy);
  };

  return (
    <div
      ref={ref}
      className="absolute bottom-4 h-28 w-28 touch-none rounded-full border"
      style={{ [side]: 16, background: "rgba(18,23,36,0.6)", borderColor: "rgba(255,255,255,0.15)" } as React.CSSProperties}
      onPointerDown={(e) => {
        active.current = true;
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
        handle(e);
      }}
      onPointerMove={handle}
      onPointerUp={() => {
        active.current = false;
        setKnob({ x: 0, y: 0 });
        onEnd();
      }}
      onPointerCancel={() => {
        active.current = false;
        setKnob({ x: 0, y: 0 });
        onEnd();
      }}
    >
      <div
        className="absolute left-1/2 top-1/2 h-12 w-12 -translate-x-1/2 -translate-y-1/2 rounded-full"
        style={{ background: "rgba(255,255,255,0.22)", transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px))` }}
      />
      <span className="absolute left-1/2 top-1 -translate-x-1/2 text-[9px] uppercase text-[var(--text-faint)]">
        {side === "left" ? "drive" : "aim"}
      </span>
    </div>
  );
}
