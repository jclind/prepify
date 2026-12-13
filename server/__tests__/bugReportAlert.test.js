/**
 * Bug-report alert email throttle (AC-14).
 *
 * Every accepted bug report used to email the admin, so a script rotating IPs
 * could flood the inbox and spend the Resend daily quota. The alert is now
 * claimed through one Mongo doc, so all server processes share the window.
 *
 * `resend` is mocked with one shared spy, so a second copy of util/email loaded
 * through jest.isolateModules (a stand-in for a second server process) sends
 * through the same spy.
 */

const mockSend = jest.fn()
jest.mock('resend', () => ({ Resend: jest.fn(() => ({ emails: { send: mockSend } })) }))

const request = require('supertest')
const app = require('../app')
const { getDB } = require('../db')
const { flushNotifications } = require('../util/email')

const report = { category: 'bug', description: 'Save does nothing.', url: '/recipes/abc' }

function postReport(body = report) {
  return request(app).post('/api/bug-reports').send(body).expect(201)
}

// Move the shared window's last send far enough back that the next report
// claims a new alert, as if the window had passed.
function expireWindow() {
  return getDB()
    .collection('alertThrottle')
    .updateOne({ _id: 'bugReportFiled' }, { $set: { lastSentAt: new Date(0) } })
}

beforeEach(() => {
  process.env.RESEND_API_KEY = 'test-key'
  delete process.env.EMAIL_ENABLED
  delete process.env.BUG_REPORT_ALERT_THROTTLE_MS
  mockSend.mockReset()
  mockSend.mockResolvedValue({ data: { id: 'email-1' }, error: null })
})

afterEach(async () => {
  await flushNotifications()
  const db = getDB()
  await Promise.all([
    db.collection('bugReports').deleteMany({}),
    db.collection('alertThrottle').deleteMany({}),
  ])
})

describe('bug-report alert throttle', () => {
  it('sends one alert per window, and still saves every report', async () => {
    await postReport()
    await postReport()
    await postReport()
    await flushNotifications()

    expect(mockSend).toHaveBeenCalledTimes(1)
    expect(await getDB().collection('bugReports').countDocuments()).toBe(3)
  })

  it('shares the window across processes, not per module instance', async () => {
    await postReport()
    await flushNotifications()
    expect(mockSend).toHaveBeenCalledTimes(1)

    // A fresh copy of util/email has none of the first copy's in-memory state.
    let otherProcess
    jest.isolateModules(() => {
      otherProcess = require('../util/email')
    })
    await otherProcess.notifyBugReportFiled(getDB(), {
      category: 'bug', description: 'From another process', url: '', reporterLabel: 'anonymous',
    })
    await otherProcess.flushNotifications()

    expect(mockSend).toHaveBeenCalledTimes(1)
  })

  it('sends again after the window, counting the reports it held back', async () => {
    await postReport()
    await postReport()
    await postReport()
    await flushNotifications()
    expect(mockSend).toHaveBeenCalledTimes(1)
    expect(mockSend.mock.calls[0][0].text).not.toMatch(/since the last alert/)

    await expireWindow()
    await postReport({ ...report, description: 'Latest one' })
    await flushNotifications()

    expect(mockSend).toHaveBeenCalledTimes(2)
    const { text } = mockSend.mock.calls[1][0]
    expect(text).toMatch(/3 reports came in since the last alert/)
    expect(text).toMatch(/Latest one/)
  })

  it('BUG_REPORT_ALERT_THROTTLE_MS=0 turns the throttle off', async () => {
    process.env.BUG_REPORT_ALERT_THROTTLE_MS = '0'
    await postReport()
    await postReport()
    await flushNotifications()
    expect(mockSend).toHaveBeenCalledTimes(2)
  })

  it('a zero window skips the shared claim, so racing reports all send', async () => {
    process.env.BUG_REPORT_ALERT_THROTTLE_MS = '0'
    const { notifyBugReportFiled } = require('../util/email')
    const body = { category: 'bug', description: 'x', url: '', reporterLabel: 'anonymous' }
    await Promise.all([1, 2, 3].map(() => notifyBugReportFiled(getDB(), body)))
    expect(mockSend).toHaveBeenCalledTimes(3)
    expect(await getDB().collection('alertThrottle').countDocuments()).toBe(0)
  })

  it('skips the email when the throttle claim fails', async () => {
    const { notifyBugReportFiled } = require('../util/email')
    const brokenDb = { collection: () => ({ updateOne: () => Promise.reject(new Error('db down')) }) }
    const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {})
    try {
      await expect(
        notifyBugReportFiled(brokenDb, { category: 'bug', description: 'x', url: '', reporterLabel: 'anonymous' })
      ).resolves.toBeUndefined()
    } finally {
      errSpy.mockRestore()
    }
    expect(mockSend).not.toHaveBeenCalled()
  })

  it('does not touch the throttle doc when email is off', async () => {
    delete process.env.RESEND_API_KEY
    await postReport()
    await flushNotifications()
    expect(mockSend).not.toHaveBeenCalled()
    expect(await getDB().collection('alertThrottle').countDocuments()).toBe(0)
  })
})
