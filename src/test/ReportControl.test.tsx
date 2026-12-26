import React from 'react'
import { expect, it, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import ReportControl from 'src/Components/ReportControl/ReportControl'
import ReportAPI from 'src/api/reports'
import toast from 'react-hot-toast'

vi.mock('src/context/AuthContext', () => ({
  useAuth: () => ({ user: { uid: 'u1' } }),
}))
vi.mock('src/api/reports', () => ({
  default: { createReport: vi.fn().mockResolvedValue({ _id: 'rep1' }) },
  ALREADY_REPORTED_CODE: 'ALREADY_REPORTED',
  ALREADY_UNDER_REVIEW_CODE: 'ALREADY_UNDER_REVIEW',
  REPORT_DAILY_LIMIT_CODE: 'REPORT_DAILY_LIMIT',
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

// The server's two report caps (server/routes/reports.js). Each says what
// happened instead of "Could not submit your report. Please try again.", which
// would send the reporter back to a retry that can't work.
const rejectWith = (status: number, data: { code: string; error: string }) =>
  vi.mocked(ReportAPI.createReport).mockRejectedValueOnce({ response: { status, data } })

const submitRecipeReport = () => {
  render(<ReportControl target={{ targetType: 'recipe', recipeId: 'r1' }} />)
  fireEvent.click(screen.getByRole('button', { name: /report this recipe/i }))
  fireEvent.click(screen.getByRole('button', { name: /submit report/i }))
}

it('tells the reporter a crowded target is already being reviewed', async () => {
  rejectWith(409, { code: 'ALREADY_UNDER_REVIEW', error: 'This is already being reviewed.' })
  submitRecipeReport()
  await waitFor(() =>
    expect(toast.success).toHaveBeenLastCalledWith('Thanks. This is already being reviewed.')
  )
  expect(screen.queryByRole('button', { name: /submit report/i })).toBeNull()
})

it("shows the server's message when the daily report cap is hit", async () => {
  const error = 'You can file up to 20 reports a day. Try again tomorrow.'
  rejectWith(429, { code: 'REPORT_DAILY_LIMIT', error })
  submitRecipeReport()
  await waitFor(() => expect(toast.error).toHaveBeenLastCalledWith(error))
  expect(screen.queryByRole('button', { name: /submit report/i })).toBeNull()
})
