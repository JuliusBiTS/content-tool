import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

let handle: (req: Request) => Promise<Response>

const ENV: Record<string, string> = {
  TMDB_TOKEN: 't',
  SUPABASE_URL: 'http://auth.test',
  SUPABASE_ANON_KEY: 'anon',
}

beforeAll(async () => {
  ;(globalThis as Record<string, unknown>).Deno = {
    serve: () => {},
    env: { get: (k: string) => ENV[k] },
  }
  const mod = await import('../../supabase/functions/tmdb-search/index.ts')
  handle = mod.handle
})
afterEach(() => vi.unstubAllGlobals())

/** The auth server accepts exactly the token "user-token". */
function stubNetwork() {
  const calls: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: { headers?: Record<string, string> }) => {
      calls.push(String(url))
      if (String(url).startsWith('http://auth.test')) {
        const ok = init?.headers?.Authorization === 'Bearer user-token'
        return { ok, status: ok ? 200 : 401, json: async () => ({}) }
      }
      return { ok: true, status: 200, json: async () => ({ results: [] }) }
    }),
  )
  return calls
}

const search = (token?: string) =>
  handle(
    new Request('http://fn', {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: JSON.stringify({ mode: 'search', q: 'dune' }),
    }),
  )

describe('tmdb-search: signed-in users only', () => {
  it('rejects calls without a token and with just the public anon key', async () => {
    const calls = stubNetwork()
    expect((await search()).status).toBe(401)
    expect((await search('anon')).status).toBe(401)
    expect(calls.some((u) => u.includes('themoviedb'))).toBe(false)
  })

  it('serves a signed-in user and only verifies the token once', async () => {
    const calls = stubNetwork()
    expect((await search('user-token')).status).toBe(200)
    expect((await search('user-token')).status).toBe(200)
    expect(calls.filter((u) => u.startsWith('http://auth.test'))).toHaveLength(1)
    expect(calls.filter((u) => u.includes('themoviedb'))).toHaveLength(2)
  })

  it('still answers the CORS preflight without a token', async () => {
    stubNetwork()
    expect((await handle(new Request('http://fn', { method: 'OPTIONS' }))).status).toBe(200)
  })
})
