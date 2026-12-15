// Curated zeroth-pass blocklist for text moderation.
//
// This runs BEFORE (and independently of) the OpenAI Moderation API, so it still
// catches the most blatant content when the classifier is disabled or down. It is
// deliberately small and high-precision: a blocklist hit is treated as
// high-confidence and FAIL-CLOSED (blocked even on API error), so false positives
// here are expensive. Broad / contextual judgement is left to the API layer.
//
// Two kinds of rule:
//   - `SLUR_TERMS`   — normalized slur stems. Matched as exact tokens on every
//                      surface (so "sh1t"/"f4g" obfuscation is caught), plus two
//                      hardening passes that defeat the common evasions of an
//                      exact-token list:
//                        1. letter-spacing ("s h i t", "n.i.g.g.e.r") — runs of
//                           single-character tokens are rejoined and re-scanned;
//                        2. concatenation/embedding ("shitfuck", "niggerlover") —
//                           a substring scan, applied carefully to avoid the
//                           Scunthorpe problem (see SUBSTRING_SLURS / BENIGN_ALLOWLIST
//                           and the per-surface strictness below);
//                        3. on usernames and display names only, a word split into
//                           fragments ("ab.cd", "ab_cd") is rejoined (splitWordHit).
//                      Invisible format characters are stripped first on every surface.
//   - `SPAM_PATTERNS` — regexes for promotional / link-dropping abuse. Some only
//                      apply to short identity fields (username/displayName), where
//                      a URL or "buy now" is never legitimate.
//
// Extend the lists in place; the matching logic below should not need to change.

// Curated confusables map: unicode lookalikes commonly used to dodge the
// blocklist, keyed by the lookalike character and mapped to the ASCII Latin
// letter it visually mimics. Deliberately NOT a full confusables library (that
// would be large, easy to get subtly wrong, and risks over-transliterating
// legitimate non-Latin text) — just the common Cyrillic/Greek lookalikes seen
// in evasion attempts (e.g. Cyrillic "с" in "fuсk"). Keep it tight and obvious;
// extend only with confirmed evasion characters, not whole alphabets.
const CONFUSABLES_MAP = {
  // Cyrillic lowercase
  а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', у: 'y', х: 'x', і: 'i', ј: 'j', ѕ: 's', м: 'm', н: 'h',
  // Cyrillic uppercase
  А: 'a', В: 'b', Е: 'e', К: 'k', М: 'm', Н: 'h', О: 'o', Р: 'p', С: 'c', Т: 't', У: 'y', Х: 'x',
  // Greek lowercase
  α: 'a', β: 'b', ο: 'o', ρ: 'p', υ: 'u', κ: 'k', ν: 'v', ε: 'e',
  // Greek uppercase
  Α: 'a', Β: 'b', Ε: 'e', Ζ: 'z', Η: 'h', Ι: 'i', Κ: 'k', Μ: 'm', Ν: 'n', Ο: 'o', Ρ: 'p', Τ: 't', Υ: 'y', Χ: 'x',
}

// Unicode format characters (category Cf) draw nothing: zero-width space and
// joiners, soft hyphen, word joiner, byte order mark, bidi controls. Dropped
// before matching, so one hidden inside a word can't split it in two.
function stripInvisible(str) {
  return String(str).replace(/\p{Cf}/gu, '')
}

// NFKC-normalize (folds compatibility/fullwidth forms — e.g. fullwidth
// "ｓｈｉｔ" — down to their canonical ASCII form) and swap curated confusable
// characters for the Latin letter they mimic. Applied to the RAW text/token
// before any other fold, and in particular before tokenize() below: a
// homoglyph like Cyrillic "с" is otherwise treated as a non-alphanumeric
// separator, silently splitting "fuсk" into the harmless tokens "fu" + "k"
// rather than normalizing it to "fuck".
function foldUnicode(str) {
  const nfkc = stripInvisible(str).normalize('NFKC')
  let out = ''
  for (const ch of nfkc) out += CONFUSABLES_MAP[ch] || ch
  return out
}

// Normalize a single token for slur matching: unicode-fold (see foldUnicode),
// lowercase, fold common leetspeak, collapse 3+ repeated chars to one, and drop
// anything non-alphanumeric. This makes "F.U.C.K", "fuuuck", "f4ck", and the
// Cyrillic-с "fuсk" all normalize to the same stem.
const LEET_MAP = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', $: 's' }

