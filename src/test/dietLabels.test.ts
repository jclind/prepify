import dietLabels, { formatDietLabel } from 'src/recipeData/dietLabels'

it('never shows a stored label as it is stored', () => {
  expect(formatDietLabel('GLUTEN_FREE')).toBe('Gluten Free')
  dietLabels.forEach(label => expect(formatDietLabel(label)).not.toMatch(/[_-]/))
})

it('still reads well for a label the list no longer has', () => {
  expect(formatDietLabel('Dairy-Free')).toBe('Dairy Free')
})
