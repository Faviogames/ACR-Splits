// PostgreSQL in memory. No live Supabase account or network required.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {createInterface} from 'node:readline';
const {PGlite} = await import(process.argv[2] || '@electric-sql/pglite');
const db = new PGlite();
const event = randomUUID(), a = randomUUID(), b = randomUUID(), c = randomUUID();
const sky = ['clear','lightrain'];
const road = 'ContourLidar8c25e502748dFullForward';
let stages = sky.map(weather=>({stage:road,car:'Skoda',car_name:'Skoda',weather,time_of_day:'noon'}));
const tickets=['a'.repeat(32),'b'.repeat(32)];
const call = async (action,fields={}) => (await db.query(
  'select public.acr_weekend_v2($1::jsonb) as reply',[JSON.stringify({action,event,version:2,...fields})])).rows[0].reply;
const who = pilot=>db.query("select set_config('request.jwt.claim.sub',$1,false)",[pilot]);
const start = () => call('reserve',{tickets,stages});
const finish = (ss,raw=6000)=>({ss,ticket:tickets[ss-1],total_ms:raw+1000,
  run:{mode:'DefaultRally',start_observed:true,stage_id:road,car_id:'Skoda',raw_time_ms:raw,
       penalty_ms:1000,result_hash:String(ss).repeat(64)}});
try {
  await db.exec(`create schema auth; create role anon; create role authenticated;
    create table public.rally_events(id uuid primary key,owner_id uuid,title text,starts_at timestamptz,cars text[]);
    create table public.rally_organizers(pilot_id uuid);
    create table public.pilots(id uuid primary key,display_name text,name_chosen boolean);
    create table public.rally_entries(event_id uuid,pilot_id uuid,car text,status text);
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql as $$
    select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;`);
  await db.exec(await readFile(new URL('./native-weekend.sql',import.meta.url),'utf8'));
  await db.query("insert into auth.users values ($1),($2),($3)",[a,b,c]);
  async function seed() {
    await db.query("insert into public.rally_events values ($1,$2,'Private test',now()-interval '1 hour',array[$3::text])",[event,a,stages[0].car]);
    await db.query("insert into public.rally_organizers values ($1)",[a]);
    await db.query("insert into public.pilots values ($1,'First',true),($2,'Second',true),($3,'Denied',true)",[a,b,c]);
    await db.query("insert into public.rally_entries values ($1,$2,$4,'approved'),($1,$3,$4,'approved'),($1,$5,$4,'pending')",[event,a,b,stages[0].car,c]);
    await who(b);
    await db.exec('set role authenticated');
    await assert.rejects(call('publish',{stages}));
    await who(a);
    if (!process.argv.includes('--pipe')) {
      assert.equal((await call('publish',{stages})).published,true);
      await assert.rejects(call('publish',{stages:stages.toReversed()}));
    }
    await db.exec('reset role');
    await who('');
  }
  if (process.argv.includes('--pipe')) {
    console.log(JSON.stringify({event,pilot:a}));
    for await (const line of createInterface({input:process.stdin})) {
      const payload=JSON.parse(line);
      try {
        if(payload.seed) {
          stages=payload.seed;
          await seed();
          await who(a);
          await db.exec('set role authenticated');
          console.log('{}');
        } else console.log(JSON.stringify(await call(payload.action,payload)));
      } catch { console.log('{"error":"rejected"}'); }
    }
  } else {
    await seed();
    await db.exec('set role anon');
    await assert.rejects(call('list'));
    await db.exec('set role authenticated');
    await assert.rejects(call('list'));
    await who(c);
    assert.deepEqual((await call('list')).events,[]);
    await assert.rejects(call('route',{pilot:a}));
    await who(a);
    await assert.rejects(db.query("select * from acr_weekend_v2.seats"));
    assert.equal((await call('list')).events[0].id,event);
    assert.deepEqual((await call('route')).stages,stages);
    await assert.rejects(call('reserve',{stages:stages.toReversed(),tickets}));
    await assert.rejects(call('reserve',{stages,tickets:[tickets[0],tickets[0]]}));
    await assert.rejects(call('finish',finish(1)));
    assert.deepEqual(await start(),await start());
    await assert.rejects(call('reserve',{stages,tickets:tickets.toReversed()}));
    await assert.rejects(call('finish',finish(2)));
    await assert.rejects(call('finish',{...finish(1),total_ms:6000}));
    await assert.rejects(call('finish',{...finish(1),run:{...finish(1).run,mode:'DefaultFreePractice'}}));
    const ss1 = await call('finish',finish(1));
    assert.deepEqual(ss1,await call('finish',finish(1)));
    await assert.rejects(call('finish',finish(1,6100)));
    await assert.rejects(start());
    assert.deepEqual((await call('standings')).standings,[]);
    await assert.rejects(call('finish',{...finish(2),run:finish(1).run}));
    await call('finish',finish(2,7000));
    await who(b);
    await start();
    await call('finish',finish(1));
    await call('finish',finish(2));
    const board=(await call('standings')).standings;
    assert.deepEqual(board.map(p=>p.total_ms),[14000,15000]);
    assert.deepEqual(Object.keys(board[0]).sort(),['name','place','stages','total_ms']);
    await db.exec("reset role; update acr_weekend_v2.events set closes=now(); set role authenticated");
    await who(a);
    assert.deepEqual(await call('finish',finish(1)),ss1);
    console.log('PASS native SQL access, order, reservations, retries, two drivers and standings');
  }
} finally { await db.close(); }
