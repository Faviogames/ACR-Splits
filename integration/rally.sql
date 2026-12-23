-- Run once in a private database as the backend owner. Keep this schema out of PostgREST.
create schema rally_v1;
revoke all on schema rally_v1 from public;

create table rally_v1.routes (
  event uuid primary key,
  title text not null check (length(trim(title)) between 1 and 64),
  stages jsonb not null check (jsonb_typeof(stages) = 'array' and jsonb_array_length(stages) between 1 and 12),
  opens timestamptz not null,
  closes timestamptz not null check (closes > opens)
);

-- Publish a fresh event ID to change the itinerary, even before a first reservation.
create function rally_v1.lock_route() returns trigger language plpgsql as $$
begin
  raise exception 'Create a new event to change the itinerary';
end;
$$;
create trigger freeze_route before update of event,stages on rally_v1.routes
  for each row execute function rally_v1.lock_route();

create table rally_v1.starts (
  event uuid references rally_v1.routes,
  pilot uuid not null,
  name text not null check (length(trim(name)) between 1 and 100),
  ss integer not null check (ss between 1 and 12),
  ticket text not null unique check (ticket ~ '^[a-f0-9]{32}$'),
  reserved timestamptz not null default now(),
  result_hash text check (result_hash ~ '^[a-f0-9]{64}$'),
  raw_ms integer check (raw_ms > 0),
  penalty_ms integer check (penalty_ms >= 0),
  total_ms integer check (total_ms > 0 and abs(total_ms - raw_ms - penalty_ms) <= 1),
  receipt text unique,
  finished timestamptz,
  primary key (event, pilot, ss),
  unique (pilot, result_hash),
  check (num_nonnulls(result_hash, raw_ms, penalty_ms, total_ms, receipt, finished) in (0,6))
);
revoke all on all tables in schema rally_v1 from public;

-- Expose only completed entries and public display names via the authorized website handler.
create view rally_v1.classification as
select event, rank() over (partition by event order by total_ms)::int as place,
       name, stages, total_ms
from (
  select s.event, (array_agg(s.name order by ss desc))[1] as name,
         jsonb_agg(jsonb_build_object('ss',ss,'raw_ms',raw_ms,'penalty_ms',penalty_ms,
                                     'total_ms',total_ms) order by ss) as stages,
         sum(total_ms)::int as total_ms
  from rally_v1.starts s join rally_v1.routes r using(event)
  group by s.event, s.pilot, r.stages
  having count(receipt) = jsonb_array_length(r.stages)
) completed;
revoke all on rally_v1.classification from public;
