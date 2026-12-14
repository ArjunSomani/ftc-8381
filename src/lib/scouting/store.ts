/**
 * Scouting storage.
 *
 * When a Supabase project is configured (see supabase.ts) the match and pit
 * entries live in shared Postgres tables, so every scout's phone/laptop sees the
 * same pooled data. Otherwise everything falls back to this browser's
 * localStorage, so the app still works offline or without a backend.
 *
 * The data functions (fetchData/addMatch/upsertPit/deleteMatch/deletePit) are
 * async because the remote path is a network call. The picklist, the scout's
 * name, the unlock flag, CSV export and sample data stay local-only.
 *
 * All localStorage access is wrapped in try/catch: it can throw (private mode,
 * blocked storage) and the app must still render.
 */
import {
  EMPTY_DATA,
  MEETS,
  DEFAULT_MEET,
  type ScoutingData,
  type MatchEntry,
  type PitEntry,
  type Drivetrain,
  type Collects,
  type Meet,
} from "./types";
import { isRemote, sbSelect, sbInsert, sbUpsert, sbDelete } from "./supabase";

export { isRemote } from "./supabase";

/**
 * Scouting is kept as two fully separate datasets: league play and the NorCal
 * regional. Each context has its own Supabase tables and its own localStorage
 * keys, so entries never mix between them.
 */
export type ScoutContext = "league" | "norcal";

interface Backend {
  match: string; // Supabase match table
  pit: string; // Supabase pit table
  picklist: string; // Supabase picklist table
  localKey: string; // localStorage key for match+pit
  pickKey: string; // localStorage key for the picklist
}

const BACKENDS: Record<ScoutContext, Backend> = {
  league: {
    match: "match_entries",
    pit: "pit_entries",
    picklist: "picklist",
    localKey: "ftc8381.scouting.v1",
    pickKey: "ftc8381.scouting.picklist",
  },
  norcal: {
    match: "norcal_match_entries",
    pit: "norcal_pit_entries",
    picklist: "norcal_picklist",
    localKey: "ftc8381.scouting.norcal.v1",
    pickKey: "ftc8381.scouting.norcal.picklist",
  },
};

const be = (ctx: ScoutContext): Backend => BACKENDS[ctx];

const uid = (): string =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);

/**
 * Rows written before the `meet` column existed come back null, and a Supabase
 * project that has not run the migration yet drops the field entirely. Either
 * way they are LM1 data, so read them as that rather than losing the entry.
 */
const asMeet = (v: string | null | undefined): Meet =>
  (MEETS as readonly string[]).includes(v ?? "") ? (v as Meet) : DEFAULT_MEET;

/* ----------------------------------------------------- snake_case row mapping */

interface MatchRow {
  id: string;
  scout: string;
  meet: string | null;
  team: number;
  match: number;
  alliance: string;
  auto_leave: boolean;
  auto_park: boolean;
  auto_tips: number;
  teleop_tips: number;
  flowers: number;
  garden: number;
  teleop_park: boolean;
  defense: boolean;
  broke_down: boolean;
  driving: number;
  notes: string | null;
  created_at: string;
}

interface PitRow {
  team: number;
  scout: string;
  meet: string | null;
  drivetrain: string;
  collects: string | null;
  intake_mech: string | null;
  shooting_mech: string | null;
  flower_mech: string | null;
  can_pollen: boolean;
  can_nectar: boolean;
  can_hive_tips: boolean;
  can_flowers: boolean;
  can_garden: boolean;
  auto_desc: string | null;
  defense_cap: string | null;
  mesh_notes: string | null;
  reliability: number;
  notes: string | null;
  created_at: string;
}

const rowToMatch = (r: MatchRow): MatchEntry => ({
  id: r.id,
  scout: r.scout,
  meet: asMeet(r.meet),
  team: r.team,
  match: r.match,
  alliance: r.alliance === "blue" ? "blue" : "red",
  autoLeave: r.auto_leave,
  autoPark: r.auto_park,
  autoTips: r.auto_tips,
  teleopTips: r.teleop_tips,
  flowers: r.flowers,
  garden: r.garden,
  teleopPark: r.teleop_park,
  defense: r.defense,
  brokeDown: r.broke_down,
  driving: r.driving,
  notes: r.notes ?? "",
  ts: Date.parse(r.created_at) || Date.now(),
});

const matchToRow = (e: Omit<MatchEntry, "id" | "ts">) => ({
  scout: e.scout,
  meet: e.meet,
  team: e.team,
  match: e.match,
  alliance: e.alliance,
  auto_leave: e.autoLeave,
  auto_park: e.autoPark,
  auto_tips: e.autoTips,
  teleop_tips: e.teleopTips,
  flowers: e.flowers,
  garden: e.garden,
  teleop_park: e.teleopPark,
  defense: e.defense,
  broke_down: e.brokeDown,
  driving: e.driving,
  notes: e.notes,
});

const rowToPit = (r: PitRow): PitEntry => ({
  id: String(r.team),
  scout: r.scout,
  meet: asMeet(r.meet),
  team: r.team,
  drivetrain: r.drivetrain as Drivetrain,
  // `collects` is the new source of truth; legacy rows fall back to the old
  // can_pollen / can_nectar booleans so pre-migration data still reads sensibly.
  collects: (r.collects as Collects | null) ?? (r.can_nectar && !r.can_pollen ? "nectar" : r.can_pollen && !r.can_nectar ? "pollen" : "both"),
  intakeMech: r.intake_mech ?? "",
  shootingMech: r.shooting_mech ?? "",
  flowerMech: r.flower_mech ?? "",
  canHiveTips: r.can_hive_tips,
  canFlowers: r.can_flowers,
  canGarden: r.can_garden,
  autoDesc: r.auto_desc ?? "",
  defenseCap: r.defense_cap ?? "",
  meshNotes: r.mesh_notes ?? "",
  reliability: r.reliability,
  notes: r.notes ?? "",
  ts: Date.parse(r.created_at) || Date.now(),
});

const pitToRow = (e: Omit<PitEntry, "id" | "ts">) => ({
  team: e.team,
  scout: e.scout,
  meet: e.meet,
  drivetrain: e.drivetrain,
  collects: e.collects,
  intake_mech: e.intakeMech,
  shooting_mech: e.shootingMech,
  flower_mech: e.flowerMech,
  // Keep the legacy booleans coherent with `collects` for any tooling that reads them.
  can_pollen: e.collects !== "nectar",
  can_nectar: e.collects !== "pollen",
  can_hive_tips: e.canHiveTips,
  can_flowers: e.canFlowers,
  can_garden: e.canGarden,
  auto_desc: e.autoDesc,
  defense_cap: e.defenseCap,
  mesh_notes: e.meshNotes,
  reliability: e.reliability,
  notes: e.notes,
});

/* ------------------------------------------------------------- local fallback */

function loadLocal(ctx: ScoutContext): ScoutingData {
  try {
    const raw = localStorage.getItem(be(ctx).localKey);
    if (!raw) return { ...EMPTY_DATA, matches: [], pits: [], picklist: loadPicklist(ctx) };
    const parsed = JSON.parse(raw) as Partial<ScoutingData>;
    return {
      matches: Array.isArray(parsed.matches) ? parsed.matches : [],
      pits: Array.isArray(parsed.pits) ? parsed.pits : [],
      picklist: loadPicklist(ctx),
    };
  } catch {
    return { matches: [], pits: [], picklist: [] };
  }
}

function saveLocal(ctx: ScoutContext, data: ScoutingData): void {
  try {
    localStorage.setItem(be(ctx).localKey, JSON.stringify({ matches: data.matches, pits: data.pits }));
  } catch {
    /* storage unavailable; keep going with in-memory state */
  }
}

