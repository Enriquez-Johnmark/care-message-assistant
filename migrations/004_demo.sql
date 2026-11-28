-- The live demo's own bookkeeping (M8): each reset, and the day's counts of
-- live model calls and of messages visitors entered. Like every table, made
-- in every database; only a demo server's home database ever fills them.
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
