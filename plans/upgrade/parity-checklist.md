# Parity checklist: old static pages vs the new Next.js pages

P0 keeps the 6 API routes at the exact paths the old pages in `public/` call (`app/*/route.ts`, same JSON, same status-in-body). When a new page replaces an old one, it must make the same calls and handle the same responses. One section per old flow. Sources: `public/scripts/*.js`, `public/pages/*.html`, the controllers in `src/controllers/`.

Common to every flow:
- Responses carry the result status **in the JSON body** (`{status, message, ...}`); HTTP status is 200 except the manager 401 (`{status:401, message:"unauthorized"}` with HTTP 401). The new pages must switch on `body.status`, not `response.ok`.
- Methods are exact: `GET /getallshows`, `POST /addDogToShow`, `POST /visitordata`, `POST /createshow`, `PATCH /updateshow`, `DELETE /deleteshow`. (`POST /ocr` and `POST /addshow` were removed in the follow-up: no page calls them; both now answer 404.) Paths are case-sensitive now (`/createShow` is a 404, it used to work on Express).
- Request bodies are JSON. Malformed or empty JSON is treated as `{}`.
- Error behaviour differs on purpose from Express: a controller that throws now returns HTTP 500 (Express 4 crashed the process on an unhandled rejection). Pages should not rely on either.

## 1. Upload / visitor flow (`uploadfiles.html` + `newvisitor.js`)

Calls it makes:
- `GET /getallshows` (via `getshows.js`) to fill the show dropdown. Reads `data.shows[]` (`name`, `date`, `desc`) and `data.status` / `data.message`; empty list comes back as status 400 `"no shows available"`.
- No image host: the browser shrinks the certificate photo (longest side at most 2000 px, JPEG 0.85) and sends it inline as a data URL.
- `POST /visitordata` with `{showdate, image, chipnum, show, brucelladate}`. `showdate` is the part of the `"name - date"` show string after the dash; `image` is the `data:image/jpeg;base64,...` data URL.
  Statuses the page handles: 201 saved, 401 no chip, 402 Brucella not valid, 403 no Brucella date, 405 no image, 406 chip mismatch, 407 not negative, 408 date mismatch, anything else = generic error.
  This call runs OCR server-side (tesseract) and writes the Brucella date to Firestore.

Check when the new page replaces it:
- Same body keys and the same `"name - date"` show string format (date after the dash).
- All nine status branches show the right (Hebrew and, now, English) message, including the default branch.
- Image is sent as an inline `data:image/(jpeg|png|webp);base64,...` data URL only; `ocr()` returns 405 for anything else (URLs, local paths, non-image bytes, over 4 MB decoded are refused on purpose) and never fetches a URL. `/visitordata` passes that 405 through unchanged. Vercel caps request bodies at about 4.5 MB.
- A real certificate photo goes through end to end on the Vercel preview (OCR needs the traced `*.traineddata` and wasm files; a 200 with `"OCR files missing"` text means tracing failed). Memory of the function must be at least 2048 MB.
- Loading modal / disabled submit while the request runs (OCR takes about 7 s locally).
- The dropdown handles an empty show list and a failed fetch.

## 2. Dog details flow (`dog-details.html` + `dogdetails.js`)

Calls it makes:
- `GET /getallshows` for the show picker (same as above).
- Firebase Realtime Database (client SDK, config from `scripts/firebaseconfig.json`): listens on `chip/` (`onValue`); when the value is not 0 it looks the chip up and then writes `chip/` back to `0`. The Raspberry Pi script writes `chip/`.
- `POST https://dogsearch.moag.gov.il/api/GetAnimalDetails` with `{SearchParam: chip, top: 10, skip: 0}` straight from the browser. `Count == 0` shows "database unavailable".
- `POST /addDogToShow` with `{Show, data}` where `data` is the whole Moag response (the server reads `data.AnimalDetails[0]`).
  Statuses handled: 201 allowed in (vaccination valid and dog already registered with a Brucella record), 400 not allowed, 500 no internet, 404 chip not in the system. Any other controller error (for example a request without `data`) now returns `{status: 500, message}` in the body instead of an empty reply, so the page shows its "no connection" message instead of a silent `response.json()` failure.
  This call updates the dog document in Firestore on 201.
