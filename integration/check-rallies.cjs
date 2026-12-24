// Run with Playwright and Edge. Only fictional responses and local UI files are used.
const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const path=require("node:path");

(async()=>{
  const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||"msedge"});
  try {
    const page=await browser.newPage({viewport:{width:1240,height:820}});
    const errors=[];
    page.setDefaultTimeout(4500);
    page.on("pageerror",e=>errors.push(e.message));
    const account={signed_in:true,name_chosen:true,name:"Cam Vega",id:"fixture"};
    const now=Date.now(), date=h=>new Date(now+h*3600000).toISOString();
    const base={title:"Sierra del Sol",id:"1",code:"code",stage_count:2,distance_m:15480,
      starts_at:date(-4),closes_at:date(26),capacity:32,taken:18};
    const events=[base,{...base,id:"2",code:"two",title:"Forest Run • Wales",approval:true,stage_count:4,
      starts_at:date(48),closes_at:date(72),distance_m:38600,taken:9},
      {...base,id:"3",title:"Closed fixture",closes_at:date(-1)},
      {...base,id:"4",title:"Full fixture",taken:base.capacity}];
    const stages=["El Habal","Pánuco"].map((stage_name,i)=>({stage_name,stage:"stage"+i,weather:"clear",
      car_name:"Hyundai i20 N Rally2",start_clock:"08:05",wetness_percent:0,snow_percent:0}));
    const event={title:base.title,id:"local",championship:base.id,opens:base.starts_at,closes:base.closes_at,
      stages,attempts:[],native_online:true,joined:true};
    const state={language:"en",history:[],status:"game_closed",auto_capture:true,practice:true,installed_rallies:true,account};
    const local=[], calls=[];
    let missing=false, pending=false;
    function practice(body){
      calls.push(body.op);
      switch(body.op){
        case "permissions":return {launcher:true};
        case "overview":return {events:local};
        case "directory":return {events};
        case "invitation":return {event:base.id,approval:base.approval,stages,closes:base.closes_at,cars:{
          Skoda:{category:"Rally2",name:"Škoda Fabia RS Rally2"},Hyundai:{category:"Rally2",name:stages[0].car_name}}};
        case "register":
          assert.deepEqual(body,{op:"register",account:"fixture",code:"code",car:"Hyundai",accepted:true});
          Object.assign(base,{status:pending?"pending":"approved",car:stages[0].car_name});
          return {registered:true};
        case "check_invitation":return {adapter:true,ready:!missing,car_ready:true,car:base.car,build:"26756580",
          roads:stages.map(s=>({installed:!missing,id:s.stage,name:s.stage_name}))};
        case "enter_invitation":local.push(event);return {event:event.id};
        case "weekend":
          assert.equal(body.event,event.id);
          base.started=true;
          event.weekend=true;
          event.attempts=[{state:"driving",ss:1}];
          return {};
        case "standings":
          return {standings:base.finished?[
            {place:1,name:"Ada Ruiz",car_name:"Škoda Fabia RS Rally2",total_ms:511231},
            {place:2,name:account.name,car_name:base.car,total_ms:513504},
            {place:3,name:"Marc Torres",car_name:base.car,total_ms:521097}
          ]:[]};
        default:throw Error(body.op);
      }
    }
    await page.route("**/*",async route=>{
      const req=route.request(), url=new URL(req.url());
      assert.equal(url.hostname,"127.0.0.1");
      const file=url.pathname;
      if(!file.startsWith("/api/"))return route.fulfill({path:path.join(__dirname,"../records/ui",file==="/"?"/index.html":file)});
      const body=req.postDataJSON();
      if(file==="/api/auto")state.auto_capture=body.enabled;
      assert.notEqual(file,"/api/auth/logout","Opening the driver menu must not sign out");
      if(file==="/api/language")state.language=body.language;
      const json=file==="/api/state"?state:file==="/api/practice"?practice(body):file==="/api/account"?account:{};
      return route.fulfill({json});
    });
    const button=name=>page.getByRole("button",{name,exact:true}).first();
    async function snap(name) {
      await page.evaluate(async()=>{
        await document.fonts.ready;
        await Promise.all(document.getAnimations().map(a=>a.finished.catch(()=>{})));
      });
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      if(process.env.SCREENSHOTS)await page.screenshot({path:path.join(process.env.SCREENSHOTS,name+".png"),fullPage:true});
    }
    await page.goto("http://127.0.0.1:4321/");
    await button("Choose car").waitFor();
    assert.equal(await page.locator("aside,nav,footer,#connection-label,#auto-toggle,#compact-button,#view-session,#view-history,#view-championships").count(),0);
    assert.doesNotMatch(await page.locator("body").innerText(),/Waiting for ACR|ACR Labs|Rally website|Refresh|Closed fixture|Full fixture/i);
    assert.equal(await page.locator(".grid-entry").count(),2);
    await page.locator(".profile").click();
    await page.locator("#driver-account[open]").waitFor();
    assert(await page.locator("#timing-pref").isChecked());
    await page.locator("#driver-account .dialog-close").click();
    await snap("calendar");
    await page.setViewportSize({width:940,height:720});
    await page.selectOption("#language-select","es");
    await button("Elegir coche").waitFor();
    await snap("calendario");
    await page.selectOption("#language-select","en");
    await button("Choose car").click();
    await page.locator("dialog select").selectOption("Hyundai");
    assert(await button("Join rally").isDisabled());
    await page.locator(".entry-rules input").check();
    await snap("entry");
    await button("Join rally").click();
    await button("Launch game").waitFor();
    assert(!calls.includes("weekend"));
    await page.locator(".pr-summary").waitFor();
    await snap("start");
    assert.doesNotMatch(await page.locator("body").innerText(),/Locked|00:00\.000|0% wet|0% snow|Waiting for ACR/);
    state.auto_capture=false;
    await button("Enable timing").click();
    await button("Launch game").waitFor();
    assert(state.auto_capture);
    state.connected=true;
    await page.getByText("Close ACR before launching this rally.").waitFor();
    assert.equal(await button("Launch game").count(),0);
    state.connected=false;
    await button("Launch game").waitFor();
    assert(!calls.includes("weekend"));
    await button("Leaderboard").click();
    await page.getByText("No finishers yet.").waitFor();
    await button("Close").click();
    await button("Launch game").click();
    await button("Cancel").click();
    assert(!calls.includes("weekend"));
    await button("Launch game").click();
    await button("Use my start").click();
    await button("Retire…").waitFor();
    assert.equal(calls.filter(c=>c==="weekend").length,1);
    event.attempts=[{state:"finished",ss:1,total:256000,raw:256000,penalty:0,receipt:"abc"},
      {state:"finished",ss:2,total:257504,raw:252504,penalty:5000}];
    await button("Retry submission").waitFor();
    assert.equal(await page.locator(".finish-board").count(),0);
    event.attempts[1].receipt="def";
    base.finished=true;
    await page.locator(".my-result").waitFor();
    assert.equal(await page.locator(".my-result td").last().innerText(),"+00:02.273");
    await page.setViewportSize({width:1240,height:925});
    await snap("leaderboard");
    await button("← All rallies").click();
    await button("Leaderboard").click();
    await page.locator(".my-result").waitFor();
    await page.selectOption("#language-select","es");
    await page.getByText("Cam Vega · Tú").waitFor();
    await snap("clasificacion");
    // Guest selection should survive the external Discord sign-in round trip.
    local.length=0;
    event.attempts=[];
    Object.assign(base,{started:false,finished:false,status:null,approval:true,car:null});
    state.language="en";
    state.account={signed_in:false};
    await page.addInitScript(()=>{
      window.chrome.webview={postMessage(){},addEventListener(){},removeEventListener(){}};
    });
    await page.reload();
    await button("Choose car").click();
    await page.locator("dialog select").selectOption("Hyundai");
    await page.locator("dialog").getByRole("button",{name:"Sign in with Discord"}).click();
    state.account=account;
    await button("Request entry").waitFor();
    assert.equal(await page.locator("dialog select").inputValue(),"Hyundai");
    pending=true;
    await page.locator(".entry-rules input").check();
    await button("Request entry").click();
    await page.getByText("Awaiting approval",{exact:true}).waitFor();
    assert.equal(await button("Launch game").count(),0);
    missing=true;
    base.status="approved";
    await button("Refresh").click();
    await button("Prepare rally").click();
    await button("Check again").waitFor();
    assert.equal(calls.filter(c=>c==="enter_invitation").length,1);
    missing=false;
    await button("Check again").click();
    await button("Launch game").waitFor();
    assert.equal(calls.filter(c=>c==="weekend").length,1);
    assert.deepEqual(errors,[]);
    console.log("PASS: rally-only shell, profile, timing, bilingual calendar, registration, preparation, single start, pending result and leaderboard");
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
