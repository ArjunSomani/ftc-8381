/**
 * Best scores for the driver practice sim.
 *
 * Every completed 2:30 run is recorded so a driver can see whether they are
 * actually getting better, and so the team can see who is ahead. Runs pool
 * through the same Supabase project the scouting pages use, and fall back to
 * this browser when the project has no table for them yet, so the tracker
 * works before anyone runs a migration.
 *
 * The ranking functions here are pure, and tested, because a leaderboard that
 * quietly counts the same run twice or hides somebody's best is worse than no
 * leaderboard at all.
 */

import { isRemote, sbDelete, sbInsert, sbSelect } from "@/lib/scouting/supabase";

export { isRemote } from "@/lib/scouting/supabase";

/** One completed practice match. */
export interface PracticeRun {
  id: string;
  /** When it finished, ISO 8601. */
  ts: string;
  /** Who was driving. Blank when nobody put a name in. */
  driver: string;
  total: number;
  auto: number;
  teleop: number;
  /** HIVE tips over the whole match, auto and teleop together. */
  tips: number;
  /** Elements left in our up CELL at the buzzer. */
  cells: number;
  flowers: number;
  garden: number;
  bottomNectar: number;
  /** Ranking points earned, out of 3. */
  rp: number;
  /** Whether we were parked at the buzzer. */
  parked: boolean;
}

const TABLE = "practice_runs";
const LOCAL_KEY = "ftc8381.practice.runs.v1";
const NAME_KEY = "ftc8381.practice.driver.v1";
/** Keep the local mirror bounded: nobody needs a thousand old runs on a phone. */
const LOCAL_CAP = 200;

/* ------------------------------------------------------------- the driver */

/** The name this device is driving under, remembered between sessions. */
export function loadDriver(): string {
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
}

export function saveDriver(name: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(NAME_KEY, name);
  } catch {
    /* private window, or storage is full: the name just will not stick */
  }
}

/* -------------------------------------------------------------- the store */

function loadLocal(): PracticeRun[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PracticeRun[]) : [];
  } catch {
    return [];
  }
}

function saveLocal(runs: PracticeRun[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LOCAL_KEY, JSON.stringify(runs.slice(0, LOCAL_CAP)));
  } catch {
    /* nothing we can do, and losing a practice run is not worth throwing over */
  }
}

/** A row as the table stores it. */
interface Row {
  id: string;
  created_at?: string;
  driver: string | null;
  total: number;
  auto: number;
  teleop: number;
  tips: number;
  cells: number;
  flowers: number;
  garden: number;
  bottom_nectar: number;
  rp: number;
  parked: boolean;
}

function fromRow(r: Row): PracticeRun {
  return {
    id: r.id,
    ts: r.created_at ?? new Date().toISOString(),
    driver: r.driver ?? "",
    total: r.total,
    auto: r.auto,
    teleop: r.teleop,
    tips: r.tips,
    cells: r.cells,
    flowers: r.flowers,
    garden: r.garden,
    bottomNectar: r.bottom_nectar,
    rp: r.rp,
    parked: r.parked,
  };
}

function toRow(run: Omit<PracticeRun, "id" | "ts">): Omit<Row, "id" | "created_at"> {
  return {
    driver: run.driver || null,
    total: run.total,
    auto: run.auto,
    teleop: run.teleop,
    tips: run.tips,
    cells: run.cells,
    flowers: run.flowers,
    garden: run.garden,
    bottom_nectar: run.bottomNectar,
    rp: run.rp,
    parked: run.parked,
  };
}

/**
 * Every run we can see, newest first. Falls back to this browser's own runs
 * when the shared table is missing or unreachable, so a driver is never left
 * staring at an empty board because of a migration.
 */
export async function fetchRuns(): Promise<{ runs: PracticeRun[]; shared: boolean }> {
  if (isRemote()) {
    try {
      const rows = await sbSelect<Row>(TABLE, "select=*&order=total.desc&limit=500");
      return { runs: rows.map(fromRow), shared: true };
    } catch {
      /* no table yet, or offline: show what this device has */
    }
  }
  return { runs: loadLocal(), shared: false };
}

/**
 * Record a finished run. It is always written to this browser as well as the
 * shared table, so a driver keeps their own history even if the project is
 * behind, and so the board still has something to show offline.
 */
