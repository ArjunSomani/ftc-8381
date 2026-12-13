import { getLeagueRankings } from "@/lib/first";
import { getLeagueTeamStats } from "@/lib/loaders";
import { PageHeader, Callout } from "@/components/ui";
import ScoutingApp from "@/components/scouting/ScoutingApp";
import RequireLogin from "@/components/RequireLogin";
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
      <Callout title="How this works">
        Match entries, pit profiles and the alliance picklist are <strong>shared with your whole team</strong>{" "}
        through a Supabase backend, so every scout&apos;s phone and laptop sees the same pooled data.
        Enter the team password once to start, and use Export CSV any time you want a spreadsheet
        copy or backup.
      </Callout>
      <RequireLogin blurb="Scouting is team-only. Log in with your name and the team password.">
        <ScoutingApp teams={teams} />
      </RequireLogin>
    </div>
  );
}
