import { pickReauthMethod } from 'src/util/reauthMethod'

describe('pickReauthMethod', () => {
  const both = ['google.com', 'password']
  it('uses Google for a Google-only account', () => {
    expect(pickReauthMethod(['google.com'], null)).toBe('google')
    expect(pickReauthMethod(['google.com'], 'google.com')).toBe('google')
  })
  it('uses the password for a password-only account', () => {
    expect(pickReauthMethod(['password'], 'password')).toBe('password')
    expect(pickReauthMethod(['password'], null)).toBe('password')
  })
  it('follows the sign-in method when both are linked', () => {
    expect(pickReauthMethod(both, 'google.com')).toBe('google')
    expect(pickReauthMethod(both, 'password')).toBe('password')
  })
  it('falls back to the password when both are linked and the sign-in method is unknown', () => {
    expect(pickReauthMethod(both, null)).toBe('password')
    expect(pickReauthMethod(both, 'custom')).toBe('password')
  })
})
