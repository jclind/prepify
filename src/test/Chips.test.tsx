import React, { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import Chips from 'src/pages/AddRecipe/fields/Chips'

const Diet = () => {
  const [chosen, setChosen] = useState(['VEGAN', 'Dairy-Free'])
  return (
    <>
      <h2 id='diet'>Diet</h2>
      <Chips
        labelledBy='diet'
        options={[{ value: 'VEGAN', label: 'Vegan' }, { value: 'KOSHER', label: 'Kosher' }]}
        chosen={chosen}
        setChosen={setChosen}
      />
      <output>{chosen.join()}</output>
    </>
  )
}

it('turns options on and off, and lets a retired one be taken off', async () => {
  const user = userEvent.setup()
  render(<Diet />)
  await user.click(screen.getByRole('button', { name: 'Kosher', pressed: false }))
  await user.click(screen.getByRole('button', { name: 'Vegan', pressed: true }))
  // The server refuses a recipe that still has it.
  await user.click(screen.getByRole('button', { name: 'Dairy-Free', pressed: true }))
  expect(screen.getByRole('status')).toHaveTextContent('KOSHER')
  expect(screen.queryByRole('button', { name: 'Dairy-Free' })).toBeNull()
})
