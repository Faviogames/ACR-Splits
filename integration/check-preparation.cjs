// Requires Playwright, a local preview_driver and a freshly approved entry.
const {chromium}=require('playwright');
const {readFileSync}=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const port=Number(process.env.SPLITS_PREVIEW_PORT||4318);
const profile='WeekendPreview0'+(port===4318?'':'-'+port);
const {origin,token}=JSON.parse(readFileSync(path.join(process.env.LOCALAPPDATA,'ACRSplits',profile,'runtime.json')));
assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);
(async()=>{
 const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL,headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1240,height:925}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(30000);
  const click=name=>page.getByRole('button',{name,exact:true}).first().click();
  const capture=async name=>{
   if(process.env.SCREENSHOTS)await page.screenshot({path:path.join(process.env.SCREENSHOTS,name+'.png')});
  };
  await page.goto(origin+'/#'+token);
  await page.locator('#practice-nav').click();
  await page.locator('#upcoming-rallies button').first().click();
  await page.getByText(/Verified calendar/).waitFor();
  await capture('check-en');
  await click('Cancel');
  await page.locator('#language-select').selectOption('es');
  await click('Rallies en línea');
  await page.locator('dialog').getByRole('button',{name:'Preparar rally'}).first().click();
  await page.getByText(/Calendario verificado/).waitFor();
  await capture('check-es');
  await click('Ver detalles del rally');
  await page.getByRole('button',{name:'Iniciar rally',exact:true}).first().waitFor();
  await capture('ready-es');
  await page.locator('#language-select').selectOption('en');
  await click('Start rally');
  await page.getByRole('button',{name:'Use my start',exact:true}).waitFor();
  await click('Cancel');
  await page.getByText(/Launch ACR from Rallies/).waitFor();
  await capture('ready-en');
  assert.deepEqual(errors,[]);
  console.log('PASS approved entry, bilingual checks, preparation and cancelled confirmation');
 }finally{await browser.close()}
})().catch(e=>{console.error(String(e).replaceAll(token,'[private]'));process.exitCode=1});
