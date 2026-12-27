const { Router } = require('express')
const Sentry = require('@sentry/node')
const { ingredientParser } = require('@jclind/ingredient-parser')
const { verifyToken, requireActive } = require('../middleware/auth')
const { makeUserLimiter } = require('../middleware/writeLimiter')
const { chargePaidQuota } = require('../util/paidQuota')
const { GENERIC_500_MESSAGE } = require('../util/respondServerError')
const { asyncHandler } = require('../util/asyncHandler')
const { getDB } = require('../db')
const { MAX_INGREDIENTS, INGREDIENT_MAX_LENGTH } = require('../util/recipeLimits')
const { withTimeout: sharedWithTimeout } = require('../util/authorIdentity')

const router = Router()

// Per-ingredient price above which an *enriched* row is almost certainly a bad
// proxy gram-estimate rather than a real cost — a single home-recipe ingredient
// rarely exceeds this (a pound of premium meat/seafood tops out ~$12–15). Above
// it we record a `price_outlier` telemetry event for admin review. FLAG ONLY:
// the stored price is left untouched (clamping would mangle a legitimately
// expensive row like a pound of saffron). Surfaced by N1's "$10 parfait"
// investigation, where `1 cup strawberries` enriched to $25.34. Tune here.
const PRICE_OUTLIER_CENTS = 1500

// Since 2.4.0 the parser gives each proxy lookup 10s of its own (`timeoutMs`),
// so a hung proxy now fails there first. A slow miss can still go on to name
// fallbacks that each get another 10s, and the site's edge gives up at about
// 26s (the Netlify edge forward), so cap the whole call at 15s and let the
// client's retry button take over.
const PARSE_TIMEOUT_MS = 15000

function withTimeout(promise, ms) {
  return sharedWithTimeout(promise, ms, 'ingredient lookup')
}

// Normalize an ingredient string into a stable telemetry key: lowercase, drop a
// trailing comma-clause ("…strawberries, fresh or frozen" → "…strawberries"),
// collapse internal whitespace, trim, and cap length so a pathological input
// can't mint a huge _id. Quantity/unit are kept (they drive the price, so a
// per-quantity key is what a price_outlier wants).
function normalizeIngredientKey(str) {
  return String(str)
    .toLowerCase()
    .split(',')[0]
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200)
}

// Best-effort enrichment-quality telemetry. Upserts a per-(type, key) counter
// into `ingredientMisses` so admins can see which strings miss enrichment
// (`miss`) and which enrich to implausible prices (`price_outlier`) — the N6
// telemetry surface, with N1's price guard folded in as a second event type.
// Wrapped so a telemetry/DB failure NEVER affects the parse response (the route
// soft-fails on its own); the write is awaited only so it's deterministic under
// test — errors are swallowed here, so awaiting can't reject the handler.
async function recordIngredientTelemetry(type, ingredientString, extra = {}) {
  try {
    const normalized = normalizeIngredientKey(ingredientString)
    if (!normalized) return
    const now = new Date()
    await getDB()
      .collection('ingredientMisses')
      .updateOne(
        { _id: `${type}:${normalized}` },
        {
          $set: { type, normalized, raw: ingredientString, lastSeen: now, ...extra },
          $inc: { count: 1 },
          $setOnInsert: { firstSeen: now },
        },
        { upsert: true }
      )
  } catch (err) {
    console.error(
      '[ingredients/parse] telemetry write failed',
      JSON.stringify({ type, message: err && err.message })
    )
  }
}

// Must clear MAX_INGREDIENTS with headroom: the add-recipe flow fires one parse
// per ingredient, so filling a max-size recipe alone burns MAX_INGREDIENTS
// requests, before counting per-row edits/retries in the same minute. The
// factory default (30) sat *below* the 50-ingredient cap — every recipe past 30
// ingredients silently 429'd on the tail rows. +40 headroom on top of the cap
// covers a realistic edit/retry burst without materially loosening the abuse
// backstop (a scraping bot still can't run more than ~90 paid lookups/min/uid).
const PARSE_LIMIT = MAX_INGREDIENTS + 40

