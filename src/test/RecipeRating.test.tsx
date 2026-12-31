import React from 'react'
import { render } from '@testing-library/react'
import RecipeRating from 'src/Components/RecipeRating/RecipeRating'

it('shows the average and how many people rated', () => {
  const { container } = render(<RecipeRating rating={{ rateValue: 4.54, rateCount: 2 }} />)
  expect(container).toHaveTextContent('4.5(2)')
})

it('reads the strings older recipes store', () => {
  const rating = { rateValue: '5', rateCount: '1' } as any
  const { container } = render(<RecipeRating rating={rating} />)
  expect(container).toHaveTextContent('5.0(1)')
})

it.each([[{ rateValue: 0, rateCount: 0 }], [{ rateValue: '0', rateCount: '0' } as any], [null]])(
  'shows nothing without a rating',
  rating => {
    const { container } = render(<RecipeRating rating={rating} />)
    expect(container).toBeEmptyDOMElement()
  }
)
