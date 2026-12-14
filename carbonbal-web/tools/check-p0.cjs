/* 仅用于全新 dev 内存库。会修改 DD-6 的备注，禁止指向正式站点。 */
'use strict';
const assert = require('node:assert/strict');
const base = 'http://127.0.0.1:18088/app/';
assert.equal(process.env.APP_URL, base, '请先启动隔离的 18088 dev 服务并指定 APP_URL');
const { runSuite, chromium, CHROME } = require('./check-ui.cjs');

async function verify(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(8000);
  await page.waitForFunction(() => window.__pagesReady);
  const view = page.locator('#view');
  async function show(path, selector) {
    await page.goto(base + '#' + path);
    await view.locator(selector).first().waitFor();
    return view.innerText();
  }
  await show('/carbon-facility/device-data/list', '[data-edit="DD-6"]');
  for (const [id, unit, rate] of [[1, 'kWh', 0.001], [3, 'Nm3', 0.0001], [5, 'GJ', 1], [6, 'L', 0.00085]]) {
    await page.click('[data-edit="DD-' + id + '"]');
    assert.equal(await page.inputValue('#gf select[name=unit]'), unit);
    assert.equal(await page.innerText('#gf [data-f=unit] .sel-trigger span'), unit);
    assert.equal(Number(await page.inputValue('#gf [name=rate]')), rate);
    if (id !== 6) await page.keyboard.press('Escape');
  }
  await page.fill('#gf [name=remark]', 'TST-P0-' + Date.now());
  const [res] = await Promise.all([
    page.waitForResponse(r => r.request().method() === 'PUT' && r.url().endsWith('/device-readings/6')),
    page.click('#gf-save')
  ]);
  assert.deepEqual(Object.keys(res.request().postDataJSON()).sort(), ['remark', 'version']);
  const saved = (await res.json()).body;
  assert.deepEqual([saved.qty, saved.unit, saved.rate], [350, 'L', 0.00085]);
  await page.waitForSelector('#gf', {state:'detached'});
  await page.click('#g-new');
  await page.click('[data-f="deviceId"] .sel-trigger');
  await page.click('[data-f="deviceId"] [data-v="1"]');
  assert.equal(await page.innerText('[data-f=unit] .sel-trigger span'), 'kWh');
  assert.equal(await page.inputValue('#gf [name=rate]'), '');
  await page.keyboard.press('Escape');
  console.log('PASS 38 设备原值与最小更新');

  await show('/home', '.kpi-foot');
  const original = await page.evaluate(() => DB.kpi.energyYoY);
  for (const [value, text] of [[10, '增加'], [-10, '减少'], [0, '持平'], [null, '无可比基期']]) {
    await page.evaluate(v => { DB.kpi.energyYoY = v; return UI.render(); }, value);
    assert((await view.locator('.kpi-foot').first().innerText()).includes(text));
  }
  await page.evaluate(v => { DB.kpi.energyYoY = v; }, original);
  console.log('PASS 08 同比方向和缺基数');

  let calls = 0;
  await page.route('**/api/group/summary*', route => ++calls === 1
    ? route.fulfill({status:503, json:{status:503, body:{message:'测试重试'}}}) : route.continue());
  await show('/group/overview', '#g-retry');
  await page.click('#g-retry');
  await view.locator('tbody tr').first().waitFor();
  const group = await view.innerText();
  assert.equal(calls, 2);
  for (const text of ['85.5691', 'tce', 'MWh', 'GJ', '缺 ']) assert(group.includes(text), text);
  console.log('PASS 10 集团汇总及读取失败重试');

  const supply = await show('/carbon-footprint/supplier-footprint-analysis/index', '[data-supplier-group]');
  assert(!/最高足迹|足迹总量|Top 8/.test(supply));
  assert(await view.locator('[data-supplier-group]').count() >= 2);
  console.log('PASS 19 供应链分组');

  const quota = await show('/carbon-analysis/carbon-quota-calculation/index', '.kpi');
  for (const text of ['年度履约登记', '27700', '24500', '3200']) assert(quota.includes(text), text);
  await page.click('#view .sel-trigger');
  await page.click('#view [data-v="2025"]');
  const [resp] = await Promise.all([page.waitForResponse(r => r.url().includes('/analysis/quota?year=2025')), page.click('#a-query')]);
  assert.equal((await resp.json()).body.quotaBasis.year, 2025);
  console.log('PASS 32 配额取值及年度筛选');

  const alert = await show('/common-warning/record/list', '[data-r-check]');
  assert(/45\s*分钟\s*>\s*30/.test(alert) && alert.includes('待核实'));
  console.log('PASS 41 历史预警');
  assert.deepEqual(errors, []);
}

(async () => {
  const browser = await chromium.launch({executablePath:CHROME, headless:true});
  try { assert(await runSuite(browser, 'chromium', verify)); }
  finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });

