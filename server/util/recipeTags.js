// The tag values a recipe may carry. A copy of src/recipeData (cuisinesList,
// mealTypesList, dietLabels), which the CommonJS server can't import.
// recipeSchema.test.js fails if the two drift.
const CUISINES = [
  'African', 'American', 'Asian', 'British', 'Caribbean', 'Chinese', 'Cuban',
  'European', 'French', 'German', 'Greek', 'Indian', 'Indonesian', 'Iranian',
  'Irish', 'Italian', 'Japanese', 'Jamaican', 'Korean', 'Lebanese', 'Malaysian',
  'Mediterranean', 'Mexican', 'Middle Eastern', 'Polish', 'Philippine',
  'Puerto Rican', 'Russian', 'Singaporean', 'Scandinavian', 'South American',
  'Spanish', 'Syrian', 'Thai', 'Vietnamese',
]

const MEAL_TYPES = [
  'Breakfast', 'Lunch', 'Dinner', 'Appetizer', 'Dessert', 'Snack', 'Salad',
  'Side Dish', 'Soup or Stew', 'Quick', 'Simple',
]

const DIET_LABELS = [
  'VEGETARIAN', 'GLUTEN_FREE', 'PEANUT_FREE', 'KOSHER', 'VEGAN', 'LOW_SUGAR',
  'High-Fiber', 'High-Protein', 'Low-Carb', 'Low-Fat', 'Low-Sodium',
]

module.exports = { CUISINES, MEAL_TYPES, DIET_LABELS }
