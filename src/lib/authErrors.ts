/** Supabase auth errors in words a user understands. */
export function authMessage(e: { code?: string; message?: string; status?: number }): string {
  const text = (e.message ?? '').toLowerCase()
  if (e.code === 'invalid_credentials' || text.includes('invalid login credentials')) {
    return 'E-Mail oder Passwort stimmt nicht.'
  }
  if (e.status === 429 || e.code?.includes('rate_limit') || text.includes('rate limit')) {
    return 'Zu viele Versuche. Bitte kurz warten und noch einmal probieren.'
  }
  if (e.code === 'same_password') return 'Das neue Passwort muss sich vom alten unterscheiden.'
  if (e.code === 'weak_password') return 'Das neue Passwort ist zu schwach.'
  if (text.includes('fetch') || text.includes('network') || text.includes('load failed')) {
    return 'Keine Verbindung zum Server.'
  }
  return e.message || 'Das hat nicht geklappt.'
}
