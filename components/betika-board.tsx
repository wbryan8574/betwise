"use client";

import { useEffect, useMemo, useState } from "react";
import { Clock3, RefreshCw, ExternalLink } from "lucide-react";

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
    <div className="betika-disclaimer">
      <span>Data source: OddsRelay · Bookmaker: Betika Kenya</span>
      <span>Prices can change. Confirm every selection in the Betika app before placing a bet.</span>
    </div>
  </section>;
}
