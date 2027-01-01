// Turns typed or pasted text into list rows: one per line, without the bullets
// and list numbers a recipe site or a notes app puts in front.

// "•", "- ", "* ", "☐", "[ ]". A dash or star needs the space after it, except
// a dash right before an amount ("-2 cups"), since no amount is negative.
const BULLET = /^(?:[•·●○◦▪▫■□☐☑✓✔▢‣⁃]\s*|[-–*+]\s+|-(?=[\d½¼¾⅓⅔⅛])|\[[ xX]?\]\s*)/
// "1. ", "2) ", "3: ". The space keeps "1.5 cups" whole.
const LIST_NUMBER = /^\(?\d{1,3}[.):]\s+/
const STEP_WORD = /^step\s+\d{1,3}\s*(?:[.):-]\s*|$)/i

const clean = (line: string, steps: boolean): string => {
  let text = line.replace(/\s+/g, ' ').trim()
  text = text.replace(BULLET, '')
  text = text.replace(steps && STEP_WORD.test(text) ? STEP_WORD : LIST_NUMBER, '')
  return text.trim()
}

export const splitLines = (text: string, { steps = false } = {}): string[] =>
  text
    .split(/\r\n|[\n\r\u2028\u2029]/)
    .map(line => clean(line, steps))
    .filter(Boolean)

// "For the sauce:" on its own line names a section of a pasted list.
export const sectionName = (line: string): string | null =>
  /^[^\d½¼¾⅓⅔⅛].*[^:]:$/.test(line) ? line.slice(0, -1).trim() : null