export async function addRun(run: Omit<PracticeRun, "id" | "ts">): Promise<PracticeRun> {
  const local: PracticeRun = {
    ...run,
    id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    ts: new Date().toISOString(),
  };
  saveLocal([local, ...loadLocal()]);
  if (isRemote()) {
    try {
      const saved = await sbInsert<Row>(TABLE, toRow(run));
      return fromRow(saved);
    } catch {
      /* keep the local copy and carry on */
    }
  }
  return local;
}

/** Forget this device's own history. Shared runs are left alone. */
export function clearLocalRuns(): void {
  saveLocal([]);
}

/** Remove one run from the shared table, for a mis-recorded or test run. */
export async function deleteRun(id: string): Promise<void> {
  saveLocal(loadLocal().filter((r) => r.id !== id));
  if (isRemote() && !id.startsWith("local-")) {
    await sbDelete(TABLE, `id=eq.${encodeURIComponent(id)}`);
  }
}

/* ------------------------------------------------------------- the ranking */

/** The categories a run can be a record in. */
export interface Bests {
  total: PracticeRun | null;
  auto: PracticeRun | null;
  teleop: PracticeRun | null;
  tips: PracticeRun | null;
}

function pick(runs: PracticeRun[], of: (r: PracticeRun) => number): PracticeRun | null {
  let best: PracticeRun | null = null;
  for (const r of runs) {
    // ties keep the EARLIER run: you have not beaten a score by matching it
    if (best == null || of(r) > of(best)) best = r;
  }
  return best;
}

/**
 * The best run in each category. Pass a driver to get just theirs; the name is
 * matched case insensitively and trimmed, so "Zoe" and "zoe " are one person.
 */
export function bests(runs: PracticeRun[], driver?: string): Bests {
  const pool = driver == null ? runs : runs.filter((r) => sameDriver(r.driver, driver));
  return {
    total: pick(pool, (r) => r.total),
    auto: pick(pool, (r) => r.auto),
    teleop: pick(pool, (r) => r.teleop),
    tips: pick(pool, (r) => r.tips),
  };
}

/** Whether two driver names are the same person. */
export function sameDriver(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/** A driver's standing on the board. */
export interface Standing {
  driver: string;
  best: PracticeRun;
  runs: number;
}

/**
 * One line per driver, their best run, ranked. A driver with twenty runs does
 * not get twenty places; unnamed runs are grouped together under a blank name
 * so they still show up rather than vanishing.
 */
export function leaderboard(runs: PracticeRun[]): Standing[] {
  const by = new Map<string, Standing>();
  for (const r of runs) {
    const key = r.driver.trim().toLowerCase();
    const cur = by.get(key);
    if (cur == null) {
      by.set(key, { driver: r.driver.trim(), best: r, runs: 1 });
    } else {
      cur.runs++;
      if (r.total > cur.best.total) cur.best = r;
    }
  }
  return [...by.values()].sort((a, b) => b.best.total - a.best.total);
}

/**
 * Where a score would place on the board, counting from 1. A score that ties
 * the leader places second: you have to beat it.
 */
export function placeOf(runs: PracticeRun[], total: number): number {
  return leaderboard(runs).filter((s) => s.best.total >= total).length + 1;
}

/** What a finished run beat, if anything, so the driver can be told. */
export interface Records {
  personalTotal: boolean;
  teamTotal: boolean;
  personalTips: boolean;
  /** How far over the driver's previous best this run went, or null if none. */
  overPrevious: number | null;
}

/**
 * Compare a run against everything that came BEFORE it. Pass the history
 * without the new run in it, which is what the caller has at the moment the
 * buzzer goes.
 */
export function recordsFor(
  run: Pick<PracticeRun, "total" | "tips" | "driver">,
  previous: PracticeRun[],
): Records {
  const mine = previous.filter((r) => sameDriver(r.driver, run.driver));
  const pb = pick(mine, (r) => r.total);
  const tb = pick(previous, (r) => r.total);
  const pTips = pick(mine, (r) => r.tips);
  return {
    personalTotal: pb == null || run.total > pb.total,
    teamTotal: tb == null || run.total > tb.total,
    personalTips: pTips == null || run.tips > pTips.tips,
    overPrevious: pb == null ? null : run.total - pb.total,
  };
}
