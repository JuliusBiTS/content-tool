import { describe, expect, it } from 'vitest'
import { authMessage } from './authErrors'

describe('authMessage', () => {
  it('only blames the password when the password is the problem', () => {
    expect(authMessage({ code: 'invalid_credentials' })).toBe('E-Mail oder Passwort stimmt nicht.')
    expect(authMessage({ message: 'Invalid login credentials' })).toBe('E-Mail oder Passwort stimmt nicht.')
    expect(authMessage({ message: 'TypeError: Failed to fetch' })).toBe('Keine Verbindung zum Server.')
    expect(authMessage({ status: 429, message: 'x' })).toContain('Zu viele Versuche')
  })
  it('explains an account that was created without being confirmed', () => {
    expect(authMessage({ code: 'email_not_confirmed' })).toContain('nicht freigeschaltet')
    expect(authMessage({ message: 'Email not confirmed' })).toContain('nicht freigeschaltet')
  })
  it('keeps unknown messages readable', () => {
    expect(authMessage({ message: 'Something odd' })).toBe('Something odd')
    expect(authMessage({})).toBe('Das hat nicht geklappt.')
  })
})
