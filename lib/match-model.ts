export type TeamGoalSample = { goalsFor: number; goalsAgainst: number };

function mean(values: number[]) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
}

function poisson(k: number, lambda: number) {
  let factorial = 1;
  for (let i = 2; i <= k; i++) factorial *= i;
  return (Math.pow(lambda, k) * Math.exp(-lambda)) / factorial;
}

export function analyseRecentGoals(home: TeamGoalSample[], away: TeamGoalSample[]) {
  const baseline = 1.35;
  const hw = home.length / (home.length + 5);
  const aw = away.length / (away.length + 5);
  const blend = (values: number[], weight: number) => mean(values) * weight + baseline * (1 - weight);
  const homeAttack = blend(home.map(x => x.goalsFor), hw);
  const homeDefence = blend(home.map(x => x.goalsAgainst), hw);
  const awayAttack = blend(away.map(x => x.goalsFor), aw);
  const awayDefence = blend(away.map(x => x.goalsAgainst), aw);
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
  const limitations = [
    "Estimates use recent goals scored and conceded, not measured expected-goals (xG) data.",
    "The model assumes independent team goal counts and applies a simplified home advantage.",
    "Line-ups, injuries, weather, tactical changes and other match conditions are not included."
  ];
  if (sampleMin < 5) limitations.unshift("Fewer than five recent matches were available for at least one team.");
  return {
    sampleSize: { home: home.length, away: away.length },
    expectedGoals: { home: Number(lambdaHome.toFixed(2)), away: Number(lambdaAway.toFixed(2)) },
    probabilities: { homeWin: h, draw: d, awayWin: a, homeOrDraw: h + d, awayOrDraw: d + a, over15: norm(o15), over25: norm(o25), btts: norm(btts) },
    confidence: sampleMin >= 8 ? "Moderate" : "Limited",
    limitations
  };
}
