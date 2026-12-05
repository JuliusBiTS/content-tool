# CLAUDE.md

MediaLog — mobil-first, "cinematic" PWA zum Tracken von Serien / Filmen / Anime / Manga / Büchern. See `README.md` for architecture.

## Commands

```bash
npm run dev      # dev server on :5173
npm run build    # tsc -b && vite build  (run before committing)
npm run lint     # oxlint
npm run test     # vitest run
npm run icons    # regenerate PWA icons
```

## Conventions

- **TypeScript is strict** + `verbatimModuleSyntax`: use `import type` for type-only imports.
- **Write path goes through `src/lib/repo.ts`** — never write Dexie directly from components. `repo` writes cache + outbox + event log together.
- **Reads use `useLiveQuery` hooks** (`src/hooks/useData.ts`, `useShow.ts`, `useAiring.ts`).
- Every progress/status/rating/rewatch mutation also appends a row to `events` (append-only; stats + sync depend on it).
- Positions are stored **absolute** (`current_position` = episodes / minutes / pages / chapters). Season↔episode math in `src/lib/progress.ts`.
- Media kinds: `series | movie | anime | manga | book`. Labels/emoji in `src/lib/kinds.ts`.
- UI is bilingual (English default for new accounts, German for accounts from before 2026-12-01). Write every user-facing text as `tr('Deutsch', 'English')` (`src/lib/i18n.ts`); `i18n.test.ts` fails otherwise. Dates use `locale()`. Switching stores the choice in `user_metadata.lang` and reloads (`src/lib/language.ts`); the cut-off date is mirrored in `notify-airing`, and `tmdb-search` takes `lang`.
- TMDB texts are stored on items in one language (`metadata.lang`, missing = German); `src/lib/relocalize.ts` brings the library over after a switch. Call the proxy only via `callTmdb` in `src/lib/tmdb.ts` (it adds `lang`; a test enforces this). `shows` caches carry `lang` too.
- Dark theme only. Design tokens + cinema layer (grain, stage, ken-burns) in `src/index.css`.
- Icons come from `src/components/Icon.tsx` — no emoji or symbol characters in the UI (tested). Links to a title that carry a poster use `ItemLink` (poster flies via `src/lib/morph.ts`; React Router's `viewTransition` does nothing with `BrowserRouter`). Finishing something is announced by `repo` → `<Finale />`. Trailer/cast/scenes: `src/lib/extras.ts` (`mode: 'extras'`, cached in Dexie `extras`).
- **Keep it fast:** no `backdrop-filter` over moving pictures or scrolling content, no animated blur, no original-size artwork, animate only `transform`/`opacity`. `content-visibility` made library scrolling worse — long grids use `useProgressive` instead. Measure on a production build before claiming anything.
- Per-item accent colour is sampled from the poster (`src/lib/palette.ts`) → CSS var `--scene-accent`.

## Caches (Dexie, never synced)

- `shows` — per-show TMDB data (status, next air, backdrop, logo, season sizes, episodes). `src/lib/shows.ts`; pure rules (freshness, which seasons to refetch, item patching, reactivation) in `src/lib/showLogic.ts` (unit-tested).
- `releases` — anime (AniList airing schedule, one batched call) and manga (MangaDex chapters, matched via the AniList id). `src/lib/releases.ts`; pure rules in `src/lib/releaseLogic.ts`. Calendar rows come from `calendarWindow()` in `airing.ts` (TMDB + releases merged).
- `palettes` — poster URL → dominant hex.

## Keeping data current

- `src/lib/refresh.ts` `refreshAll()` = data sync + air-date refresh. Auto-triggered by `useAutoRefresh` (start, foreground, online, 30 min, followed-set change); `{force:true}` from the buttons.
- Airing shows (TMDB, AniList, MangaDex) are re-checked automatically once a day, ended ones every 14 days (probe only); the manual buttons force it. Refetch is incremental per season.
- The calendar (`airingWindow`) reads the cache only — never fetch from render paths.
- Background jobs must patch via `repo.patchItemFresh` (re-reads the row) so they can't revert a user action.
- Live hooks must key on something that changes on refresh (`fetchedAt`), not row counts.

## Backend

- Supabase migrations in `supabase/migrations/`. Every table: `user_id` + RLS `auth.uid() = user_id`.
- Several users, accounts created by the operator (no sign-up UI, no e-mail needed; a bare user name maps to `name@medialog.local`, see `src/lib/username.ts`). Anything written by one user must never affect another: RLS plus "own item only" for `events`/`episode_notes` (migration 6); `notify-airing` validates ids and isolates bad rows; `tmdb-search` requires a signed-in user (so TMDB search does not work in `dev:localOnly`). After schema changes run `supabase/admin/isolation-check.sql` and add new tables to it. Logout flushes the outbox, warns about unsent changes and unsubscribes push; account switches wipe the cache (`switchAccount`).
- Shared lists (migration 7) are the only cross-account data: `list_entries` are snapshots, access via `can_use_list()`, joining only via `join_list(code)`. Client: `listRepo.ts` (writes), `listSync.ts` (whole-snapshot pull; copes with an unmigrated database), `listOrder.ts`. Treat entry fields as untrusted (`safePoster`). Backup/restore: `backup.ts` — restore only adds what is missing, with fresh `updated_at`/`created_at`.
- TMDB proxied through the `tmdb-search` edge function (modes: search / detail / show / season / providers / recommendations / trending). Token is a Supabase secret.
- `notify-airing` edge function = cron target (daily is enough) for web push: TMDB series, AniList anime, MangaDex manga. Per-user cursor in `push_subscriptions.last_notified_at` (notify "since last run", no duplicates); quiet 22–07 Europe/Berlin. Fully covered by `src/test/notifyAiring.test.ts` using fakes in `src/test/stubs` (vitest aliases the Deno-style imports).
- Imports: `src/lib/import/` — Letterboxd (ratings) and Netflix (viewing history → items + dated progress events via `repo.importProgressHistory`). Shared helpers: `csv.ts`, `text.ts` (`norm`), `pool.ts`.
- Verlauf (`/history`): `src/lib/history.ts` builds the timeline from items + events (finish date = `finished_at`, else the "set to done" event, else `created_at` flagged *estimated* — items added as "Schon fertig" have no real date). Date corrections go through `repo.setFinishedAt`. Library sorting lives in `src/lib/sorting.ts`. Films without any real watch date (Letterboxd ratings.csv only has the *rating* day; only diary.csv has "Watched Date") carry `metadata.dateUnknown` and are listed under "Ohne Datum"; `undatedFilms()` also recognises older imports (bulk noon-UTC days, finish = import moment). Netflix: titles TMDB can't match are spread over their viewing days in watch order (`resolveProgress`); "Verlauf neu datieren" in the import sheet replaces an earlier import's events (`importProgressHistory(..., {redate:true})`, outbox now supports `delete`).
- "Weiterschauen" order = `src/lib/ordering.ts` (fresh release first, then the user's own last progress — not `updated_at`).
- When editing code through shell scripts, re-check regex literals — backslashes can get lost.
- App runs in **local-only mode** when `VITE_SUPABASE_*` is unresolvable, or with `localStorage['dev:localOnly']='1'` in dev. Keep that path working.
