// Local UI only. Exercise long calendars and both board surfaces without real accounts.
const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const path=require("node:path");
const names=["Ada Ruiz","Jamie Park","Diego Santos","Sofia Martin","Luis Ramos","Elena Silva",
  "Max Hoffmann","Bea Vidal","Tom Keller","Jon Soto","Mika Lee","Maya Novak","Eric Perry",
  "Isabel Paz","Rafa Reyes","Sam Kim","Nico Guerra","Emma Lopez","Pablo Cano","Ian Morgan",
  "Alex Peña","Jo Torres","Ana Cox","Marc Ortega"];
const cars=["Škoda Fabia RS Rally2","Hyundai i20 N Rally2"];
const account={name:"Cam Vega",id:"me",signed_in:true,name_chosen:true};
const state={account,language:"en",history:[],status:"game_closed",auto_capture:true,practice:true,installed_rallies:true};
const date=h=>new Date(Date.now()+h*3600000).toISOString();
const events=["Sierra del Sol","Rally das Flores","Valle de Oro","Mountain Pass","Bosque de Niebla",
  "North Coast Rally","El Habal Sprint","Pánuco at Dawn","Midnight Run","Desert Rally"].map((title,i)=>({
  id:String(i),code:"event"+i,title,stage_count:2+i,distance_m:15480+i*2130,
  starts_at:date(i-5),closes_at:date(14+6*i),taken:24-i,capacity:32,approval:i%3===1
}));
const local={id:"local",championship:"0",title:events[0].title,opens:events[0].starts_at,closes:events[0].closes_at,
  joined:true,native_online:true,weekend:true,stages:["El Habal","Pánuco"].map(stage_name=>({
    stage_name,stage:"road",weather:"clear",car_name:cars[1],start_clock:"08:05",wetness_percent:0,snow_percent:0
  })),attempts:[]};
