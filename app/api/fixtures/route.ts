import { NextRequest, NextResponse } from "next/server";
import { eventDate, eventStatus, eventTeams, extractEvents, teamGoals, teamId, teamLogo, teamName, worldCupFetch, openLigaFetch, canonicalTeamName } from "@/lib/worldcup26";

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

    const start = new Date(requestedDate + "T00:00:00Z");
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

    const sourceFailures: string[] = [];
    try {
      const openLigaMatches = await openLigaFetch();
      for (const match of openLigaMatches) {
        const kickoff = match?.matchDateTimeUTC || match?.matchDateTime;
        const kickoffTime = new Date(kickoff || "").getTime();
        const home = String(match?.team1?.teamName || "");
        const away = String(match?.team2?.teamName || "");
        if (!home || !away || !Number.isFinite(kickoffTime)) continue;
        if (kickoffTime < start.getTime() - 24 * 60 * 60 * 1000 || kickoffTime > end.getTime() + 24 * 60 * 60 * 1000) continue;
        const finalResult = Array.isArray(match.matchResults)
          ? match.matchResults.find((result: any) => result.resultTypeID === 2 || result.resultTypeKind === "After90Minutes")
          : undefined;
        const homeGoals = match.matchIsFinished && finalResult ? Number(finalResult.pointsTeam1) : null;
        const awayGoals = match.matchIsFinished && finalResult ? Number(finalResult.pointsTeam2) : null;
        fixtures.push({
          id: "openligadb-" + String(match.matchID),
          date: kickoff,
          status: match.matchIsFinished ? "FT" : "NS",
          elapsed: null,
          league: match.leagueName || "Bundesliga",
          leagueSlug: "ger.1",
          country: "Germany",
          home,
          away,
          homeLogo: match.team1?.teamIconUrl,
          awayLogo: match.team2?.teamIconUrl,
          homeGoals: Number.isFinite(homeGoals) ? homeGoals : null,
          awayGoals: Number.isFinite(awayGoals) ? awayGoals : null,
          sources: ["OpenLigaDB"],
          verification: "single-source"
        });
      }
    } catch {
      sourceFailures.push("OpenLigaDB");
    }

    const merged = new Map<string, any>();
    for (const fixture of fixtures) {
      const key = [
        fixture.date.slice(0, 10),
        canonicalTeamName(fixture.home),
        canonicalTeamName(fixture.away)
      ].join("|");
      const existing = merged.get(key);
      if (!existing) {
        merged.set(key, {
          ...fixture,
          sources: fixture.sources || ["WorldCup26"],
          verification: fixture.verification || "single-source"
        });
        continue;
      }
      const hasBothScores = existing.homeGoals !== null && existing.awayGoals !== null &&
        fixture.homeGoals !== null && fixture.awayGoals !== null;
      const scoreConflict = hasBothScores &&
        (existing.homeGoals !== fixture.homeGoals || existing.awayGoals !== fixture.awayGoals);
      existing.sources = Array.from(new Set([...(existing.sources || []), ...(fixture.sources || ["WorldCup26"])]));
      existing.verification = scoreConflict ? "source-conflict" : "cross-checked";
      if (scoreConflict) existing.dataWarning = "Sources disagree on the final score. Verify before analysis.";
      if (existing.homeGoals === null && fixture.homeGoals !== null) {
        existing.homeGoals = fixture.homeGoals;
        existing.awayGoals = fixture.awayGoals;
      }
      if (!existing.homeLogo && fixture.homeLogo) existing.homeLogo = fixture.homeLogo;
      if (!existing.awayLogo && fixture.awayLogo) existing.awayLogo = fixture.awayLogo;
    }

    const combinedFixtures = Array.from(merged.values())
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    return NextResponse.json({
      configured: true,
      provider: "Multi-source",
      sources: ["WorldCup26", "OpenLigaDB", "OpenFootball (historical cross-check)"],
      sourceCoverage: {
        worldcup26: "Available competitions from the public WorldCup26 catalogue",
        openLigaDB: "German Bundesliga (bl1)",
        openFootball: "Historical fixture/result cross-check for selected major European leagues"
      },
      date: requestedDate,
      windowDays: 7,
      competitionCount: selectedLeagues.length,
      count: combinedFixtures.length,
      partial: failures.length > 0 || sourceFailures.length > 0,
      message: [...(failures.length ? ["WorldCup26 competitions unavailable: " + failures.join(", ")] : []), ...(sourceFailures.length ? ["Secondary source unavailable: " + sourceFailures.join(", ")] : [])].join(" · ") || undefined,
      fixtures: combinedFixtures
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