import { NextRequest, NextResponse } from "next/server";
import { eventDate, eventStatus, eventTeams, extractEvents, teamGoals, teamId, teamLogo, teamName, worldCupFetch } from "@/lib/worldcup26";

export const dynamic = "force-dynamic";

function dateInNairobi(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Nairobi", year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(date);
  return parts.find(part => part.type === "year")?.value + "-" +
    parts.find(part => part.type === "month")?.value + "-" +
    parts.find(part => part.type === "day")?.value;
}

function compactDate(date: Date) {
  return date.toISOString().slice(0, 10).replace(/-/g, "");
}

export async function GET(request: NextRequest) {
  const requestedDate = request.nextUrl.searchParams.get("date") || dateInNairobi();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(requestedDate)) {
    return NextResponse.json({ configured: false, message: "Date must use YYYY-MM-DD format.", fixtures: [] }, { status: 400 });
  }

  try {
    const leaguesPayload = await worldCupFetch("/get/soccer/leagues?kind=club&available=true");
    const leagues = leaguesPayload?.leagues ?? leaguesPayload?.data?.leagues ?? leaguesPayload?.items ?? leaguesPayload?.data ?? [];
    if (!Array.isArray(leagues) || !leagues.length) {
      return NextResponse.json({
        configured: false,
        provider: "WorldCup26",
        message: "The keyless football source is reachable, but it has no competitions with stored data at the moment.",
        fixtures: []
      });
    }

    const start = new Date(requestedDate + "T00:00:00+03:00");
    const end = new Date(start);
    end.setDate(end.getDate() + 7);
    const from = compactDate(start);
    const to = compactDate(end);
    const selectedLeagues = leagues
      .filter((league: any) => league?.slug && league?.active !== false && league?.coverage?.hasData !== false)
      .sort((a: any, b: any) => {
        const priority = (league: any) => league.country === "England" ? 0 : league.country === "Spain" ? 1 : 2;
        return priority(a) - priority(b);
      })
      .slice(0, 16);

    const fixtures: any[] = [];
    const failures: string[] = [];
    for (let index = 0; index < selectedLeagues.length; index += 4) {
      const batch = selectedLeagues.slice(index, index + 4);
      const results = await Promise.all(batch.map(async (league: any) => {
        try {
          const payload = await worldCupFetch(
            "/get/soccer/" + encodeURIComponent(league.slug) +
            "/fixtures?status=all&from=" + from + "&to=" + to + "&limit=200"
          );
          return { league, events: extractEvents(payload) };
        } catch {
          failures.push(String(league.name || league.slug));
          return { league, events: [] };
        }
      }));

      for (const result of results) {
        for (const event of result.events) {
          const { home, away } = eventTeams(event);
          const homeName = teamName(home);
          const awayName = teamName(away);
          const kickoff = eventDate(event);
          if (!homeName || !awayName || !kickoff) continue;
          const kickoffTime = new Date(kickoff).getTime();
          if (!Number.isFinite(kickoffTime)) continue;
          const windowStart = start.getTime() - 24 * 60 * 60 * 1000;
          const windowEnd = end.getTime() + 24 * 60 * 60 * 1000;
          if (kickoffTime < windowStart || kickoffTime > windowEnd) continue;
          fixtures.push({
            id: String(event.id ?? event.uid ?? result.league.slug + "-" + kickoff + "-" + homeName + "-" + awayName),
            date: kickoff,
            status: eventStatus(event),
            elapsed: event?.status?.displayClock ? Number.parseInt(event.status.displayClock, 10) || null : null,
            league: result.league.name || result.league.abbreviation || result.league.slug,
            leagueSlug: result.league.slug,
            country: result.league.country || "Unknown",
            home: homeName,
            away: awayName,
            homeLogo: teamLogo(home),
            awayLogo: teamLogo(away),
            homeGoals: teamGoals(home),
            awayGoals: teamGoals(away),
            homeTeamId: teamId(home),
            awayTeamId: teamId(away)
          });
        }
      }
    }

    fixtures.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    return NextResponse.json({
      configured: true,
      provider: "WorldCup26",
      sourceUrl: "https://worldcup26.ir/football-api",
      date: requestedDate,
      windowDays: 7,
      competitionCount: selectedLeagues.length,
      count: fixtures.length,
      partial: failures.length > 0,
      message: failures.length ? "Some competitions could not be retrieved: " + failures.join(", ") : undefined,
      fixtures
    }, { headers: { "Cache-Control": "s-maxage=90, stale-while-revalidate=180" } });
  } catch (error) {
    return NextResponse.json({
      configured: false,
      provider: "WorldCup26",
      message: error instanceof Error ? error.message : "The keyless football data source is temporarily unavailable.",
      fixtures: []
    }, { status: 502 });
  }
}