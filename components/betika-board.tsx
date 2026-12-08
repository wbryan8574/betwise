"use client";

import { useEffect, useMemo, useState } from "react";
import { Clock3, RefreshCw, ShieldAlert, Save } from "lucide-react";

type Market = { key: string; updatedAt: string | null; outcomes: { name: string; price: number }[] };
type Event = {
  id: string; sport: string; sportKey: string; home: string; away: string;
  commenceTime: string | null; status: string; score: unknown; updatedAt: string | null;
  fresh: boolean; markets: Market[];
};
type Feed = {
  configured: boolean; count?: number; events?: Event[]; message?: string;
  generatedAt?: string; code?: string;
};
type Pick = {
  id: string; eventId: string; fixture: string; sport: string; market: string;
  selection: string; odds: number; probability: number; modelProbability: number | null; edge: number | null; updatedAt: string | null;
};
type Slip = { picks: Pick[]; odds: number; probability: number; complete: boolean };

const SLIP_SIZES = [5, 7, 10] as const;
const SLIP_NAMES = ["Safe Core", "Balanced", "Jackpot"] as const;
const SLIP_COUNT = SLIP_SIZES.length;
const REQUIRED_DISTINCT_FIXTURES = SLIP_SIZES.reduce((total, size) => total + size, 0);
const SUPPORTED_MARKETS = new Set(["h2h", "regular_time_h2h", "btts", "draw_no_bet", "half_time", "half_time_full_time"]);
const LEAGUE_SLUGS: Record<string, string> = {
  // Domestic leagues
  soccer_epl: "eng.1",
  soccer_germany_bundesliga: "ger.1",
  soccer_spain_la_liga: "esp.1",
  soccer_italy_serie_a: "ita.1",
  soccer_france_ligue_one: "fra.1",
  soccer_netherlands_eredivisie: "ned.1",
  soccer_portugal_primeira_liga: "por.1",
  // UEFA club competitions
  soccer_uefa_champs_league: "uefa.champions",
  soccer_uefa_europa_league: "uefa.europa",
  soccer_uefa_europa_conference_league: "uefa.europa.conf",
  // National-team and international competitions
  soccer_fifa_world_cup: "fifa.world",
  soccer_fifa_world_cup_qualifiers: "fifa.worldq",
  soccer_fifa_world_cup_qualifiers_europe: "fifa.worldq.uefa",
  soccer_uefa_nations_league: "uefa.nations",
  soccer_uefa_european_championship: "uefa.euro",
  soccer_international_friendly: "fifa.friendly",
  soccer_copa_america: "conmebol.america",
  soccer_africa_cup_of_nations: "caf.nations",
  soccer_afc_asian_cup: "afc.asian.cup",
  soccer_concacaf_gold_cup: "concacaf.gold"
};
const sportFilters = [
  { label: "All", value: "" }, { label: "Football", value: "soccer" },
  { label: "Basketball", value: "basketball" }, { label: "Tennis", value: "tennis" },
  { label: "Cricket", value: "cricket" }, { label: "Rugby", value: "rugby_union" },
  { label: "Hockey", value: "ice_hockey" }, { label: "American football", value: "american_football" }
];

function time(value?: string | null) {
  if (!value) return "Time not supplied";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Time not supplied";
  return new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Nairobi" }).format(date);
}
function hasFreshPriceTimestamp(value?: string | null) {
  if (!value) return false;
  const timestamp = new Date(value).getTime();
  const age = Date.now() - timestamp;
  return Number.isFinite(timestamp) && age >= -60_000 && age <= 5 * 60_000;
}
function hasFreshSupportedMarket(event: Event) {
  return event.fresh && event.markets.some(market =>
    SUPPORTED_MARKETS.has(market.key) &&
    hasFreshPriceTimestamp(market.updatedAt || event.updatedAt) &&
    market.outcomes.filter(outcome => Number.isFinite(outcome.price) && outcome.price > 1).length >= 2
  );
}
function marketName(value: string) {
  return value.replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}
