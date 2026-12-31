# API Contract

The contract between the Express server (`server/`) and the React client (`src/api/`), regenerated
**2026-07-08** from the actual route handlers and client modules (three-way: `server/routes/` ↔
`src/api/` ↔ component call sites). The server code is the source of truth; per-route entries cite
`file:line` for the handler. The previous revision of this file predated the Express backend (it was
a client-only static analysis with "the backend must decide…" notes); every route below is now the
implemented behavior, not a proposal.

> **Regenerate when routes drift** with a three-way reconciliation pass: reconcile this file against the
> actual `server/routes/` handlers and the `src/api/` client modules, finding drift in params, response
> shapes, status/error codes, and auth requirements across all three; the server code is the source of
> truth. Fix the clear client mismatches and file the rest to [`BACKLOG.md`](BACKLOG.md). (This file was
> last regenerated that way in PR #262; the standing prompt was retired from `HIGH_VALUE_PROMPTS.md` once
> it shipped.)

> **[Reconciled 2026-08-27]:** Stale: the 2026-07-08 regeneration is the last full walk of these routes. Truth: the security-audit batch that merged four days later, PR #317 commit fafceaf, changed several contracts without a fresh pass, and PRs #282, #279, and #327 changed more; the inline [Reconciled 2026-08-27] notes below mark the drifted entries. The handler `file:line` cites have also drifted since 2026-07-08, so trust the route path over the line number: reviews.js handlers now sit roughly 50 lines past their cited lines, the late recipes.js routes roughly 36 past, auth.js roughly 6 past, and the cited `ingredients.js:121` and `nutrition.js:21` are now 149 and 41. Checked: `git show fafceaf 3bc67b1 60de2b7 7743a47` in this tree, plus a grep of every router method declaration in `server/routes/` on 2026-08-27.

## Route overview

74 routes + the two unauthenticated ops endpoints `GET /health` and `GET /version`. Each
section below documents its routes in full and ends with a
`#### DRIFT` list of client↔server mismatches found during regeneration.

