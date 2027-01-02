import { readLines, splitLines } from 'src/pages/AddRecipe/lists/splitLines'

describe('splitLines', () => {
  it.each([
    ['1. 2 cups rice', '2 cups rice'],
    ['2) 3 eggs', '3 eggs'],
    ['(3) 1 onion', '1 onion'],
    ['- 1/2 cup oil', '1/2 cup oil'],
    ['-2 cups flour', '2 cups flour'],
    ['• 1 lb beef', '1 lb beef'],
    ['•1 lb beef', '1 lb beef'],
    ['☐ 4 limes', '4 limes'],
    ['[ ] 4 limes', '4 limes'],
    ['\t2\tcups\u00a0rice ', '2 cups rice'],
  ])('takes the marker off %j', (line, expected) => {
    expect(splitLines(line)).toEqual([expected])
  })

  // Each of these starts like a marker and isn't one.
  it.each([
    '1.5 cups milk',
    '½ cup sugar',
    '2 cups rice',
    '1/2 cup oil',
    '100% cocoa, 2 tbsp',
    'step-cut fries, 1 bag',
    '7-Up, 1 can',
  ])('leaves %j alone', line => {
    expect(splitLines(line)).toEqual([line])
  })

  it('splits every kind of line break and drops blank lines', () => {
    expect(splitLines('a\r\nb\rc\n\n   \nd\u2028e')).toEqual(['a', 'b', 'c', 'd', 'e'])
    expect(splitLines(' \n ')).toEqual([])
  })

  it('drops "Step 1" from steps only', () => {
    expect(splitLines('Step 1: Boil\nSTEP 2\nStep 3 - Drain', { steps: true })).toEqual([
      'Boil',
      'Drain',
    ])
    expect(splitLines('Step 1: Boil')).toEqual(['Step 1: Boil'])
  })
})

describe('readLines', () => {
  it('reads a line that ends in a colon as a section, in a list', () => {
    const labels = (lines: string[]) => readLines(lines).map(l => l.label)
    expect(labels(['For the sauce:', '2 cups rice:', '1 egg', ':'])).toEqual(['For the sauce', null, null, null])
    expect(labels(['For the sauce:'])).toEqual([null])
    expect(labels([`${'Stir it '.repeat(9)}until:`, 'Done'])).toEqual([null, null])
  })
})
