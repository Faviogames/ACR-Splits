import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { rally } from "./rally.mjs";
const {PGlite} = await import(process.argv[2] || "@electric-sql/pglite");
const db = new PGlite();
try {
  await db.exec(await readFile(new URL("./rally.sql", import.meta.url), "utf8"));
  const event = randomUUID(), pilot = randomUUID();
  const stages = ["clear", "lightrain"].map(weather => ({stage:"Hill",car:"Test",weather}));
  await db.query("insert into rally_v1.routes values($1,'Test',$2,now()-interval '1 hour',now()+interval '1 week')",
    [event,JSON.stringify(stages)]);
  await assert.rejects(db.exec("update rally_v1.routes set stages='[]'::jsonb"), /new event/);
  const auth = {db, authorize:async () => ({approved:true, id:pilot, name:"A"}), validateRun:async () => true};
  const call = (action, fields={}, overrides={}) =>
    rally({event,op:"rally",version:1,action,...fields},{...auth,...overrides});
  const reserve = ss => ({ss,ticket:String(ss).repeat(32),stage:stages[ss-1]});
  const finish = ss => ({ss,ticket:reserve(ss).ticket,total_ms:7000,
    run:{stage_id:"Hill",car_id:"Test",start_observed:true,raw_time_ms:6000,penalty_ms:1000,
      points:[[0,10,0,0,0,0,1],[6,6000,69,0,0,0,60]],result_hash:String(ss).repeat(64)}});
  assert.deepEqual((await call("route")).stages, stages);
  await assert.rejects(call("route",{}, {authorize:async () => ({approved:false})}));
  await assert.rejects(call("reserve",reserve(2)));
  await assert.rejects(call("reserve",{...reserve(1),stage:stages[1]}));
  await assert.rejects(call("finish",finish(1)));
  await call("reserve",reserve(1));
  await call("reserve",reserve(1));
  await assert.rejects(call("reserve",{...reserve(1),ticket:"a".repeat(32)}));
  await assert.rejects(call("finish",finish(1),{validateRun:async () => false}));
  await assert.rejects(call("finish",{...finish(1),total_ms:6000}));
  await assert.rejects(call("reserve",reserve(2)));
  const receipt = await call("finish",finish(1));
  assert.deepEqual(await call("finish",finish(1)),receipt);
  await assert.rejects(call("reserve",reserve(1)));
  assert.deepEqual((await call("standings")).standings,[]);
  await call("reserve",reserve(2));
  await assert.rejects(call("finish",{...finish(2),run:finish(1).run}));
  const second = await call("finish",finish(2));
  const board = (await call("standings")).standings;
  assert.equal(board[0].place,1);
  assert.equal(board[0].total_ms,14000);
  assert.equal(board[0].stages[1].penalty_ms,1000);
  assert.deepEqual(Object.keys(board[0]).sort(),["name","place","stages","total_ms"]);
  await db.exec("update rally_v1.routes set closes=now()");
  assert.deepEqual(await call("finish",finish(2)),second);
  await assert.rejects(call("reserve",{...reserve(1),ticket:"b".repeat(32)},
    {authorize:async () => ({approved:true,id:randomUUID(),name:"B"})}));
  console.log("PASS PostgreSQL reservations, validation, retry, classification, closing time");
} finally {
  await db.close();
}
