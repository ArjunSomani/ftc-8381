#!/usr/bin/env node
/**
 * Regenerate the committed NorCal data snapshots:
 *   - src/lib/scouting/norcal-teams.json   (team number + name, for the scouting picker)
 *   - src/lib/norcal-leaderboard.json       (region-wide season OPR leaderboard)
 *
 * FTCScout's GraphQL cannot return quickStats for all ~530 NorCal teams in one
 * query (its per-team resolver hits a DB connection cap), so stats are fetched
 * in small aliased batches with retry. Run from the repo root:
 *
 *   node scripts/gen-norcal.mjs
 *
 * No dependencies; Node 18+ (global fetch). Re-run after each meet to refresh.
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const REGION = "USCANO";
const SEASON = 2026;
const GQL = "https://api.ftcscout.org/graphql";
const BATCH = 40;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function gql(query, tries = 6) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(GQL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query }),
      });
      const json = await res.json();
      if (json.errors) {
        last = JSON.stringify(json.errors).slice(0, 160);
        await sleep(1500 * (i + 1));
        continue;
      }
      return json.data;
    } catch (e) {
      last = String(e);
      await sleep(1500 * (i + 1));
    }
  }
  throw new Error("GraphQL failed: " + last);
}

async function main() {
  // 1) Cheap names-only query -> picker list.
  const names = (await gql(`query{ teamsSearch(region: ${REGION}, limit: 2000){ number name } }`)).teamsSearch;
  const picker = names
    .map((t) => ({ team: t.number, name: t.name || null }))
    .sort((a, b) => a.team - b.team);
  writeFileSync(
    join(ROOT, "src/lib/scouting/norcal-teams.json"),
    JSON.stringify(picker),
  );
  console.log(`picker list: ${picker.length} teams`);

  // 2) quickStats in aliased batches -> leaderboard.
  const nums = picker.map((t) => t.team);
  const nameOf = new Map(picker.map((t) => [t.team, t.name]));
  const stats = [];
  for (let c = 0; c < nums.length; c += BATCH) {
    const chunk = nums.slice(c, c + BATCH);
    const q =
      "query{" +
      chunk
        .map(
          (n) =>
            `a${n}: teamByNumber(number:${n}){ number quickStats(season:${SEASON}){ tot{ value rank } auto{ value } dc{ value } eg{ value } } }`,
        )
        .join(" ") +
      "}";
    const data = await gql(q);
    for (const n of chunk) {
      const qs = data[`a${n}`]?.quickStats;
      if (!qs) continue;
      stats.push({
        team: n,
        name: nameOf.get(n),
        opr: round(qs.tot.value),
        worldRank: qs.tot.rank,
        auto: round(qs.auto.value),
        teleop: round(qs.dc.value),
        endgame: round(qs.eg.value),
      });
    }
    await sleep(400);
    console.log(`  batch ${c / BATCH + 1}/${Math.ceil(nums.length / BATCH)}: ${stats.length} with stats`);
  }
  stats.sort((a, b) => b.opr - a.opr);
  stats.forEach((s, i) => (s.norcalRank = i + 1));
  const snap = {
    season: SEASON,
    region: REGION,
    generatedAt: new Date().toISOString().replace(/\.\d+Z$/, "Z"),
    teams: stats,
  };
  writeFileSync(join(ROOT, "src/lib/norcal-leaderboard.json"), JSON.stringify(snap));
  console.log(`leaderboard: ${stats.length} teams with ${SEASON} stats`);
}

const round = (x) => Math.round(x * 100) / 100;

main().catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
