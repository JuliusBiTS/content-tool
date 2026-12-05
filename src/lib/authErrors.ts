import { tr } from './i18n'
/** Supabase auth errors in words a user understands. */
export function authMessage(e: { code?: string; message?: string; status?: number }): string {
  const text = (e.message ?? '').toLowerCase()
  if (e.code === 'invalid_credentials' || text.includes('invalid login credentials')) {
    return tr('E-Mail oder Passwort stimmt nicht.', 'Wrong email or password.')
  }
  if (e.code === 'email_not_confirmed' || text.includes('email not confirmed')) {
    return tr('Dieses Konto ist noch nicht freigeschaltet. Bitte beim Betreiber melden.', 'This account is not activated yet. Please contact the owner of this site.')
  }
  if (e.status === 429 || e.code?.includes('rate_limit') || text.includes('rate limit')) {
    return tr('Zu viele Versuche. Bitte kurz warten und noch einmal probieren.', 'Too many attempts. Please wait a moment and try again.')
  }
  if (e.code === 'same_password') {
    return tr('Das neue Passwort muss sich vom alten unterscheiden.', 'The new password must differ from the old one.')
  }
  if (e.code === 'weak_password') return tr('Das neue Passwort ist zu schwach.', 'The new password is too weak.')
  if (text.includes('fetch') || text.includes('network') || text.includes('load failed')) {
    return tr('Keine Verbindung zum Server.', 'Cannot reach the server.')
  }
  return e.message || tr('Das hat nicht geklappt.', 'That did not work.')
}
