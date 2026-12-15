# RexiChip P0 — Next.js foundation: design (gated)

Architect: Opus subagent, 2026-12-10. Gated by the conductor. Amendments at the top win over the body.

## Conductor amendments (read first)
- A1. **ESLint 9, not 10**: `eslint@^9`. Proven setup in friezura with Next 16.5.1 (ESLint 10 hit a peer conflict in eslint-config-next's plugins). Verified: eslint-config-next 16.5.1 peers `eslint >=9`, `typescript >=4.8.4 <6.1.0`.
- A2. Versions verified with `npm view` today: next 16.5.1, react/react-dom 19.3.1, tailwindcss + @tailwindcss/postcss 4.3.3, typescript 5.9.3, @types/jest 30.0.0, jest 30.5.2 (already installed).
- A3. Decisions (P0 = no behavior change): **keep** `/ocr` and `/addshow` (parity; their exposure is noted for P1). **Drop CORS** (no cross-origin caller). **No writes to production Firestore** in any check.
- A4. No real credentials exist in the build sandbox. For the baseline and `next start`, use the same **fake** service account as `src/server.load.test.js`, on both servers. Firestore-backed routes will return their error shape; diff those as-is. Real-data checks happen later on the Vercel preview, after Chen adds env vars.

## 1. File layout
Add:
```
app/globals.css                    # @import "tailwindcss";
app/[lang]/layout.tsx              # root layout: <html lang dir>, header, toggle
app/[lang]/page.tsx                # placeholder home: dict text + links to old /pages/*.html
app/[lang]/locale-toggle.tsx       # "use client" he/en toggle
app/getallshows/route.ts
app/addDogToShow/route.ts          # case matters
app/visitordata/route.ts
app/createshow/route.ts
app/updateshow/route.ts
app/deleteshow/route.ts
app/addshow/route.ts
app/ocr/route.ts
lib/i18n.ts, lib/i18n.test.ts
lib/dictionaries/he.json, lib/dictionaries/en.json
next.config.ts, tsconfig.json (create-next-app 16.5.1 template), postcss.config.mjs,
eslint.config.mjs, jest.config.js, .github/workflows/ci.yml
plans/upgrade/parity-checklist.md  # one section per old flow
```
`app/` at repo root (Next then ignores `src/app`). `next-env.d.ts` is generated and gitignored.

Modify: package.json/lock (§2); `src/firebase/firebase.js`, `src/utils/ocr.js`, `src/middleware/requireManager.js` (§4); `src/middleware/requireManager.test.js` (§8); `git mv src/server.load.test.js src/load.test.js` (§8); `.gitignore` add `.next/`, `next-env.d.ts`, `*.tsbuildinfo`, `.vercel`, `.env*`; README (dev = Next, `/` still old home, new UI at `/he` `/en`, `.env.local`).

Delete: `src/server.js`, `src/app.js`, `src/routers/{dogs,manger,ocr,shows,visitor}.js`, `"main"` in package.json.

Untouched: `src/controllers/*`, `src/utils/*` except ocr.js, `public/**`, `scripts/find-orphan-dogs.js`, `*.traineddata`, `Raspberry Pi File.py`, `vercel.json`.

tsconfig:
```json
{ "compilerOptions": { "target": "ES2017", "lib": ["dom","dom.iterable","esnext"], "allowJs": true, "skipLibCheck": true, "strict": true, "noEmit": true, "esModuleInterop": true, "module": "esnext", "moduleResolution": "bundler", "resolveJsonModule": true, "isolatedModules": true, "jsx": "react-jsx", "incremental": true, "plugins": [{ "name": "next" }], "paths": { "@/*": ["./*"] } },
  "include": ["next-env.d.ts","**/*.ts","**/*.tsx",".next/types/**/*.ts",".next/dev/types/**/*.ts","**/*.mts"], "exclude": ["node_modules"] }
```

## 2. package.json
Remove deps `express`, `cors`; devDep `nodemon`; `overrides.nodemon`. Keep overrides `glob`, `test-exclude`, `jwks-rsa → jose ^5.10.0`. Keep `dotenv`, `firebase-admin`, `moment`, `tesseract.js`, `node-fetch`.
Add deps (exact): `next 16.5.1`, `react 19.3.1`, `react-dom 19.3.1`.
Add devDeps: `typescript ^5.9.3`, `@types/node ^22`, `@types/react ^19`, `@types/react-dom ^19`, `@types/jest ^30.0.0`, `tailwindcss 4.3.3`, `@tailwindcss/postcss 4.3.3` (exact), `eslint ^9` (A1), `eslint-config-next 16.5.1`.
Scripts: `dev: next dev`, `build: next build`, `start: next start`, `lint: eslint`, `typecheck: next typegen && tsc --noEmit`, `test: jest`, `test:watch: jest --watch` (`--watchAll` never exits). engines node `22.x`.
After install: `npm ls jose glob` must show `jwks-rsa/node_modules/jose@5.10.0`; run `npm audit`, report new findings.

## 3. Routes (exact browser paths; Next is case-sensitive)
| Method + path | Old Express | Auth | Handler |
|---|---|---|---|
| GET `/getallshows` (+ `export const dynamic = "force-dynamic"`) | same | — | `getallshows()` |
| POST `/addDogToShow` | same | — | `addDogToShow({ data: body.data, Show: body.Show })` |
| POST `/visitordata` | same | — | `getvisitordata({ showdate, image, chipnum, show, brucelladate })` from body |
| POST `/createshow` | `/createShow` | manager | `createShow(body.showName, body.date, body.desc)` |
| PATCH `/updateshow` | same | manager | `updateshow(body.oldshow, body.updatedshow)` |
| DELETE `/deleteshow` | `/deleteShow` | manager | `deleteShow(body)` |
| POST `/addshow` | same | manager | `addshow({ KenelClubName: body.KenelClubName })` |
| POST `/ocr` | same | — | `ocr(body.image)` |

**Verify every handler's argument shape against the current router file before deleting it** — the router is the source of truth, not this table.

Template:
```ts
// Same path, method and JSON as the old Express route: the pages in public/ still call it.
export async function POST(request: Request) {
  // Imported per request so `next build` never loads Firebase (no credentials at build time).
  const { requireManager } = await import("@/src/middleware/requireManager");
  const denied = await requireManager(request);
  if (denied) return denied;
  const { createShow } = await import("@/src/controllers/manger");
  const body = await request.json().catch(() => ({})); // Express gave {} for an empty body
  return Response.json(await createShow(body.showName, body.date, body.desc));
}
```
`addDogToShow` can return `undefined` → `return result === undefined ? new Response(null) : Response.json(result);`
Status stays 200 with status in body, except auth 401 (unchanged). Intended changes: old casing → 404; wrong method → 405; malformed JSON → `{}`.

## 4. CommonJS reuse and the three legacy edits
- `allowJs` on, `checkJs` off. Only `firebase-admin` (default) and `tesseract.js` external.
- `src/firebase/firebase.js`: replace `require("./key.json")` fallback with
  `JSON.parse(fs.readFileSync(path.join(process.cwd(), "src/firebase/key.json"), "utf8"))` — so the bundler never needs or copies the key.
- `src/utils/ocr.js`: `LANG_DIR = process.cwd()`; traineddata checks via `path.join(process.cwd(), "<lang>.traineddata")`; the two wasm checks via `fs.existsSync(path.join(process.cwd(), "node_modules/tesseract.js-core/tesseract-core.wasm"))` and `…-simd.wasm` (two literal paths); update the tracing comment to point at next.config.ts. Keep the fail-loud check, limiter and worker logic.
- `src/middleware/requireManager.js` → `(request: Request) => Promise<Response | null>`:
  token from `request.headers.get("authorization")` matching `^Bearer (.+)$`; allowlist + verifyIdToken unchanged; pass → `null`; reject → `Response.json({ status: 401, message: "unauthorized" }, { status: 401 })`.

## 5. next.config.ts
```ts
import type { NextConfig } from "next";

// tesseract.js reads these at runtime (fs + a worker_threads Worker), paths the tracer can't follow.
const OCR_FILES = [
  "./eng.traineddata", "./heb.traineddata", "./osd.traineddata",
  "./node_modules/tesseract.js/src/**/*.js",
  "./node_modules/tesseract.js-core/package.json",
  "./node_modules/tesseract.js-core/tesseract-core.js",
  "./node_modules/tesseract.js-core/tesseract-core.wasm",
  "./node_modules/tesseract.js-core/tesseract-core-simd.js",
  "./node_modules/tesseract.js-core/tesseract-core-simd.wasm",
  // the worker thread's own dependencies
  ...["regenerator-runtime", "file-type", "bmp-js", "wasm-feature-detect", "zlibjs", "is-electron",
      "is-url", "node-fetch", "whatwg-url", "tr46", "webidl-conversions"].map((p) => `./node_modules/${p}/**/*`),
];

const nextConfig: NextConfig = {
  // tesseract.js starts its worker from a path inside its own package; bundling breaks that path.
  serverExternalPackages: ["tesseract.js"],
  outputFileTracingIncludes: { "/visitordata": OCR_FILES, "/ocr": OCR_FILES },
  // Never ship the local service-account key, even if a local build traced it.
  outputFileTracingExcludes: { "/*": ["./src/firebase/key.json"] },
  // The old static site stays the home page until the new pages reach parity.
  redirects: async () => [{ source: "/", destination: "/pages/index.html", permanent: false }],
};
export default nextConfig;
```
Fallback if Turbopack misbehaves with tesseract: `next build --webpack`. If moment locale warnings become errors, add `"moment"` to serverExternalPackages.

## 6. i18n (no library)
`lib/i18n.ts`:
```ts
import he from "./dictionaries/he.json";
import en from "./dictionaries/en.json";
const dictionaries = { he, en };
export type Locale = keyof typeof dictionaries;
export const locales = Object.keys(dictionaries) as Locale[];
export const hasLocale = (v: string): v is Locale => Object.hasOwn(dictionaries, v); // not `in`: "toString" would pass
export const getDictionary = (lang: Locale) => dictionaries[lang];
export const dirOf = (lang: Locale) => (lang === "he" ? "rtl" : "ltr");
// "/he/gate" -> "/en/gate": the toggle keeps you on the same page.
export const switchLocalePath = (pathname: string, to: Locale) => pathname.replace(/^\/[^/]*/, `/${to}`);
```
`app/[lang]/layout.tsx` (root layout; no `app/layout.tsx`): `dynamicParams = false`, `generateStaticParams` from `locales`; `LayoutProps<"/[lang]">`, await params, `hasLocale` else `notFound()`; `<html lang dir>`; header with app name + `<LocaleToggle to={other} label={dict.switchLanguage} />`; `<main>`; imports `../globals.css`.
`locale-toggle.tsx` ("use client"): `<Link href={switchLocalePath(usePathname(), to)} hrefLang={to} lang={to}>{label}</Link>`.
`page.tsx`: dict title + intro + plain `<a>` links to `/pages/index.html`, `uploadfiles.html`, `vet-interface.html`, `manager-login.html` (check these exist in public/pages).
Dictionaries `{ appName, switchLanguage, home: { title, intro, oldSite } }`; he.switchLanguage = "English", en.switchLanguage = "עברית".
`shortcut: no Accept-Language detection or remembered choice; "/" goes to the old site, so add a proxy when the new home replaces /pages/index.html.`

## 7. Styling
`postcss.config.mjs`: `const config = { plugins: { "@tailwindcss/postcss": {} } }; export default config;`. No next/font. Use logical utilities (ms/me/ps/pe, start/end).

## 8. Tests
`jest.config.js`:
```js
const nextJest = require("next/jest");
// Next's SWC transform lets tests be TS; the legacy JS tests run as before.
module.exports = nextJest({ dir: "./" })({ testEnvironment: "node" });
```
- `requireManager.test.js`: call `requireManager(new Request("http://localhost/createshow", { headers: authorization ? { authorization } : {} }))`; pass → `toBeNull()`; reject → `res.status === 401` (keep existing "verifyIdToken not called" asserts). New test: rejection body equals `{ status: 401, message: "unauthorized" }`.
- `src/load.test.js` (renamed): same `--no-experimental-require-module` + fake SA; require `./src/middleware/requireManager`, `./src/controllers/{manger,visitor,dogs,shows}`, print `loaded`. Keeps the jose@5 guard.
- `lib/i18n.test.ts`: (1) hasLocale true for he/en, false for `fr`, `""`, `toString`, `__proto__`; dirOf; switchLocalePath `/he`→`/en`, `/he/gate/1`→`/en/gate/1`. (2) he/en have the same nested key set.
- Expected: 50 tests, 9 suites. If next/jest fails under Jest 30, stop and report.
- `eslint.config.mjs`: template (`nextVitals` + `nextTs`) with globalIgnores adding `public/**`, `src/**`, `scripts/**` — `shortcut: legacy CJS never linted, lint when P1 ports controllers to TS.`

## 9. Vercel (later, by conductor + Chen)
New project from chenpaz123/rexichip, preset Next.js, `vercel.json` regions fra1 stays, Node 22 from engines. Env (Production + Preview): `FIREBASE_SERVICE_ACCOUNT`, `MANAGER_EMAILS`. Check memorySize ≥ 2048 after first deploy.
CI `.github/workflows/ci.yml`: push + pull_request, ubuntu-latest, checkout@v4, setup-node@v4 (22, npm cache), `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`. No secrets.

## 10. Verification
0. Baseline before deleting Express: `git worktree add ../rexichip-base HEAD`, `npm ci`, `PORT=3001 node src/app.js` (fake SA, A4).
1. `npm ls jose glob`; `npm audit`. If the global `glob` override breaks eslint/next, narrow it to test-exclude.
2. `npm test` (50/9), `npm run lint`, `npm run typecheck`.
3. `npm run build` with no FIREBASE_SERVICE_ACCOUNT and no key.json: routes ƒ, `/he` `/en` prerendered.
4. Trace check:
```bash
node -e 'const fs=require("fs"),p=require("path");for(const r of ["visitordata","ocr"]){const f=`.next/server/app/${r}/route.js.nft.json`,files=JSON.parse(fs.readFileSync(f,"utf8")).files.map(x=>p.resolve(p.dirname(f),x));for(const n of ["eng.traineddata","heb.traineddata","osd.traineddata","tesseract.js-core/tesseract-core-simd.wasm","tesseract.js-core/tesseract-core.wasm","tesseract.js-core/tesseract-core-simd.js","tesseract.js/src/worker-script/node/index.js","/zlibjs/","/regenerator-runtime/","/file-type/"].concat(r==="visitordata"?["/firebase-admin/","/jose/"]:[]))console.log(files.some(x=>x.includes(n))?"ok     ":"MISSING",r,n);console.log(files.some(x=>x.endsWith("src/firebase/key.json"))?"LEAK  ":"ok     ",r,"no key.json")}'
```
(find the real nft names first: `find .next/server/app -name '*.nft.json'`).
5. Smoke diff `next start` :3000 vs Express :3001, no DB writes: `/getallshows`; the 4 manager routes without token → identical 401; `POST /visitordata '{}'`; `POST /ocr '{"image":"/etc/passwd"}'`; `POST /addDogToShow '{"Show":"x","data":{}}'`. Then `curl -sI /` → 307 to `/pages/index.html`; `/pages/index.html` 200; `/scripts/firebaseconfig.json` content-type application/json; `/he` has `lang="he" dir="rtl"`, `/en` `lang="en" dir="ltr"`; `/fr`, `/xyz`, `POST /createShow` → 404.
6. Real OCR: `python3 -m http.server 9000 --directory src`, POST `/ocr` `{"image":"http://localhost:9000/test.jpg"}` to both; identical output; no "OCR files missing".
7. (Skipped per A3: manager writes.)
8. Vercel preview (later).

## Unverified (from the architect)
nft following tesseract's Worker path; Turbopack and `__dirname`/`require.resolve` in bundled CJS (avoided); CJS interop of `await import()` under Turbopack (smoke covers); next/jest with Jest 30 and Request/Response in its node env; exact nft names; `process.cwd()` on Vercel; default function memory; unmatched URLs with root layout under `[lang]`; Actions major versions.

## Follow-up changes
Applied after the review (all approved by the owner; endpoint changes 4 to 7 supersede A3 and the route table above):
1. **Route-level auth test**: `app/manager-routes.test.ts` calls the createshow / updateshow / deleteshow handlers with the real `requireManager` (Firebase and the controller mocked): no header and bad token give 401 with the controller not called; an allowlisted manager reaches the controller. `jest.config.js` gained a `@/` moduleNameMapper so routes load in Jest. Proven by deleting `if (denied) return denied;` from updateshow (2 tests failed), then restoring.
2. **`src/firebase/firebase.js`**: `getApps()[0] ?? initializeApp(...)`, and `getFirestore(app)` / `getAuth(app)`, so `next dev` module reloads don't throw on a second init.
3. **CI**: top-level `permissions: contents: read`; trigger is `push` on `main` plus `pull_request` (no double run on PR branches).
4. **Inline image only**: `ocr()` (the single shared spot; `/visitordata` reaches it through `getvisitordata`, which has no image check of its own) requires a string `data:image/(jpeg|png|webp);base64,...` that decodes to at most 4 MB of bytes with matching JPEG/PNG/WEBP magic bytes, and passes the decoded Buffer to OCR. Otherwise the existing 405 "אין תמונה". The server never fetches a URL or reads a path, which closes the SSRF and CPU-abuse hole (superseding the earlier imgur-host allowlist).
5. **`/ocr` removed** (`app/ocr/route.ts`, and its entry in `outputFileTracingIncludes`). The controller stays: `/visitordata` uses it.
6. **`/addshow` removed** (`app/addshow/route.ts`). `src/controllers/shows.js` held only `addshow`, so it is deleted too (no tests or other callers; `src/load.test.js` no longer requires it).
7. **`/addDogToShow`**: unmapped errors in `src/controllers/dogs.js` now return `{ status: 500, message: "שגיאת שרת" }` (status in the body, like the other controllers). 500 because the page shows an alert for it and never calls `PrintData`; 400 would call `PrintData` on a missing `dog` and throw. The route's `result === undefined` special case is gone. Test: `src/controllers/dogs.test.js`.
