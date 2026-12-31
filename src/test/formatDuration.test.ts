import { formatDuration } from 'src/util/formatDuration'

it.each([
  [0, '0 min'],
  [45, '45 min'],
  [60, '1h'],
  [65, '1h 5m'],
  [120, '2h'],
])('%i minutes is %s', (minutes, text) => {
  expect(formatDuration(minutes)).toBe(text)
})
