-- Private, provisional Rally Weekend scoring. Apply once as database owner.
-- No writes to existing championships, profiles or personal bests.
begin;
set local lock_timeout = '3s';
create schema acr_weekend_v2;
revoke all on schema acr_weekend_v2 from public, anon, authenticated;
create table acr_weekend_v2.events (
  id uuid primary key,
  stages jsonb not null check (jsonb_typeof(stages)='array' and jsonb_array_length(stages) between 2 and 12),
  opens timestamptz not null,
  closes timestamptz not null check (closes > opens)
);
-- Read the existing registration at every operation. No foreign keys or
-- triggers on the website's tables. Revoking approval removes access.
create view acr_weekend_v2.approved as
select a.event_id as event,a.pilot_id as pilot,p.display_name as name,r.title
from public.rally_entries a join public.pilots p on p.id=a.pilot_id
join public.rally_events r on r.id=a.event_id
join acr_weekend_v2.events e on e.id=r.id
where a.status='approved' and p.name_chosen
  and a.car=any(r.cars) and a.car in (e.stages->0->>'car',e.stages->0->>'car_name');
create table acr_weekend_v2.seats (
  event uuid references acr_weekend_v2.events,
  pilot uuid,
  tickets jsonb not null,
  reserved timestamptz not null default clock_timestamp(),
  primary key(event,pilot)
);
create table acr_weekend_v2.finishes (
  event uuid not null,
  pilot uuid not null,
  ss integer not null check (ss between 1 and 12),
  raw_ms integer not null check (raw_ms between 1 and 86399999),
  penalty_ms integer not null check (penalty_ms between 0 and 86399999),
  total_ms integer not null check (total_ms between 1 and 86399999 and abs(total_ms-raw_ms-penalty_ms)<=1),
  result_hash text not null check (result_hash ~ '^[a-f0-9]{64}$'),
  receipt text unique not null default replace(gen_random_uuid()::text,'-',''),
  received timestamptz not null default clock_timestamp(),
  primary key(event,pilot,ss),
  foreign key (event,pilot) references acr_weekend_v2.seats,
  unique(pilot,result_hash)
);
alter table acr_weekend_v2.events enable row level security;
alter table acr_weekend_v2.seats enable row level security;
alter table acr_weekend_v2.finishes enable row level security;
revoke all on all tables in schema acr_weekend_v2 from public, anon, authenticated;

create function acr_weekend_v2.freeze() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'Create a new event to change a calendar';
end $$;
create trigger freeze_calendar before update of stages,id on acr_weekend_v2.events
for each row execute function acr_weekend_v2.freeze();

