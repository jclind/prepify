import React from 'react'
import { expect, it, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import StarRating from 'src/Components/StarRating/StarRating'

// The review tests mock this widget, so its keyboard support is checked here.
it.each([
  ['ArrowRight', 4],
  ['ArrowLeft', 2],
  ['Home', 1],
  ['End', 5],
])('%s picks star %i and moves focus to it', (key, star) => {
  const onChange = vi.fn()
  render(<StarRating interactive rating={3} onChange={onChange} />)
  const radios = screen.getAllByRole('radio')
  fireEvent.keyDown(radios[2], { key })
  expect(onChange).toHaveBeenCalledWith(star)
  expect(radios[star - 1]).toHaveFocus()
})