function modelProbabilityFor(event: Event, marketKey: string, selection: string, models: Record<string, any>) {
  const model = models[event.id];
  // Do not advertise an estimated edge when the model evidence is limited.
  if (!model || model.confidence !== "Moderate") return null;
  const p = model.probabilities;
  if (!p) return null;
  const label = selection.trim().toLowerCase();
  if (marketKey === "h2h" || marketKey === "regular_time_h2h") {
    if (label === "draw" || label === "tie" || label === "x") return p.draw;
    if (label === event.home.toLowerCase() || label === "home" || label === "1") return p.homeWin;
    if (label === event.away.toLowerCase() || label === "away" || label === "2") return p.awayWin;
  }
  if (marketKey === "double_chance") {
    if (label === "1x" || label.includes("home or draw")) return p.homeOrDraw;
    if (label === "x2" || label.includes("draw or away")) return p.awayOrDraw;
    if (label === "12" || label.includes("home or away")) return p.homeWin + p.awayWin;
  }
  if (marketKey === "draw_no_bet") {
    const decisive = p.homeWin + p.awayWin;
    if (!decisive) return null;
    if (label === event.home.toLowerCase() || label === "home" || label === "1") return p.homeWin / decisive;
    if (label === event.away.toLowerCase() || label === "away" || label === "2") return p.awayWin / decisive;
  }
  return null;
}

function buildSlips(events: Event[], models: Record<string, any>): Slip[] {
  const candidates: Pick[] = [];
  for (const event of events) {
    if (!event.fresh || !event.commenceTime || new Date(event.commenceTime).getTime() <= Date.now()) continue;
    if (!event.home || !event.away) continue;
    for (const market of event.markets) {
      // Only compare markets whose outcomes form a mutually exclusive result set.
      // Alternative totals and double-chance selections overlap, so normalising them
      // together would produce misleading implied probabilities.
      if (!SUPPORTED_MARKETS.has(market.key) || !hasFreshPriceTimestamp(market.updatedAt || event.updatedAt)) continue;
      const outcomes = market.outcomes.filter(x => Number.isFinite(x.price) && x.price > 1);
      if (outcomes.length < 2) continue;
      const impliedTotal = outcomes.reduce((sum, x) => sum + 1 / x.price, 0);
      if (!impliedTotal) continue;
      for (const outcome of outcomes) {
        const probability = (1 / outcome.price) / impliedTotal;
        candidates.push({
          id: event.id + "|" + market.key + "|" + outcome.name,
          eventId: event.id,
          fixture: event.home + " vs " + event.away,
          sport: event.sport,
          market: marketName(market.key),
          selection: outcome.name,
          odds: outcome.price,
          probability,
          modelProbability: modelProbabilityFor(event, market.key, outcome.name, models),
          edge: modelProbabilityFor(event, market.key, outcome.name, models) === null ? null : modelProbabilityFor(event, market.key, outcome.name, models)! - probability,
          updatedAt: market.updatedAt || event.updatedAt
        });
      }
    }
  }

  candidates.sort((a, b) => {
    const aPositiveEdge = a.edge !== null && a.edge > 0 ? a.edge : -1;
    const bPositiveEdge = b.edge !== null && b.edge > 0 ? b.edge : -1;
    return bPositiveEdge - aPositiveEdge || b.probability - a.probability || a.odds - b.odds;
  });
  const remaining = [...candidates];
  const slips: Slip[] = [];
  const usedAcrossSlips = new Set<string>();
  for (let index = 0; index < SLIP_COUNT; index++) {
    const picksPerSlip = SLIP_SIZES[index];
    const picks: Pick[] = [];
    const usedEvents = new Set<string>();
    let combinedOdds = 1;
    while (picks.length < picksPerSlip) {
      const nextIndex = remaining.findIndex(p => !usedEvents.has(p.eventId) && !usedAcrossSlips.has(p.eventId));
      if (nextIndex < 0) break;
      const [pick] = remaining.splice(nextIndex, 1);
      picks.push(pick);
      usedEvents.add(pick.eventId);
      usedAcrossSlips.add(pick.eventId);
      combinedOdds *= pick.odds;
    }
    slips.push({
      picks,
      odds: combinedOdds,
      probability: picks.reduce((value, pick) => value * pick.probability, 1),
      complete: picks.length === picksPerSlip
    });
  }
  return slips;
}

