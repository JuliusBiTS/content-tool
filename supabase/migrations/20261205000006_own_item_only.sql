-- Several users: history and episode notes may only hang on one's OWN titles.
-- (Before, only the row's own user_id was checked; the referenced item wasn't.)
-- Existing rows are not touched. Safe to run more than once.

drop policy if exists "events: owner full access" on public.events;
create policy "events: owner full access" on public.events
  for all
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.items i
      where i.id = events.item_id and i.user_id = auth.uid()
    )
  );

drop policy if exists "episode_notes: owner full access" on public.episode_notes;
create policy "episode_notes: owner full access" on public.episode_notes
  for all
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.items i
      where i.id = episode_notes.item_id and i.user_id = auth.uid()
    )
  );
