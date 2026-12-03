-- Sample of NYC DOB NOW job filings. The app runs this before reading the table; it is safe to run again.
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
