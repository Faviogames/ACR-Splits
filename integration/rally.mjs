// Server-only adapter for the existing /api/championships handler.
// authorize must verify the request token, approved entry and public pilot name.
// db is a private PostgreSQL client. Never accept pilot, roles or callbacks from JSON.
import { isDeepStrictEqual } from "node:util";

function check(condition) {
  if (!condition) throw new Error("rally_rejected");
}
const time = n => Number.isInteger(n) && n >= 0 && n < 86400000;
export async function rally(body, {db, authorize, validateRun}) {
  const {event, action, ss, ticket, run, total_ms} = body;
  check(body.op === "rally" && body.version === 1 && typeof event === "string" &&
    /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(event));
  const account = await authorize(event);
  check(account?.approved === true && account.id && account.name);
  const {id, name} = account;
  const one = async (sql, args) => (await db.query(sql, args)).rows[0];
  const route = await one("select title, stages from rally_v1.routes where event=$1", [event]);
  check(route);
  if (action === "route") return {event, ...route};
  if (action === "standings") {
    const rows = await db.query("select place,name,stages,total_ms from rally_v1.classification where event=$1 order by place,name", [event]);
    return {event, standings:rows.rows};
  }
  check(Number.isInteger(ss) && ss >= 1 && ss <= route.stages.length &&
    typeof ticket === "string" && /^[a-f0-9]{32}$/.test(ticket));
  const stage = route.stages[ss-1];
  const keys = [event, id, ss, ticket];
  if (action === "reserve") {
    check(isDeepStrictEqual(body.stage, stage));
    const start = await one(`
      insert into rally_v1.starts as s(event,pilot,ss,ticket,name)
      select r.event, $2, $3, $4, $5 from rally_v1.routes r
      where r.event=$1 and now() >= opens and now() < closes
        and stages -> ($3::int - 1) = $6::jsonb
        and ($3::int = 1 or exists (
          select 1 from rally_v1.starts prev where prev.event=r.event and prev.pilot=$2
            and prev.ss=$3::int-1 and prev.receipt is not null))
      on conflict(event,pilot,ss) do update set ticket=s.ticket
        where s.ticket=excluded.ticket and s.receipt is null
      returning ticket`, [...keys, name, JSON.stringify(stage)]);
    check(start);
    return {event, ss, ticket};
  }
  check(action === "finish" && run?.stage_id === stage.stage && run.car_id === stage.car &&
    run.start_observed === true && typeof run.result_hash === "string" && /^[a-f0-9]{64}$/.test(run.result_hash) &&
    time(run.raw_time_ms) && run.raw_time_ms > 0 && time(run.penalty_ms) && time(total_ms) && total_ms > 0 &&
    Math.abs(total_ms - run.raw_time_ms - run.penalty_ms) <= 1 &&
    Array.isArray(run.points) && run.points.length >= 2 && run.points.length <= 8001 &&
    run.points.every(p => Array.isArray(p) && p.length === 7 && p.every(Number.isFinite)));
  const read = () => one(`select receipt,result_hash,total_ms,raw_ms,penalty_ms from rally_v1.starts
    where event=$1 and pilot=$2 and ss=$3 and ticket=$4`, keys);
  let saved = await read();
  check(saved);
  if (!saved.receipt) {
    // Missing reference or an inconclusive validation must block scoring.
    check(await validateRun({event, ss, stage, run}) === true);
    await db.query(`
      update rally_v1.starts s set result_hash=$5,raw_ms=$6,penalty_ms=$7,total_ms=$8,
        receipt=replace(gen_random_uuid()::text,'-',''),finished=now()
      from rally_v1.routes r where s.event=$1 and s.pilot=$2 and s.ss=$3 and s.ticket=$4
        and s.receipt is null and s.event=r.event and now() >= r.opens and now() < r.closes
        and r.stages -> (s.ss - 1) = $9::jsonb`,
      [...keys, run.result_hash, run.raw_time_ms, run.penalty_ms, total_ms, JSON.stringify(stage)]);
    saved = await read();
  }
  check(saved?.receipt && saved.result_hash === run.result_hash && saved.total_ms === total_ms &&
    saved.raw_ms === run.raw_time_ms && saved.penalty_ms === run.penalty_ms);
  return {event, ss, ticket, receipt:saved.receipt, result_hash:saved.result_hash, total_ms};
}
