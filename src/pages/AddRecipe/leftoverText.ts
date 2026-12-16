// The text still sitting in the two add boxes, '' when a box is empty.
export type LeftoverText = { ingredient: string; instruction: string }

// What an add box lets the form do at publish: read what's typed, and move it
// into the list (the same as pressing Enter) or clear it.
export type AddBoxHandle = {
  text: string
  add: () => void
  clear: () => void
}
