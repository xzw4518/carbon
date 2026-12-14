/* 能效平衡和优化：月度用能、计量缺项及建议依据。 */
(function () {
  const { esc, num, icon, route, drawer, barChart, pager, bindPager } = UI;
  const title = '能效平衡和优化';
  const links = {
    flow: [['查看能流分析', '/carbon-analysis/energy-structure-analysis/index', 'analysis.flow']],
    energy: [['查看能耗查询', '/carbon-analysis/energy-consumption-query/index', 'analysis.energy']],
    report: [['查看能源消费量和强度计算', '/carbon-report/energy-utilization-report/query', 'report.energy']],
    strategy: [['查看策略推荐', '/carbon-analysis/energy-strategy-recommend/index', 'analysis.strategy']],
    benchmark: [['查看能效对标', '/carbon-analysis/energy-efficiency-benchmarking/index', 'analysis.benchmark'],
      ['查看节能改造项目', '/carbon-economize/renovation-project/list', 'retrofit.list']],
    readings: [['查看设备数据', '/carbon-facility/device-data/list', 'device.data']],
    output: [['查看产品产值', '/carbon-output/production-value/list', 'production.value'],
      ['查看生产总值', '/carbon-output/total-value/list', 'total.value']],
    alerts: [['查看预警记录', '/common-warning/record/list', 'alert.record']]
  };
  const category = { data: '数据核查', benchmark: '能效对标', structure: '用能结构' };
  const outputSource = { product: '产品产值', total: '生产总值', missing: '缺少正值产值', unit_uncertain: '金额单位待核对' };
  const pageSize = 10;

  function defaultRange() {
    const now = new Date();
    const month = offset => {
      const date = new Date(now.getFullYear(), now.getMonth() + offset, 1);
      return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    };
    return { from: month(-3), to: month(-1) };
  }

  function referenceLinks(references, from, to) {
    const pages = UI.state.pages || [];
    const query = new URLSearchParams({ from, to });
    return references.filter(([, , code]) => pages.includes('*') || pages.includes(code))
      .map(([label, path, code]) => `<a class="btn btn-sm" href="#${path}${code === 'retrofit.list' ? '' : '?' + query}">${esc(label)}</a>`).join('');
  }

  function metric(label, value, unit = '', detail = '', target = '') {
    return `<div class="kpi"><div class="kpi-label">${esc(label)}</div>
      <div class="kpi-value">${esc(value)}${unit ? `<small>${esc(unit)}</small>` : ''}</div>
      ${target ? `<button class="btn btn-sm btn-ghost" style="margin-top:4px" data-eb-jump="${target}">${esc(detail)}</button>`
        : detail ? `<div class="kpi-foot">${esc(detail)}</div>` : ''}</div>`;
  }

  function overview(d) {
    const checks = d.suggestions.filter(row => row.category === 'data').length;
    return `<div class="grid grid-4" style="margin-bottom:13px">
      ${metric('综合能耗', d.totalTce == null ? '无有效读数' : num(d.totalTce, 2), d.totalTce == null ? '' : 'tce', '按正常读数折标汇总')}
      ${metric('单位产值能耗', d.intensity == null ? '待补数据' : num(d.intensity, 4), d.intensity == null ? '' : 'tce/万元', '同区间能耗 ÷ 产值')}
      ${metric('平衡差额', d.balance.differenceTce == null ? '待补数据' : num(d.balance.differenceTce, 4), d.balance.differenceTce == null ? '' : 'tce', '查看平衡校验', 'eb-balance')}
      ${metric('数据核查建议', checks, '项', '查看核查建议', 'eb-suggestions')}
    </div>`;
  }

  function balancePanel(d) {
    const balance = d.balance;
    const fields = [['能源输入', 'inputTce'], ['终端利用', 'utilizationTce'],
      ['已计量损失', 'lossTce'], ['平衡差额', 'differenceTce']];
    const status = balance.status === 'closed' ? ['tag-ok', '已配平']
      : balance.status === 'warning' ? ['tag-danger', '存在差额'] : ['tag-warn', '待补计量数据'];
    const measured = fields.slice(0, 3).filter(([, key]) => balance[key] != null)
      .map(([name, key]) => ({ name, tce: Number(balance[key]) }));
    const references = balance.warningMonths ? [...links.flow, ...links.readings, ...links.alerts] : [...links.flow, ...links.readings];
    return `<section class="card" id="eb-balance" style="margin-bottom:13px">
      <div class="card-head"><h2 class="card-title">能量平衡校验</h2><span class="tag ${status[0]}">${status[1]}</span></div>
      <div class="card-body"><div class="grid grid-4">${fields.map(([label, key]) =>
        metric(label, num(balance[key], 4), 'tce')).join('')}</div>
        <p class="small muted" style="margin:10px 0">输入 − 终端利用 − 已计量损失 = 平衡差额。
          ${balance.demonstration ? '所选区间含模拟计量分项。下方能耗按设备用能读数统计。'
            : '平衡按同一边界的计量分项计算，下方能耗按设备用能读数统计。'}
          ${balance.warningMonths ? `所选区间有 ${num(balance.warningMonths, 0)} 个月差额超出容差。` : ''}</p>
        ${measured.some(row => row.tce > 0) ? barChart(measured, 'tce', '#0f7a5a', 'tce') : ''}
        <div class="toolbar"><button class="btn btn-sm" data-eb-jump="eb-boundary-months">查看逐月计量</button>
          ${referenceLinks(references, d.from, d.to)}</div>
      </div></section>`;
  }

  function monthlyPanel(d, fuel) {
    const selected = d.months.map(month => [month, fuel ? month.fuels.find(row => row.name === fuel) : null]);
    const points = selected.map(([month, row]) => ({ m: esc(month.period), tce: fuel ? row?.tce : month.tce }))
      .filter(row => row.tce != null).map(row => ({ ...row, tce: Number(row.tce) }));
    const chart = points.length ? barChart(points, 'tce', '#0f7a5a', 'tce')
      : '<div class="tb-empty">所选范围没有可折标的正常读数</div>';
    const columns = fuel ? '<th>换算后用量</th><th>换算单位</th><th>折标能耗(tce)</th><th>计入读数</th><th>排除读数</th>'
      : '<th>折标能耗(tce)</th><th>产值(万元)</th><th>产值来源</th><th>单位产值能耗(tce/万元)</th>';
    return `<div class="card-body">${chart}${points.length ? '<p class="muted small">趋势图展示有有效读数的月份，缺项列在下方。</p>' : ''}</div>
      <div class="table-wrap"><table class="tb"><thead><tr><th>月份</th>${columns}</tr></thead>
      <tbody>${selected.map(([month, row]) => `<tr><td>${esc(month.period)}</td>${fuel
        ? `<td class="num">${num(row?.activity, 2)}</td><td>${esc(row?.unit || '—')}</td>
           <td class="num">${num(row?.tce, 2)}</td><td>${num(row?.included ?? 0, 0)}</td><td>${num(row?.excluded ?? 0, 0)}</td>`
        : `<td class="num">${num(month.tce, 2)}</td><td class="num">${num(month.outputWan, 2)}</td>
           <td>${esc(outputSource[month.outputStatus] || '—')}</td><td class="num">${num(month.intensity, 4)}</td>`}</tr>`).join('')}</tbody></table></div>`;
  }

  function suggestionsPanel(host, d, checksOnly = false, page = 1) {
    const rows = checksOnly ? d.suggestions.filter(row => row.category === 'data') : d.suggestions;
    const value = (v, digits, unit) => v == null ? '—' : num(v, digits) + ' ' + esc(unit);
    if (!host.querySelector('#eb-checks')) {
      host.innerHTML = `<div class="card-head"><h2 class="card-title">优化与核查建议</h2>
        <label class="eb-check-filter">
          <input type="checkbox" id="eb-checks">
          <span class="eb-check-pill"><span class="eb-check-mark" aria-hidden="true">${icon('check', 12)}</span>仅看数据核查类</span>
        </label></div><div data-eb-suggestion-results></div>`;
    }
    const checkbox = host.querySelector('#eb-checks');
    checkbox.checked = checksOnly;
    checkbox.onchange = () => suggestionsPanel(host, d, checkbox.checked);
    const results = host.querySelector('[data-eb-suggestion-results]');
    results.innerHTML = `<div class="table-wrap"><table class="tb"><thead><tr><th>事项</th><th>类别</th><th>月份</th>
      <th>当前值</th><th>参考值</th><th>预计节能(tce)</th><th>操作</th></tr></thead>
      <tbody>${rows.slice((page - 1) * pageSize, page * pageSize).map((row, i) => `<tr>
        <td>${esc(row.title)}</td><td><span class="tag ${row.category === 'data' ? 'tag-warn' : 'tag-info'}">${esc(category[row.category])}</span></td>
        <td>${esc(row.period || '所选区间')}</td><td>${value(row.current, row.category === 'data' && row.unit !== 'tce' ? 0 : 4, row.unit)}</td>
        <td>${value(row.target, 4, row.unit)}</td><td class="num">${num(row.savingTce, 2)}</td>
        <td><button class="btn btn-sm" data-eb-detail="${(page - 1) * pageSize + i}">查看依据</button></td></tr>`).join('')
        || '<tr><td colspan="7"><div class="tb-empty">当前条件下未触发建议</div></td></tr>'}
      </tbody></table></div>${pager(rows.length, page, pageSize)}`;
    bindPager(results, next => suggestionsPanel(host, d, checksOnly, next));
    results.querySelectorAll('[data-eb-detail]').forEach(button => button.onclick = () => {
      const row = rows[Number(button.dataset.ebDetail)];
      const related = referenceLinks(links[row.reference] || [], row.period || d.from, row.period || d.to);
      drawer({ title: row.title, body: `<div class="stack"><p class="small muted">${esc(row.period || (d.from + ' ~ ' + d.to))}</p>
        <dl class="detail-fields"><div class="detail-full"><dt>依据</dt><dd>${esc(row.basis)}</dd></div>
        <div class="detail-full"><dt>建议动作</dt><dd>${esc(row.action)}</dd></div>
        ${row.savingTce == null ? '' : `<div class="detail-full"><dt>分摊估算</dt><dd>${num(row.savingTce, 3)} tce，按同期产量与3级单耗阈值估算。</dd></div>`}</dl>
        <div class="toolbar">${related}</div></div>` });
    });
  }

  route('/carbon-analysis/energy-balance/index', {
    title, group: '能碳分析',
    render() {
      const initialRange = UI.linkedMonths() || defaultRange();
      return `<div class="page"><div class="page-head"><div><h1 class="page-title">${title}</h1>
        <p class="page-desc">查看月度用能、核查计量缺项，并按依据排查优化机会</p></div></div>
        <section class="card" style="margin-bottom:13px"><div class="card-body"><div class="filters">
          <div class="field"><label>企业</label><div>${esc(DB.org?.name || DB.org?.short || '当前企业')}</div></div>
          <div class="field" id="eb-range"><label>月份区间</label><div data-eb-picker>${UI.rangePicker({ mode: 'month', ...initialRange, ph: '开始月份 ~ 结束月份' })}</div>
          <div class="err-msg" id="eb-filter-error" role="alert"></div></div>
          <div class="field"><label>&nbsp;</label><div class="toolbar"><button class="btn btn-primary" id="eb-query">查询</button>
          <button class="btn" id="eb-reset">重置</button></div></div>
        </div></div></section><div id="eb-result" aria-live="polite"></div></div>`;
    },
    mount(root) {
      const range = root.querySelector('#eb-range');
      const output = root.querySelector('#eb-result');
      const error = root.querySelector('#eb-filter-error');
      let seq = 0;
      function paint(d) {
        output.innerHTML = `${overview(d)}
          <div class="toolbar" style="flex-wrap:wrap;margin-bottom:13px">
            <span class="small muted">${d.totalTce == null ? '设备能耗待补' : '设备能耗可用'}</span>
            <button class="btn btn-sm" data-eb-jump="eb-boundary-months" data-eb-summary>正在核对边界计量…</button>
            <button class="btn btn-sm" data-eb-jump="eb-tasks">优化任务与审批</button></div>
          ${balancePanel(d)}
          <div id="eb-boundary-months">${EnergyBoundary.panel('逐月计量与核查')}</div>
          <section class="card" id="eb-monthly" style="margin-bottom:13px"><div class="card-head">
            <h2 class="card-title">月度用能明细</h2><div class="field inline-filter right"><label for="eb-fuel">能源品种</label>
            <select class="input" data-ui-select id="eb-fuel"><option value="">全部</option>${d.fuels.map(f =>
              `<option value="${esc(f.name)}">${esc(f.name)}</option>`).join('')}</select></div></div><div id="eb-monthly-body"></div>
            <div class="card-body toolbar">${referenceLinks([...links.energy, ...links.report], d.from, d.to)}</div></section>
          <section class="card" id="eb-suggestions" style="margin-bottom:13px"></section>
          <section class="card" id="eb-tasks" data-scoped-optimization></section>`;
        const fuel = output.querySelector('#eb-fuel');
        const monthly = output.querySelector('#eb-monthly-body');
        const updateMonths = () => { monthly.innerHTML = monthlyPanel(d, fuel.value); };
        fuel.onchange = updateMonths;
        UI.enhanceForm(output.querySelector('#eb-monthly .inline-filter'));
        updateMonths();
        const suggestions = output.querySelector('#eb-suggestions');
        suggestionsPanel(suggestions, d);
        ScopedEfficiency.mount(output.querySelector('[data-scoped-optimization]'), 'tasks', {from: d.from, to: d.to});
        EnergyBoundary.mount(output.querySelector('[data-boundary-panel]'), {from: d.from, to: d.to}, 'balance');
        output.querySelectorAll('[data-eb-jump]').forEach(button => button.onclick = () => {
          if (button.dataset.ebJump === 'eb-suggestions') suggestionsPanel(suggestions, d, true);
          root.querySelector('#' + button.dataset.ebJump).scrollIntoView({ block: 'start' });
        });
      }
      async function load(params) {
        const request = ++seq;
        output.innerHTML = '<div class="card tb-empty" role="status">数据加载中…</div>';
        try {
          const data = await CarbonAPI.request('GET', '/analysis/energy-balance?' + new URLSearchParams(params));
          if (request === seq && output.isConnected) paint(data);
        } catch (e) {
          if (request !== seq || !output.isConnected) return;
          output.innerHTML = `<div class="card card-body"><div role="alert">数据加载失败：${esc(e.message)}</div>
            <div class="toolbar"><button class="btn" id="eb-retry">重试</button></div></div>`;
          output.querySelector('#eb-retry').onclick = () => load(params);
        }
      }
      function apply(persist = false) {
        const { from, to } = range.querySelector('[data-rp]').dataset;
        error.textContent = '';
        range.classList.remove('error');
        if (!from || !to) {
          range.classList.add('error');
          error.textContent = '请选择开始月份和结束月份。';
          return;
        }
        if (persist) history.replaceState(history.state, '', '#' + UI.state.route + '?' + new URLSearchParams({from, to}));
        load({ from, to });
      }
      function selectRange(selection) {
        range.querySelector('[data-eb-picker]').outerHTML = `<div data-eb-picker>${UI.rangePicker({ mode: 'month', ...selection })}</div>`;
        UI.bindRangePickers(range.querySelector('[data-eb-picker]'));
        apply(true);
      }
      UI.bindRangePickers(range.querySelector('[data-eb-picker]'));
      root.querySelector('#eb-query').onclick = () => apply(true);
      root.querySelector('#eb-reset').onclick = () => selectRange(defaultRange());
      apply();
    }
  });
})();
