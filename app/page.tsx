"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Activity, ArrowDownRight, ArrowUpRight, Bell, CalendarDays, Check,
  ChevronDown, CircleHelp, Clock3, Compass, Flame, Gauge, LayoutDashboard,
  Menu, Search, ShieldCheck, Sparkles, Trophy, X
} from "lucide-react";

type Fixture = {
  id: string;
  date: string;
  status: string;
  elapsed: number | null;
  league: string;
  country: string;
  home: string;
  away: string;
  homeLogo?: string;
  awayLogo?: string;
  homeGoals: number | null;
  awayGoals: number | null;
  leagueSlug?: string;
  sources?: string[];
  verification?: string;
  dataWarning?: string;
  sport?: string;
};

type AnalysisHistoryItem = { fixture: Fixture; analysis: MatchAnalysis; generatedAt: string };
type PerformanceResult = { status: "settled" | "pending" | "unavailable"; homeGoals?: number; awayGoals?: number; result?: "home" | "draw" | "away"; source?: string; verifiedAt?: string; checkedAt?: string; message?: string };

function predictedOutcome(item: AnalysisHistoryItem): "home" | "draw" | "away" {
  const p = item.analysis.probabilities;
  if (p.homeWin >= p.draw && p.homeWin >= p.awayWin) return "home";
  if (p.draw >= p.homeWin && p.draw >= p.awayWin) return "draw";
  return "away";
}

function outcomeLabel(value: "home" | "draw" | "away", fixture: Fixture) {
  return value === "home" ? fixture.home + " win" : value === "away" ? fixture.away + " win" : "Draw";
}

type SourceEvidence = {
  fetchedRecords: Record<string, number>;
  usableUniqueMatches: number;
  corroboratedRecords: number;
  conflictingRecords: number;
  latestMatchDate: string | null;
};
type MatchAnalysis = {
  sampleSize: { home: number; away: number };
  expectedGoals: { home: number; away: number };
  probabilities: { homeWin: number; draw: number; awayWin: number; homeOrDraw: number; awayOrDraw: number; over15: number; over25: number; btts: number };
  confidence: string;
  limitations: string[];
  sources?: string[];
  sourceEvidence?: { home: SourceEvidence; away: SourceEvidence };
};

const sport = "Football";
function initials(name: string) {
  return name.split(" ").map(part => part[0]).join("").slice(0, 2).toUpperCase();
}

