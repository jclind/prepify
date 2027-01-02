import { parseMinutes } from 'src/util/parseMinutes'

it.each([
  ['0', 0],
  ['90', 90],
  ['90 min', 90],
  ['1h 30m', 90],
  ['1h30', 90],
  ['1.5h', 90],
  ['1:30', 90],
  ['2 hours', 120],
  ['1 hr 5 minutes', 65],
  ['24h', 1440],
  ['20160', 20160],
])('reads %j as %d minutes', (text, minutes) => {
  expect(parseMinutes(text)).toBe(minutes)
})

it.each(['', ' ', '-5', '1.5', '1e3', 'abc', 'h', 'm', '20161', '1:75', '999h'])(
  'refuses %j',
  text => {
    expect(parseMinutes(text)).toBeNull()
  }
)
