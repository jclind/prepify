const { Router } = require('express')
const { verifyToken, requireActive } = require('../middleware/auth')
const { makeUserLimiter } = require('../middleware/writeLimiter')
const { asyncHandler } = require('../util/asyncHandler')
const { computeNutrition } = require('../util/nutrition')
const { MAX_INGREDIENTS, INGREDIENT_MAX_LENGTH } = require('../util/recipeLimits')

const router = Router()

// Its own per-user bucket, keyed by req.uid like the other write limiters. The
// work is done here, from a file, so there's no daily limit to go with it.
const nutritionLimiter = makeUserLimiter({
  message: 'Too many nutrition lookups — wait a minute and try again.',
})

// A recipe's nutrition facts from its ingredient lines. Answers null when too
// few of them are known to be worth showing (util/nutrition.js).
router.post('/details', verifyToken, requireActive, nutritionLimiter, asyncHandler(async (req, res) => {
  const { ingr } = req.body
  if (
    !Array.isArray(ingr) ||
    ingr.length === 0 ||
    !ingr.every(i => typeof i === 'string')
  ) {
    return res
      .status(400)
      .json({ error: 'ingr must be a non-empty array of strings' })
  }
  if (ingr.length > MAX_INGREDIENTS) {
    return res
      .status(400)
      .json({ error: `ingr cannot contain more than ${MAX_INGREDIENTS} items` })
  }
  // The same cap as a saved line, so a hand-made request can't feed the parser
  // a huge string.
  if (ingr.some(i => i.length > INGREDIENT_MAX_LENGTH)) {
    return res
      .status(400)
      .json({ error: `An ingredient cannot exceed ${INGREDIENT_MAX_LENGTH} characters` })
  }

  const { facts, missing } = computeNutrition(ingr)
  // The names worth adding to data/foodCatalog.txt.
  if (missing.length) {
    console.warn('[nutrition/details] no food or weight for', JSON.stringify(missing))
  }
  return res.json(facts)
}))

module.exports = router