function normalizeToken(token) {
  return foldUnicode(token)
    .toLowerCase()
    .replace(/[01345 7@$]/g, (c) => LEET_MAP[c] || c)
    .replace(/(.)\1{2,}/g, '$1')
    .replace(/[^a-z0-9]/g, '')
}

// Split arbitrary text into candidate tokens on any non-alphanumeric run.
function tokenize(text) {
  return String(text).split(/[^a-zA-Z0-9@$]+/).filter(Boolean)
}

// Slur stems, stored already-normalized. Keep this list tight and obvious; the
// API layer handles the long tail and anything context-dependent. (Starter set —
// extend with the product's policy list.)
const SLUR_TERMS = new Set(
  [
    'fuck',
    'shit',
    'bitch',
    'cunt',
    'asshole',
    'nigger',
    'faggot',
    'retard',
    'whore',
    'slut',
  ].map(normalizeToken)
)

// Subset of SLUR_TERMS that is safe to match as a SUBSTRING on ANY surface
// (including long-form prose like recipes/reviews/bios). These stems effectively
// never occur inside benign English or food words, so "niggerlover" / "xcunt" /
// "megaasshole" are caught everywhere. The few real-world collisions (e.g. the
// place name "Scunthorpe") are handled by BENIGN_ALLOWLIST below.
//
// The REMAINING slur stems (shit, fuck, bitch, faggot, …) are substring-prone —
// "shitake" (a misspelled mushroom), the British food "faggots", "fire retardant"
// — so they are only substring-matched on short identity fields (username /
// displayName), where there is no legitimate prose to false-positive on. On
// long-form surfaces they still match as exact tokens, and the OpenAI layer is the
// semantic backstop for obfuscated profanity there.
const SUBSTRING_SLURS = new Set(['nigger', 'cunt', 'asshole'].map(normalizeToken))

// Benign words that CONTAIN a slur stem as a substring and must never trip the
// substring scan (the "Scunthorpe problem"). Stored already-normalized. Matched as
// a whole normalized token, so a token equal to one of these is exempt from the
// substring pass entirely (it is still subject to exact-token matching, which none
// of these collide with). Keep this list tight and obvious.
const BENIGN_ALLOWLIST = new Set(
  [
    'scunthorpe', // place name — contains "cunt"
    'shiitake', // mushroom — (doesn't actually contain "shit", but pin it)
    'shitake', // common misspelling of the mushroom — contains "shit"
    'shitzu', // common misspelling of "shih tzu" — contains "shit"
    'retardant', // e.g. fire retardant — contains "retard"
    'niggardly', // archaic "stingy" — contains "niggar" (not "nigger"), pinned for safety
    // Real surnames refused as usernames and display names, where every soft stem
    // is substring-matched. Add a name here when someone reports theirs refused.
    'yamashita', // Japanese surnames ending in "shita" contain "shit"
    'kinoshita',
    'matsushita',
    'takeshita',
    'miyashita',
    'morishita',
    'slutsky', // Slavic surname; contains "slut"
    'slutskaya', // its feminine form
  ].map(normalizeToken)
)

// Spam / promotional patterns. `identityOnly: true` rules apply only to short
// identity fields (username, displayName) where any URL or call-to-action is abuse;
// they are NOT applied to recipe bodies or reviews, which legitimately contain
// links and prose.
const SPAM_PATTERNS = [
  { re: /\bhttps?:\/\/|www\.[a-z0-9-]+\.[a-z]{2,}/i, label: 'url', identityOnly: true },
  { re: /[a-z0-9-]+\.(com|net|org|io|ru|xyz|shop)\b/i, label: 'domain', identityOnly: true },
  { re: /\b(buy|order|shop)\s+now\b/i, label: 'buy-now', identityOnly: false },
  { re: /\b(free|cheap)\s+(viagra|cialis|crypto|bitcoin|followers)\b/i, label: 'spam-offer', identityOnly: false },
]

// Short identity fields get the stricter (identityOnly) spam rules too: a URL or
// bare domain in a username/displayName is never legitimate.
//
// `bio`/`location` (context 'profile') are DELIBERATELY excluded. A bio is prose,
// and a recipe author linking their own blog/socials is legitimate, so blocking
// every URL there would be user-hostile. Bios are still covered by the
// non-identity spam patterns (promotional "buy now" / "free crypto" phrasing) and
// by the OpenAI layer. If bio link-spam becomes a real problem, add 'profile'
// here — that's the single switch that makes bios reject URLs/domains too.
const IDENTITY_CONTEXTS = new Set(['username', 'displayName'])

