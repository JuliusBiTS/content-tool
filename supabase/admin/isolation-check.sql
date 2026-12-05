-- Isolation check: can user B see or touch anything of user A?
-- Paste the whole file into the Supabase SQL editor and run it.
-- It creates two throw-away users and test rows inside a sub-transaction that
-- is ALWAYS rolled back — nothing stays in the database, your data is untouched.
-- Every row of the result should say "ok".

create temp table if not exists isolation_result (nr int, pruefung text, ok boolean);
delete from isolation_result;

do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  item_a uuid := gen_random_uuid();
  item_b uuid := gen_random_uuid();
  list_a uuid := gen_random_uuid();
  code uuid;
  names text[] := '{}';
  oks boolean[] := '{}';
  n int;
  blocked boolean;
begin
  begin
    insert into auth.users (instance_id, id, aud, role, email) values
      ('00000000-0000-0000-0000-000000000000', a, 'authenticated', 'authenticated', 'a-' || a || '@test.invalid'),
      ('00000000-0000-0000-0000-000000000000', b, 'authenticated', 'authenticated', 'b-' || b || '@test.invalid');

    -- ---- act as A: create one row of everything
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', a::text, true);
    set local role authenticated;
    insert into public.items (id, user_id, kind, title) values (item_a, a, 'movie', 'Geheim');
    insert into public.events (user_id, item_id, kind) values (a, item_a, 'add');
    insert into public.episode_notes (user_id, item_id, season, episode, note) values (a, item_a, 1, 1, 'privat');
    insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
      values (a, 'https://test.invalid/' || a, 'x', 'y');
    select count(*) into n from public.items;
    names := names || 'A sieht genau die eigenen Titel'::text; oks := oks || (n = 1);

    -- ---- act as B
    perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', b::text, true);

    select count(*) into n from public.items where user_id <> b;
    names := names || 'B sieht keine fremden Titel'::text; oks := oks || (n = 0);
    select count(*) into n from public.events where user_id <> b;
    names := names || 'B sieht keinen fremden Verlauf'::text; oks := oks || (n = 0);
    select count(*) into n from public.episode_notes where user_id <> b;
    names := names || 'B sieht keine fremden Notizen'::text; oks := oks || (n = 0);
    select count(*) into n from public.push_subscriptions where user_id <> b;
    names := names || 'B sieht keine fremden Push-Geräte'::text; oks := oks || (n = 0);
    select count(*) into n from public.profiles where id <> b;
    names := names || 'B sieht keine fremden Profile'::text; oks := oks || (n = 0);

    update public.items set title = 'gehackt' where id = item_a;
    get diagnostics n = row_count;
    names := names || 'B kann As Titel nicht ändern'::text; oks := oks || (n = 0);
    delete from public.items where id = item_a;
    get diagnostics n = row_count;
    names := names || 'B kann As Titel nicht löschen'::text; oks := oks || (n = 0);
    delete from public.events where item_id = item_a;
    get diagnostics n = row_count;
    names := names || 'B kann As Verlauf nicht löschen'::text; oks := oks || (n = 0);

    blocked := false;
    begin
      insert into public.items (user_id, kind, title) values (a, 'movie', 'untergeschoben');
    exception when others then blocked := true; end;
    names := names || 'B kann nichts in As Namen anlegen'::text; oks := oks || blocked;

    blocked := false;
    begin
      insert into public.items (id, user_id, kind, title) values (item_a, b, 'movie', 'gekapert')
      on conflict (id) do update set user_id = excluded.user_id, title = excluded.title;
    exception when others then blocked := true; end;
    names := names || 'B kann As Titel nicht übernehmen'::text; oks := oks || blocked;

    blocked := false;
    begin
      insert into public.events (user_id, item_id, kind) values (b, item_a, 'add');
    exception when others then blocked := true; end;
    names := names || 'B kann keinen Verlauf an As Titel hängen'::text; oks := oks || blocked;

    blocked := false;
    begin
      insert into public.episode_notes (user_id, item_id, season, episode) values (b, item_a, 1, 2);
    exception when others then blocked := true; end;
    names := names || 'B kann keine Notiz an As Titel hängen'::text; oks := oks || blocked;

    -- B can still use the app normally
    blocked := false;
    begin
      insert into public.items (id, user_id, kind, title) values (item_b, b, 'movie', 'meins');
      insert into public.events (user_id, item_id, kind) values (b, item_b, 'add');
    exception when others then blocked := true; end;
    names := names || 'B kann eigene Einträge normal anlegen'::text; oks := oks || (not blocked);

    -- ---- shared lists (migration 7): A makes one and invites B
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', a::text, true);
    insert into public.lists (id, owner_id, name) values (list_a, a, 'Zusammen');
    insert into public.list_entries (list_id, added_by, kind, title, source, position)
      values (list_a, a, 'movie', 'Film', 'manual', 1);

    perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', b::text, true);
    select (select count(*) from public.lists) + (select count(*) from public.list_entries) into n;
    names := names || 'B sieht ohne Einladung keine Liste'::text; oks := oks || (n = 0);
    blocked := false;
    begin
      insert into public.list_entries (list_id, added_by, kind, title, source, position)
        values (list_a, b, 'movie', 'x', 'manual', 2);
    exception when others then blocked := true; end;
    names := names || 'B kann ohne Einladung nichts auf eine Liste setzen'::text; oks := oks || blocked;
    blocked := false;
    begin
      perform 1 from public.list_invites;
    exception when others then blocked := true; end;
    names := names || 'Einladungscodes sind nicht lesbar'::text; oks := oks || blocked;

    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', a::text, true);
    code := public.create_list_invite(list_a);
    perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', b::text, true);
    perform public.join_list(code);
    select count(*) into n from public.list_entries where list_id = list_a;
    names := names || 'Nach der Einladung sieht B die gemeinsame Liste'::text; oks := oks || (n = 1);
    select (select count(*) from public.items where user_id <> b) + (select count(*) from public.events where user_id <> b) into n;
    names := names || '… aber weiterhin nichts aus As Bibliothek'::text; oks := oks || (n = 0);
    delete from public.lists where id = list_a;
    get diagnostics n = row_count;
    names := names || 'B kann As Liste nicht löschen'::text; oks := oks || (n = 0);

    -- ---- not logged in
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    perform set_config('request.jwt.claim.sub', '', true);
    set local role anon;
    begin
      select (select count(*) from public.items) + (select count(*) from public.events)
           + (select count(*) from public.lists) into n;
    exception when insufficient_privilege then n := 0; end;
    names := names || 'Ohne Login ist nichts sichtbar'::text; oks := oks || (n = 0);

    raise exception 'undo all test data' using errcode = 'P9999';
  exception when sqlstate 'P9999' then
    null; -- everything inside the block is rolled back; the variables survive
  end;

  insert into isolation_result
  select i, names[i], oks[i] from generate_subscripts(names, 1) as i;
end $$;

select pruefung as "Prüfung", case when ok then 'ok' else 'FEHLER' end as "Ergebnis"
from isolation_result
order by nr;
