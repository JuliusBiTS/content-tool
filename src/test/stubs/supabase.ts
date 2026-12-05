/** Fake `jsr:@supabase/supabase-js` for testing the edge function. */
export const fake = {
  subs: [] as Record<string, unknown>[],
  items: [] as Record<string, unknown>[],
  deleted: [] as unknown[],
  /** accounts by id; unknown ids count as old (German) accounts */
  users: {} as Record<string, { user_metadata?: { lang?: string }; created_at?: string }>,
  updates: [] as { payload: Record<string, unknown>; filters: unknown[] }[],
  reset() {
    this.subs = []
    this.items = []
    this.deleted = []
    this.users = {}
    this.updates = []
  },
}

export function createClient() {
  return {
    auth: {
      admin: {
        getUserById: async (id: string) => ({
          data: { user: fake.users[id] ?? { created_at: '2026-08-01T00:00:00Z' } },
          error: null,
        }),
      },
    },
    from(table: string) {
      let op: 'select' | 'delete' | 'update' = 'select'
      let payload: Record<string, unknown> = {}
      const filters: unknown[][] = []
      let window: [number, number] = [0, 999] // the API's default row cap
      const b: Record<string, unknown> = {
        select: () => b,
        is: () => b,
        order: () => b,
        range: (a: number, z: number) => ((window = [a, z]), b),
        in: (c: string, v: unknown) => (filters.push(['in', c, v]), b),
        eq: (c: string, v: unknown) => (filters.push(['eq', c, v]), b),
        delete: () => ((op = 'delete'), b),
        update: (p: Record<string, unknown>) => ((op = 'update'), (payload = p), b),
        then: (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) =>
          Promise.resolve(run()).then(res, rej),
      }
      function run() {
        if (op === 'select') {
          const all = table === 'push_subscriptions' ? fake.subs : fake.items
          return { data: all.slice(window[0], window[1] + 1), error: null }
        }
        if (op === 'delete') fake.deleted.push(filters[0]?.[2])
        if (op === 'update') fake.updates.push({ payload, filters })
        return { data: null, error: null }
      }
      return b
    },
  }
}
