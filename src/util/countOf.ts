/** A count with its noun: 1 is "1 review", 0 and 2 are "0 reviews", "2 reviews". */
export const countOf = (count: number, noun: string): string =>
  `${count} ${noun}${count === 1 ? '' : 's'}`
