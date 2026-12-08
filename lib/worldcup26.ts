const BASE_URL = "https://worldcup26.ir";

export type SoccerEvent = Record<string, any>;

export async function worldCupFetch(path: string) {
  const response = await fetch(BASE_URL + path, {
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
    headers: { Accept: "application/json" }
  });
  const payload = await response.json();
  if (!response.ok) throw new Error("WorldCup26 returned HTTP " + response.status);
  if (payload?.error) throw new Error(String(payload.error));
  return payload;
}

export function extractEvents(payload: any): SoccerEvent[] {
  const candidates = [
    payload?.events,
    payload?.data?.events,
    payload?.response,
    payload?.data?.response,
    payload?.items,
    payload?.data?.items
  ];
  return candidates.find(Array.isArray) ?? [];
}

export function eventTeams(event: SoccerEvent) {
  const competition = event?.competitions?.[0] ?? event?.competition ?? {};
  const competitors = competition?.competitors ?? event?.competitors ?? [];
  const home = competitors.find((item: any) => item.homeAway === "home" || item.side === "home");
  const away = competitors.find((item: any) => item.homeAway === "away" || item.side === "away");
  return { competition, home, away };
}

export function teamName(team: any): string {
  return team?.team?.displayName ?? team?.team?.name ?? team?.displayName ?? team?.name ?? "";
}

export function teamId(team: any): string | undefined {
  const id = team?.team?.id ?? team?.id;
  return id === undefined || id === null ? undefined : String(id);
}

export function teamLogo(team: any): string | undefined {
  const direct = team?.team?.logo ?? team?.logo;
  if (direct) return direct;
  const logos = team?.team?.logos ?? team?.logos;
  return Array.isArray(logos) ? logos[0]?.href ?? logos[0]?.url : undefined;
}

export function teamGoals(team: any): number | null {
  const raw = team?.score?.value ?? team?.score?.displayValue ?? team?.score?.raw ?? team?.score;
  if (raw === undefined || raw === null || raw === "") return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

export function eventDate(event: SoccerEvent): string {
  return event?.date ?? event?.competitions?.[0]?.date ?? "";
}

export function eventState(event: SoccerEvent): string {
  const status = event?.status?.type ?? event?.status ?? {};
  if (status?.completed === true || status?.state === "post") return "post";
  if (status?.state === "in") return "in";
  if (status?.state === "pre") return "pre";
  const name = String(status?.name ?? status?.description ?? "").toLowerCase();
  if (name.includes("final") || name.includes("full time")) return "post";
  if (name.includes("live") || name.includes("half")) return "in";
  return "pre";
}

export function eventStatus(event: SoccerEvent): string {
  const state = eventState(event);
  if (state === "post") return "FT";
  if (state === "in") return "LIVE";
  return "NS";
}

export function normalizeTeamName(value: string): string {
  return value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");
}


const OPENFOOTBALL_LEAGUES: Record<string, string> = {
  "eng.1": "en.1",
  "esp.1": "es.1",
  "ger.1": "de.1",
  "de.1": "de.1",
  "ita.1": "it.1",
  "fra.1": "fr.1",
  "ned.1": "nl.1",
  "por.1": "pt.1"
};

export function openFootballCode(leagueSlug: string): string | undefined {
  const exact = OPENFOOTBALL_LEAGUES[leagueSlug.toLowerCase()];
  if (exact) return exact;
  const slug = leagueSlug.toLowerCase();
  if (slug.includes("eng") || slug.includes("premier")) return "en.1";
  if (slug.includes("esp") || slug.includes("laliga") || slug.includes("la-liga")) return "es.1";
  if (slug.includes("ger") || slug.includes("bundes")) return "de.1";
  if (slug.includes("ita") || slug.includes("serie-a")) return "it.1";
  if (slug.includes("fra") || slug.includes("ligue-1")) return "fr.1";
  return undefined;
}

export function currentFootballSeason(now = new Date()): string {
  const year = now.getUTCFullYear();
  const start = now.getUTCMonth() >= 6 ? year : year - 1;
  return start + "-" + String(start + 1).slice(-2);
}

export async function openFootballFetch(leagueSlug: string) {
  const code = openFootballCode(leagueSlug);
  if (!code) return [];
  const season = currentFootballSeason();
  const url = "https://raw.githubusercontent.com/openfootball/football.json/master/" + season + "/" + code + ".json";
  const response = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
    headers: { Accept: "application/json" }
  });
  if (!response.ok) return [];
  const payload = await response.json();
  return Array.isArray(payload?.matches) ? payload.matches : [];
}

export async function openLigaFetch() {
  const response = await fetch("https://api.openligadb.de/getmatchdata/bl1", {
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
    headers: { Accept: "application/json" }
  });
  if (!response.ok) throw new Error("OpenLigaDB returned HTTP " + response.status);
  const payload = await response.json();
  return Array.isArray(payload) ? payload : [];
}

export function canonicalTeamName(value: string): string {
  return normalizeTeamName(value)
    .replace(/(footballclub|soccerclub|club|fc|afc|cf|sc|ac|calcio)$/g, "");
}

export function openFootballSample(
  matches: any[],
  requestedTeam: string
): { date: number; goalsFor: number; goalsAgainst: number; venue: "home" | "away" }[] {
  const wanted = canonicalTeamName(requestedTeam);
  const samples: { date: number; goalsFor: number; goalsAgainst: number; venue: "home" | "away" }[] = [];
  for (const match of matches) {
    const home = String(match?.team1 ?? "");
    const away = String(match?.team2 ?? "");
    const isHome = canonicalTeamName(home) === wanted;
    const isAway = canonicalTeamName(away) === wanted;
    if (!isHome && !isAway) continue;
    const score = match?.score?.ft;
    if (!Array.isArray(score) || score.length < 2) continue;
    const homeGoals = Number(score[0]);
    const awayGoals = Number(score[1]);
    if (!Number.isFinite(homeGoals) || !Number.isFinite(awayGoals)) continue;
    const timestamp = new Date(String(match.date || "") + "T12:00:00Z").getTime();
    if (!Number.isFinite(timestamp) || timestamp >= Date.now()) continue;
    samples.push({
      date: timestamp,
      goalsFor: isHome ? homeGoals : awayGoals,
      goalsAgainst: isHome ? awayGoals : homeGoals,
      venue: isHome ? "home" : "away"
    });
  }
  return samples.sort((a, b) => b.date - a.date);
}
