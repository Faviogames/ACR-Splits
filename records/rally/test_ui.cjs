// Optional fixture. Requires Playwright and Edge. Never talks to a real API.
const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const path=require("node:path");
(async()=>{
  const browser=await chromium.launch({channel:"msedge",headless:true});
  try {
    for(const language of ["en","es"]){
      const page=await browser.newPage({viewport:{width:900,height:670}});
      page.setDefaultTimeout(3000);
      await page.setContent('<div id="view-practice"></div><div id="practice-nav"></div>');
      await page.evaluate(language=>{
        window.AppI18n={language};
        window.$=id=>document.getElementById(id);
        window.championshipAccount=()=>"test";
        window.currentView="practice";
        window.calls=[];
        window.setup="install";
        window.chrome.webview=new EventTarget();
        window.chrome.webview.postMessage=({action})=>calls.push(action);
        window.api=async (url,{op})=>{
          calls.push(op);
          if(op!=="check_invitation")throw Error("Unexpected reservation");
          if(setup==="game")throw Error(setup);
          const ready=setup==="ready";
          return {setup,adapter:ready,car_ready:true,car:"Fabia",roads:[{id:"test",name:"Gold Hill",installed:true}],ready,build:"26756580"};
        };
      },language);
      await page.addScriptTag({path:path.resolve(__dirname,"../ui/practice.js")});
      await page.evaluate(()=>{
        practiceUI.refresh({practice:true,installed_rallies:true});
        practiceUI.onlineButton({version:3,title:"Test",id:"test"}).click();
      });
      const setup=page.locator(".pr-checklist button");
      const enter=page.locator("dialog > button").last();
      assert(await enter.isDisabled());
      await setup.click();
      assert(await setup.isDisabled());
      const reply=status=>page.evaluate(status=>{
        if(status==="ready")window.setup=status;
        chrome.webview.dispatchEvent(new MessageEvent("message",{data:{action:"rallySetup",status}}));
      },status);
      await reply("cancelled");
      assert(await enter.isDisabled());
      await setup.click();
      await reply("ready");
      assert(await enter.isEnabled());
      assert.deepEqual(await page.evaluate(()=>calls),["check_invitation","setupRally","check_invitation","setupRally","check_invitation"]);
      assert(!(await page.locator("dialog").innerText()).includes("Quick Drive"));
      await page.close();
    }
    console.log("PASS EN/ES setup, cancel, verify and no reservation");
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