-- Only this narrow RPC is accessible to signed-in clients.
create function public.acr_weekend_v2(payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  op text := payload->>'action';
  e acr_weekend_v2.events;
  seat acr_weekend_v2.seats;
  f acr_weekend_v2.finishes;
  tickets jsonb := payload->'tickets';
  run jsonb := payload->'run';
  n int;
  stage jsonb;
  out_data jsonb;
  event_title text;
begin
  if uid is null or payload->'version' is distinct from '2'::jsonb
     or pg_column_size(payload) > 65536 then raise exception 'invalid request'; end if;
  if op='publish' then
    -- The organizer may only attach a new, immutable calendar to their own event.
    insert into acr_weekend_v2.events(id,stages,opens,closes)
      select r.id,payload->'stages',r.starts_at,r.starts_at+interval '168 hours'
      from public.rally_events r join public.rally_organizers o on o.pilot_id=r.owner_id
      where r.id=(payload->>'event')::uuid and r.owner_id=uid
        and r.starts_at+interval '168 hours'>clock_timestamp()
        and cardinality(r.cars)=1
        and r.cars[1] in (payload->'stages'->0->>'car',payload->'stages'->0->>'car_name')
        and not exists(select from jsonb_array_elements(payload->'stages') x
          where coalesce(x->>'stage','') !~ '^ContourLidar[a-f0-9]{12}FullForward$'
             or coalesce(x->>'car','')='' or x->>'car' is distinct from payload->'stages'->0->>'car'
             or x->>'car_name' is distinct from payload->'stages'->0->>'car_name'
             or coalesce(x->>'weather','')='' or coalesce(x->>'time_of_day','')='')
      on conflict do nothing;
    select t.* into e from acr_weekend_v2.events t join public.rally_events r on r.id=t.id
      join public.rally_organizers o on o.pilot_id=r.owner_id
      where t.id=(payload->>'event')::uuid and r.owner_id=uid and t.stages=payload->'stages';
    if not found then raise exception 'calendar unavailable'; end if;
    return jsonb_build_object('event',e.id,'published',true,'starts_at',e.opens,'closes_at',e.closes);
  elsif op='list' then
    select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'title',a.title,'starts_at',r.opens,
      'closes_at',r.closes,'car',r.stages->0->>'car_name','started',s.reserved is not null)
      order by r.opens desc),'[]'::jsonb)
    into out_data from acr_weekend_v2.events r join acr_weekend_v2.approved a on a.event=r.id
      left join acr_weekend_v2.seats s using(event,pilot)
    where a.pilot=uid;
    return jsonb_build_object('version',2,'events',out_data);
  end if;
  select * into e from acr_weekend_v2.events r where r.id=(payload->>'event')::uuid;
  select a.title into event_title from acr_weekend_v2.approved a
    where a.event=e.id and a.pilot=uid for share;
  if not found then raise exception 'entry unavailable'; end if;
  if op='route' then
    return jsonb_build_object('event',e.id,'title',event_title,'stages',e.stages);
  elsif op='standings' then
    select coalesce(jsonb_agg(to_jsonb(ranked) order by place,name),'[]'::jsonb) into out_data from (
      select rank() over(order by sum(t.total_ms)) as place, s.name, sum(t.total_ms) as total_ms,
        jsonb_agg(jsonb_build_object('ss',t.ss,'raw_ms',t.raw_ms,'penalty_ms',t.penalty_ms,
                                     'total_ms',t.total_ms) order by t.ss) as stages
      from acr_weekend_v2.finishes t join acr_weekend_v2.approved s using(event,pilot)
      where t.event=e.id group by t.pilot,s.name
      having count(*)=jsonb_array_length(e.stages)
    ) ranked;
    return jsonb_build_object('event',e.id,'provisional',true,'standings',out_data);
  elsif op='reserve' then
    if clock_timestamp() < e.opens or clock_timestamp() >= e.closes
      or payload->'stages' is distinct from e.stages or jsonb_typeof(tickets) is distinct from 'array'
      or jsonb_array_length(tickets) <> jsonb_array_length(e.stages)
      or (select count(distinct value) from jsonb_array_elements(tickets)
          where jsonb_typeof(value)='string' and value #>> '{}' ~ '^[a-f0-9]{32}$') <> jsonb_array_length(e.stages)
      then raise exception 'reservation rejected'; end if;
    insert into acr_weekend_v2.seats(event,pilot,tickets) values(e.id,uid,payload->'tickets')
      on conflict do nothing;
    select * into strict seat from acr_weekend_v2.seats s where s.event=e.id and s.pilot=uid for update;
    if seat.tickets <> tickets or exists(select from acr_weekend_v2.finishes t where t.event=e.id and t.pilot=uid)
      then raise exception 'already started'; end if;
    return jsonb_build_object('event',e.id,'tickets',tickets);
  elsif op='finish' then
    select * into strict seat from acr_weekend_v2.seats s where s.event=e.id and s.pilot=uid for update;
    n := (payload->>'ss')::int;
    stage := e.stages->(n-1);
    if n is null or n not between 1 and jsonb_array_length(e.stages) or seat.tickets is null
      or seat.tickets->(n-1) is distinct from payload->'ticket'
      or run->>'mode' is distinct from 'DefaultRally'
      or run->>'stage_id' is distinct from stage->>'stage'
      or run->>'car_id' is distinct from stage->>'car'
      or run->'start_observed' is distinct from 'true'::jsonb
      then raise exception 'stage rejected'; end if;
    select * into f from acr_weekend_v2.finishes t where t.event=e.id and t.pilot=uid and t.ss=n;
    if not found then
      if clock_timestamp() < e.opens or clock_timestamp() >= e.closes or
        (n>1 and not exists(select from acr_weekend_v2.finishes t
                           where t.event=e.id and t.pilot=uid and t.ss=n-1))
        then raise exception 'stage closed or out of order'; end if;
      insert into acr_weekend_v2.finishes(event,pilot,ss,raw_ms,penalty_ms,total_ms,result_hash)
        values (e.id,uid,n,(run->>'raw_time_ms')::int,(run->>'penalty_ms')::int,
                (payload->>'total_ms')::int,run->>'result_hash') returning * into f;
    end if;
    if f.result_hash is distinct from run->>'result_hash' or f.raw_ms is distinct from (run->>'raw_time_ms')::int
      or f.penalty_ms is distinct from (run->>'penalty_ms')::int or f.total_ms is distinct from (payload->>'total_ms')::int
      then raise exception 'conflicting result'; end if;
    return jsonb_build_object('event',e.id,'ss',n,'ticket',payload->>'ticket','result_hash',f.result_hash,
                              'total_ms',f.total_ms,'receipt',f.receipt);
  end if;
  raise exception 'unsupported action';
end $$;
revoke all on function public.acr_weekend_v2(jsonb) from public,anon,authenticated;
grant execute on function public.acr_weekend_v2(jsonb) to authenticated;
-- Abort the installation if grants or the registration lookup are unexpected.
do $verify$
begin
  if has_function_privilege('anon','public.acr_weekend_v2(jsonb)','EXECUTE')
     or has_schema_privilege('authenticated','acr_weekend_v2','USAGE')
     or not has_function_privilege('authenticated','public.acr_weekend_v2(jsonb)','EXECUTE')
    then raise exception 'unexpected grants'; end if;
end $verify$;
set local role authenticated;
do $smoke$
begin
  perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
  if public.acr_weekend_v2('{"action":"list","version":2}') is distinct from
    '{"version":2,"events":[]}'::jsonb then raise exception 'unexpected events'; end if;
end $smoke$;
reset role;
notify pgrst, 'reload schema';
commit;
