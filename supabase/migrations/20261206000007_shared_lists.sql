-- Shared lists ("collaborative playlists"). The one place where data crosses
-- accounts, so the rules are explicit:
--   * a list is visible to its owner and to people who joined through an invite
--   * members add, reorder, tick off and remove entries — nothing else
--   * entries are snapshots (title, poster); nobody's library, rating or
--     history is exposed
-- Safe to run more than once.

create table if not exists public.lists (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.list_members (
  list_id uuid not null references public.lists (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null default '',
  created_at timestamptz not null default now(),
  primary key (list_id, user_id)
);
create index if not exists list_members_user_idx on public.list_members (user_id);

create table if not exists public.list_entries (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references public.lists (id) on delete cascade,
  added_by uuid default auth.uid() references auth.users (id) on delete set null,
  kind text not null check (kind in ('series', 'movie', 'anime', 'book', 'manga')),
  title text not null check (char_length(title) between 1 and 300),
  poster_url text check (poster_url is null or char_length(poster_url) <= 500),
  source text not null check (source in ('tmdb', 'anilist', 'openlibrary', 'googlebooks', 'manual')),
  source_id text check (source_id is null or char_length(source_id) <= 100),
  year integer,
  -- title / poster per language: {"de": {...}, "en": {...}}
  texts jsonb not null default '{}'::jsonb check (pg_column_size(texts) < 4000),
  position double precision not null,
  watched_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists list_entries_list_idx on public.list_entries (list_id);

-- invite codes are never readable through the API, only through the functions below
create table if not exists public.list_invites (
  list_id uuid primary key references public.lists (id) on delete cascade,
  code uuid not null unique default gen_random_uuid(),
  expires_at timestamptz not null default now() + interval '14 days'
);

alter table public.lists enable row level security;
alter table public.list_members enable row level security;
alter table public.list_entries enable row level security;
alter table public.list_invites enable row level security;

-- ---------- who may do what ----------
-- security definer: the checks must see membership rows without recursing into RLS
create or replace function public.is_list_owner(p_list uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.lists l where l.id = p_list and l.owner_id = auth.uid())
$$;

create or replace function public.can_use_list(p_list uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.lists l where l.id = p_list and l.owner_id = auth.uid())
      or exists (select 1 from public.list_members m where m.list_id = p_list and m.user_id = auth.uid())
$$;

drop policy if exists "lists: see own and joined" on public.lists;
create policy "lists: see own and joined" on public.lists
  for select using (owner_id = auth.uid() or public.can_use_list(id));
drop policy if exists "lists: create own" on public.lists;
create policy "lists: create own" on public.lists
  for insert with check (owner_id = auth.uid());
drop policy if exists "lists: owner changes" on public.lists;
create policy "lists: owner changes" on public.lists
  for update using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists "lists: owner deletes" on public.lists;
create policy "lists: owner deletes" on public.lists
  for delete using (owner_id = auth.uid());

-- joining only happens through join_list(); members may leave, the owner may remove
drop policy if exists "members: see co-members" on public.list_members;
create policy "members: see co-members" on public.list_members
  for select using (public.can_use_list(list_id));
drop policy if exists "members: leave or be removed" on public.list_members;
create policy "members: leave or be removed" on public.list_members
  for delete using (user_id = auth.uid() or public.is_list_owner(list_id));

drop policy if exists "entries: read" on public.list_entries;
create policy "entries: read" on public.list_entries
  for select using (public.can_use_list(list_id));
drop policy if exists "entries: add as oneself" on public.list_entries;
create policy "entries: add as oneself" on public.list_entries
  for insert with check (public.can_use_list(list_id) and added_by = auth.uid());
drop policy if exists "entries: change" on public.list_entries;
create policy "entries: change" on public.list_entries
  for update using (public.can_use_list(list_id)) with check (public.can_use_list(list_id));
drop policy if exists "entries: remove" on public.list_entries;
create policy "entries: remove" on public.list_entries
  for delete using (public.can_use_list(list_id));

-- ---------- triggers ----------
-- the owner is a member too, so everybody can see their name
create or replace function public.add_list_owner()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.list_members (list_id, user_id, name)
  select new.id, new.owner_id, split_part(coalesce(u.email, ''), '@', 1)
  from auth.users u where u.id = new.owner_id
  on conflict do nothing;
  return new;
end $$;
drop trigger if exists lists_add_owner on public.lists;
create trigger lists_add_owner after insert on public.lists
  for each row execute function public.add_list_owner();

-- an entry never moves to another list and keeps who added it
create or replace function public.guard_list_entry()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.list_id = old.list_id;
  new.created_at = old.created_at;
  -- null only happens when that account is deleted
  if new.added_by is not null then new.added_by = old.added_by; end if;
  new.updated_at = now();
  return new;
end $$;
drop trigger if exists list_entries_guard on public.list_entries;
create trigger list_entries_guard before update on public.list_entries
  for each row execute function public.guard_list_entry();

drop trigger if exists lists_touch_updated_at on public.lists;
create trigger lists_touch_updated_at before update on public.lists
  for each row execute function public.touch_updated_at();

-- removing someone also kills the invite link they could come back with
create or replace function public.revoke_invite_on_leave()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.list_invites where list_id = old.list_id;
  return old;
end $$;
drop trigger if exists list_members_revoke_invite on public.list_members;
create trigger list_members_revoke_invite after delete on public.list_members
  for each row execute function public.revoke_invite_on_leave();

-- ---------- invites ----------
create or replace function public.create_list_invite(p_list uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare c uuid;
begin
  if not public.is_list_owner(p_list) then
    raise exception 'not_list_owner' using errcode = '42501';
  end if;
  insert into public.list_invites as i (list_id) values (p_list)
  on conflict (list_id) do update
    set code = case when i.expires_at < now() then gen_random_uuid() else i.code end,
        expires_at = now() + interval '14 days'
  returning i.code into c;
  return c;
end $$;

create or replace function public.join_list(p_code uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare target uuid;
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  select i.list_id into target from public.list_invites i
  where i.code = p_code and i.expires_at > now();
  if target is null then
    raise exception 'invite_invalid';
  end if;
  insert into public.list_members (list_id, user_id, name)
  select target, u.id, split_part(coalesce(u.email, ''), '@', 1)
  from auth.users u where u.id = auth.uid()
  on conflict do nothing;
  return target;
end $$;

revoke all on function public.create_list_invite(uuid) from public, anon;
revoke all on function public.join_list(uuid) from public, anon;
grant execute on function public.create_list_invite(uuid) to authenticated;
grant execute on function public.join_list(uuid) to authenticated;

-- ---------- grants ----------
revoke all on public.lists, public.list_members, public.list_entries, public.list_invites from anon;
revoke all on public.list_members, public.list_invites from authenticated;
grant select, insert, update, delete on public.lists to authenticated;
grant select, delete on public.list_members to authenticated;
grant select, insert, update, delete on public.list_entries to authenticated;

-- live updates while both are looking at the list
do $$
declare t text;
begin
  foreach t in array array['lists', 'list_members', 'list_entries'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;
