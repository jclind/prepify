// Prove that ratings and the home page's trending row update, end to end, with
// three real accounts: an author and two raters. Runs the HTTP API the site uses
// against the DEV database, then deletes everything it made.
//
//   npm run dev                        (in another terminal, or --api below)
//   node scripts/checkRatingsLive.js [--api http://localhost:4000]
//
// Exits 1 if any check fails. It refuses to run unless server/.env points at the
// prepify-dev cluster and the dev Firebase project, and --api is this machine,
// so it can't touch production. The server under test must use the same .env.
//
// Needs VITE_FIREBASE_API_KEY (the root .env has it) to sign the accounts in.

const path = require('path')
require('dotenv').config({
  path: [path.join(__dirname, '../.env'), path.join(__dirname, '../../.env')],
  quiet: true,
})
const { initializeApp, cert } = require('firebase-admin/app')
const { getAuth } = require('firebase-admin/auth')
const { MongoClient } = require('mongodb')
const { recipeIdQuery } = require('../util/recipeIdQuery')

const DEV_HOST_MARK = 'prepify-dev'
const DEV_FIREBASE_PROJECT = 'prepify-dev-58579'
const TRENDING_ROW = 4 // how many the home page asks for

const apiArg = process.argv.indexOf('--api')
const ORIGIN = apiArg > -1 ? process.argv[apiArg + 1] : 'http://localhost:4000'

function assertDev() {
  const uri = process.env.MONGO_URI || ''
  const host = new URL(uri.replace(/^mongodb(\+srv)?:\/\//, 'https://')).hostname
  const account = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || '{}')
  const apiHost = new URL(ORIGIN).hostname
  if (!host.includes(DEV_HOST_MARK) || account.project_id !== DEV_FIREBASE_PROJECT) {
    throw new Error(`"${host}" / "${account.project_id}" is not dev. Refusing to run.`)
  }
  if (!['localhost', '127.0.0.1'].includes(apiHost)) {
    throw new Error(`--api must be this machine, not "${apiHost}". Refusing to run.`)
  }
  return account
}

// An account signed in with a token minted just now, so it may also delete itself.
async function signIn(uid) {
  const token = await getAuth().createCustomToken(uid)
  const res = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${process.env.VITE_FIREBASE_API_KEY}`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token, returnSecureToken: true }),
    }
  )
  const { idToken, error } = await res.json()
  if (!idToken) throw new Error(`Could not sign in ${uid}: ${error?.message}`)
  return async (method, url, body) => {
    const r = await fetch(`${ORIGIN}/api${url}`, {
      method,
      headers: { authorization: `Bearer ${idToken}`, 'content-type': 'application/json' },
      body: body && JSON.stringify(body),
    })
    return { status: r.status, body: await r.json().catch(() => null) }
  }
}

const getJSON = async url => (await fetch(`${ORIGIN}/api${url}`)).json()

let failed = 0
function check(name, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected)
  if (!ok) failed++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`)
  if (!ok) console.log(`       got ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`)
}

const scratchRecipe = {
  title: 'Ratings check, safe to delete',
  description: 'Made by server/scripts/checkRatingsLive.js.',
  prepTime: 5,
  cookTime: 0,
  totalTime: 5,
  servings: 2,
  ingredients: [
    {
      id: 'i1',
      parsedIngredient: { ingredient: 'flour', originalIngredientString: '2 cups flour', comment: null },
      ingredientData: { name: 'flour', totalPriceUSACents: 100 },
    },
  ],
  instructions: [{ id: 's1', content: 'Mix', index: 1 }],
  mealTypes: ['Dinner'],
}

async function run(db, accounts) {
  const stamp = Date.now().toString(36)
  const join = async role => {
    const uid = `riskcheck-${role}-${stamp}`
    const call = await signIn(uid)
    accounts.push({ uid, call })
    const res = await call('POST', `/setUsername?username=${role}${stamp}`)
    if (res.status !== 200) throw new Error(`setUsername: ${JSON.stringify(res)}`)
    return call
  }
  const author = await join('author')
  const first = await join('ratera')
  const second = await join('raterb')

  const created = await author('POST', '/addRecipe', scratchRecipe)
  if (created.status !== 201) throw new Error(`addRecipe: ${JSON.stringify(created)}`)
  const id = created.body._id

  const rate = (call, stars) => call('POST', `/addRating?recipeId=${id}&rating=${stars}`)
  const rating = async () => {
    const { rating: r } = await getJSON(`/getRecipe?id=${id}`)
    return [r.rateCount, r.rateValue]
  }

  check('an author cannot rate their own recipe', (await rate(author, 5)).status, 403)
  await rate(first, 5)
  check('one rating of 5 gives 1 rating, average 5', await rating(), [1, 5])
  await rate(second, 2)
  check('a 2 from a second account gives 2 ratings, average 3.5', await rating(), [2, 3.5])
  await rate(first, 4)
  check('changing the 5 to a 4 keeps 2 ratings, average 3', await rating(), [2, 3])
  // An average neither rating alone, nor the one before, would give.
  const both = await Promise.all([rate(first, 5), rate(second, 4)])
  check('two accounts can rate at the same moment', both.map(r => r.status), [200, 200])
  check('and both count, average 4.5', await rating(), [2, 4.5])
  await second('DELETE', `/removeRating?recipeId=${id}`)
  check('removing a rating leaves 1 rating, average 5', await rating(), [1, 5])

  // The trending row is the most viewed recipes, featured ones first. Start one
  // view short of its last place, then open the recipe the way visitors do.
  const row = async () =>
    (await getJSON(`/getTrendingRecipes?limit=${TRENDING_ROW}`)).map(r => r._id)
  const last = await db
    .collection('recipes')
    .findOne(recipeIdQuery((await row()).at(-1)), { projection: { views: 1, featured: 1 } })
  if ((await row()).includes(id) || last.featured) {
    // Dev has too few recipes, or enough featured ones to fill the row, so views
    // decide nothing.
    console.log('skip the trending row (needs 4 other recipes, and fewer than 4 featured)')
  } else {
    await db
      .collection('recipes')
      .updateOne(recipeIdQuery(id), { $set: { views: last.views - 1 } })
    check('one view short, the recipe is not in the trending row', (await row()).includes(id), false)
    await first('GET', `/getRecipe?id=${id}`)
    await second('GET', `/getRecipe?id=${id}`)
    check('two visits later it is', (await row()).includes(id), true)
  }

  // Deleting an account takes its ratings with it.
  const left = await first('POST', '/deleteAccount')
  // Still in the cleanup list until it's really gone.
  if (left.status === 200) accounts.splice(1, 1)
  check('deleting the last rater leaves no rating', await rating(), [0, 0])
}

async function main() {
  initializeApp({ credential: cert(assertDev()) })
  const client = new MongoClient(process.env.MONGO_URI)
  const accounts = []
  try {
    await client.connect()
    await run(client.db('prepify'), accounts)
  } finally {
    // The author's recipe goes with the account. One failure doesn't stop the rest.
    for (const { uid, call } of accounts) {
      const res = await call('POST', '/deleteAccount').catch(err => err.message)
      if (res.status !== 200) {
        failed++
        console.log(`FAIL could not delete ${uid}: ${JSON.stringify(res)}`)
      }
    }
    await client.close()
  }
  console.log(failed ? `${failed} failed` : 'all passed')
  process.exit(failed ? 1 : 0)
}

main().catch(err => {
  console.error(err.message)
  process.exit(1)
})
