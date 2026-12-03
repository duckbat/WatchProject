<div align="center">

<img src="public/logo.svg" width="96" alt="DuckWatch logo: a rubber duck wearing a watch around its neck">

# DuckWatch

**What is a watch worth today?** Market prices for 40,757 watch references, gathered from classifieds, forums, shops and auction houses, plus your own collection and price history.

[![CI](https://github.com/duckbat/DuckWatch/actions/workflows/ci.yml/badge.svg)](https://github.com/duckbat/DuckWatch/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![React 19](https://img.shields.io/badge/React_19-20232A?logo=react&logoColor=61DAFB)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare_Workers-F38020?logo=cloudflare&logoColor=white)
![D1 + Drizzle](https://img.shields.io/badge/D1_%2B_Drizzle-C5F74F?logo=drizzle&logoColor=black)

![DuckWatch home page](docs/screenshot.png)

</div>

## Features

- 🔎 **Search first**: 40,757 references across 224 brands, grouped by dial variant, ranked by how much market data exists.
- 📈 **Market price per watch**: median of asking and sold prices across 20+ sources, with outliers and cross-posts removed, plus a chart per source.
- 🕰️ **Price history**: every listing ever seen is kept, and each watch's market price is recorded per day, so last year's price is one query away.
- 🌍 **Regions and currencies**: Europe, US and Asia by seller location; ECB exchange rates, with the original price always kept.
- 🏷️ **New vs used**: shop prices, MSRP and second-hand prices kept apart, and prices per dial.
- 🗂️ **Your records**: owned watches, saved prices, favourites and JSON export, private to your account.
- 🔖 **Save from anywhere**: a bookmarklet that saves listings from Chrono24, Facebook groups or eBay sold searches.

## How it works

```mermaid
flowchart LR
  U[Browser] --> W[Cloudflare Worker<br/>vinext + API routes]
  C[Cron · every 5 min] --> W
  W -->|first visit or data older than 1 day| S[Collectors<br/>eBay · Nordic classifieds · forums · shops · auctions]
  S --> W
  W <--> D[(Cloudflare D1)]
```

- **Popular watches** (66 references) are refreshed once a day by the cron.
- **Every other watch** is fetched the first time someone opens it, stored, and refreshed at most once a day after that.
- **Prices are public**: anyone can search and open watches. An account (GitHub or Google via Auth.js; the first sign-in creates it) adds saving, favourites, import and export, scoped to that user.

Sources, matching rules, storage layout and the full API: **[PRICE-DATA.md](PRICE-DATA.md)**.

## Tech stack

| | |
| --- | --- |
| **App** | React 19 · TypeScript · [vinext](https://github.com/cloudflare/vinext) (Next.js app router on Vite) |
| **Backend** | Cloudflare Workers · cron trigger · Zod-validated JSON API |
| **Data** | Cloudflare D1 (SQLite) · Drizzle ORM · daily backup to R2 |
| **Auth** | Auth.js (`@auth/core`) · GitHub and Google OAuth · JWT sessions |
| **Quality** | Node tests · ESLint · Prettier · GitHub Actions (CI, deploy, backup) |

## Quick start

```sh
npm ci
cp .env.example .dev.vars      # optional locally: AUTH_SECRET, OAuth and eBay keys
npm run db:migrate:local
npm run dev                    # http://localhost:5173
```

In development the sign-in dialog also has a **Local development account**, and a built-in development secret is used when `AUTH_SECRET` is unset, so no OAuth app is needed.

<details>
<summary><b>All commands</b></summary>

| Command | Purpose |
| --- | --- |
| `npm test` | Collectors, matching, storage, refresh plan, record ownership, request limits |
| `npm run lint` · `npm run lint:backend` | ESLint |
| `npm run typecheck` · `npm run typecheck:backend` | TypeScript |
| `npm run format` | Prettier |
| `npm run preview` | Production build on local Wrangler |
| `npm run db:generate` | Migration after a schema change |
| `npm run ebay:check` | Test eBay keys without printing them |
| `curl localhost:5173/cdn-cgi/handler/scheduled` | Run one cron step locally |

</details>

## Deploy

```sh
npx wrangler login
npx wrangler d1 create duckwatch            # put the id in wrangler.jsonc
npx wrangler d1 migrations apply DB --remote
npm run deploy
```

<details>
<summary><b>Secrets, OAuth and CI/CD</b></summary>

```sh
npx wrangler secret put AUTH_SECRET           # openssl rand -base64 33
npx wrangler secret put AUTH_GITHUB_ID
npx wrangler secret put AUTH_GITHUB_SECRET
npx wrangler secret put AUTH_ALLOWED_EMAILS   # comma-separated; empty = anyone can sign in
# optional: AUTH_GOOGLE_ID, AUTH_GOOGLE_SECRET, REFRESH_TOKEN, EBAY_CLIENT_ID, EBAY_CLIENT_SECRET
```

- **OAuth callback URLs**: `https://<domain>/api/auth/callback/github` (and `/google`).
- **Custom domain**: Worker → *Settings → Domains & Routes* in the Cloudflare dashboard.
- **CI** (`ci.yml`) runs on every push: backend lint, types, tests, audit, migrations, build and deploy dry run.
- **Deploy** (`deploy.yml`) runs after green CI on `main`. Enable it with the repository variable `DEPLOY_ENABLED=true` and the secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
- **Backup** (`backup.yml`) exports D1 to R2 every day. Enable it with `BACKUP_ENABLED=true` after `npx wrangler r2 bucket create duckwatch-backups`.
- Every variable is listed in [`.env.example`](.env.example). The Workers Paid plan is recommended: one price collection makes about 40 outbound requests.

</details>

## Project layout

```
app/          UI entry, styles and API routes (app/api/**/route.ts)
components/   UI components
lib/          catalog · collectors (one file per source) · market archive · server helpers
db/           Drizzle schema and migrations
worker/       Worker entry: fetch + scheduled
tests/        Node tests with fixtures and an in-memory D1
```

## Status

Personal project, in active development. It builds and runs locally; the Cloudflare deployment, OAuth sign-in and CI/CD workflows have not run in production yet. Several sites block automated access (Chrono24, Phillips, Facebook), and eBay sold prices need eBay's approval. Catalog data: [Timepiecepedia](https://github.com/timepiecepedia/timepiecepedia-data) (CC0); watch photos are hosted externally.
