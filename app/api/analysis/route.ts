import { NextRequest, NextResponse } from "next/server";
import { analyseRecentGoals, type TeamGoalSample } from "@/lib/match-model";

export const dynamic = "force-dynamic";

type ProviderFixture = {
  teams?: { home?: { id?: number }; away?: { id?: number } };
  goals?: { home?: number | null; away?: number | null };
  fixture?: { status?: { short?: string } };
};

async function recentTeamResults(apiKey: string, teamId: number, leagueId?: number, season?: number): Promise<TeamGoalSample[]> {
  const params = new URLSearchParams({ team: String(teamId), last: "10", timezone: "Africa/Nairobi" });
  if (leagueId) params.set("league", String(leagueId));
  if (season) params.set("season", String(season));
  const response = await fetch("https://v3.football.api-sports.io/fixtures?" + params.toString(), {
    headers: { "x-apisports-key": apiKey }, next: { revalidate: 900 }
  });
  if (!response.ok) throw new Error("Provider request failed");
  const payload = await response.json();
  if (payload.errors && Object.keys(payload.errors).length) throw new Error("Provider returned an error");
  return (payload.response ?? [])
    .filter((item: ProviderFixture) => item.fixture?.status?.short === "FT" && Number.isFinite(item.goals?.home) && Number.isFinite(item.goals?.away))
    .map((item: ProviderFixture) => item.teams?.home?.id === teamId
      ? { goalsFor: Number(item.goals?.home), goalsAgainst: Number(item.goals?.away) }
      : { goalsFor: Number(item.goals?.away), goalsAgainst: Number(item.goals?.home) });
}

export async function GET(request: NextRequest) {
  const apiKey = process.env.APISPORTS_KEY;
  if (!apiKey) return NextResponse.json({ message: "Historical match data is not connected. Add APISPORTS_KEY in Vercel environment variables." }, { status: 503 });
  const params = request.nextUrl.searchParams;
  const homeTeamId = Number(params.get("homeTeamId"));
  const awayTeamId = Number(params.get("awayTeamId"));
  const leagueId = Number(params.get("leagueId")) || undefined;
  const season = Number(params.get("season")) || undefined;
  if (!Number.isInteger(homeTeamId) || homeTeamId <= 0 || !Number.isInteger(awayTeamId) || awayTeamId <= 0 || homeTeamId === awayTeamId) {
    return NextResponse.json({ message: "Valid, distinct home and away team IDs are required." }, { status: 400 });
  }
  try {
    const [home, away] = await Promise.all([
      recentTeamResults(apiKey, homeTeamId, leagueId, season),
      recentTeamResults(apiKey, awayTeamId, leagueId, season)
    ]);
    if (home.length < 3 || away.length < 3) return NextResponse.json({ message: "At least three completed recent matches per team are required for an estimate." }, { status: 422 });
    return NextResponse.json({ analysis: analyseRecentGoals(home, away), generatedAt: new Date().toISOString(), source: "API-Sports recent completed fixtures" }, {
      headers: { "Cache-Control": "private, max-age=300" }
    });
  } catch {
    return NextResponse.json({ message: "Recent match history could not be retrieved. Please try again later." }, { status: 502 });
  }
}
