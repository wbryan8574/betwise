import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// BetWise does not scrape Betika or call undocumented sportsbook endpoints.
// Betika's published terms restrict automated scraping/data mining and
// commercial reuse without a licence. Keep this endpoint fail-closed until
// Betika supplies an authorised direct API/feed for this application.
export async function GET(_request: NextRequest) {
  return NextResponse.json({
    configured: false,
    provider: "Betika Kenya",
    bookmaker: "Betika Kenya",
    status: "authorisation_required",
    count: 0,
    events: [],
    message: "Direct Betika odds are not connected. BetWise is waiting for an authorised Betika API or data-feed agreement. No odds are being scraped or estimated. Betting slips remain on hold."
  }, {
    status: 503,
    headers: { "Cache-Control": "private, no-store" }
  });
}
