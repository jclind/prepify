# Nutrition facts from USDA data

`server/util/nutrition.js` works out a recipe's nutrition on the server from USDA's SR Legacy foods, which
are public domain. No network call, no key, no quota. **The site doesn't use it yet**: `POST
/api/nutrition/details` still asks Edamam.

## How a line becomes numbers

1. The ingredient parser splits `2 cans (15 oz) black beans, drained` into an amount, a unit, a size and a
   name.
2. The name is looked up in `server/data/foods.json`. Case, accents, hyphens and plurals don't matter, and
   words like "fresh" or "chopped" are dropped when nothing matches. Words that change the food, like
   "vegan" or "almond", are never dropped. "Dried", "cooked" and "can" pick that form of the food, wherever
   they are in the line.
3. The amount becomes grams, from the food's own weights: one cup, one piece, one can.
4. USDA's numbers per 100 g are added up for the whole recipe.

A line that fails step 2 or 3 is left out of the totals and named in `missing`. It never falls back to a
similar food. A recipe with more than half its lines missing gets no facts at all.

## Adding a food

Edit `server/data/foodCatalog.txt` (the top of the file explains the format), then:

```bash
cd server
node scripts/buildFoodTable.js <FoodData_Central_sr_legacy_food_json_2018-04.json>
```

The JSON comes from https://fdc.nal.usda.gov/download-datasets, under SR Legacy. Look up a food's id at
https://fdc.nal.usda.gov. A test fails if the catalog and the table don't match.

## What to expect

- All the salt in a recipe counts, so sodium reads higher than services that assume some stays in the pan.
- Canned beans count the whole can, liquid included, since most lines give the size on the label. Draining
  them takes out salt but few calories.
- SR Legacy's last release was April 2018, so newer foods like oat milk aren't in it.
