# RexiChip

> Continued from [chenpaz123/dogsearch](https://github.com/chenpaz123/dogsearch) (full history, except a credentials file removed from it). The upgrade plan lives in [`plans/`](plans/).

A Next.js (App Router, TypeScript) app for streamlining show registration and verification of Brucella and rabies vaccinations through secure data integration, removing the need for manual on-site inspection.

## Installation

```bash
npm install
```

Put the Firebase service account at `src/firebase/key.json` (or set `FIREBASE_SERVICE_ACCOUNT` to its JSON),
and set `MANAGER_EMAILS` (comma-separated) to the emails allowed to manage shows.
Set `FIREBASE_WEB_API_KEY` to the browser Firebase key: the pages load their config from `/scripts/firebaseconfig.json`,
which the server builds from `public/scripts/firebaseconfig.example.json` plus that key (the key is never committed).
Do not create `public/scripts/firebaseconfig.json` locally: `next dev` fails on the clash and `next start` would serve it instead of the env key.
For local dev you can put these in `.env.local` instead (gitignored).

## Usage

```bash
npm run dev
```

Then open http://localhost:3000. `/` still redirects to the old static site in `public/`; the new UI is at `/he` and `/en`.
The API routes (`app/*/route.ts`) keep the exact paths the old pages call.

Checks: `npm test`, `npm run lint`, `npm run typecheck`, `npm run build`.

## Authors and acknowledgment

[Chen Paz](https://github.com/chenpaz123)
