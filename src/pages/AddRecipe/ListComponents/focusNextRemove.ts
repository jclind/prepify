import React from 'react'

// Removing a row takes the focused button with it, which leaves a keyboard or
// screen reader user at the top of the page. Move to the next row's remove
// button first, or the one before when the last row goes.
//
// A held key would then go on to click that button too, so pair it with
// ignoreHeldKey.
export const focusNextRemove = (button: HTMLButtonElement) => {
  const list = button.closest('.ingredient-list')
  const buttons = [...(list?.querySelectorAll<HTMLButtonElement>('[data-remove-row]') ?? [])]
  const at = buttons.indexOf(button)
  const next = buttons[at + 1] ?? buttons[at - 1]
  next?.focus({ preventScroll: true })
}

export const ignoreHeldKey = (e: React.KeyboardEvent) => {
  if (e.repeat) e.preventDefault()
}
