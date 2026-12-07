"use client";

import { useEffect, useMemo, useState } from "react";
import { Clock3, RefreshCw, ShieldAlert } from "lucide-react";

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
  selection: string; odds: number; probability: number; updatedAt: string | null;
};
type Slip = { picks: Pick[]; odds: number; probability: number; complete: boolean };

const TARGET_MIN = 10;
const TARGET_MAX = 15;
const SLIP_COUNT = 3;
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
function marketName(value: string) {
  return value.replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}
function buildSlips(events: Event[]): Slip[] {
  const candidates: Pick[] = [];
  for (const event of events) {
    if (!event.fresh || !event.commenceTime || new Date(event.commenceTime).getTime() <= Date.now()) continue;
    if (!event.home || !event.away) continue;
    for (const market of event.markets) {
      const outcomes = market.outcomes.filter(x => Number.isFinite(x.price) && x.price > 1);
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
          updatedAt: market.updatedAt || event.updatedAt
        });
      }
    }
  }

  candidates.sort((a, b) => b.probability - a.probability || a.odds - b.odds);
  const remaining = [...candidates];
  const slips: Slip[] = [];
  const usedAcrossSlips = new Set<string>();
  for (let index = 0; index < SLIP_COUNT; index++) {
    const picks: Pick[] = [];
    const usedEvents = new Set<string>();
    let combinedOdds = 1;
    while (combinedOdds < TARGET_MIN) {
      const nextIndex = remaining.findIndex(p => !usedEvents.has(p.eventId) && !usedAcrossSlips.has(p.eventId) && combinedOdds * p.odds <= TARGET_MAX);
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
      complete: combinedOdds >= TARGET_MIN && combinedOdds <= TARGET_MAX
    });
  }
  return slips;
}

export default function BetikaBoard() {
  const [sport, setSport] = useState("");
  const [feed, setFeed] = useState<Feed | null>(null);
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);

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
      .catch((error) => { if (active) setFeed({ configured: false, message: error instanceof Error ? error.message : "Could not load Betika prices." }); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [sport, refresh]);

  const events = useMemo(() => feed?.events || [], [feed]);
  const slips = useMemo(() => buildSlips(events), [events]);

  return <section className="betika-section">
    <div className="section-heading betika-heading">
      <div>
        <div className="eyebrow">BOOKMAKER FEED · KENYA</div>
        <h2>Betika sportsbook <span className="live-pill">BETIKA KE PRICES</span></h2>
        <p className="betika-subtitle">Fixtures and available market prices sourced from OddsRelay, not an official Betika API.</p>
      </div>
      <button className="betika-refresh" onClick={() => setRefresh(value => value + 1)} disabled={loading}>
        <RefreshCw size={14} className={loading ? "spin-icon" : ""}/> Refresh
      </button>
    </div>
    <div className="betika-filters">
      {sportFilters.map(item => <button key={item.value} className={sport === item.value ? "betika-filter active" : "betika-filter"} onClick={() => setSport(item.value)}>{item.label}</button>)}
    </div>
    {loading ? <div className="empty-state"><div className="loader"/><p>Loading Betika Kenya prices…</p></div> :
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
        <strong>{feed?.configured ? "No Betika prices available" : "Connect Betika odds"}</strong>
        <p>{feed?.message || "Add your OddsRelay API key to load the Betika Kenya sportsbook feed."}</p>
        {feed?.code ? <small>Provider code: {feed.code}</small> : null}
      </div>
    }

    <section className="slip-generator">
      <div className="section-heading">
        <div>
          <div className="eyebrow">BETWISE SLIP BUILDER</div>
          <h2>Three odds-target slips</h2>
          <p className="betika-subtitle">Target combined odds: 10.00–15.00 · Flexible selection count · Upcoming fixtures only</p>
        </div>
      </div>
      {!feed?.configured || !events.length ? <div className="betika-empty">
        <strong>Slips are on hold until verified odds are available</strong>
        <p>{feed?.message || "No current Betika market prices are available to build evidence-based slips."}</p>
      </div> : <div className="slip-grid">
        {slips.map((slip, index) => <article className="slip-card" key={index}>
          <div className="slip-card-head">
            <div><span className="betika-sport">SLIP {index + 1}</span><h3>{slip.complete ? "Target reached" : "Insufficient verified selections"}</h3></div>
            <strong className="slip-total">{slip.odds.toFixed(2)}x</strong>
          </div>
          {slip.picks.length ? <div className="slip-picks">
            {slip.picks.map((pick, pickIndex) => <div className="slip-pick" key={pick.id}>
              <div className="slip-pick-top"><strong>{pick.fixture}</strong><b>{pick.odds.toFixed(2)}</b></div>
              <div className="slip-pick-detail">{pick.sport} · {pick.market}: {pick.selection}</div>
              <div className="slip-pick-detail">Bookmaker-implied probability: {(pick.probability * 100).toFixed(1)}% · Odds updated: {time(pick.updatedAt)}</div>
            </div>)}
          </div> : <p className="slip-empty">No eligible upcoming markets with fresh prices.</p>}
          <div className="slip-summary">
            <span>{slip.picks.length} selections</span>
            <span>Indicative combined probability: {(slip.probability * 100).toFixed(2)}%</span>
          </div>
          <div className={slip.complete ? "slip-status complete" : "slip-status incomplete"}>
            {slip.complete ? "Within target odds range" : "PASS · Do not force this slip"}
          </div>
        </article>)}
      </div>}
      <p className="slip-caveat"><ShieldAlert size={15}/> Probabilities are bookmaker-implied and normalised within each market, not independent forecasts. Combined probability multiplies those estimates and assumes independence. Correlated outcomes, bookmaker margin and price movement can make the true chance different. These slips are analytical suggestions, not guarantees or instructions to stake.</p>
    </section>
    <div className="betika-disclaimer">
      <span>Data source: OddsRelay · Bookmaker: Betika Kenya</span>
      <span>Prices can change. Confirm every selection in the Betika app before placing a bet.</span>
    </div>
  </section>;
}
