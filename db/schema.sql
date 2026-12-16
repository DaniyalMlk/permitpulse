-- NYC DOB NOW job filings: the data behind the model. The app runs this file on every connection; it is safe to run again.
-- A 3-row sample ships with it; the model repo's load_filings.py loads all the cleaned filings.
create table if not exists filings (
    job_filing_number text primary key,
    filing_date date not null,
    first_permit_date date not null,
    job_type text not null,
    days_to_permit integer not null
);

insert into filings values
    ('B00390687-S1', '2025-04-28', '2025-08-07', 'Alteration', 101),
    ('X01098027-S5', '2025-01-31', '2025-07-17', 'New Building', 167),
    ('X01272095-I1', '2025-08-22', '2025-10-21', 'Full Demolition', 60)
on conflict (job_filing_number) do nothing;

alter table filings add column if not exists filing_review_type text;
alter table filings add column if not exists owner_type text;
alter table filings add column if not exists building_code text;
alter table filings add column if not exists community_board text;
alter table filings add column if not exists floor_area numeric;
alter table filings add column if not exists special_inspections integer;
alter table filings add column if not exists energy_code boolean;
alter table filings add column if not exists curb_cut boolean;
alter table filings add column if not exists sprinkler boolean;
alter table filings add column if not exists sidewalk_shed boolean;

create table if not exists users (
    id bigint generated always as identity primary key,
    provider text not null,
    provider_account_id text not null,
    display_name text not null,
    email text,
    password_hash text,
    created_at timestamptz default now(),
    updated_at timestamptz default now(),
    email_verified_at timestamptz,
    session_version integer not null default 1,
    unique (provider, provider_account_id),
    constraint users_provider_check check (provider in ('google', 'github', 'local')),
    constraint users_local_password_check check (
        provider <> 'local' or (password_hash is not null and email is not null)
    )
);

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

create table if not exists preferences (
    user_id bigint primary key references users (id) on delete cascade,
    inputs jsonb not null
);

create table if not exists projects (
    id bigint generated always as identity primary key,
    user_id bigint not null references users (id) on delete cascade,
    name text not null,
    filing_date date not null,
    start_date date not null,
    inputs jsonb not null,
    updated_at timestamptz not null default now(),
    unique (user_id, name)
);

-- The forecast (days) when the project was last saved, to show if it has changed since
alter table projects add column if not exists saved_days integer;
