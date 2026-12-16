import React from 'react'
import { expect, it, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import ReportControl from 'src/Components/ReportControl/ReportControl'
import ReportAPI from 'src/api/reports'

vi.mock('src/context/AuthContext', () => ({
  useAuth: () => ({ user: { uid: 'u1' } }),
}))
vi.mock('src/api/reports', () => ({
  default: { createReport: vi.fn().mockResolvedValue({ _id: 'rep1' }) },
  ALREADY_REPORTED_CODE: 'ALREADY_REPORTED',
}))
vi.mock('react-hot-toast', () => ({
  default: { success: vi.fn(), error: vi.fn() },
}))

// The server refuses a report that doesn't name its target.
it.each([
  ['recipe', { targetType: 'recipe' as const, recipeId: 'r1' }],
  ['user', { targetType: 'user' as const, reportedUsername: 'baduser' }],
])('sends the target when reporting a %s', async (kind, target) => {
  render(<ReportControl target={target} />)
  fireEvent.click(
    screen.getByRole('button', { name: new RegExp(`report this ${kind}`, 'i') })
  )
  fireEvent.click(screen.getByRole('button', { name: /submit report/i }))
  await waitFor(() =>
    expect(ReportAPI.createReport).toHaveBeenLastCalledWith(
      expect.objectContaining(target)
    )
  )
})