| Section | Route file | Routes |
|---|---|---|
| [Recipes](#recipes) | `server/routes/recipes.js` | 20 (browse/read, create/edit/delete, admin moderation, saves, made) |
| [Ratings & Reviews](#ratings--reviews) | `server/routes/reviews.js` | 9 |
| [Auth & Account](#auth--account) | `server/routes/auth.js` | 11 |
| [User Content Lists](#user-content-lists) | `server/routes/users.js` | 3 |
| [Public Profiles](#public-profiles) | `server/routes/publicProfile.js` | 2 |
| [Collections](#collections) | `server/routes/collections.js` | 5 |
| [Recipe Drafts](#recipe-drafts) | `server/routes/drafts.js` | 5 |
| [Gamification](#gamification) | `server/routes/gamification.js` | 2 |
| [Ingredient Enrichment](#ingredient-enrichment) | `server/routes/ingredients.js` | 1 |
| [Nutrition (Edamam proxy)](#nutrition-edamam-proxy) | `server/routes/nutrition.js` | 1 |
| [Content Reports](#content-reports) | `server/routes/reports.js` | 4 |
| [Bug Reports](#bug-reports) | `server/routes/bugReports.js` | 4 |
| [Admin](#admin) | `server/routes/admin.js` | 6 |

> **[Reconciled 2026-08-27]:** Stale: the Admin row counts 6 routes. Truth: `server/routes/admin.js` defines 7, the seventh being `POST /admin/diagnostics/sentry-test` at admin.js:530, which the Admin section below documents; the 74-route total above stays correct with 7 counted here. Checked: grep of the router declarations in admin.js, lines 173 through 530.

### Drift highlights (2026-07-08 regeneration)

Full lists live in each section's `#### DRIFT` subsection. The load-bearing ones:

- **Real bug — `checkMadeRecipe` shape mismatch:** the server returns `{ made: boolean }`, but
  `MadeRecipeBtn.tsx` expects `{ datesMade?: string[] }`, so its "once an hour" re-make throttle
  silently resets on reload (see [DRIFT — recipes](#drift--recipes)).

> **[Reconciled 2026-08-27]:** Stale: this bullet describes `MadeRecipeBtn` as expecting `{ datesMade?: string[] }`. Truth: fixed the same day in 089f11d, "fix(recipe): align MadeRecipeBtn to the server's binary made model"; the component now types the response as `{ made: boolean }` and the button is a one-shot toggle, so no re-make throttle exists to reset. Checked: src/pages/SingleRecipe/Buttons/MadeRecipeBtn.tsx:19,28,32 and `git show 089f11d`.
- **Real bug (fixed with this regeneration) — `editReview` URL encoding:** the client interpolated
  raw review text into the query string; `&`, `#`, `%`, `+` in a review corrupted the edit. Now sent
  via axios `params` so it's encoded (see [DRIFT — reviews](#drift--reviews)).
- **Dead param (fixed with this regeneration):** `getReviews` sent a `username` query param the
  server never reads (identity is token-derived) — and resolved it with an extra `getUsername`
  request per reviews fetch. Removed.
- **Types over-promise:** several list endpoints are typed `RecipeType[]` in the client but the
  server ships lean card projections; `RecipeDBResponseType` declares fields `GET /api/recipes`
  never returns.

> **[Reconciled 2026-08-27]:** Stale: this bullet and the two DRIFT entries it points to. Truth: resolved on the client side; `RecipeDBResponseType` now declares only `{ recipeList: RecipeCardType[], total_results }` with a comment that the old fields "were never sent by the server", and the trending, for-you, and random methods are typed `RecipeCardType[]` or `RecipeCardType | null`. Checked: src/types.ts:265-268 and src/api/recipes.ts:130,136,144.
- The old contract's CRITICAL/HIGH flags are **resolved**: paths are `/api`-prefixed on one server,
  the server generates recipe `_id`s and stamps `userId` from the token, client-supplied
  `userId`/`username` are never trusted, and the nutrition/ingredient keys live server-side.

---

## Client setup

**File:** `src/api/http-common.ts` — single axios instance `http` used by every `src/api/` module.

- **Base URL:** `resolveApiBaseUrl(import.meta.env.VITE_API_URL, window.location.origin)`
  (`src/api/http-common.ts:13`). `VITE_API_URL` is a full origin or the literal `same-origin`.
  `same-origin` resolves to `window.location.origin`, and that is what production uses: the browser
  calls `prepifymeals.com/api/*` and the Netlify Edge Function `netlify/edge-functions/api-proxy.ts`
  forwards it to Railway. Unset falls back to `http://localhost:4000`. All paths below are absolute
  from that base (they include the `/api` prefix).
- **Request interceptor:** if `auth.currentUser` exists, fetches a fresh Firebase ID token and sets
  `Authorization: Bearer <token>` on every request. Logged out ⇒ header omitted entirely. The token is
  also cached for the draft keepalive flush (`getCachedIdToken`, used by `src/api/drafts.ts`).
- **Response interceptor** (`http-common.ts:94`). Every branch still rejects to the caller:
  1. A 403 whose body carries `code: 'ACCOUNT_SUSPENDED' | 'ACCOUNT_BANNED'` toasts the block message,
     plus `reason` when present.
  2. A request that got no response (`isUnreachableError`: an axios error with no `response` that
     wasn't canceled) toasts "You appear to be offline..." when `navigator.onLine === false`, else
     "Could not reach Prepify...". The fixed toast id `api-unreachable` keeps a page of failed calls
     to one toast. A recipe save stopped for being offline (`toastOfflineSave`) takes the same id and
     holds it for 8 seconds while the browser stays offline, so a failed draft autosave can't add a second alert.
  3. Sentry, when enabled: a 5xx or an unreachable request is captured with `kind: 'network'`. A
     failure that isn't an axios error (the request interceptor threw, for example a token refresh)
     is captured with `kind: 'request-setup'`. Canceled requests and 4xx are not reported.

## Server plumbing (applies to every route)

**File:** `server/app.js`.

- **Mounting:** every router is mounted under **`/api`**. Three routers get a deeper prefix:
  `/api/ingredients` (ingredients.js), `/api/nutrition` (nutrition.js), `/api/drafts` (drafts.js).
  All other route files declare their full path after `/api` (including the `/admin/...` routes,
  which live in their resource's file except for `server/routes/admin.js`).
- **Query parsing:** `app.set('query parser', 'simple')` — every query value stays a plain string
  (or string array), so `?id[$ne]=x`-style NoSQL-operator injection can't reach Mongo filters.
- **CORS:** allowlist from `FRONTEND_URLS` + Netlify deploy-preview pattern + (non-production only)
  any `localhost:3000–3010` origin. A rejected origin gets `403 { error: 'Bad request' }` from the
  error backstop (see **CORS rejection** below).
- **Body parsing:** `express.json()` only — malformed JSON is a 400 via the backstop. `helmet()` on.
- **Proxy trust:** `trust proxy = 1` in production only, so `req.ip` comes from the platform's single
  reverse proxy. Never trusted in dev.
- **Edge client IP and no-store** (`server/app.js:176`, `server/middleware/edgeProxy.js`): mounted on
  `/api` before every limiter. `edgeClientIp()` replaces `req.ip` with the `X-Prepify-Client-Ip`
  header only when `X-Prepify-Edge` matches `EDGE_PROXY_SECRET` (constant-time compare) and the header
  is a valid IP. The Netlify Edge Function sets both from its own `context.ip`. A request without the
  secret, such as a direct call to the Railway host, keeps the proxy-derived `req.ip`. With
  `EDGE_PROXY_SECRET` unset this is a no-op, so in production every visitor on the edge path would
  share the edge node's IP and one per-IP bucket (the global limit below and the bug-report
  `submitLimiter`). Jesse confirmed on 2026-12-15 that it is set, with matching values, on Railway
  `prepify-prod` (production) and the Netlify site `prepify`. `noStore` sets `Cache-Control: private, no-store` on every `/api` response, so no
  CDN caches per-user data.
- **Global rate limit:** per-IP, 1000 requests / 15 min across all of `/api`
  (429, standard `RateLimit-*` headers; skipped when `NODE_ENV=test`).
- **Error backstop:** route handlers are wrapped in `asyncHandler` (`server/util/asyncHandler.js`),
  which forwards a rejected promise to the backstop with `next(err)`. The backstop (`server/app.js:225`)
  returns `{ error: 'Bad request' }` with the thrower's 4xx, or `{ error: 'Internal server error' }`
  (`GENERIC_500_MESSAGE`) for anything else, and captures only 5xx to Sentry. Three places answer a
  500 themselves instead of forwarding: `requireActive` calls `respondServerError`
  (`server/middleware/auth.js:119`), and the ingredient-parse and nutrition handlers catch their
  upstream failure and send `GENERIC_500_MESSAGE` with their own Sentry capture. **No route ever
  echoes a stack trace**.
- **CORS rejection:** a disallowed `Origin` is tagged `status = 403` and renders as a quiet
  `403 { error: 'Bad request' }` via the backstop — an expected client condition, NOT Sentry-captured
  (since [#305](https://github.com/jclind/prepify/pull/305); previously threw → 500 + a Sentry event
  per bot probe).
- **Unmatched `/api/*` path:** JSON `404 { error: 'Not found' }` from an `/api`-scoped catch-all
  mounted after every router (since [#305](https://github.com/jclind/prepify/pull/305); previously
  Express's default HTML "Cannot GET" page).
- **Process lifecycle (`server/index.js`, since [#305](https://github.com/jclind/prepify/pull/305)):**
  SIGTERM/SIGINT drain in-flight connections, close the Mongo client, exit 0 (10s force-exit
  backstop); `unhandledRejection`/`uncaughtException` are Sentry-captured, flushed, and exit 1 so the
  platform restarts the process.

### GET /health

- **Handler:** `server/app.js` — above the global limiter so monitors can't be throttled into a
  false "down". No auth. Since [#305](https://github.com/jclind/prepify/pull/305) (Wave 14 · E) it is a
  **live DB health check**, not a static 200: raced against a 2s timeout on the `getDB()` singleton —
  `200 { status: 'ok' }` on success, `503 { status: 'degraded' }` on failure, timeout, or a
  not-yet-connected DB (never throws), so the platform restarts a wedged instance instead of keeping a
  green check on a dropped Mongo connection.
- **The probe is a real query, not a ping** (changed in
  [#319](https://github.com/jclind/prepify/pull/319)): `recipes.findOne({}, { projection: { _id: 1 } })`.
  It previously ran `db.command({ ping: 1 })`, and from **2026-07-12 to 2026-08-19** the prod Atlas
  cluster was terminated while that ping kept being answered — `/health` served `200 { status: 'ok' }`
  for five weeks while every data route 500'd on a TLS handshake failure, so the platform held a dead
  instance green and nothing alerted. A `findOne` goes through the same query path the routes use.
  `recipes` backs home and browse, so an unreadable one means the site is down; the empty filter with an
  `_id`-only projection keeps it O(1), and a `null` result (empty collection, fresh deploy) is **healthy**.

### GET /version

- **Handler:** `server/app.js` — alongside `/health`, above the global limiter. No auth.
  Added in [#320](https://github.com/jclind/prepify/pull/320) after the 2026-08-19 cluster restore,
  where confirming which build was live meant opening the Railway dashboard because nothing the server
  served identified its own commit.
- **Returns** `200 { version, commit, commitFull, branch, env }` — `version` from
  `server/package.json`; `commit`/`commitFull`/`branch` from Railway's auto-injected
  `RAILWAY_GIT_COMMIT_SHA` / `RAILWAY_GIT_BRANCH` (these do **not** appear in the dashboard's variable
  list, which is expected). Off-Railway — local, CI, Jest — those vars are absent and the fields are
  `null` rather than a wrong or partial SHA.
- **Never touches the DB**, deliberately. It answers "which build is live" during an incident, which is
  exactly when Mongo may be the broken thing; a version endpoint that 500s alongside the database is
  useless at the only moment it matters. `/health` is the liveness signal, `/version` is the identity
  signal — keep them separate.
- **Public on purpose:** the repo is public, so the SHA discloses nothing an attacker couldn't already
  read, and gating it behind auth would defeat the one-curl deploy check it exists for. Nothing beyond
  build identity belongs in this response.

## Auth middleware glossary

**File:** `server/middleware/auth.js`. Per-route entries name these in their **Middleware** chain.

| Middleware | Behavior |
|---|---|
| `verifyToken` | Requires `Authorization: Bearer <Firebase ID token>`. 401 `{ error }` on missing/invalid. Sets `req.uid` and `req.isAdmin` (from the `admin` custom claim). A token with the `admin` claim is also checked for revocation (`verifyIdToken(token, true)`, one Firebase lookup), so an admin removed with `setAdmin.js --revoke` gets 401 at once. Other tokens skip that lookup: a revoked non-admin token keeps working until it expires (at most an hour). |
| `optionalAuth` | Sets `req.uid`/`req.isAdmin` when a valid token is present; **never rejects** — bad/absent token (including a revoked admin token) continues as anonymous. |
| `requireRecentSignIn` | After `verifyToken`. Verifies the token again with revocation on, then requires `auth_time` within `RECENT_SIGN_IN_WINDOW_SEC` (5 minutes). Revoked ⇒ 401 `{ error }`; older sign-in or no `auth_time` ⇒ 401 `{ error, code: 'REAUTH_REQUIRED' }`. |
| `requireAdmin` | After `verifyToken`. 403 `{ error: 'Admin access required' }` unless `req.isAdmin`. |
| `requireActive` | After `verifyToken`; mutations only. Reads the user's `users` status doc; suspended/banned ⇒ 403 `{ error, code: 'ACCOUNT_SUSPENDED' \| 'ACCOUNT_BANNED', reason }`. No doc (legacy user) ⇒ active. |

**Identity rule:** every authed route derives the acting user from `req.uid` (the verified token).
Client-supplied `userId`/`username` values are never trusted for authorization.

## Per-user write limiters

**File:** `server/middleware/writeLimiter.js` — `makeUserLimiter` factory, keyed by `req.uid`
(mounted after `verifyToken`), 429 `{ error, code: 'RATE_LIMITED' }`, standard headers, skipped
under `NODE_ENV=test`. One independent in-memory bucket per surface (per process — a multi-replica
deploy multiplies the effective cap):

| Instance | Limit | Surfaces |
|---|---|---|
| `recipeWriteLimiter` | 12/min | recipe create/edit (tighter: each write can trigger a paid Cloud Vision scan) |
| `reviewWriteLimiter` | 30/min | rating/review writes |
| `profileWriteLimiter` | 30/min | profile writes |

Route-local limiters built from the same factory (ingredient parse, nutrition, content-report
submit) are noted on their routes. The bug-report submit limiter is not one of them:
it is a plain IP-keyed `rateLimit()` (`server/routes/bugReports.js:38`) that sets the same
`{ error, code: 'RATE_LIMITED' }` body.

---
## Recipes

All routes live in `server/routes/recipes.js`, mounted at `/api` (server/app.js). Every paginated route caps page size at `MAX_PER_PAGE = 50` (server/routes/recipes.js:29). "Card shape" below = `publicRecipeCardProjection` (server/util/recipeFields.js:117) — `{_id, title, recipeImage, cuisine, totalTime, servingPrice, rating, mealTypes, nutritionLabels, numTimesSaved}`. "Public detail shape" = `publicRecipeProjection` (recipeFields.js:116) — the full authored recipe plus `rating/views/numTimesSaved/numTimesMade/featured/userId/status`, structurally excluding the internal admin stamps (`moderatedBy/At`, `featuredBy/At`, `publishUpdatedBy/At`). All list/read paths filter by `RECIPE_VISIBLE` (`status ∉ ['hidden','unpublished','pending_review']`, legacy-safe `$nin` — server/util/moderation.js:22).

### Browse / read

### GET /api/recipes
- **Handler:** `server/routes/recipes.js:45`
- **Middleware:** none (public)
- **Request:** query — `q` (string, case-insensitive escaped-regex title substring), `page` (int, default 0), `recipesPerPage` (int, default 5, floored at 1 — a negative value used to reach `.skip()`/`.limit()` as negative and 500, fixed in [#306](https://github.com/jclind/prepify/pull/306) — and capped at 50), `order` (one of `popular` (default) | `new` | `old` | `cheapest` | `expensive` | `shortest` | `longest` | `top` | `trending`; unknown values fall back to `popular`; own-property lookup blocks `__proto__`/`constructor`), `cuisine` (exact case-insensitive match), `tags` (comma list or repeated param; OR match over `mealTypes ∪ nutritionLabels`), `mealTypes` (comma list, `$in`), `diets` (comma list, conjunctive `$all` — recipe must carry every label), `priceUnder` (cents per serving, exclusive, so 300 is "under $3"; also drops recipes with no price), `maxTime` (total minutes, inclusive). Nothing is rejected; malformed values coerce to defaults.
- **Response:** `200` `{ recipeList: Card[], total_results: number }`
- **Client:** `src/api/recipes.ts` → `RecipeAPI.getAllRecipes()` — used by `src/pages/Recipes/Recipes.tsx`, `src/pages/Home/HomeBrowseByMeal.tsx`
- **Notes:** `_id` tiebreak on every sort keeps pagination stable; card projection means no `userId`/moderation stamps in list responses.

### GET /api/recipes/facets
- **Handler:** `server/routes/recipes.js:174`
- **Middleware:** none (public)
- **Request:** none
- **Response:** `200` `{ cuisines: string[], diets: string[], mealTypes: string[] }` (distinct stored values, nulls/empties dropped)
- **Client:** `src/api/recipes.ts` → `RecipeAPI.getRecipeFacets()` — used by `src/pages/Recipes/Recipes.tsx`
- **Notes:** served from a 5-minute in-process TTL cache (`server/util/facetsCache.js:36`); add/edit/delete recipe writes invalidate it. The `distinct` is unfiltered by status, so held/hidden recipes still contribute facet values.

### GET /api/searchAutoCompleteRecipes
- **Handler:** `server/routes/recipes.js:224`
- **Middleware:** none (public)
- **Request:** query — `title` (string; missing/blank/non-string → `200 []`, never an error)
- **Response:** `200` array (max 8) of `{ _id, title, recipeImage, totalTime, servings, rating, nutritionLabels, servingPrice }`
- **Client:** `src/api/recipes.ts` → `RecipeAPI.searchAutoCompleteRecipes()` — used by `src/Components/SearchRecipesInput/SearchRecipesInput.tsx`
- **Notes:** three deduped tiers fill the 8 slots — literal substring regex, `$text` index match (soft-fails to the next tier if the index is missing), then a Levenshtein fuzzy pass over a 1000-doc candidate cap for typos.

### GET /api/getTrendingRecipes
- **Handler:** `server/routes/recipes.js:314`
- **Middleware:** none (public)
- **Request:** query — `limit` (int, default 4, capped at 20)
- **Response:** `200` `Card[]`
- **Client:** `src/api/recipes.ts` → `RecipeAPI.getTrendingRecipes()` — used by `src/pages/Home/HomeTrending.tsx`
- **Notes:** sort `{ featured: -1, views: -1 }` — admin-curated `featured` recipes pin to the front, then most-viewed.

### GET /api/getForYouRecipes
- **Handler:** `server/routes/recipes.js:337`
- **Middleware:** `verifyToken`
- **Request:** query — `limit` (int, default 8, clamped to 1..20)
- **Response:** `200` `Card[]`; `200 []` when the user has fewer than `MIN_SIGNAL = 3` interactions (server/util/forYou.js:17) — the client hides the row. `401` from `verifyToken`.
- **Client:** `src/api/recipes.ts` → `RecipeAPI.getForYouRecipes()` — used by `src/pages/Home/HomeForYou.tsx` (passes `limit=4`)
- **Notes:** content-based: taste profile from saves/makes/ratings, scores unseen visible recipes (never the user's own or already-seen), diversifies and shuffles the top tier per visit.

### GET /api/recipes/random
- **Handler:** `server/routes/recipes.js:379`
- **Middleware:** `optionalAuth`
- **Request:** query — `exclude` (string recipe id, optional; skips the just-shown pick on re-roll)
- **Response:** `200` single `Card`; `404 { error: 'No recipes available' }` when the catalog is empty
- **Client:** `src/api/recipes.ts` → `RecipeAPI.getRandomRecipe()` — used by `src/pages/Home/HomeCookSuggestion.tsx`; the client maps the 404 to `null`
- **Notes:** signed-in user with ≥3 interactions gets a taste-weighted random pick; everyone else gets uniform `$sample` over visible non-own recipes, preferring unseen ones (relaxed only if the user has seen everything).

### GET /api/getRecipe
- **Handler:** `server/routes/recipes.js:447`
- **Middleware:** `optionalAuth`
- **Request:** query — `id` (required; `400 { error: 'id is required' }`); `prefetch=1` answers the same without counting a view (the client sends it when a recipe link is hovered)
- **Response:** `200` public detail shape (see intro). Admin callers instead get the **raw, unprojected** document regardless of moderation state, with `automodClassifier` attached (from the open automod report) when `status === 'pending_review'`. `404 { error: 'Not found' }` when missing — or, for non-admins, when the recipe is hidden/unpublished/pending (unless the caller is the owner and the recipe is only `pending_review`, in which case the owner gets their own recipe back).
- **Client:** `src/api/recipes.ts` → `RecipeAPI.getRecipe()` — used by `src/pages/SingleRecipe/SingleRecipe.tsx`, `src/pages/EditRecipe/EditRecipe.tsx`; `RecipeAPI.prefetchRecipe()` — used by `src/util/recipePrefetch.ts`; and `src/early.ts`, before the app loads, for a signed-out visitor landing on a recipe
- **`nutritionData.ingredients`** is dropped from every answer. Only older documents have it.
- **Notes:** the public read atomically increments `views` (and fire-and-forgets a global `stats.totalRecipeViews` bump); admin previews and owner pending-review views do **not** count a view.
- **`authorPhotoURL`:** every 200 (public, owner and admin) carries `authorPhotoURL`, the author's approved photo (`userProfiles.publicPhotoURL`) by the stored `userId` (`withAuthorIdentity`), so a changed profile photo shows on all their recipes. It is never read from Firebase Auth, which a client can write directly. It is `null` when the author has no approved photo, the account is gone, the lookup fails or takes over 1.5s (`IDENTITY_LOOKUP_TIMEOUT_MS`), or the author's profile is private (`userProfiles.isPublic === false`), except to the author and admins; the byline then falls back to `DefaultAvatar`. Shared with `/getReviews` through `resolveAuthorIdentities` (server/util/authorIdentity.js).
- **`authorUsername`:** every 200 carries the author's current handle, looked up from `usernames` by the stored `userId` in the same `withAuthorIdentity` call (D7 of the 2026-11-06 review fix plan), so a rename shows on all their recipes. The handle saved at creation stays when the author has no handle on record, or the lookup fails or takes over 1.5s. A private profile doesn't hide it, since the handle was already public on the recipe.

### Create / edit / delete

### POST /api/addRecipe
- **Handler:** `server/routes/recipes.js:591`
- **Middleware:** `verifyToken`, `requireActive`, `recipeWriteLimiter`. The daily quota is charged inside the handler (below), not as middleware.

> **[Reconciled 2026-08-27]:** Stale: the chain ends at `recipeWriteLimiter`. Truth: a `recipeCreateQuota` daily-spend limiter runs after it at recipes.js:517-525, because every create pays a Cloud Vision image scan plus OpenAI text moderation; an over-quota create gets a 429 with `code: 'DAILY_QUOTA_EXCEEDED'` and a "daily recipe-creation limit reached, try again tomorrow" message, at default caps of 50 per account per day and 2000 global per day, overridable via `PAID_QUOTA_RECIPE_USER_DAILY` and `PAID_QUOTA_RECIPE_GLOBAL_DAILY`, skipped under `NODE_ENV=test`, failing open on a counter-DB error. Checked: server/routes/recipes.js:517-525 and server/util/paidQuota.js:85-118, commit fafceaf, PR #317.

> **[Reconciled 2026-12-15]:** Stale: the note above, on where and when the quota runs and what a counter error does. Truth: `chargePaidQuota(req, res, RECIPE_CREATE_QUOTA)` runs inside the handler after the required-field, shape, bounds, image and username checks, so a request that fails any of them isn't counted (fix plan 1e). The `recipe` surface fails closed (D3): a counter error returns `503 { error, code: 'QUOTA_CHECK_UNAVAILABLE' }` and no moderation call runs. Caps and env overrides are unchanged. Checked: server/routes/recipes.js:574-580 and :635; server/util/paidQuota.js:95-140.
- **Request:** body — recipe document. Required: `title`, `ingredients`, `instructions`, `mealTypes` (missing/blank/empty-array → `400 { error: 'Missing required fields: …' }`). Nested shape (server/util/recipeSchema.js, checked before the `servingPrice` recompute, each violation → `400 { error: <message> }`): each `ingredients` row is an object (`'Each ingredient must be an object'`) that is either an ingredient line (`id`, `parsedIngredient`, `ingredientData`, `error`) or a section label (`id`, `label` ≤ 1000 chars); each `instructions` row is a step (`id`, `content`, `index`) or a section label. Strings are type-checked and capped: parsed unit/plural/symbol ≤ 50, parsed name/comment and `ingredientData.name`/`category` ≤ 200, row `id` ≤ 100. `ingredientData.imagePath` must be an `https://img.spoonacular.com/ingredients_…` (or older `https://spoonacular.com/cdn/ingredients_…`) URL; `priceBasis` ∈ gram/unit-estimate/free/author, `priceConfidence` ∈ high/low. `ingredientData.estimate` (`{ totalPriceUSACents, priceBasis, priceConfidence }`, basis never `author`) is the parser's price for a row whose author typed their own, so the edit form can put it back. Its price must be a finite number of 0 or more, it is dropped from a row without `priceBasis: 'author'` or when it holds no price, and it never counts toward `servingPrice`. `cuisine` is `''`, `null`, or one of `src/recipeData/cuisinesList`; `mealTypes` and `nutritionLabels` only hold values from `mealTypesList` and `dietLabels`, without repeats (mirrored in server/util/recipeTags.js). `title`/`description` must be strings. `nutritionData` keeps `uri`, `yield`, `calories`, `totalWeight`, `dietLabels`, `healthLabels`, `cautions`, the three nutrient maps (≤ 100 entries of `{ label, quantity, unit }`), and `outdated`, which must be `true` when present (`400` otherwise; the client sets it on facts kept from a failed ingredient edit, DV-20); the rest of the Edamam response is dropped. Unknown keys inside a row, `parsedIngredient`, `ingredientData`, or `nutritionData` are dropped, the way `pickFields` drops unknown top-level keys. Bounds (server/util/recipeLimits.js, each violation → `400 { error: <message> }`): title ≤ 50 chars (trimmed first), description ≤ 2000, ≤ 50 ingredients (each raw line ≤ 200 chars), ≤ 50 instructions (each ≤ 1000 chars); numeric fields must be finite numbers in range — `prepTime`/`cookTime`/`totalTime` 0–20160 int, `servings` 1–1000 int, `fridgeLife`/`freezerLife` 0–365 int, `servingPrice` 0–1,000,000. Per-row prices (server/util/recipeLimits.js:139-158): a present `ingredientData.totalPriceUSACents` must be a finite number of 0 or more, fractions allowed (`400 { error: 'An ingredient price must be a number of $0 or more' }`), and a row with `priceBasis: 'author'` is capped at 50,000 cents, `MAX_INGREDIENT_PRICE_CENTS` (`400 { error: "A price you enter for an ingredient can't be more than $500" }`). A parser price has no ceiling. Only `CREATABLE_RECIPE_FIELDS` are persisted (content fields + `recipeImage`, `nutritionData`, `servingPrice`, `totalTime`, `authorUsername`, `createdAt`, `editedAt`); everything else (`status`, `featured`, `rating`, counters…) is ignored — the server stamps `_id`, `userId`, zeroed `rating`/`numTimesSaved`/`numTimesMade`/`views`.

> **[Reconciled 2026-08-27]:** Stale: the parenthetical lists `authorUsername` and `createdAt` among the client-persisted creatable fields, and lets a client-sent `servingPrice` through as-is. Truth: since audits M3 and M4 in fafceaf (PR #317) the server derives `authorUsername` from the caller's uid, rejecting a caller with no username via `400 { error: 'You must set a username before publishing a recipe' }` at recipes.js:555-558, stamps `createdAt` itself, and recomputes `servingPrice` from the submitted ingredients and servings before bounds validation at recipes.js:537-548, so the client's figure is preview-only; the same recompute runs on edit at recipes.js:654-660. `CREATABLE_RECIPE_FIELDS` now equals `EDITABLE_RECIPE_FIELDS` and carries neither `authorUsername` nor timestamps (server/util/recipeFields.js:33-48). Checked: the cited lines in this tree.
- **`submitId`** (optional body field, 1 to 64 letters, digits, `-` or `_`, else `400 { error: 'submitId is invalid' }`): the form's id for this publish, the same on every try until one is confirmed. A repeat within two days gets the recipe the first try saved, unchanged: `200 { _id, pendingReview, alreadySaved: true, nutritionData }` (the saved facts, or null), with no quota charge or scan. The ids live in `recipeSubmits` (`{uid}:{submitId}` → `recipeId`, removed by a TTL index). The recipe takes that `recipeId` as its `_id`, so two tries running at once also store one recipe.
- **Response:** `201 { _id: ObjectId, pendingReview: boolean }`; `400 { error }` when a non-empty `recipeImage` isn't the caller's own upload under `recipeImages/{uid}/` (`recipeImageUrlError`, server/util/firebaseStorage.js:95); `400 { error: 'You must set a username before publishing a recipe', code: 'USERNAME_REQUIRED' }`; `422 { error: <friendly message>, code: 'CONTENT_BLOCKED' }` on a high-confidence automod verdict (server/util/automod.js:99); `429 { error: 'Daily recipe-creation limit reached — please try again tomorrow.', code: 'DAILY_QUOTA_EXCEEDED' }`; `503 { error, code: 'QUOTA_CHECK_UNAVAILABLE' }`; `401` (auth), `403` (`ACCOUNT_BANNED`/`ACCOUNT_SUSPENDED`), `429` (`RATE_LIMITED`)
- **Client:** `src/api/recipes.ts` → `RecipeAPI.addRecipe()` — used by `src/pages/AddRecipe/useRecipeForm.ts` (uploads image to Firebase Storage and fetches nutrition via the server proxy first, then posts). It doesn't send `authorUsername`; the server stamps it. An error with `code: 'USERNAME_REQUIRED'` returns `{ status: 'username-required' }`. The form then saves the draft and sends the user to `/create-username` with the draft as the return path, or, if the draft can't be saved, stays put with an error toast so the recipe isn't lost (DV-P3). Any other non-401 axios error returns `{ status: 'error', message: response.data.error }`, so the daily-limit and 503 messages reach the user's toast as the server wrote them.
- **Notes:** text + image are moderated concurrently (text fails open, image fails closed); a **medium** verdict still saves the recipe but holds it as `pending_review` via `holdRecipeForReview` (report filed first, then status flipped) and returns `pendingReview: true`. Also pushes `{recipeId}` (the string id) onto the author's `userRecipeData.userRecipes` and busts the facets cache.

### PUT /api/editRecipe
- **Handler:** `server/routes/recipes.js:710`
- **Middleware:** `verifyToken`, `requireActive`, `recipeWriteLimiter`
- **Request:** query — `recipeId` (required; `400 { error: 'recipeId is required' }`); body — same required-fields + bounds validation as addRecipe (same 400s). A `recipeImage` that differs from the stored one must be the caller's own upload (same 400 as addRecipe); an unchanged one is accepted as stored, and one an earlier edit replaced (listed in the recipe's internal `replacedImages`) is ignored, so the current photo stays (a tab opened before the photo was replaced). Only `EDITABLE_RECIPE_FIELDS` are `$set` (content fields + `recipeImage`, `nutritionData`, `servingPrice`, `totalTime`); server stamps `editedAt`.
- **Response:** `200` the full updated recipe document (raw `findOneAndUpdate` result, **no** public projection), with `authorUsername` set to the author's current handle and `authorPhotoURL` added through `withAuthorIdentity`, the same as `GET /getRecipe`, because the client writes it straight into its recipe cache; `404 { error: 'Recipe not found' }` (before ownership check, and again if deleted mid-request); `409 { error, code: 'EDIT_CONFLICT' }` when another edit replaced the photo mid-request (nothing is saved; saving again works); `403 { error: 'Forbidden' }` when `recipe.userId !== req.uid`; `422 CONTENT_BLOCKED` on a high automod verdict (previous version stays); when the image changed, `429 { error: 'Daily image-upload limit reached — please try again tomorrow.', code: 'DAILY_QUOTA_EXCEEDED' }` or `503 { error, code: 'QUOTA_CHECK_UNAVAILABLE' }` from the `VISION_QUOTA` charge (20 per account and 1000 global per day, fails closed; recipes.js:768, server/util/paidQuota.js:148). A text-only edit is never charged. `401`/`403`/`429` per middleware
- **Client:** `src/api/recipes.ts` → `RecipeAPI.editRecipe()` — used by `src/pages/AddRecipe/useRecipeForm.ts` (via `src/pages/EditRecipe/EditRecipe.tsx`). Like `addRecipe`, a non-401 error surfaces the server's `error` text.
- **Notes:** replacing the photo deletes the old file and its `_400x400`, `_800x800` and `_1600x1600` resized copies from Storage after the edit commits (best-effort, only under the author's own `recipeImages/{uid}/`, and not while another of their recipes uses the photo or one of its copies). The image is only re-moderated when the URL changed. A medium verdict re-holds as `pending_review` — but never downgrades an existing `hidden`/`unpublished` takedown; a clean edit does **not** clear an existing hold. Busts the facets cache. Because the response is unprojected, internal admin stamps (`moderatedBy` etc.), if present, are returned to the owner here (recipes.js:668–685).

### DELETE /api/deleteRecipe
- **Handler:** `server/routes/recipes.js:689`
- **Middleware:** `verifyToken` (no `requireActive`, no rate limiter)
- **Request:** query — `recipeId` (required; `400 { error: 'recipeId is required' }`)
- **Response:** `200 { deleted: true }`; `404 { error: 'Recipe not found' }`; `403 { error: 'Forbidden' }` (not owner); `401`
- **Client:** `src/api/recipes.ts` → `RecipeAPI.deleteRecipe()` — used by `src/pages/SingleRecipe/DataSections/RecipeControls/RecipeControls.tsx`
- **Notes:** runs `teardownRecipeDocs` in a Mongo transaction (server/util/teardownRecipe.js): deletes the recipe, all its `ratings` docs, and pulls its id from every user's `savedRecipes`/`madeRecipes`/`userRecipes`. Then busts the facets cache and best-effort deletes the Storage image and its three resized copies after commit, unless another of the author's recipes uses the photo or a copy of it (a failure never 500s).

### Admin moderation / curation

### PATCH /api/admin/recipes/:id/moderation
- **Handler:** `server/routes/recipes.js:731`
- **Middleware:** `verifyToken`, `requireAdmin`
- **Request:** params — `id`; body — `status` must be exactly `'hidden'` or `'active'` (`400 { error: "status must be 'hidden' or 'active'" }`)
- **Response:** `200 { _id, status }`; `404 { error: 'Recipe not found' }`; `401`/`403`
- **Client:** `src/api/reports.ts` → `ReportAPI.setRecipeModeration()` — used by `src/Components/AdminRecipeControls/AdminRecipeControls.tsx`, `src/pages/Admin/Reports/Reports.tsx`
- **Notes:** stamps `moderatedBy`/`moderatedAt`; writes a `recipe.hide`/`recipe.unhide` audit row; hide sends the owner a background "recipe hidden" email (unhide is silent). Reversible soft-hide — bypasses the owner check.

### PATCH /api/admin/recipes/:id/approve
- **Handler:** `server/routes/recipes.js:775`
- **Middleware:** `verifyToken`, `requireAdmin`
- **Request:** params — `id`; no body
- **Response:** `200 { _id, status }` (status will be `'active'`); `409 { error: 'Recipe not found or not pending review' }` when the recipe isn't currently `pending_review` (also makes double-clicks idempotent); `401`/`403`
- **Client:** `src/api/admin.ts` → `AdminAPI.approveRecipe()` — used by `src/Components/AdminRecipeControls/AdminRecipeControls.tsx`, `src/pages/Admin/Reports/Reports.tsx`
- **Notes:** clears an **automated** hold via `restoreHeldRecipe` (scoped to `status: 'pending_review'`, so it can never resurrect an admin takedown; writes the `recipe.approve` audit), then closes the open automod report(s) as `dismissed`. Deliberate ordering: recipe goes live first, report closes second.

### PATCH /api/admin/recipes/:id/publish
- **Handler:** `server/routes/recipes.js:804`
- **Middleware:** `verifyToken`, `requireAdmin`
- **Request:** params — `id`; body — `published` must be a boolean (`400 { error: 'published must be a boolean' }`)
- **Response:** `200 { _id, status }` (`'active'` or `'unpublished'`); `404 { error: 'Recipe not found' }`; `401`/`403`
- **Client:** `src/api/admin.ts` → `AdminAPI.setRecipePublished()` — used by `src/Components/AdminRecipeControls/AdminRecipeControls.tsx`
- **Notes:** editorial de-publish, deliberately distinct from moderation — stamps `publishUpdatedBy/At` (not `moderatedBy`); audits `recipe.publish`/`recipe.unpublish`. Filtered from public reads identically to `hidden`.

### PATCH /api/admin/recipes/:id/feature
- **Handler:** `server/routes/recipes.js:835`
- **Middleware:** `verifyToken`, `requireAdmin`
- **Request:** params — `id`; body — `featured` must be a boolean (`400 { error: 'featured must be a boolean' }`)
- **Response:** `200 { _id, featured: boolean }`; `404 { error: 'Recipe not found' }`; `401`/`403`
- **Client:** `src/api/admin.ts` → `AdminAPI.setRecipeFeatured()` — used by `src/Components/AdminRecipeControls/AdminRecipeControls.tsx`
- **Notes:** stamps `featuredBy`/`featuredAt`; audits `recipe.feature`/`recipe.unfeature`. Featured recipes pin to the front of `getTrendingRecipes`.

### Saves

### POST /api/recipes/:id/save
- **Handler:** `server/routes/recipes.js:865`
- **Middleware:** `verifyToken`, `requireActive`
- **Request:** params — `id` (recipe id; `400 { error: 'recipeId is too long' }` past 64 characters, `MAX_RECIPE_ID_LENGTH` in `server/util/listLimits.js`; the required branch is unreachable since Express won't match an empty param)
- **Response:** `200 { saved: true }`; `409 { error: 'Recipe already saved' }`; `409 { error, code: 'LIST_FULL' }` when the saved list already holds 2,000 recipes (D5; unsave is never capped); `401`/`403`
- **Client:** `src/api/recipes.ts` → `RecipeAPI.saveRecipe()` — used by `src/hooks/useSaveRecipe.ts`
- **Notes:** single atomic conditional write (`savedRecipes.recipeId $ne` filter + `$push {recipeId, dateSaved}`, upsert with dup-key retry) closes the double-save TOCTOU; `numTimesSaved` is incremented only when the push actually landed. Does not verify the recipe id exists.

### GET /api/getSavedRecipe
- **Handler:** `server/routes/recipes.js:901`
- **Middleware:** `verifyToken`
- **Request:** query — `recipeId` (required; `400 { error: 'recipeId is required' }`)
- **Response:** `200` the saved entry `{ recipeId: string, dateSaved: string, collectionIds?: string[] }` or `null` when not saved (`collectionIds` is written by the collections routes, not here); `401`
- **Client:** `src/api/recipes.ts` → `RecipeAPI.getSavedRecipe()` — used by `src/Components/AddToCollection/AddToCollectionPopover.tsx`

### GET /api/getSavedRecipeIds
- **Handler:** `server/routes/recipes.js:916`
- **Middleware:** `verifyToken`
- **Request:** none
- **Response:** `200 string[]` (the current user's saved recipe ids; `[]` when none); `401`
- **Client:** `src/api/recipes.ts` → `RecipeAPI.getSavedRecipeIds()` — used by `src/hooks/useSaveRecipe.ts` (one request resolves saved state for a whole grid)

### DELETE /api/recipes/:id/save
- **Handler:** `server/routes/recipes.js:925`
- **Middleware:** `verifyToken`, `requireActive`
- **Request:** params — `id` (recipe id)
- **Response:** `200 { unsaved: true }`; `404 { error: 'Recipe not in saved list' }`; `401`/`403`
- **Client:** `src/api/recipes.ts` → `RecipeAPI.unsaveRecipe()` — used by `src/hooks/useSaveRecipe.ts`
- **Notes:** atomic conditional `$pull` (mirror of save); `numTimesSaved` decremented via a `$max` pipeline floor at 0, only when the pull removed an entry.

### Made

### POST /api/madeRecipe
- **Handler:** `server/routes/recipes.js:957`
- **Middleware:** `verifyToken`, `requireActive`
- **Request:** query — `recipeId` (required, one string of at most 64 characters; `400 { error: 'recipeId is required' }` or `400 { error: 'recipeId is too long' }`); no body
- **Response:** `200 { made: true }` on a first or repeat mark; `409 { error, code: 'LIST_FULL' }` when the made list already holds 2,000 recipes and this one isn't in it (D5); `401`/`403`
- **Client:** `src/api/recipes.ts` → `RecipeAPI.madeRecipe()` — used by `src/pages/SingleRecipe/Buttons/MadeRecipeBtn.tsx` (client no-ops to `undefined` when signed out)
- **Notes:** `$addToSet { madeRecipes: { recipeId } }` (idempotent, no date stored); the recipe's `numTimesMade` counter is bumped only on the user's first make, keyed off the atomic write result.

### GET /api/checkMadeRecipe
- **Handler:** `server/routes/recipes.js:987`
- **Middleware:** `verifyToken`
- **Request:** query — `recipeId` (required; `400 { error: 'recipeId is required' }`)
- **Response:** `200 { made: boolean }`; `401`
- **Client:** `src/api/recipes.ts` → `RecipeAPI.checkMadeRecipe()` — used by `src/pages/SingleRecipe/Buttons/MadeRecipeBtn.tsx` (client no-ops to `undefined` when signed out)

#### DRIFT — recipes

- **`checkMadeRecipe` response shape mismatch (real bug surface):** the server returns `{ made: boolean }` (server/routes/recipes.js:997) and stores made entries as `{ recipeId }` with no date, but `src/pages/SingleRecipe/Buttons/MadeRecipeBtn.tsx:20,29` casts the result to `{ datesMade?: string[] }` and derives `numTimesMade`/`lastDateMade` from it. `datesMade` is always `undefined` from the server, so the "once an hour" re-make throttle only works off the component's optimistic cache write within a session and silently resets on refetch/reload.

> **[Reconciled 2026-08-27]:** Stale: the client half of this bug. Truth: fixed in 089f11d on 2026-07-08; MadeRecipeBtn.tsx:19,28 now types the response as `{ made: boolean }` and derives nothing from `datesMade`. The server half is unchanged and still returns `{ made: boolean }`, now at recipes.js:1033. Checked: both files in this tree.
- **`RecipeDBResponseType` over-declares:** `src/types.ts:252` includes `page`, `filters`, `entries_per_page`, but `GET /api/recipes` only ever returns `{ recipeList, total_results }` (server/routes/recipes.js:160).
- **List endpoints typed as full `RecipeType[]` but server ships the lean card projection:** `getAllRecipes().recipeList`, `getTrendingRecipes()`, `getForYouRecipes()`, and `getRandomRecipe()` are all typed `RecipeType`/`RecipeType[]` in `src/api/recipes.ts:91,130,136,144`, yet the server projects `publicRecipeCardProjection` — fields like `description`, `ingredients`, `instructions`, `nutritionData`, `views`, `userId`, `createdAt`, `authorUsername` are absent at runtime.

> **[Reconciled 2026-08-27]:** Stale: both over-promise items, this one and the `RecipeDBResponseType` one above it. Truth: resolved on the client; `RecipeDBResponseType` now declares only `{ recipeList: RecipeCardType[], total_results }` (src/types.ts:265-268, with a comment that the old fields "were never sent by the server"), and `getTrendingRecipes`, `getForYouRecipes`, and `getRandomRecipe` are typed `RecipeCardType[]` / `RecipeCardType | null` (src/api/recipes.ts:130,136,144). Checked: those files in this tree.
- ~~**`addRecipe` still sends one dead field, `authorUsername`.**~~ Fixed 2026-12-22 (DV-27): `addRecipe` no longer calls `GET /api/getUsername` and the create body is typed without `authorUsername`. An account with no username learns it only after the image upload and nutrition lookup; `addRecipe` deletes the upload. Since DV-P3 the server's `USERNAME_REQUIRED` code sends the user to `/create-username` (see the `addRecipe` client note).
- **`PUT /editRecipe` returns the raw document, not the public projection:** unlike `getRecipe`, the edit response (server/routes/recipes.js:668–685) carries any internal admin stamps (`moderatedBy/At`, `featuredBy/At`, `publishUpdatedBy/At`) present on the doc back to the owner — inconsistent with the whitelist rationale in `server/util/recipeFields.js`.
- **Unreferenced sort option:** `order=top` in `GET /recipes` (server/routes/recipes.js:137) has no client caller (`trending` is used by `src/pages/Home/HomeBrowseByMeal.tsx:61`; the browse UI uses the other seven).
- **Unreachable validation branches:** the `400 'recipeId is required'` guards in `POST /recipes/:id/save` (recipes.js:869) and `DELETE /recipes/:id/save` (recipes.js:929) can't fire — an empty `:id` never matches the route.
## Ratings & Reviews

All routes live in `server/routes/reviews.js`, mounted at `/api` (server/app.js). Rating and review data share a single `ratings` collection document keyed by the unique `{ userId, recipeId }` pair — a doc can be rating-only, review-only, or both, and every write route defaults the missing half's fields so the shape stays consistent. `username` on the doc is a denormalized display field written once on insert; identity is always the token-derived uid.

### POST /api/addRating
- **Handler:** `server/routes/reviews.js:52`
- **Middleware:** `verifyToken` → `requireActive` → `reviewWriteLimiter`
- **Request:** query `recipeId` (string, required), `rating` (string, required; parsed with `parseFloat`, must be 1–5 inclusive). No body.
  - `400 {error:'User not found'}` — no `usernames` doc for `req.uid` (checked before param validation, reviews.js:58-59)
  - `400 {error:'recipeId and rating are required'}` — missing/non-string params
  - `400 {error:'Invalid rating'}` — `parseFloat` yields NaN
  - `400 {error:'Rating must be between 1 and 5'}`
- **Response:** `200 {rated: true}`. Plus `401` (verifyToken), `403 {error, code, reason}` (requireActive), `429 {error, code:'RATE_LIMITED'}`.

> **[Reconciled 2026-08-27]:** Stale: the status list omits the target checks added by audit M2. Truth: the recipe must exist, be publicly visible, and not be the caller's own; a nonexistent, hidden, unpublished, or pending target returns `404 { error: 'Recipe not found' }` and self-rating returns `403 { error: 'You cannot rate or review your own recipe' }`, both from `checkRatableRecipe` at reviews.js:90-99, called at 125-128. Checked: server/routes/reviews.js as cited, commit fafceaf, PR #317.
- **Client:** `src/api/recipes.ts:511` → `RecipeAPI.addRating(recipeId, rating)` — used by `src/pages/SingleRecipe/DataSections/RatingsAndReviews/Ratings/Ratings.tsx:44`. Returns `null` without calling if not signed in.
- **Notes:** Upsert via `upsertWithDupRetry` on the unique `{userId, recipeId}` index (concurrent double-submit → E11000 retried as plain update). On insert, review fields are defaulted to `''`. Recomputes and persists the recipe's aggregate `rating: {rateCount, rateValue, breakdown}` via `recomputeRecipeRating` (server/util/recipeRating.js), which excludes moderation-hidden docs and non-numeric ratings. `breakdown` (added §D PR-A) is a `{1..5: number}` per-star histogram of the counted ratings (each bucketed by nearest whole star, buckets sum to `rateCount`); new recipes seed it all-zero, and the one-off backfill is `server/scripts/reconcileRatingAggregates.js --apply`. The recompute bumps a server-only `ratingRevision` counter on the recipe before it reads the ratings and writes the aggregate only if that counter hasn't moved, so when two recomputes race the newer read wins and an older snapshot never overwrites it (CR-10). `ratingRevision` isn't in any public projection; a recipe without it starts at 1 on its first recompute.

### POST /api/newReview
- **Handler:** `server/routes/reviews.js:97`
- **Middleware:** `verifyToken` → `requireActive` → `reviewWriteLimiter`
- **Request:** body `{recipeId: string, reviewText: string}` (both required; `reviewText` must be a string with at least one non-whitespace character).
  - `400 {error:'recipeId and reviewText are required'}`
  - `400 {error:'Review text cannot be empty'}`: empty or whitespace-only `reviewText` (CR-22). A rating alone goes through /addRating.
  - `400 {error:'Review cannot exceed 2000 characters'}` — `DESCRIPTION_MAX_LENGTH` = 2000 (server/util/recipeLimits.js:7)
  - `422 {error: <friendly message>, code:'CONTENT_BLOCKED'}` — `moderateText(reviewText, 'review')` verdict not clean; both high and medium confidence block inline via `respondBlocked` (server/util/automod.js:99), which also fires a best-effort `content.blocked` audit row
  - `400 {error:'Username not found for this user'}` — no `usernames` doc
- **Response:** `200` = the full updated `ratings` document (re-fetched after upsert: `_id, userId, recipeId, username, rating, ratingLastUpdated, reviewText, reviewCreatedAt, reviewLastUpdated`, timestamps as **numeric epoch-ms** (`Date.now()`); `''` remains the "no review yet" sentinel on rating-only docs). A taken-down doc also carries `moderationHidden: true`; the admin stamps `moderatedBy`/`moderatedAt` are projected out (`reviewInternalStampsExclusion`, server/util/moderation.js; CR-17). Plus `401/403/429` as above.

> **[Reconciled 2026-08-27]:** Stale: same status omission as /addRating, and the timestamp wording overgeneralizes. Truth: /newReview runs the same M2 target gate at reviews.js:169-172 with the same 404 and 403 bodies; also `ratingLastUpdated` is written by /addRating as a BSON Date (reviews.js:136), so on a doc rated before it was reviewed that one field serializes as an ISO string, while `reviewCreatedAt` and `reviewLastUpdated` are numeric epoch-ms (reviews.js:189-197). The V5 code half itself merged as PR #303, commit 3e3feda, on 2026-07-12. Checked: reviews.js as cited plus `gh pr view 303`, state MERGED.
- **Client:** `src/api/recipes.ts:516` → `RecipeAPI.newReview(recipeId, text)` — used by `src/pages/SingleRecipe/DataSections/RatingsAndReviews/Reviews/AddReview.tsx:37`.
- **Notes:** Upsert on `{userId, recipeId}`; on insert `rating: null` is defaulted so a review-before-rating doc never poisons the aggregate. No rating recompute (text doesn't affect the score). **V5 cutover:** timestamps flipped from `Date.now().toString()` strings to numeric epoch-ms; pre-migration prod docs remain strings until the coupled `normalizeRatingTypes.js --apply` run (the two must ship together — the New/Top sorts compare BSON type first).

### GET /api/checkIfReviewed
- **Handler:** `server/routes/reviews.js:141`
- **Middleware:** `verifyToken`
- **Request:** query `recipeId` (string, required). `400 {error:'recipeId is required'}` otherwise.
- **Response:** `200 {reviewed: true, ...<ratings doc>}` if the authenticated user has a doc for this recipe, else `200 {reviewed: false}`. The doc keeps `moderationHidden` but drops the admin stamps `moderatedBy`/`moderatedAt` (CR-17). Plus `401`.
- **Client:** `src/api/recipes.ts:526` → `RecipeAPI.checkIfReviewed(recipeId)` — used by `src/pages/SingleRecipe/DataSections/RatingsAndReviews/RatingsAndReviews.tsx:36` (react-query).
- **Notes:** Scoped strictly to `req.uid`; a "doc exists" answer, so `reviewed: true` also fires for rating-only docs with empty `reviewText`.

### POST /api/editReview
- **Handler:** `server/routes/reviews.js:162`
- **Middleware:** `verifyToken` → `requireActive` → `reviewWriteLimiter`
- **Request:** JSON body `{recipeId: string, text: string}` (both required; `text` must have at least one non-whitespace character). To remove the text, call /deleteReview. The pre-§D query form (`?recipeId=&text=`) is still accepted as a **backward-compat fallback**; the body wins when both are present. The query form corrupts text containing `&`/`#`/`%`/`+` and is slated for removal one release after the frontend switches to the body (PR-B).
  - `400 {error:'recipeId and text are required'}`
  - `400 {error:'Review text cannot be empty'}`: empty or whitespace-only `text` (CR-22)
  - `400 {error:'Review cannot exceed 2000 characters'}`
  - `422 {error, code:'CONTENT_BLOCKED'}` — same `moderateText` gate as /newReview
  - `404 {error:'Review not found'}` — update matched 0 docs (non-author can never match, since the filter is `{userId: req.uid, recipeId}`, so a miss is purely "no such doc" — not-found, not a permissions failure; normalized from `403` alongside the delete routes below, house convention per `drafts.js`)
- **Response:** `200 {edited: true}`. Plus `401/429`.
- **Client:** `src/api/recipes.ts:533` → `RecipeAPI.editReview(recipeId, text)` — used by `src/pages/SingleRecipe/DataSections/RatingsAndReviews/Reviews/RecipeReview.tsx:59`.
- **Notes:** Updates `reviewText` + `reviewLastUpdated` only (`reviewLastUpdated` is now numeric epoch-ms `Date.now()`, per the V5 cutover — see /newReview). As of §D PR-A both create and edit accept a JSON body (`newReview`→`reviewText`, `editReview`→`text`); the field-name difference remains but the transport is now aligned.

### DELETE /api/deleteReview
- **Handler:** `server/routes/reviews.js:194`
- **Middleware:** `verifyToken` (deliberately no `requireActive`/rate limiter — self-service removal of own content stays allowed for suspended/banned accounts, per comment at reviews.js:230 which covers both delete routes)
- **Request:** query `recipeId` (string, required). `400 {error:'recipeId is required'}`; `404 {error:'Review not found'}` if the user has no doc for this recipe (normalized from `403` — see the DRIFT note below, now resolved).
- **Response:** `200 {deleted: true}`. Plus `401`.
- **Client:** `src/api/recipes.ts:540` → `RecipeAPI.deleteReview(recipeId)` — used by `src/pages/SingleRecipe/DataSections/RatingsAndReviews/Reviews/RecipeReview.tsx:68`.
- **Notes:** Removes the written review but KEEPS any star rating. One `updateOne` blanks `reviewText`/`reviewLastUpdated`, then a conditional `deleteOne` removes the doc only if, at write time, it has no rating (`null`/`''`/absent), no review text, and isn't taken down (`moderationHidden: true`). A rating that lands between the two writes keeps the doc (CR-19). A taken-down doc is never deleted: it stays as an empty hidden doc, so a later /newReview or /addRating lands on it and stays hidden until an admin restores it (AC-9). The author's UI is unchanged, since an empty doc shows the review composer. No aggregate recompute (a deleted doc had no rating).

### DELETE /api/removeRating
- **Handler:** `server/routes/reviews.js:233`
- **Middleware:** `verifyToken` (no `requireActive`, same rationale as /deleteReview)
- **Request:** query `recipeId` (string, required). `400 {error:'recipeId is required'}`; `404 {error:'Rating not found'}` if no doc.
- **Response:** `200 {removed: true}`. Plus `401`.
- **Client:** `src/api/recipes.ts:545` → `RecipeAPI.removeRating(recipeId)` — used by `src/pages/SingleRecipe/DataSections/RatingsAndReviews/Ratings/Ratings.tsx:57`.
- **Notes:** Mirror of /deleteReview: one `updateOne` sets `rating: null, ratingLastUpdated: ''`, then the same conditional `deleteOne` removes the doc only if it has no review text at write time and isn't taken down (CR-19, AC-9). Always recomputes the recipe aggregate so the removed star stops counting. The missing-doc status now matches /deleteReview and /editReview (404 on all three — see the DRIFT note below, now resolved).

### GET /api/getReviews
- **Handler:** `server/routes/reviews.js:270`
- **Middleware:** `optionalAuth` (anonymous-friendly)
- **Request:** query `recipeId` (string, required — `400 {error:'recipeId is required'}`), `page` (int, default 0), `reviewsPerPage` (int, default 5, floored at 1 since [#306](https://github.com/jclind/prepify/pull/306) — negative values 500'd via negative skip/limit — and capped at `MAX_PER_PAGE` = 50, reviews.js:19), `filter` (`'new'` → sort `reviewCreatedAt` desc, `'top'` → sort `rating` desc, anything else → natural order).
- **Response:** `200 {reviews: [...], totalCount: number}` — each review is the raw ratings doc (only docs with non-empty `reviewText` and not `moderationHidden` via `REVIEW_VISIBLE`, server/util/moderation.js:33) plus a derived `isCurrentUser: boolean` and, added in §D PR-A, the author's `photoURL: string | null` and `displayName: string | null`.

> **[Reconciled 2026-08-27]:** Stale: "each review is the raw ratings doc", and the Notes line below about authors' `userId` being visible to anonymous callers. Truth: since audit M1 in fafceaf (PR #317), both public review reads project through the `REVIEW_PUBLIC_FIELDS` allowlist, `{_id, recipeId, username, rating, ratingLastUpdated, reviewCreatedAt, reviewLastUpdated, reviewText}` at reviews.js:32-45; the author's uid is fetched for the isCurrentUser join and avatar enrichment but stripped from the response by `pickFields` at reviews.js:364,375-385. /getSingleUserReviews projects the same way at 486 and 498, and its joined `recipeData` goes through `publicRecipeProjection` at 459, so it is no longer the full recipe body. Checked: server/routes/reviews.js as cited.
- **Client:** `src/api/recipes.ts:549` → `RecipeAPI.getReviews(recipeId, filter, page, reviewsPerPage)` — used by `src/pages/SingleRecipe/DataSections/RatingsAndReviews/Reviews/ReviewsContainer.tsx:40` (react-query).
- **Notes:** `isCurrentUser` is derived from the *verified* token uid (`req.uid`) matching the doc's `userId` — never from any client-supplied identity. `photoURL`/`displayName` are the approved `userProfiles.publicPhotoURL`/`publicName`, from a single batched query keyed on the docs' stable `userId` (the rating doc stores neither), through `resolveAuthorIdentities` (server/util/authorIdentity.js). They are never read from Firebase Auth, which a client can write directly. The lookup is failure-tolerant and bounded (an error, a lookup over 1.5s, or a reviewer with nothing approved yields `null` for both fields and never fails the list), and a reviewer whose profile is private gets `null` for both, except to themselves and admins — same degrade-gracefully pattern as `getPublicProfile`. Legacy docs lacking a `userId` skip the lookup entirely. Raw docs are spread as-is, so authors' `userId` (Firebase uid) and denormalized `username` are visible to anonymous callers.

### GET /api/getSingleUserReviews
- **Handler:** `server/routes/reviews.js:311`
- **Middleware:** `optionalAuth` (public; a valid token sets `req.uid`/`req.isAdmin`), since D2 of the 2026-11-06 review fix plan.
- **Request:** query `username` (required — `400 {error:'username is required'}`; only truthiness checked, no type check), `page` (int, default 0), `reviewsPerPage` (int, default 5, floored at 1 since [#306](https://github.com/jclind/prepify/pull/306), capped at 50), `filter` (`'new'`/`'top'` as above), `returnRecipeData` (string; recipe join only when exactly `'true'`).
- **Response:** `200 {reviews: [...], totalCount: number}`.
  - Unknown handle → `200 {reviews: [], totalCount: 0}` (not a 404).
  - Private profile (`userProfiles.isPublic === false`) → the same empty `200`, so the response doesn't reveal the account exists, except to the owner (`req.uid` is the handle's uid) and admins, who get the list (D2, AC-11). Names on individual reviews elsewhere are unchanged.
  - With `returnRecipeData=true`, each review gains `recipeImage`, `recipeTitle`, and full `recipeData`, and ratings whose recipe is soft-hidden (`RECIPE_VISIBLE` statuses `hidden`/`unpublished`/`pending_review`) are filtered INSIDE the aggregation before paging, so `totalCount` counts only rows the list can actually show (the Load-More fix, reviews.js:379-387). The `$lookup` normalizes recipe `_id` via `$toString` to span native-ObjectId and legacy-string ids.
  - Without it, a plain find/count over `{userId, ...REVIEW_VISIBLE}` — note this variant includes rating-only docs (no `reviewText $ne ''` filter, unlike /getReviews), which is what the account "Ratings" list wants.
- **Client:** `src/api/recipes.ts:575` → `RecipeAPI.getSingleUserReviews(page, reviewsPerPage, filter, returnRecipeData)` — used by `src/pages/Account/UserRatings/UserRatings.tsx:121`. The client always resolves `username` from `AuthAPI.getUsername()` (own handle) and returns `null` if signed out.
- **Notes:** Addressed by public handle but resolved case-insensitively to the stable uid via `usernames.username_lower` before querying, so renames don't orphan the list. Suppresses moderation-hidden reviews even for the author viewing their own list.

### PATCH /api/admin/reviews/moderation
- **Handler:** `server/routes/reviews.js:424`
- **Middleware:** `verifyToken` → `requireAdmin`
- **Request:** body `{recipeId: string, userId: string, moderationHidden: boolean}` (all required; `400 {error:'recipeId and userId are required'}` / `400 {error:'moderationHidden must be a boolean'}`). `userId` is the report's `reportedUid`; a handle is no longer accepted (review fix 1c, 2026-11-06).
  - `404 {error:'Review not found'}` — no ratings doc matches `{userId, recipeId}`
- **Response:** `200 {recipeId, userId, username: <current handle, else the review's stored one, else null>, moderationHidden}`. Plus `401`, `403` (requireAdmin).
- **Client:** `src/api/reports.ts:75` → `ReportAPI.setReviewModeration(recipeId, userId, moderationHidden)` — used by `src/pages/Admin/Reports/Reports.tsx` (take down / restore from the reports queue, sending `report.reportedUid`; both buttons are disabled on a legacy review report with no uid).
- **Notes:** The match runs on `{userId, recipeId}`, never on a handle: a handle can pass to another account after a rename or account delete. Takedown sets a reversible `moderationHidden` flag plus `moderatedBy`/`moderatedAt` rather than blanking the text. Always recomputes the recipe aggregate (a hidden rating stops counting; restore re-counts it). A restore deletes the doc instead when the author emptied it while it was hidden (no rating, no text), so no blank review is listed or counted. Writes an audit row (`review.takedown`/`review.restore`, target `uid:recipeId`, labeled with the author's *current* handle) and, on takedown only, fires a background email to the author by uid (`notifyReviewTakenDown`); restore is silent.

#### DRIFT — reviews

- ~~**`getReviews` client sends a `username` query param the server never reads**~~ **[fixed with this regeneration]** — the client awaited `AuthAPI.getUsername()` and appended `username=...` (literally `username=null` when signed out), but the handler destructures only `recipeId, page, reviewsPerPage, filter` (reviews.js:272) and derives `isCurrentUser` from the verified token uid. The dead param and its extra username round-trip are removed from `RecipeAPI.getReviews`.
- ~~**`editReview` interpolates raw review text into the URL query string without encoding**~~ **[fixed with this regeneration]** — the client built `` `api/editReview?recipeId=${recipeId}&text=${text}` `` with no encoding, so any `&`, `#`, `%`, or `+` in the edited text truncated or corrupted what the server received. `RecipeAPI.editReview` now passes both values via axios `params`, which URL-encodes them. (The remaining asymmetry — create sends body `reviewText`, edit sends query `text` — stands, below.)
- **Create/edit field-name asymmetry** — the review text is body `reviewText` on create (reviews.js:99) but body `text` on edit (reviews.js:164). As of §D PR-A both accept a JSON body (edit also still honors the legacy `?text=` query form as a fallback), so the transport is aligned; only the field name differs.
- ~~**Missing-doc status inconsistency between the two delete routes**~~ **[fixed]** — `/deleteReview` and `/editReview` used to return `403` for "you have no doc for this recipe" while `/removeRating` returned `404` for the identical case. Both routes key the lookup on `req.uid`, so a miss is purely not-found, never a permissions failure (house convention per `drafts.js`: 404 = no such doc, 403 = exists but not yours). All three now return `404 {error: 'Review not found'}` / `404 {error: 'Rating not found'}` respectively.
- **`getSingleUserReviews` is a public any-username endpoint whose only client caller queries the caller's own handle** — the route takes arbitrary `username` with no auth, but `src/api/recipes.ts:581` hardwires `AuthAPI.getUsername()`. The public-profile surface does not use this endpoint (no other call sites in `src/`), so the arbitrary-username capability is currently reachable only by direct request. **[D2, 2026-12-11]** A private profile's list now comes back empty to anyone but its owner and admins; a public profile's list stays readable by handle.
- **Raw ratings docs leak internal fields to anonymous callers** — `/getReviews` (reviews.js:297-305) and `/getSingleUserReviews` spread the stored doc verbatim, exposing each author's Firebase `userId`, Mongo `_id`, and (on moderated-then-restored docs) `moderatedBy`/`moderatedAt`. Nothing secret-critical, but there is no projection layer.

> **[Reconciled 2026-08-27]:** Stale: this item says there is no projection layer on the public review reads. Truth: fixed by audit M1 in fafceaf (PR #317); `reviewPublicProjection` and `pickFields` over `REVIEW_PUBLIC_FIELDS` keep `userId`, `moderationHidden`, and the moderation stamps out of both /getReviews and /getSingleUserReviews responses, reviews.js:358-387 and 477-500. Checked: the handlers as cited.
## Auth & Account

### GET /api/getUsername
- **Handler:** `server/routes/auth.js:98`
- **Middleware:** `verifyToken`
- **Request:** none (uid taken from token; scoped to self so usernames can't be enumerated by id)
- **Response:** `200` bare JSON string (the username) or JSON `null` when not set; `401` from `verifyToken`
- **Client:** `src/api/auth.ts` → `getUsername()` (returns `null` without a request when signed out) — used by `src/context/AuthContext.tsx:221,363` (post-login username check → redirect to `/create-username`), `src/Components/Navbar/menu/useNavMenu.ts:16`, `src/pages/Settings/sections/ProfileSection.tsx:38`, `src/pages/CreateUsername/CreateUsername.tsx:52`, `src/pages/Account/useAccountData.ts:44`, `src/pages/PublicProfile/PublicProfile.tsx:143` (own-profile detection), `src/pages/SingleRecipe/.../ReviewOptions.tsx:31`, and internally by `RecipeAPI.getSingleUserReviews` in `src/api/recipes.ts` (`addRecipe` stopped calling it in DV-27)

### GET /api/checkUsernameAvailability
- **Handler:** `server/routes/auth.js:107`
- **Middleware:** none (public)
- **Request:** query `username` (string, required) — missing/non-string → `400 {error: 'username is required'}`. Lookup is case-insensitive (`username_lower`)
- **Response:** `200` bare JSON boolean — `true` = available, `false` = taken
- **Client:** `src/api/auth.ts` → `checkUsernameAvailability(username)` — used by `src/Components/Form/UsernameInput.tsx:50`, `src/pages/Settings/sections/ProfileSection.tsx:100`

### GET /api/getMyStatus
- **Handler:** `server/routes/auth.js:123`
- **Middleware:** `verifyToken`
- **Request:** none
- **Response:** `200 {status: 'active'|'suspended'|'banned', statusReason: string|null}` — defaults to `{status:'active', statusReason:null}` when no `users` doc exists; `401`
- **Client:** `src/api/auth.ts` → `getAccountStatus()` (note the name differs from the route) — used by `src/Components/AccountStatusBanner/AccountStatusBanner.tsx:18`
- **Notes:** Deliberately NOT behind `requireActive` — a suspended/banned user must be able to read their own status to see the banner (auth.js:119–122).

### POST /api/setUsername
- **Handler:** `server/routes/auth.js:143`
- **Middleware:** `verifyToken`, `requireActive`, `profileWriteLimiter`
- **Request:** query `username` (string, required) — the payload rides the **query string of a POST**, not the body; the client matches (`src/api/auth.ts:43`). Validation (auth.js:84-100): required, no whitespace, 3–30 chars, charset `[a-zA-Z0-9._-]` → `400 {error: <message>}`. Optional query `keepPhoto=1` (create-username only, see Notes)
- **Response:** `200 {success:true}`; `400` validation; `422 {error, code:'CONTENT_BLOCKED'}` on text-moderation block (context `'username'`, identity spam rules — no URLs/domains; the blocklist also rejoins a word split by `.`, `_` or `-`, AC-17); `409 {error:'Username already taken'}` on case-insensitive collision (pre-check plus the `username_lower` unique index catching the race, auth.js:189); `401`/`403`/`429` from middleware
- **Client:** `src/api/auth.ts` → `setUsername()` — used by `src/pages/CreateUsername/CreateUsername.tsx:84`, `src/context/AuthContext.tsx:252` (`updateProfileData`, only when changed)
- **Notes:** Upsert stamps `createdAt` once (`$setOnInsert`) for admin signup analytics. **Signup photo:** with `keepPhoto=1` (sent only by the create-username page), after the response, the photo already on the account's Firebase Auth record (a Google sign-in brings one) is screened and, if it passes, published like a saved one (`approveSignupPhoto`), unless the user already has a published photo or removed one (`publicPhotoURL` set, null included). A rejection is silent, and the photo is skipped when the Vision quota is spent. The Google name is never published here: the create-username page shows it in the display name box and sends what the user leaves there through `/updateDisplayName`, and a photo the user removed is cleared through `/updatePhoto`. **Rename propagation** (auth.js:207-217): ratings and reports denormalize the username, so a rename `updateMany`s `ratings.username` on the caller's rows (`{ userId: uid }`) and `reports.reportedUsername` on reports against the caller (`{ reportedUid: uid }`). Matching on the uid means a report filed against an earlier holder of the same handle keeps its label (fix plan 1c). A legacy row with no `userId` or `reportedUid` isn't updated. Recipes aren't rewritten: `recipes.authorUsername` keeps the handle saved at creation, and `GET /api/getRecipe` and `PUT /api/editRecipe` replace it with the author's current handle at read time (`withAuthorIdentity`, server/routes/recipes.js:469; D7). Recipe cards don't carry a handle at all.

### GET /api/getProfile
- **Handler:** `server/routes/auth.js:210`
- **Middleware:** `verifyToken`
- **Request:** none (self-scoped)
- **Response:** `200 {bio: string, location: string, isPublic: boolean, hideLocation: boolean}` — defaults `''`/`''`/`true`/`false` when unset, so pre-existing profiles read as public with location shown; `401`
- **Client:** `src/api/auth.ts` → `getProfile()` — used by `src/pages/Settings/sections/ProfileSection.tsx:43`, `src/pages/Settings/sections/PrivacySection.tsx:17`, `src/pages/Account/useAccountData.ts:50`

### POST /api/updateProfile
- **Handler:** `server/routes/auth.js:226`
- **Middleware:** `verifyToken`, `requireActive`, `profileWriteLimiter`
- **Request:** body `{bio?: string, location?: string}` — both optional; empty string clears the field; non-string → `400`; trimmed length caps bio 300 / location 80 → `400 {error: <message>}`
- **Response:** `200 {success:true}`; `400`; `422 {error, code:'CONTENT_BLOCKED'}` (bio+location moderated as one blob, context `'profile'`); `401`/`403`/`429`
- **Client:** `src/api/auth.ts` → `updateProfile(profile)` — used by `src/pages/Settings/sections/ProfileSection.tsx:208`, `src/pages/CreateUsername/CreateUsername.tsx:92` (both send only `{bio, location}`)
- **Notes:** Values trimmed before storage; upsert always writes both fields (an omitted field is stored as `''`, i.e. cleared — this is not a patch endpoint).

### POST /api/updatePhoto
- **Handler:** `server/routes/auth.js:266`
- **Middleware:** `verifyToken`, `requireActive`, `profileWriteLimiter`
- **Request:** body `{photoURL?: string}` — non-string (when present) → `400 {error:'photoURL must be a string'}`. Empty/omitted string **clears** the avatar (Admin SDK is passed `null`, auth.js:282)
- **Response:** `200 {success:true, photoURL: string}` (the URL of the approved copy, `''` on clear); `400` (also when the uploaded file is missing); `422 {error, code:'CONTENT_BLOCKED'}` on image-moderation block — **fails closed**: a scan outage rejects rather than applying an unscanned photo (auth.js:262–265); before a non-empty URL is scanned, `429 { error: 'Daily image-upload limit reached — please try again tomorrow.', code: 'DAILY_QUOTA_EXCEEDED' }` or `503 { error, code: 'QUOTA_CHECK_UNAVAILABLE' }` from the shared `VISION_QUOTA` charge (auth.js:304; clearing is never charged); `401`/`403`/`429`
- **Client:** `src/api/auth.ts` → `updatePhoto(photoURL)` — used by `src/context/AuthContext.tsx:247` (`updateProfileData`)
- **Notes:** This is the moderation hook for avatars: the client uploads the file itself to Firebase Storage at `profilePhotos/{uid}` (AuthContext.tsx:233) and POSTs only the download URL. The owner can overwrite that file at any time, so the **server** copies it to `approvedPhotos/{uid}/{uuid}`, which no client can write, and scans the copy. A copy that fails is deleted. One that passes is published as `userProfiles.publicPhotoURL` (what other people see) and set as the Firebase Auth `photoURL` (what the user's own client shows), and the copy it replaced is deleted. Clearing needs no scan.

### POST /api/updateDisplayName
- **Handler:** `server/routes/auth.js:296`
- **Middleware:** `verifyToken`, `requireActive`, `profileWriteLimiter`
- **Request:** body `{displayName: string}` — a string, or `400 {error:'displayName must be a string'}`; trimmed length > 50 → `400`. A blank (or whitespace) name removes it: `publicName` becomes `null`, the Firebase Auth name is cleared, and nothing is scanned
- **Response:** `200 {success:true, displayName: string}` (trimmed); `400`; `422 {error, code:'CONTENT_BLOCKED'}` (context `'displayName'`, identity spam rules; the blocklist strips invisible format characters and rejoins a word split by spaces or punctuation, AC-17. The name is stored as sent, invisible characters included); `401`/`403`/`429`
- **Client:** `src/api/auth.ts` → `updateDisplayName(name)` — used by `src/context/AuthContext.tsx:275`, `src/pages/CreateUsername/CreateUsername.tsx:88`
- **Notes:** Like updatePhoto, this is the server-side moderation hook — the client no longer writes `displayName` to Firebase Auth directly; after moderation the server publishes it as `userProfiles.publicName` (what other people see) and sets it on the Firebase Auth user (what the user's own client shows). Public pages never read the Auth values, which a client can still write directly.

### POST /api/updatePrivacy
- **Handler:** `server/routes/auth.js:320`
- **Middleware:** `verifyToken`, `requireActive`, `profileWriteLimiter`
- **Request:** body `{isPublic: boolean, hideLocation: boolean}` — **both required booleans** (the client always sends the full current state of both switches); non-boolean → `400 {error:'<field> must be a boolean'}`
- **Response:** `200 {success:true}`; `400`; `401`/`403`/`429`
- **Client:** `src/api/auth.ts` → `updatePrivacy(isPublic, hideLocation)` — used by `src/pages/Settings/sections/PrivacySection.tsx:51`
- **Notes:** These flags gate the public `/u/:username` view: `isPublic:false` makes both publicProfile endpoints 404; `hideLocation` blanks location there.

### GET /api/exportMyData
- **Handler:** `server/routes/auth.js:340`
- **Middleware:** `verifyToken`
- **Request:** none
- **Response:** `200` — `Content-Type: application/json`, `Content-Disposition: attachment; filename="prepify-data.json"`, pretty-printed body `{exportedAt, username, profile: {bio, location, isPublic, hideLocation, publicName, publicPhotoURL}|null, savedRecipes, collections, madeRecipes, recipes, drafts, ratings}`; `401`. `collections` is `userRecipeData.collections` (`[{id, name, createdAt}]`, so the `collectionIds` on saved entries resolve, CR-36) and `madeRecipes` is the raw made list (`[{recipeId}]`); both are `[]` for a user with no `userRecipeData` doc.
- **Client:** `src/api/auth.ts` → `exportMyData()` (fetches as blob, triggers browser download with the same filename) — used by `src/pages/Settings/sections/DangerSection.tsx:32`
- **Notes:** GDPR export contents: the user's OWN recipes/drafts are full bodies minus the internal admin moderation stamps (`recipeInternalStampsExclusion`, so no admin uids leak, auth.js:353–363); saved recipes are hydrated to bodies through `publicRecipeProjection` + `RECIPE_VISIBLE` — they're other users' recipes, read as a non-owner would — and a deleted/hidden save is preserved as its reference with `recipe: null` (auth.js:380–395). The user's ratings keep `moderationHidden` but drop `moderatedBy`/`moderatedAt` (CR-17). Not exported: bug reports and content reports the user filed, and the `users` status doc. NOT behind `requireActive`: export is one of the two writes/reads a moderated user is always allowed.

### POST /api/deleteAccount
- **Handler:** `server/routes/auth.js:449`
- **Middleware:** `verifyToken` → `requireRecentSignIn` — intentionally no `requireActive` (a banned/suspended user may always self-delete) and no rate limiter
- **Request:** none (uid from token)
- **Response:** `200 {success:true}`; `401` (missing, invalid, or revoked token); `401 {error, code:'REAUTH_REQUIRED'}` when the token's sign-in (`auth_time`) is more than 5 minutes old, with nothing deleted; `500` if the cascade throws (asyncHandler)
- **Client:** `src/api/auth.ts` → `deleteAccount()` — used by `src/context/AuthContext.tsx` (`deleteAccount`), which first forces Firebase reauthentication (the password, or a Google popup when the session signed in with Google; see `src/util/reauthMethod.ts`), then `user.getIdToken(true)` so the request carries a token from that reauth, then calls the API, then `signOut` + navigate home. `DangerSection.tsx` shows "We couldn't confirm it's you. Try again." on `REAUTH_REQUIRED`
- **Notes:** **Deletion cascade**, ordered so a partial failure leaves the login intact to retry: (1) one Mongo transaction removes own recipes, all ratings on them, everyone's saved/made/user references to them, the user's own ratings, and their `usernames`/`userProfiles`/`users`/`userRecipeData`/`recipeDrafts` docs, takes one off `numTimesSaved`/`numTimesMade` (floored at 0) on every other recipe in their saved and made lists, anonymizes reports they filed (`reporterUid: null`, keeping the moderation record), and clears `reporterUid` and `reporterEmail` on bug reports they filed while signed in (the reports stay in the admin queue, CR-35; an anonymous report has no uid to match, so its email stays) — the recipe part runs through the shared `teardownRecipeDocs` helper (three writes, filtered to documents that reference the recipes) to stay under transaction limits; (2) post-commit best-effort: rating recompute for surviving recipes the user reviewed (3 retries; failures go to Sentry and are stamped as `staleRatingRecipeIds` on the audit row for later reconciliation), Storage cleanup of recipe images and their resized copies, then a sweep of the whole `recipeImages/{uid}/` folder (in `FIREBASE_STORAGE_BUCKET` and any bucket the recipes' URLs name), `profilePhotos/{uid}`, and `approvedPhotos/{uid}/` (helpers never throw), and a `user.delete` audit entry capturing the handle (the usernames doc is already gone); (3) Firebase Auth account deleted **last** (auth.js:570). A save in flight during the delete can still add one count back (accepted race, 4g); `server/scripts/reconcileSaveMadeCounts.js` recomputes both counters from every user's saved and made lists (string and ObjectId ids both count), dry run by default, `--apply` writes only recipes whose counters haven't changed since the read, safe to rerun. Run `--apply` when traffic is quiet: a save paused between its list write and its counter bump can still leave one recipe one high, which a second run corrects.

## User Content Lists

### GET /api/getCreatedRecipes
- **Handler:** `server/routes/users.js:66`
- **Middleware:** `verifyToken`
- **Request:** query `page` (int, default 0, floored at 0), `recipesPerPage` (int, default 6, floored at 1, hard-capped at 50), `order` (`'old'` = oldest-first by `createdAt`; anything else = newest-first). No validation rejections; non-numeric params fall back to defaults. Both floors added in [#306](https://github.com/jclind/prepify/pull/306) (Wave 14 · C) — a negative `page` or `recipesPerPage` used to reach Mongo `.skip()`/`.limit()` as negative and 500
- **Response:** `200 {recipes: CreatedCard[], totalCount: number}` — recipes projected to `CREATED_CARD_PROJECTION` (`title, recipeImage, servingPrice, createdAt, views, numTimesSaved, numTimesMade, totalTime, rating` + `_id`); `401`
- **Client:** `src/api/recipes.ts` → `getCreatedRecipes(page, recipesPerPage, order)` (returns `null` when signed out) — used by `src/pages/Account/UserRecipes/UserRecipes.tsx:29` (always `order='new'`, per-page 6)
- **Notes:** Filter is `RECIPE_OWNER_VISIBLE`: excludes takedowns/de-publishes but includes the author's own `pending_review` recipes, so a held recipe doesn't silently vanish from their account (users.js:82–85). Whitelist projection structurally keeps admin-uid moderation stamps out of the response.

### GET /api/getSavedRecipes
- **Handler:** `server/routes/users.js:96`
- **Middleware:** `verifyToken`
- **Request:** query `page` (int, default 0, floored at 0), `recipesPerPage` (int, default 5, floored at 1, capped 50 — floors added in [#306](https://github.com/jclind/prepify/pull/306); this route slices in memory, so negatives silently returned `[]` rather than 500ing), `order` — save-time spellings `'newAdd'`/`'oldAdd'` plus legacy `'new'`/`'old'` (default newest-saved-first), or field sorts `'alpha'|'rating'|'timeShort'|'timeLong'`; `collectionId` (optional — filters to saved entries whose `collectionIds` include it; repeated param collapsed to first value), `q` (optional case-insensitive title substring; repeated param collapsed to first value). No 400s
- **Response:** `200 {recipes: SavedCard[], totalCount: number}` — projected to `SAVED_CARD_PROJECTION` (`title, recipeImage, servingPrice, totalTime, cuisine, rating` + `_id`); `401`
- **Client:** `src/api/recipes.ts` → `getSavedRecipes(page, recipesPerPage, order, collectionId?, q?)` (null when signed out) — used by `src/pages/Account/SavedRecipes/SavedRecipes.tsx:75` (per-page 6, sort values `newAdd/oldAdd/alpha/rating/timeShort/timeLong`, debounced search)
- **Notes:** Two paths: a search or field sort materializes the whole visible saved set, filters/sorts docs, then pages; otherwise a cheaper sort-entries-then-fetch-page path runs. Both apply `RECIPE_VISIBLE`, and `totalCount` counts only visible recipes (users.js:205–216) so soft-hidden saves can't leave the client's Load More button permanently live. Response preserves save-time order by re-keying find() results (string-compared ids to bridge legacy string `_id`s).

### GET /api/getAccountCounts
- **Handler:** `server/routes/users.js:214`
- **Middleware:** `verifyToken`
- **Request:** none
- **Response:** `200 {saved: number, ratings: number, recipes: number, drafts: number}` (via `getAccountCountsFor`, `server/util/accountCounts.js:8` — all keyed on uid; saved counted with `$size` server-side); `401`
- **Client:** `src/api/recipes.ts` → `getAccountCounts()` (null when signed out) — used by `src/pages/Account/useAccountData.ts:56`, `src/pages/Account/SavedRecipes/SavedRecipes.tsx:100`
- **Notes:** Counts are **unfiltered** by visibility (correct for the owner's own tabs); the public-profile endpoint deliberately does its own `RECIPE_VISIBLE` aggregate instead of reusing these (publicProfile.js:51–54).

> **[Reconciled 2026-08-27]:** Stale: "Counts are unfiltered by visibility". Truth: `getAccountCountsFor` now filters each count to match its tab, saved via `RECIPE_VISIBLE`, recipes via `RECIPE_OWNER_VISIBLE`, ratings via `REVIEW_VISIBLE` plus a visible-recipe join, with only drafts unfiltered (server/util/accountCounts.js:40-80); the change came with 7743a47, PR #279, whose module header notes that unfiltered counts left a badge reading higher than the grid it sits on. Checked: accountCounts.js and users.js:224-227 in this tree.

## Public Profiles

### GET /api/getPublicProfile
- **Handler:** `server/routes/publicProfile.js:19`
- **Middleware:** none (public)
- **Request:** query `username` (required) → `400 {error:'username is required'}`; resolved case-insensitively via `usernames.username_lower`
- **Response:** `200 {username, displayName, photoURL, bio, location, level, rank, xp, xpNext, pct, achievements (earned only), recipes (first 12, publicRecipeCardProjection, sorted createdAt desc + _id tiebreaker), recipesTotalCount, recipesSavesTotal, recipesMadeTotal}`; `404 {error:'Profile not found'}` for BOTH an unknown username and a profile with `isPublic:false` — identical responses so a private account's existence isn't leaked (publicProfile.js:90–96)
- **Client:** `src/api/publicProfile.ts` → `getPublicProfile(username)` (resolves 404 to `null`; other errors propagate) — used by `src/pages/PublicProfile/PublicProfile.tsx:149`
- **Notes:** **Privacy gating:** private → 404; `hideLocation` blanks `location` but leaves the rest public. Header stats come from a `RECIPE_VISIBLE`-filtered aggregate (count + saves/made sums), not `getAccountCountsFor` (which is unfiltered and would leak held/hidden recipe counts). displayName/photoURL are the approved `userProfiles.publicName`/`publicPhotoURL`, falling back to `{displayName: username, photoURL: null}` until approved; never the Firebase Auth values, which a client can write directly. Gamification is computed from unfiltered account counts (`computeGamification(counts, [])`).

> **[Reconciled 2026-08-27]:** Stale: gamification on the public profile reads as unfiltered. Truth: it calls `getGamificationCountsFor` at publicProfile.js:54, whose recipes, ratings, and saved counts are each visibility-filtered so a held or hidden recipe cannot leak through a level or achievement (server/util/accountCounts.js:82-98; commit 7743a47, PR #279). The literal `computeGamification(counts, [])` is still the call; the second argument is the empty seen-achievements list, not the counts. Checked: both files as cited.

### GET /api/getPublicProfileRecipes
- **Handler:** `server/routes/publicProfile.js:129`
- **Middleware:** none (public)
- **Request:** query `username` (required → `400`), `page` (int, floored at 0 so negative skip can't 500), `recipesPerPage` (int, default 12, clamped to max 12 = `PROFILE_RECIPE_LIMIT` so pages stay aligned with the profile payload's initial batch)
- **Response:** `200 {recipes: PublicCard[], totalCount: number}` (`publicRecipeCardProjection`, same `createdAt desc, _id asc` sort as getPublicProfile so paging never skips/duplicates at boundaries); `404 {error:'Profile not found'}` for unknown username or private profile (same gate mirrored, publicProfile.js:144–148)
- **Client:** `src/api/publicProfile.ts` → `getPublicProfileRecipes(username, page, recipesPerPage)` — used by `src/pages/PublicProfile/PublicProfile.tsx:172` (load-more)

#### DRIFT — auth/users/profile

- **`updateProfile` silently drops privacy flags (latent).** The client's `UserProfile` type (`src/api/auth.ts:5–12`) includes optional `isPublic`/`hideLocation` and `updateProfile(profile: UserProfile)` will happily send them, but `POST /updateProfile` destructures only `{bio, location}` (`server/routes/auth.js:227`) — privacy flags in that body are ignored (they have their own endpoint). Current call sites send only `{bio, location}`, so no live bug, but a caller round-tripping `getProfile()`'s result through `updateProfile()` would believe it saved privacy settings it didn't.
- **Response types overstate the payload.** `RecipeAPI.getSavedRecipes`/`getCreatedRecipes` (`src/api/recipes.ts:676,694`), `PublicProfileAPI.getPublicProfileRecipes` (`src/api/publicProfile.ts:29`), and `PublicProfile.recipes` (`src/types.ts:665`) all declare `RecipeType[]`, but the server returns narrow card projections (`SAVED_CARD_PROJECTION`/`CREATED_CARD_PROJECTION` in users.js:18–46, `publicRecipeCardProjection` in publicProfile.js) — `ingredients`, `instructions`, `nutritionData`, etc. are absent at runtime. Consumers only render card fields today, but the type would not catch a component reaching for a missing field.
- **Resolved:** `getCreatedRecipes` (users.js:75) now floors negative-page inputs like its sibling — `const pageNum = Math.max(0, parseInt(page) || 0)`, mirroring `getPublicProfileRecipes`'s guard (publicProfile.js:150–152). Both endpoints reject a negative `.skip()` the same way.
- **`order='new'` is unrecognized-but-works.** `UserRecipes.tsx:13` always sends `order='new'` to `getCreatedRecipes`; the server only special-cases `'old'` (users.js:71), so `'new'` just falls through to the default newest-first. Same effect, but the value is not actually part of the server's vocabulary. (Conversely, the server's legacy `'new'/'old'` spellings on `getSavedRecipes` are no longer sent by any client — accepted for back-compat only, users.js:176–178.)
- No unused client methods and no dead endpoints: every method in `src/api/auth.ts`, `src/api/publicProfile.ts`, and the three users-route methods in `src/api/recipes.ts` has at least one live call site, and all 16 routes have a client caller.
## Collections

### GET /api/collections
- **Handler:** `server/routes/collections.js:67`
- **Middleware:** `verifyToken`
- **Request:** no params/query/body.
- **Response:** `200` — array of `{ id: string (uuid), name: string, createdAt: string (ms-epoch string), count: number, coverRecipeId: string|null, coverImage: string|null }`. `count`/cover reflect only *visible* members (recipes matching `RECIPE_VISIBLE`); cover = most-recently-saved visible member. Missing `userRecipeData` doc → `[]`. `401` via `verifyToken`.
- **Client:** `src/api/collections.ts` → `list()` — used by `src/Components/AddToCollection/SaveControl.tsx:68` and `src/pages/Account/SavedRecipes/SavedRecipes.tsx:92`. Client short-circuits to `[]` when signed out.
- **Notes:** Collections are folders over the master saved list; membership lives on each `savedRecipes` entry's `collectionIds`, so counts can never drift from what's actually saved.

### POST /api/collections
- **Handler:** `server/routes/collections.js:108`
- **Middleware:** `verifyToken`, `requireActive`, `collectionWriteLimiter` (a `makeUserLimiter` instance at the default 30 req/min per uid, **shared bucket with the rename route** → `429 { error, code: 'RATE_LIMITED' }`; skipped when `NODE_ENV=test`; added in [#299](https://github.com/jclind/prepify/pull/299))
- **Request:** body `{ name: string }`. Name is trimmed and hard-capped at 50 chars (`boundedName`, collections.js:24); non-string/empty-after-trim → `400 { error: 'name is required' }`.
- **Response:** `201` — the new collection in the list shape with `count: 0, coverRecipeId: null, coverImage: null`. `409 { error: 'You can have at most 50 collections' }` at the 50-collection cap; `409 { error: 'A collection with that name already exists' }` on case-insensitive duplicate (checked twice: friendly pre-read, then an atomic `$expr`-guarded push whose lost race also returns this 409, collections.js:144-165). `400`/`401`/`403`/`429` per above.
- **Client:** `src/api/collections.ts` → `create(name)` — used by `src/Components/AddToCollection/AddToCollectionPopover.tsx:76`, `src/pages/Account/SavedRecipes/SavedRecipes.tsx:148`.
- **Notes:** Collection names are *not* run through the content-moderation classifier — only trim + length cap (unlike recipe/review text). **By design (owner decision, 2026-07-11):** collections are owner-private (rendered only to their creator via the authed `GET /collections`), so the name has no exposure surface; if collections ever become shareable, the sharing feature must add the `moderateText` call.

### PATCH /api/collections/:id
- **Handler:** `server/routes/collections.js:215`
- **Middleware:** `verifyToken`, `requireActive`, `collectionWriteLimiter` (same instance/bucket as the create route — create + rename draw one 30/min budget; added in [#299](https://github.com/jclind/prepify/pull/299))
- **Request:** param `id` (collection uuid); body `{ name: string }`, same `boundedName` rules → `400 { error: 'name is required' }` when missing/blank.
- **Response:** `200 { id, name }`. `404 { error: 'Collection not found' }` if no owned collection has that id; `409 { error: 'A collection with that name already exists' }` on case-insensitive clash with a *different* collection (pre-check plus atomic guarded `$set`; a lost rename race also 409s, collections.js:239-266). `401`/`403`/`429` per middleware.
- **Client:** `src/api/collections.ts` → `rename(id, name)` — used by `src/pages/Account/SavedRecipes/SavedRecipes.tsx:164`.

### DELETE /api/collections/:id
- **Handler:** `server/routes/collections.js:276`
- **Middleware:** `verifyToken`, `requireActive`
- **Request:** param `id`. No body.
- **Response:** `200 { deleted: true }`. `404 { error: 'Collection not found' }` if not owned/existing. `401`/`403` per middleware.
- **Client:** `src/api/collections.ts` → `remove(id)` — used by `src/pages/Account/SavedRecipes/SavedRecipes.tsx:178`.
- **Notes:** Also `$pull`s the collection id out of every saved entry's `collectionIds`; the recipes themselves stay in the master saved list.

### PATCH /api/recipes/:recipeId/collections
- **Handler:** `server/routes/collections.js:312`
- **Middleware:** `verifyToken`, `requireActive`
- **Request:** param `recipeId`; body `{ collectionIds: string[] }`. Non-array → `400 { error: 'collectionIds must be an array' }`. Unknown/stale collection ids are silently dropped and the array is de-duplicated (collections.js:325); an empty array clears membership.
- **Response:** `200 { recipeId, collectionIds (the filtered set actually stored), saved: true }`. `409 { error, code: 'LIST_FULL' }` when filing a not-yet-saved recipe would push the saved list past 2,000 (D5). `409 { error, code: 'SAVE_CONFLICT' }` when a concurrent save or unsave of the same recipe keeps the filing from landing; retrying is safe (CR-20). `401`/`403` per middleware.
- **Client:** `src/api/collections.ts` → `setRecipeCollections(recipeId, collectionIds)` — used by `src/Components/AddToCollection/AddToCollectionPopover.tsx:53,91`.
- **Notes:** Sets the recipe's *entire* membership in one call (drives the checkbox popover). Filing a not-yet-saved recipe auto-saves it first via an atomic `$ne`-guarded push, and only the request that actually pushed increments the recipe's `numTimesSaved`. If a concurrent save wins that push, the route tags the entry the other request pushed; if a concurrent unsave pulls the entry first, the route saves it again and files it. It never answers `200` without writing `collectionIds` (CR-20, collections.js:332-395). The route does not verify the recipe exists — an arbitrary `recipeId` string is pushed into `savedRecipes` and still answers `saved: true` (collections.js:317-395).

## Recipe Drafts

### POST /api/drafts
- **Handler:** `server/routes/drafts.js:29`
- **Middleware:** `verifyToken`, `requireActive`, `draftWriteLimiter` (a `makeUserLimiter` instance at the default 30 req/min per uid → `429 { error, code: 'RATE_LIMITED' }`; skipped when `NODE_ENV=test`; added in [#302](https://github.com/jclind/prepify/pull/302)). **POST-only by design** — the autosave `PUT` below is deliberately unlimited (see its Notes)
- **Request:** body — any subset of `RECIPE_CONTENT_FIELDS` (`server/util/recipeFields.js:5`): `title, prepTime, cookTime, servings, fridgeLife, freezerLife, description, ingredients, instructions, cuisine, mealTypes, nutritionLabels`. Every field optional (no required-field presence check — drafts are intentionally incomplete); fields that are present get the same nested-shape, tag, and cap checks as `POST /api/addRecipe` (server/util/recipeSchema.js; `nutritionData` isn't stored on a draft, so it isn't checked), and bounds are validated via `validateRecipeBounds` (`server/util/recipeLimits.js:110`): title ≤ 50 chars, description ≤ 2000, ≤ 50 ingredients (each raw line ≤ 200 chars), ≤ 50 instructions (each ≤ 1000 chars), numeric type/range clamps (times 0–20160 min int, servings 1–1000 int, fridge/freezer life 0–365 int, servingPrice 0–1,000,000 non-int OK), and the same per-row price rules as `POST /api/addRecipe`: a present `ingredientData.totalPriceUSACents` must be a finite number ≥ 0, and an author-typed price (`priceBasis: 'author'`) is capped at 50,000 cents. A row that breaks either rule fails every autosave until it is fixed. Violation → `400 { error: <message> }`. Unlisted keys are silently dropped (whitelist via `pickFields`), so the client can't spoof `userId`/timestamps.
- **Response:** `201` — the full stored draft doc `{ _id, userId, ...content, createdAt, updatedAt }` (timestamps are ms-epoch strings). `409 { code: 'DRAFT_LIMIT', error: "You've reached the maximum of 25 saved drafts. ..." }` at the 25-drafts-per-user cap (creation only; post-insert trim, drafts.js:15,67-79). `429` (`RATE_LIMITED`). `401`/`403` per middleware.
- **Client:** `src/api/drafts.ts` → `createDraft(content)` — used by `src/pages/AddRecipe/useDraftAutosave.ts:116`. Client exports `DRAFT_LIMIT_CODE = 'DRAFT_LIMIT'` so autosave can distinguish "at limit" and stop retrying.
- **Notes:** First autosave creates; the returned `_id` switches the client to PUT-on-autosave thereafter. The recipe image is not part of a draft. `useDraftAutosave.ts:123` deletes a just-created draft if the create raced a concurrent one.

### GET /api/drafts
- **Handler:** `server/routes/drafts.js:86`
- **Middleware:** `verifyToken`
- **Request:** none.
- **Response:** `200` — array of the caller's full draft docs, sorted `updatedAt` descending. `401` per middleware.
- **Client:** `src/api/drafts.ts` → `listDrafts()` — used by `src/pages/AddRecipe/DraftResumeBanner.tsx:19`, `src/pages/Account/Drafts/Drafts.tsx:17`.

### GET /api/drafts/:id
- **Handler:** `server/routes/drafts.js:97`
- **Middleware:** `verifyToken`
- **Request:** param `id` (Mongo ObjectId). Invalid ObjectId → `404` (not 400).
- **Response:** `200` — the draft doc. `404 { error: 'Draft not found' }` (invalid id or no doc); `403 { error: 'Forbidden' }` when the draft belongs to another user; `401` per middleware.
- **Client:** `src/api/drafts.ts` → `getDraft(id)` — used by `src/pages/AddRecipe/useRecipeForm.ts:229` (resume flow, `?draft=<id>`).

### PUT /api/drafts/:id
- **Handler:** `server/routes/drafts.js:131`
- **Middleware:** `verifyToken`, `requireActive`
- **Request:** param `id`; body — same whitelisted content fields and bounds as POST, **plus a required `updatedAt` string**: the version stamp of the draft the client is editing from, used as an optimistic-concurrency precondition (since [#286](https://github.com/jclind/prepify/pull/286)); missing/non-string → `400 { error: 'Missing updatedAt precondition' }`. Ownership/existence checked *before* bounds validation so callers can't probe bounds-validity of drafts they don't own (drafts.js:137-146), then bounds, then the precondition. **Optional `supersede: boolean`** (since [#315](https://github.com/jclind/prepify/pull/315)): when `true`, the write is applied **without** the `updatedAt` precondition (unconditional last-write-wins, matched on `{_id}` alone — still ownership-checked) and `updatedAt` is **not** required (the 400-if-missing rule is skipped). It is set by exactly one caller — the unload keepalive flush (`flushDraftKeepalive`), whose freshest edits must land regardless of a racing autosave — and is *never* sent by normal debounced autosave. `supersede` is not a persisted content field (`pickFields` drops it).
- **Response:** `200` — the updated draft doc (`findOneAndUpdate` returnDocument: 'after'; mongodb driver v6, so the body is the doc itself). `409 { code: 'DRAFT_CONFLICT', error: 'This draft was updated elsewhere. ...', draft: <current doc> }` when the stored `updatedAt` no longer matches the sent one (another tab saved in between — the current doc rides along so the client can offer a reload); **a `supersede:true` write can never 409** (no precondition to violate). `404` invalid-ObjectId or missing — including a draft deleted between the ownership check and the update (the route re-checks on a failed conditional update and distinguishes deleted → 404 from moved → 409, drafts.js:166-179); a `supersede` write still 404s on a deleted draft (it never resurrects one, [#307](https://github.com/jclind/prepify/pull/307)). `403 { error: 'Forbidden' }` not-owner (enforced on the supersede path too); `400 { error: <bounds message> }`; `401`/`403` per middleware.
- **Client:** `src/api/drafts.ts` → `updateDraft(id, content)` (normal autosave; sends the `updatedAt` precondition, never `supersede`) and `flushDraftKeepalive(...)` (unload flush; sends `supersede: true`) — used by `src/pages/AddRecipe/useDraftAutosave.ts:113`.
- **Notes:** Autosave overwrite. Only fields *present* in the body are `$set`; the client therefore sends explicit `null` (not omission) to clear a numeric field, or the stale value would resurrect on resume (`src/types.ts:126-131`). The keepalive unload flush uses `supersede:true` so the newest content wins the unload race deterministically ([#315](https://github.com/jclind/prepify/pull/315) replaced [#311](https://github.com/jclind/prepify/pull/311)'s client-side 409-retry, which only worked if the JS context survived unload). **Deliberately NO per-user write limiter on this route** (unlike POST since [#302](https://github.com/jclind/prepify/pull/302)): it's the 1.5s-debounce autosave path (~40 legitimate writes/min while typing) and [#294](https://github.com/jclind/prepify/pull/294)'s keepalive unload flush must never be the request that eats a 429 — only the global per-IP backstop applies; PUT spam is bounded by ownership + the 25-doc cap instead (rationale comment at the route mount, drafts.js:122-130).

### DELETE /api/drafts/:id
- **Handler:** `server/routes/drafts.js:185`
- **Middleware:** `verifyToken`
- **Request:** param `id`.
- **Response:** `200 { deleted: true }`. `404` invalid-ObjectId or missing; `403 { error: 'Forbidden' }` not-owner; `401` per middleware.
- **Client:** `src/api/drafts.ts` → `deleteDraft(id)` — used by `src/pages/Account/Drafts/Drafts.tsx:21` and `src/pages/AddRecipe/useDraftAutosave.ts:123,208` (post-publish cleanup and create-race rollback).
- **Notes:** No `requireActive` — suspended/banned users can still list, read, and delete their drafts; only creating/updating is gated.

## Gamification

### GET /api/getGamification
- **Handler:** `server/routes/gamification.js:18`
- **Middleware:** `verifyToken`
- **Request:** none — everything is derived from the token's uid.
- **Response:** `200` — `{ level: number, rank: string, xp: number (progress within current level), xpNext: number, pct: number (0–100), totalXp: number, achievements: {id, name, description, earned: boolean}[], earned: string[], newlyUnlocked: string[] }`, computed by `computeGamification` (`server/util/gamification.js:104`) from account counts (recipes ×100 XP, written reviews ×15, saved ×5; drafts earn nothing) and the profile's `seenAchievements`. The counts come from `getGamificationCountsFor` (`server/util/accountCounts.js:85`): visible published recipes, visible saved recipes, and `ratings` docs with non-empty `reviewText` that aren't moderation-hidden. A star-only rating earns no XP and counts toward no achievement. The code still calls the review count `ratings`. `401` per middleware.
- **Client:** `src/api/gamification.ts` → `getGamification()` — used by `src/pages/Account/useAccountData.ts:62`.
- **Notes:** Nothing is stored by this read. Achievement award triggers (`server/util/gamification.js:31`): `first_save` (1 saved), `collector` (25 saved), `first_recipe` (1 published), `prolific` (10 published), `first_review` (1 written review), `critic` (10 written reviews). `newlyUnlocked` = earned − seen; acknowledging is a separate POST so the toast isn't consumed if never shown.

### POST /api/acknowledgeAchievements
- **Handler:** `server/routes/gamification.js:37`
- **Middleware:** `verifyToken`, `profileWriteLimiter` (a `makeUserLimiter` instance at the default 30 req/min per uid → `429 { error, code: 'RATE_LIMITED' }`; shared budget with the other `userProfiles` writes' pattern but its own bucket)

> **[Reconciled 2026-08-27]:** Stale: the middleware list omits `requireActive`. Truth: the chain is verifyToken, requireActive, profileWriteLimiter at gamification.js:39, added with audit L1 in fafceaf (PR #317), so a suspended or banned account gets the `403 { error, code, reason }` body on this route too. Checked: server/routes/gamification.js:39 and its route comment.
- **Request:** body `{ ids: string[] }`. Non-array → `400 { error: 'ids must be an array' }`. Ids not in the achievement catalog are silently dropped; nothing is written when none survive.
- **Response:** `200 { success: true }`. `400`/`401`/`429` per above.
- **Client:** `src/api/gamification.ts` → `acknowledgeAchievements(ids)` — used by `src/hooks/useAchievementsToast.ts` (fires with `newlyUnlocked` after showing the toast; mounted once in `App`). Client no-ops on an empty array.
- **Notes:** Idempotent — `$addToSet` into `userProfiles.seenAchievements`, upserting the profile doc if absent.

#### DRIFT — collections/drafts/gamification
None found. Client paths, methods, request bodies, and typed response shapes (`RecipeCollection` at `src/types.ts:619`, `RecipeDraftContent`/`RecipeDraftType` at `src/types.ts:182/197`, `Gamification` at `src/types.ts:639`) all match the server handlers field-for-field, including the null-to-clear draft-field convention and the `DRAFT_LIMIT` 409 code. One server-side edge behavior worth knowing (not a client mismatch): PATCH /api/recipes/:recipeId/collections never validates that the recipe exists (collections.js:317-395). (An earlier note here about PUT /api/drafts/:id returning `200 null` on a delete race described pre-[#286](https://github.com/jclind/prepify/pull/286) behavior — the route now re-checks on a failed conditional update and returns 404 for a deleted draft; see the endpoint entry.)
## Ingredient Enrichment

### POST /api/ingredients/parse
- **Handler:** `server/routes/ingredients.js:163`
- **Middleware:** `verifyToken` → `requireActive` (added in [#308](https://github.com/jclind/prepify/pull/308), Wave 14 · B — a just-suspended/banned account with a still-valid ID token can no longer burn paid Spoonacular quota) → `parseLimiter` (per-user `makeUserLimiter` instance, package defaults: **30 req / 60s per `req.uid`**, custom message `'Too many ingredient lookups — wait a minute and try again.'`, 429 body `{error, code: 'RATE_LIMITED'}`; in-memory per-process bucket, skipped when `NODE_ENV === 'test'`) → `asyncHandler`

> **[Reconciled 2026-08-27]:** Stale: the parseLimiter is described at the factory default of 30 per 60s, and the chain stops at parseLimiter. Truth: the cap is `PARSE_LIMIT = MAX_INGREDIENTS + 40`, i.e. 90 per minute per uid (ingredients.js:68-85, with MAX_INGREDIENTS 50 at recipeLimits.js:10; raised in PR #282, commit 60de2b7, because 30 sat below the 50-ingredient recipe cap), and a `parseQuota` daily-spend limiter runs after it at ingredients.js:95-100 and 149: an over-quota call gets a 429 with `code: 'DAILY_QUOTA_EXCEEDED'` and a "daily ingredient-lookup limit reached, try again tomorrow" message, at defaults of 600 per account per day and 20000 global per day, overridable via `PAID_QUOTA_INGREDIENTS_USER_DAILY` and `PAID_QUOTA_INGREDIENTS_GLOBAL_DAILY`, skipped under `NODE_ENV=test`, failing open on a counter-DB error (paidQuota.js:85-118). Checked: ingredients.js, recipeLimits.js:10, and paidQuota.js in this tree.

> **[Reconciled 2026-12-15]:** Stale: the quota runs as middleware after parseLimiter. Truth: it is `chargePaidQuota(req, res, PARSE_QUOTA)` inside the handler, after both body checks (fix plan 1e), so a rejected body is never counted. The `ingredients` surface still fails open on a counter error (D3). Caps, message and env overrides are unchanged. Checked: server/routes/ingredients.js:109-114 and :176.
- **Request:** JSON body `{ ingredientString: string }` — must be a non-empty string. Rejection: `400 {error: 'ingredientString must be a non-empty string'}` (falsy or non-string). A string longer than 200 characters (`INGREDIENT_MAX_LENGTH`, the same cap as a saved ingredient line) gets `400 {error: 'ingredientString cannot exceed 200 characters'}`. Both checks run before the daily quota is charged, so neither spends quota, and the over-long string never reaches the proxy, the `ingredientMisses` telemetry, or the logs (AC-P3).
- **Response:**
  - `200 { ingredientData: IngredientData | null }` — `null` is a *clean lookup miss* (no Spoonacular match), returned deliberately as 200 so the client renders its soft-fail row state. The author can retry it or type a price; a typed price is saved as `ingredientData: { name, totalPriceUSACents, priceBasis: 'author', priceConfidence: 'high' }`, the fields a found-but-unpriced row also gets, beside its lookup data. The author can also type over a price the lookup did return; the row then keeps the lookup's price as `ingredientData.estimate`, and clearing the typed price puts it back (`src/util/authorPrice.ts`). When non-null: `{ name: string, imagePath?: string, totalPriceUSACents?: number (integer), possibleUnits?: string[], category?: string }` — price/image keys are **omitted** (not null) when absent.

> **[Reconciled 2026-08-27]:** Stale: the shape omits the price-provenance fields. Truth: when a price is present the response also carries `priceBasis` ('gram' or 'unit-estimate') and `priceConfidence` ('high' or 'low'), flattened beside `totalPriceUSACents` and omitted together with the price when absent (`mapIngredientData`, ingredients.js:126-144); shipped in PR #327, commit 3bc67b1, merged 2026-08-25. Checked: server/routes/ingredients.js in this tree.
  - `400 {error}` — validation, above.
  - `401` — `verifyToken` (missing/invalid Bearer).
  - `403 { error, code: 'ACCOUNT_SUSPENDED' | 'ACCOUNT_BANNED', reason }` — requireActive.
  - `429 {error, code: 'RATE_LIMITED'}` — parseLimiter.
  - `429 {error: 'Daily ingredient-lookup limit reached — please try again tomorrow.', code: 'DAILY_QUOTA_EXCEEDED'}` from the daily quota.
  - `502 {error: 'Ingredient lookup failed', code: 'UPSTREAM_FAILED'}`: enrichment threw (proxy/network `EnrichError`), or the 15s `PARSE_TIMEOUT_MS` cap ran out. Both are distinct from a clean miss. A plain `500` before 1.2.27, which the client's reporter counted toward the API-outage alert.
  - `500 {error: GENERIC_500_MESSAGE}`: the lookup answered and our own handling of it threw.
- **Client:** `src/api/ingredientParserApi.ts` → `fetchIngredientEnrichment(parsedIngredient)` (posts `parsedIngredient.originalIngredientString`) — used only via `RecipeAPI.getIngredientData` (`src/api/recipes.ts:628`), called from `src/pages/AddRecipe/Ingredients/IngredientsContainer/IngredientsContainer.tsx:59` (add row) and `src/pages/AddRecipe/Ingredients/IngredientItem.tsx:120` (edit row). `getIngredientData` first parses locally/synchronously with `parseIngredientString`, then enriches; it degrades any rejection (5xx, timeout, server down) to an `{error, parsedIngredient, ingredientData: null}` variant so the row shows a Retry affordance instead of hanging.
- **Notes:**
  - Shape-mapping boundary (`mapIngredientData`, ingredients.js:106): v2 `price.cents`/`image` are projected onto Prepify's persisted names `totalPriceUSACents`/`imagePath`; cents rounded to integers (v2 prices are gram-estimated floats). Saved recipe docs are thus decoupled from the package's type surface.
  - Image-host rewrite (ingredients.js:90): the parser still builds the dead `spoonacular.com/cdn/ingredients_` host; the server rewrites to `img.spoonacular.com/ingredients_` before responding.
  - No client-supplied options are forwarded to `ingredientParser` — only `imageSize: '100x100'` plus optional `serverUrl` from `INGREDIENT_PARSER_PROXY_URL` — so a caller cannot redirect the proxy target (ingredients.js:132).
  - Telemetry (ingredients.js:42): best-effort upserts into the `ingredientMisses` Mongo collection — `miss` on null enrichment, `price_outlier` when `totalPriceUSACents >= 1500` (`PRICE_OUTLIER_CENTS`, flag-only; the price is returned unchanged). Telemetry failures are swallowed and never affect the response.
- **Upstream:** `@jclind/ingredient-parser` v2 `ingredientParser` → hosted enrichment proxy (key-free; the proxy holds the Spoonacular key; base URL overridable via `INGREDIENT_PARSER_PROXY_URL`). The whole call is capped at 15s (`PARSE_TIMEOUT_MS`, wrapped in `withTimeout`); on timeout the handler returns the 502 above and the client's Retry takes over. Since parser 2.4.0 each proxy lookup also has its own 10s `timeoutMs`, and the 15s cap stays under the Netlify edge forward's limit of about 26s (ingredients.js:24-29). The client gives up on its side at 12s (`INGREDIENT_ENRICH_TIMEOUT_MS`, src/pages/AddRecipe/Ingredients/ingredientEnrichment.ts:15).

## Nutrition (Edamam proxy)

### POST /api/nutrition/details
- **Handler:** `server/routes/nutrition.js`
- **Middleware:** `verifyToken` → `nutritionLimiter` (independent per-user `makeUserLimiter` instance, defaults: **30 req / 60s per `req.uid`**, message `'Too many nutrition lookups — wait a minute and try again.'`, 429 body `{error, code: 'RATE_LIMITED'}`; skipped under Jest) → `asyncHandler`

> **[Reconciled 2026-08-27]:** Stale: the chain lacks `requireActive` and the daily quota, and the request rules below lack an array-size cap. Truth: the mount is verifyToken, requireActive, nutritionLimiter, nutritionQuota at nutrition.js:41, added with audits H1 and L1 in fafceaf (PR #317); requireActive adds the `403 { error, code, reason }` suspended/banned body, and the quota returns a 429 with `code: 'DAILY_QUOTA_EXCEEDED'` and a "daily nutrition-lookup limit reached, try again tomorrow" message, at defaults of 150 per account per day and 6000 global per day, overridable via `PAID_QUOTA_NUTRITION_USER_DAILY` and `PAID_QUOTA_NUTRITION_GLOBAL_DAILY`, skipped under `NODE_ENV=test`, failing open (nutrition.js:24-35; paidQuota.js:85-118). Also `ingr` arrays longer than MAX_INGREDIENTS, 50, now get `400 { error: 'ingr cannot contain more than 50 items' }` at nutrition.js:52-60. Checked: nutrition.js and paidQuota.js as cited.

> **[Reconciled 2026-12-15]:** Stale: `nutritionQuota` in the mount chain. Truth: the chain is verifyToken, requireActive, nutritionLimiter, and the quota is `chargePaidQuota(req, res, NUTRITION_QUOTA)` inside the handler, after the `ingr` checks and the Edamam key check (fix plan 1e). It still fails open (D3). Checked: server/routes/nutrition.js:32-37, :43 and :72.
- **Request:** JSON body `{ ingr: string[], title?: string }` — `ingr` must be a non-empty array of strings. `title` optional; non-string/empty falls back to `'recipe 1'` (Edamam requires one). Rejection: `400 {error: 'ingr must be a non-empty array of strings'}`.
- **Response:**
  - `200 <Edamam nutrition-details JSON>` — passed through verbatim on Edamam 2xx.
  - `200 null`: **soft fail** when Edamam answers 404, 422, or 555, its "can't compute nutrition for these ingredients" statuses. Routine no-data outcomes don't trip the client's 5xx handling or the Sentry reporter, and the recipe saves without nutrition.
  - `502 {error: 'Nutrition lookup failed', code: 'UPSTREAM_FAILED'}`: any other Edamam non-2xx (bad or revoked keys, Edamam's own 429, an outage), reported to the server's Sentry with an `edamam_status` tag, and since 1.2.27 also a network failure, a body that isn't JSON, or the 10s timeout (`AbortSignal.timeout(10000)`) reaching Edamam, which were a plain `500`. The client's reporter files a 5xx with this code as `kind: 'upstream'`, outside the API-outage monitor's `kind: 'network'`. Before the server half of DV-20 these were `200 null` too, so an outage looked like "can't compute" and showed the author nothing.
  - `400 {error}` — validation, above.
  - `401` — `verifyToken`.
  - `429 {error, code: 'RATE_LIMITED'}` — nutritionLimiter.
  - `429 {error: 'Daily nutrition-lookup limit reached — please try again tomorrow.', code: 'DAILY_QUOTA_EXCEEDED'}` from the daily quota.
  - `503 {error: 'Nutrition service unavailable'}` — `EDAMAM_APP_ID`/`EDAMAM_APP_KEY` unset (misconfiguration).
- **Client:** `src/api/recipes.ts` → `RecipeAPI.getRecipeNutrition(ingrArr)`, used by `addRecipe` and `editRecipe`, driven from `src/pages/AddRecipe/useRecipeForm.ts`. Sends `{title: 'recipe 1', ingr: buildNutritionIngredients(...)}` and returns `{ nutritionData, problem? }`. It never throws, so a nutrition outage never blocks a recipe save. It skips the call when no row has a quantity (the server would 400 an empty `ingr`). `problem` is `'daily-limit'` for the `DAILY_QUOTA_EXCEEDED` 429 and `'failed'` for any other rejection; a 200 `null` (Edamam can't compute it) has no problem. `addRecipe` and `editRecipe` pass it up as `nutritionProblem` on their success result, and the form shows a notice after the usual toast. `editRecipe` calls it when the ingredient strings changed (element-wise compare via the shared `buildNutritionIngredients`), when the recipe has no nutrition facts, or when they're marked `outdated`. An edit that leaves no measured ingredient saves `null` facts without a lookup. Otherwise it only overwrites stored nutrition when the fresh result is non-null, so a transient failure can't erase existing nutrition facts. When a lookup with a `problem` keeps the old facts, it saves them with `outdated: true` (the one value `server/util/recipeSchema.js` accepts for that key), so the next edit retries.
- **Notes:**
  - Why soft-200: the server tells "Edamam had no answer" (expected, 200 + `null`) apart from "Edamam or the path to it failed" (502). Neither gives the client new facts: a create saves `null`, and an edit keeps the recipe's old facts. Only the failure gets a `problem`, a notice for the author, an `outdated` mark on kept facts, and a Sentry report.
  - `buildNutritionIngredients` only includes ingredients with a `quantity`. When none has one, `getRecipeNutrition` skips the call instead of sending an empty `ingr`, which the server would reject with a 400.
  - A retry of `outdated` facts that gets the 200 `null` drops the mark, since Edamam would give the same answer next time.
  - App id/key are query-string params on the upstream URL (server-side only; formerly shipped in the browser bundle as `VITE_EDAMAM_APP_ID/KEY`).
- **Upstream:** Edamam `POST https://api.edamam.com/api/nutrition-details?app_id=…&app_key=…`, 10s abort timeout.

#### DRIFT — ingredients/nutrition
- **Resolved:** the old hardcoded `source: 'spoonacular'` field is gone — `src/api/ingredientParserApi.ts` and `src/types.ts` `IngredientData` carry no `source` field, and no `spoonacular` string remains anywhere in `src/` outside tests.
- **429 copy/code partially used by the client:** the server ships tailored 429 messages and a stable `code: 'RATE_LIMITED'` (server/middleware/writeLimiter.js:45 says the code exists "so the FE can branch on the 429"). `getIngredientData` (src/api/recipes.ts:628, 429 branch at 661-682) now branches on it: it checks `err.response.data.code === INGREDIENT_RATE_LIMIT_CODE`, reads the `Retry-After` header (falling back to a 60s default), and returns an honest `Too many ingredient lookups — wait Ns and retry.` message plus a `retryAt` timestamp the caller can use to hold off the retry affordance — the generic axios `err.message` is now only a fallback for non-429 errors. `getRecipeNutrition` reports the daily 429 as `problem: 'daily-limit'` (DV-20, 2026-12-21); the per-minute 429 counts as `'failed'`.
- **Daily-quota 429 (`code: 'DAILY_QUOTA_EXCEEDED'`, server/util/paidQuota.js:138), per client call:**
  - `getIngredientData` branches on it (`INGREDIENT_DAILY_LIMIT_CODE`, src/api/recipes.ts:42 and :683-699, since [#402](https://github.com/jclind/prepify/pull/402)). The row gets a "reached today's limit" message with no `retryAt`, and `IngredientsContainer`/`IngredientItem` show one toast for however many rows hit it (fixed toast id).
  - `addRecipe` and `editRecipe` return the server's `error` text, so the daily recipe or image limit and the `503 QUOTA_CHECK_UNAVAILABLE` message reach the user as written.
  - `getRecipeNutrition` reports the daily 429 as `problem: 'daily-limit'`, and the form tells the author the nutrition facts weren't added or updated (DV-20, fixed 2026-12-21).
- Cosmetic only: the nutrition client posts to `'api/nutrition/details'` (no leading slash) while the enrichment client uses `'/api/ingredients/parse'`; both resolve identically against the axios `baseURL`.
## Content Reports

### POST /api/reports
- **Handler:** `server/routes/reports.js:93`
- **Middleware:** `verifyToken` → `requireActive` → `reportLimiter` (`makeUserLimiter` instance, **10 requests/min per uid**, message "You're filing reports too quickly — wait a minute and try again.") → `asyncHandler`
- **Request:** body:
  - `targetType` (string, required): one of `'recipe' | 'review' | 'user'` — else `400 {error: "targetType must be 'recipe', 'review', or 'user'"}`
  - `recipeId` (string): required for `recipe`/`review` targets, must be absent-or-ignored for `user` — missing/non-string → `400 {error: 'recipeId is required'}`
  - `reportedUsername` (string): required for `review`/`user` targets — else `400 {error: 'reportedUsername is required for review and user reports'}`
  - `reason` (string, required): one of `'spam' | 'inappropriate' | 'offensive' | 'copyright' | 'dangerous' | 'incorrect_info' | 'other'` — else `400 {error: 'Invalid reason'}`; `incorrect_info` is recipe-only — on review/user targets `400 {error: 'That reason only applies to recipe reports'}`
  - `details` (string, optional): max 1000 chars — non-string or over limit → `400 {error: 'details must be a string under 1000 chars'}`; stored as `''` when omitted
- **Response:** `201` the inserted report doc **minus `reportedUid`** (`_id`, `targetType`, `recipeId` (recipe/review only), `reportedUsername` (review/user only), `reporterUid`, `reason`, `details`, `status: 'open'`, `createdAt`) — the uid is stripped so the endpoint can't be used as a username→uid oracle (reports.js:178-183). Other statuses:
  - `400` validation errors above; also `400 {error: "You can't report yourself." | "You can't report your own review."}` when the resolved `reportedUid === req.uid`
  - `404 {error: 'Recipe not found'}` — `recipe` or `review` target whose `recipeId` matches no recipe (ObjectId and legacy string ids both match, via `recipeIdQuery`). Nothing is written. A review report is checked against its recipe only, not against an existing review.
  - `404 {error: 'No user with that username exists.'}` — `user` target naming a nonexistent handle (a `review` target with a missing handle is allowed; `reportedUid` stays null)
  - `409 {code: 'ALREADY_REPORTED', error: 'You already have an open report for this content.'}` — reporter already has an OPEN report for the same target; handle matching is case-insensitive (anchored escaped regex, reports.js:77) so casing variants can't sidestep it
  - `409 {code: 'ALREADY_UNDER_REVIEW', error: 'This is already being reviewed.'}`: the target already has 10 OPEN reports from users (`TARGET_OPEN_REPORT_CEILING`; automod's report and closed reports don't count). Checked after `ALREADY_REPORTED`, and nothing is stored.
  - `429 {code: 'REPORT_DAILY_LIMIT', error}`: the reporter filed 20 reports in the last 24 hours (`REPORT_DAILY_LIMIT`, counted from the `reports` collection, closed ones included, so a restart doesn't reset it). Checked after the ceiling, so a report the ceiling turns away doesn't count.
  - `401` (verifyToken), `403` (requireActive, `ACCOUNT_BANNED`/`ACCOUNT_SUSPENDED`), `429 {error, code: 'RATE_LIMITED'}` (reportLimiter)
- **Client:** `src/api/reports.ts` → `createReport()`, used by `src/Components/ReportControl/ReportControl.tsx` (the report modal on recipes, reviews, and profiles); returns `null` without calling when no uid. The client exports `ALREADY_REPORTED_CODE`, `ALREADY_UNDER_REVIEW_CODE`, and `REPORT_DAILY_LIMIT_CODE`, and ReportControl gives each its own toast and closes the modal: "already reviewed" is a thanks, and the daily limit shows the server's message.
- **Notes:** For review/user targets the handle is resolved against `usernames` up front to snapshot the stable `reportedUid` (rename-proof, "D1") alongside the display handle. Dedup is per (reporter, target, status:open) via `targetMatch` (reports.js:81) — user reports match on handle only, review reports on recipeId+handle, recipe reports on recipeId.

### GET /api/reports
- **Handler:** `server/routes/reports.js:201`
- **Middleware:** `verifyToken` → `requireAdmin` → `asyncHandler`
- **Request:** query: `status` (`'open' | 'resolved' | 'dismissed'`; invalid values silently ignored = unfiltered), `targetType` (`'recipe' | 'review' | 'user'`; invalid ignored), `page` (default `0`), `perPage` (default `20`). Coerced and clamped like the bug-reports twin (since [#289](https://github.com/jclind/prepify/pull/289), Wave 10 · V2): `perPage` → `parseInt || 20`, floored at 1 (added in [#306](https://github.com/jclind/prepify/pull/306) — a negative `perPage` made `limit` negative, re-deriving a negative skip past the page floor) and capped at `MAX_PER_PAGE` (50); `page` → `parseInt || 0`, floored at 0 so non-numeric/negative values yield a clean first page instead of a NaN/negative-skip 500 (reports.js:198-205).
- **Response:** `200 {reports, totalCount, openCount}` — `reports` sorted `createdAt` desc, then `_id` desc so equal timestamps page in a stable order, each enriched with `target: {recipe, review}`: `recipe` = `{title, recipeImage, status, userId}` projection when the report has a `recipeId` (null for user reports), `review` = `{reviewText, rating, moderationHidden}` for review targets, matched by snapshotted `reportedUid` (fallback to stored handle for legacy reports, reports.js:230-234). `totalCount` counts the filtered set; `openCount` always counts `status:'open'` regardless of filter. Other statuses: `401`, `403`.
- **Client:** `src/api/reports.ts` → `listReports()` — used by `src/pages/Admin/Reports/Reports.tsx` (admin moderation queue; passes `status`, `page`, and `perPage: 50`, never `targetType`, and shows Previous/Next once `totalCount` passes 50).

### PATCH /api/reports/bulk
- **Handler:** `server/routes/reports.js:257` (declared before `/reports/:id` so `bulk` isn't captured as an id)
- **Middleware:** `verifyToken` → `requireAdmin` → `asyncHandler`
- **Request:** body: `status` (required, `'resolved' | 'dismissed'` — else `400 {error: "status must be 'resolved' or 'dismissed'"}`), `ids` (required non-empty string array — else `400 {error: 'ids must be a non-empty array'}`; > 100 → `400 {error: 'Cannot update more than 100 reports at once'}`; non-string/invalid ObjectIds filtered out, and if none survive → `400 {error: 'No valid report ids'}`)
- **Response:** `200 {updated: <modifiedCount>}`. Other statuses: `400` as above, `401`, `403`.
- **Client:** `src/api/reports.ts` → `bulkResolve()` — used by `src/pages/Admin/Reports/Reports.tsx:89` (bulk sweep over selected open reports).
- **Notes:** Only OPEN reports are updated (already-closed ids silently skipped). Closed docs are re-read by the route's own `(resolvedBy, resolvedAt)` stamp so a concurrently-closed report can't enter this actor's audit trail (reports.js:274-290); one `report.resolve`/`report.dismiss` audit entry per report actually closed (`recordAuditMany`, `metadata.bulk: true`). Strand guard: any closed report with `source:'automod'` + `targetType:'recipe'` runs `restoreHeldRecipe` (server/util/automod.js:197 — flips the recipe back to `active` only if still `pending_review`, writes a `recipe.approve` audit entry; separately-hidden recipes stay down). On `resolved` only, each affected reporter is emailed in the background (`notifyReportResolvedMany`); dismiss is silent. Resolve does NOT take content down — the admin UI's takedown-first ordering is the contract (reports.js:12-31).

### PATCH /api/reports/:id
- **Handler:** `server/routes/reports.js:323`
- **Middleware:** `verifyToken` → `requireAdmin` → `asyncHandler`
- **Request:** params: `id` (Mongo ObjectId; invalid → `404 {error: 'Report not found'}`). Body: `status` (required, `'resolved' | 'dismissed'` — else `400 {error: "status must be 'resolved' or 'dismissed'"}`)
- **Response:** `200` the full updated report doc (returnDocument:'after' — **includes `reportedUid`**, admin-only audience) with `status`, `resolvedBy`, `resolvedAt` set. Other statuses: `409 {code: 'ALREADY_RESOLVED', error: 'Report is already resolved.'}` (id exists but is not `status:'open'`), `404 {error: 'Report not found'}` (invalid or missing id), `400`, `401`, `403`.
- **Client:** `src/api/reports.ts` → `resolveReport()` — used by `src/pages/Admin/Reports/Reports.tsx:104` (single resolve/dismiss) and `:127` (auto-resolve after a takedown).
- **Notes:** Like the bug-reports twin, this update now filters on `status:'open'` (reports.js:339) — re-closing an already-closed report no longer overwrites `resolvedBy`/`resolvedAt`. When the filtered update misses, a follow-up existence check distinguishes "already closed" (409) from "no such report" (404) (reports.js:343–351). Writes one `report.resolve`/`report.dismiss` audit entry; same automod strand guard (`restoreHeldRecipe`) and resolve-only background email (`notifyReportResolved`) as the bulk route.

## Bug Reports

### POST /api/bug-reports
- **Handler:** `server/routes/bugReports.js:50`
- **Middleware:** `submitLimiter` (raw `express-rate-limit`, **15 requests / 15 min per IP**, standard headers, skipped when `NODE_ENV === 'test'`; the 429 body is now the house `{error, code: 'RATE_LIMITED'}` JSON — set via an explicit `message` option, since this is a plain `rateLimit()` keyed by IP rather than a `makeUserLimiter` instance — matching every other write-limiter surface) → `optionalAuth` (sets `req.uid` when a valid Bearer token is present; anonymous otherwise) → `asyncHandler`
- **Request:** body:
  - `category` (required): `'bug' | 'confusing' | 'idea' | 'other'` — else `400 {error: 'Invalid category'}`
  - `description` (required): trimmed and hard-capped at 2000 chars via `boundedString` (non-strings collapse to `''`); empty after trim → `400 {error: 'description is required'}`
  - `email` (optional): trimmed/capped at 254 chars; when present must match a minimal address regex — else `400 {error: 'email must be a valid address'}`
  - `url`, `appVersion` (optional): trimmed/capped at 500 chars each; `userAgent` is taken from the request header server-side, not the body
- **Response:** `201` the inserted doc: `{_id, reporterUid (null when anonymous), reporterEmail (null when absent), category, description, url, userAgent, appVersion, status: 'open', createdAt}`. Other statuses: `400` as above, `429` (submitLimiter).
- **Client:** `src/api/bugReports.ts` → `createBugReport()` — used by `src/Components/BugReport/BugReportModal.tsx:63` (global feedback modal; sends `url` = current SPA path+search, `appVersion` = build version, and `email` only when logged out).
- **Notes:** Fires a background best-effort admin notification email (`notifyBugReportFiled`) with category/description/url and a reporter label (`uid …` | email | `'anonymous'`). The alert is throttled to one per `BUG_REPORT_ALERT_THROTTLE_MS` window (default 15 min) across all server processes through the `alertThrottle` collection (`server/util/alertThrottle.js`); a held-back report is still saved, and the next alert says how many reports came in since the last one. If the throttle claim errors, the email is skipped. No dedup — unlike content reports, repeat submissions are allowed (bounded only by the IP limiter).

### GET /api/admin/bug-reports
- **Handler:** `server/routes/bugReports.js:100`
- **Middleware:** `verifyToken` → `requireAdmin` → `asyncHandler`
- **Request:** query: `status` (`'open' | 'resolved' | 'dismissed'`; invalid ignored), `category` (one of the four categories; invalid ignored), `perPage` (default 20, clamped to 1–100), `page` (default 0, clamped ≥ 0) — NaN-safe clamping at bugReports.js:110-111.
- **Response:** `200 {reports, totalCount, openCount}` — sorted `createdAt` desc; each report enriched with `reporterUsername` (batched lookup of `reporterUid`s against `usernames`; `null` for anonymous or unresolvable uids). `openCount` always counts `status:'open'` regardless of filter. Other statuses: `401`, `403`.
- **Client:** `src/api/bugReports.ts` → `listBugReports()` — used by `src/pages/Admin/BugReports/BugReports.tsx:54` (admin bug-report queue).

### PATCH /api/admin/bug-reports/bulk
- **Handler:** `server/routes/bugReports.js:145` (declared before `/:id`)
- **Middleware:** `verifyToken` → `requireAdmin` → `asyncHandler`
- **Request:** body: identical validation to reports/bulk — `status` in `'resolved' | 'dismissed'` (else `400`), `ids` non-empty array (else `400`), max 100 (else `400 {error: 'Cannot update more than 100 reports at once'}`), invalid ObjectIds filtered, none valid → `400 {error: 'No valid report ids'}`
- **Response:** `200 {updated: <modifiedCount>}`. Other statuses: `400`, `401`, `403`.
- **Client:** `src/api/bugReports.ts` → `bulkResolve()` — used by `src/pages/Admin/BugReports/BugReports.tsx:108`.
- **Notes:** Only OPEN reports updated; same single-timestamp stamp-then-re-read pattern as reports/bulk so concurrent closes by another admin never enter this actor's audit trail; one `bugReport.resolve`/`bugReport.dismiss` audit entry per closed report (`metadata: {category, bulk: true}`). No emails and no side effects beyond the audit log.

### PATCH /api/admin/bug-reports/:id
- **Handler:** `server/routes/bugReports.js:191`
- **Middleware:** `verifyToken` → `requireAdmin` → `asyncHandler`
- **Request:** params: `id` (ObjectId; invalid → `404 {error: 'Bug report not found'}`). Body: `status` (required, `'resolved' | 'dismissed'` — else `400`)
- **Response:** `200` the full updated doc. Other statuses:
  - `409 {error: 'Bug report is already closed'}` — id exists but is not `status:'open'` (the update filters on open; a follow-up existence check distinguishes closed from missing, bugReports.js:204-216)
  - `404 {error: 'Bug report not found'}` — invalid or nonexistent id
  - `400`, `401`, `403`
- **Client:** `src/api/bugReports.ts` → `resolveBugReport()` — used by `src/pages/Admin/BugReports/BugReports.tsx:119`.
- **Notes:** Writes one `bugReport.resolve`/`bugReport.dismiss` audit entry. The open-only guard prevents overwriting another admin's `resolvedBy`/`resolvedAt` or double audit entries — the content-reports `PATCH /reports/:id` now has the same protection (reports.js:339).

#### DRIFT — reports/bug-reports

- **`listReports` param type omits `'user'` targetType** — `src/api/reports.ts:30` types the filter as `targetType?: 'recipe' | 'review'`, but the server accepts `'user'` (reports.js:184 checks against `TARGET_TYPES` which includes it) and `ReportTargetType` in `src/types.ts:246` is the full three-value union. Cosmetic today (Reports.tsx never passes `targetType`), but an admin-side user-report filter can't be typed through the current client signature.
- **`createReport` return type overstates the 201 body** — the client returns `ReportType` (`src/api/reports.ts:21-25`), whose `reporterUid`/`details`/`status` fields are fine, but the server's 201 deliberately strips `reportedUid` (reports.js:171) while the single-PATCH 200 includes it; `ReportType` in `src/types.ts` doesn't declare `reportedUid` at all, so the admin queue and resolve responses carry an undeclared field. Harmless (extra field), noted for shape accuracy.
- **`resolveBugReport` 409 is not specially handled** — the server can return `409 'Bug report is already closed'` (bugReports.js:216) so the client can refresh, but `src/pages/Admin/BugReports/BugReports.tsx` treats it as a generic mutation error (no code-based branch); contrast with `ALREADY_REPORTED_CODE` handling in ReportControl. Also the 409 body has no `code` field, only `error` text, so there's nothing machine-readable to branch on.
- ~~**GET /api/reports pagination is unclamped while its bug-reports twin clamps**~~ **[fixed in [#289](https://github.com/jclind/prepify/pull/289), Wave 10 · V2]** — non-numeric `page`/`perPage` on `/api/reports` used to produce NaN skip/limit and a 500 from the Mongo cursor; the route now coerces, floors, and caps both the same way `/api/admin/bug-reports` does (reports.js:198-201).
- ~~**Rate-limit response shapes differ between the two submit endpoints**~~ **[fixed]** — `POST /api/reports` 429s with the `makeUserLimiter` JSON (`{error, code: 'RATE_LIMITED'}`); `POST /api/bug-reports` used to 429 with express-rate-limit's default plain-text body (no `message` set). `submitLimiter` now sets a matching `message: {error, code: 'RATE_LIMITED'}` (bugReports.js), so every 429 across the API carries the same JSON shape. Window/limit/skip behavior is unchanged.
## Admin

The six routes below (`server/routes/admin.js`) are the admin console's user-moderation, audit, analytics, and ingredient-telemetry surface. Admin identity is the `admin` custom claim on the Firebase ID token — `verifyToken` decodes it into `req.isAdmin` and `requireAdmin` gates on that flag; there is no database role lookup. There is also no central user record: the roster is derived from the `usernames` collection (`_id` = uid), left-joined against the `users` status collection and per-user activity counts (`enrichUsers`, server/routes/admin.js:88). The other `/admin/*` routes — recipes moderation (`/admin/recipes/*` incl. feature/publish/approve), reviews moderation (`/admin/reviews/*`), and bug reports (`/admin/bug-reports`) — are documented in their own resource sections, as are the admin-only content-report routes, which sit outside `/admin` at `GET /api/reports`, `PATCH /api/reports/bulk` and `PATCH /api/reports/:id` (`server/routes/reports.js:201,269,335`), as are the `src/api/admin.ts` methods that call them (`setRecipeFeatured`, `setRecipePublished`, `approveRecipe`).

> **[Reconciled 2026-08-27]:** Stale: "The six routes below". Truth: seven; `POST /admin/diagnostics/sentry-test` at admin.js:530, added 2026-08-24 via PR #326 commit e49de7c, is the seventh and is documented below between analytics and ingredients, so this section's intro undercounts and its surface list omits the diagnostics surface. Checked: `git merge-base --is-ancestor e49de7c HEAD` passes in this tree, and grep shows seven router declarations in admin.js at lines 173, 223, 263, 328, 368, 479, 530.

### GET /api/admin/users
- **Handler:** `server/routes/admin.js:173`
- **Middleware:** `verifyToken` → `requireAdmin` → `asyncHandler`
- **Request:** Query params, all optional:
  - `query` (string, trimmed, default `''`) — if it contains `@`, treated as an email and resolved via Firebase `getUserByEmail`; otherwise matched as a case-insensitive username **prefix** (regex-escaped, against `username_lower`) OR an exact uid (`_id`). Empty query lists all users.
  - `page` (int, default 1, floored to 1)
  - `perPage` (int, default 25, floored at 1 since [#306](https://github.com/jclind/prepify/pull/306), capped at 50)
- **Response:**
  - `200` `{ users: AdminUserType[], totalCount: number }`. Each user: `{ uid, username: string|null, status: 'active'|'suspended'|'banned' (default 'active'), statusReason: string|null, statusUpdatedAt: Date|null, statusUpdatedBy: string|null, counts: { recipes, reviews, openReports } }`. `reviews` counts only written reviews (non-empty `reviewText`), not bare star ratings (line 99–104). `openReports` tallies open reports targeting the user's reviews (by username) plus reports on recipes they authored (line 124–148). The email branch additionally returns `email` on the single user and hard-codes `totalCount: 1`, ignoring pagination (line 194).
  - Email branch: any Firebase lookup failure (including "no such email") returns `200 {users: [], totalCount: 0}` — never an error status (line 195–197).
  - `400 {error: 'query must be a single string'}` — `query` repeated (`?query=a&query=b` parses as an array).
  - `401` (verifyToken), `403 {error:'Admin access required'}` (requireAdmin).
- **Client:** `src/api/admin.ts` → `searchUsers(params?)` — used by `src/pages/Admin/Users/Users.tsx:104` (react-query, `perPage: PER_PAGE`).

### GET /api/admin/users/:uid
- **Handler:** `server/routes/admin.js:223`
- **Middleware:** `verifyToken` → `requireAdmin` → `asyncHandler`
- **Request:** Path param `uid` (string). No query/body. No validation of `uid` existence.
- **Response:**
  - `200` — enriched user (same shape as the list route) plus `email: string|null`, `recentRecipes` (up to 5, projection `{title, recipeImage, status}`), `recentReviews` (up to 5 full `ratings` docs, `[]` if the user has no username). A nonexistent uid still returns `200` with a synthesized profile (`username: null`, status `'active'`, zero counts, `email: null`) — there is no 404 path (line 226–231). Firebase email lookup failure is swallowed; detail renders with `email: null` (line 233–239).
  - `401` / `403` as above.
- **Client:** `src/api/admin.ts` → `getUser(uid)` — **No client caller** (no call sites found under `src/pages` or `src/Components`; only defined in the API class).
- **Notes:** `recentRecipes`/`recentReviews` apply `.limit(5)` with **no sort**, so "recent" is actually natural collection order, not newest-first (line 241–254).

### PATCH /api/admin/users/:uid/status
- **Handler:** `server/routes/admin.js:263`
- **Middleware:** `verifyToken` → `requireAdmin` → `asyncHandler`
- **Request:** Path param `uid`; JSON body `{ status, reason? }`.
  - `status` must be one of `'active' | 'suspended' | 'banned'` (`USER_STATUSES`, server/util/userStatus.js) — else `400 {error: 'status must be one of: active, suspended, banned'}`.
  - `reason` optional string, max 500 chars — else `400 {error: 'reason must be at most 500 characters'}`.
  - `uid === req.uid` → `400 {error: 'You cannot change your own status.'}` (self-moderation guard).
  - Target holds the `admin` custom claim → `403 {error: 'Cannot change the status of another admin.'}`.
  - Firebase `getUser(uid)` failure (nonexistent or lookup error) → `404 {error: 'User not found'}`.
- **Response:**
  - `200` `{ uid, status }`.
  - `400` / `403` / `404` as above; `401`/`403` from middleware.
- **Client:** `src/api/admin.ts` → `setUserStatus(uid, status, reason?)` — used by `src/pages/Admin/Users/Users.tsx:109` (mutation).
- **Notes:** Upserts the `users` doc (`status`, `statusReason` — nulled when status is `'active'`, `statusUpdatedBy: req.uid`, `statusUpdatedAt`); this doc is the single source of truth read by `requireActive` write-gating. Writes an audit-log row (`user.suspend` / `user.ban` / `user.activate`, target labeled `@username` when known). Fires a background email to the affected user on suspend/ban only — activation is silent, and per `server/util/email.js:315` the email is also skipped when email isn't configured. `banned` is a soft DB flag enforced identically to `suspended` (writes blocked, login/reads still work); it does not touch Firebase Auth's `disabled` flag (server/util/userStatus.js). A ban (not a suspend) also calls `revokeRefreshTokens(uid)`: the user's sessions can't refresh, so they're signed out within an hour and must sign in again. A revocation failure goes to Sentry and doesn't fail the request, since the ban is already saved.

### GET /api/admin/audit
- **Handler:** `server/routes/admin.js:328`
- **Middleware:** `verifyToken` → `requireAdmin` → `asyncHandler`
- **Request:** Query params, all optional:
  - `action` — kept only if it's in `AUDIT_ACTIONS` (server/util/auditLog.js; 19 values, e.g. `recipe.hide`, `user.ban`, `recipe.autohold`, `content.blocked`); unknown values are silently ignored (no error), yielding an unfiltered list.
  - `targetType` — kept only if in `AUDIT_TARGET_TYPES` (`recipe|review|user|report|bugReport`); likewise silently ignored otherwise.
  - `actorUid` (any non-empty string, exact match)
  - `page` (default 1, floored to 1), `perPage` (default 25, floored at 1 since [#306](https://github.com/jclind/prepify/pull/306), capped 50)
- **Response:**
  - `200` `{ entries: AuditEntryType[], totalCount }`, sorted `createdAt` desc. Each entry is the raw `auditLog` doc plus `actorUsername`: batch-resolved from the live `usernames` collection, falling back to the username captured on the row at action time (survives self-service account deletion), else `null` (server/routes/admin.js:34–44).
  - `401` / `403` from middleware.
- **Client:** `src/api/admin.ts` → `listAudit(params?)` — used by `src/pages/Admin/Audit/Audit.tsx:52`.

### GET /api/admin/analytics
- **Handler:** `server/routes/admin.js:368`
- **Middleware:** `verifyToken` → `requireAdmin` → `asyncHandler`
- **Request:** Query param `days` (int, default 30, clamped to [7, 90] — out-of-range values are clamped, never rejected).
- **Response:**
  - `200`:
    ```
    {
      days,                      // the clamped value actually used
      totals: {
        users,                   // count of `usernames` docs
        recipes: { total, active, hidden, unpublished, featured },
        reviews,                 // written reviews only (non-empty reviewText)
        reports: { open, resolved, dismissed },
        moderation: { autoHeld, autoBlocked, autoFlagsDismissed }  // all-time automod tallies
      },
      reportsOverTime: [{ date: 'YYYY-MM-DD', count }],  // exactly `days` buckets,
      recipesOverTime: [...],                            // zero-filled, UTC days,
      usersOverTime: [...],                              // oldest first, incl. today
      recentActions: AuditEntryType[]                    // 10 newest, actor-enriched
    }
    ```
  - `401` / `403` from middleware.
- **Client:** `src/api/admin.ts` → `getAnalytics(params?)` — used by `src/pages/Admin/Analytics/Analytics.tsx:47` (refetches on day-range toggle).
- **Notes:** Recipes with no `status` field are counted as legacy `'active'` (line 393–400). `usersOverTime` is incomplete history: `usernames.createdAt` only exists for accounts created after the field was introduced, so older signups are absent from the series (comment at line 364–367); recipe/report series are fully historical. `autoFlagsDismissed` counts automod reports an admin dismissed — dismissal does not restore a held recipe (line 418–420).

### POST /api/admin/diagnostics/sentry-test

- **Middleware:** `verifyToken` → `requireAdmin`. Admin-only by necessity, not convention: without the
  gate this is a public 500-generator and a way to burn Sentry quota. Tests assert the 401/403 paths and
  that neither reaches `captureException`.
- **Purpose:** prove server-side error reporting works, on demand. `@sentry/node` emits **only when
  something throws** (unlike `@sentry/react`, which auto-tracks a session on every page load), so a
  healthy server and one with a broken `SENTRY_DSN` are indistinguishable from the Sentry console. Added
  2026-08-24 after that gap hid two real bugs: the server set no `release` at all
  ([#324](https://github.com/jclind/prepify/pull/324)), and the Sentry capture lived only in the app.js
  backstop so `ingredients`/`nutrition`/`auth` 500s were never reported
  ([#325](https://github.com/jclind/prepify/pull/325)).
- **It throws rather than calling `captureException` directly**, on purpose: the point is to exercise the
  real path (`asyncHandler` → the app.js backstop → log + capture → generic body), so a pass means the
  production pipeline works rather than that a special-cased test call does.
- **Returns `500 { error: 'Internal server error' }` — that IS the pass.** Any other status means the
  request never reached the handler.
- **Query:** `marker` (optional) is echoed into the error message so a specific run is findable in
  Sentry. Admin-supplied but still capped at 80 chars and stripped of control characters, same treatment
  as the CORS origin in `app.js`.
- **Runbook:** CUTOVER_RUNBOOK's "Error tracking — SERVER" smoke item is this call.

### GET /api/admin/ingredients
- **Handler:** `server/routes/admin.js:479`
- **Middleware:** `verifyToken` → `requireAdmin` → `asyncHandler`
- **Request:** Query params, all optional:
  - `type` — kept only if `'miss'` or `'price_outlier'`; anything else silently ignored (lists both kinds).
  - `page` (default 1, floored to 1), `perPage` (default 25, floored at 1 since [#306](https://github.com/jclind/prepify/pull/306), capped 50)
- **Response:**
  - `200` `{ items, totalCount }` — raw `ingredientMisses` docs sorted `count` desc, then `lastSeen` desc. Read-only telemetry written best-effort by `POST /api/ingredients/parse`: `miss` = no Spoonacular match, `price_outlier` = implausible enriched per-row price.
  - `401` / `403` from middleware.
- **Client:** `src/api/admin.ts` → `listIngredientMisses(params?)` — used by `src/pages/Admin/Ingredients/Ingredients.tsx:37`.

#### DRIFT — admin

- **`AdminAPI.getUser` is dead client code.** `src/api/admin.ts:31` defines it, but no page, component, or test calls it — the Users page renders detail from the list payload instead. Not a contract break, but the method (and `GET /api/admin/users/:uid`) is currently unexercised by the client.
- **`AdminUserDetailType.recentReviews` is narrower than the server payload.** `src/types.ts:469` types entries as `{ recipeId, rating?, reviewText? }`, but the server returns full unprojected `ratings` docs (`server/routes/admin.js:249–252` has no projection) — extra fields (`_id`, `username`, dates, vote data) arrive untyped. Benign today since the endpoint has no caller.
- Otherwise none found: `AuditAction`/`AuditTargetType`/`UserStatus`/`IngredientMissType` unions in `src/types.ts` exactly mirror the server's `AUDIT_ACTIONS` (all 19), `AUDIT_TARGET_TYPES`, `USER_STATUSES`, and `INGREDIENT_MISS_TYPES`; client param names, paths, and response shapes for the five called routes match the handlers, and the client comment that `days` clamps to 7–90 matches the server constants.
## Firebase Storage (client-side, non-HTTP)

Two flows bypass the API and talk to Firebase Storage directly with the client SDK; the server only
ever sees the resulting download URL:

- **Recipe images** — uploaded by `useRecipeForm` before `POST /api/addRecipe` / `PUT /api/editRecipe`;
  the URL travels as `recipeImage`. `RecipeAPI` caps the Storage SDK's upload retries at 30 seconds
  (`maxUploadRetryTime`, 10 minutes by default), and `addRecipe`/`editRecipe` return an offline message
  without starting when `navigator.onLine` is false. The server image-moderates the URL (fails closed) and best-effort
  deletes the object and its resized copies on recipe/account deletion (`server/util/firebaseStorage.js`;
  the bucket comes from the URL, and the account-delete folder sweep also uses `FIREBASE_STORAGE_BUCKET`).
  After a refused save, the client deletes its upload and the copies itself.
- **Profile photos** — uploaded to `profilePhotos/{uid}` by `AuthContext.updateProfileData`; the URL is
  then submitted to `POST /api/updatePhoto`, which copies it to `approvedPhotos/{uid}/`, moderates the
  copy, and publishes that.
