/**
 * Scouting storage.
 *
 * Today this is backed by the browser's localStorage, so each device keeps its
 * own copy. Every function here is the seam we swap for Supabase later: replace
 * the bodies with Supabase table reads/writes (same shapes in and out) and the
 * UI does not change. Writes are per-record so a future sync can push just the
 * new rows.
 *
 * All access is wrapped in try/catch: localStorage can throw (private mode,
 * blocked storage) and the app must still render.
 */
import { EMPTY_DATA, type ScoutingData, type MatchEntry, type PitEntry } from "./types";

const KEY = "ftc8381.scouting.v1";
const SCOUT_KEY = "ftc8381.scouting.scout";
const GATE_KEY = "ftc8381.scouting.unlocked";

/**
 * Placeholder team passphrase for the gate. This is a CLIENT-SIDE convenience
 * only (it ships in the bundle, so it is not real security) and exists to build
 * the unlock UX now. Real enforcement arrives with Supabase: writes will be
 * gated server-side by an authenticated session / row-level security.
 */
export const TEAM_PASSPHRASE = "go8381";

const uid = (): string =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);

export function loadData(): ScoutingData {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...EMPTY_DATA, matches: [], pits: [], picklist: [] };
    const parsed = JSON.parse(raw) as Partial<ScoutingData>;
    return {
      matches: Array.isArray(parsed.matches) ? parsed.matches : [],
      pits: Array.isArray(parsed.pits) ? parsed.pits : [],
      picklist: Array.isArray(parsed.picklist) ? parsed.picklist : [],
    };
  } catch {
    return { matches: [], pits: [], picklist: [] };
  }
}

function save(data: ScoutingData): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    /* storage unavailable; keep going with in-memory state */
  }
}

/** Add a match entry (id/ts filled in) and return the updated data. */
export function addMatch(data: ScoutingData, entry: Omit<MatchEntry, "id" | "ts">): ScoutingData {
  const next = { ...data, matches: [{ ...entry, id: uid(), ts: Date.now() }, ...data.matches] };
  save(next);
  return next;
}

/** Add or replace a pit profile (one per team) and return the updated data. */
export function upsertPit(data: ScoutingData, entry: Omit<PitEntry, "id" | "ts">): ScoutingData {
  const pits = data.pits.filter((p) => p.team !== entry.team);
  const next = { ...data, pits: [{ ...entry, id: uid(), ts: Date.now() }, ...pits] };
  save(next);
  return next;
}

export function deleteMatch(data: ScoutingData, id: string): ScoutingData {
  const next = { ...data, matches: data.matches.filter((m) => m.id !== id) };
  save(next);
  return next;
}

export function deletePit(data: ScoutingData, team: number): ScoutingData {
  const next = { ...data, pits: data.pits.filter((p) => p.team !== team) };
  save(next);
  return next;
}

export function setPicklist(data: ScoutingData, picklist: number[]): ScoutingData {
  const next = { ...data, picklist };
  save(next);
  return next;
}

export function clearAll(): ScoutingData {
  const next = { matches: [], pits: [], picklist: [] };
  save(next);
  return next;
}

/** Replace the whole dataset (used when loading sample data or a restore). */
export function replaceAll(data: ScoutingData): ScoutingData {
  save(data);
  return data;
}

/** Remember the current scout's name so they do not retype it every entry. */
export function loadScout(): string {
  try {
    return localStorage.getItem(SCOUT_KEY) ?? "";
  } catch {
    return "";
  }
}
export function saveScout(name: string): void {
  try {
    localStorage.setItem(SCOUT_KEY, name);
  } catch {
    /* ignore */
  }
}

export function isUnlocked(): boolean {
  try {
    return localStorage.getItem(GATE_KEY) === "1";
  } catch {
    return false;
  }
}
export function setUnlocked(v: boolean): void {
  try {
    if (v) localStorage.setItem(GATE_KEY, "1");
    else localStorage.removeItem(GATE_KEY);
  } catch {
    /* ignore */
  }
}

/** Export match + pit rows as CSV text for a spreadsheet / backup. */
export function toCsv(data: ScoutingData): string {
  const esc = (v: unknown): string => {
    const s = String(v ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines: string[] = [];
  lines.push("# MATCH SCOUTING");
  lines.push(
    [
      "team", "match", "alliance", "scout", "autoLeave", "autoPark", "autoTips",
      "teleopTips", "flowers", "garden", "teleopPark", "defense", "brokeDown",
      "driving", "notes",
    ].join(","),
  );
  for (const r of data.matches) {
    lines.push(
      [
        r.team, r.match, r.alliance, r.scout, r.autoLeave, r.autoPark, r.autoTips,
        r.teleopTips, r.flowers, r.garden, r.teleopPark, r.defense, r.brokeDown,
        r.driving, r.notes,
      ].map(esc).join(","),
    );
  }
  lines.push("");
  lines.push("# PIT SCOUTING");
  lines.push(
    ["team", "scout", "drivetrain", "canPollen", "canNectar", "canHiveTips", "canFlowers", "canGarden", "reliability", "autoDesc", "notes"].join(","),
  );
  for (const p of data.pits) {
    lines.push(
      [p.team, p.scout, p.drivetrain, p.canPollen, p.canNectar, p.canHiveTips, p.canFlowers, p.canGarden, p.reliability, p.autoDesc, p.notes].map(esc).join(","),
    );
  }
  return lines.join("\n");
}

/** A few believable rows so the table/picklist are not empty before real data. */
export function sampleData(teams: number[]): ScoutingData {
  const pick = teams.length >= 6 ? teams.slice(0, 6) : [8381, 12345, 14760, 7129, 9988, 4017];
  const rnd = (seed: number) => {
    let a = seed;
    return () => {
      a = (a * 1664525 + 1013904223) & 0x7fffffff;
      return a / 0x7fffffff;
    };
  };
  const matches: MatchEntry[] = [];
  pick.forEach((team, ti) => {
    const r = rnd(team + 7);
    const tier = 1 - ti / pick.length; // earlier teams a bit stronger
    const n = 3 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) {
      matches.push({
        id: `sample-${team}-${i}`,
        scout: "sample",
        team,
        match: i + 1,
        alliance: i % 2 === 0 ? "red" : "blue",
        autoLeave: r() < 0.5 + tier * 0.4,
        autoPark: r() < 0.3 + tier * 0.3,
        autoTips: Math.round(r() * tier * 1.5),
        teleopTips: Math.round(r() * (1 + tier * 4)),
        flowers: Math.round(r() * tier * 5),
        garden: Math.round(r() * 4),
        teleopPark: r() < 0.4 + tier * 0.4,
        defense: r() < 0.25,
        brokeDown: r() < 0.15 * (1 - tier),
        driving: 1 + Math.round(r() * 3 + tier),
        notes: "",
        ts: Date.now() - (pick.length - ti) * 1000 - i,
      });
    }
  });
  const pits: PitEntry[] = pick.slice(0, 4).map((team, i) => ({
    id: `sample-pit-${team}`,
    scout: "sample",
    team,
    drivetrain: (["mecanum", "tank", "swerve", "mecanum"] as const)[i % 4],
    canPollen: true,
    canNectar: i < 3,
    canHiveTips: i < 2,
    canFlowers: i % 2 === 0,
    canGarden: true,
    autoDesc: i === 0 ? "Leaves, 1 tip, parks" : "Leaves and parks",
    reliability: 5 - i,
    notes: "",
    ts: Date.now() - i,
  }));
  return { matches, pits, picklist: pick.slice(0, 4) };
}
