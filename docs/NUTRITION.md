# Nutrition facts from USDA data

`server/util/nutrition.js` works out a recipe's nutrition on the server from USDA's SR Legacy foods, which
are public domain. No network call, no key, no quota. The form asks for it through `POST
/api/nutrition/details` when a recipe is saved, and the facts are stored on the recipe.

The create page shows the same facts while a recipe is being written (`src/pages/AddRecipe/useLiveNutrition.ts`).
It waits 2.5 seconds after the last ingredient change, because the route allows 30 lookups a minute per account and
publishing needs one of them. Nothing it shows is saved.

## How a line becomes numbers

1. The ingredient parser splits `2 cans (15 oz) black beans, drained` into an amount, a unit, a size and a
   name.
2. The name is looked up in `server/data/foods.json`. Case, accents, hyphens and plurals don't matter, and
   words like "fresh" or "chopped" are dropped when nothing matches. Words that change the food, like
   "vegan" or "almond", are never dropped. "Dried", "cooked" and "can" pick that form of the food, wherever
   they are in the line.
3. The amount becomes grams, from the food's own weights: one cup, one piece, one can.
4. USDA's numbers per 100 g are added up for the whole recipe.

A line that fails step 2 or 3, or a food with no amount, is left out of the totals. Seasonings and garnishes
with no amount don't count either way. It never falls back to a similar food. The page then
says "based on 11 of 12 ingredients", and search engines aren't sent the calories. A recipe with more lines
missing than known gets no facts at all.

The server logs the names it couldn't place (`[nutrition/details] no food or weight for`), which are the ones
worth adding. They aren't saved on the recipe: saved facts are shown on the page, and a name there would skip
the checks the recipe's own text goes through.

## Adding a food

Edit `server/data/foodCatalog.txt` (the top of the file explains the format), then:

```bash
cd server
node scripts/buildFoodTable.js <FoodData_Central_sr_legacy_food_json_2018-04.json>
```

The JSON comes from https://fdc.nal.usda.gov/download-datasets, under SR Legacy. Look up a food's id at
https://fdc.nal.usda.gov. A test fails if the catalog and the table don't match.

If SR Legacy doesn't have the food, add USDA's record of a plain product's label to
`server/data/brandedFoods.json`, per 100 g, and use its id. Gochujang is there.

Saved recipes keep the facts they were saved with. To bring them up to date, look at the dry run, then apply:

```bash
node scripts/recomputeNutrition.js
node scripts/recomputeNutrition.js --apply
```

## What to expect

- All the salt in a recipe counts, so sodium reads higher than services that assume some stays in the pan.
- Canned beans count the whole can, liquid included, unless the line says they're drained or rinsed. Then
  it's 60% of the label's weight and about half the salt. Foods USDA lists drained, like tuna and corn,
  always count the drained share.
- A can of something the table only has raw or dry, like potatoes, counts as missing. 15 oz of dry lentils is
  five times a can of them.
- A range counts its low end: "1 to 2 tablespoons" is 1.
- Frying oil is left out, since most of it stays in the pot.
- SR Legacy's last release was April 2018, so newer foods like oat milk aren't in it.
