// 只在隔离 dev 库运行，使用现有测试工具登录。
const assert = require('node:assert/strict');
if (process.env.APP_URL !== 'http://127.0.0.1:18088/app/') throw Error('仅用于 18088 隔离内存库');
const { runSuite, chromium, CHROME } = require('./check-ui.cjs');

async function verify(page) {
  page.setDefaultTimeout(9000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const go = async path => page.evaluate(target => { location.hash = target; }, '#/' + path);
  const intensity = 'carbon-report/energy-utilization-report/query';
  const energy = 'carbon-analysis/energy-consumption-query/index';
  const november = '?from=2026-11&to=2026-11';
  const ledger = page.locator('[data-ledger-check]');
  await page.waitForFunction(() => window.__pagesReady);
  const carbon = 'carbon-analysis/energy-usage-management/index';
  await go(carbon + '?from=2026-09&to=2026-11');
  const view = page.locator('#view');
  await view.getByText('2026-09 ~ 2026-11', {exact:true}).first().waitFor();
  assert.equal(await view.locator('[data-rp]').getAttribute('data-from'), '2026-09-01');
  assert.equal(await view.locator('[data-rp]').getAttribute('data-to'), '2026-11-30');
  const carbonText = await view.innerText();
  assert.match(carbonText,/分别保留两位小数/);
  const totals = [...carbonText.matchAll(/([\d.]+)\s*tCO2e/g)].slice(0,3).map(m => Math.round(Number(m[1])*100));
  assert.equal(totals.length,3);
  assert.ok(Math.abs(totals[0]-totals[1]-totals[2])<=1, totals.join(','));
  console.log('排放总量、范围一、范围二（百分之一吨）',totals);
  await go(carbon + november);
  await view.getByText('2026-11 ~ 2026-11', {exact:true}).first().waitFor();
  await page.click('#a-query');
  assert.ok(!page.url().includes('from='));
  await go('carbon-analysis/energy-efficiency-benchmarking/index' + november);
  await view.getByText(/产品单耗按产值分摊能耗估算/).first().waitFor();
  console.log('PASS 排放跨期、同页换月、手动查询清除链接和对标口径');
  await go('carbon-asset/ccer/list');
  const tradeLink = view.locator('a[href*="trade/list?assetId="]').first();
  await tradeLink.waitFor();
  const asset = (await tradeLink.getAttribute('href')).split('assetId=')[1];
  assert.match(await view.innerText(), /资产状态/);
  const linkedTrades = page.waitForResponse(r=>r.url().includes('/carbon-trades?') && new URL(r.url()).searchParams.get('assetId') === asset);
  await tradeLink.click();
  const result = await (await linkedTrades).json();
  const rows = result.body.rows;
  assert.ok(rows.length > 0);
  assert.ok(rows.every(row => String(row.assetId) === asset));
  await view.getByText(/仅显示资产 AS-/).waitFor();
  const reset = page.waitForResponse(r=>r.url().includes('/carbon-trades?') && !r.url().includes('assetId='));
  await page.click('#g-reset');
  await reset;
  await view.locator('[data-view]').first().click();
  assert.match(await page.locator('.modal-body').innerText(), /资产 AS-/);
  await page.keyboard.press('Escape');
  console.log('PASS 信用资产按编号联查、重置及交易详情',rows.length);
  for (const kind of ['report','evidence']) {
    await go('carbon-verify/' + kind + '/list');
    await view.locator('[data-dl]:disabled').first().waitFor();
    await view.locator('[data-view]').first().click();
    assert.match(await page.locator('.modal-body').innerText(), /未登记附件|未上传附件/);
    await page.keyboard.press('Escape');
  }
  await page.route(/\/third-party-reports\?/, async route => {
    const response = await route.fetch();
    const json = await response.json();
    json.body.rows[0].file = {id:93, name:'核查报告.pdf'};
    await route.fulfill({response,json});
  });
  await go('carbon-verify/report/list');
  await view.getByText(/核查报告\.pdf/).first().waitFor();
  await view.locator('[data-view]').first().click();
  await page.locator('[data-source-file="93"]').waitFor();
  await page.keyboard.press('Escape');
  await go('carbon-facility/device/list');
  await view.locator('[data-device-view]:enabled').first().click();
  await page.locator('[data-last-reading]').filter({hasText:'采集时间'}).waitFor();
  await page.keyboard.press('Escape');
  console.log('PASS 缺附件、设备采集时间');
  await page.route(/\/evidences\?/,async route=>{
    const response=await route.fetch();
    const json=await response.json();
    json.body.rows[0].files=[{id:91,name:'长文件名'.repeat(45)+'.pdf'},{id:92,name:'附件二.pdf'}];
    await route.fulfill({response,json});
  });
  await page.setViewportSize({width:390,height:844});
  await go('carbon-verify/evidence/list');
  await view.getByText('选择附件').first().click();
  assert.equal(await page.locator('[data-source-file]').count(),2);
  assert.ok(await page.locator('.modal-body').evaluate(el=>el.scrollWidth <= el.clientWidth+1));
  await page.route('**/files/92/download',route=>route.fulfill({status:503,body:'unavailable'}));
  await page.route('**/files/91/download',route=>route.fulfill({status:200,body:'fixture'}));
  const downloaded = page.waitForEvent('download');
  await page.locator('[data-source-file="91"]').click();
  assert.equal(await (await downloaded).failure(),null);
  await page.locator('[data-source-file="92"]').click();
  await page.getByText(/附件获取失败/).first().waitFor();
  await page.keyboard.press('Escape');
  await page.setViewportSize({width:1440,height:950});
  console.log('PASS 模拟多附件、长文件名窄屏、指定第二份及下载失败提示');
  await go('carbon-output/total-value/list' + november);
  await page.click('button[data-check-output]');
  await ledger.getByText(/产品减全厂/).waitFor();
  const source = await ledger.innerText();
  for (const value of ['1,100.0000', '320.0000', '780.0000', '产品产值汇总', '全厂统计范围']) assert.ok(source.includes(value), source);
  await page.keyboard.press('Escape');
  console.log('PASS 两账对照及产品优先');

  await go('carbon-output/production-value/list' + november);
  const item = page.locator('#g-table tbody tr').filter({ hasText: '精密轴承座' }).first();
  await item.locator('[data-check-output]').click();
  await ledger.getByText(/归属能耗/).waitFor();
  assert.match(await ledger.innerText(), /1,180.0000/);
  const id = (await item.locator('[data-check-output]').getAttribute('data-check-output')).slice(3);
  await page.keyboard.press('Escape');
  await item.getByText('查看单耗').click();
  await page.locator('[data-production-id="' + id + '"].selected').waitFor();
  await page.click('#r-main details summary');
  assert.match(await page.locator('#r-main [data-output-check]').innerText(), /780.0000/);
  await go(intensity + november + '&productionId=999999999');
  await page.getByText(/未找到关联的产品产值记录/).waitFor();
  console.log('PASS 按主键定位、金额一致、失效记录提示');

  await go(energy + '?from=2026-09&to=2026-11');
  await page.click('#view details summary');
  const months = page.locator('[aria-label="月度计量来源"] tbody tr');
  assert.equal(await months.count(), 3);
  const count = await months.evaluateAll(rows => rows.reduce((sum, r) => sum + Number(r.cells[1].innerText), 0));
  const fuels = page.locator('#view a[href*="fuel="]');
  const links = await fuels.evaluateAll(nodes => nodes.map(n => n.getAttribute('href')));
  assert.ok(links.length > 0);
  let total = 0;
  for (const hash of links) {
    const response = page.waitForResponse(r => r.url().includes('/device-readings/page?') && r.url().includes('fuel='));
    await page.evaluate(h => { location.hash = h; }, hash);
    const r = await response;
    const qs = new URL(r.url()).searchParams;
    assert.equal(qs.get('status'), '正常');
    assert.equal(qs.get('from'), '2026-09-01T00:00:00');
    assert.equal(qs.get('to'), '2026-11-30T23:59:59');
    assert.equal(qs.get('fuel'), new URLSearchParams(hash.split('?')[1]).get('fuel'));
    total += (await r.json()).body.total;
  }
  assert.equal(total, count);
  await page.click('#g-reset');
  await page.waitForURL('**/#/carbon-facility/device-data/list');
  await page.locator('[data-linked-fuel]').waitFor({state: 'detached'});
  console.log('PASS 品种与日期联动，纳入读数合计', total, '条');

  const fail = route => route.fulfill({status: 503, body: '{}'});
  const query = /\/analysis\/energy-consumption\?/;
  await page.route(query, fail);
  await go(energy + november);
  await page.waitForSelector('[data-analysis-retry]');
  await page.unroute(query);
  await page.click('[data-analysis-retry]');
  await page.waitForSelector('#view details summary');
  const readings = /\/device-readings\/page\?/;
  await page.route(readings, fail);
  await page.click('#view details summary');
  await months.first().locator('a').click();
  await page.waitForSelector('[data-list-retry]');
  assert.equal(await page.locator('#g-table tbody tr').count(), 0);
  await page.unroute(readings);
  await page.click('[data-list-retry]');
  await page.waitForSelector('#g-table tbody tr');
  console.log('PASS 分析及读数 503 重试，失败不保留旧行');
  await go(intensity + '?from=2026-09&to=2026-11');
  await page.locator('#r-main').getByText('月份记录不完整', {exact:false}).first().waitFor();
  await go(intensity + '?from=2023-01&to=2023-01');
  await page.locator('#r-main').getByText(/缺少读数.*缺少正产值.*缺工业增加值/).first().waitFor();
  console.log('PASS 缺月与缺读数、缺产值、缺增加值的分别提示');
  await page.setViewportSize({width: 390, height: 844});
  await go(intensity + november);
  await page.click('#r-main details summary');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(errors, []);
  console.log('PASS 窄屏两账对照，无页面脚本异常');
}

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: CHROME });
  try { await runSuite(browser, 'trace', verify); }
  finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });

