"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Card, SectionTitle, Badge } from "@/components/ui";
import TeamLink from "@/components/TeamLink";
import {
  DRIVETRAINS,
  type Drivetrain,
  type MatchEntry,
  type PitEntry,
  type ScoutingData,
  type ScoutTeam,
} from "@/lib/scouting/types";
import {
  addMatch,
  clearAll,
  deleteMatch,
  deletePit,
  fetchData,
  isRemote,
  isUnlocked,
  loadPicklist,
  loadScout,
  persistPicklist,
  replaceAllLocal,
  sampleData,
  saveScout,
  setUnlocked,
  TEAM_PASSPHRASE,
  toCsv,
  upsertPit,
} from "@/lib/scouting/store";
import { pickScore, summarizeAll } from "@/lib/scouting/aggregate";

type Tab = "match" | "pit" | "teams" | "picklist";

export default function ScoutingApp({ teams }: { teams: ScoutTeam[] }) {
  const [ready, setReady] = useState(false);
  const [unlocked, setUnlockedState] = useState(false);
  const [scout, setScout] = useState("");
  const [data, setData] = useState<ScoutingData>({ matches: [], pits: [], picklist: [] });
  const [tab, setTab] = useState<Tab>("match");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const remote = isRemote();

  // Pull the shared (or local) dataset. Keeps the device-local picklist.
  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const next = await fetchData();
      setData(next);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load scouting data.");
    } finally {
      setLoading(false);
    }
  }, []);

  // Hydrate name + gate on mount (client only), then load data if already in.
  useEffect(() => {
    setScout(loadScout());
    const open = isUnlocked();
    setUnlockedState(open);
    setData((d) => ({ ...d, picklist: loadPicklist() }));
    setReady(true);
    if (open) void refresh();
  }, [refresh]);

  // Run a mutation then re-pull so everyone's latest entries show.
  const mutate = useCallback(
    async (op: () => Promise<void>) => {
      setBusy(true);
      try {
        await op();
        await refresh();
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Save failed.");
      } finally {
        setBusy(false);
      }
    },
    [refresh],
  );

  // Optimistic: update the list on screen now, persist (shared) in the
  // background, and surface an error without losing the local change.
  const setPicklist = useCallback((list: number[]) => {
    setData((d) => ({ ...d, picklist: list }));
    void persistPicklist(list).catch((e) =>
      setError(e instanceof Error ? e.message : "Could not save the picklist."),
    );
  }, []);

  const nameOf = useMemo(() => {
    const m = new Map<number, string>();
    for (const t of teams) if (t.name) m.set(t.team, t.name);
    return m;
  }, [teams]);

  if (!ready) {
    return <Card>Loading scouting data…</Card>;
  }

  if (!unlocked) {
    return (
      <Gate
        remote={remote}
        onUnlock={(name) => {
          saveScout(name);
          setScout(name);
          setUnlocked(true);
          setUnlockedState(true);
          void refresh();
        }}
      />
    );
  }

  return (
    <div className="space-y-4">
      <Card elevated={false}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm">
            <span className="text-[var(--text-faint)]">Scouting as</span>
            <input
              value={scout}
              onChange={(e) => {
                setScout(e.target.value);
                saveScout(e.target.value);
              }}
              placeholder="your name"
              className="w-32 rounded-md border bg-[var(--bg)] px-2 py-1 text-sm"
            />
            <span className="text-[11px]" style={{ color: remote ? "var(--accent)" : "var(--text-faint)" }}>
              {busy ? "saving…" : loading ? "syncing…" : remote ? "● shared" : "● this device"}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {remote && (
              <button onClick={() => void refresh()} className="btn-sm" disabled={loading || busy}>
                Refresh
              </button>
            )}
            <button onClick={() => downloadCsv(data)} className="btn-sm">Export CSV</button>
            {!remote && (
              <button
                onClick={() => {
                  if (data.matches.length || data.pits.length) {
                    if (!confirm("Replace current data with sample data?")) return;
                  }
                  const s = sampleData(teams.map((t) => t.team));
                  replaceAllLocal(s);
                  setData(s);
                }}
                className="btn-sm"
              >
                Load sample
              </button>
            )}
            <button
              onClick={() => {
                const msg = remote
                  ? "Delete ALL shared scouting data for the whole team? This cannot be undone."
                  : "Delete ALL scouting data on this device? This cannot be undone.";
                if (confirm(msg)) void mutate(() => clearAll());
              }}
              className="btn-sm text-[var(--bad,#ef6f6c)]"
            >
              Clear
            </button>
            <button
              onClick={() => {
                setUnlocked(false);
                setUnlockedState(false);
              }}
              className="btn-sm"
            >
              Lock
            </button>
          </div>
        </div>
        {error && (
          <p className="mt-2 text-xs text-[var(--bad,#ef6f6c)]">
            {error}
          </p>
        )}
      </Card>

      <div className="flex flex-wrap gap-1.5">
        {(
          [
            ["match", "Match"],
            ["pit", "Pit"],
            ["teams", `Teams (${summaryCount(data.matches)})`],
            ["picklist", `Picklist (${data.picklist.length})`],
          ] as [Tab, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className="rounded-md px-3 py-1.5 text-sm font-medium transition-colors"
            style={
              tab === key
                ? { background: "var(--accent-soft)", color: "var(--accent)" }
                : { background: "var(--bg-elev)", color: "var(--text-dim)" }
            }
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "match" && (
        <MatchForm
          teams={teams}
          scout={scout}
          onSave={(entry) => void mutate(() => addMatch(entry))}
          recent={data.matches.slice(0, 8)}
          nameOf={nameOf}
          onDelete={(id) => void mutate(() => deleteMatch(id))}
        />
      )}
      {tab === "pit" && (
        <PitForm
          teams={teams}
          scout={scout}
          pits={data.pits}
          onSave={(entry) => void mutate(() => upsertPit(entry))}
          onDelete={(team) => void mutate(() => deletePit(team))}
          nameOf={nameOf}
        />
      )}
      {tab === "teams" && <TeamsTable data={data} nameOf={nameOf} onPicklist={setPicklist} />}
      {tab === "picklist" && <Picklist data={data} nameOf={nameOf} onChange={setPicklist} />}

      <p className="text-[11px] text-[var(--text-faint)]">
        {remote
          ? "Match entries, pit profiles and the alliance picklist are shared with your whole team through Supabase, so every scout sees the same pooled data in real time (hit Refresh to pull the latest)."
          : "Data is saved in this browser only. Export CSV to share it, or connect the Supabase backend so every scout's entries pool together."}
      </p>
      <style jsx>{`
        .btn-sm {
          border-radius: 0.375rem;
          border: 1px solid var(--border, rgba(255, 255, 255, 0.1));
          background: var(--bg-elev);
          padding: 0.3rem 0.6rem;
          font-size: 0.8rem;
        }
        .btn-sm:hover {
          background: var(--bg-sunken);
        }
      `}</style>
    </div>
  );
}

function summaryCount(matches: MatchEntry[]): number {
  return new Set(matches.map((m) => m.team)).size;
}

// ---------------------------------------------------------------------------
// Gate

function Gate({ onUnlock, remote }: { onUnlock: (name: string) => void; remote: boolean }) {
  const [pass, setPass] = useState("");
  const [name, setName] = useState("");
  const [err, setErr] = useState("");
  return (
    <Card className="mx-auto max-w-sm">
      <SectionTitle>Team scouting</SectionTitle>
      <p className="mb-3 text-sm text-[var(--text-dim)]">
        Enter the team passphrase and your name to start scouting.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (pass.trim().toLowerCase() !== TEAM_PASSPHRASE) {
            setErr("Wrong passphrase.");
            return;
          }
          if (!name.trim()) {
            setErr("Enter your name so entries are attributed.");
            return;
          }
          onUnlock(name.trim());
        }}
        className="space-y-2"
      >
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Your name"
          className="w-full rounded-md border bg-[var(--bg)] px-3 py-2 text-sm"
        />
        <input
          type="password"
          value={pass}
          onChange={(e) => setPass(e.target.value)}
          placeholder="Team passphrase"
          className="w-full rounded-md border bg-[var(--bg)] px-3 py-2 text-sm"
        />
        {err && <p className="text-xs text-[var(--bad,#ef6f6c)]">{err}</p>}
        <button
          type="submit"
          className="w-full rounded-md px-3 py-2 text-sm font-semibold"
          style={{ background: "var(--accent)", color: "var(--on-accent,#fff)" }}
        >
          Start scouting
        </button>
      </form>
      <p className="mt-3 text-[11px] text-[var(--text-faint)]">
        {remote
          ? "Entries are shared with your whole team. The passphrase keeps casual visitors out and tags each entry with your name."
          : "This gate runs in your browser and data stays on this device. Connect the Supabase backend to pool every scout's entries."}
      </p>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Shared form controls

function TeamSelect({
  teams,
  value,
  onChange,
}: {
  teams: ScoutTeam[];
  value: number | "";
  onChange: (team: number) => void;
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full rounded-md border bg-[var(--bg)] px-2 py-2 text-sm"
    >
      <option value="">Select team…</option>
      {teams.map((t) => (
        <option key={t.team} value={t.team}>
          {t.team}
          {t.name ? ` - ${t.name}` : ""}
        </option>
      ))}
    </select>
  );
}

function Stepper({ label, value, set, max = 30 }: { label: string; value: number; set: (n: number) => void; max?: number }) {
  return (
    <div className="flex items-center justify-between rounded-md border px-2 py-1.5" style={{ background: "var(--bg)" }}>
      <span className="text-sm text-[var(--text-dim)]">{label}</span>
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => set(Math.max(0, value - 1))} className="h-6 w-6 rounded bg-[var(--bg-elev)] text-sm">
          -
        </button>
        <span className="tnum w-6 text-center text-sm font-semibold">{value}</span>
        <button type="button" onClick={() => set(Math.min(max, value + 1))} className="h-6 w-6 rounded bg-[var(--bg-elev)] text-sm">
          +
        </button>
      </div>
    </div>
  );
}

function Toggle({ label, value, set }: { label: string; value: boolean; set: (b: boolean) => void }) {
  return (
    <button
      type="button"
      onClick={() => set(!value)}
      className="flex items-center justify-between rounded-md border px-2 py-1.5 text-sm"
      style={{ background: value ? "var(--accent-soft)" : "var(--bg)", color: value ? "var(--accent)" : "var(--text-dim)" }}
    >
      <span>{label}</span>
      <span className="font-semibold">{value ? "Yes" : "No"}</span>
    </button>
  );
}

function Rating({ label, value, set }: { label: string; value: number; set: (n: number) => void }) {
  return (
    <div className="flex items-center justify-between rounded-md border px-2 py-1.5" style={{ background: "var(--bg)" }}>
      <span className="text-sm text-[var(--text-dim)]">{label}</span>
      <div className="flex gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => set(value === n ? 0 : n)}
            className="h-6 w-6 rounded text-xs font-semibold"
            style={{ background: n <= value ? "var(--accent)" : "var(--bg-elev)", color: n <= value ? "var(--on-accent,#fff)" : "var(--text-faint)" }}
          >
            {n}
          </button>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Match form

const emptyMatch = (scout: string): Omit<MatchEntry, "id" | "ts"> => ({
  scout,
  team: 0,
  match: 1,
  alliance: "red",
  autoLeave: false,
  autoPark: false,
  autoTips: 0,
  teleopTips: 0,
  flowers: 0,
  garden: 0,
  teleopPark: false,
  defense: false,
  brokeDown: false,
  driving: 0,
  notes: "",
});

function MatchForm({
  teams,
  scout,
  onSave,
  recent,
  nameOf,
  onDelete,
}: {
  teams: ScoutTeam[];
  scout: string;
  onSave: (e: Omit<MatchEntry, "id" | "ts">) => void;
  recent: MatchEntry[];
  nameOf: Map<number, string>;
  onDelete: (id: string) => void;
}) {
  const [f, setF] = useState<Omit<MatchEntry, "id" | "ts">>(emptyMatch(scout));
  const set = <K extends keyof MatchEntry>(k: K, v: MatchEntry[K]) => setF((p) => ({ ...p, [k]: v }));

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <Card>
        <SectionTitle>Match scouting</SectionTitle>
        <div className="grid gap-2 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs text-[var(--text-faint)]">Team</label>
            <TeamSelect teams={teams} value={f.team || ""} onChange={(t) => set("team", t)} />
          </div>
          <div>
            <label className="mb-1 block text-xs text-[var(--text-faint)]">Match #</label>
            <input
              type="number"
              min={1}
              value={f.match}
              onChange={(e) => set("match", Number(e.target.value))}
              className="w-full rounded-md border bg-[var(--bg)] px-2 py-2 text-sm"
            />
          </div>
        </div>

        <div className="mt-2 grid grid-cols-2 gap-2">
          <Toggle label="Red alliance" value={f.alliance === "red"} set={(b) => set("alliance", b ? "red" : "blue")} />
          <Toggle label="Blue alliance" value={f.alliance === "blue"} set={(b) => set("alliance", b ? "blue" : "red")} />
        </div>

        <p className="mt-4 mb-1 text-xs font-semibold uppercase tracking-wider text-[var(--text-faint)]">Autonomous</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <Toggle label="Left" value={f.autoLeave} set={(b) => set("autoLeave", b)} />
          <Toggle label="Parked" value={f.autoPark} set={(b) => set("autoPark", b)} />
          <Stepper label="Tips" value={f.autoTips} set={(n) => set("autoTips", n)} max={3} />
        </div>

        <p className="mt-4 mb-1 text-xs font-semibold uppercase tracking-wider text-[var(--text-faint)]">Tele-op</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <Stepper label="HIVE tips" value={f.teleopTips} set={(n) => set("teleopTips", n)} />
          <Stepper label="Flowers" value={f.flowers} set={(n) => set("flowers", n)} />
          <Stepper label="Garden" value={f.garden} set={(n) => set("garden", n)} />
          <Toggle label="Parked" value={f.teleopPark} set={(b) => set("teleopPark", b)} />
          <Toggle label="Defense" value={f.defense} set={(b) => set("defense", b)} />
          <Toggle label="Broke down" value={f.brokeDown} set={(b) => set("brokeDown", b)} />
        </div>

        <div className="mt-2">
          <Rating label="Driver skill" value={f.driving} set={(n) => set("driving", n)} />
        </div>

        <textarea
          value={f.notes}
          onChange={(e) => set("notes", e.target.value)}
          placeholder="Notes (strategy, strengths, issues)…"
          rows={2}
          className="mt-2 w-full rounded-md border bg-[var(--bg)] px-2 py-2 text-sm"
        />

        <button
          onClick={() => {
            if (!f.team) {
              alert("Pick a team first.");
              return;
            }
            onSave({ ...f, scout });
            // keep team + alliance, bump match number, reset the counts
            setF({ ...emptyMatch(scout), team: f.team, alliance: f.alliance, match: f.match + 1 });
          }}
          className="mt-3 w-full rounded-md px-3 py-2 text-sm font-semibold"
          style={{ background: "var(--accent)", color: "var(--on-accent,#fff)" }}
        >
          Save match &amp; next
        </button>
      </Card>

      <Card>
        <SectionTitle>Recent entries</SectionTitle>
        {recent.length === 0 ? (
          <p className="text-sm text-[var(--text-faint)]">No entries yet.</p>
        ) : (
          <ul className="space-y-1.5 text-sm">
            {recent.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-2 rounded-md border px-2 py-1.5" style={{ background: "var(--bg)" }}>
                <span>
                  <strong className="tnum">{m.team}</strong>
                  <span className="text-[var(--text-faint)]"> Q{m.match}</span>{" "}
                  <span className="text-[var(--text-dim)]">
                    {m.autoTips + m.teleopTips} tips
                    {m.brokeDown ? " · broke" : ""}
                  </span>
                </span>
                <button onClick={() => onDelete(m.id)} className="text-xs text-[var(--text-faint)] hover:text-[var(--bad,#ef6f6c)]">
                  delete
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-[11px] text-[var(--text-faint)]">
          Team &amp; alliance carry over; the match number auto-advances after each save.
        </p>
        <span className="sr-only">{nameOf.size}</span>
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Pit form

const emptyPit = (scout: string): Omit<PitEntry, "id" | "ts"> => ({
  scout,
  team: 0,
  drivetrain: "unknown",
  canPollen: false,
  canNectar: false,
  canHiveTips: false,
  canFlowers: false,
  canGarden: false,
  autoDesc: "",
  reliability: 0,
  notes: "",
});

function PitForm({
  teams,
  scout,
  pits,
  onSave,
  onDelete,
  nameOf,
}: {
  teams: ScoutTeam[];
  scout: string;
  pits: PitEntry[];
  onSave: (e: Omit<PitEntry, "id" | "ts">) => void;
  onDelete: (team: number) => void;
  nameOf: Map<number, string>;
}) {
  const [f, setF] = useState<Omit<PitEntry, "id" | "ts">>(emptyPit(scout));
  const set = <K extends keyof PitEntry>(k: K, v: PitEntry[K]) => setF((p) => ({ ...p, [k]: v }));

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <Card>
        <SectionTitle>Pit scouting</SectionTitle>
        <div className="grid gap-2 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs text-[var(--text-faint)]">Team</label>
            <TeamSelect teams={teams} value={f.team || ""} onChange={(t) => set("team", t)} />
          </div>
          <div>
            <label className="mb-1 block text-xs text-[var(--text-faint)]">Drivetrain</label>
            <select
              value={f.drivetrain}
              onChange={(e) => set("drivetrain", e.target.value as Drivetrain)}
              className="w-full rounded-md border bg-[var(--bg)] px-2 py-2 text-sm capitalize"
            >
              {DRIVETRAINS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
        </div>

        <p className="mt-4 mb-1 text-xs font-semibold uppercase tracking-wider text-[var(--text-faint)]">Can score</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <Toggle label="Pollen" value={f.canPollen} set={(b) => set("canPollen", b)} />
          <Toggle label="Nectar" value={f.canNectar} set={(b) => set("canNectar", b)} />
          <Toggle label="HIVE tips" value={f.canHiveTips} set={(b) => set("canHiveTips", b)} />
          <Toggle label="Flowers" value={f.canFlowers} set={(b) => set("canFlowers", b)} />
          <Toggle label="Garden" value={f.canGarden} set={(b) => set("canGarden", b)} />
        </div>

        <div className="mt-2">
          <Rating label="Reliability" value={f.reliability} set={(n) => set("reliability", n)} />
        </div>
        <input
          value={f.autoDesc}
          onChange={(e) => set("autoDesc", e.target.value)}
          placeholder="Auto routine (e.g. leaves, 1 tip, parks)"
          className="mt-2 w-full rounded-md border bg-[var(--bg)] px-2 py-2 text-sm"
        />
        <textarea
          value={f.notes}
          onChange={(e) => set("notes", e.target.value)}
          placeholder="Notes (mechanism, speed, concerns)…"
          rows={2}
          className="mt-2 w-full rounded-md border bg-[var(--bg)] px-2 py-2 text-sm"
        />
        <button
          onClick={() => {
            if (!f.team) {
              alert("Pick a team first.");
              return;
            }
            onSave({ ...f, scout });
            setF(emptyPit(scout));
          }}
          className="mt-3 w-full rounded-md px-3 py-2 text-sm font-semibold"
          style={{ background: "var(--accent)", color: "var(--on-accent,#fff)" }}
        >
          Save pit profile
        </button>
      </Card>

      <Card>
        <SectionTitle>Profiles ({pits.length})</SectionTitle>
        {pits.length === 0 ? (
          <p className="text-sm text-[var(--text-faint)]">No pit profiles yet.</p>
        ) : (
          <ul className="space-y-1.5 text-sm">
            {pits.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-2 rounded-md border px-2 py-1.5" style={{ background: "var(--bg)" }}>
                <span>
                  <strong className="tnum">{p.team}</strong>{" "}
                  <span className="text-[var(--text-faint)]">{nameOf.get(p.team) ?? ""}</span>
                  <span className="ml-1 capitalize text-[var(--text-dim)]">· {p.drivetrain}</span>
                </span>
                <button onClick={() => onDelete(p.team)} className="text-xs text-[var(--text-faint)] hover:text-[var(--bad,#ef6f6c)]">
                  delete
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Teams table

type SortKey = "score" | "team" | "matchesScouted" | "avgTips" | "avgFlowers" | "avgGarden" | "parkRate" | "brokeRate" | "avgDriving";

function TeamsTable({
  data,
  nameOf,
  onPicklist,
}: {
  data: ScoutingData;
  nameOf: Map<number, string>;
  onPicklist: (list: number[]) => void;
}) {
  const [sort, setSort] = useState<SortKey>("score");
  const [q, setQ] = useState("");

  const rows = useMemo(() => {
    const summaries = Array.from(summarizeAll(data.matches).values());
    const withScore = summaries.map((s) => ({ s, score: pickScore(s) }));
    const filtered = q.trim()
      ? withScore.filter((r) => String(r.s.team).includes(q.trim()) || (nameOf.get(r.s.team) ?? "").toLowerCase().includes(q.trim().toLowerCase()))
      : withScore;
    filtered.sort((a, b) => {
      if (sort === "score") return b.score - a.score;
      if (sort === "team") return a.s.team - b.s.team;
      return (b.s[sort] as number) - (a.s[sort] as number);
    });
    return filtered;
  }, [data.matches, sort, q, nameOf]);

  const pitOf = useMemo(() => {
    const m = new Map<number, PitEntry>();
    for (const p of data.pits) m.set(p.team, p);
    return m;
  }, [data.pits]);

  if (data.matches.length === 0) {
    return (
      <Card>
        <p className="text-sm text-[var(--text-dim)]">
          No match data yet. Add entries on the <strong>Match</strong> tab and they&apos;ll roll up
          here.
        </p>
      </Card>
    );
  }

  const Th = ({ k, children, className = "" }: { k: SortKey; children: ReactNode; className?: string }) => (
    <th className={`cursor-pointer select-none px-2 py-1.5 text-left font-semibold ${className}`} onClick={() => setSort(k)}>
      {children}
      {sort === k ? " ↓" : ""}
    </th>
  );

  return (
    <Card>
      <div className="mb-3 flex items-center justify-between gap-2">
        <SectionTitle>Team summary</SectionTitle>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Filter team…"
          className="w-36 rounded-md border bg-[var(--bg)] px-2 py-1 text-sm"
        />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-xs text-[var(--text-faint)]">
            <tr className="border-b">
              <Th k="score">Score</Th>
              <Th k="team">Team</Th>
              <Th k="matchesScouted" className="tnum">#M</Th>
              <Th k="avgTips" className="tnum">Tips</Th>
              <Th k="avgFlowers" className="tnum">Flow</Th>
              <Th k="avgGarden" className="tnum">Gard</Th>
              <Th k="parkRate" className="tnum">Park</Th>
              <Th k="brokeRate" className="tnum">Broke</Th>
              <Th k="avgDriving" className="tnum">Drv</Th>
              <th className="px-2 py-1.5 text-left font-semibold">Drive</th>
              <th className="px-2 py-1.5"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ s, score }) => {
              const pit = pitOf.get(s.team);
              const onList = data.picklist.includes(s.team);
              return (
                <tr key={s.team} className="border-b border-[var(--border,rgba(255,255,255,0.06))]">
                  <td className="px-2 py-1.5">
                    <Badge tone="accent">{score}</Badge>
                  </td>
                  <td className="px-2 py-1.5">
                    <TeamLink team={s.team} name={nameOf.get(s.team)} />
                  </td>
                  <td className="tnum px-2 py-1.5">{s.matchesScouted}</td>
                  <td className="tnum px-2 py-1.5">{s.avgTips.toFixed(1)}</td>
                  <td className="tnum px-2 py-1.5">{s.avgFlowers.toFixed(1)}</td>
                  <td className="tnum px-2 py-1.5">{s.avgGarden.toFixed(1)}</td>
                  <td className="tnum px-2 py-1.5">{pct(s.parkRate)}</td>
                  <td className="tnum px-2 py-1.5" style={{ color: s.brokeRate > 0.25 ? "var(--bad,#ef6f6c)" : undefined }}>{pct(s.brokeRate)}</td>
                  <td className="tnum px-2 py-1.5">{s.avgDriving ? s.avgDriving.toFixed(1) : "-"}</td>
                  <td className="px-2 py-1.5 capitalize text-[var(--text-dim)]">{pit ? pit.drivetrain : "-"}</td>
                  <td className="px-2 py-1.5 text-right">
                    <button
                      onClick={() => onPicklist(onList ? data.picklist.filter((t) => t !== s.team) : [...data.picklist, s.team])}
                      className="text-xs"
                      style={{ color: onList ? "var(--text-faint)" : "var(--accent)" }}
                    >
                      {onList ? "on list" : "+ pick"}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[11px] text-[var(--text-faint)]">
        Score is a heuristic for ranking (HIVE tips weighted highest, minus break-downs), not an
        official metric. Tap a column to sort.
      </p>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Picklist

function Picklist({
  data,
  nameOf,
  onChange,
}: {
  data: ScoutingData;
  nameOf: Map<number, string>;
  onChange: (list: number[]) => void;
}) {
  const summaries = useMemo(() => summarizeAll(data.matches), [data.matches]);
  const list = data.picklist;
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= list.length) return;
    const next = list.slice();
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  const candidates = Array.from(summaries.keys()).filter((t) => !list.includes(t));

  return (
    <Card>
      <SectionTitle>Alliance picklist</SectionTitle>
      {list.length === 0 ? (
        <p className="text-sm text-[var(--text-dim)]">
          Empty. Add teams from the Teams tab (+ pick) or below.
        </p>
      ) : (
        <ol className="space-y-1.5">
          {list.map((team, i) => {
            const s = summaries.get(team);
            return (
              <li key={team} className="flex items-center justify-between gap-2 rounded-md border px-2 py-1.5" style={{ background: "var(--bg)" }}>
                <span className="flex items-center gap-2">
                  <span className="tnum w-6 text-center text-sm font-bold text-[var(--accent)]">{i + 1}</span>
                  <TeamLink team={team} name={nameOf.get(team)} />
                  {s && <span className="text-xs text-[var(--text-faint)]">{s.avgTips.toFixed(1)} tips/m · score {pickScore(s)}</span>}
                </span>
                <span className="flex items-center gap-1">
                  <button onClick={() => move(i, -1)} className="h-6 w-6 rounded bg-[var(--bg-elev)] text-sm" disabled={i === 0}>↑</button>
                  <button onClick={() => move(i, 1)} className="h-6 w-6 rounded bg-[var(--bg-elev)] text-sm" disabled={i === list.length - 1}>↓</button>
                  <button onClick={() => onChange(list.filter((t) => t !== team))} className="ml-1 text-xs text-[var(--text-faint)] hover:text-[var(--bad,#ef6f6c)]">remove</button>
                </span>
              </li>
            );
          })}
        </ol>
      )}

      {candidates.length > 0 && (
        <div className="mt-3 flex items-center gap-2">
          <select
            className="rounded-md border bg-[var(--bg)] px-2 py-1.5 text-sm"
            value=""
            onChange={(e) => {
              const t = Number(e.target.value);
              if (t) onChange([...list, t]);
            }}
          >
            <option value="">Add a scouted team…</option>
            {candidates
              .sort((a, b) => pickScore(summaries.get(b)!) - pickScore(summaries.get(a)!))
              .map((t) => (
                <option key={t} value={t}>
                  {t}
                  {nameOf.get(t) ? ` - ${nameOf.get(t)}` : ""} (score {pickScore(summaries.get(t)!)})
                </option>
              ))}
          </select>
          <button
            onClick={() => {
              const ranked = Array.from(summaries.values())
                .sort((a, b) => pickScore(b) - pickScore(a))
                .map((s) => s.team);
              onChange(ranked);
            }}
            className="rounded-md border bg-[var(--bg-elev)] px-2 py-1.5 text-sm"
          >
            Auto-rank by score
          </button>
        </div>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// helpers

function pct(x: number): string {
  return `${Math.round(x * 100)}%`;
}

function downloadCsv(data: ScoutingData) {
  const blob = new Blob([toCsv(data)], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `scouting-8381-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

