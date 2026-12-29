const os = require('node:os')
const { MongoClient } = require('mongodb')

let client
let db

// `dbName` is test-only, like the explicit `uri`: Jest workers each pass their
// own database name so parallel workers sharing the run-wide in-memory Mongo
// can't stomp each other's seeds. Production always uses 'prepify'.
async function connectDB(uri, dbName = 'prepify') {
  const mongoUri = uri || process.env.MONGO_URI
  // The explicit-`uri` path is test-only (Jest's in-memory Mongo; index.js calls
  // connectDB() bare), and a CPU-starved test run can stall the topology monitor
  // past a tight selection window — so it keeps the driver's default 30s instead
  // of prod's deliberate 5s fail-fast. It also hands the driver `os` directly:
  // since 7.6 the driver loads it with a dynamic import(), which Jest blocks, and
  // the server then rejects every handshake ("Missing required sub-document 'driver'").
  const options = uri
    ? { serverSelectionTimeoutMS: 30000, runtimeAdapters: { os } }
    : { serverSelectionTimeoutMS: 5000, socketTimeoutMS: 45000, maxPoolSize: 10 }

  // Force TLS for the remote (Atlas/prod) MONGO_URI connection, but never for a
  // localhost host. A plain mongodb://localhost — local dev or the CI E2E mongo
  // service container — has no TLS endpoint, so forcing it fails the handshake.
  // The explicit-`uri` arg path (server unit tests / in-memory Mongo) is already
  // TLS-free. Remote prod URIs (any non-localhost host) keep TLS exactly as before.
  const isLocalHost = /^mongodb:\/\/(localhost|127\.0\.0\.1)([:/]|$)/.test(mongoUri || '')
  if (!uri && !isLocalHost) {
    options.tls = true
  }

  client = new MongoClient(mongoUri, options)
  await client.connect()
  db = client.db(dbName)
  console.log('Connected to MongoDB')
  await ensureIndexes()
}

