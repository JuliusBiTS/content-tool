-- Someone forgot their password (no e-mail needed): set a temporary one here,
-- tell them, and let them change it under Profil → "Passwort ändern".
-- Accounts with just a user name are stored as name@medialog.local.
-- Replace both placeholders, run in the Supabase SQL editor, then DELETE the
-- query from the editor's history. Never commit a real password to this file.

update auth.users
set encrypted_password = extensions.crypt('NEUES-PASSWORT', extensions.gen_salt('bf')),
    updated_at = now()
where email = 'EMAIL@BEISPIEL.DE';

-- log that account out everywhere, so the old sessions end too
delete from auth.sessions
where user_id = (select id from auth.users where email = 'EMAIL@BEISPIEL.DE');
