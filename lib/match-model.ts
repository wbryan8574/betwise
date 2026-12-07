export type TeamGoalSample = {
  goalsFor: number;
  goalsAgainst: number;
  venue?: "home" | "away" | "unknown";
  date?: number;
};

function mean(values: number[]) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

function weightedMean(values: TeamGoalSample[]) {
  if (!values.length) return null;
  const ordered = [...values].sort((a, b) => (b.date || 0) - (a.date || 0));
  const halfLife = 4;
  let weighted = 0;
  let totalWeight = 0;
  ordered.forEach((item, index) => {
    const weight = Math.pow(0.5, index / halfLife);
    weighted += item.goalsFor * weight;
    totalWeight += weight;
  });
  return totalWeight ? weighted / totalWeight : null;
}

function weightedRate(values: TeamGoalSample[], field: "goalsFor" | "goalsAgainst") {
  if (!values.length) return null;
  const ordered = [...values].sort((a, b) => (b.date || 0) - (a.date || 0));
  const halfLife = 4;
  let weighted = 0;
  let totalWeight = 0;
  ordered.forEach((item, index) => {
    const weight = Math.pow(0.5, index / halfLife);
    weighted += item[field] * weight;
    totalWeight += weight;
  });
  return totalWeight ? weighted / totalWeight : null;
}

function poisson(k: number, lambda: number) {
  let factorial = 1;
  for (let i = 2; i <= k; i++) factorial *= i;
  return (Math.pow(lambda, k) * Math.exp(-lambda)) / factorial;
}

export function analyseRecentGoals(home: TeamGoalSample[], away: TeamGoalSample[]) {
  const baseline = 1.35;
  const blend = (specific: number | null, pooled: number, count: number) => {
    const weight = count / (count + 5);
    return (specific ?? pooled) * weight + baseline * (1 - weight);
  };
  const homeHome = home.filter(x => x.venue === "home");
  const awayAway = away.filter(x => x.venue === "away");
  const homeAttack = blend(weightedRate(homeHome, "goalsFor"), weightedRate(home, "goalsFor") ?? mean(home.map(x => x.goalsFor)), homeHome.length || home.length);
  const homeDefence = blend(weightedRate(homeHome, "goalsAgainst"), weightedRate(home, "goalsAgainst") ?? mean(home.map(x => x.goalsAgainst)), homeHome.length || home.length);
  const awayAttack = blend(weightedRate(awayAway, "goalsFor"), weightedRate(away, "goalsFor") ?? mean(away.map(x => x.goalsFor)), awayAway.length || away.length);
  const awayDefence = blend(weightedRate(awayAway, "goalsAgainst"), weightedRate(away, "goalsAgainst") ?? mean(away.map(x => x.goalsAgainst)), awayAway.length || away.length);
  const lambdaHome = Math.max(0.15, Math.min(4.5, ((homeAttack + awayDefence) / 2) * 1.08));
  const lambdaAway = Math.max(0.15, Math.min(4.5, ((awayAttack + homeDefence) / 2) * 0.92));
  let hwins = 0, draws = 0, awins = 0, o15 = 0, o25 = 0, btts = 0, total = 0;
  for (let h = 0; h <= 10; h++) for (let a = 0; a <= 10; a++) {
    const p = poisson(h, lambdaHome) * poisson(a, lambdaAway);
    total += p;
    if (h > a) hwins += p; else if (h === a) draws += p; else awins += p;
    if (h + a >= 2) o15 += p;
    if (h + a >= 3) o25 += p;
    if (h > 0 && a > 0) btts += p;
  }
  const norm = (v: number) => v / total;
  const h = norm(hwins), d = norm(draws), a = norm(awins);
  const sampleMin = Math.min(home.length, away.length);
  const venueMin = Math.min(homeHome.length, awayAway.length);
  const limitations = [
    "Estimates use recent goals scored and conceded, not measured expected-goals (xG) data.",
    "Recent matches are weighted with a four-match half-life; venue-specific rates are used when available.",
    "The model assumes independent team goal counts and does not include line-ups, injuries, weather or tactical changes."
  ];
  if (sampleMin < 5) limitations.unshift("Fewer than five recent matches were available for at least one team.");
  if (venueMin < 3) limitations.unshift("Limited home/away-specific history; pooled results provide the fallback.");
  return {
    sampleSize: { home: home.length, away: away.length, homeVenue: homeHome.length, awayVenue: awayAway.length },
    expectedGoals: { home: Number(lambdaHome.toFixed(2)), away: Number(lambdaAway.toFixed(2)) },
    probabilities: { homeWin: h, draw: d, awayWin: a, homeOrDraw: h + d, awayOrDraw: d + a, over15: norm(o15), over25: norm(o25), btts: norm(btts) },
    confidence: sampleMin >= 8 && venueMin >= 3 ? "Moderate" : "Limited",
    limitations
  };
}
