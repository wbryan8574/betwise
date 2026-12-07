import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const BASE_URL = "https://api.oddsrelay.io/v2/odds/raw";
const SPORTS = "soccer,basketball,tennis,cricket,rugby_union,ice_hockey,american_football";

type RawOutcome = { name?: string; price?: number; back_price?: number };
type RawMarket = { key?: string; name?: string; last_update?: string; outcomes?: RawOutcome[] };
type RawBookmaker = { key?: string; title?: string; last_update?: string; markets?: RawMarket[] };
type RawEvent = {
  id?: string; event_id?: string; sport_key?: string; sport_title?: string;
  commence_time?: string; home_team?: string; away_team?: string;
  event_name?: string; status?: string; score?: unknown;
  bookmakers?: RawBookmaker[];
};

function isFresh(value?: string | null) {
  if (!value) return false;
  const age = Date.now() - new Date(value).getTime();
  return Number.isFinite(age) && age >= -60_000 && age <= 5 * 60_000;
}

export async function GET(request: NextRequest) {
  const apiKey = process.env.ODDSRELAY_API_KEY;
  if (!apiKey) {
    return NextResponse.json({
      configured: false,
      provider: "OddsRelay",
      bookmaker: "Betika Kenya",
      message: "Betika Kenya odds are not connected. Add ODDSRELAY_API_KEY in Vercel Environment Variables."
    }, { status: 503 });
  }

  const sport = request.nextUrl.searchParams.get("sport");
  const params = new URLSearchParams({ region: "ke", bookmakers: "betika_ke" });
  if (sport) params.set("sports", sport);
  else params.set("sports", SPORTS);

  try {
    const upstream = await fetch(`${BASE_URL}?${params.toString()}`, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: "application/json",
        "Accept-Encoding": "gzip"
      },
      cache: "no-store",
      signal: AbortSignal.timeout(12_000)
    });

    const payload = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      const code = payload?.error?.code;
      const message = code === "raw_not_in_scope" || code === "raw_not_enabled"
        ? "The OddsRelay key does not yet have raw-feed access. Ask OddsRelay to enable the raw Kenya feed for Betika."
        : code === "region_not_in_scope"
          ? "The OddsRelay key is not enabled for the Kenya region. Enable region ke in your OddsRelay account."
          : code === "invalid_api_key" || code === "missing_api_key" || code === "expired_api_key"
            ? "OddsRelay rejected the API key. Check ODDSRELAY_API_KEY in Vercel."
            : "OddsRelay could not return the Betika Kenya feed. Please try again shortly.";
      return NextResponse.json({
        configured: true,
        provider: "OddsRelay",
        bookmaker: "Betika Kenya",
        code: code || "provider_error",
        message
      }, { status: upstream.status === 403 || upstream.status === 503 ? 424 : upstream.status });
    }

    const rawEvents: RawEvent[] = Array.isArray(payload?.data)
      ? payload.data
      : Array.isArray(payload) ? payload : [];
    const events = rawEvents.flatMap((event) => {
      const book = (event.bookmakers || []).find((item) =>
        item.key === "betika_ke" || item.key === "betika"
      );
      if (!book) return [];
      const updatedAt = book.last_update || book.markets?.[0]?.last_update;
      const fresh = isFresh(updatedAt);
      const markets = (book.markets || []).map((market) => ({
        key: market.key || market.name || "market",
        updatedAt: market.last_update || updatedAt || null,
        outcomes: (market.outcomes || [])
          .filter((outcome) => {
            const price = outcome.price ?? outcome.back_price;
            return typeof price === "number" && Number.isFinite(price) && price > 1;
          })
          .map((outcome) => ({
            name: outcome.name || "Selection",
            price: outcome.price ?? outcome.back_price
          }))
      })).filter((market) => market.outcomes.length && isFresh(market.updatedAt));
      if (!markets.length) return [];
      return [{
        id: event.event_id || event.id || `${event.home_team || "event"}-${event.commence_time || ""}`,
        sport: event.sport_title || event.sport_key || "Sport",
        sportKey: event.sport_key || "",
        home: event.home_team || event.event_name || "Fixture",
        away: event.away_team || "",
        commenceTime: event.commence_time || null,
        status: event.status || "upcoming",
        score: event.score ?? null,
        bookmaker: "Betika Kenya",
        updatedAt: updatedAt || null,
        fresh: markets.length > 0,
        markets
      }];
    });

    return NextResponse.json({
      configured: true,
      provider: "OddsRelay",
      bookmaker: "Betika Kenya",
      region: "ke",
      generatedAt: payload?.meta?.processed_at || new Date().toISOString(),
      staleHidden: Boolean(payload?.meta?.stale_hidden),
      count: events.length,
      events,
      message: events.length
        ? "Betika Kenya prices from OddsRelay. Prices are refreshed by the provider and can change."
        : "No Betika Kenya prices were returned for the selected sports."
    }, {
      headers: { "Cache-Control": "private, no-store" }
    });
  } catch {
    return NextResponse.json({
      configured: true,
      provider: "OddsRelay",
      bookmaker: "Betika Kenya",
      message: "Could not reach OddsRelay. Please try again shortly."
    }, { status: 502 });
  }
}
