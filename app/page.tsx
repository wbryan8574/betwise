"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Activity, ArrowDownRight, ArrowUpRight, Bell, CalendarDays, Check,
  ChevronDown, CircleHelp, Clock3, Compass, Flame, Gauge, LayoutDashboard,
  Menu, Search, ShieldCheck, Sparkles, Trophy, X
} from "lucide-react";

type Fixture = {
  id: number;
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
  homeTeamId?: number;
  awayTeamId?: number;
  leagueId?: number;
  season?: number;
};

type MatchAnalysis = {
  sampleSize: { home: number; away: number };
  expectedGoals: { home: number; away: number };
  probabilities: { homeWin: number; draw: number; awayWin: number; homeOrDraw: number; awayOrDraw: number; over15: number; over25: number; btts: number };
  confidence: string;
  limitations: string[];
};

const demoFixtures: Fixture[] = [
  { id: 1, date: "", status: "NS", elapsed: null, league: "Premier League", country: "England", home: "Arsenal", away: "Aston Villa", homeGoals: null, awayGoals: null },
  { id: 2, date: "", status: "NS", elapsed: null, league: "La Liga", country: "Spain", home: "Real Sociedad", away: "Barcelona", homeGoals: null, awayGoals: null },
  { id: 3, date: "", status: "NS", elapsed: null, league: "Serie A", country: "Italy", home: "Atalanta", away: "AC Milan", homeGoals: null, awayGoals: null },
  { id: 4, date: "", status: "NS", elapsed: null, league: "Bundesliga", country: "Germany", home: "Leverkusen", away: "Dortmund", homeGoals: null, awayGoals: null }
];

const markets = ["All markets", "Double chance", "Goals O/U", "Both teams score", "Match winner", "Corners", "Half-time / Full-time"];
const sports = ["Football", "Basketball", "Tennis", "Cricket", "Rugby", "Hockey"];

function initials(name: string) {
  return name.split(" ").map(part => part[0]).join("").slice(0, 2).toUpperCase();
}

