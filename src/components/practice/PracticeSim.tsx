"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ROSTER,
  getBot,
  buildCustomBot,
  levelLabel,
  type BotSpec,
  type CustomLevels,
} from "@/lib/practice/bots";
import {
  createGame,
  step,
  autoController,
  totalScore,
  rpState,
  nectarAvailable,
  AUTO_SECONDS,
  MATCH_SECONDS,
  SOLO_SWARM,
  NO_INPUT,
  type GameState,
  type Input,
  type Phase,
  type Score,
  type AutoPlan,
} from "@/lib/practice/engine";
import { FIELD } from "@/lib/practice/field";
import {
  DEFAULT_PROFILE,
  buildProfileBot,
  loadProfile,
  saveProfile,
  MEASUREMENTS,
  type ProfileInputs,
} from "@/lib/practice/profile";
import { DEFAULT_THRESHOLDS } from "@/lib/scoring";
import { SectionTitle, InfoTip } from "@/components/ui";
import { draw } from "./render";
import type { Renderer3D } from "./three-field";

type Mode = "roster" | "custom" | "profile";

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
  nectarEntered: number;
  nectarAvail: number;
}

export default function PracticeSim() {
  const [screen, setScreen] = useState<"menu" | "play">("menu");
  const [mode, setMode] = useState<Mode>("roster");
  const [selected, setSelected] = useState<string>("mid");
  const [custom, setCustom] = useState<CustomLevels>({ driveSpeed: 3, intake: 3, shooter: 3 });
  const [profile, setProfile] = useState<ProfileInputs>(DEFAULT_PROFILE);
  const [sprite, setSprite] = useState<string | undefined>(undefined);
  const [isTouch, setIsTouch] = useState(false);
  const [paused, setPaused] = useState(false);
  const [hud, setHud] = useState<Hud | null>(null);
  const [done, setDone] = useState<Hud | null>(null);
  const [view, setView] = useState<"2d" | "3d">("3d");
  const [autoPlan, setAutoPlan] = useState<AutoPlan>("two-tip");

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
    const saved = loadProfile();
    if (saved) {
      setProfile(saved.inputs);
      setSprite(saved.sprite);
      setMode("profile");
    }
  }, []);

  const activeBot = useCallback((): BotSpec => {
    if (mode === "profile") return buildProfileBot(profile, sprite);
    if (mode === "custom") return buildCustomBot(custom);
    return getBot(selected) ?? ROSTER[0];
  }, [mode, custom, selected, profile, sprite]);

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
          nectarEntered: g.nectarEntered,
          nectarAvail: nectarAvailable(g),
        };
        setHud(snap);
        if (g.phase === "done" && !done) setDone(snap);
      }

      rafRef.current = requestAnimationFrame(loop);
    },
    [readInput, done],
  );

  const startGame = useCallback(() => {
    const bot = activeBot();
    const g = createGame(bot, autoPlan);
    g.phase = "auto";
    if (bot.sprite) {
      const im = new Image();
      im.src = bot.sprite;
      g.spriteImg = im;
    }
    gameRef.current = g;
    setDone(null);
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
  }, [activeBot, loop, autoPlan]);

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

  const quit = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    setScreen("menu");
    setHud(null);
    setDone(null);
  };

  if (screen === "menu") {
    return (
      <Menu
        mode={mode}
        setMode={setMode}
        selected={selected}
        setSelected={setSelected}
        custom={custom}
        setCustom={setCustom}
        profile={profile}
        setProfile={setProfile}
        sprite={sprite}
        setSprite={setSprite}
        autoPlan={autoPlan}
        setAutoPlan={setAutoPlan}
        onStart={startGame}
        isTouch={isTouch}
      />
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
            Camera is in your alliance zone. Drive is robot-centric: forward follows the robot&apos;s nose.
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
          {done && <Results hud={done} bot={activeBot()} onReplay={startGame} onMenu={quit} />}
        </div>

        {/* HUD sidebar */}
        <HudPanel hud={hud} bot={activeBot()} paused={paused} onPause={() => setPaused((p) => !p)} onQuit={quit} isTouch={isTouch} />
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------- Menu */

function Menu({
  mode,
  setMode,
  selected,
  setSelected,
  custom,
  setCustom,
  profile,
  setProfile,
  sprite,
  setSprite,
  autoPlan,
  setAutoPlan,
  onStart,
  isTouch,
}: {
  mode: Mode;
  setMode: (m: Mode) => void;
  selected: string;
  setSelected: (s: string) => void;
  custom: CustomLevels;
  setCustom: (c: CustomLevels) => void;
  profile: ProfileInputs;
  setProfile: (p: ProfileInputs) => void;
  sprite: string | undefined;
  setSprite: (s: string | undefined) => void;
  autoPlan: AutoPlan;
  setAutoPlan: (a: AutoPlan) => void;
  onStart: () => void;
  isTouch: boolean;
}) {
  const preview =
    mode === "profile" ? buildProfileBot(profile, sprite) : mode === "custom" ? buildCustomBot(custom) : getBot(selected) ?? ROSTER[0];
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        <Tab active={mode === "roster"} onClick={() => setMode("roster")}>
          Pick a bot
        </Tab>
        <Tab active={mode === "custom"} onClick={() => setMode("custom")}>
          Build your own
        </Tab>
        <Tab active={mode === "profile"} onClick={() => setMode("profile")}>
          Your robot
        </Tab>
      </div>

      {mode === "profile" ? (
        <ProfilePanel profile={profile} setProfile={setProfile} sprite={sprite} setSprite={setSprite} preview={preview} />
      ) : mode === "roster" ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {ROSTER.map((b) => (
            <button
              key={b.id}
              onClick={() => setSelected(b.id)}
              className="rounded-xl border p-3 text-left transition-colors"
              style={{
                background: "var(--bg-elev)",
                borderColor: selected === b.id ? "var(--accent)" : "var(--border)",
              }}
            >
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 font-semibold">
                  <span className="inline-block h-3.5 w-3.5 rounded-sm" style={{ background: b.color }} />
                  {b.name}
                </span>
                <span className="text-[10px] uppercase tracking-wide text-[var(--text-faint)]">{b.tier}</span>
              </div>
              <p className="mt-1 text-xs text-[var(--text-dim)]">{b.blurb}</p>
              <StatBars bot={b} />
            </button>
          ))}
        </div>
      ) : (
        <div className="rounded-xl border p-4" style={{ background: "var(--bg-elev)" }}>
          <div className="grid gap-4 sm:grid-cols-3">
            <Slider label={`Drive speed · ${levelLabel(custom.driveSpeed)}`} value={custom.driveSpeed} min={1} max={5} onChange={(v) => setCustom({ ...custom, driveSpeed: v })} />
            <Slider label={`Intake · ${levelLabel(custom.intake)}`} value={custom.intake} min={1} max={5} onChange={(v) => setCustom({ ...custom, intake: v })} />
            <Slider label={`Shooter · ${custom.shooter === 0 ? "none" : levelLabel(custom.shooter)}`} value={custom.shooter} min={0} max={5} onChange={(v) => setCustom({ ...custom, shooter: v })} />
          </div>
          <div className="mt-4">
            <StatBars bot={preview} />
          </div>
        </div>
      )}

      {/* Autonomous plan */}
      <div className="rounded-xl border p-3" style={{ background: "var(--bg-sunken)" }}>
        <div className="mb-2 flex items-center gap-1.5">
          <span className="text-sm font-semibold text-[var(--text)]">Autonomous</span>
          <InfoTip text="The scripted 30-second opening the bot runs before you take over, like a real FTC auto: leave the wall, tip the hive, and park in the loading zone. Pick how many tips it goes for." />
        </div>
        <div className="flex flex-wrap gap-2">
          {([
            { id: "one-tip" as const, label: "1-tip auto", desc: "Leave, one tip, park early. Safe and repeatable." },
            { id: "two-tip" as const, label: "2-tip auto", desc: "Leave, two tips, then park. Needs a refill cycle." },
          ]).map((o) => (
            <button
              key={o.id}
              onClick={() => setAutoPlan(o.id)}
              className="flex-1 rounded-lg border p-2.5 text-left transition-colors"
              style={{
                background: "var(--bg-elev)",
                borderColor: autoPlan === o.id ? "var(--accent)" : "var(--border)",
                minWidth: "11rem",
              }}
            >
              <div className="text-sm font-medium text-[var(--text)]">{o.label}</div>
              <div className="mt-0.5 text-xs text-[var(--text-dim)]">{o.desc}</div>
            </button>
          ))}
        </div>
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

function spriteFromFile(file: File, cb: (d: string) => void) {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    const max = 256;
    const scale = Math.min(max / img.width, max / img.height, 1);
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const cx = c.getContext("2d");
    if (cx) cx.drawImage(img, 0, 0, w, h);
    URL.revokeObjectURL(url);
    try {
      cb(c.toDataURL("image/png"));
    } catch {
      /* ignore */
    }
  };
  img.onerror = () => URL.revokeObjectURL(url);
  img.src = url;
}

const HOW: Record<string, string> = Object.fromEntries(MEASUREMENTS.map((m) => [m.field, m.how]));

function ProfilePanel({
  profile,
  setProfile,
  sprite,
  setSprite,
  preview,
}: {
  profile: ProfileInputs;
  setProfile: (p: ProfileInputs) => void;
  sprite: string | undefined;
  setSprite: (s: string | undefined) => void;
  preview: BotSpec;
}) {
  const [saved, setSaved] = useState(false);
  const set = <K extends keyof ProfileInputs>(key: K, value: ProfileInputs[K]) =>
    setProfile({ ...profile, [key]: value });

  const Num = ({ label, k, step = 0.1, min = 0, unit }: { label: string; k: keyof ProfileInputs; step?: number; min?: number; unit?: string }) => (
    <label className="block">
      <span className="mb-1 flex items-center gap-1 text-xs font-medium text-[var(--text-dim)]">
        {label}
        {HOW[k as string] && <InfoTip text={HOW[k as string]} />}
      </span>
      <div className="flex items-center gap-1.5">
        <input
          type="number"
          step={step}
          min={min}
          value={profile[k] as number}
          onChange={(e) => set(k, (Number(e.target.value) || 0) as ProfileInputs[typeof k])}
          className="w-full rounded-md border bg-[var(--bg-sunken)] px-2.5 py-1.5 text-sm tnum"
        />
        {unit && <span className="shrink-0 text-xs text-[var(--text-faint)]">{unit}</span>}
      </div>
    </label>
  );

  return (
    <div className="space-y-4">
      <div className="rounded-xl border p-4" style={{ background: "var(--bg-elev)" }}>
        <label className="mb-3 block">
          <span className="mb-1 block text-xs font-medium text-[var(--text-dim)]">Robot name</span>
          <input
            value={profile.name}
            onChange={(e) => set("name", e.target.value)}
            className="w-full rounded-md border bg-[var(--bg-sunken)] px-2.5 py-1.5 text-sm"
          />
        </label>

        <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-faint)]">Chassis & drive</div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Num label="Footprint width" k="footprintW" step={0.5} unit="in" />
          <Num label="Footprint length" k="footprintL" step={0.5} unit="in" />
          <Num label="Top speed" k="topSpeedFps" step={0.1} unit="ft/s" />
          <Num label="Time to full speed" k="timeToFullSpeed" step={0.05} unit="s" />
          <Num label="180° turn time" k="turn180Time" step={0.05} unit="s" />
        </div>

        <div className="mb-1 mt-4 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-faint)]">Intake</div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Num label="Cycle time" k="intakeCycle" step={0.1} unit="s/piece" />
          <Num label="Capacity" k="capacity" step={1} unit="pieces" />
        </div>

        <div className="mb-1 mt-4 flex items-center gap-3 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-faint)]">
          Shooter
          <label className="flex items-center gap-1.5 text-[11px] normal-case tracking-normal text-[var(--text-dim)]">
            <input type="checkbox" checked={profile.hasShooter} onChange={(e) => set("hasShooter", e.target.checked)} className="accent-[var(--accent)]" />
            has a shooter
          </label>
        </div>
        {profile.hasShooter && (
          <>
            <div className="grid gap-3 sm:grid-cols-4">
              <Num label="Reliable range" k="shooterRangeFt" step={0.5} unit="ft" />
              <Num label="POLLEN make" k="accuracyPct" step={5} unit="%" />
              <Num label="NECTAR make" k="nectarAccuracyPct" step={5} unit="%" />
              <Num label="Fire rate" k="fireRate" step={0.1} unit="/s" />
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-4 rounded-lg border p-2.5" style={{ background: "var(--bg-sunken)" }}>
              <label className="flex items-center gap-1.5 text-xs font-medium text-[var(--text-dim)]">
                <input type="checkbox" checked={profile.hasTurret} onChange={(e) => set("hasTurret", e.target.checked)} className="accent-[var(--accent)]" />
                Auto-aiming turret
                <InfoTip text="Like 8381's. The shooter aims itself at the hive, so you drive freely and just keep a hive inside the turret's window. Heading only matters for which way that window points." />
              </label>
              {profile.hasTurret && (
                <label className="flex items-center gap-2 text-xs text-[var(--text-dim)]">
                  Turret swing
                  <input type="range" min={30} max={360} step={10} value={profile.turretArcDeg} onChange={(e) => set("turretArcDeg", Number(e.target.value))} className="accent-[var(--accent)]" />
                  <span className="tnum w-12">{profile.turretArcDeg}°</span>
                </label>
              )}
            </div>
          </>
        )}

        <div className="mt-4">
          <StatBars bot={preview} />
        </div>
      </div>

      {/* Appearance / CAD */}
      <div className="rounded-xl border p-4" style={{ background: "var(--bg-elev)" }}>
        <SectionTitle tip="A top-down image of your robot, drawn on the field. Export an overhead view from CAD, or use an overhead photo.">
          Your robot on the field
        </SectionTitle>
        <div className="flex flex-wrap items-center gap-4">
          <div
            className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-lg border"
            style={{ background: "var(--bg-sunken)" }}
          >
            {sprite ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={sprite} alt="robot top view" className="h-full w-full object-contain" />
            ) : (
              <span className="text-[10px] text-[var(--text-faint)]">no image</span>
            )}
          </div>
          <div className="space-y-2 text-xs text-[var(--text-dim)]">
            <label className="inline-block cursor-pointer rounded-md border px-3 py-1.5 font-medium text-[var(--text)]" style={{ background: "var(--bg-sunken)" }}>
              Upload top-down image
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) spriteFromFile(f, setSprite);
                }}
              />
            </label>
            {sprite && (
              <button onClick={() => setSprite(undefined)} className="ml-2 text-[var(--text-faint)] underline">
                remove
              </button>
            )}
            <p className="max-w-sm">
              From CAD: orient to the <strong className="text-[var(--text)]">top view</strong>, hide the field, and export
              a screenshot or image (Onshape: right-click the view cube top, then the camera icon; Fusion/SolidWorks:
              top view, then export image). A plain overhead photo works too. Point the robot&apos;s front toward the top
              of the image.
            </p>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-3">
        <button
          onClick={() => {
            saveProfile(profile, sprite);
            setSaved(true);
            setTimeout(() => setSaved(false), 1800);
          }}
          className="rounded-lg border px-4 py-2 text-sm font-medium"
          style={{ background: "var(--bg-elev)" }}
        >
          Save profile
        </button>
        {saved && <span className="text-xs font-medium text-[var(--good)]">Saved. It&apos;ll be here next time.</span>}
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

function Slider({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-[var(--text-dim)]">{label}</span>
      <input type="range" min={min} max={max} step={1} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-[var(--accent)]" />
    </label>
  );
}

function Tab({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className="rounded-lg px-4 py-2 text-sm font-semibold transition-colors"
      style={active ? { background: "var(--accent-soft)", color: "var(--accent)" } : { color: "var(--text-dim)" }}
    >
      {children}
    </button>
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

function HudPanel({ hud, bot, paused, onPause, onQuit, isTouch }: { hud: Hud | null; bot: BotSpec; paused: boolean; onPause: () => void; onQuit: () => void; isTouch: boolean }) {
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
              style={{ background: hud.locked ? "var(--good)" : "var(--text-faint)" }}
            />
            <span style={{ color: hud.locked ? "var(--good)" : "var(--text-faint)" }}>
              {hud.locked ? "Turret locked, fire away" : "Turret seeking: put a hive behind you"}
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

function Results({ hud, bot, onReplay, onMenu }: { hud: Hud; bot: BotSpec; onReplay: () => void; onMenu: () => void }) {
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
