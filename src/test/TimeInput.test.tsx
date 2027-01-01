import userEvent from '@testing-library/user-event'
import React from 'react'
import { vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import TimeInput from 'src/pages/AddRecipe/TimeInput/TimeInput'

const change = (input: HTMLInputElement, value: string) =>
  fireEvent.change(input, { target: { value } })

// Regression: on edit / draft-resume the parent passes a { hours, minutes } object.
// The old effect did `Number(val)` (NaN for an object) and blanked both fields —
// it should hydrate them from the object members instead.
describe('TimeInput hydration', () => {
  const renderWith = (val: { hours: number; minutes: number } | null) => {
    render(<TimeInput label='Prep' val={val} setVal={vi.fn()} />)
    const [hours, minutes] = screen.getAllByPlaceholderText('0') as HTMLInputElement[]
    return { hours, minutes }
  }

  it('populates both fields from a full { hours, minutes } value', () => {
    const { hours, minutes } = renderWith({ hours: 1, minutes: 30 })
    expect(hours.value).toBe('1')
    expect(minutes.value).toBe('30')
  })

  // D9 (CR-28): 0 minutes is a real time, distinct from no time.
  it('shows a zero time as 0 minutes, not as empty', () => {
    const { hours, minutes } = renderWith({ hours: 0, minutes: 0 })
    expect(minutes.value).toBe('0')
    expect(hours.value).toBe('')
  })
})

// Regression: clearing BOTH fields (on edit) must push null up so the parent
// drops the old time. Previously the writeback effect only fired for a truthy
// value (`if (minutes || hours)`), so emptying both left the parent holding the
// stale pre-clear time and the "prep time required" guard kept passing.
describe('TimeInput clear-both-fields', () => {
  it('emits null once the user empties both fields', () => {
    const setVal = vi.fn()
    render(<TimeInput label='Prep' val={{ hours: 2, minutes: 15 }} setVal={setVal} />)
    const [hours, minutes] = screen.getAllByPlaceholderText('0') as HTMLInputElement[]
    // Sanity: hydrated from the object.
    expect(hours.value).toBe('2')
    expect(minutes.value).toBe('15')

    change(hours, '')
    change(minutes, '')

    expect(hours.value).toBe('')
    expect(minutes.value).toBe('')
    // The final emission is an explicit null (not the stale {2,15}).
    expect(setVal.mock.calls.at(-1)![0]).toBeNull()
  })

  it('does not emit null on the initial pre-hydration render (no clobber)', () => {
    const setVal = vi.fn()
    // Fields start empty while the parent already holds a value; the hydration
    // pass must not be mistaken for a user clear.
    render(<TimeInput label='Prep' val={{ hours: 1, minutes: 30 }} setVal={setVal} />)
    expect(setVal).not.toHaveBeenCalledWith(null)
  })
})

it('asks for hours or minutes, not both', async () => {
  render(<TimeInput label='Prep' required val={null} setVal={vi.fn()} />)
  const hours = screen.getByLabelText('Prep hours')
  const minutes = screen.getByLabelText('Prep minutes')
  expect(hours).toBeRequired()
  expect(minutes).toBeRequired()
  await userEvent.type(minutes, '15')
  expect(hours).not.toBeRequired()
})

it('takes 90 minutes as typed', async () => {
  const setVal = vi.fn()
  render(<TimeInput label='Prep' val={null} setVal={setVal} />)
  await userEvent.type(screen.getByLabelText('Prep minutes'), '90')
  expect(setVal).toHaveBeenLastCalledWith({ hours: 0, minutes: 90 })
})
