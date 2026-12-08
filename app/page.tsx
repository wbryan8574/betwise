"use client";

import { useEffect, useMemo, useState } from "react";
import BetikaBoard from "@/components/betika-board";
import PerformanceHistory from "@/components/performance-history";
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
};

type AnalysisHistoryItem = { fixture: Fixture; analysis: MatchAnalysis; generatedAt: string };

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
  const [fixtureRefresh, setFixtureRefresh] = useState(0);

  useEffect(() => {
    try { const saved = window.localStorage.getItem("betwise-analysis-history"); if (saved) setAnalysisHistory(JSON.parse(saved)); } catch { /* Ignore invalid local history. */ }
  }, []);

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
    if (sport !== "Football") {
      setConnected(false);
      setLoading(false);
      setFixtures([]);
      setMessage(sport + " fixture data is not connected yet. Betika market availability is shown on the Selections page.");
      return;
    }
    let alive = true;
    setLoading(true);
    fetch("/api/fixtures", { cache: "no-store" })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || "The football data provider is unavailable.");
        return data;
      })
      .then(data => {
        if (!alive) return;
        const hasLiveProviderData = Boolean(data.configured && (data.provider === "WorldCup26" || data.provider === "Multi-source") && Array.isArray(data.fixtures));
        setConnected(hasLiveProviderData);
        if (hasLiveProviderData) {
          setFixtures(data.fixtures);
          setMessage(data.fixtures.length ? "Multi-source · " + (data.count ?? data.fixtures.length) + " fixtures returned for " + (data.date || "today") + ". Sources: " + (Array.isArray(data.sources) ? data.sources.join(", ") : "WorldCup26") : "WorldCup26 is connected, but no fixtures were returned for this date window.");
        } else {
          setFixtures([]);
          setMessage(data.message || "No verified football fixtures are currently available from WorldCup26.");
        }
      })
      .catch(error => {
        if (!alive) return;
        setConnected(false);
        setFixtures([]);
        setMessage(error instanceof Error ? error.message : "Unable to load verified football fixtures.");
      })
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [sport, fixtureRefresh]);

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
            { name: "Selection", icon: Check },
            { name: "Discover", icon: Compass },
            { name: "My analysis", icon: Activity },
            { name: "Performance", icon: Trophy }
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
            <div className={connected ? "data-status connected" : "data-status"}><span className="status-dot"/>{connected ? "Multi-source data connected" : "No verified data feed"}</div>
            <button className="icon-button notification" aria-label="Notifications"><Bell size={18}/><i/></button>
            <div className="top-avatar">BW</div>
          </div>
        </header>

        <div className="content">
          <div className="welcome-row">
            <div>
              <div className="eyebrow"><span className="eyebrow-line"/> {new Intl.DateTimeFormat("en-KE", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Nairobi" }).format(new Date()).toUpperCase()}</div>
              <h1>{activeNav === "Overview" ? <>See the game <span>clearly.</span></> : activeNav === "Match centre" ? <>Your <span>match centre.</span></> : activeNav === "Selection" ? <>Your <span>selections.</span></> : activeNav === "Discover" ? <>Understand the <span>game.</span></> : activeNav === "Performance" ? <>Your <span>track record.</span></> : <>Your <span>analysis.</span></>}</h1>
              <p className="intro">{activeNav === "Overview" ? "A live snapshot of fixtures, markets and your sports workspace." : activeNav === "Match centre" ? "Browse upcoming fixtures and available markets from connected providers." : activeNav === "Selection" ? "Three separate slips, each built from fresh, verified upcoming markets." : activeNav === "Discover" ? "Learn how BetWise evaluates markets, evidence and uncertainty." : activeNav === "Performance" ? "See how your saved selections have performed over time." : "Review the match analyses you have run and their supporting evidence."}</p>
            </div>
            <div className={connected ? "data-status connected" : "data-status"}><span className="status-dot"/>{connected ? "Multi-source connected" : "Football data unavailable"}</div>
          </div>

          {activeNav === "Overview" && <>
            <div className="sport-tabs">
              {sports.map(item => <button key={item} onClick={() => setSport(item)} className={sport === item ? "sport-tab selected" : "sport-tab"}>{item}</button>)}
            </div>
            <div className="insight-grid">
              <div className="insight-card"><div className="insight-card-top"><div className="insight-card-icon"><Trophy size={19}/></div><span>FIXTURES</span></div><h3>{connected ? visibleFixtures.length : "Unavailable"} available</h3><p>{connected ? "Verified football fixtures and results returned for the next seven days." : "Fixtures are loaded from WorldCup26 when verified competition data is available."}</p></div>
              <div className="insight-card"><div className="insight-card-top"><div className="insight-card-icon amber"><Activity size={19}/></div><span>ANALYSIS</span></div><h3>{analysisHistory.length} saved analyses</h3><p>Analyses you run are kept in this browser so you can review the estimates later.</p></div>
              <div className="insight-card"><div className="insight-card-top"><div className="insight-card-icon violet"><ShieldCheck size={19}/></div><span>DATA QUALITY</span></div><h3>{connected ? "Multiple sources connected" : "No verified feed"}</h3><p>BetWise uses stored competition data and does not invent missing results.</p></div>
            </div>
            <section className="hero-panel">
              <div className="hero-content">
                <div className="hero-kicker"><Sparkles size={14}/> THE BETWISE EDGE</div>
                <h2>Less guesswork.<br/><em>More understanding.</em></h2>
                <p>Explore match context, compare available markets and understand what drives each risk rating.</p>
                <button className="hero-button" onClick={() => setActiveNav("Match centre")}>Open match centre <span>↗</span></button>
              </div>
              <div className="hero-visual" aria-hidden="true"><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="hero-ball"><Activity size={44} strokeWidth={1.25}/></div><div className="float-chip chip-top"><span className="chip-dot"/> DATA-LED INSIGHTS</div><div className="float-chip chip-bottom"><Gauge size={15}/> Risk, explained</div><div className="visual-grid"/></div>
              <div className="hero-index">01 <span>/ 03</span></div>
            </section>
            <div className="section-heading"><div><div className="eyebrow">RECENT ACTIVITY</div><h2>Latest analyses</h2></div><button className="text-button" onClick={() => setActiveNav("My analysis")}>View analysis history <span>→</span></button></div>
            {analysisHistory.length ? <div className="fixture-list">{analysisHistory.slice(0, 3).map(item => <article className="fixture-card" key={item.fixture.id}><div className="fixture-league"><span>{item.fixture.league}</span><span className="league-country">{item.analysis.confidence} evidence</span></div><div className="teams"><div className="team"><strong>{item.fixture.home}</strong></div><div className="match-time">VS</div><div className="team team-away"><strong>{item.fixture.away}</strong></div></div><div className="fixture-insight"><div className="insight-icon"><Activity size={16}/></div><div><strong>Home {Math.round(item.analysis.probabilities.homeWin * 100)}% · Draw {Math.round(item.analysis.probabilities.draw * 100)}% · Away {Math.round(item.analysis.probabilities.awayWin * 100)}%</strong><small>{new Date(item.generatedAt).toLocaleString("en-KE")}</small></div></div></article>)}</div> : <div className="betika-empty"><strong>No analyses yet</strong><p>Open Match centre and select Analyse on a fixture to create your first analysis.</p><button className="hero-button" onClick={() => setActiveNav("Match centre")}>Browse fixtures</button></div>}
          </>}

          {activeNav === "Match centre" && <>
            <div className="sport-tabs">{sports.map(item => <button key={item} onClick={() => setSport(item)} className={sport === item ? "sport-tab selected" : "sport-tab"}>{item}</button>)}</div>
            <div className="section-heading"><div><div className="eyebrow">FIXTURE DATA</div><h2>Upcoming fixtures · next 7 days <span className="live-pill">{connected ? "WORLD CUP 26 DATA" : "DATA UNAVAILABLE"}</span></h2></div></div>
            <div className="fixture-toolbar">
              <div className="feed-note"><span className="status-dot"/>{connected ? "WorldCup26 + OpenLigaDB fixtures; OpenFootball history cross-check" : "Verified football feed unavailable"}</div>
              <div className="fixture-actions">
                <div className="search-box"><Search size={16}/><input placeholder="Search teams or leagues" value={search} onChange={e => setSearch(e.target.value)}/></div>
                <button className="analyse-button" onClick={() => setFixtureRefresh(value => value + 1)} disabled={loading}>{loading ? "Refreshing…" : "Refresh"} <span>↻</span></button>
              </div>
            </div>
            <div className="fixture-list">
              {loading ? <div className="empty-state"><div className="loader"/><p>Loading match data…</p></div> : visibleFixtures.length ? visibleFixtures.map(fixture => <article className="fixture-card" key={fixture.id}>
                <div className="fixture-league"><span className="league-symbol">{fixture.country.slice(0, 1)}</span><span>{fixture.league}</span><span className="league-country">{fixture.country}</span></div>
                <div className="teams"><div className="team"><div className="team-badge">{fixture.homeLogo ? <img src={fixture.homeLogo} alt="" /> : initials(fixture.home)}</div><strong>{fixture.home}</strong></div><div className="match-time">{fixture.status === "NS" ? localTime(fixture.date) : fixture.status === "LIVE" || fixture.status === "1H" || fixture.status === "2H" ? <><i className="live-dot"/>{fixture.elapsed ?? ""}&apos;</> : `${fixture.homeGoals ?? 0} : ${fixture.awayGoals ?? 0}`}<small>{fixture.status === "NS" ? "KICK-OFF" : fixture.status}</small></div><div className="team team-away"><strong>{fixture.away}</strong><div className="team-badge">{fixture.awayLogo ? <img src={fixture.awayLogo} alt="" /> : initials(fixture.away)}</div></div></div>
                <div className="fixture-insight"><div className="insight-icon"><Activity size={16}/></div><div><strong>{fixture.verification === "source-conflict" ? "Source disagreement detected" : fixture.verification === "cross-checked" ? "Fixture cross-checked" : connected ? "Analysis requires history check" : "Analysis requires verified history"}</strong><small>{fixture.sources?.join(" + ") || "Source not reported"}{fixture.dataWarning ? " · " + fixture.dataWarning : ""}</small></div></div>
                <button className="analyse-button" onClick={() => analyzeFixture(fixture)}>Analyse <span>↗</span></button>
              </article>) : <div className="empty-state"><Search size={22}/><p>No fixtures match this search.</p></div>}
            </div>
            <p className="feed-note"><span className="status-dot"/>{message}</p>
          </>}

          {activeNav === "Selection" && <>
            <div className="section-heading">
              <div>
                <div className="eyebrow">BETWISE SELECTIONS</div>
                <h2>Three separate slips</h2>
                <p className="betika-subtitle">Each slip contains up to 15 selections. No odds are displayed. Incomplete slips are clearly marked PASS rather than padded with unverified picks.</p>
              </div>
            </div>
            <BetikaBoard view="selections" />
          </>}

          {activeNav === "Discover" && <>
            <div className="section-heading"><div><div className="eyebrow">LEARNING CENTRE</div><h2>How to read a match</h2></div></div>
            <div className="insight-grid">
              <div className="insight-card"><div className="insight-card-top"><div className="insight-card-icon"><Gauge size={19}/></div><span>01 / PROBABILITY</span></div><h3>Understand likelihood</h3><p>Probability estimates describe how often an outcome might occur under a model. They are not promises about a single match.</p></div>
              <div className="insight-card"><div className="insight-card-top"><div className="insight-card-icon amber"><Activity size={19}/></div><span>02 / RISK CONTEXT</span></div><h3>Check what can change</h3><p>Line-ups, injuries, schedule congestion, weather and small samples can make a forecast less reliable.</p></div>
              <div className="insight-card"><div className="insight-card-top"><div className="insight-card-icon violet"><Clock3 size={19}/></div><span>03 / DATA FRESHNESS</span></div><h3>Check the timestamp</h3><p>Old or missing data should reduce confidence. Always verify fixtures and market availability with the bookmaker.</p></div>
            </div>
            <div className="section-heading lower-heading"><div><div className="eyebrow">RESEARCH SOURCES & ROADMAP</div><h2>Evidence, not just predictions</h2><p className="betika-subtitle">Connected sources are distinguished from candidate integrations. BetWise must never present a source as live until its data has actually been retrieved and checked.</p></div></div>
            <div className="fixture-list">
              {[
                ["WorldCup26 Football API","Primary public fixture and completed-score feed. Coverage depends on its current competition catalogue.","https://worldcup26.ir/football-api","Fixture and results data"],
                ["OpenFootball","Independent, community-maintained football results used as a historical cross-check. Not a live odds or confirmed lineup feed.","https://github.com/openfootball/football.json","Historical results"],
                ["OpenLigaDB","Additional German Bundesliga fixture and result records. Used only for relevant German competition analysis.","https://www.openligadb.de/","Bundesliga results"],
                ["OddsRelay · Betika Kenya","Connected bookmaker-market feed for available Betika Kenya prices. Prices can change and are not official Betika API data.","","Connected · bookmaker markets"],
                ["Soccer Data API","Candidate integration, not connected. Its documented endpoints cover line-ups, injuries, suspensions, xG and match events, but require an API key and league-by-league coverage checks.","https://soccer-data.co/docs/introduction","Candidate · API key required"],
                ["Open-Meteo","Candidate integration, not connected. Could add venue-weather context after reliable stadium coordinates are available. Free access is for non-commercial use and requires attribution.","https://open-meteo.com/en/docs","Candidate · venue coordinates required"]
              ].map(([name,description,url,role]) => <article className="fixture-card" key={name}><div className="fixture-league"><strong>{name}</strong><span className="league-country">{role}</span></div><p>{description}</p>{url ? <a className="text-button" href={url} target="_blank" rel="noreferrer">Open source ↗</a> : <span className="feed-note">Connected through the configured server-side feed</span>}</article>)}
            </div>
            <div className="analysis-caveat"><strong>How evidence is weighed</strong><p>Independent feeds are cross-checked, duplicate records are not counted twice, and conflicting scores are excluded from the model sample. The analysis reports source counts, corroborated records, conflicts and the date of the latest usable result. Missing information is shown as a gap, not filled with a guess.</p></div>
            <div className="section-heading lower-heading"><div><div className="eyebrow">MARKET GUIDE</div><h2>Common football markets</h2></div></div>
            <div className="fixture-list">
              {[
                ["Double chance","Covers two of the three standard match results: home or draw (1X), away or draw (X2), or either team to win (12)."],
                ["Goals over / under","Predicts whether the total goals in a match will be above or below a stated line, such as 1.5 or 2.5."],
                ["Both teams to score","A Yes selection requires both teams to score at least one goal. A No selection means at least one team scores zero."],
                ["Match winner","Selects the home win, draw or away win in regular time, subject to the bookmaker's market rules."],
                ["Half-time / full-time","Predicts the result at half-time and at the end of regular time. The exact combination must be correct."]
              ].map(([title, description]) => <article className="fixture-card" key={title}><div className="fixture-league"><strong>{title}</strong></div><p>{description}</p></article>)}
            </div>
            <div className="analysis-caveat"><strong>How BetWise currently analyses football</strong><p>The current football model combines completed results from WorldCup26, OpenFootball and OpenLigaDB where competition coverage overlaps, then removes duplicate match records before modelling. It does not yet include confirmed line-ups, injuries, measured expected-goals data or every bookmaker market. Other sports need their own verified data and sport-specific models before analysis is enabled.</p></div>
          </>}

          {activeNav === "Performance" && <PerformanceHistory />}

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

          <footer><span>BETWISE AI <b>·</b> BUILT FOR CLARITY</span><span>Probabilities are estimates, not promises. Bet responsibly.</span></footer>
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