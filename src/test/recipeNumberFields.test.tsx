import React, { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ServingsField from 'src/pages/AddRecipe/fields/ServingsField'
import TimeField from 'src/pages/AddRecipe/fields/TimeField'
import { TimeVal } from 'src/pages/AddRecipe/recipeFormValidation'

const Servings = () => {
  const [servings, setServings] = useState('8')
  return <ServingsField servings={servings} setServings={setServings} />
}

let time: TimeVal = null
let unreadable = false
const Time = ({ start = null }: { start?: TimeVal }) => {
  const [value, setValue] = useState<TimeVal>(start)
  time = value
  return (
    <TimeField label='Prep' value={value} setValue={setValue} setUnreadable={v => (unreadable = v)} />
  )
}

describe('ServingsField', () => {
  // Keeping only the digits would turn these into 15, 46 and 13.
  it.each(['1.5', '4-6', '1e3', '-2', '0', '1001', 'many'])('refuses %j', async text => {
    const user = userEvent.setup()
    render(<Servings />)
    const box = screen.getByLabelText('Servings')
    await user.tripleClick(box)
    await user.paste(text)
    expect(box).toHaveValue('8')
  })

  it('takes up to 1,000', async () => {
    const user = userEvent.setup()
    render(<Servings />)
    const box = screen.getByLabelText('Servings')
    await user.tripleClick(box)
    await user.paste('1000')
    expect(box).toHaveValue('1000')
  })
})

describe('TimeField', () => {
  const box = () => screen.getByLabelText('Prep time in minutes')

  it('reads minutes, and shows an hour or more as hours once it is left', async () => {
    const user = userEvent.setup()
    render(<Time />)
    await user.type(box(), '90')
    expect(box()).toHaveValue('90')
    await user.tab()
    expect(box()).toHaveValue('1h 30m')
    expect(time).toEqual({ hours: 1, minutes: 30 })
  })

  it('typing over a time reached with Tab replaces it', async () => {
    const user = userEvent.setup()
    render(<Time start={{ hours: 1, minutes: 30 }} />)
    await user.tab()
    await user.keyboard('45')
    await user.tab()
    expect(box()).toHaveValue('45')
    expect(time).toEqual({ hours: 0, minutes: 45 })
  })

  it('keeps text it cannot read, says so, and clears up once it is fixed', async () => {
    const user = userEvent.setup()
    render(<Time />)
    await user.type(box(), '1.5')
    await user.tab()
    expect(box()).toHaveValue('1.5')
    expect(box()).toBeInvalid()
    expect(unreadable).toBe(true)
    expect(time).toBeNull()
    await user.clear(box())
    await user.type(box(), '0')
    await user.tab()
    expect(unreadable).toBe(false)
    // Zero is an answer, not an empty box.
    expect(box()).toHaveValue('0')
    expect(time).toEqual({ hours: 0, minutes: 0 })
  })

  it('shows a saved time', () => {
    render(<Time start={{ hours: 24, minutes: 0 }} />)
    expect(box()).toHaveValue('24h')
  })
})