- Reads and writes `localStorage`: `vetloggedin`, `vetfirstname`, `vetlastname`, `showname`. Redirects to `vet-interface.html` when `vetloggedin` is missing.

Check when the new page replaces it:
- The Realtime DB chip handshake is kept exactly (read, process, reset to 0), or the Pi flow breaks.
- `addDogToShow` receives the raw Moag payload, with `Show` as the full `"name - date"` string.
- The 201 / 400 / 500 / 404 branches and the "no JSON body" case are handled.
- Vet session (localStorage keys) and the logout that clears `showname`, `vetfirstname`, `vetlastname`, `vetloggedin` still work, or are replaced by something equivalent and tested.
- `scripts/firebaseconfig.json` is still served as `application/json` (the old module imports it with `with { type: "json" }`). It is now a route built from `FIREBASE_WEB_API_KEY` (503 when unset); the key is not in git.

## 3. Vet interface (`vet-interface.html` + `vet-login-script.js`)

Calls it makes:
- `GET https://data.gov.il/api/3/action/datastore_search?resource_id=14339de6-278c-49ed-a6c1-307044aaee3f&limit=5&q=<license number>` straight from the browser. No call to our API. Uses `result.records[0]` (`שם_פרטי`, `שם_משפחה`, `מספר_רשיון`); an empty list means "user does not exist".
- Writes `localStorage` (`vetfirstname`, `vetlastname`, `vetloggedin`), then goes to `dog-details.html`; if already logged in it skips ahead.

Check when the new page replaces it:
- Same registry lookup and the same empty-result error.
- Nothing here calls our API, so the only server-side risk is none; the gate and vet features planned for later should move this check to the server (out of scope for P0).
- Already-logged-in redirect and the logout state match what flow 2 expects.

## 4. Manager login and CRUD (`manager-login.html` + `manager-login.js`, `manager-page.html` + `manager-page.js`)

Calls it makes:
- Firebase Auth (client SDK): `signInWithEmailAndPassword`; stores the email in `localStorage.user`; `onAuthStateChanged` restores the session on the manager page. Redirects to `manager-login.html` when there is no user.
- `GET /getallshows` to fill the table.
- Every manager action sends `Authorization: Bearer <Firebase ID token>` and JSON:
  - `POST /createshow` body `{showName, date, desc}`
  - `PATCH /updateshow` body `{oldshow, updatedshow}` (each `{name, date, desc}`)
  - `DELETE /deleteshow` body is the show object itself (`{name, date, desc}`)
  Handling: `status === 401` alerts "no manager permission"; other `status >= 400` with a `message` alerts the message; then the table is reloaded.
- The server allows only emails on `MANAGER_EMAILS`; a valid Firebase user who is not on the list gets the same 401.

Check when the new page replaces it:
- Token is sent as `Bearer <token>` and refreshed (`getIdToken()`) on every call; a missing or wrong token gives 401 JSON (HTTP 401) and the page shows the permission message.
- Lowercase paths and exact methods (PATCH and DELETE with a JSON body).
- Create validation messages come through (invalid name, invalid date, show already exists) and the table reloads after every action.
- Delete and update on the Vercel preview with a real manager account and `MANAGER_EMAILS` set, against a non-production show.
- Logout clears `localStorage.user`.
- There is no CORS any more; the pages must call the same origin.

## 5. Home (`index.html`, `contact-us.html`)

Calls it makes: none to our API. Static pages with links to the flows above and Bootstrap from a CDN.

Check when the new page replaces it:
- `/` currently redirects (307) to `/pages/index.html` via `next.config.ts`. When the new home takes over, remove that redirect and add a proxy for locale detection (`/` to `/he` or `/en`).
- Every link on the old home (upload, vet interface, manager login, contact) has a working target in the new site, or still points to the old static page.
- Both locales render: `/he` has `lang="he" dir="rtl"`, `/en` has `lang="en" dir="ltr"`; unknown locales give 404; the toggle keeps you on the same page.
- Contact details and Hebrew texts are carried over, not retyped.
