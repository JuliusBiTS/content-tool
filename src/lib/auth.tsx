import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type { Session } from '@supabase/supabase-js'
import { hasSupabaseConfig, supabase } from './supabase'
import { getMeta, setMeta } from './db'
import { authMessage } from './authErrors'
import { adoptAccountLanguage } from './language'
import { disablePush } from './push'
import { queueSync, resetSyncCache, switchAccount } from './sync'
import { tr } from './i18n'

const LOCAL_USER_KEY = 'auth:localUserId'

interface AuthValue {
  ready: boolean
  session: Session | null
  userId: string | null
  /** true when running without a Supabase backend (local-only mode) */
  localOnly: boolean
  /** true after arriving via a password-recovery email link */
  passwordRecovery: boolean
  signIn: (email: string, password: string) => Promise<void>
  /** signed in: replace the password after confirming the current one */
  changePassword: (current: string, next: string) => Promise<void>
  signOut: () => Promise<void>
  sendPasswordReset: (email: string) => Promise<void>
  updatePassword: (newPassword: string) => Promise<void>
}

const Ctx = createContext<AuthValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false)
  const [session, setSession] = useState<Session | null>(null)
  const [localUserId, setLocalUserId] = useState<string | null>(null)
  const [passwordRecovery, setPasswordRecovery] = useState(
    () => typeof window !== 'undefined' && window.location.hash.includes('type=recovery'),
  )

  useEffect(() => {
    if (!hasSupabaseConfig) {
      void (async () => {
        let id = await getMeta(LOCAL_USER_KEY)
        if (!id) {
          id = crypto.randomUUID()
          await setMeta(LOCAL_USER_KEY, id)
        }
        await switchAccount(`local:${id}`)
        setLocalUserId(id)
        setReady(true)
      })()
      return
    }

    supabase.auth.getSession().then(async ({ data }) => {
      if (data.session) await switchAccount(data.session.user.id)
      setSession(data.session)
      setReady(true)
      if (data.session) {
        queueSync(200)
        void adoptAccountLanguage(data.session.user)
      }
    })
    const { data: sub } = supabase.auth.onAuthStateChange(async (event, s) => {
      if (event === 'PASSWORD_RECOVERY') setPasswordRecovery(true)
      if (s) await switchAccount(s.user.id)
      setSession(s)
      if (s) queueSync(200)
      // deferred: auth calls must not run inside the auth callback itself
      if (s && (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED')) {
        setTimeout(() => void adoptAccountLanguage(s.user), 0)
      }
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  const value = useMemo<AuthValue>(
    () => ({
      ready,
      session,
      localOnly: !hasSupabaseConfig,
      passwordRecovery,
      userId: hasSupabaseConfig ? (session?.user.id ?? null) : localUserId,
      async signIn(email, password) {
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw new Error(authMessage(error))
      },
      async changePassword(current, next) {
        const email = session?.user.email
        if (!email) throw new Error(tr('Nicht angemeldet.', 'Not signed in.'))
        const check = await supabase.auth.signInWithPassword({ email, password: current })
        if (check.error) {
          throw new Error(
            check.error.code === 'invalid_credentials'
              ? tr('Das aktuelle Passwort stimmt nicht.', 'The current password is wrong.')
              : authMessage(check.error),
          )
        }
        const { error } = await supabase.auth.updateUser({ password: next })
        if (error) throw new Error(authMessage(error))
        // anyone else who knew the old password is logged out
        await supabase.auth.signOut({ scope: 'others' })
      },
      async signOut() {
        // while still signed in: this device stops getting this account's pushes
        await Promise.race([
          disablePush().catch(() => {}),
          new Promise((r) => setTimeout(r, 3000)),
        ])
        // 'local': logging out here keeps the other devices signed in
        await supabase.auth.signOut({ scope: 'local' })
        // offline with an expired token the session survives — then keep the cache
        const { data } = await supabase.auth.getSession()
        if (data.session) {
          throw new Error(
            tr('Abmelden hat nicht geklappt. Bitte mit Internetverbindung erneut versuchen.', 'Signing out failed. Please try again with an internet connection.'),
          )
        }
        await resetSyncCache()
        await setMeta('account:owner', '')
        location.reload()
      },
      async sendPasswordReset(email) {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/reset`,
        })
        if (error) throw error
      },
      async updatePassword(newPassword) {
        const { error } = await supabase.auth.updateUser({ password: newPassword })
        if (error) throw error
        setPasswordRecovery(false)
      },
    }),
    [ready, session, localUserId, passwordRecovery],
  )

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth(): AuthValue {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAuth must be used within AuthProvider')
  return v
}
