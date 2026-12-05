import { describe, expect, it } from 'vitest'
import { accountName, isUsernameAccount, loginToEmail } from './username'

describe('user names instead of e-mail addresses', () => {
  it('turns a user name into the internal address, forgiving case and spaces around it', () => {
    expect(loginToEmail('tom')).toBe('tom@medialog.local')
    expect(loginToEmail('  Tom.B_2 ')).toBe('tom.b_2@medialog.local')
    expect(loginToEmail('x')).toBe('x@medialog.local')
  })

  it('leaves real e-mail addresses alone', () => {
    expect(loginToEmail(' someone@example.org ')).toBe('someone@example.org')
    expect(loginToEmail('tom@medialog.local')).toBe('tom@medialog.local')
  })

  it('rejects what cannot be an account', () => {
    for (const bad of ['', '   ', 'two words', 'tom!', '.tom', 'tom.', 'a..b', 'tom@', '@x.de', 'tom@nodot']) {
      expect(loginToEmail(bad), bad).toBeNull()
    }
  })

  it('shows the user name back, and real addresses in full', () => {
    expect(accountName('tom@medialog.local')).toBe('tom')
    expect(accountName('someone@example.org')).toBe('someone@example.org')
    expect(accountName(undefined)).toBe('')
    expect(isUsernameAccount('someone@medialog.local.example.org')).toBe(false)
  })
})