let standings=[];
function populate(n) {
  const own=Math.floor(n*.67);
  standings=Array.from({length:n},(_,i)=>{
    const total=511231+i*1703;
    const mine=i===own;
    return {place:i+1,pilot_id:mine?account.id:"p"+i,name:mine?account.name:names[i]||"Driver "+(i+1),
      car_name:mine?cars[1]:cars[i%2],total_ms:total,
      stages:[{ss:1,total_ms:253000,penalty_ms:0},{ss:2,total_ms:total-253000,penalty_ms:5000}]};
  });
  local.attempts=standings[own].stages.map(s=>({state:"finished",ss:s.ss,receipt:"demo",
    total:s.total_ms,raw:s.total_ms-s.penalty_ms,penalty:s.penalty_ms}));
  Object.assign(events[0],{taken:n,capacity:Math.max(32,n),status:"approved",car:cars[1],started:true,finished:true});
}
(async()=>{
  const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||"msedge"});
  try{
    const page=await browser.newPage({viewport:{width:1280,height:720}});
    page.setDefaultTimeout(5000);
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    await page.route("**/*",route=>{
      const request=route.request(),url=new URL(request.url());
      assert.equal(url.hostname,"127.0.0.1");
      const file=url.pathname;
      if(!file.startsWith("/api/"))return route.fulfill({path:path.join(__dirname,"../records/ui",file==="/"?"/index.html":file)});
      const payload=request.postDataJSON();
      const responses={permissions:{},directory:{events},overview:{events:events[0].finished?[local]:[]},
        invitation:{event:"0",standings},standings:{standings}};
      if(file==="/api/language")state.language=payload.language;
      return route.fulfill({json:file==="/api/state"?state:file==="/api/account"?account:
        file==="/api/practice"?responses[payload.op]:{}});
    });
    const snap=async name=>{
      if(!process.env.SCREENSHOTS)return;
      await page.evaluate(async()=>{await document.fonts.ready;await Promise.all(document.getAnimations().map(a=>a.finished.catch(()=>{})))});
      await page.screenshot({path:path.join(process.env.SCREENSHOTS,name+".png")});
    };
    await page.goto("http://127.0.0.1:4321/");
    await page.locator(".grid-entry").last().waitFor();
    const fullyVisible=()=>page.locator(".grid-entry").evaluateAll(list=>list.filter(e=>e.getBoundingClientRect().bottom<=innerHeight).length);
    assert(await fullyVisible()>=8);
    await snap("calendar");
    await page.selectOption("#language-select","es");
    await page.getByText("Elegir coche",{exact:true}).first().waitFor();
    await snap("calendario");
    state.language="en";
    const board=page.locator(".results-content");
    const metrics=()=>board.evaluate(el=>{
      const box=el.getBoundingClientRect(), head=el.querySelector("th").getBoundingClientRect();
      const rows=[...el.querySelectorAll(".driver-row")];
      const visible=rows.filter(r=>r.getBoundingClientRect().top>=head.bottom && r.getBoundingClientRect().bottom<=box.bottom);
      return {visible:visible.length,first:visible[0]?.dataset.driver,top:el.scrollTop,
        header:Math.round(head.top-box.top),row:rows[0].offsetHeight,
        width:el.scrollWidth-el.clientWidth,overflow:el.scrollHeight>el.clientHeight,
        own:visible.some(r=>r.classList.contains("my-result")),pageY:window.scrollY};
    });
    for(const [width,height,n,min] of [[940,720,12,12],[1280,720,24,14],[1366,768,50,16],[1600,900,100,19],[1920,1080,100,24]]){
      populate(n);
      await page.setViewportSize({width,height});
      await page.reload();
      await page.locator(".grid-entry").filter({hasText:"Sierra del Sol"}).getByText("Leaderboard").click();
      await board.locator(".my-result").waitFor();
      assert.equal(await board.locator(".driver-row").count(),n);
      const initial=await metrics();
      console.log(width,height,n,initial);
      assert(initial.own && initial.visible>=min && initial.row===32 && initial.width===0 && initial.pageY===0);
      assert.equal(initial.overflow,n>12);
      if(n===24)await snap("leaderboard");
      if(n===12)continue;
      await board.focus();
      await page.keyboard.press("Home");
      await page.waitForFunction(()=>document.querySelector(".results-content").scrollTop===0);
      await board.hover();
      await page.mouse.wheel(0,192);
      await page.waitForFunction(()=>document.querySelector(".results-content").scrollTop>0);
      const scrolled=await metrics();
      assert.equal(scrolled.header,1);
      assert.equal(scrolled.pageY,0);
      const selected=board.locator(".driver-row").nth(8);
      await selected.click();
      await page.getByText(/Includes \+00:05.000/).waitFor();
      assert.equal(await board.locator('[aria-expanded="true"]').count(),1);
      const before=await metrics();
      standings.unshift({...standings[0],name:"New leader",pilot_id:"new",total_ms:500000});
      standings.forEach((r,i)=>r.place=i+1);
      await page.locator(".finish-board .secondary-button").click();
      await board.getByText("New leader").waitFor({state:"attached"});
      assert.equal((await metrics()).first,before.first);
      assert.equal(await board.locator('[aria-expanded="true"]').count(),1);
      await board.focus();
      await page.keyboard.press("End");
      await page.waitForFunction(()=>{
        const el=document.querySelector(".results-content");
        return el.scrollHeight-el.scrollTop<=el.clientHeight+1;
      });
      assert.equal((await metrics()).header,1);
      await page.waitForFunction(n=>document.querySelector(".result-count").textContent.endsWith(n+" / "+n),n+1);
      await page.locator(".jump-result").click();
      assert((await metrics()).own);
    }
    populate(24);
    await page.setViewportSize({width:1280,height:720});
    await page.selectOption("#language-select","es");
    await page.getByText("Cam Vega · Tú").waitFor();
    await snap("clasificacion");
    await page.getByText("← Todos los rallies").click();
    Object.assign(events[0],{finished:false,started:false});
    await page.reload();
    await page.locator(".grid-entry").filter({hasText:"Sierra del Sol"}).getByText("Clasificación").click();
    await page.locator("dialog .my-result").waitFor();
    assert((await metrics()).own);
    await board.evaluate(el=>el.scrollTop=el.scrollHeight);
    assert.equal((await metrics()).header,1);
    assert.deepEqual(errors,[]);
    console.log("PASS: scroll, keyboard, stage expansion, anchored refresh, personal jump and calendar dialog");
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
