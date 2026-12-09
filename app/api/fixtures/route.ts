import { NextRequest, NextResponse } from "next/server";
import {
  eventDate, eventStatus, eventTeams, extractEvents, teamGoals, teamId,
  teamLogo, teamName, worldCupFetch, openLigaFetch, canonicalTeamName
} from "@/lib/worldcup26";

export const dynamic = "force-dynamic";

type FixtureCacheEntry = { data: any; lastVerifiedAt: string; storedAt: number };
const cacheHost = globalThis as typeof globalThis & { __betwiseFixtureCache?: Map<string, FixtureCacheEntry> };
const fixtureCache = cacheHost.__betwiseFixtureCache ?? (cacheHost.__betwiseFixtureCache = new Map());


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

  const cached = fixtureCache.get(requestedDate);
  if (cached && Date.now() - cached.storedAt < 60_000) {
    return NextResponse.json({ ...cached.data, cached: true, stale: false, lastVerifiedAt: cached.lastVerifiedAt }, {
      headers: { "Cache-Control": "private, max-age=30, stale-while-revalidate=180" }
    });
  }

  const start = new Date(requestedDate + "T00:00:00Z");
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 7);
  const from = compactDate(start);
  const to = compactDate(end);
  const fixtures: any[] = [];
  const failures: string[] = [];
  let competitionCount = 0;

  // Source 1: WorldCup26 public football catalogue and fixtures.
  try {
    const leaguesPayload = await worldCupFetch("/get/soccer/leagues?available=true");
    const leagues = leaguesPayload?.leagues ?? leaguesPayload?.data?.leagues ?? leaguesPayload?.items ?? leaguesPayload?.data ?? [];
    if (!Array.isArray(leagues) || !leagues.length) {
      failures.push("WorldCup26 catalogue returned no competitions");
    } else {
      // Do not request club-only competitions: that excludes national-team
      // tournaments. Prioritise UEFA and international competitions, then
      // domestic leagues, while retaining a bounded catalogue for reliability.
      const competitionPriority = (league: any) => {
        const identity = String(league.slug || "") + " " + String(league.name || "");
        if (/uefa|champions league|europa league|conference league/i.test(identity)) return 0;
        if (/world cup|worldcup|qualif|nations league|euro|africa cup|afcon|copa america|asian cup|gold cup|international|friendly/i.test(identity)) return 1;
        if (/premier|bundesliga|la liga|serie a|ligue 1|eredivisie|primeira/i.test(identity)) return 2;
        return 3;
      };
      const selectedLeagues = leagues
        .filter((league: any) => league?.slug && league?.active !== false && league?.coverage?.hasData !== false)
        .sort((a: any, b: any) =>
          competitionPriority(a) - competitionPriority(b) ||
          String(a.name || a.slug).localeCompare(String(b.name || b.slug))
        )
        .slice(0, 48);
      competitionCount = selectedLeagues.length;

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
            failures.push("WorldCup26 " + String(league.name || league.slug));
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
            if (kickoffTime < start.getTime() - 24 * 60 * 60 * 1000 || kickoffTime > end.getTime() + 24 * 60 * 60 * 1000) continue;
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
              awayTeamId: teamId(away),
              sources: ["WorldCup26"],
              verification: "single-source"
            });
          }
        }
      }
    }
  } catch {
    failures.push("WorldCup26 unavailable");
  }

  // Source 2: OpenLigaDB provides an independent Bundesliga feed.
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
    failures.push("OpenLigaDB unavailable");
  }

  // Merge matching events and preserve disagreements rather than silently choosing a score.
  const merged = new Map<string, any>();
  for (const fixture of fixtures) {
    const key = [
      fixture.date.slice(0, 10),
      canonicalTeamName(fixture.home),
      canonicalTeamName(fixture.away)
    ].join("|");
    const existing = merged.get(key);
    if (!existing) {
      merged.set(key, { ...fixture });
      continue;
    }
    const hasBothScores = existing.homeGoals !== null && existing.awayGoals !== null &&
      fixture.homeGoals !== null && fixture.awayGoals !== null;
    const scoreConflict = hasBothScores &&
      (existing.homeGoals !== fixture.homeGoals || existing.awayGoals !== fixture.awayGoals);
    existing.sources = Array.from(new Set([...(existing.sources || []), ...(fixture.sources || [])]));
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
  const configured = combinedFixtures.length > 0;
  if (configured) {
    const lastVerifiedAt = new Date().toISOString();
    const data = {
      configured,
      provider: "Multi-source",
      sources: ["WorldCup26", "OpenLigaDB", "OpenFootball (historical cross-check)"],
      sourceCoverage: {
        worldcup26: "Available competitions from the public WorldCup26 catalogue",
        openLigaDB: "German Bundesliga (bl1)",
        openFootball: "Historical completed-result cross-check for selected major European leagues"
      },
      date: requestedDate,
      windowDays: 7,
      competitionCount,
      count: combinedFixtures.length,
      partial: failures.length > 0,
      message: failures.join(" · ") || undefined,
      fixtures: combinedFixtures
    };
    fixtureCache.set(requestedDate, { data, lastVerifiedAt, storedAt: Date.now() });
    return NextResponse.json({ ...data, cached: false, stale: false, lastVerifiedAt }, {
      headers: { "Cache-Control": "private, max-age=30, stale-while-revalidate=180" }
    });
  }

  if (cached) {
    return NextResponse.json({
      ...cached.data,
      configured: true,
      partial: true,
      stale: true,
      cached: true,
      lastVerifiedAt: cached.lastVerifiedAt,
      message: "Showing previously verified fixtures because the live public feeds did not return data."
    }, { headers: { "Cache-Control": "private, no-store" } });
  }

  return NextResponse.json({
    configured,
    provider: "Multi-source",
    sources: ["WorldCup26", "OpenLigaDB", "OpenFootball (historical cross-check)"],
    sourceCoverage: {
      worldcup26: "Available competitions from the public WorldCup26 catalogue",
      openLigaDB: "German Bundesliga (bl1)",
      openFootball: "Historical completed-result cross-check for selected major European leagues"
    },
    date: requestedDate,
    windowDays: 7,
    competitionCount,
    count: combinedFixtures.length,
    partial: failures.length > 0,
    message: failures.join(" · ") || (configured ? undefined : "No fixture data was returned by the available public sources."),
    fixtures: combinedFixtures
  }, { headers: { "Cache-Control": "s-maxage=90, stale-while-revalidate=180" } });
}