function localTime(value: string) {
  if (!value) return "Scheduled";
  return new Intl.DateTimeFormat("en-KE", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Nairobi" }).format(new Date(value));
}

export default function Home() {
  const [fixtures, setFixtures] = useState<Fixture[]>([]);
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("Connecting to the keyless WorldCup26 football data source.");
  const [search, setSearch] = useState("");
  const [activeNav, setActiveNav] = useState("Overview");
  const [showResponsible, setShowResponsible] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [analysis, setAnalysis] = useState<MatchAnalysis | null>(null);
  const [analysisFixture, setAnalysisFixture] = useState<Fixture | null>(null);
  const [analysisLoading, setAnalysisLoading] = useState(false);
  const [analysisError, setAnalysisError] = useState("");
  const [analysisHistory, setAnalysisHistory] = useState<AnalysisHistoryItem[]>([]);
  const [performanceResults, setPerformanceResults] = useState<Record<string, PerformanceResult>>({});
  const [performanceRefreshing, setPerformanceRefreshing] = useState(false);
  const [performanceRefresh, setPerformanceRefresh] = useState(0);
  const [fixtureRefresh, setFixtureRefresh] = useState(0);

  useEffect(() => {
    try { const saved = window.localStorage.getItem("betwise-analysis-history"); if (saved) { const parsed = JSON.parse(saved); setAnalysisHistory(Array.isArray(parsed) ? parsed.filter((item: AnalysisHistoryItem) => !item.fixture.sport || item.fixture.sport.toLowerCase() === "football") : []); } } catch { /* Ignore invalid local history. */ }
  }, []);

  useEffect(() => {
    if (activeNav !== "Performance" || analysisHistory.length === 0) return;
    let alive = true;
    const run = async () => {
      setPerformanceRefreshing(true);
      let cached: Record<string, PerformanceResult> = {};
      try {
        const stored = window.localStorage.getItem("betwise-performance-results");
        if (stored) cached = JSON.parse(stored);
      } catch { cached = {}; }
      if (alive) setPerformanceResults(cached);
      const today = new Date().toISOString().slice(0, 10);
      const due = analysisHistory.filter(item => {
        const date = new Date(item.fixture.date).toISOString().slice(0, 10);
        if (!item.fixture.leagueSlug || date > today) return false;
        const existing = cached[item.fixture.id];
        if (existing?.status === "settled") return false;
        const checkedAt = existing?.checkedAt ? new Date(existing.checkedAt).getTime() : 0;
        const refreshAfter = existing?.status === "pending" ? 10 * 60_000 : 30 * 60_000;
        return !checkedAt || Date.now() - checkedAt > refreshAfter;
      });
      const updated = { ...cached };
      let cursor = 0;
      const worker = async () => {
        while (cursor < due.length) {
          const item = due[cursor++];
          const date = new Date(item.fixture.date).toISOString().slice(0, 10);
          const params = new URLSearchParams({
            leagueSlug: item.fixture.leagueSlug || "",
            date,
            homeTeam: item.fixture.home,
            awayTeam: item.fixture.away
          });
          try {
            const response = await fetch("/api/match-result?" + params.toString(), { cache: "no-store" });
            const data = await response.json();
            updated[item.fixture.id] = {
              ...data,
              status: response.ok ? data.status : "unavailable",
              checkedAt: new Date().toISOString()
            };
          } catch {
            updated[item.fixture.id] = {
              status: "unavailable",
              checkedAt: new Date().toISOString(),
              message: "Could not retrieve the verified final score."
            };
          }
          if (alive) setPerformanceResults({ ...updated });
        }
      };
      await Promise.all(Array.from({ length: Math.min(4, due.length) }, worker));
      if (alive) {
        setPerformanceResults(updated);
        try { window.localStorage.setItem("betwise-performance-results", JSON.stringify(updated)); } catch { /* Keep results in session. */ }
        setPerformanceRefreshing(false);
      }
    };
    void run();
    return () => { alive = false; };
  }, [activeNav, analysisHistory, performanceRefresh]);

  async function analyzeFixture(fixture: Fixture) {
    if (!connected || !fixture.leagueSlug) {
      setAnalysisError("Verified competition history is unavailable for this fixture. Analysis is disabled until sufficient completed results are available.");
      setAnalysis(null);
      setAnalysisFixture(fixture);
      return;
    }
    setAnalysisFixture(fixture);
    setAnalysis(null);
    setAnalysisError("");
    setAnalysisLoading(true);
    try {
      const params = new URLSearchParams({ leagueSlug: fixture.leagueSlug, homeTeam: fixture.home, awayTeam: fixture.away });
      const response = await fetch("/api/analysis?" + params.toString());
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Analysis could not be completed.");
      setAnalysis(data.analysis);
      setAnalysisHistory(previous => {
        const next = [{ fixture, analysis: data.analysis, generatedAt: data.generatedAt || new Date().toISOString() }, ...previous.filter(item => item.fixture.id !== fixture.id)].slice(0, 30);
        try { window.localStorage.setItem("betwise-analysis-history", JSON.stringify(next)); } catch { /* History remains available for this session. */ }
        return next;
      });
    } catch (error) {
      setAnalysisError(error instanceof Error ? error.message : "Analysis could not be completed.");
    } finally {
      setAnalysisLoading(false);
    }
  }

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setFixtures([]);
    fetch("/api/fixtures", { cache: "no-store" })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || "The football fixture feed is unavailable.");
        return data;
      })
      .then(data => {
        if (!alive) return;
        const now = Date.now();
        const weekAhead = now + 7 * 24 * 60 * 60 * 1000;
        const upcoming: Fixture[] = Array.isArray(data.fixtures)
          ? data.fixtures.filter((fixture: Fixture) => {
              const kickoff = new Date(fixture.date || "").getTime();
              return Number.isFinite(kickoff) && kickoff > now && kickoff <= weekAhead;
            }).map((fixture: Fixture) => ({ ...fixture, sport: "Football" }))
          : [];
        setFixtures(upcoming);
        setConnected(upcoming.length > 0);
        setMessage(upcoming.length
          ? upcoming.length + " verified football fixtures available for the next seven days. Select Analyse for a statistical match forecast."
          : data.message || "No verified upcoming football fixtures were returned for the next seven days.");
      })
      .catch(error => {
        if (!alive) return;
        setConnected(false);
        setFixtures([]);
        setMessage(error instanceof Error ? error.message : "Unable to load verified football fixtures.");
      })
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [fixtureRefresh]);

  const visibleFixtures = useMemo(() => fixtures.filter(f =>
    `${f.home} ${f.away} ${f.league}`.toLowerCase().includes(search.toLowerCase())
  ), [fixtures, search]);

  return (
    <main className="app-shell">
      <aside className={`sidebar ${mobileMenu ? "sidebar-open" : ""}`}>
        <div className="brand">
          <div className="brand-mark"><Activity size={21} strokeWidth={2.7} /></div>
          <div><strong>betwise<span>ai</span></strong><small>FOOTBALL INTELLIGENCE</small></div>
          <button className="mobile-close icon-button" onClick={() => setMobileMenu(false)} aria-label="Close menu"><X size={18}/></button>
        </div>
        <div className="workspace-label">WORKSPACE</div>
        <nav className="main-nav">
          {[
            { name: "Overview", icon: LayoutDashboard },
            { name: "Match centre", icon: Trophy },
            { name: "Discover", icon: Compass },
            { name: "My analysis", icon: Activity },
            { name: "Performance", icon: Gauge },
          ].map(item => {
            const Icon = item.icon;
            return <button key={item.name} className={activeNav === item.name ? "nav-item active" : "nav-item"} onClick={() => { setActiveNav(item.name); setMobileMenu(false); }}>
              <Icon size={18}/><span>{item.name}</span>
            </button>;
          })}
        </nav>
        <div className="sidebar-bottom">
          <div className="responsible-card">
            <div className="responsible-icon"><ShieldCheck size={18}/></div>
            <strong>Understand the forecast</strong>
            <p>Every forecast has uncertainty and model limitations.</p>
            <button onClick={() => setShowResponsible(true)}>Prediction limitations <span>↗</span></button>
          </div>
          <div className="profile">
            <div className="avatar">BW</div><div className="profile-copy"><strong>My workspace</strong><small>Free plan</small></div><ChevronDown size={16} className="muted"/>
          </div>
        </div>
      </aside>

      {mobileMenu && <button className="mobile-scrim" aria-label="Close navigation" onClick={() => setMobileMenu(false)} />}

      <section className="main-area">
        <header className="topbar">
          <button className="mobile-menu icon-button" onClick={() => setMobileMenu(true)} aria-label="Open menu"><Menu size={20}/></button>
          <div className="breadcrumb">Workspace <span>/</span> <strong>{activeNav}</strong></div>
          <div className="top-actions">
            <div className={connected ? "data-status connected" : "data-status"}><span className="status-dot"/>{connected ? "Football fixtures connected" : "Football fixture feed unavailable"}</div>
            <button className="icon-button notification" aria-label="Notifications"><Bell size={18}/><i/></button>
            <div className="top-avatar">BW</div>
          </div>
        </header>

        <div className="content">
          <div className="welcome-row">
            <div>
              <div className="eyebrow"><span className="eyebrow-line"/> {new Intl.DateTimeFormat("en-KE", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Nairobi" }).format(new Date()).toUpperCase()}</div>
              <h1>{activeNav === "Overview" ? <>See the game <span>clearly.</span></> : activeNav === "Match centre" ? <>Your <span>match centre.</span></> : activeNav === "Discover" ? <>Understand the <span>game.</span></> : activeNav === "Performance" ? <>Prediction <span>performance.</span></> : <>Your <span>analysis.</span></>}</h1>
              <p className="intro">{activeNav === "Overview" ? "A live snapshot of upcoming football fixtures and statistical match predictions." : activeNav === "Match centre" ? "Browse upcoming football fixtures and generate statistical match predictions." : activeNav === "Discover" ? "Learn how BetWise evaluates team form, match evidence and uncertainty." : activeNav === "Performance" ? "See which forecasts were correct, which missed and how the model is performing." : "Review the match analyses you have run and their supporting evidence."}</p>
            </div>
            <div className={connected ? "data-status connected" : "data-status"}><span className="status-dot"/>{connected ? "Football fixtures connected" : "Football data unavailable"}</div>
          </div>

          {activeNav === "Overview" && <>
            <div className="sport-tabs"><span className="sport-tab selected">Football</span></div>
            <div className="insight-grid">
              <div className="insight-card"><div className="insight-card-top"><div className="insight-card-icon"><Trophy size={19}/></div><span>FIXTURES</span></div><h3>{connected ? visibleFixtures.length : "Unavailable"} available</h3><p>{connected ? "Verified football fixtures returned for the next seven days." : "Fixtures are shown only when returned by a connected provider with a valid kickoff time."}</p></div>
              <div className="insight-card"><div className="insight-card-top"><div className="insight-card-icon amber"><Activity size={19}/></div><span>ANALYSIS</span></div><h3>{analysisHistory.length} saved analyses</h3><p>Analyses you run are kept in this browser so you can review the estimates later.</p></div>
              <div className="insight-card"><div className="insight-card-top"><div className="insight-card-icon violet"><ShieldCheck size={19}/></div><span>DATA QUALITY</span></div><h3>{connected ? "Provider data available" : "No verified feed"}</h3><p>BetWise uses stored competition data and does not invent missing results.</p></div>
            </div>
            <section className="hero-panel">
              <div className="hero-content">
                <div className="hero-kicker"><Sparkles size={14}/> THE BETWISE EDGE</div>
                <h2>Less guesswork.<br/><em>More understanding.</em></h2>
                <p>Explore match context, review recent results and understand what drives each prediction.</p>
                <button className="hero-button" onClick={() => setActiveNav("Match centre")}>Open match centre <span>↗</span></button>
              </div>
              <div className="hero-visual" aria-hidden="true"><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="hero-ball"><Activity size={44} strokeWidth={1.25}/></div><div className="float-chip chip-top"><span className="chip-dot"/> DATA-LED INSIGHTS</div><div className="float-chip chip-bottom"><Gauge size={15}/> Risk, explained</div><div className="visual-grid"/></div>
              <div className="hero-index">01 <span>/ 03</span></div>
            </section>
            <div className="section-heading"><div><div className="eyebrow">RECENT ACTIVITY</div><h2>Latest analyses</h2></div><button className="text-button" onClick={() => setActiveNav("My analysis")}>View analysis history <span>→</span></button></div>
            {analysisHistory.length ? <div className="fixture-list">{analysisHistory.slice(0, 3).map(item => <article className="fixture-card" key={item.fixture.id}><div className="fixture-league"><span>{item.fixture.league}</span><span className="league-country">{item.analysis.confidence} evidence</span></div><div className="teams"><div className="team"><strong>{item.fixture.home}</strong></div><div className="match-time">VS</div><div className="team team-away"><strong>{item.fixture.away}</strong></div></div><div className="fixture-insight"><div className="insight-icon"><Activity size={16}/></div><div><strong>Home {Math.round(item.analysis.probabilities.homeWin * 100)}% · Draw {Math.round(item.analysis.probabilities.draw * 100)}% · Away {Math.round(item.analysis.probabilities.awayWin * 100)}%</strong><small>{new Date(item.generatedAt).toLocaleString("en-KE")}</small></div></div></article>)}</div> : <div className="betika-empty"><strong>No analyses yet</strong><p>Open Match centre and select Analyse on a fixture to create your first analysis.</p><button className="hero-button" onClick={() => setActiveNav("Match centre")}>Browse fixtures</button></div>}
          </>}

          {activeNav === "Match centre" && <>
            <div className="sport-tabs"><span className="sport-tab selected">Football</span></div>
            <div className="section-heading"><div><div className="eyebrow">FOOTBALL FIXTURE DATA</div><h2>{sport} · upcoming fixtures <span className="live-pill">{connected ? "FIXTURES VERIFIED" : "FEED UNAVAILABLE"}</span></h2><p className="betika-subtitle">Next seven days · times shown in East Africa Time (Nairobi)</p></div></div>
            <div className="fixture-toolbar">
              <div className="feed-note"><span className="status-dot"/>{connected ? message : sport + " data feed currently unavailable"}</div>
              <div className="fixture-actions">
                <div className="search-box"><Search size={16}/><input placeholder={"Search " + sport.toLowerCase() + " teams or competitions"} value={search} onChange={e => setSearch(e.target.value)}/></div>
                <button className="analyse-button" onClick={() => setFixtureRefresh(value => value + 1)} disabled={loading}>{loading ? "Refreshing…" : "Refresh"} <span>↻</span></button>
              </div>
            </div>
            <div className="fixture-list">
              {loading ? <div className="empty-state"><div className="loader"/><p>Loading verified football fixtures…</p></div> : visibleFixtures.length ? visibleFixtures.map(fixture => <article className="fixture-card" key={fixture.id}>
                <div className="fixture-league"><span className="league-symbol">{fixture.country.slice(0, 1)}</span><span>{fixture.league}</span><span className="league-country">{fixture.country}</span></div>
                <div className="teams"><div className="team"><div className="team-badge">{fixture.homeLogo ? <img src={fixture.homeLogo} alt="" /> : initials(fixture.home)}</div><strong>{fixture.home}</strong></div><div className="match-time">{localTime(fixture.date)}<small>START TIME</small></div><div className="team team-away"><strong>{fixture.away}</strong><div className="team-badge">{fixture.awayLogo ? <img src={fixture.awayLogo} alt="" /> : initials(fixture.away)}</div></div></div>
                <div className="fixture-insight"><div className="insight-icon"><Activity size={16}/></div><div><strong>{fixture.verification === "cross-checked" ? "Fixture cross-checked" : fixture.verification === "source-conflict" ? "Source disagreement detected" : "Fixture data retrieved"}</strong><small>{fixture.sources?.join(" + ") || "Source not reported"}{fixture.dataWarning ? " · " + fixture.dataWarning : ""}</small></div></div>
                {sport === "Football" && fixture.leagueSlug ? <button className="analyse-button" onClick={() => analyzeFixture(fixture)}>Analyse match <span>↗</span></button> : <span className="feed-note">Analysis is available when sufficient verified team history exists.</span>}
              </article>) : <div className="empty-state"><Search size={22}/><p>{search ? "No fixtures match this search." : "No upcoming verified football fixtures were returned."}</p><small>Only fixtures with a verified start time are displayed.</small></div>}
            </div>
            <p className="feed-note"><span className="status-dot"/>{message}</p>
          </>}

          {activeNav === "Discover" && <>
            <div className="section-heading"><div><div className="eyebrow">LEARNING CENTRE</div><h2>How to read a match</h2></div></div>
            <div className="insight-grid">
              <div className="insight-card"><div className="insight-card-top"><div className="insight-card-icon"><Gauge size={19}/></div><span>01 / PROBABILITY</span></div><h3>Understand likelihood</h3><p>Probability estimates describe how often an outcome might occur under a model. They are not promises about a single match.</p></div>
              <div className="insight-card"><div className="insight-card-top"><div className="insight-card-icon amber"><Activity size={19}/></div><span>02 / RISK CONTEXT</span></div><h3>Check what can change</h3><p>Line-ups, injuries, schedule congestion, weather and small samples can make a forecast less reliable.</p></div>
              <div className="insight-card"><div className="insight-card-top"><div className="insight-card-icon violet"><Clock3 size={19}/></div><span>03 / DATA FRESHNESS</span></div><h3>Check the timestamp</h3><p>Old or missing data should reduce confidence. Predictions are only as reliable as the underlying match records.</p></div>
            </div>
            <div className="section-heading lower-heading"><div><div className="eyebrow">RESEARCH SOURCES</div><h2>Evidence behind predictions</h2><p className="betika-subtitle">Connected sources are distinguished from candidate integrations. BetWise must never present a source as live until its data has actually been retrieved and checked.</p></div></div>
            <div className="fixture-list">
              {[
                ["WorldCup26 Football API","Primary public fixture and completed-score feed. Coverage depends on its current competition catalogue.","https://worldcup26.ir/football-api","Fixture and results data"],
                ["OpenFootball","Independent, community-maintained football results used as a historical cross-check. Not a live fixture or confirmed lineup feed.","https://github.com/openfootball/football.json","Historical results"],
                ["OpenLigaDB","Additional German Bundesliga fixture and result records. Used only for relevant German competition analysis.","https://www.openligadb.de/","Bundesliga results"],
                ["Soccer Data API","Candidate integration, not connected. Its documented endpoints cover line-ups, injuries, suspensions, xG and match events, but require an API key and league-by-league coverage checks.","https://soccer-data.co/docs/introduction","Candidate · API key required"],
                ["Open-Meteo","Candidate integration, not connected. Could add venue-weather context after reliable stadium coordinates are available. Free access is for non-commercial use and requires attribution.","https://open-meteo.com/en/docs","Candidate · venue coordinates required"]
              ].map(([name,description,url,role]) => <article className="fixture-card" key={name}><div className="fixture-league"><strong>{name}</strong><span className="league-country">{role}</span></div><p>{description}</p>{url ? <a className="text-button" href={url} target="_blank" rel="noreferrer">Open source ↗</a> : <span className="feed-note">Connected through the configured server-side feed</span>}</article>)}
            </div>
            <div className="analysis-caveat"><strong>How evidence is weighed</strong><p>Independent feeds are cross-checked, duplicate records are not counted twice, and conflicting scores are excluded from the model sample. The analysis reports source counts, corroborated records, conflicts and the date of the latest usable result. Missing information is shown as a gap, not filled with a guess.</p></div>
            <div className="analysis-caveat"><strong>How BetWise currently analyses football</strong><p>The current football model combines completed results from WorldCup26, OpenFootball and OpenLigaDB where competition coverage overlaps, then removes duplicate match records before modelling. It does not yet include confirmed line-ups, injuries or measured expected-goals data. Forecast quality depends on the coverage and freshness of completed match records.</p></div>
          </>}

          {activeNav === "My analysis" && <>
            <div className="section-heading"><div><div className="eyebrow">PERSONAL WORKSPACE</div><h2>Analysis history</h2><p className="betika-subtitle">Saved in this browser only. Up to 30 recent analyses are retained.</p></div></div>
            {analysisHistory.length ? <div className="fixture-list">{analysisHistory.map(item => <article className="fixture-card" key={item.fixture.id}>
              <div className="fixture-league"><span>{item.fixture.league} · {item.fixture.country}</span><span className="league-country">{item.analysis.confidence} evidence</span></div>
              <div className="teams"><div className="team"><strong>{item.fixture.home}</strong></div><div className="match-time">VS</div><div className="team team-away"><strong>{item.fixture.away}</strong></div></div>
              <div className="analysis-prob-grid">{[["Home win",item.analysis.probabilities.homeWin],["Draw",item.analysis.probabilities.draw],["Away win",item.analysis.probabilities.awayWin],["Over 1.5",item.analysis.probabilities.over15],["Over 2.5",item.analysis.probabilities.over25],["Both score",item.analysis.probabilities.btts]].map(([label,value])=><div className="analysis-prob" key={String(label)}><span>{String(label)}</span><strong>{(Number(value)*100).toFixed(1)}%</strong><i style={{width: String(Math.max(0,Math.min(100,Number(value)*100)))+"%"}}/></div>)}</div>
              <div className="fixture-insight"><div className="insight-icon"><Clock3 size={16}/></div><div><strong>{item.analysis.sampleSize.home} home-team matches · {item.analysis.sampleSize.away} away-team matches</strong><small>Analysed {new Date(item.generatedAt).toLocaleString("en-KE")}</small></div></div>
              <div className="analysis-caveat"><strong>Model limitations</strong><ul>{item.analysis.limitations.map(reason=><li key={reason}>{reason}</li>)}</ul></div>
            </article>)}</div> : <div className="betika-empty"><strong>Your analysis history is empty</strong><p>Go to Match centre, choose a football fixture and press Analyse. Completed analyses will appear here.</p><button className="hero-button" onClick={() => setActiveNav("Match centre")}>Go to match centre</button></div>}
            {analysisHistory.length > 0 && <button className="text-button" onClick={() => { setAnalysisHistory([]); window.localStorage.removeItem("betwise-analysis-history"); }}>Clear analysis history</button>}
          </>}

          {activeNav === "Performance" && (() => {
            const graded = analysisHistory.filter(item => performanceResults[item.fixture.id]?.status === "settled");
            const correct = graded.filter(item => performanceResults[item.fixture.id]?.result === predictedOutcome(item));
            const incorrect = graded.filter(item => performanceResults[item.fixture.id]?.result !== predictedOutcome(item));
            const pending = analysisHistory.length - graded.length;
            const accuracy = graded.length ? correct.length / graded.length * 100 : null;
            const recent = [...graded].sort((a, b) => new Date(b.fixture.date).getTime() - new Date(a.fixture.date).getTime()).slice(0, 10);
            const recentCorrect = recent.filter(item => performanceResults[item.fixture.id]?.result === predictedOutcome(item)).length;
            const goalErrors = graded.map(item => {
              const result = performanceResults[item.fixture.id]!;
              return Math.abs(item.analysis.expectedGoals.home - Number(result.homeGoals)) + Math.abs(item.analysis.expectedGoals.away - Number(result.awayGoals));
            });
            const meanGoalError = goalErrors.length ? goalErrors.reduce((sum, value) => sum + value, 0) / goalErrors.length : null;
            const brier = graded.length ? graded.reduce((sum, item) => {
              const p = item.analysis.probabilities;
              const actual = performanceResults[item.fixture.id]!.result;
              return sum + Math.pow(p.homeWin - (actual === "home" ? 1 : 0), 2) +
                Math.pow(p.draw - (actual === "draw" ? 1 : 0), 2) +
                Math.pow(p.awayWin - (actual === "away" ? 1 : 0), 2);
            }, 0) / graded.length : null;
            const mostConfidentMiss = incorrect.sort((a, b) => {
              const pa = a.analysis.probabilities, pb = b.analysis.probabilities;
              return Math.max(pb.homeWin, pb.draw, pb.awayWin) - Math.max(pa.homeWin, pa.draw, pa.awayWin);
            })[0];
            return <section className="performance-page">
              <div className="section-heading"><div><div className="eyebrow">AUTOMATIC FORECAST REVIEW</div><h2>How your predictions performed</h2><p className="betika-subtitle">BetWise compares each saved top-probability prediction with the verified final score. Unconfirmed results are never counted as wins or losses.</p></div><button className="analyse-button" onClick={() => { setPerformanceResults({}); try { window.localStorage.removeItem("betwise-performance-results"); } catch {} setPerformanceRefresh(value => value + 1); }}>Refresh results ↻</button></div>
              <div className="performance-stats">
                <div className="performance-stat"><span>1X2 ACCURACY</span><strong>{accuracy === null ? "N/A" : accuracy.toFixed(1) + "%"}</strong><small>{correct.length} correct of {graded.length} settled</small></div>
                <div className="performance-stat"><span>SETTLED PREDICTIONS</span><strong>{graded.length}</strong><small>{pending} awaiting a verified result</small></div>
                <div className="performance-stat"><span>RECENT FORM</span><strong>{recent.length ? recentCorrect + "/" + recent.length : "N/A"}</strong><small>Correct calls in latest 10 settled matches</small></div>
                <div className="performance-stat"><span>GOAL FORECAST ERROR</span><strong>{meanGoalError === null ? "N/A" : meanGoalError.toFixed(2)}</strong><small>Average combined absolute goals error</small></div>
              </div>
              <div className="performance-note"><strong>Performance analysis</strong><p>{graded.length === 0 ? "There are no verified completed results to grade yet. Your predictions will be assessed automatically when the source confirms each match's final score." : "Your 1X2 forecast accuracy is " + accuracy!.toFixed(1) + "% across " + graded.length + " verified matches. " + (accuracy! >= 60 ? "The model is currently performing well on this sample, but keep monitoring a larger set." : accuracy! >= 45 ? "Results are mixed. Review the missed forecasts and avoid over-reading a small sample." : "The current sample shows weak outcome accuracy. Treat the model cautiously while its evidence and assumptions are reviewed.") + (meanGoalError !== null ? " The average combined expected-goals error is " + meanGoalError.toFixed(2) + " goals." : "")}</p>{mostConfidentMiss && <p><strong>Largest warning:</strong> the most confident incorrect call was {mostConfidentMiss.fixture.home} vs {mostConfidentMiss.fixture.away}, where BetWise predicted {outcomeLabel(predictedOutcome(mostConfidentMiss), mostConfidentMiss.fixture)} at {(Math.max(mostConfidentMiss.analysis.probabilities.homeWin, mostConfidentMiss.analysis.probabilities.draw, mostConfidentMiss.analysis.probabilities.awayWin) * 100).toFixed(1)}%.</p>}</div>
              {brier !== null && <div className="performance-note"><strong>Probability quality · Brier score {brier.toFixed(3)}</strong><p>Lower is better. This score evaluates all three 1X2 probabilities against the actual result, rather than checking only whether the most likely outcome was correct.</p></div>}
              <div className="section-heading lower-heading"><div><div className="eyebrow">MATCH-BY-MATCH REVIEW</div><h2>Every saved prediction</h2></div><span className="league-country">{performanceRefreshing ? "Checking results…" : "Results checked automatically"}</span></div>
              {analysisHistory.length ? <div className="performance-slips">{[...analysisHistory].sort((a,b)=>new Date(b.fixture.date).getTime()-new Date(a.fixture.date).getTime()).map(item => {
                const result = performanceResults[item.fixture.id];
                const prediction = predictedOutcome(item);
                const settled = result?.status === "settled";
                const isCorrect = settled && result.result === prediction;
                const probability = item.analysis.probabilities[prediction === "home" ? "homeWin" : prediction === "away" ? "awayWin" : "draw"];
                return <article className="performance-slip" key={item.fixture.id}>
                  <div className="performance-slip-head"><div><span className="eyebrow">{item.fixture.league} · {new Date(item.fixture.date).toLocaleDateString("en-KE")}</span><h3>{item.fixture.home} vs {item.fixture.away}</h3><small>Top prediction: {outcomeLabel(prediction, item.fixture)} · {(probability * 100).toFixed(1)}% probability</small></div><span className={"performance-badge " + (settled ? (isCorrect ? "won" : "lost") : "pending")}>{settled ? (isCorrect ? "Correct" : "Incorrect") : result?.status === "unavailable" ? "Unverified" : "Pending"}</span></div>
                  {settled ? <div className="fixture-insight"><div className="insight-icon"><Trophy size={16}/></div><div><strong>Final score: {result.homeGoals} - {result.awayGoals} · {result.source || "Verified results feed"}</strong><small>{isCorrect ? "The most likely 1X2 outcome matched the final result." : "The predicted outcome did not match the final result."} · Checked {result.verifiedAt ? new Date(result.verifiedAt).toLocaleString("en-KE") : "recently"}</small></div></div> : <div className="fixture-insight"><div className="insight-icon"><Clock3 size={16}/></div><div><strong>{result?.status === "unavailable" ? "Final score not verified" : "Awaiting confirmed full-time result"}</strong><small>{result?.message || "This match is not yet graded. It will not affect accuracy until a verified final score is found."}</small></div></div>}
                  <div className="analysis-prob-grid">{[["Home",item.analysis.probabilities.homeWin],["Draw",item.analysis.probabilities.draw],["Away",item.analysis.probabilities.awayWin]].map(([label,value])=><div className="analysis-prob" key={String(label)}><span>{String(label)} probability</span><strong>{(Number(value)*100).toFixed(1)}%</strong><i style={{width:Math.max(0,Math.min(100,Number(value)*100))+"%"}}/></div>)}</div>
                </article>;
              })}</div> : <div className="betika-empty"><strong>No saved predictions to review</strong><p>Analyse football matches in Match centre first. Each saved forecast will appear here and be graded when a verified result is available.</p><button className="hero-button" onClick={() => setActiveNav("Match centre")}>Open match centre</button></div>}
            </section>;
          })()}
          <footer><span>BETWISE AI <b>·</b> FOOTBALL INTELLIGENCE</span><span>Predictions are estimates, not guarantees. Review the evidence and limitations.</span></footer>
        </div>
      </section>

      {analysisFixture && <div className="modal-backdrop" role="presentation" onClick={() => { if (!analysisLoading) { setAnalysisFixture(null); setAnalysis(null); setAnalysisError(""); } }}>
        <div className="responsible-modal analysis-modal" role="dialog" aria-modal="true" aria-labelledby="analysis-title" onClick={e => e.stopPropagation()}>
          <button className="modal-close icon-button" onClick={() => { setAnalysisFixture(null); setAnalysis(null); setAnalysisError(""); }} aria-label="Close"><X size={18}/></button>
          <div className="eyebrow">MATCH ANALYSIS · RECENT GOALS MODEL</div>
          <h2 id="analysis-title">{analysisFixture.home} vs {analysisFixture.away}</h2>
          {analysisLoading ? <div className="analysis-loading"><div className="loader"/><p>Retrieving recent team results and calculating estimates…</p></div> : analysisError ? <p className="analysis-error">{analysisError}</p> : analysis ? <>
            <div className="analysis-meta"><span>Evidence level: <strong>{analysis.confidence}</strong></span><span>Recent matches: <strong>{analysis.sampleSize.home} home-team / {analysis.sampleSize.away} away-team</strong></span><span>Sources: <strong>{analysis.sources?.join(", ") || "Not reported"}</strong></span></div>
            <div className="analysis-xg"><div><small>HOME EXPECTED GOALS</small><strong>{analysis.expectedGoals.home.toFixed(2)}</strong></div><div><small>AWAY EXPECTED GOALS</small><strong>{analysis.expectedGoals.away.toFixed(2)}</strong></div></div>
            {analysis.sourceEvidence && <div className="analysis-caveat"><strong>Source cross-check report</strong>
              {[{label:"Home team",evidence:analysis.sourceEvidence.home},{label:"Away team",evidence:analysis.sourceEvidence.away}].map(({label,evidence}) => <div key={label} className="fixture-insight"><div className="insight-icon"><Activity size={16}/></div><div><strong>{label} · {evidence.usableUniqueMatches} unique usable matches</strong><small>{Object.entries(evidence.fetchedRecords).map(([source,count]) => source + ": " + count + " records").join(" · ") || "No source records"} · {evidence.corroboratedRecords} cross-source confirmations · {evidence.conflictingRecords} conflicts excluded</small><small>Latest usable result: {evidence.latestMatchDate ? new Date(evidence.latestMatchDate).toLocaleDateString("en-KE") : "Not available"}</small></div></div>)}
            </div>}
            <div className="analysis-prob-grid">
              {[[ "Home win", analysis.probabilities.homeWin ], [ "Draw", analysis.probabilities.draw ], [ "Away win", analysis.probabilities.awayWin ], [ "1X · Home or draw", analysis.probabilities.homeOrDraw ], [ "X2 · Away or draw", analysis.probabilities.awayOrDraw ], [ "Over 1.5 goals", analysis.probabilities.over15 ], [ "Over 2.5 goals", analysis.probabilities.over25 ], [ "Both teams score", analysis.probabilities.btts ]].map(([label, value]) => <div className="analysis-prob" key={String(label)}><span>{String(label)}</span><strong>{(Number(value) * 100).toFixed(1)}%</strong><i style={{ width: String(Math.max(0, Math.min(100, Number(value) * 100))) + "%" }}/></div>)}
            </div>
            <div className="analysis-caveat"><strong>Important limitations</strong><p>These are statistical estimates based on recent goals, not measured expected goals. They do not account for confirmed line-ups, injuries, weather or every match-specific factor. No outcome is presented as certain or guaranteed.</p><ul>{analysis.limitations.map(item => <li key={item}>{item}</li>)}</ul></div>
          </> : null}
          <button className="hero-button modal-done" onClick={() => { setAnalysisFixture(null); setAnalysis(null); setAnalysisError(""); }} disabled={analysisLoading}>Close analysis</button>
        </div>
      </div>}

      {showResponsible && <div className="modal-backdrop" role="presentation" onClick={() => setShowResponsible(false)}>
        <div className="responsible-modal" role="dialog" aria-modal="true" aria-labelledby="responsible-title" onClick={e => e.stopPropagation()}>
          <button className="modal-close icon-button" onClick={() => setShowResponsible(false)} aria-label="Close"><X size={18}/></button>
          <div className="modal-shield"><ShieldCheck size={25}/></div>
          <div className="eyebrow">PREDICTION GUIDANCE</div><h2 id="responsible-title">Understand the uncertainty.</h2>
          <p>BetWise AI provides statistical football forecasts. Even a high-probability outcome can fail, and the model may lack important match-day information.</p>
          <ul><li><Check size={15}/> Check the source and date of the underlying match records.</li><li><Check size={15}/> Review injuries, line-ups and other information not yet included in the model.</li><li><Check size={15}/> Treat probabilities as estimates, not promises.</li><li><Check size={15}/> Do not interpret confidence labels as certainty.</li></ul>
          <button className="hero-button modal-done" onClick={() => setShowResponsible(false)}>I understand</button>
        </div>
      </div>}
    </main>
  );
}