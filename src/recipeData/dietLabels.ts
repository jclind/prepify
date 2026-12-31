const dietLabels: string[] = [
  'VEGETARIAN',
  'GLUTEN_FREE',
  'PEANUT_FREE',
  'KOSHER',
  'VEGAN',
  'LOW_SUGAR',
  'High-Fiber',
  'High-Protein',
  'Low-Carb',
  'Low-Fat',
  'Low-Sodium',
]
const dietLabelsOptions: { label: string; value: string }[] = [
  { value: 'VEGETARIAN', label: 'Vegetarian' },
  { value: 'GLUTEN_FREE', label: 'Gluten Free' },
  { value: 'PEANUT_FREE', label: 'Peanut Free' },
  { value: 'KOSHER', label: 'Kosher' },
  { value: 'VEGAN', label: 'Vegan' },
  { value: 'LOW_SUGAR', label: 'Low Sugar' },
  { value: 'High-Fiber', label: 'High Fiber' },
  { value: 'High-Protein', label: 'High Protein' },
  { value: 'Low-Carb', label: 'Low Carb' },
  { value: 'Low-Fat', label: 'Low Fat' },
  { value: 'Low-Sodium', label: 'Low Sodium' },
]

/** What people read for a stored diet label: "GLUTEN_FREE" is "Gluten Free". */
const formatDietLabel = (value: string): string =>
  dietLabelsOptions.find(o => o.value === value)?.label ??
  value.replace(/[-_]/g, ' ')

export { dietLabelsOptions, formatDietLabel }
export default dietLabels
