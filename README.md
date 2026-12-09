# BetWise AI Football

BetWise AI is a football-only intelligence dashboard focused on verified fixtures, match analysis, probability estimates, historical context, selection tracking, and responsible decision-making.

## Football data sources

BetWise uses independent public sources instead of requiring an API-Sports key for football fixtures and recent-goals analysis.

| Source | Use | Coverage / limitation |
|---|---|---|
| [WorldCup26 Football API](https://worldcup26.ir/football-api) | Main public football fixtures, scores and competition catalogue | Only competitions exposed by its current catalogue; source freshness depends on its update process |
| [OpenLigaDB](https://www.openligadb.de/) | Additional Bundesliga fixtures and completed results | German Bundesliga feed; other competitions are not assumed |
| [OpenFootball](https://github.com/openfootball/football.json) | Secondary completed-result cross-check for selected major European leagues | Volunteer-maintained JSON files; not a guaranteed live-score feed |

Football competition support is being expanded beyond domestic leagues to include UEFA Champions League, Europa League and Conference League, plus international fixtures such as FIFA World Cup and qualifiers, UEFA Nations League and European Championship, international friendlies, Copa América, AFCON, Asian Cup and Gold Cup. Competition adapters are keyed by the provider's competition identifiers; a competition is shown only when the connected fixture source actually returns its events. The app merges duplicate fixture rows, records source provenance, flags conflicting final scores, and avoids counting the same date-and-score record twice in match-history samples. Match analysis exposes a per-team evidence report with raw records by source, usable unique matches, cross-source confirmations, excluded conflicts, and the latest usable result date. A source being reachable does not mean every league or match is covered.

The Football Charts public API is not integrated because its published no-key/free access is limited to trying or personal projects, and its terms state that apps and sites used by others require a commercial plan.

## Run locally

```bash
npm install
npm run dev
```

Open http://localhost:3000.

## Environment variables

Football fixtures and recent-goals analysis do not require `APISPORTS_KEY`.

The Betika odds board is intentionally fail-closed until Betika authorises a direct API or data-feed connection for this application. BetWise does not scrape Betika or call undocumented sportsbook endpoints. Betting slips remain disabled until verified, timestamped Betika prices are available.

## Data integrity

- No hard-coded preview fixtures are used as live events.
- Every fixture should carry source provenance where available.
- Source conflicts must be flagged rather than silently overwritten.
- Only completed matches with explicit final scores are used in recent-goals samples.
- Duplicate records from overlapping sources are counted once.
- If fewer than three completed matches per team are found, analysis is disabled.
- Source availability, coverage and update frequency can change. Check the source and timestamp before relying on a fixture.
- Odds and bookmaker markets are not supplied by these football data sources.

## Roadmap

1. Add independent source health checks and freshness monitoring.
2. Expand league-specific adapters only where public coverage and reuse terms are clear.
3. Add documented probability and risk models for the requested football markets.
4. Add historical model-performance tracking and data freshness indicators.
5. Add contextual evidence adapters for confirmed line-ups, injuries, suspensions, weather and schedule congestion, with source timestamps and explicit coverage gaps.
6. Expand football competition coverage only where source availability and reuse terms are clear.
7. Package the responsive web app as an installable Android experience (PWA first, then native wrapper if needed).

## Responsible use

BetWise AI does not guarantee outcomes or place bets. Estimates are uncertain, and users should never chase losses or stake money they cannot afford to lose.