export default function BetikaBoard({ view = "all" }: { view?: "all" | "selections" }) {
  const [sport, setSport] = useState("");
  const [feed, setFeed] = useState<Feed | null>(null);
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [models, setModels] = useState<Record<string, any>>({});
  const [saveMessage, setSaveMessage] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    const query = sport ? `?sport=${encodeURIComponent(sport)}` : "";
    fetch("/api/betika" + query, { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok && !data.message) throw new Error("Betika odds feed is unavailable.");
        return data;
      })
      .then((data) => { if (active) setFeed(data); })
      .catch((error) => { if (active) setFeed({ configured: false, message: error instanceof Error ? error.message : "Could not check the direct Betika connection." }); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [sport, refresh]);

  const events = useMemo(() => feed?.events || [], [feed]);
  useEffect(() => {
    let active = true;
    const eligible = events.filter(event => event.sportKey.startsWith("soccer_") && LEAGUE_SLUGS[event.sportKey] && event.commenceTime && new Date(event.commenceTime).getTime() > Date.now()).slice(0, 10);
    Promise.all(eligible.map(async event => {
      const query = new URLSearchParams({ leagueSlug: LEAGUE_SLUGS[event.sportKey], homeTeam: event.home, awayTeam: event.away });
      try {
        const response = await fetch("/api/analysis?" + query.toString(), { cache: "no-store" });
        if (!response.ok) return null;
        const payload = await response.json();
        return payload.analysis ? [event.id, payload.analysis] as const : null;
      } catch { return null; }
    })).then(results => {
      if (active) setModels(Object.fromEntries(results.filter((item): item is NonNullable<typeof item> => item !== null)));
    });
    return () => { active = false; };
  }, [events]);

  const eligibleFixtureCount = useMemo(() => events.filter(event =>
    Boolean(event.commenceTime) &&
    new Date(event.commenceTime as string).getTime() > Date.now() &&
    hasFreshSupportedMarket(event)
  ).length, [events]);
  const slips = useMemo(() => buildSlips(events, models), [events, models]);
  const completeSlipSet = slips.length === SLIP_COUNT && slips.every(slip => slip.complete) &&
    slips.reduce((total, slip) => total + slip.picks.length, 0) === REQUIRED_DISTINCT_FIXTURES;
  const canSaveSlips = Boolean(feed?.configured) && completeSlipSet;

  function saveSlipsToHistory() {
    if (!feed?.configured || !completeSlipSet) {
      setSaveMessage("Saving is locked until all 22 distinct selections have verified, fresh Betika prices.");
      return;
    }
    const capturedAt = new Date().toISOString();
    const saved = slips.map((slip, index) => ({
      id: capturedAt + "-" + SLIP_SIZES[index] + "-" + index,
      name: SLIP_NAMES[index] + " · " + SLIP_SIZES[index] + " picks",
      picksPerSlip: SLIP_SIZES[index],
      capturedAt,
      picks: slip.picks.map(pick => ({ ...pick, result: "pending" as const }))
    }));
    if (!saved.length) {
      setSaveMessage("No selections are available to save yet.");
      return;
    }
    try {
      const existing = JSON.parse(window.localStorage.getItem("betwise-selection-history") || "[]");
      const history = Array.isArray(existing) ? existing : [];
      window.localStorage.setItem("betwise-selection-history", JSON.stringify([...saved, ...history].slice(0, 100)));
      setSaveMessage(saved.length + " slip snapshots saved to Performance history.");
    } catch {
      setSaveMessage("Could not save history in this browser. Check available storage.");
    }
  }

  return <section className="betika-section">
    {view === "all" && <>
    <div className="section-heading betika-heading">
      <div>
        <div className="eyebrow">BOOKMAKER FEED · KENYA</div>
        <h2>Betika sportsbook <span className="live-pill">BETIKA KE PRICES</span></h2>
        <p className="betika-subtitle">Direct Betika odds are pending an authorised API or data-feed connection. BetWise does not scrape the sportsbook.</p>
      </div>
      <button className="betika-refresh" onClick={() => setRefresh(value => value + 1)} disabled={loading}>
        <RefreshCw size={14} className={loading ? "spin-icon" : ""}/> Refresh
      </button>
    </div>
    <div className="betika-filters">
      {sportFilters.map(item => <button key={item.value} className={sport === item.value ? "betika-filter active" : "betika-filter"} onClick={() => setSport(item.value)}>{item.label}</button>)}
    </div>
    {loading ? <div className="empty-state"><div className="loader"/><p>Checking the authorised Betika connection…</p></div> :
      events.length ? <div className="betika-events">
        {events.map(event => <article className="betika-event" key={event.id}>
          <div className="betika-event-top">
            <span className="betika-sport">{event.sport}</span>
            <span className="betika-time"><Clock3 size={12}/> {time(event.commenceTime)}</span>
          </div>
          <div className="betika-teams">{event.home}{event.away ? <><span> vs </span>{event.away}</> : null}</div>
          {event.score !== null && event.score !== undefined ? <div className="betika-score">Score: {typeof event.score === "string" ? event.score : JSON.stringify(event.score)}</div> : null}
          <div className="betika-markets">
            {event.markets.map(market => <div className="betika-market" key={market.key}>
              <div className="betika-market-title">{marketName(market.key)}</div>
              <div className="betika-outcomes">
                {market.outcomes.map((outcome, index) => <div className="betika-outcome" key={outcome.name + index}>
                  <span>{outcome.name}</span><strong>{outcome.price.toFixed(2)}</strong>
                </div>)}
              </div>
            </div>)}
          </div>
          <div className="betika-event-foot">
            <span className={event.fresh ? "fresh-dot" : "stale-dot"}/>
            {event.fresh ? "Price update within 5 minutes" : "Price timestamp missing or older than 5 minutes"}
            {event.updatedAt ? <span> · Updated {time(event.updatedAt)}</span> : null}
          </div>
        </article>)}
      </div> : <div className="betika-empty">
        <strong>{feed?.configured ? "No Betika prices available" : "Direct Betika feed pending authorisation"}</strong>
        <p>{feed?.message || "BetWise is waiting for Betika to authorise a direct odds feed. Slips remain disabled until verified prices are available."}</p>
        {feed?.code ? <small>Provider code: {feed.code}</small> : null}
      </div>
    }

    </>}
    <section className="slip-generator">
      <div className="section-heading">
        <div>
          <div className="eyebrow">BETWISE SLIP BUILDER</div>
          <h2>{view === "selections" ? "Your three selection slips" : "Generated selections"}</h2>
          <p className="betika-subtitle">Three separate slips. Each fixture can appear only once across the full set.</p>
          <div className="betika-filters" aria-label="Slip sizes">
            {SLIP_SIZES.map((size, index) => <span key={size} className="betika-filter active">{size}-Pick {SLIP_NAMES[index]}</span>)}
          </div>
          <div className="save-slip-row"><button className="betika-refresh" onClick={saveSlipsToHistory} disabled={!canSaveSlips}><Save size={14}/> Save complete slips to history</button>{saveMessage && <span className="feed-note" role="status">{saveMessage}</span>}</div>
          <p className="betika-subtitle">{eligibleFixtureCount} eligible upcoming fixtures. {Object.keys(models).length} fixtures have a supported model estimate. Three complete slips require {SLIP_SIZES.reduce((total, size) => total + size, 0)} distinct fixtures.</p>
        </div>
      </div>
      {!feed?.configured || !events.length ? <div className="betika-empty">
        <strong>Slips are on hold until verified odds are available</strong>
        <p>{feed?.message || "No current Betika market prices are available to build evidence-based slips."}</p>
      </div> : <div className="slip-grid">
        {slips.map((slip, index) => <article className="slip-card" key={index}>
          <div className="slip-card-head">
            <div><span className="betika-sport">SELECTIONS {index + 1}</span><h3>{slip.complete ? SLIP_SIZES[index] + " selections assembled" : "Insufficient verified selections"}</h3></div>
            
          </div>
          {slip.picks.length ? <div className="slip-picks">
            {slip.picks.map((pick, pickIndex) => <div className="slip-pick" key={pick.id}>
              <div className="slip-pick-top"><strong>{pick.fixture}</strong></div>
              <div className="slip-pick-detail">{pick.sport} · {pick.market}</div>
              <div className="slip-pick-detail">Selection: <strong>{pick.selection}</strong></div>
              <div className="slip-pick-detail">Market data checked: {time(pick.updatedAt)}</div>
              {pick.edge !== null ? <div className="slip-pick-detail">Model edge: <strong>{pick.edge >= 0 ? "+" : ""}{(pick.edge * 100).toFixed(1)} percentage points</strong></div> : <div className="slip-pick-detail">Model edge: Not available for this market or competition</div>}
            </div>)}
          </div> : <p className="slip-empty">No eligible upcoming markets with fresh prices.</p>}
          <div className="slip-summary">
            <span>{slip.picks.length} selections</span>
          </div>
          <div className={slip.complete ? "slip-status complete" : "slip-status incomplete"}>
            {slip.complete ? SLIP_SIZES[index] + "-selection slip ready for review" : "PASS · Fewer than " + SLIP_SIZES[index] + " verified selections"}
          </div>
        </article>)}
      </div>}
      <p className="slip-caveat"><ShieldAlert size={15}/> A slip set is complete only when all 22 selections have fresh, timestamped prices and no fixture is repeated across slips. Model edges are estimates, not guarantees. Confirm every fixture and price in Betika before placing a bet.</p>
    </section>
    {view === "all" && <div className="betika-disclaimer">
      <span>Data source: Direct Betika feed · Bookmaker: Betika Kenya</span>
      <span>Prices can change. Confirm every selection in the Betika app before placing a bet.</span>
    </div>}
  </section>;
}
