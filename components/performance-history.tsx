"use client";

import { useEffect, useMemo, useState } from "react";
import { Activity, CircleDashed, Gauge, History, Trophy } from "lucide-react";

type PickRecord = {
  id: string;
  eventId: string;
  fixture: string;
  sport: string;
  market: string;
  selection: string;
  odds: number;
  probability: number;
  modelProbability: number | null;
  edge: number | null;
  updatedAt: string | null;
  result: "pending" | "won" | "lost" | "void";
  finalScore?: string;
};
type SavedSlip = {
  id: string;
  name: string;
  picksPerSlip: number;
  capturedAt: string;
  picks: PickRecord[];
};
const STORAGE_KEY = "betwise-selection-history";

function readHistory(): SavedSlip[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch { return []; }
}
function saveHistory(items: SavedSlip[]) {
  try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items)); } catch { /* Browser storage may be unavailable. */ }
}
function dateLabel(value: string) {
  return new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Nairobi" }).format(new Date(value));
}
function slipResult(picks: PickRecord[]) {
  if (picks.some(pick => pick.result === "lost")) return "Lost";
  if (picks.length && picks.every(pick => pick.result === "won")) return "Won";
  if (picks.length && picks.every(pick => pick.result !== "pending") && picks.some(pick => pick.result === "void")) return "Void";
  return "Pending";
}

