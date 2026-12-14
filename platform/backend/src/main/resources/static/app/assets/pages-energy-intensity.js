/* 能源消费量和强度计算的指标、依据和维护入口。 */
(function () {
  const { esc, num, modal, busy, toast } = UI;
  const endpoint = '/analysis/energy-intensity';
  const value = n => n == null ? '—' : num(n, 4);
  const outputSource = {
    product: '产品产值汇总', total: '生产总值补缺', missing: '缺少正产值', unit_uncertain: '待核对金额单位'
  };
  const productStatus = {
    ready: '可计算', basis_required: '待补用能依据', quantity_required: '待核对产量和单位',
    excess: '归属能耗合计超出企业计量'
  };
  const methodLabel = { metered: '专属计量', allocated: '已确认分摊', finance: '财务确认' };
  const evidence = (basis, expanded = false) => basis
    ? `<details class="ei-evidence" ${expanded ? 'open' : ''}><summary>${esc(methodLabel[basis.method] || '查看依据')} · 第 ${esc(basis.version)} 版</summary>
         <div>${esc(basis.evidence || '暂无依据说明')}</div></details>`
    : '';
  const allowed = code => (UI.state.pages || []).some(p => p === '*' || p === code);

  function table(title, columns, rows) {
    return `<section class="ei-section"><div class="card-head"><h2 class="card-title">${esc(title)}</h2></div>
      <div class="table-wrap"><table class="tb ei-table" aria-label="${esc(title)}">
        <thead><tr>${columns.map(c => `<th scope="col">${esc(c).replace(' (', ' <small>(').replace(')', ')</small>')}</th>`).join('')}</tr></thead>
        <tbody>${rows || `<tr><td colspan="${columns.length}"><div class="tb-empty">当前期间暂无记录</div></td></tr>`}</tbody>
      </table></div></section>`;
  }

  function metric(label, amount, unit, note) {
    return `<div class="kpi"><div class="kpi-label">${esc(label)}</div>
      <div class="kpi-value">${unit === '个' ? num(amount, 0) : value(amount)}<small>${esc(unit)}</small></div>
      <div class="kpi-foot">${esc(note)}</div></div>`;
  }

  function editButton(data, month, product) {
    if (!data.canEdit) return '';
    if (month.locked) {
      const label = month.accountingStatus === 'approved' ? '已批准，暂不可编辑'
        : month.accountingStatus === 'locked' ? '已锁定，不可编辑' : '当前不可编辑，请核对核算状态';
      return '<span class="small muted">' + label + '</span>';
    }
    const name = product ? '用能依据' : '工业增加值';
    const label = product?.basis || (!product && month.valueAdded) ? '修订' : '补充';
    return `<button type="button" class="btn btn-sm" data-intensity-month="${esc(month.period)}"
       ${product ? `data-intensity-product="${product.productId}"` : ''}
       aria-label="${esc([month.period, product?.product, label + name].filter(Boolean).join(' '))}">${label + name}</button>`;
  }

  function ledgerLink(m, product, text) {
    const path = product ? 'production-value' : 'total-value';
    return allowed(product ? 'production.value' : 'total.value')
      ? `<a href="#/carbon-output/${path}/list?from=${m.period}&amp;to=${m.period}">${esc(text)}</a>` : esc(text);
  }

  function sourceLink(m) {
    const text = outputSource[m.outputSource] || '待补产值';
    if (!['product', 'total'].includes(m.outputSource)) return esc(text);
    const product = m.outputSource === 'product';
    if (!allowed(product ? 'production.value' : 'total.value')) return esc(text);
    return ledgerLink(m, product, text) + `<div class="small muted">${m.outputRecordIds.map(id => (product ? 'PV-' : 'TV-') + esc(id)).join('、')}</div>`;
  }

  function comparison(m) {
    const check = m.outputCheck;
    if (!check || !allowed('production.value') || !allowed('total.value')) return '';
    const amount = row => !row.records ? '无记录' : row.amountWan == null ? '金额或单位待核实' : value(row.amountWan) + ' 万元';
    const delta = check.differenceWan;
    return `<div class="stack" data-output-check>
      <div>产品产值合计 · ${amount(check.production)}（${check.production.records} 笔）</div>
      <div>全厂产值合计 · ${amount(check.factory)}（${check.factory.records} 笔）</div>
      <div>产品减全厂 · ${delta == null ? '无可比金额' : value(delta) + ' 万元'} ${UI.differenceTag(delta)}</div>
      ${delta != null && delta !== 0 ? '<div class="small muted">金额有差异，请核对同月产品是否重复登记、全厂统计范围及金额单位。两账不相加，也不另加差额。</div>' : ''}
    </div>`;
  }

  function inspectLedger(row, product) {
    if (!allowed('report.energy')) return;
    modal({ title: row.period + (product ? ' · 产品能耗归集' : ' · 产值取值核对'), width: 520,
      body: '<div class="stack" role="status" data-ledger-check></div>',
      onMount(wrap) {
        const box = wrap.querySelector('[data-ledger-check]');
        async function load() {
          box.textContent = '正在读取当月核算依据…';
          try {
            const data = await CarbonAPI.request('GET', endpoint + '?from=' + row.period + '&to=' + row.period);
            const m = data.months.find(month => month.period === row.period);
            const p = m?.products.find(item => item.productionId === row.dbId);
            if (!m || (product && !p)) throw new Error('当月找不到对应记录，请刷新台账核对。');
            const count = m.products.filter(item => item.intensity != null).length;
            box.innerHTML = product ? `<b>${esc(p.product)} · PV-${p.productionId}</b>
              <div>本月可计算单耗 ${count} / ${m.products.length} 条 · 本笔${esc(productStatus[p.status] || '待核实')}</div>
              <div>归属能耗 ${value(p.basis?.amount)} tce · 产量 ${value(p.quantity)} ${esc(p.unit || '单位待核实')}</div>
              <div>单位产品综合能耗 ${value(p.intensity)} tce/${esc(p.unit || '产量单位')}</div>
              <div>归集依据 · ${evidence(p.basis, true) || '—'}</div>`
              : `<b>本笔 TV-${row.dbId} · ${value(row.value)} ${esc(row.unit || '单位待核实')}</b>
                ${comparison(m) || '<p class="muted">两本台账均有查看权限时可对照金额。</p>'}
                <div>实际采用 · ${esc(outputSource[m.outputSource] || '待核实')} · ${value(m.outputWan)} 万元</div>`;
          } catch (e) {
            box.innerHTML = `<div role="alert">${esc(e.message)}</div><button type="button" class="btn btn-sm">重新读取</button>`;
            box.querySelector('button').onclick = load;
          }
        }
        load();
      }
    });
  }

  function render(data) {
    const usableProducts = data.products.filter(p => p.intensity != null).length;
    const charts = `<div class="grid grid-4 ei-metrics" style="margin-bottom:13px">
      ${metric('期间综合能耗', data.totalEnergyTce, 'tce', '合计要求各月均有可用读数且无排除项')}
      ${metric('单位产值综合能耗', data.totalOutputIntensity, 'tce/万元', '期间综合能耗 ÷ 同期产值合计')}
      ${metric('单位增加值综合能耗', data.totalValueAddedIntensity, 'tce/万元', '期间综合能耗 ÷ 同期工业增加值合计')}
      ${metric('可计算区间单耗的产品', usableProducts, '个', '区间归属能耗 ÷ 同期产品产量')}</div>`;
    const periodNote = product => {
      if (product.intensity != null) return '区间归属能耗合计 ÷ 产量合计';
      const rows = data.months.flatMap(m => m.products.filter(p => p.productId === product.productId));
      const notes = [];
      if (rows.length !== data.months.length) notes.push('月份记录不完整');
      if (new Set(rows.map(r => r.unit).filter(Boolean)).size > 1) notes.push('产量单位不一致');
      rows.forEach(r => {
        if (r.intensity == null) notes.push(productStatus[r.status] || '待核对归集');
      });
      return [...new Set(notes)].join('、') || '待核对区间口径';
    };
    const gaps = data.months.map((m, i) => {
      const needs = [!m.meterComplete && (m.excludedReadings ? '核对排除读数' : '缺少读数'),
        m.outputWan == null && (outputSource[m.outputSource] || '核对产值')].filter(Boolean);
      const missingAdded = m.valueAdded?.amount == null ? '缺工业增加值' : m.valueAdded.amount <= 0 && '增加值须大于零';
      const unresolved = m.products.filter(p => p.intensity == null);
      if (!needs.length && !missingAdded && !unresolved.length) return '';
      return `<div class="ei-gap"><b>${esc(m.period)}</b>
        ${needs.length ? `<button class="btn btn-sm" data-intensity-focus="output-${i}">${needs.join('、')}</button>` : ''}
        ${missingAdded ? `<button class="btn btn-sm" data-intensity-focus="added-${i}">${missingAdded}</button>` : ''}
        ${unresolved.length ? `<button class="btn btn-sm" data-intensity-focus="products-${i}">${unresolved.length} 项产品待核对</button>` : ''}</div>`;
    }).filter(Boolean);
    const monthly = key => data.months.map((m, i) => `<tr tabindex="-1" data-intensity-target="${key}-${i}">
      <td>${esc(m.period)}</td><td class="num">${value(m.energyTce)}
      ${allowed('analysis.energy') ? `<a class="small" href="#/carbon-analysis/energy-consumption-query/index?from=${m.period}&amp;to=${m.period}">查计量来源</a>` : ''}
      <div class="small muted">${m.excludedReadings ? `排除 ${m.excludedReadings} 条读数` : m.meterComplete ? '设备正常读数折标' : '待补读数'}</div></td>
      ${key === 'output' ? `
      <td class="num">${value(m.outputWan)}</td><td>${sourceLink(m)}
        ${m.outputCheck && allowed('production.value') && allowed('total.value') ? `<details class="detail-disclosure"><summary>核对两本台账</summary>${comparison(m)}
          ${ledgerLink(m, true, '产品产值')} · ${ledgerLink(m, false, '生产总值')}</details>` : ''}</td>
      <td class="num">${value(m.outputIntensity)}</td>` : `
      <td class="num">${value(m.valueAdded?.amount)}</td>
      <td class="num">${value(m.valueAddedIntensity)}</td>
      <td>${evidence(m.valueAdded)} ${editButton(data, m, null)}</td>`}</tr>`).join('');
    const periods = data.products.map(p => `<tr><td>${esc(p.product)}</td>
      <td class="num">${value(p.energyTce)}</td><td class="num">${value(p.quantity)}</td>
      <td>${esc(p.unit || '—')}</td><td class="num">${value(p.intensity)}</td>
      <td>${esc(periodNote(p))}</td></tr>`).join('');
    const products = data.months.flatMap((m, i) => m.products.map(p => `<tr tabindex="-1" data-production-id="${p.productionId}" ${p.intensity == null ? `data-intensity-target="products-${i}"` : ""}>
      <td>${esc(m.period)}</td><td>${esc(p.product)}<div class="small muted">产值记录 ${p.productionId}</div></td>
      <td class="num">${value(p.quantity)}</td><td>${esc(p.unit || '—')}</td>
      <td class="num">${value(p.basis?.amount)}</td><td class="num">${value(p.intensity)}</td>
      <td>${esc(productStatus[p.status] || '—')}</td>
      <td>${evidence(p.basis)} ${editButton(data, m, p)}</td></tr>`)).join('');
    const panels = [
      ['product', '单位产品综合能耗', table('单位产品综合能耗（查询区间）', ['产品', '归属能耗 (tce)', '产量', '产量单位', '单耗 (tce/产量单位)', '口径'], periods)
      + table('产品用能与计算依据（月度）', ['月份', '产品', '产量', '产量单位', '归属能耗 (tce)', '单耗 (tce/产量单位)',
      '数据状态', '用能依据'], products)],
      ['output', '单位产值综合能耗', table('单位产值综合能耗（月度）',
        ['月份', '能耗 (tce)', '产值 (万元)', '产值来源', '单位产值 (tce/万元)'], monthly('output'))],
      ['added', '单位增加值综合能耗', table('单位增加值综合能耗（月度）',
        ['月份', '能耗 (tce)', '工业增加值 (万元)', '单位增加值 (tce/万元)', '财务依据'], monthly('added'))]
    ];
    const main = `<div class="tabs ei-tabs" role="tablist" aria-label="综合能耗明细">
      ${panels.map(([key, label]) => `<button type="button" role="tab" id="ei-tab-${key}"
        aria-controls="ei-panel-${key}" data-ei-tab="${key}">${label.slice(0, -4)}<span>综合能耗</span></button>`).join('')}</div>
      ${gaps.length ? `<details class="ei-gaps"><summary>${gaps.length} 个月待核对 · 查看缺项</summary><div>${gaps.join('')}</div></details>` : ''}
      ${panels.map(([key, , html]) => `<div role="tabpanel" tabindex="0" id="ei-panel-${key}"
        aria-labelledby="ei-tab-${key}" hidden>${html}</div>`).join('')}`;
    return { charts, main };
  }

  function bind(root, data, reload) {
    // 窄屏复用同一份单元格内容，保留表头与原有操作入口。
    root.querySelectorAll('.ei-table').forEach(table => {
      const labels = Array.from(table.tHead.rows[0].cells, th => th.textContent);
      for (const row of table.tBodies[0].rows) {
        for (const cell of row.cells) {
          if (cell.colSpan > 1) continue;
          cell.dataset.label = labels[cell.cellIndex];
          const content = document.createElement('div');
          content.append(...cell.childNodes);
          cell.append(content);
          if (!content.textContent.trim()) content.textContent = '—';
        }
      }
    });
    const id = new URLSearchParams(location.hash.split('?')[1]).get('productionId');
    const tabs = [...root.querySelectorAll('[data-ei-tab]')];
    function activate(key) {
      root.dataset.activeIntensity = key;
      tabs.forEach(tab => {
        const active = tab.dataset.eiTab === key;
        tab.classList.toggle('active', active);
        tab.setAttribute('aria-selected', String(active));
        tab.tabIndex = active ? 0 : -1;
        root.querySelector('#' + tab.getAttribute('aria-controls')).hidden = !active;
      });
    }
    tabs.forEach((tab, i) => {
      tab.onclick = () => activate(tab.dataset.eiTab);
      tab.onkeydown = event => {
        const next = { ArrowLeft: (i + tabs.length - 1) % tabs.length, ArrowRight: (i + 1) % tabs.length,
          Home: 0, End: tabs.length - 1 }[event.key];
        if (next == null) return;
        event.preventDefault();
        tabs[next].click();
        tabs[next].focus();
      };
    });
    const params = new URLSearchParams(location.hash.split('?')[1]);
    const initial = params.get('intensityTab') === 'output' ? 'output' : 'product';
    activate(root.dataset.activeIntensity || initial);
    if (root.dataset.activeIntensity === 'product' && /^[1-9]\d*$/.test(id)) {
      const row = root.querySelector(`[data-production-id="${id}"]`);
      if (row) {
        row.classList.add('selected');
        row.focus({ preventScroll: true });
        row.scrollIntoView({ block: 'center' });
      } else {
        const hint = document.createElement('p');
        hint.setAttribute('role', 'status');
        hint.textContent = '当前月份未找到关联的产品产值记录，请核对月份或刷新台账。';
        root.prepend(hint);
      }
    }
    root.querySelectorAll('[data-intensity-focus]').forEach(btn => btn.onclick = () => {
      const key = btn.dataset.intensityFocus;
      const target = root.querySelector(`[data-intensity-target="${key}"]`);
      if (!target) return;
      activate(key.startsWith('products-') ? 'product' : key.split('-')[0]);
      target.tabIndex = -1;
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'center', inline: 'center' });
    });
    root.querySelectorAll('[data-intensity-month]').forEach(btn => btn.onclick = () => {
      const month = data.months.find(m => m.period === btn.dataset.intensityMonth);
      const product = month.products.find(p => String(p.productId) === btn.dataset.intensityProduct);
      const basis = product ? product.basis : month.valueAdded;
      const title = product ? product.product + '用能依据' : '工业增加值';
      const dialog = modal({
        title: month.period + ' · ' + title,
        body: `<form id="intensity-editor" class="stack">
          <label for="intensity-amount">${esc(product ? '归属能耗（tce）' : '财务已确认工业增加值（万元）')}</label>
          <input id="intensity-amount" name="amount" class="input" type="text" inputmode="decimal"
            pattern="[0-9]{1,14}([.][0-9]{1,4})?" required value="${esc(basis?.amount ?? '')}">
          ${product ? `<label for="intensity-method">归属方法</label>
            <select id="intensity-method" class="input" data-ui-select name="method" required>
              <option value="">请选择</option>${['metered', 'allocated'].map(m =>
                `<option value="${m}" ${basis?.method === m ? 'selected' : ''}>${methodLabel[m]}</option>`).join('')}
            </select>` : ''}
          <label for="intensity-evidence">来源依据</label>
          <textarea id="intensity-evidence" class="input" name="evidence" rows="3" maxlength="512" required
            placeholder="凭证编号、计量点及期间，或经确认的分摊说明">${esc(basis?.evidence || '')}</textarea>
          <div role="alert" data-intensity-error></div>
        </form>`,
        foot: '<button class="btn" data-close>取消</button><button class="btn btn-primary" type="submit" form="intensity-editor">确认保存</button>'
      });
      dialog.el.querySelector('#intensity-amount').focus();
      const form = dialog.el.querySelector('form');
      form.onsubmit = async (event) => {
        event.preventDefault();
        const button = dialog.el.querySelector('[type="submit"]');
        if (button.disabled) return;
        const done = busy(button, '保存中');
        const values = new FormData(form);
        const path = endpoint + '/' + month.period + (product ? '/products/' + product.productId : '/value-added');
        try {
          await CarbonAPI.request('PUT', path, { amount: values.get('amount'), method: values.get('method'),
            evidence: values.get('evidence'), version: basis?.version ?? 0 });
          dialog.close();
          await reload();
          toast('ok', '已保存计算依据');
        } catch (e) {
          dialog.el.querySelector('[data-intensity-error]').textContent = e.message;
        } finally {
          done();
        }
      };
    });
  }

  window.EnergyIntensity = { render, bind, inspectLedger };
})();