/* --------------------------------------------------------------- data loaders */

/** Load the full dataset: from Supabase when configured, else local storage. */
export async function fetchData(ctx: ScoutContext = "league"): Promise<ScoutingData> {
  if (!isRemote()) return loadLocal(ctx);
  const b = be(ctx);
  try {
    const [matchRows, pitRows, picklist] = await Promise.all([
      sbSelect<MatchRow>(b.match, "order=created_at.desc"),
      sbSelect<PitRow>(b.pit, "order=created_at.desc"),
      fetchPicklist(ctx),
    ]);
    return {
      matches: matchRows.map(rowToMatch),
      pits: pitRows.map(rowToPit),
      picklist,
    };
  } catch {
    // The context's tables may not exist yet (e.g. NorCal before its SQL is
    // run), or the network is down. Fall back to the local copy so the page
    // still renders; writes will surface a clear error until the tables exist.
    return loadLocal(ctx);
  }
}

/** Add a match entry. Remote: insert a row. Local: prepend and persist. */
export async function addMatch(entry: Omit<MatchEntry, "id" | "ts">, ctx: ScoutContext = "league"): Promise<void> {
  if (isRemote()) {
    await sbInsert<MatchRow>(be(ctx).match, matchToRow(entry));
    return;
  }
  const data = loadLocal(ctx);
  saveLocal(ctx, { ...data, matches: [{ ...entry, id: uid(), ts: Date.now() }, ...data.matches] });
}

/** Add or replace a team's pit profile (one per team). */
export async function upsertPit(entry: Omit<PitEntry, "id" | "ts">, ctx: ScoutContext = "league"): Promise<void> {
  if (isRemote()) {
    await sbUpsert<PitRow>(be(ctx).pit, pitToRow(entry), "team");
    return;
  }
  const data = loadLocal(ctx);
  const pits = data.pits.filter((p) => p.team !== entry.team);
  saveLocal(ctx, { ...data, pits: [{ ...entry, id: uid(), ts: Date.now() }, ...pits] });
}

export async function deleteMatch(id: string, ctx: ScoutContext = "league"): Promise<void> {
  if (isRemote()) {
    await sbDelete(be(ctx).match, `id=eq.${id}`);
    return;
  }
  const data = loadLocal(ctx);
  saveLocal(ctx, { ...data, matches: data.matches.filter((m) => m.id !== id) });
}

export async function deletePit(team: number, ctx: ScoutContext = "league"): Promise<void> {
  if (isRemote()) {
    await sbDelete(be(ctx).pit, `team=eq.${team}`);
    return;
  }
  const data = loadLocal(ctx);
  saveLocal(ctx, { ...data, pits: data.pits.filter((p) => p.team !== team) });
}

/** Delete every match and pit row in this context. Remote mode clears it FOR EVERYONE. */
export async function clearAll(ctx: ScoutContext = "league"): Promise<void> {
  if (isRemote()) {
    const b = be(ctx);
    // delete-all needs a filter that matches every row
    await Promise.all([
      sbDelete(b.match, "id=not.is.null"),
      sbDelete(b.pit, "team=not.is.null"),
    ]);
    return;
  }
  saveLocal(ctx, { matches: [], pits: [], picklist: [] });
}

/** Replace the whole LOCAL dataset (sample data / restore; local mode only). */
export function replaceAllLocal(data: ScoutingData, ctx: ScoutContext = "league"): void {
  saveLocal(ctx, data);
  savePicklist(data.picklist, ctx);
}

/* --------------------------------------------------------------- picklist */
// The alliance picklist is one shared ordered list for the whole team, stored
// as a single row (id=1) in the `picklist` table. If that table isn't set up
// (or the network fails), it degrades to a per-device localStorage copy so the
// feature still works. A localStorage copy is always kept as a cache/fallback.

interface PicklistRow {
  id: number;
  teams: number[];
}

