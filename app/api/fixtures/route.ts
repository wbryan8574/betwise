import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const apiKey = process.env.APISPORTS_KEY;
  const date = request.nextUrl.searchParams.get("date") || new Date().toISOString().slice(0, 10);
  const timezone = request.nextUrl.searchParams.get("timezone") || "Africa/Nairobi";

  if (!apiKey) {
    return NextResponse.json({
      configured: false,
      message: "Sports data is not connected yet. Add APISPORTS_KEY in Vercel project environment variables.",
      fixtures: []
    }, { status: 200 });
  }

  try {
    const upstream = await fetch(
      `https://v3.football.api-sports.io/fixtures?date=${encodeURIComponent(date)}&timezone=${encodeURIComponent(timezone)}`,
      {
        headers: { "x-apisports-key": apiKey },
        next: { revalidate: 120 }
      }
    );

    const payload = await upstream.json();
    if (!upstream.ok || payload.errors && Object.keys(payload.errors).length) {
      return NextResponse.json({
        configured: true,
        message: "The sports data provider returned an error.",
        providerErrors: payload.errors ?? [],
        fixtures: []
      }, { status: 502 });
    }

    const fixtures = (payload.response ?? []).map((item: any) => ({
      id: item.fixture?.id,
      homeTeamId: item.teams?.home?.id,
      awayTeamId: item.teams?.away?.id,
      leagueId: item.league?.id,
      season: item.league?.season,
      date: item.fixture?.date,
      status: item.fixture?.status?.short,
      elapsed: item.fixture?.status?.elapsed,
      league: item.league?.name,
      country: item.league?.country,
      home: item.teams?.home?.name,
      away: item.teams?.away?.name,
      homeLogo: item.teams?.home?.logo,
      awayLogo: item.teams?.away?.logo,
      homeGoals: item.goals?.home,
      awayGoals: item.goals?.away,
      venue: item.fixture?.venue?.name
    }));

    return NextResponse.json({
      configured: true,
      provider: "API-Sports",
      date,
      timezone,
      count: fixtures.length,
      fixtures
    }, {
      headers: { "Cache-Control": "s-maxage=120, stale-while-revalidate=300" }
    });
  } catch {
    return NextResponse.json({
      configured: true,
      message: "Could not reach the sports data provider. Please try again shortly.",
      fixtures: []
    }, { status: 502 });
  }
}