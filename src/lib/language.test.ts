import { beforeEach, describe, expect, it, vi } from 'vitest'

const server = vi.hoisted(() => ({
  user: { id: 'a', created_at: '', user_metadata: {} as Record<string, unknown> },
  offline: false,
  saved: [] as unknown[],
}))

vi.mock('./supabase', () => ({
  hasSupabaseConfig: true,
  supabase: {
    auth: {
      getUser: async () =>
        server.offline ? { data: { user: null }, error: new Error('offline') } : { data: { user: server.user }, error: null },
      updateUser: async ({ data }: { data: Record<string, unknown> }) => {
        if (server.offline) return { error: new Error('offline') }
        server.saved.push(data)
        server.user.user_metadata = { ...server.user.user_metadata, ...data }
        return { error: null }
      },
    },
  },
}))

const store = new Map<string, string>()
const reload = vi.fn()
vi.stubGlobal('window', {
  localStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  },
})
vi.stubGlobal('localStorage', (window as unknown as { localStorage: Storage }).localStorage)
vi.stubGlobal('location', { reload })

const { adoptAccountLanguage, chooseLanguage } = await import('./language')
const { getLang, storeLang } = await import('./i18n')

const OLD = '2026-08-27T10:00:00Z'
const NEW = '2026-12-06T10:00:00Z'
const account = (created_at: string, user_metadata: Record<string, unknown> = {}) =>
  ({ id: 'a', created_at, user_metadata }) as never

beforeEach(() => {
  store.clear()
  storeLang('en') // a fresh browser
  server.user = { id: 'a', created_at: OLD, user_metadata: {} }
  server.offline = false
  server.saved = []
  reload.mockClear()
})

describe('adopting the account language', () => {
  it('an existing German account switches the fresh browser to German and remembers it', async () => {
    await adoptAccountLanguage(account(OLD))
    expect(getLang()).toBe('de')
    expect(server.saved).toEqual([{ lang: 'de' }])
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('a new account stays English without reloading', async () => {
    server.user = { id: 'a', created_at: NEW, user_metadata: {} }
    await adoptAccountLanguage(account(NEW))
    expect(getLang()).toBe('en')
    expect(server.saved).toEqual([{ lang: 'en' }])
    expect(reload).not.toHaveBeenCalled()
  })

  it('a stale session does not overwrite a choice made on another device', async () => {
    server.user.user_metadata = { lang: 'en' } // chosen elsewhere
    await adoptAccountLanguage(account(OLD)) // cached session knows nothing of it
    expect(getLang()).toBe('en')
    expect(server.saved).toEqual([])
  })

  it('records nothing while the server cannot be asked', async () => {
    server.offline = true
    await adoptAccountLanguage(account(OLD))
    expect(getLang()).toBe('de')
    expect(server.saved).toEqual([])
  })

  it('a choice made offline reaches the account later and is not undone', async () => {
    server.offline = true
    server.user.user_metadata = { lang: 'de' }
    await chooseLanguage('en', true)
    expect(getLang()).toBe('en')
    server.offline = false
    await adoptAccountLanguage(account(OLD, { lang: 'de' }))
    expect(getLang()).toBe('en')
    expect(server.saved).toEqual([{ lang: 'en' }])
  })

  it('a choice on the login screen is applied to the account that signs in', async () => {
    await chooseLanguage('de', false)
    server.user.user_metadata = { lang: 'en' }
    await adoptAccountLanguage(account(NEW, { lang: 'en' }))
    expect(getLang()).toBe('de')
    expect(server.saved).toEqual([{ lang: 'de' }])
  })
})
