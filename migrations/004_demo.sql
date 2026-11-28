-- The live demo's own bookkeeping (M8), used only in the home database of a
-- server in demo mode: each reset, and the day's counts of live model calls
-- and of messages visitors entered.
create table demo_resets (
    id        bigserial primary key,
    at        timestamptz not null,
    database  text not null,
    reason    text not null check (reason in ('start', 'visitor', 'nightly'))
);

create table demo_counts (
    day    date not null,
    what   text not null check (what in ('model-call', 'message')),
    count  integer not null,
    primary key (day, what)
);
