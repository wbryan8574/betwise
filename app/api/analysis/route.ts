import { NextRequest, NextResponse } from "next/server";
import { analyseRecentGoals, type TeamGoalSample } from "@/lib/match-model";
import {
  eventDate, eventState, eventTeams, extractEvents, normalizeTeamName,
  teamGoals, teamName, worldCupFetch, openFootballFetch, openFootballSample,
  openLigaFetch, canonicalTeamName
} from "@/lib/worldcup26";

export const dynamic = "force-dynamic";

function compactDate(date: Date) {
  return date.toISOString().slice(0, 10).replace(/-/g, "");
}

type DatedSample = { date: number; sample: TeamGoalSample; source: string };

function isValidScore(value: number) {
  return Number.isInteger(value) && value >= 0 && value <= 20;
}

function isRecentCompletedMatch(timestamp: number, fromDate: Date) {
  return Number.isFinite(timestamp) && timestamp >= fromDate.getTime() && timestamp <= Date.now();
}

async function recentTeamResults(leagueSlug: string, requestedTeam: string): Promise<{
  samples: TeamGoalSample[];
  sources: string[];
  sourceEvidence: {
    fetchedRecords: Record<string, number>;
    usableUniqueMatches: number;
    corroboratedRecords: number;
    conflictingRecords: number;
    latestMatchDate: string | null;
  };
}> {
  const today = new Date();
  const fromDate = new Date(today);
  fromDate.setUTCDate(fromDate.getUTCDate() - 365);
  const from = compactDate(fromDate);
  const to = compactDate(today);
  const wanted = normalizeTeamName(requestedTeam);
  const canonicalWanted = canonicalTeamName(requestedTeam);
  const samples: DatedSample[] = [];
  const sources = new Set<string>();

  try {
    for (let page = 1; page <= 3 && samples.length < 10; page++) {
      const payload = await worldCupFetch(
        "/get/soccer/" + encodeURIComponent(leagueSlug) +
        "/fixtures?status=finished&from=" + from + "&to=" + to + "&page=" + page + "&limit=200"
      );
      const events = extractEvents(payload);
      if (!events.length) break;

      for (const event of events) {
        if (eventState(event) !== "post") continue;
        const { home, away } = eventTeams(event);
        const homeName = teamName(home);
        const awayName = teamName(away);
        const homeMatch = normalizeTeamName(homeName) === wanted;
        const awayMatch = normalizeTeamName(awayName) === wanted;
        if (!homeMatch && !awayMatch) continue;
        const homeGoals = teamGoals(home);
        const awayGoals = teamGoals(away);
        if (homeGoals === null || awayGoals === null || !isValidScore(homeGoals) || !isValidScore(awayGoals)) continue;
        const timestamp = new Date(eventDate(event)).getTime();
        if (!isRecentCompletedMatch(timestamp, fromDate)) continue;
        samples.push({
          date: timestamp,
          source: "WorldCup26",
          sample: homeMatch
            ? { goalsFor: homeGoals, goalsAgainst: awayGoals, venue: "home", date: timestamp }
            : { goalsFor: awayGoals, goalsAgainst: homeGoals, venue: "away", date: timestamp }
        });
        sources.add("WorldCup26");
      }
      if (events.length < 200) break;
    }
  } catch {
    // Continue with independent public sources when WorldCup26 is unavailable.
  }

  try {
    const matches = await openFootballFetch(leagueSlug);
    const secondary = openFootballSample(matches, requestedTeam);
    if (secondary.length) {
      for (const item of secondary) {
        if (!isRecentCompletedMatch(item.date, fromDate) || !isValidScore(item.goalsFor) || !isValidScore(item.goalsAgainst)) continue;
        samples.push({
          date: item.date,
          source: "OpenFootball",
          sample: { goalsFor: item.goalsFor, goalsAgainst: item.goalsAgainst, venue: item.venue || "unknown", date: item.date }
        });
      }
      sources.add("OpenFootball");
    }
  } catch {
    // The open dataset is an independent fallback, not a required dependency.
  }

  if (/^(ger|de|germany|bundes)/i.test(leagueSlug)) {
    try {
      const matches = await openLigaFetch();
      for (const match of matches) {
        if (!match?.matchIsFinished) continue;
        const homeName = String(match?.team1?.teamName || "");
        const awayName = String(match?.team2?.teamName || "");
        const isHome = canonicalTeamName(homeName) === canonicalWanted;
        const isAway = canonicalTeamName(awayName) === canonicalWanted;
        if (!isHome && !isAway) continue;
        const result = Array.isArray(match.matchResults)
          ? match.matchResults.find((item: any) => item.resultTypeID === 2 || item.resultTypeKind === "After90Minutes")
          : undefined;
        if (!result) continue;
        const homeGoals = Number(result.pointsTeam1);
        const awayGoals = Number(result.pointsTeam2);
        const timestamp = new Date(match.matchDateTimeUTC || match.matchDateTime || "").getTime();
        if (!isRecentCompletedMatch(timestamp, fromDate) || !isValidScore(homeGoals) || !isValidScore(awayGoals)) continue;
        samples.push({
          date: timestamp,
          source: "OpenLigaDB",
          sample: isHome
            ? { goalsFor: homeGoals, goalsAgainst: awayGoals, venue: "home", date: timestamp }
            : { goalsFor: awayGoals, goalsAgainst: homeGoals, venue: "away", date: timestamp }
        });
        sources.add("OpenLigaDB");
      }
    } catch {
      // Keep results from the other sources.
    }
  }

  // One team cannot play two league matches on the same date. If sources
  // disagree on that date's score, exclude the record instead of double-counting it.
  const sourceCounts = new Map<string, number>();
  for (const item of samples) sourceCounts.set(item.source, (sourceCounts.get(item.source) || 0) + 1);
  const byDate = new Map<string, DatedSample | null>();
  let conflictingRecords = 0;
  let corroboratedRecords = 0;
  for (const item of samples) {
    const key = new Date(item.date).toISOString().slice(0, 10);
    const existing = byDate.get(key);
    if (existing === undefined) byDate.set(key, item);
    else if (existing === null) continue;
    else if (existing.sample.goalsFor !== item.sample.goalsFor ||
             existing.sample.goalsAgainst !== item.sample.goalsAgainst) {
      byDate.set(key, null);
      conflictingRecords++;
    } else if (existing.source !== item.source) {
      corroboratedRecords++;
    }
  }
  const uniqueUsable = Array.from(byDate.values())
    .filter((item): item is DatedSample => item !== null)
    .sort((a, b) => b.date - a.date);
  const recent = uniqueUsable.slice(0, 10).map(item => item.sample);
  return {
    samples: recent,
    sources: Array.from(sources),
    sourceEvidence: {
      fetchedRecords: Object.fromEntries(sourceCounts),
      usableUniqueMatches: uniqueUsable.length,
      corroboratedRecords,
      conflictingRecords,
      latestMatchDate: recent.length ? new Date(Math.max(...recent.map(item => item.date || 0))).toISOString() : null
    }
  };
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const leagueSlug = params.get("leagueSlug") || "";
  const homeTeam = params.get("homeTeam") || "";
  const awayTeam = params.get("awayTeam") || "";

  if (!/^[a-z0-9.-]{2,40}$/i.test(leagueSlug) || !homeTeam.trim() || !awayTeam.trim() ||
      normalizeTeamName(homeTeam) === normalizeTeamName(awayTeam)) {
    return NextResponse.json({ message: "A valid competition and two distinct team names are required." }, { status: 400 });
  }

  const [homeResult, awayResult] = await Promise.all([
    recentTeamResults(leagueSlug, homeTeam),
    recentTeamResults(leagueSlug, awayTeam)
  ]);
  const home = homeResult.samples;
  const away = awayResult.samples;

  if (home.length < 3 || away.length < 3) {
    return NextResponse.json({
      message: "Insufficient verified history across the available public sources. Completed matches found: " +
        homeTeam + " (" + home.length + "), " + awayTeam + " (" + away.length + "). At least three per team are required.",
      sourcesChecked: ["WorldCup26", "OpenFootball", ...(/^(ger|de|germany|bundes)/i.test(leagueSlug) ? ["OpenLigaDB"] : [])],
      sourceEvidence: { home: homeResult.sourceEvidence, away: awayResult.sourceEvidence }
    }, { status: 422 });
  }

  return NextResponse.json({
    analysis: analyseRecentGoals(home, away),
    generatedAt: new Date().toISOString(),
    sources: Array.from(new Set([...homeResult.sources, ...awayResult.sources])),
    sourceEvidence: { home: homeResult.sourceEvidence, away: awayResult.sourceEvidence },
    sourcePolicy: "Independent completed-result feeds are merged; duplicate date-and-score records are counted once.",
    competition: leagueSlug,
    teams: { home: homeTeam, away: awayTeam }
  }, { headers: { "Cache-Control": "private, max-age=300" } });
}