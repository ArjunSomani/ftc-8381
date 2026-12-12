import { getLeagueRankings } from "@/lib/first";
import { getLeagueTeamStats } from "@/lib/loaders";
import { PageHeader, Callout } from "@/components/ui";
import ScoutingApp from "@/components/scouting/ScoutingApp";
import type { ScoutTeam } from "@/lib/scouting/types";
import { TEAM_NUMBER, LEAGUE_NAME } from "@/lib/constants";

export const revalidate = 300;
export const metadata = { title: "Scouting" };

export default async function ScoutingPage() {
  // Build the team picker from the real league: numbers from the analytics map,
  // names from the official rankings when available. Falls back to just us if
  // the feeds are down, so the page always renders.
  const [rankings, statsMap] = await Promise.all([getLeagueRankings(), getLeagueTeamStats()]);

  const nameOf = new Map<number, string>();
  if (rankings.ok) for (const r of rankings.data.rankings) if (r.teamName) nameOf.set(r.teamNumber, r.teamName);

  const nums = new Set<number>([TEAM_NUMBER, ...statsMap.keys(), ...nameOf.keys()]);
  const teams: ScoutTeam[] = Array.from(nums)
    .sort((a, b) => a - b)
    .map((team) => ({ team, name: nameOf.get(team) ?? null }));

  return (
    <div className="space-y-5">
      <PageHeader title="Scouting" subtitle={`Pit + match scouting for the ${LEAGUE_NAME}`} />
      <Callout title="How this works right now">
        Entries save in <strong>this browser only</strong>, so each device keeps its own copy. Use
        Export CSV to share or back up. When you&apos;re ready, this can be wired to a shared Supabase
        backend so every scout&apos;s entries pool into one place with a team password.
      </Callout>
      <ScoutingApp teams={teams} />
    </div>
  );
}
