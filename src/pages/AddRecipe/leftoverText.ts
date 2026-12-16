// The text still sitting in the two add boxes, '' when a box is empty.
export type LeftoverText = { ingredient: string; instruction: string }

// What an add box lets the form do at publish: read what's typed, move it into
// the list (the same as pressing Enter), clear it, or take the user to it.
export type AddBoxHandle = {
  text: string
  // False when the box refuses the text (too long) and keeps it.
  add: () => boolean
  clear: () => void
  focus: () => void
}

// Centered, so the fixed header and the summary bar don't cover the box.
export const goToBox = (input: HTMLInputElement | null) => {
  input?.focus({ preventScroll: true })
  input?.scrollIntoView({ block: 'center' })
}