function localTime(value: string) {
  if (!value) return "Scheduled";
  return new Intl.DateTimeFormat("en-KE", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Nairobi" }).format(new Date(value));
}

export default function Home() {
  const [sport, setSport] = useState("Football");
  const [market, setMarket] = useState("All markets");
  const [fixtures, setFixtures] = useState<Fixture[]>(demoFixtures);
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("Showing interface preview data. Connect API-Sports to load real fixtures.");
  const [search, setSearch] = useState("");
  const [activeNav, setActiveNav] = useState("Overview");
  const [showResponsible, setShowResponsible] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [analysis, setAnalysis] = useState<MatchAnalysis | null>(null);
  const [analysisFixture, setAnalysisFixture] = useState<Fixture | null>(null);
  const [analysisLoading, setAnalysisLoading] = useState(false);
  const [analysisError, setAnalysisError] = useState("");

  async function analyzeFixture(fixture: Fixture) {
    if (!connected || !fixture.homeTeamId || !fixture.awayTeamId) {
      setAnalysisError("Live historical match data is required. This preview fixture cannot be analysed.");
      setAnalysis(null);
      setAnalysisFixture(fixture);
      return;
    }
    setAnalysisFixture(fixture);
    setAnalysis(null);
    setAnalysisError("");
    setAnalysisLoading(true);
    try {
      const params = new URLSearchParams({ homeTeamId: String(fixture.homeTeamId), awayTeamId: String(fixture.awayTeamId) });
      if (fixture.leagueId) params.set("leagueId", String(fixture.leagueId));
      if (fixture.season) params.set("season", String(fixture.season));
      const response = await fetch("/api/analysis?" + params.toString());
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Analysis could not be completed.");
      setAnalysis(data.analysis);
    } catch (error) {
      setAnalysisError(error instanceof Error ? error.message : "Analysis could not be completed.");
    } finally {
      setAnalysisLoading(false);
    }
  }

  useEffect(() => {
    if (sport !== "Football") {
      setLoading(false);
      setFixtures([]);
      setMessage(`${sport} data provider connection is not configured yet.`);
      return;
    }
    let alive = true;
    setLoading(true);
    fetch("/api/fixtures")
      .then(response => response.json())
      .then(data => {
        if (!alive) return;
        setConnected(Boolean(data.configured));
        if (data.configured && Array.isArray(data.fixtures)) {
          setFixtures(data.fixtures);
          setMessage(data.fixtures.length ? "Live provider feed · refreshed automatically" : "No fixtures returned for this date.");
        } else {
          setFixtures(demoFixtures);
          setMessage(data.message || "Connect a sports data provider to load live fixtures.");
        }
      })
      .catch(() => {
        if (!alive) return;
        setFixtures(demoFixtures);
        setMessage("Unable to load fixtures. Showing preview data instead.");
      })
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [sport]);

  const visibleFixtures = useMemo(() => fixtures.filter(f =>
    `${f.home} ${f.away} ${f.league}`.toLowerCase().includes(search.toLowerCase())
  ), [fixtures, search]);

  return (
    <main className="app-shell">
      <aside className={`sidebar ${mobileMenu ? "sidebar-open" : ""}`}>
        <div className="brand">
          <div className="brand-mark"><Activity size={21} strokeWidth={2.7} /></div>
          <div><strong>betwise<span>ai</span></strong><small>SPORTS INTELLIGENCE</small></div>
          <button className="mobile-close icon-button" onClick={() => setMobileMenu(false)} aria-label="Close menu"><X size={18}/></button>
        </div>
        <div className="workspace-label">WORKSPACE</div>
        <nav className="main-nav">
          {[
            { name: "Overview", icon: LayoutDashboard },
            { name: "Match centre", icon: Trophy },
            { name: "Discover", icon: Compass },
            { name: "My analysis", icon: Activity }
          ].map(item => {
            const Icon = item.icon;
            return <button key={item.name} className={activeNav === item.name ? "nav-item active" : "nav-item"} onClick={() => { setActiveNav(item.name); setMobileMenu(false); }}>
              <Icon size={18}/><span>{item.name}</span>{item.name === "Match centre" && <i className="nav-count">4</i>}
            </button>;
          })}
        </nav>
        <div className="sidebar-bottom">
          <div className="responsible-card">
            <div className="responsible-icon"><ShieldCheck size={18}/></div>
            <strong>Play with perspective</strong>
            <p>Analysis informs decisions. It never guarantees outcomes.</p>
            <button onClick={() => setShowResponsible(true)}>Responsible play <span>↗</span></button>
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
            <div className={connected ? "data-status connected" : "data-status"}><span className="status-dot"/>{connected ? "Provider connected" : "Preview mode"}</div>
            <button className="icon-button notification" aria-label="Notifications"><Bell size={18}/><i/></button>
            <div className="top-avatar">BW</div>
          </div>
        </header>

        <div className="content">
          <div className="welcome-row">
            <div>
              <div className="eyebrow"><span className="eyebrow-line"/> {new Intl.DateTimeFormat("en-KE", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Nairobi" }).format(new Date()).toUpperCase()}</div>
              <h1>See the game <span>clearly.</span></h1>
              <p className="intro">A sharper view of the numbers behind every match.</p>
            </div>
            <button className="date-button"><CalendarDays size={16}/> Today <ChevronDown size={15}/></button>
          </div>

          <div className="sport-tabs">
            {sports.map(item => <button key={item} onClick={() => setSport(item)} className={sport === item ? "sport-tab selected" : "sport-tab"}>{item}</button>)}
            <button className="sport-more">More sports <ChevronDown size={14}/></button>
          </div>

          <BetikaBoard />\n\n          <section className="hero-panel">
            <div className="hero-content">
              <div className="hero-kicker"><Sparkles size={14}/> THE BETWISE EDGE</div>
              <h2>Less guesswork.<br/><em>More understanding.</em></h2>
              <p>Explore match context, compare market probabilities and understand what drives each risk rating.</p>
              <button className="hero-button" onClick={() => setActiveNav("Discover")}>Explore match insights <span>↗</span></button>
            </div>
            <div className="hero-visual" aria-hidden="true">
              <div className="orbit orbit-one"/><div className="orbit orbit-two"/>
              <div className="hero-ball"><Activity size={44} strokeWidth={1.25}/></div>
              <div className="float-chip chip-top"><span className="chip-dot"/> DATA-LED INSIGHTS</div>
              <div className="float-chip chip-bottom"><Gauge size={15}/> Risk, explained</div>
              <div className="visual-grid"/>
            </div>
            <div className="hero-index">01 <span>/ 03</span></div>
          </section>

          <div className="section-heading">
            <div><div className="eyebrow">MATCH CENTRE</div><h2>Today's fixtures <span className="live-pill"><i/> {connected ? "PROVIDER FEED" : "PREVIEW DATA"}</span></h2></div>
            <button className="text-button" onClick={() => setActiveNav("Match centre")}>View match centre <span>→</span></button>
          </div>

          <div className="fixture-toolbar">
            <div className="market-select"><span>MARKET</span><select value={market} onChange={e => setMarket(e.target.value)}>{markets.map(m => <option key={m}>{m}</option>)}</select><ChevronDown size={14}/></div>
            <div className="search-box"><Search size={16}/><input placeholder="Search teams or leagues" value={search} onChange={e => setSearch(e.target.value)}/></div>
          </div>

          <div className="fixture-list">
            {loading ? <div className="empty-state"><div className="loader"/><p>Loading match data…</p></div> :
              visibleFixtures.length ? visibleFixtures.map((fixture, index) => <article className="fixture-card" key={fixture.id}>
                <div className="fixture-league"><span className="league-symbol">{fixture.country.slice(0, 1)}</span><span>{fixture.league}</span><span className="league-country">{fixture.country}</span></div>
                <div className="teams">
                  <div className="team"><div className="team-badge">{fixture.homeLogo ? <img src={fixture.homeLogo} alt="" /> : initials(fixture.home)}</div><strong>{fixture.home}</strong></div>
                  <div className="match-time">{fixture.status === "NS" ? localTime(fixture.date) : fixture.status === "LIVE" || fixture.status === "1H" || fixture.status === "2H" ? <><i className="live-dot"/>{fixture.elapsed ?? ""}&apos;</> : `${fixture.homeGoals ?? 0} : ${fixture.awayGoals ?? 0}`}<small>{fixture.status === "NS" ? "KICK-OFF" : fixture.status}</small></div>
                  <div className="team team-away"><strong>{fixture.away}</strong><div className="team-badge">{fixture.awayLogo ? <img src={fixture.awayLogo} alt="" /> : initials(fixture.away)}</div></div>
                </div>
                <div className="fixture-insight"><div className="insight-icon"><Activity size={16}/></div><div><strong>{connected ? "Analysis available" : "Analysis preview"}</strong><small>{connected ? "Review team form and match data" : "Connect data to calculate probabilities"}</small></div></div>
                <button className="analyse-button" onClick={() => analyzeFixture(fixture)}>Analyse <span>↗</span></button>
              </article>) : <div className="empty-state"><Search size={22}/><p>No fixtures match this search.</p></div>}
          </div>
          <p className="feed-note"><span className="status-dot"/>{message}</p>

          <div className="section-heading lower-heading"><div><div className="eyebrow">INTELLIGENCE LAYERS</div><h2>Read beyond the odds.</h2></div></div>
          <div className="insight-grid">
            <div className="insight-card"><div className="insight-card-top"><div className="insight-card-icon"><Gauge size={19}/></div><span>01 / PROBABILITY</span></div><h3>Understand the likelihood</h3><p>See estimated outcomes with clear confidence ranges and the factors behind them.</p><div className="mini-bars"><i/><i/><i/><i/><i/></div></div>
            <div className="insight-card"><div className="insight-card-top"><div className="insight-card-icon amber"><Activity size={19}/></div><span>02 / RISK CONTEXT</span></div><h3>Know what can change</h3><p>Spot uncertainty from form, line-ups, injuries, sample size and match conditions.</p><div className="risk-scale"><span>LOWER</span><i/><i/><i/><i/><i/><span>HIGHER</span></div></div>
            <div className="insight-card"><div className="insight-card-top"><div className="insight-card-icon violet"><Clock3 size={19}/></div><span>03 / PERFORMANCE</span></div><h3>Learn from the past</h3><p>Review historical outcomes and track how model estimates perform over time.</p><div className="history-line"><span/><span/><span/><span/><span/><span/><span/></div></div>
          </div>

          <footer><span>BETWISE AI <b>·</b> BUILT FOR CLARITY</span><span>Probabilities are estimates, not promises. Bet responsibly.</span></footer>
        </div>
      </section>

      {analysisFixture && <div className="modal-backdrop" role="presentation" onClick={() => { if (!analysisLoading) { setAnalysisFixture(null); setAnalysis(null); setAnalysisError(""); } }}>
        <div className="responsible-modal analysis-modal" role="dialog" aria-modal="true" aria-labelledby="analysis-title" onClick={e => e.stopPropagation()}>
          <button className="modal-close icon-button" onClick={() => { setAnalysisFixture(null); setAnalysis(null); setAnalysisError(""); }} aria-label="Close"><X size={18}/></button>
          <div className="eyebrow">MATCH ANALYSIS · RECENT GOALS MODEL</div>
          <h2 id="analysis-title">{analysisFixture.home} vs {analysisFixture.away}</h2>
          {analysisLoading ? <div className="analysis-loading"><div className="loader"/><p>Retrieving recent team results and calculating estimates…</p></div> : analysisError ? <p className="analysis-error">{analysisError}</p> : analysis ? <>
            <div className="analysis-meta"><span>Evidence level: <strong>{analysis.confidence}</strong></span><span>Recent matches: <strong>{analysis.sampleSize.home} home-team / {analysis.sampleSize.away} away-team</strong></span></div>
            <div className="analysis-xg"><div><small>HOME EXPECTED GOALS</small><strong>{analysis.expectedGoals.home.toFixed(2)}</strong></div><div><small>AWAY EXPECTED GOALS</small><strong>{analysis.expectedGoals.away.toFixed(2)}</strong></div></div>
            <div className="analysis-prob-grid">
              {[[ "Home win", analysis.probabilities.homeWin ], [ "Draw", analysis.probabilities.draw ], [ "Away win", analysis.probabilities.awayWin ], [ "1X · Home or draw", analysis.probabilities.homeOrDraw ], [ "X2 · Away or draw", analysis.probabilities.awayOrDraw ], [ "Over 1.5 goals", analysis.probabilities.over15 ], [ "Over 2.5 goals", analysis.probabilities.over25 ], [ "Both teams score", analysis.probabilities.btts ]].map(([label, value]) => <div className="analysis-prob" key={String(label)}><span>{String(label)}</span><strong>{(Number(value) * 100).toFixed(1)}%</strong><i style={{ width: String(Math.max(0, Math.min(100, Number(value) * 100))) + "%" }}/></div>)}
            </div>
            <div className="analysis-caveat"><strong>Important limitations</strong><p>These are model estimates based on recent goals, not measured xG or bookmaker odds. They do not account for confirmed line-ups, injuries, weather or every match-specific factor. No market is labelled safe and no stake is recommended.</p><ul>{analysis.limitations.map(item => <li key={item}>{item}</li>)}</ul></div>
          </> : null}
          <button className="hero-button modal-done" onClick={() => { setAnalysisFixture(null); setAnalysis(null); setAnalysisError(""); }} disabled={analysisLoading}>Close analysis</button>
        </div>
      </div>}

      {showResponsible && <div className="modal-backdrop" role="presentation" onClick={() => setShowResponsible(false)}>
        <div className="responsible-modal" role="dialog" aria-modal="true" aria-labelledby="responsible-title" onClick={e => e.stopPropagation()}>
          <button className="modal-close icon-button" onClick={() => setShowResponsible(false)} aria-label="Close"><X size={18}/></button>
          <div className="modal-shield"><ShieldCheck size={25}/></div>
          <div className="eyebrow">A HEALTHIER APPROACH</div><h2 id="responsible-title">Keep the game in perspective.</h2>
          <p>BetWise AI provides statistical information, not guaranteed outcomes or instructions to bet. Even high-probability events can fail.</p>
          <ul><li><Check size={15}/> Set a budget before you start, and never chase losses.</li><li><Check size={15}/> Take breaks and avoid betting when stressed.</li><li><Check size={15}/> Treat every estimate as uncertain, not as a promise.</li><li><Check size={15}/> If gambling stops being enjoyable, step away and seek support.</li></ul>
          <button className="hero-button modal-done" onClick={() => setShowResponsible(false)}>I understand</button>
        </div>
      </div>}
    </main>
  );
}