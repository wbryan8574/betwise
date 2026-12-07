# BetWise AI

BetWise AI is a sports intelligence dashboard focused on transparent match analysis, probability estimates, historical context, and responsible decision-making.

## Current foundation

- Responsive Next.js dashboard with sport and market navigation
- Football fixtures API route for API-Sports
- Provider-key isolation on the server (never expose the API key to the browser)
- Preview mode when the provider key is not configured
- Responsible-play information and uncertainty-first product language

## Run locally

```bash
npm install
npm run dev
```

Open http://localhost:3000.

## Environment variables

Create `.env.local`:

```bash
APISPORTS_KEY=your_api_sports_key
```

Add the same key in Vercel Project Settings → Environment Variables for Production, Preview, and Development. Keep it server-only. Do not prefix it with `NEXT_PUBLIC_`.

The football fixtures endpoint uses API-Sports v3:
`GET https://v3.football.api-sports.io/fixtures?date=YYYY-MM-DD`.

## Data integrity

The dashboard explicitly labels preview data until a provider is connected. It must not present placeholder fixtures, fabricated statistics, or sample probabilities as live data. Probability estimates and risk labels will only be shown when supported by sourced data and a documented model.

## Roadmap

1. Connect API-Sports and verify live fixture responses.
2. Add fixture detail pages, form and head-to-head context.
3. Add documented probability and risk models for the requested football markets.
4. Add historical model-performance tracking and data freshness indicators.
5. Extend data adapters sport by sport.
6. Package the responsive web app as an installable Android experience (PWA first, then native wrapper if needed).

## Responsible use

BetWise AI does not guarantee outcomes or place bets. Estimates are uncertain, and users should never chase losses or stake money they cannot afford to lose.