// Every call can spend paid Spoonacular quota (via the parser's proxy), so this
// route gets its own tight per-user limit — an independent bucket from the
// content-write limiters (see middleware/writeLimiter), keyed by req.uid (set by
// verifyToken, which runs first), not IP, so shared NATs don't collide. Skipped
// under Jest along with the global limiter (see app.js).
const parseLimiter = makeUserLimiter({
  limit: PARSE_LIMIT,
  message: 'Too many ingredient lookups — wait a minute and try again.',
})

// Daily spend ceiling on the paid Spoonacular surface (audit H1) — a per-account
// and a global daily cap on top of the per-minute parseLimiter, so a Sybil swarm
// of fresh accounts (each of which resets the per-uid minute budget) can't drain
// the enrichment budget across the day. The parse route fires once per ingredient
// row, so the per-account daily allowance is generous — a heavy author filling
// several max-size recipes a day stays well under 600 — while the global ceiling
// bounds total spend regardless of account count. Overridable via
// PAID_QUOTA_INGREDIENTS_USER_DAILY / PAID_QUOTA_INGREDIENTS_GLOBAL_DAILY.
// Charged in the handler after the body is validated, so a malformed request
// never spends anyone's daily allowance (review fix 1e).
const PARSE_QUOTA = {
  surface: 'ingredients',
  perUserDaily: 600,
  globalDaily: 20000,
  message: 'Daily ingredient-lookup limit reached — please try again tomorrow.',
}

// Spoonacular migrated CDNs: the old spoonacular.com/cdn host now 301-redirects;
// img.spoonacular.com serves the image directly. The parser's buildImageUrl
// still constructs the old host (node_modules/@jclind/ingredient-parser/dist/
// cjs/enrich/spoonacular.js), so rewrite to the live host here, at the funnel,
// before the response leaves the server.
function rewriteImageHost(url) {
  if (typeof url !== 'string') return url
  return url.replace(
    'https://spoonacular.com/cdn/ingredients_',
    'https://img.spoonacular.com/ingredients_'
  )
}

// Project the v2 `IngredientData` onto Prepify's stable, persisted shape. Keeping
// the field names the app reads (`totalPriceUSACents`, `imagePath`) means every
// downstream consumer and every already-saved recipe document stays valid — the
// v2 renames (`price.cents`, `image`) are absorbed entirely at this boundary.
// Price/image are omitted when absent so the UI shows its soft-fail state ('—' /
// basket icon) instead of a misleading "$0.00" / broken thumbnail. Cents are
// rounded to whole cents to match v1's integer-cent convention (v2 prices are
// gram-estimated floats).
//
// `priceBasis`/`priceConfidence` carry the parser's own provenance through to
// the UI. Every price here is an estimate, but they are not equally good: a
// mass measure converts to grams exactly ('gram'/'high'), a volume measure goes
// through an average density that genuinely varies ±20% ('gram'/'low'), and a
// count multiplies a per-item price ('unit-estimate'/'low'). We used to keep
// only `cents`, so a guess rendered with the same authority as a measured
// number. Flattened rather than nested to stay consistent with the rest of this
// shape, and both are omitted with the price itself.
function mapIngredientData(data) {
  if (!data) return null
  const out = { name: data.name }
  if (data.image) out.imagePath = rewriteImageHost(data.image)
  if (data.price && typeof data.price.cents === 'number') {
    out.totalPriceUSACents = Math.round(data.price.cents)
    if (data.price.basis) out.priceBasis = data.price.basis
    if (data.price.confidence) out.priceConfidence = data.price.confidence
  }
  if (Array.isArray(data.possibleUnits)) out.possibleUnits = data.possibleUnits
  if (data.category) out.category = data.category
  return out
}

