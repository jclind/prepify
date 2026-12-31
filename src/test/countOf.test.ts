import { countOf } from 'src/util/countOf'

it.each([
  [0, '0 open reports'],
  [1, '1 open report'],
  [2, '2 open reports'],
])('%i', (count, text) => {
  expect(countOf(count, 'open report')).toBe(text)
})
