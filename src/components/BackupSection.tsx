import { useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useToast } from './Toast'
import { useAuth } from '../lib/auth'
import { applyRestore, BACKUP_REMIND_DAYS, lastBackupAt, parseBackup, planRestore } from '../lib/backup'
import { exportCsv, exportJson } from '../lib/export'
import { locale, tr } from '../lib/i18n'
import { runSync } from '../lib/sync'
import { accountName } from '../lib/username'

export function BackupSection() {
  const { userId, session } = useAuth()
  const toast = useToast()
  const fileRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const last = useLiveQuery(async () => (userId ? ((await lastBackupAt(userId)) ?? null) : null), [userId])

  const due = last === null || (!!last && Date.now() - Date.parse(last) > BACKUP_REMIND_DAYS * 864e5)

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || !userId) return
    setBusy(true)
    try {
      const backup = parseBackup(await file.text())
      await runSync() // compare against everything the account already has
      const plan = await planRestore(backup, userId)
      if (!plan.items.length && !plan.lists.length) {
        toast.show(tr('Nichts wiederherzustellen: alles ist schon da.', 'Nothing to restore: everything is already there.'))
        return
      }
      const titles = (n: number) => tr(`${n} Titel`, n === 1 ? '1 title' : `${n} titles`)
      const lists = (n: number) => tr(n === 1 ? '1 Liste' : `${n} Listen`, n === 1 ? '1 list' : `${n} lists`)
      const sure = confirm(
        tr(
          `Wiederherstellen: ${titles(plan.items.length)} und ${lists(plan.lists.length)}. Schon vorhanden und unverändert: ${titles(plan.kept)}. Fortfahren?`,
          `Restore ${titles(plan.items.length)} and ${lists(plan.lists.length)}? Already there and left unchanged: ${titles(plan.kept)}.`,
        ),
      )
      if (!sure) return
      await applyRestore(plan, accountName(session?.user.email))
      toast.show(tr(`Wiederhergestellt: ${titles(plan.items.length)}`, `Restored: ${titles(plan.items.length)}`))
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tr('Wiederherstellen fehlgeschlagen', 'Restore failed'))
    } finally {
      setBusy(false)
    }
  }

  const button = 'w-full rounded-lg border border-border py-2.5 text-sm disabled:opacity-50'

  return (
    <section className="mt-4 rounded-card border border-border bg-surface p-4">
      <h2 className="text-sm font-medium">{tr('Sicherung', 'Backup')}</h2>
      <p className={'mt-0.5 text-xs ' + (due ? 'text-danger' : 'text-muted')}>
        {last
          ? tr(`Zuletzt gesichert am ${new Date(last).toLocaleDateString(locale())}`, `Last backup on ${new Date(last).toLocaleDateString(locale())}`)
          : tr('Noch nie auf diesem Gerät gesichert', 'Never backed up on this device')}
        {due ? ` · ${tr('Jetzt wäre ein guter Zeitpunkt', 'now would be a good time')}` : ''}
      </p>
      <div className="mt-3 space-y-2">
        <button onClick={() => userId && void exportJson(userId)} className="w-full rounded-lg bg-accent py-2.5 text-sm font-semibold text-white">
          {tr('Sicherung herunterladen', 'Download backup')}
        </button>
        <button onClick={() => fileRef.current?.click()} disabled={busy} className={button}>
          {busy ? tr('Prüfe…', 'Checking…') : tr('Aus Sicherung wiederherstellen', 'Restore from a backup')}
        </button>
        <button onClick={() => void exportCsv()} className={button}>
          {tr('Als Tabelle exportieren (CSV)', 'Export as spreadsheet (CSV)')}
        </button>
      </div>
      <input ref={fileRef} type="file" accept=".json,application/json" onChange={onFile} className="hidden" />
    </section>
  )
}
