import React, { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ServingsInput from 'src/pages/AddRecipe/ServingsInput/ServingsInput'

const Wrapper = () => {
  const [servings, setServings] = useState('')
  return <ServingsInput servings={servings} setServings={setServings} />
}

it('takes as many servings as the server does, and no more', async () => {
  render(<Wrapper />)
  const field = screen.getByLabelText('Servings')
  await userEvent.type(field, '120')
  expect(field).toHaveValue(120)
  await userEvent.type(field, '1')
  expect(field).toHaveValue(120)
})
