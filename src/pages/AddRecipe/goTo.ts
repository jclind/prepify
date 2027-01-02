// Takes the author to a field. The page only scrolls when the field is out of
// view, and $scroll-room in AddRecipe.scss keeps it clear of the bars.
export const goTo = (field: HTMLElement | null | undefined) => {
  // Focus first: it would cut a smooth scroll short.
  field?.focus({ preventScroll: true })
  // The file box is invisible, so show the frame around it.
  ;(field?.closest('.cr-photo') ?? field)?.scrollIntoView({ block: 'nearest' })
}
