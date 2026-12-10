# RexiChip

> Continued from [chenpaz123/dogsearch](https://github.com/chenpaz123/dogsearch) (full history, except a credentials file removed from it). The upgrade plan lives in [`plans/`](plans/).

A Node.js server with Express framework for streamlining show registration and verification of Brucella and rabies vaccinations through secure data integration, removing the need for manual on-site inspection.

## Installation

```bash
npm install
```

Put the Firebase service account at `src/firebase/key.json` (or set `FIREBASE_SERVICE_ACCOUNT` to its JSON),
and set `MANAGER_EMAILS` (comma-separated) to the emails allowed to manage shows.

## Usage

```bash
npm run dev
```

Then open http://localhost:3000 (the server also serves the pages in `public/`).

## Authors and acknowledgment

[Chen Paz](https://github.com/chenpaz123)
