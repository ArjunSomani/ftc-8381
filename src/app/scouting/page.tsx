import { getLeagueRankings } from "@/lib/first";
import { getLeagueTeamStats } from "@/lib/loaders";
import { PageHeader, Callout } from "@/components/ui";
import ScoutingApp from "@/components/scouting/ScoutingApp";
import RequireLogin from "@/components/RequireLogin";
import type { ScoutTeam } from "@/lib/scouting/types";
import norcalTeamList from "@/lib/scouting/norcal-teams.json";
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

  // All NorCal (region USCANO) teams, for the separate NorCal scouting dataset.
  const norcalTeams = norcalTeamList as ScoutTeam[];

  return (
    <div className="space-y-5">
      <PageHeader title="Scouting" subtitle={`Pit + match scouting for the ${LEAGUE_NAME} and the NorCal regional`} />
      <Callout title="How this works">
        Switch between two separate datasets at the top: <strong>League</strong> (our{" "}
        {LEAGUE_NAME} teams) and <strong>NorCal</strong> (search any team in the region). Match
        entries, pit profiles and the alliance picklist are <strong>shared with your whole team</strong>{" "}
        through a Supabase backend, so every scout&apos;s phone and laptop sees the same pooled data.
        Set the meet you are at once when you arrive and every entry you save is stamped with it, so
        you can filter the tables down to a single meet later (a team that could not shoot at LM1 is
        often a different robot by LM3). Enter the team password once to start, and use Export CSV
        any time you want a spreadsheet copy or backup.
      </Callout>
      <RequireLogin blurb="Scouting is team-only. Enter the team password.">
        <ScoutingApp teams={teams} norcalTeams={norcalTeams} />
      </RequireLogin>
    </div>
  );
}