export function loadPicklist(ctx: ScoutContext = "league"): number[] {
  try {
    const raw = localStorage.getItem(be(ctx).pickKey);
    return raw ? (JSON.parse(raw) as number[]) : [];
  } catch {
    return [];
  }
}

export function savePicklist(list: number[], ctx: ScoutContext = "league"): void {
  try {
    localStorage.setItem(be(ctx).pickKey, JSON.stringify(list));
  } catch {
    /* ignore */
  }
}

/** The shared picklist (remote), falling back to the local copy on any error. */
export async function fetchPicklist(ctx: ScoutContext = "league"): Promise<number[]> {
  if (!isRemote()) return loadPicklist(ctx);
  try {
    const rows = await sbSelect<PicklistRow>(be(ctx).picklist, "id=eq.1&select=teams");
    const teams = rows[0]?.teams;
    if (Array.isArray(teams)) {
      savePicklist(teams, ctx); // keep the local cache in sync
      return teams;
    }
    return [];
  } catch {
    return loadPicklist(ctx); // table missing or offline: use the local copy
  }
}

/** Persist the shared picklist. Always caches locally; upserts the shared row. */
export async function persistPicklist(list: number[], ctx: ScoutContext = "league"): Promise<void> {
  savePicklist(list, ctx);
  if (!isRemote()) return;
  await sbUpsert<PicklistRow>(be(ctx).picklist, { id: 1, teams: list }, "id");
}

/* --------------------------------------------------------------- CSV + sample */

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
      "meet", "team", "match", "alliance", "scout", "autoLeave", "autoPark", "autoTips",
      "teleopTips", "flowers", "garden", "teleopPark", "defense", "brokeDown",
      "driving", "notes",
    ].join(","),
  );
  for (const r of data.matches) {
    lines.push(
      [
        r.meet, r.team, r.match, r.alliance, r.scout, r.autoLeave, r.autoPark, r.autoTips,
        r.teleopTips, r.flowers, r.garden, r.teleopPark, r.defense, r.brokeDown,
        r.driving, r.notes,
      ].map(esc).join(","),
    );
  }
  lines.push("");
  lines.push("# PIT SCOUTING");
  lines.push(
    [
      "meet", "team", "scout", "drivetrain", "collects", "intakeMech", "shootingMech",
      "flowerMech", "canHiveTips", "canFlowers", "canGarden", "currentAutos",
      "defenseCap", "meshWithUs", "reliability", "notes",
    ].join(","),
  );
  for (const p of data.pits) {
    lines.push(
      [
        p.meet, p.team, p.scout, p.drivetrain, p.collects, p.intakeMech, p.shootingMech,
        p.flowerMech, p.canHiveTips, p.canFlowers, p.canGarden, p.autoDesc,
        p.defenseCap, p.meshNotes, p.reliability, p.notes,
      ].map(esc).join(","),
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
        meet: (["LM1", "LM2"] as const)[i % 2],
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
    meet: DEFAULT_MEET,
    team,
    drivetrain: (["mecanum", "tank", "swerve", "mecanum"] as const)[i % 4],
    collects: (["both", "pollen", "nectar", "both"] as const)[i % 4],
    intakeMech: i === 0 ? "Active roller intake, full-width" : "Surgical/claw intake",
    shootingMech: i < 2 ? "Flywheel undershooter, fixed hood" : "Linkage flick",
    flowerMech: i % 2 === 0 ? "Telescoping arm, passive gripper" : "No flower mechanism",
    canHiveTips: i < 2,
    canFlowers: i % 2 === 0,
    canGarden: true,
    autoDesc: i === 0 ? "Leaves, 1 tip, parks" : "Leaves and parks",
    defenseCap: i === 3 ? "Can play strong defense" : "",
    meshNotes: i === 0 ? "Strong partner, complements our auto" : "",
    reliability: 5 - i,
    notes: "",
    ts: Date.now() - i,
  }));
  return { matches, pits, picklist: pick.slice(0, 4) };
}
