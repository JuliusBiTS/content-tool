/**
 * Accounts without an e-mail address. Supabase insists on one, so a plain
 * user name is stored as `name@medialog.local` — a reserved domain that never
 * receives anything. Real addresses keep working as before.
 */
export const USERNAME_DOMAIN = 'medialog.local'

const USERNAME = /^[a-z0-9](?:[a-z0-9._-]{0,30}[a-z0-9])?$/

/** What someone typed into the login field → the account's address, or null if unusable. */
export function loginToEmail(login: string): string | null {
  const v = login.trim()
  if (v.includes('@')) return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? v : null
  const name = v.toLowerCase()
  return USERNAME.test(name) && !name.includes('..') ? `${name}@${USERNAME_DOMAIN}` : null
}

export const isUsernameAccount = (email: string | null | undefined): boolean =>
  !!email && email.toLowerCase().endsWith(`@${USERNAME_DOMAIN}`)

/** How an account is shown to its owner: the user name, or the real address. */
export const accountName = (email: string | null | undefined): string =>
  isUsernameAccount(email) ? email!.slice(0, email!.lastIndexOf('@')) : (email ?? '')
