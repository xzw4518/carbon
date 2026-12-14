const {runSuite,chromium,CHROME}=require('./check-ui.cjs');
const assert=require('node:assert/strict');
const base='http://127.0.0.1:18088/app/';
if(process.env.APP_URL!==base)throw Error('仅用于本机隔离测试');
const widths=[1440,768,390,360];
async function measure(page,key,root) {
  await page.waitForSelector(root);
  const sizes=[];
  for (const width of widths) {
    await page.setViewportSize({width,height:width===1440?940:820});
    await page.waitForTimeout(220);
    const m=await page.evaluate(sel=>{
      const v=document.querySelector(sel);
      const visible=n=>n.getClientRects().length&&n.clientWidth;
      const controls=[...v.querySelectorAll('input,select,textarea,button')].filter(visible);
      const tables=[...v.querySelectorAll('table')].filter(visible);
      return {width:document.documentElement.scrollWidth,
        fonts:[...new Set(controls.map(n=>getComputedStyle(n).fontFamily))].filter(f=>f!==getComputedStyle(document.body).fontFamily),
        clipped:controls.filter(n=>n.tagName==='BUTTON'&&n.scrollWidth>n.clientWidth+4).map(n=>n.innerText.slice(0,12)),
        tables:tables.length,overflow:tables.filter(n=>n.parentElement.scrollWidth>n.parentElement.clientWidth+1).length,
        inner:Math.max(v.scrollWidth-v.clientWidth,...[...v.querySelectorAll('.card,.card-body,.drawer-body,.modal-body,.field,.toolbar,.page-head,.filters,.grid')].filter(visible).map(n=>n.scrollWidth-n.clientWidth))};
    },root);
    if(m.width>width+1 || m.inner>4) console.log('overflow',key,width,await page.evaluate(sel=>[...document.querySelectorAll(sel+' *')].filter(n=>n.clientWidth>0 && n.scrollWidth>n.clientWidth+4 && getComputedStyle(n).overflowX==='visible').slice(-8).map(n=>n.tagName+'.'+n.className+' '+n.clientWidth+'/'+n.scrollWidth+' '+n.textContent.trim().slice(0,10)).join(';'),root));
    sizes.push(m);
    if(process.env.SHOTS && process.env.SHOTS.split(',').includes(key) && width===390)
      await page.screenshot({path:'platform/backend/target/visual-'+key+'.png'});
  }
  console.log(key,JSON.stringify(sizes.map(m=>m.width)),sizes[2].tables,sizes[2].overflow,[...new Set(sizes.flatMap(m=>m.fonts))].join('|'),sizes.flatMap(m=>m.clipped).join(','),Math.max(...sizes.map(m=>m.inner)));
  if(sizes.some((m,i)=>m.width>widths[i]+1 || m.clipped.length || m.inner>4 || m.fonts.length)) process.exitCode=1;
  if(process.env.VISUAL_LOG)require('node:fs').appendFileSync(process.env.VISUAL_LOG,JSON.stringify({key,sizes})+'\n');
}
const paths=["#/home","#/enterprise/info","#/group/overview","#/carbon-emission/quota/list","#/carbon-product/product/list","#/carbon-output/production-value/list","#/carbon-output/total-value/list","#/carbon-computation/calculation-complete/list","#/carbon-footprint/product-footprint/list","#/carbon-footprint/product-footprint-analysis/index","#/carbon-footprint/supplier-footprint/list","#/carbon-footprint/supplier-footprint-analysis/index","#/carbon-asset/asset/list","#/carbon-asset/ccer/list","#/carbon-asset/trade/list","#/carbon-verify/evidence/list","#/carbon-verify/report/list","#/carbon-report/calculation-report/query","#/carbon-report/product-footprint-report/query","#/carbon-analysis/energy-consumption-query/index","#/carbon-report/energy-utilization-report/query","#/carbon-analysis/energy-strategy-recommend/index","#/carbon-analysis/energy-efficiency-benchmarking/index","#/carbon-analysis/energy-usage-management/index","#/carbon-analysis/carbon-quota-calculation/index","#/carbon-analysis/energy-structure-analysis/index","#/carbon-analysis/energy-balance/index","#/carbon-monitor","#/carbon-facility/facility/list","#/carbon-facility/device/list","#/carbon-facility/device-data/list","#/common-warning/event/list","#/common-warning/setting/list","#/common-warning/record/list","#/carbon-economize/renovation-project/list","#/carbon-economize/management-situation/list","#/system/users","#/system/roles","#/system/tenant","#/system/audit","#/platform/overview","#/platform/tenants","#/platform/audit"];
async function common(page){
  const unauth=await page.context().browser().newPage();
  try {
    await unauth.goto(base);
    await measure(unauth,'01','.auth-card');
    await unauth.locator('#auth-tabs button').last().click();
    await measure(unauth,'01sms','.auth-card');
    await unauth.goto(new URL('/console',base).href);
    await measure(unauth,'51','#loginMask .card');
  } finally {await unauth.close()}
  await page.waitForFunction(()=>window.__pagesReady && document.querySelector('#view .card'));
  await page.click('#avatar');await page.click('#um-switch');
  await measure(page,'02','.toast,.overlay .modal-body');
  await page.keyboard.press('Escape');
  await page.click('#avatar');await page.click('#um-pwd');
  await measure(page,'03','.modal-body');
  await page.keyboard.press('Escape');
  await page.setViewportSize({width:1440,height:940});
  await page.fill('#global-search','配额');
  await page.waitForSelector('.search-options');
  assert.ok((await page.locator('.search-options').innerText()).includes('配额'));
  await page.keyboard.press('Escape');
  await measure(page,'04','.top');
  await page.click('#btn-bell');await measure(page,'05','.modal-body,.drawer-body');
  await page.keyboard.press('Escape');
  await page.evaluate(()=>location.hash='#/test-invalid');
  await page.waitForSelector('[data-return-home]');
  await measure(page,'07','#view');
}
async function main(page){
 const platform=process.argv.includes('platform');
 await page.waitForFunction(()=>window.__pagesReady);
 page.on('pageerror',e=>{console.error(e.message);process.exitCode=1});
 for(const [idx,hash] of paths.entries()){
   const id=idx+8;
   if((id>=48)!==platform)continue;
   if(process.env.ONLY&&!process.env.ONLY.split(',').includes(String(id)))continue;
   await page.setViewportSize({width:1440,height:940});
   await page.evaluate(h=>location.hash=h,hash);
   await page.waitForTimeout(610);
   if(id!==35)assert.ok(!(await page.locator('#view').innerText()).includes('没有该功能的访问权限'),hash);
   await measure(page,String(id),'#view');
   const trigger=({8:'#btn-settings',11:'[data-bdec-department]',13:'#g-new',16:'[data-green-import]',18:'[data-sa-new]',29:'[data-se-strategy-basis]',34:'[data-eb-detail]',37:'[data-device-view]:enabled',40:'#w-new',43:'[data-view]',47:'[data-au-open]',49:'#t-new'})[id];
   if(trigger&&await page.locator(trigger+':visible').count()){
     await page.locator(trigger+':visible').first().click();
     await page.waitForTimeout(400);
     if(await page.locator('.modal-body,.drawer').count()){
       await measure(page,id+'Dialog','.modal-body,.drawer');
       await page.keyboard.press('Escape');
       await page.waitForTimeout(250);
     }
   }
 }
}
async function legacy(page){
  // 隔离种子没有已算期间和审计行，使用页面自己的渲染逻辑展示只读样例。
  await page.route(/\/api\/(accounting-periods\/\d{4}-\d{2}|audit-logs\?.*)$/,async route=>{
    const response=await route.fetch();
    const json=await response.json();
    if(route.request().url().includes('audit-logs')) {
      json.body={total:1,rows:[{loggedAt:'2026-11-01T00:00:00',entity:'alert_record_long_audit_entry',entityId:'123456',action:'create_record_snapshot',actor:'test-long-operator',beforeJson:'—',afterJson:'A'.repeat(500)}]};
    }else{
      Object.assign(json.body,{status:'approved',calcVersion:225,version:1,scope1:31.93,scope2:57.99,total:89.92,lines:[{deviceName:'空压机 A1',activity:51.2,activityUnit:'MWh',factorValue:0.5617,emission:28.759,scopeType:'scope2'}]});
    }
    await route.fulfill({response,json});
  });
  await page.goto(new URL('/console',base).href);
  await page.waitForSelector('#loginMask',{state:'hidden'});
  for(const tab of ['reading','accounting','facility','audit','overview','output','verify','analysis','org']){
    await page.click('[data-tab="'+tab+'"]');
    await page.waitForTimeout(570);
    if(tab==='accounting'||tab==='audit')await page.waitForSelector('#tab-'+tab+' tbody tr');
    await measure(page,tab,'#tab-'+tab);
    if(['reading','accounting','facility','audit'].includes(tab)){
      const region=page.locator('#tab-'+tab+' .table-wrap:has(table)').first();
      assert.ok(await region.evaluate(el=>el.scrollWidth>el.clientWidth));
      if(tab==='audit'){
        const before=await region.evaluate(el=>el.scrollWidth);
        await page.locator('#auTable summary').first().press('Enter');
        assert.equal(await region.evaluate(el=>el.scrollWidth),before);
      }
      const last=region.locator('tbody tr:first-child :is(button,summary)').last();
      if(await last.count()){
        await last.focus();
        await page.waitForTimeout(250);
        assert.ok(await last.evaluate(n=>n.getBoundingClientRect().right<=innerWidth));
      }else{
        await region.evaluate(el=>el.scrollLeft=el.scrollWidth);
      }
      assert.ok(await region.evaluate(el=>el.scrollLeft>0));
      if(tab==='audit')assert.ok(await page.locator('#auTable details').first().evaluate(d=>d.open));
    }
    if(tab==='verify'||tab==='facility'||tab==='reading'){
      await page.click(tab==='verify'?'#vfNew':tab==='facility'?'#fcNew':'#rImport');
      await page.waitForSelector('#modalBody');
      await measure(page,tab+'Dialog','#modalBody');
      await page.click('#modalBody [data-close]');
    }
  }
}
(async()=>{
const browser=await chromium.launch({headless:true,executablePath:CHROME});
try {await runSuite(browser,'visual',process.argv.includes('common')?common:process.argv.length>2?main:legacy);}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
