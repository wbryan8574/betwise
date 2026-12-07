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
