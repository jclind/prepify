/**
 * Backfill the moderated public identity (userProfiles.publicName and
 * publicPhotoURL) for users who set a name or photo, or signed up with Google,
 * before those fields existed. Public pages show only these fields, so a user without them appears
 * under their handle with the default avatar.
 *
 * Every Firebase Auth user who has a username gets the name and photo on their
 * Auth record screened like a new one, and whatever passes is published. An
 * Auth record is client-writable, so nothing on it is trusted: a photo is
 * copied and the copy is scanned, and a photo hosted anywhere but the user's
 * own upload path or Google's photo host is left alone ("unsupported").
 *
 * SAFE BY DEFAULT: a DRY RUN unless you pass --apply. The dry run only reads;
 * it calls no moderation API and copies nothing. --apply refuses to run unless
 * both moderation services are configured, since the checks pass everything when
 * they're switched off.
 *
 * Idempotent: a field that's already set, or was set and then cleared, is left
 * alone. One that was rejected or failed is tried again.
 *
 * Costs, with --apply: one text check per name and one Vision scan per photo.
 * The daily Vision quota isn't charged.
 *
 * Usage:
 *   node server/scripts/backfillPublicIdentity.js            # dry run (default)
 *   node server/scripts/backfillPublicIdentity.js --apply    # actually write
 *
 * Reads MONGO_URI, FIREBASE_SERVICE_ACCOUNT, FIREBASE_STORAGE_BUCKET and, for
 * --apply, OPENAI_API_KEY and GOOGLE_VISION_API_KEY from server/.env (override
 * the DB with DB_NAME, default "prepify"). Prints counts and uids, never a name
 * or URL. Exit code 0 = success, 1 = error or something failed.
 */
const path = require('path')
const { MongoClient } = require('mongodb')
const { initializeApp, getApps, cert } = require('firebase-admin/app')
const { getAuth } = require('firebase-admin/auth')
const { approveAuthRecord } = require('../util/approvedIdentity')
const { moderationEnabled } = require('../util/textModeration')
const { imageModerationEnabled } = require('../util/imageModeration')

// The outcomes worth naming a user for; the rest only show up in the counts.
const LISTED = ['rejected', 'failed', 'unsupported']

async function backfill(db, { apply = false, log = console.log } = {}) {
  if (apply && !(moderationEnabled() && imageModerationEnabled())) {
    throw new Error('--apply needs both moderation services configured (OPENAI_API_KEY, GOOGLE_VISION_API_KEY)')
  }
  const counts = { users: 0, 'no username yet': 0, name: {}, photo: {} }
  let pageToken
  do {
    const page = await getAuth().listUsers(1000, pageToken)
    const named = await db
      .collection('usernames')
      .find({ _id: { $in: page.users.map(u => u.uid) } }, { projection: { _id: 1 } })
      .toArray()
    const hasUsername = new Set(named.map(d => d._id))
    for (const user of page.users) {
      counts.users++
      if (!hasUsername.has(user.uid)) {
        counts['no username yet']++
        continue
      }
      const result = await approveAuthRecord(db, user, { dryRun: !apply })
      for (const [kind, outcome] of Object.entries(result)) {
        counts[kind][outcome] = (counts[kind][outcome] || 0) + 1
        if (LISTED.includes(outcome)) log(`  ${user.uid}: ${kind} ${outcome}`)
      }
    }
    pageToken = page.pageToken
  } while (pageToken)
  return counts
}

async function main() {
  const apply = process.argv.includes('--apply')
  for (const name of ['MONGO_URI', 'FIREBASE_SERVICE_ACCOUNT']) {
    if (!process.env[name]) {
      console.error(`${name} is not set (looked in server/.env).`)
      process.exit(1)
    }
  }
  if (!getApps().length) {
    initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) })
  }
  const dbName = process.env.DB_NAME || 'prepify'
  const client = new MongoClient(process.env.MONGO_URI, { serverSelectionTimeoutMS: 5000 })
  let exitCode = 0
  try {
    await client.connect()
    console.log(`Connected to MongoDB (${dbName}). Mode: ${apply ? 'APPLY (writing)' : 'DRY RUN (read-only)'}\n`)
    const counts = await backfill(client.db(dbName), { apply })
    console.log('\nSummary:', JSON.stringify(counts, null, 2))
    if (!apply) console.log('\nDRY RUN: nothing was written. Re-run with --apply to commit.')
    if (counts.name.failed || counts.photo.failed) exitCode = 1
  } catch (err) {
    console.error('\nBackfill failed:', err.message)
    exitCode = 1
  } finally {
    await client.close().catch(() => {})
  }
  process.exit(exitCode)
}

module.exports = { backfill }
if (require.main === module) {
  require('dotenv').config({ path: path.join(__dirname, '..', '.env') })
  main()
}
