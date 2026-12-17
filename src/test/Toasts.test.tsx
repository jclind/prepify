import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import toast from 'react-hot-toast'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Toasts from 'src/Components/Toasts/Toasts'

const { isMobile } = vi.hoisted(() => ({ isMobile: vi.fn(() => false) }))
vi.mock('src/Components/Navbar/menu/useIsMobile', () => ({ useIsMobile: isMobile }))

describe('Toasts', () => {
  afterEach(() => act(() => toast.remove()))

  it('marks success, error, and plain toasts differently', async () => {
    render(<Toasts />)
    act(() => {
      toast.success('Recipe published.')
      toast.error('Could not save the recipe.')
      toast('Please login to save recipes.')
    })
    const block = async (text: string) => (await screen.findByText(text)).closest('.toast')
    expect(await block('Recipe published.')).toHaveClass('toast--success')
    expect(await block('Could not save the recipe.')).toHaveClass('toast--error')
    expect(await block('Please login to save recipes.')).toHaveClass('toast--blank')
  })

  it('shows a custom icon in place of the usual one', async () => {
    render(<Toasts />)
    act(() => void toast.success('Achievement unlocked', { icon: <b>medal</b> }))
    const bar = (await screen.findByText('Achievement unlocked')).closest('.toast')!
    expect(bar.querySelector('b')).toHaveTextContent('medal')
    expect(bar.querySelector('.toast__icon svg')).toBeNull()
  })

  it('closes only the toast whose X is clicked', async () => {
    render(<Toasts />)
    act(() => {
      toast.success('Draft saved.')
      toast.error('Could not save the recipe.')
    })
    const bar = (await screen.findByText('Draft saved.')).closest<HTMLElement>('.toast')!
    fireEvent.click(within(bar).getByRole('button', { name: 'Dismiss' }))
    // The library removes it a second later, once the exit animation is done.
    await waitFor(() => expect(screen.queryByText('Draft saved.')).toBeNull(), {
      timeout: 3000,
    })
    expect(screen.getByText('Could not save the recipe.')).toBeInTheDocument()
  })

  it.each([
    [false, 'top'],
    [true, 'bottom'],
  ])('phone: %s puts toasts at the %s', async (phone, edge) => {
    isMobile.mockReturnValue(phone)
    render(<Toasts />)
    act(() => void toast('Draft saved.'))
    const slot = (await screen.findByText('Draft saved.')).closest('.toast')!
      .parentElement!
    await waitFor(() => expect(slot.style.getPropertyValue(edge)).toBe('0px'))
  })
})
