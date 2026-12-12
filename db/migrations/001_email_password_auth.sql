-- Email/password accounts, session invalidation, and password reset tokens.
-- Safe to run more than once. Does not drop tables or delete rows.
--
-- psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/migrations/001_email_password_auth.sql
--
-- Starting the app also runs this file on each database connection.

alter table users add column if not exists password_hash text;

alter table users add column if not exists created_at timestamptz;
alter table users alter column created_at set default now();

alter table users add column if not exists updated_at timestamptz;
alter table users alter column updated_at set default now();

alter table users add column if not exists session_version integer not null default 1;

do $$
declare
    constraint_name text;
begin
    select con.conname into constraint_name
    from pg_constraint as con
    where con.conrelid = 'users'::regclass
      and con.contype = 'c'
      and position('github' in pg_get_constraintdef(con.oid)) > 0
      and position('local' in pg_get_constraintdef(con.oid)) = 0;
    if constraint_name is not null then
        execute 'alter table users drop constraint ' || quote_ident(constraint_name);
    end if;

    if not exists (
        select 1
        from pg_constraint
        where conname = 'users_provider_check'
          and conrelid = 'users'::regclass
    ) then
        alter table users add constraint users_provider_check
            check (provider in ('google', 'github', 'local'));
    end if;

    if not exists (
        select 1
        from pg_constraint
        where conname = 'users_local_password_check'
          and conrelid = 'users'::regclass
    ) then
        alter table users add constraint users_local_password_check
            check (
                provider <> 'local'
                or (password_hash is not null and email is not null)
            );
    end if;
end $$;

create unique index if not exists users_local_email_key
    on users (lower(email))
    where provider = 'local';

create table if not exists password_reset_tokens (
    id bigint generated always as identity primary key,
    user_id bigint not null references users (id) on delete cascade,
    token_hash text not null unique,
    expires_at timestamptz not null,
    used_at timestamptz,
    created_at timestamptz not null default now()
);

create index if not exists password_reset_tokens_user_idx
    on password_reset_tokens (user_id);
