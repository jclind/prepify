const { recipeIdInQuery } = require('./recipeIdQuery')

// The userRecipeData lists that hold { recipeId } references. A recipe's
// collection membership lives on its savedRecipes entry (collectionIds), so
// pulling that entry also drops it from every collection.
const REFERENCE_LISTS = ['savedRecipes', 'madeRecipes', 'userRecipes']

// Mongo-side teardown of one or more recipes, run inside a transaction
// `session`. Removes the recipe documents, their ratings and reviews, and every
// reference to them in users' saved, made and created lists.
//
// This is the only implementation: DELETE /deleteRecipe passes one recipe and
// POST /deleteAccount passes all of the user's recipes, so the two paths can't
// drift. The work is a fixed three writes however many recipes are passed.
// Storage images are left to the caller, which deletes them after the commit.
//
// Every filter names the recipe ids, so only documents that reference them are
// written. New references are stored as the string id, but older created-list
// entries hold an ObjectId, so each hex id is matched in both forms.
async function teardownRecipeDocs(db, recipes, session) {
  const list = Array.isArray(recipes) ? recipes : [recipes]
  if (list.length === 0) return
  const ids = recipeIdInQuery(list.map((r) => String(r._id)))._id.$in

  await db
    .collection('recipes')
    .deleteMany({ _id: { $in: list.map((r) => r._id) } }, { session })
  await db.collection('ratings').deleteMany({ recipeId: { $in: ids } }, { session })
  await db.collection('userRecipeData').updateMany(
    { $or: REFERENCE_LISTS.map((field) => ({ [`${field}.recipeId`]: { $in: ids } })) },
    {
      $pull: Object.fromEntries(
        REFERENCE_LISTS.map((field) => [field, { recipeId: { $in: ids } }])
      ),
    },
    { session }
  )
}

module.exports = { teardownRecipeDocs }