// Match a single already-normalized token against the slur list, returning the
// matched stem or null. Matching tiers, cheapest first:
//   1. allowlisted benign word  -> never a slur,
//   2. exact normalized token   -> slur (any surface),
//   3. substring contains a stem -> slur, but only if the stem is in
//      SUBSTRING_SLURS (safe everywhere) OR the field is a short identity field
//      (`wide`), where soft/substring-prone stems are also checked.
function matchSlurToken(normalized, wide) {
  if (!normalized || BENIGN_ALLOWLIST.has(normalized)) return null
  if (SLUR_TERMS.has(normalized)) return normalized
  for (const term of SLUR_TERMS) {
    if (normalized.includes(term) && (wide || SUBSTRING_SLURS.has(term))) return term
  }
  return null
}

// Join maximal runs of single-character tokens so letter-spacing ("s h i t",
// "n.i.g.g.e.r", "f*u*c*k") collapses back into one token to scan. A deliberately
// letter-spaced string is itself an adversarial signal, so the joined run is
// scanned with the wide (identity-strength) pass.
function spacedRuns(tokens) {
  const runs = []
  let run = []
  for (const t of tokens) {
    if (t.length === 1) run.push(t)
    else {
      if (run.length > 1) runs.push(run.join(''))
      run = []
    }
  }
  if (run.length > 1) runs.push(run.join(''))
  return runs
}

// Identity fields only: rejoin every run of two or more neighboring fragments
// ("fu.ck", "ab_c-d", "Ab Cd") and check it against the stems. The run must equal
// a stem exactly. A substring check here would refuse ordinary names whose words
// happen to meet across the gap, such as a first name ending in "s" before a
// surname starting with "lut". Prose skips this pass for the same reason.
function splitWordHit(tokens) {
  for (let i = 0; i < tokens.length; i++) {
    let joined = tokens[i]
    for (let j = i + 1; j < tokens.length; j++) {
      joined += tokens[j]
      const normalized = normalizeToken(joined)
      if (SLUR_TERMS.has(normalized)) return normalized
    }
  }
  return null
}

/**
 * Scan `text` for a blocklist hit. Returns the first match as
 * `{ term, kind }` (kind: 'slur' | 'spam'), or null when clean.
 *
 * @param {string} text
 * @param {string} [context]  field context, e.g. 'username' | 'recipe.title' | 'review'
 */
function checkBlocklist(text, context = '') {
  if (!text || typeof text !== 'string') return null
  // Stripping an invisible character can also join two words that were caught
  // apart ("word1<ZWSP>word2" in prose, or a spam phrase losing its word
  // boundary), so scan once more with each one read as a space.
  const hit = scanBlocklist(text, context)
  if (hit || !/\p{Cf}/u.test(text)) return hit
  return scanBlocklist(text.replace(/\p{Cf}/gu, ' '), context)
}

function scanBlocklist(text, context) {
  const isIdentity = IDENTITY_CONTEXTS.has(context)
  // Unicode-fold BEFORE tokenizing (not just inside normalizeToken): tokenize()
  // splits on any non-ASCII-alphanumeric character, so an un-folded homoglyph
  // would fragment the word (e.g. Cyrillic-с "fuсk" -> "fu" + "k") before
  // normalizeToken ever saw it as one token.
  const tokens = tokenize(foldUnicode(text))

  // Per-token pass: exact on every surface, substring per the tier rules above.
  for (const token of tokens) {
    const hit = matchSlurToken(normalizeToken(token), isIdentity)
    if (hit) return { term: hit, kind: 'slur' }
  }

  // Letter-spacing pass: rejoin runs of single-character tokens and re-scan.
  for (const run of spacedRuns(tokens)) {
    const hit = matchSlurToken(normalizeToken(run), true)
    if (hit) return { term: hit, kind: 'slur' }
  }

  if (isIdentity) {
    const hit = splitWordHit(tokens)
    if (hit) return { term: hit, kind: 'slur' }
  }

  const visible = stripInvisible(text)
  for (const { re, label, identityOnly } of SPAM_PATTERNS) {
    if (identityOnly && !isIdentity) continue
    if (re.test(visible)) return { term: label, kind: 'spam' }
  }

  return null
}

module.exports = {
  checkBlocklist,
  normalizeToken,
  foldUnicode,
  SLUR_TERMS,
  SUBSTRING_SLURS,
  BENIGN_ALLOWLIST,
  SPAM_PATTERNS,
}