// Enforces case-insensitive username uniqueness at the database level. Legacy
// docs created before `username_lower` existed are backfilled first so the
// unique index can be built over the whole collection.
async function ensureIndexes() {
  const usernames = db.collection('usernames')
  await usernames.updateMany(
    { username_lower: { $exists: false }, username: { $type: 'string' } },
    [{ $set: { username_lower: { $toLower: '$username' } } }]
  )
  try {
    await usernames.createIndex({ username_lower: 1 }, { unique: true })
  } catch (err) {
    // Pre-existing case-variant duplicates would make the unique index fail to
    // build. Log it rather than crashing startup; the duplicates need manual
    // cleanup, but the rest of the server should still come up.
    console.error(
      'Failed to create unique index on usernames.username_lower:',
      err.message
    )
  }

  // Backs the admin analytics usersOverTime series (signup createdAt range
  // bucketing). setUsername only began stamping createdAt in P3b, so this index
  // covers the docs that have it; legacy docs without the field aren't counted in
  // the signup series.
  try {
    await db.collection('usernames').createIndex({ createdAt: -1 })
  } catch (err) {
    console.error('Failed to create index on usernames.createdAt:', err.message)
  }

  // Backs GET /api/drafts, which lists a user's drafts newest-updated first
  // (find({ userId }).sort({ updatedAt: -1 })). Without it that query is a full
  // collection scan plus an in-memory sort on every Drafts-tab load.
  try {
    await db.collection('recipeDrafts').createIndex({ userId: 1, updatedAt: -1 })
  } catch (err) {
    console.error('Failed to create index on recipeDrafts.userId:', err.message)
  }

  // Backs GET /api/getCreatedRecipes (find/sort by author, newest first) and the
  // recipes count in GET /api/getAccountCounts. Without it both are full
  // collection scans over every recipe on the site.
  try {
    await db.collection('recipes').createIndex({ userId: 1, createdAt: -1 })
  } catch (err) {
    console.error('Failed to create index on recipes.userId:', err.message)
  }

  // Backs the default GET /recipes browse listing (the catalog page hit on every
  // visit), which sorts by SORTS.popular = { numTimesSaved:-1, views:-1, _id:-1 }.
  // Key order mirrors that sort EXACTLY so the walk is served in order and the
  // blocking in-memory SORT is eliminated (before: SORT <- COLLSCAN over the whole
  // visible catalog per page load). The public `status: { $nin: [...] }` visibility
  // predicate (RECIPE_VISIBLE) is deliberately NOT led with here: it's a low-
  // selectivity range ($nin), so by the equality->sort->range rule it stays a FETCH
  // residual filter rather than a leading key (leading with it would fragment the
  // index into multiple intervals and defeat the sort). The `_id:-1` tiebreak is in
  // the index so pagination stays stable without a residual sort. Other browse sorts
  // (createdAt/servingPrice/totalTime) intentionally aren't indexed here — popular is
  // the default and dominant path; the rest are lower-frequency and can be added if
  // they become hot.
  //
  // This (and the getReviews indexes below) live in startup rather than the deliberate
  // `scripts/createModerationIndexes.js` step ON PURPOSE, even though they're on the
  // large recipes/ratings collections: they back per-page-load hot paths, so the index
  // must exist the instant the querying code goes live — putting them in the script
  // would open a window where a deploy runs the new query against an unindexed
  // collection until someone remembers to run it. The build is online (reads/writes
  // keep working) and sub-second at current scale; if these collections ever grow big
  // enough that a cold build stalls readiness, that concerns the whole awaited
  // ensureIndexes() set, and the fix then is to make the heavy set non-blocking — not
  // to special-case these two paths now.
  try {
    await db.collection('recipes').createIndex({ numTimesSaved: -1, views: -1, _id: -1 })
  } catch (err) {
    console.error('Failed to create browse-popular index on recipes:', err.message)
  }

  // Backs the title autocomplete (GET /searchAutoCompleteRecipes). Its
  // correctly-spelled path runs `$text: { $search }` against this index, so that
  // path scales to any catalog size and matches query words in any order/position
  // instead of scanning a capped in-memory candidate set on every under-filled
  // query. The in-process Levenshtein fuzzy fallback still handles misspellings
  // ($text is word/stem-tokenised and can't match typos), but only runs when the
  // exact + $text tiers don't fill the results. A collection can hold only one
  // text index; `title` is the only autocompleted field. Lives in startup (not
  // scripts/createModerationIndexes.js) for the same reason as the browse index
  // above: the querying code must never hit an unindexed collection post-deploy —
  // and the route guards a missing index by degrading to the fuzzy scan anyway.
  try {
    await db.collection('recipes').createIndex({ title: 'text' })
  } catch (err) {
    console.error('Failed to create title text index on recipes:', err.message)
  }

  // LIVE INDEX — an earlier comment here declared it dead after #310 moved the
  // setUsername rename cascade to `userId`; that was wrong (2026-07-11 audit).
  // Three queries still filter ratings by bare `username`: the admin user-list
  // review tally (routes/admin.js — $match { username: { $in } } aggregate),
  // the admin user-detail recentReviews lookup (routes/admin.js — find by
  // username), and the reports legacy fallback for rows that never captured a
  // reportedUid (routes/reports.js). The index stays until ALL THREE migrate
  // to `userId`; only then does the guarded-dropIndex follow-up (BACKLOG seed,
  // parked by Wave 16) become safe. Do not drop on the strength of the rename
  // cascade alone.
  try {
    await db.collection('ratings').createIndex({ username: 1 })
  } catch (err) {
    console.error('Failed to create index on ratings.username:', err.message)
  }

  // D1 ratings identity index — the "one rating per (user, recipe)" invariant every
  // review upsert relies on. Provisioned at boot (in addition to the deliberate
  // scripts/createModerationIndexes.js run) so the window between a fresh deploy's
  // write path going live and someone running the script can't slip a duplicate
  // past the upsert filter. Definition mirrors that script's entry EXACTLY — same
  // key, same name, same options (unique + partialFilterExpression) — because a
  // same-name-but-different-options createIndex throws; identical specs make the
  // two calls a no-op for each other. UNIQUE enforces the invariant; PARTIAL on
  // `userId: { $exists: true }` so it ignores not-yet-backfilled legacy docs (and
  // still serves every read, which always predicates on an existing userId). Also
  // backs the userId-prefix scans (getSingleUserReviews, account counts,
  // exportMyData, delete-account cascade).
  try {
    await db.collection('ratings').createIndex(
      { userId: 1, recipeId: 1 },
      {
        name: 'userId_1_recipeId_1',
        unique: true,
        partialFilterExpression: { userId: { $exists: true } },
      }
    )
  } catch (err) {
    // A unique index can fail to build over legacy data holding pre-backfill
    // duplicates (cf. the username_lower guard above). Log rather than crash
    // startup — the duplicates need manual cleanup + the backfill re-run, but the
    // rest of the server should still come up.
    console.error(
      'Failed to create D1 unique index on ratings.userId_recipeId:',
      err.message
    )
  }

  // Backs GET /getReviews, the per-recipe review list on every recipe-detail page.
  // It filters by `recipeId` (equality) then sorts either newest-first
  // (filter=new -> { reviewCreatedAt:-1 }) or highest-rated (filter=top ->
  // { rating:-1 }). The existing { recipeId, username } index serves the recipeId
  // MATCH but not the sort, so the query fetched the matches and then ran a blocking
  // in-memory SORT (verified via explain). These two compounds put the sort key
  // right after the equality prefix so the sort is served by the index walk (ESR:
  // recipeId=equality, then sort key; the `moderationHidden: { $ne: true }` /
  // `reviewText` predicates stay FETCH residuals). Both are needed because a single
  // recipeId-prefixed index can only order by one trailing key. (In startup, not the
  // migration script — same hot-path rationale as the browse-popular index above.)
  // Both sorts end in an `_id: -1` tiebreaker (CR-37), so `_id` is the last index
  // key too; without it the index can't supply the full sort and the query falls
  // back to an in-memory SORT. The older two-key versions of these indexes are
  // now unused prefixes on databases that already have them.
  try {
    await db.collection('ratings').createIndex({ recipeId: 1, reviewCreatedAt: -1, _id: -1 })
    await db.collection('ratings').createIndex({ recipeId: 1, rating: -1, _id: -1 })
  } catch (err) {
    console.error('Failed to create getReviews indexes on ratings:', err.message)
  }

  // Moderation reports (P1/P2). The `reports` collection is new, so these build
  // instantly. Backs the admin queue (filter by status, newest first), the
  // per-user open-report tally in GET /admin/users (by reportedUsername and by
  // recipeId), and the one-open-report-per-target rate-limit lookup on POST.
  try {
    const reports = db.collection('reports')
    // The queue sorts newest first with an `_id` tiebreaker, so `_id` ends the
    // key too and the index still supplies the whole order.
    await reports.createIndex({ status: 1, createdAt: -1, _id: -1 })
    await reports.createIndex({ reportedUsername: 1 })
    await reports.createIndex({ recipeId: 1 })
    // Backs the admin analytics reportsOverTime series (createdAt range bucketing).
    await reports.createIndex({ createdAt: -1, _id: -1 })
    // Backs the daily per-reporter cap on POST /reports.
    await reports.createIndex({ reporterUid: 1, createdAt: -1 })
  } catch (err) {
    console.error('Failed to create indexes on reports:', err.message)
  }

  // User bug reports. New collection, so these build instantly. Backs the admin
  // queue (filter by status, newest first) and analytics createdAt bucketing.
  try {
    const bugReports = db.collection('bugReports')
    await bugReports.createIndex({ status: 1, createdAt: -1 })
    await bugReports.createIndex({ createdAt: -1 })
  } catch (err) {
    console.error('Failed to create indexes on bugReports:', err.message)
  }

  // Admin audit log (P3). New collection, so these build instantly. Backs the
  // audit page (newest first), and filtering by actor or by a specific target.
  // The action/targetType compounds end in createdAt:-1 so the page's filter
  // dropdowns are served filter-then-sort by one index rather than an in-memory sort.
  try {
    const auditLog = db.collection('auditLog')
    await auditLog.createIndex({ createdAt: -1 })
    await auditLog.createIndex({ actorUid: 1, createdAt: -1 })
    await auditLog.createIndex({ targetType: 1, targetId: 1 })
    await auditLog.createIndex({ action: 1, createdAt: -1 })
    await auditLog.createIndex({ targetType: 1, createdAt: -1 })
  } catch (err) {
    console.error('Failed to create indexes on auditLog:', err.message)
  }

  // Ingredient-enrichment telemetry (N6). GET /admin/ingredients sorts by count
  // desc (tie-broken by lastSeen) and optionally filters by `type`. The bare
  // {count,lastSeen} index serves the default "All" tab; the type-led compound
  // serves the filtered tabs filter-then-sort by one index rather than an
  // in-memory sort (mirrors the auditLog bare + compound split above).
  try {
    const ingredientMisses = db.collection('ingredientMisses')
    await ingredientMisses.createIndex({ count: -1, lastSeen: -1 })
    await ingredientMisses.createIndex({ type: 1, count: -1, lastSeen: -1 })
  } catch (err) {
    console.error('Failed to create indexes on ingredientMisses:', err.message)
  }

  // Paid-API daily spend counters (audit H1). Docs are keyed by UTC-day + surface
  // (+ uid for the per-account counter) and carry an `expireAt`; a TTL index reaps
  // them shortly after the day rolls over so the collection never grows unbounded.
  // expireAfterSeconds: 0 means "delete once the wall clock passes expireAt".
  try {
    await db.collection('paidQuota').createIndex({ expireAt: 1 }, { expireAfterSeconds: 0 })
  } catch (err) {
    console.error('Failed to create TTL index on paidQuota.expireAt:', err.message)
  }

  // One doc per publish of the create form, so a repeated try finds the recipe the
  // first one saved (routes/recipes.js, recipeIdForSubmit). Gone after two days.
  try {
    await db.collection('recipeSubmits').createIndex({ expireAt: 1 }, { expireAfterSeconds: 0 })
  } catch (err) {
    console.error('Failed to create TTL index on recipeSubmits.expireAt:', err.message)
  }
}

async function closeDB() {
  if (client) {
    await client.close()
    client = null
    db = null
  }
}

function getDB() {
  if (!db) throw new Error('DB not initialized. Call connectDB() first.')
  return db
}

function getClient() {
  if (!client) throw new Error('DB not initialized. Call connectDB() first.')
  return client
}

module.exports = { connectDB, closeDB, getDB, getClient }