export default function PerformanceHistory() {
  const [history, setHistory] = useState<SavedSlip[]>([]);
  const [filter, setFilter] = useState("All");

  useEffect(() => {
    const refresh = () => setHistory(readHistory());
    refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  const allPicks = useMemo(() => history.flatMap(slip => slip.picks), [history]);
  const wins = allPicks.filter(pick => pick.result === "won").length;
  const losses = allPicks.filter(pick => pick.result === "lost").length;
  const pending = allPicks.filter(pick => pick.result === "pending").length;
  const voids = allPicks.filter(pick => pick.result === "void").length;
  const settled = wins + losses;
  const winRate = settled ? wins / settled * 100 : 0;
  const visibleHistory = history.filter(slip => filter === "All" || slipResult(slip.picks) === filter);

  // Insights are derived automatically from saved, user-verified outcomes.
  // No pending result is guessed and no ROI is inferred without stake data.
  const settledPicks = allPicks.filter(pick => pick.result === "won" || pick.result === "lost");
  const recentSettled = settledPicks.slice(-10).reverse();
  const recentWins = recentSettled.filter(pick => pick.result === "won").length;
  const recentRate = recentSettled.length ? recentWins / recentSettled.length * 100 : null;
  const currentStreak = (() => {
    if (!recentSettled.length) return "No settled picks";
    const first = recentSettled[0].result;
    let count = 0;
    for (const pick of recentSettled) {
      if (pick.result !== first) break;
      count++;
    }
    return count + " " + first + (count === 1 ? "" : "s");
  })();
  const segmentStats = (() => {
    const groups = new Map<string, { won: number; lost: number }>();
    for (const pick of settledPicks) {
      const key = pick.sport || "Unspecified";
      const group = groups.get(key) || { won: 0, lost: 0 };
      group[pick.result as "won" | "lost"]++;
      groups.set(key, group);
    }
    return Array.from(groups.entries())
      .map(([name, value]) => ({ name, ...value, total: value.won + value.lost, rate: value.won / (value.won + value.lost) * 100 }))
      .filter(item => item.total >= 3)
      .sort((a, b) => b.rate - a.rate || b.total - a.total);
  })();
  const strongestSport = segmentStats[0] || null;

  function updatePick(slipId: string, pickId: string, result: PickRecord["result"]) {
    setHistory(previous => {
      const next = previous.map(slip => slip.id !== slipId ? slip : {
        ...slip,
        picks: slip.picks.map(pick => pick.id === pickId ? { ...pick, result } : pick)
      });
      saveHistory(next);
      return next;
    });
  }

  function clearHistory() {
    if (!window.confirm("Delete all saved selection history from this browser? This cannot be undone.")) return;
    saveHistory([]);
    setHistory([]);
  }

  return <section className="performance-page">
    <div className="section-heading">
      <div>
        <div className="eyebrow">SELECTION TRACK RECORD</div>
        <h2>Performance history</h2>
        <p className="betika-subtitle">Review saved slips, record verified results and track your actual win rate. Only selections you save are included.</p>
      </div>
      {history.length > 0 && <button className="text-button" onClick={clearHistory}>Clear history</button>}
    </div>

    <div className="performance-stats">
      <article className="performance-stat"><span>WIN RATE</span><strong>{settled ? winRate.toFixed(1) + "%" : "—"}</strong><small>{wins} wins from {settled} settled picks</small></article>
      <article className="performance-stat"><span>WON</span><strong className="result-won">{wins}</strong><small>Correct selections</small></article>
      <article className="performance-stat"><span>LOST</span><strong className="result-lost">{losses}</strong><small>Incorrect selections</small></article>
      <article className="performance-stat"><span>PENDING</span><strong>{pending}</strong><small>{voids} void selections excluded</small></article>
    </div>

    <div className="performance-note"><strong>How the rate is calculated</strong><p>Win rate = won selections ÷ (won + lost selections). Pending and void selections are excluded. This is selection accuracy, not profit or return on investment. BetWise does not assume a bet was placed or that displayed odds were accepted.</p></div>

    <div className="section-heading" style={{ marginTop: 22 }}>
      <div>
        <div className="eyebrow">AUTOMATIC REVIEW</div>
        <h2>Performance insights</h2>
        <p className="betika-subtitle">Updated automatically from the results recorded in your saved selections.</p>
      </div>
    </div>
    <div className="insight-grid">
      <div className="insight-card">
        <div className="insight-card-top"><div className="insight-card-icon"><Activity size={18}/></div><span>RECENT FORM</span></div>
        <h3>{recentRate === null ? "Not enough results" : recentRate.toFixed(1) + "% accuracy"}</h3>
        <p>{recentSettled.length ? recentWins + " wins from the latest " + recentSettled.length + " settled selections." : "Record verified outcomes to start building a performance trend."}</p>
      </div>
      <div className="insight-card">
        <div className="insight-card-top"><div className="insight-card-icon amber"><Gauge size={18}/></div><span>CURRENT RUN</span></div>
        <h3>{currentStreak}</h3>
        <p>Consecutive outcomes in the saved selection history. Pending and void picks are excluded.</p>
      </div>
      <div className="insight-card">
        <div className="insight-card-top"><div className="insight-card-icon violet"><Trophy size={18}/></div><span>STRONGEST SPORT</span></div>
        <h3>{strongestSport ? strongestSport.name + " · " + strongestSport.rate.toFixed(0) + "%" : "Building sample"}</h3>
        <p>{strongestSport ? strongestSport.won + " wins from " + strongestSport.total + " settled selections. Minimum three outcomes." : "A sport comparison appears after at least three settled selections in one sport."}</p>
      </div>
    </div>
    <div className="performance-note" style={{ marginTop: 12 }}>
      <strong>Automatic assessment</strong>
      <p>{settled === 0
        ? "There are no settled selections to assess yet. As you record verified wins and losses, BetWise will calculate accuracy, recent form and sport-level comparisons here."
        : "Across " + settled + " settled selections, accuracy is " + winRate.toFixed(1) + "%. " + pending + " selections are still pending and " + voids + " void selections are excluded. " + (recentRate === null ? "" : "Recent accuracy over the latest " + recentSettled.length + " settled picks is " + recentRate.toFixed(1) + "%. ") + "These are historical results, not a prediction of future outcomes."}
      </p>
    </div>

    <div className="performance-filter" role="group" aria-label="Filter saved slips">
      {["All", "Pending", "Won", "Lost", "Void"].map(item => <button key={item} className={filter === item ? "betika-filter active" : "betika-filter"} onClick={() => setFilter(item)}>{item}</button>)}
    </div>

    {visibleHistory.length ? <div className="performance-slips">
      {visibleHistory.map(slip => {
        const outcome = slipResult(slip.picks);
        return <article className="performance-slip" key={slip.id}>
          <div className="performance-slip-head">
            <div><span className="betika-sport">{slip.name}</span><h3>{slip.picks.length} selections · {outcome}</h3><small>Saved {dateLabel(slip.capturedAt)}</small></div>
            <span className={"performance-badge " + outcome.toLowerCase()}>{outcome}</span>
          </div>
          <div className="performance-picks">
            {slip.picks.map(pick => <div className="performance-pick" key={pick.id}>
              <div className="performance-pick-main">
                <strong>{pick.fixture}</strong>
                <span>{pick.sport} · {pick.market} · {pick.selection}</span>
                <small>Odds snapshot: {pick.odds.toFixed(2)} · {Math.round(pick.probability * 100)}% market probability{pick.edge !== null ? " · " + (pick.edge >= 0 ? "+" : "") + (pick.edge * 100).toFixed(1) + " pp model edge" : ""}</small>
              </div>
              <div className="performance-pick-actions">
                <span className={"performance-badge " + pick.result}>{pick.result}</span>
                <select aria-label={"Record result for " + pick.fixture + " " + pick.selection} value={pick.result} onChange={event => updatePick(slip.id, pick.id, event.target.value as PickRecord["result"])}>
                  <option value="pending">Pending</option><option value="won">Won</option><option value="lost">Lost</option><option value="void">Void</option>
                </select>
              </div>
            </div>)}
          </div>
        </article>;
      })}
    </div> : <div className="betika-empty">
      <History size={24}/>
      <strong>{history.length ? "No slips match this filter" : "No saved selections yet"}</strong>
      <p>Go to Selection and use “Save slips to history” after reviewing the generated picks. Saved picks will appear here for result tracking.</p>
    </div>}
    <p className="feed-note"><CircleDashed size={13}/> Results are recorded by you after checking the final score and bookmaker settlement. No results are fabricated or automatically assumed.</p>
  </section>;
}
