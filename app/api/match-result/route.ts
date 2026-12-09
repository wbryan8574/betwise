import { NextRequest, NextResponse } from "next/server";
import {
  canonicalTeamName, eventDate, eventState, eventTeams, extractEvents,
  teamGoals, teamName, worldCupFetch
} from "@/lib/worldcup26";

export const dynamic = "force-dynamic";

function compactDate(value: string) {
  return value.replace(/-/g, "");
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const leagueSlug = params.get("leagueSlug") || "";
  const date = params.get("date") || "";
  const homeTeam = params.get("homeTeam") || "";
  const awayTeam = params.get("awayTeam") || "";

  if (!/^[a-z0-9.-]{2,40}$/i.test(leagueSlug) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !homeTeam.trim() || !awayTeam.trim()) {
    return NextResponse.json({ status: "unavailable", message: "A valid competition, match date and two team names are required." }, { status: 400 });
  }

  try {
    const payload = await worldCupFetch(
      "/get/soccer/" + encodeURIComponent(leagueSlug) +
      "/fixtures?status=all&from=" + compactDate(date) +
      "&to=" + compactDate(date) + "&limit=200"
    );
    const events = extractEvents(payload);
    const wantedHome = canonicalTeamName(homeTeam);
    const wantedAway = canonicalTeamName(awayTeam);
    const event = events.find(item => {
      const { home, away } = eventTeams(item);
      const kickoff = eventDate(item);
      return kickoff.slice(0, 10) === date &&
        canonicalTeamName(teamName(home)) === wantedHome &&
        canonicalTeamName(teamName(away)) === wantedAway;
    });

    if (!event) {
      return NextResponse.json({
        status: "unavailable",
        message: "This fixture was not found in the completed-results source. No outcome has been assumed."
      }, { headers: { "Cache-Control": "private, max-age=300" } });
    }

    const state = eventState(event);
    const { home, away } = eventTeams(event);
    const homeGoals = teamGoals(home);
    const awayGoals = teamGoals(away);
    if (state !== "post" || homeGoals === null || awayGoals === null ||
        !Number.isInteger(homeGoals) || !Number.isInteger(awayGoals) ||
        homeGoals < 0 || awayGoals < 0 || homeGoals > 20 || awayGoals > 20) {
      return NextResponse.json({
        status: "pending",
        message: "The match has not been confirmed as finished with a valid final score."
      }, { headers: { "Cache-Control": "private, max-age=120" } });
    }

    return NextResponse.json({
      status: "settled",
      homeGoals,
      awayGoals,
      result: homeGoals > awayGoals ? "home" : homeGoals < awayGoals ? "away" : "draw",
      source: "WorldCup26",
      verifiedAt: new Date().toISOString()
    }, { headers: { "Cache-Control": "private, max-age=300" } });
  } catch {
    return NextResponse.json({
      status: "unavailable",
      message: "The completed-results source could not be reached. This prediction remains ungraded."
    }, { headers: { "Cache-Control": "private, no-store" } });
  }
}