// requireActive sits between verifyToken and the limiter (the house write-surface
// order) so a just-suspended/banned account — whose ID token stays valid for up to
// ~1h — can't keep burning paid Spoonacular quota through the enrichment proxy.
router.post('/parse', verifyToken, requireActive, parseLimiter, asyncHandler(async (req, res) => {
  const { ingredientString } = req.body
  if (!ingredientString || typeof ingredientString !== 'string') {
    return res.status(400).json({ error: 'ingredientString must be a non-empty string' })
  }
  // Same cap as a saved ingredient line, which the add and edit forms already
  // enforce. Checked before the quota, the proxy call, telemetry, and logging,
  // so a hand-made request can't push a huge string into any of them (AC-P3).
  if (ingredientString.length > INGREDIENT_MAX_LENGTH) {
    return res
      .status(400)
      .json({ error: `ingredientString cannot exceed ${INGREDIENT_MAX_LENGTH} characters` })
  }
  if (!(await chargePaidQuota(req, res, PARSE_QUOTA))) return
  // Until the lookup answers, a throw is the proxy's failure, not ours.
  let lookupAnswered = false
  try {
    // v2 is key-free on the client: the parser calls the hosted proxy (which
    // holds the Spoonacular key), so no API key is passed here. The proxy URL is
    // fixed server-side — optionally overridable via INGREDIENT_PARSER_PROXY_URL,
    // otherwise the package default. We deliberately do NOT forward any
    // client-supplied options, so a caller can't redirect the proxy target.
    const lookup = await withTimeout(
      ingredientParser(ingredientString, {
        imageSize: '100x100',
        ...(process.env.INGREDIENT_PARSER_PROXY_URL
          ? { serverUrl: process.env.INGREDIENT_PARSER_PROXY_URL }
          : {}),
      }),
      PARSE_TIMEOUT_MS
    )
    lookupAnswered = true

    const ingredientData = mapIngredientData(lookup.data)

    // Soft-fail by design: a clean lookup miss (no Spoonacular match) returns 200
    // with `ingredientData: null`. Log it so we can see which strings miss in
    // prod and decide whether to seed the proxy cache, and persist it for the
    // admin telemetry list (N6).
    if (!ingredientData) {
      console.warn(
        '[ingredients/parse] enrichment miss',
        JSON.stringify({ ingredientString })
      )
      await recordIngredientTelemetry('miss', ingredientString)
    } else if (
      typeof ingredientData.totalPriceUSACents === 'number' &&
      ingredientData.totalPriceUSACents >= PRICE_OUTLIER_CENTS
    ) {
      // Enriched, but to an implausible price — record it for admin review so a
      // bad proxy gram-estimate (the N1 "$10 parfait" class) is visible. The
      // price still flows through to the client unchanged; this is observability.
      await recordIngredientTelemetry('price_outlier', ingredientString, {
        name: ingredientData.name,
        priceCents: ingredientData.totalPriceUSACents,
      })
    }
    return res.json({ ingredientData })
  } catch (err) {
    // Nearly always an EnrichError (proxy/network failure) or the 15s cap —
    // distinct from a clean miss. Full error with stack so we can debug proxy outages in prod.
    console.error(
      '[ingredients/parse] enrichment threw',
      JSON.stringify({ ingredientString, message: err && err.message }),
      err && err.stack
    )
    // Report to Sentry. This route returns its own error rather than forwarding
    // via next(err), so the app.js backstop never sees it — without this the
    // fault reaches the user and the Railway log but not error monitoring.
    // Proven blind in the 2026-08 prod logs. Capture can't change the response.
    Sentry.captureException(err)
    // The code tells the client's reporter this isn't visitors failing to reach
    // the API, as in nutrition.js.
    if (!lookupAnswered) {
      return res
        .status(502)
        .json({ error: 'Ingredient lookup failed', code: 'UPSTREAM_FAILED' })
    }
    return res.status(500).json({ error: GENERIC_500_MESSAGE })
  }
}))

// Exposed on the router (a function, so this is just an extra property) so the
// test suite can assert the limit clears MAX_INGREDIENTS without duplicating
// the arithmetic, and exercise the real limiter instance directly (it's
// skipped when mounted on the shared app under NODE_ENV=test).
router.PARSE_LIMIT = PARSE_LIMIT
router.parseLimiter = parseLimiter
router.withTimeout = withTimeout

module.exports = router
