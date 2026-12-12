-- Email verification for local accounts.
-- Safe to run more than once. Does not drop tables or delete rows.
-- Accounts that already exist are marked verified so they can still sign in.
--
-- psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f db/migrations/002_email_verification.sql

do $$
begin
    if not exists (
        select 1 from information_schema.columns
        where table_schema = 'public'
          and table_name = 'users'
          and column_name = 'email_verified_at'
    ) then
        alter table users add column email_verified_at timestamptz;
        update users
        set email_verified_at = coalesce(created_at, now())
        where email_verified_at is null;
    end if;
end $$;

create table if not exists email_verification_tokens (
    id bigint generated always as identity primary key,
    user_id bigint not null references users (id) on delete cascade,
    token_hash text not null unique,
    expires_at timestamptz not null,
    used_at timestamptz,
    created_at timestamptz not null default now()
);

create index if not exists email_verification_tokens_user_idx
    on email_verification_tokens (user_id);
