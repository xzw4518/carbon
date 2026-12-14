/* 月度分环节能流、用能成本和预算执行。 */
(function () {
  const { esc, num, modal, busy, toast } = UI;
  const paths = {
    stages: '/analysis/energy-flow/stages', costs: '/analysis/strategy/costs', budgets: '/energy-budgets'
  };
  const stageNames = { conversion: '转换', distribution: '输配', utilization: '终端利用' };
  const methods = { metered: '直接计量', verified: '经核验推算', estimated: '工程估算' };
  const accounting = { missing: '待核算', draft: '草稿', calculated: '已计算', submitted: '已提交',
    reviewed: '已复核', approved: '已批准', locked: '已锁定' };
  const value = (n, digits = 4) => n == null ? '—' : num(n, digits);
  const percent = n => n == null ? '—' : num(n, 2) + '%';
  const td = (text, cls = '') => `<td class="${cls}">${esc(text)}</td>`;
  const number = (n, digits) => td(value(n, digits), 'num');
  const delta = n => n == null ? '—' : (n > 0 ? '+' : '') + num(n, 4);
  const factCell = (fact, detail = '') => fact
    ? `<span class="small muted">第 ${esc(fact.version)} 版${detail}</span>
       <div style="white-space:normal;overflow-wrap:anywhere">${esc(fact.evidence)}</div>`
    : '—';
  let budgetRange;

  function shell(kind, title) {
    return `<section class="card" style="margin-top:13px;margin-bottom:13px" data-energy-operations="${kind}">
      <div class="card-head"><h2 class="card-title">${esc(title)}</h2></div>
      <div class="card-body" data-energy-operations-content aria-live="polite"><p class="muted">正在读取数据…</p></div>
    </section>`;
  }

  function table(title, columns, rows) {
    return `<div class="table-wrap"><table class="tb" aria-label="${esc(title)}">
      <thead><tr>${columns.map(c => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead>
      <tbody>${rows || `<tr><td colspan="${columns.length}"><div class="tb-empty">当前期间暂无记录</div></td></tr>`}</tbody>
    </table></div>`;
  }

  function action(label, period, key = '') {
    return `<button class="btn btn-sm" type="button" data-operations-edit="${esc(period)}"
      data-operations-key="${esc(key)}">${esc(label)}</button>`;
  }

  function stageTable(view) {
    const rows = view.months.flatMap(m => m.stages.map(s => {
      const fact = s.fact;
      const note = m.boundaryRevision == null ? '待确认正式边界' :
        s.status === 'stale' ? '边界已修订，待重新核对' :
        s.status === 'missing' ? '待补环节数据' : methods[s.status];
      const edit = view.canEdit && !m.locked && m.boundaryRevision != null ? action(fact ? '修订' : '登记', m.period, s.stage) : '';
      return `<tr>${td(m.period)}${td(stageNames[s.stage])}${number(fact?.inputTce)}${number(fact?.outputTce)}
        ${td(percent(s.efficiency), 'num')}${number(fact?.lossTce)}${td(percent(s.lossRate), 'num')}
        ${td(delta(s.gapTce), 'num')}${td(delta(s.upstreamGapTce), 'num')}${number(m.boundaryLossTce)}
        ${td(note)}<td>${factCell(fact, ' · 边界第 ' + esc(fact?.boundaryRevision ?? '') + ' 版')} ${edit}</td></tr>`;
    })).join('');
    return `<p class="small muted">按转换、输配、终端利用核对。每行差额为输入减有效输出再减损失，衔接差额为上一环节有效输出减本环节输入。工程估算单独显示，月度边界仍以确认记录为准。</p>
      ${table('分环节能流与损失', ['月份','环节','输入 (tce)','有效输出 (tce)','环节效率','损失 (tce)','损失率',
        '环节差额 (tce)','与上环节差额 (tce)','当月边界损失 (tce)','状态','来源依据'], rows)}`;
  }

  function costTable(view) {
    const rows = view.rows.map(r => {
      const f = r.fact;
      return `<tr>${td(r.period)}${td(r.fuel)}${number(r.activity)}${td(r.unit)}
        ${number(f?.invoiceYuan, 2)}${number(f?.priceYuan)}${number(f?.fixedYuan, 2)}
        ${number(r.estimatedYuan, 2)}${td(r.differenceYuan == null ? '—' : value(r.differenceYuan, 2), 'num')}
        ${td(r.excluded ? '排除 ' + r.excluded + ' 条读数' : r.activity == null ? '待补计量' :
          f?.priceYuan == null ? '待补费率' : '可测算')}
        <td>${factCell(f)} ${view.canEdit ? action(f ? '修订' : '登记', r.period, r.fuel) : ''}</td></tr>`;
    }).join('');
    return `<div class="toolbar" style="margin-bottom:8px">${view.canEdit ? action('登记账单或费率', '', '') : ''}</div>
      <p class="small muted">测算费用为同期可用量乘以单位费率，再加已登记的固定费用。差额为账单实付减测算，账单与费率采用同一费用范围及含税口径。</p>
      ${table('月度用能成本', ['月份','能源','计量量','费率单位基准','账单实付 (元)','单位费率 (元/基准)',
        '固定费用 (元)','测算费用 (元)','账单差额 (元)','计量或费率状态','财务依据'], rows)}`;
  }

  function budgetTable(view, planning) {
    const usedDifference = n => `<td class="num">${esc(delta(n))}
      ${n > 0 ? '<div><span class="tag tag-danger">实际已超</span></div>' : ''}</td>`;
    const pending = new Set(planning.adjustments.filter(a => a.record.status === 'pending').map(a => a.record.period));
    const rows = view.months.map(m => {
      const b = m.budget;
      const locked = ['approved', 'locked'].includes(m.accountingState);
      const edit = !b && view.canEdit ? action('登记预算', m.period)
        : b && pending.has(m.period) ? '<span class="tag tag-warn">调整待审批</span>'
        : b && locked ? '<span class="small muted">核算已关闭</span>'
        : b && planning.canApply ? action('申请调整', m.period, 'adjust') : '';
      return `<tr>${td(m.period)}${number(b?.energyTce)}${number(m.energyActual)}${usedDifference(m.energyDifference)}
        ${td(percent(m.energyRate), 'num')}${number(b?.carbonTco2e)}${number(m.carbonActual)}
        ${usedDifference(m.carbonDifference)}${td(percent(m.carbonRate), 'num')}
        <td>${esc(accounting[m.accountingState] || m.accountingState)}
          ${m.calculationVersion ? '<div class="small muted">核算第 ' + esc(m.calculationVersion) + ' 版</div>' : ''}
          ${m.energyActual == null && ['approved','locked'].includes(m.accountingState) ? '<div class="small muted">待核对能源读数</div>' : ''}</td>
        <td>${factCell(b)} ${edit}
          ${b ? `<button type="button" class="btn btn-sm" data-budget-decomposition="${esc(m.period)}">查看预算分解</button>` : ''}</td></tr>`;
    }).join('');
    const exceeded = view.months.filter(m => m.energyDifference > 0 || m.carbonDifference > 0);
    const gaps = view.months.filter(m => !m.budget || m.energyActual == null || m.carbonActual == null);
    const periods = list => list.map(m => esc(m.period)).join('、') || '无';
    return `<h3 class="card-title">执行对比 · ${periods(view.months)}</h3>
      <p class="small">实际超支月份　${periods(exceeded)}　·　缺预算或实际值　${periods(gaps)}</p>
      <p class="small muted">实际碳排放取已批准或锁定的月度核算总量。同一期间的有效设备读数用于计算实际能耗。执行率为实际除以预算，预算为零时仅比较差额。</p>
      ${table('用能与碳排放预算执行', ['月份','用能预算 (tce)','能耗实际 (tce)','能耗差额 (tce)','用能执行率',
        '碳预算 (tCO₂e)','碳排放实际 (tCO₂e)','碳排放差额 (tCO₂e)','碳预算执行率','实际值依据','预算依据'], rows)}`;
  }

  function adjustmentTable(planning) {
    const statuses = { pending: ['tag-warn', '待审批'], approved: ['tag-ok', '已生效'], rejected: ['tag-muted', '已驳回'] };
    const rows = planning.adjustments.map(item => {
      const a = item.record;
      const [cls, status] = statuses[a.status];
      return `<tr>${td(a.period)}${td(value(a.previousEnergy) + ' → ' + value(a.proposedEnergy), 'num')}
        ${td(value(a.previousCarbon) + ' → ' + value(a.proposedCarbon), 'num')}${td(a.applicant)}
        <td><span class="tag ${cls}">${status}</span>${item.decomposition ? '<div class="small muted">含预算分解</div>' : ''}</td>
        <td><button type="button" class="btn btn-sm" data-adjustment-detail="${a.id}">查看申请</button>
          ${item.canReview ? `<button type="button" class="btn btn-sm" data-adjustment-decision="${a.id}">审批</button>` : ''}</td></tr>`;
    }).join('');
    return `<div style="margin-top:13px"><h3 class="card-title" data-budget-adjustments>预算调整审批</h3>
      <p class="small muted">申请经另一账号的企业管理员批准后生效。已批准或锁定的核算月份禁止调整。</p>
      ${table('预算调整审批', ['月份','用能预算变动 (tce)','碳预算变动 (tCO₂e)','申请人','状态','操作'], rows)}</div>`;
  }

  function adjustmentDetail(a) {
    return `<dl class="detail-fields">
      <div><dt>月份</dt><dd>${esc(a.period)} · 原预算第 ${esc(a.baseVersion)} 版</dd></div>
      <div><dt>用能预算</dt><dd>${value(a.previousEnergy)} → ${value(a.proposedEnergy)} tce</dd></div>
      <div><dt>碳排放预算</dt><dd>${value(a.previousCarbon)} → ${value(a.proposedCarbon)} tCO₂e</dd></div>
      <div><dt>申请人及时间</dt><dd>${esc(a.applicant)} · ${esc(a.appliedAt?.replace('T', ' '))}</dd></div>
      <div><dt>调整理由</dt><dd style="overflow-wrap:anywhere">${esc(a.reason)}</dd></div>
      <div><dt>来源依据</dt><dd style="overflow-wrap:anywhere">${esc(a.evidence)}</dd></div>
      ${a.reviewer ? `<div><dt>审批人及时间</dt><dd>${esc(a.reviewer)} · ${esc(a.reviewedAt?.replace('T', ' '))}</dd></div>
        <div><dt>审批意见</dt><dd style="overflow-wrap:anywhere">${esc(a.decision)}</dd></div>` : ''}
      ${a.effectiveVersion ? `<div><dt>生效版本</dt><dd>第 ${esc(a.effectiveVersion)} 版</dd></div>` : ''}</dl>`;
  }

  function reviewAdjustment(item, load) {
    const a = item.record;
    const dialog = modal({ title: '审批预算调整', body: `<form class="stack" id="budget-review">
      ${adjustmentDetail(a)}${BudgetDecomposition.approvalDetails(item)}
      <label for="budget-decision">审批结果</label><select data-ui-select id="budget-decision" name="decision" class="input" required>
        <option value="">请选择</option><option value="approve">批准</option><option value="reject">驳回</option></select>
      <label for="budget-review-note">审批意见</label><textarea id="budget-review-note" name="note" class="input" maxlength="1000" required></textarea>
      <div role="alert" data-review-error></div></form>`,
      foot: '<button class="btn" data-close>取消</button><button type="submit" class="btn btn-primary" form="budget-review">提交审批结果</button>' });
    dialog.el.querySelector('form').onsubmit = async event => {
      event.preventDefault();
      const button = dialog.el.querySelector('[type="submit"]');
      if (button.disabled) return;
      const data = new FormData(event.currentTarget);
      const release = busy(button, '审批中');
      try {
        await CarbonAPI.request('POST', paths.budgets + '/adjustments/' + a.id + '/decision',
          { version: a.version, approved: data.get('decision') === 'approve', note: data.get('note') });
        dialog.close();
        if (await load()) toast('ok', '审批结果已保存');
      } catch (e) {
        dialog.el.querySelector('[data-review-error]').textContent = e.message;
      } finally { release(); }
    };
  }

  function forecastTable(view) {
    const states = {
      forecast_over: ['tag-danger', '预计超预算'], actual_over: ['tag-danger', '实际已超'],
      within: ['tag-ok', '预算内'], insufficient: ['tag-warn', '样本不足'],
      missing_budget: ['tag-muted', '未登记预算']
    };
    const rows = view.months.flatMap(month => [[month.energy, '用能 (tce)'], [month.carbon, '碳排放 (tCO₂e)']].map(([item, label]) => {
      const [cls, state] = states[item.state];
      return `<tr>${td(month.period)}${td(label)}${number(item.budget)}${number(item.forecast)}${number(item.actual)}
        ${td(delta(item.difference), 'num')}<td><span class="tag ${cls}">${state}</span></td></tr>`;
    })).join('');
    const indicators = view.months.flatMap(m => [m.energy, m.carbon]);
    const risk = indicators.filter(m => m.state === 'forecast_over').length;
    const gaps = indicators.filter(m => ['insufficient','missing_budget'].includes(m.state)).length;
    const history = view.history.map(m => `<tr>${td(m.period)}${number(m.energyActual)}${number(m.carbonActual)}</tr>`).join('');
    return `<div class="toolbar" style="flex-wrap:wrap"><h3 class="card-title">双预算滚动预测</h3>
      ${risk ? `<span class="tag tag-danger">预计超预算 ${risk} 项</span>` : ''}
      ${gaps ? `<span class="tag tag-warn">预测缺依据 ${gaps} 项</span>` : ''}
      <button type="button" class="btn btn-sm" data-budget-forecast-range>查看预测期预算</button></div>
      <p class="small muted">用本月之前连续 3 个月的已确认实际值取均值，预测本月及之后 2 个月。两项分别判断，缺一月即暂缓预测。
        有已确认实际值时优先用实际值比较差额。</p>
      ${table('双预算滚动预测', ['月份','指标','预算','预计值','已确认实际','超预算差额','状态'], rows)}
      <details class="detail-disclosure"><summary>查看预测取数月份</summary>
        ${table('预测取数月份', ['月份','确认能耗 (tce)','确认碳排放 (tCO₂e)'], history)}</details>`;
  }

  const field = (name, label, current, required = false) =>
    `<div class="field"><label for="ops-${name}">${esc(label)}</label><input id="ops-${name}" class="input" name="${name}"
       pattern="[0-9]{1,14}([.][0-9]{1,4})?" inputmode="decimal" ${required ? 'required' : ''} value="${esc(current ?? '')}"></div>`;
  const option = (key, label, chosen) =>
    `<option value="${esc(key)}" ${key === chosen ? 'selected' : ''}>${esc(label)}</option>`;
  const commonEvidence = fact =>
    `<label for="ops-evidence">来源依据</label><textarea id="ops-evidence" name="evidence" class="input" rows="3"
       maxlength="512" required placeholder="凭证编号、计量记录或批准文件">${esc(fact?.evidence || '')}</textarea>`;

  function editConfig(kind, view, period, key) {
    if (kind === 'stages') {
      const month = view.months.find(m => m.period === period);
      const f = month.stages.find(s => s.stage === key).fact;
      return { title: period + ' · ' + stageNames[key], extra: { boundaryRevision: month.boundaryRevision },
        fact: f, form: field('inputTce', '输入 (tce)', f?.inputTce, true)
          + field('outputTce', '有效输出 (tce)', f?.outputTce, true)
          + field('lossTce', '损失 (tce)', f?.lossTce, true)
          + `<label for="ops-method">数据来源类型</label><select data-ui-select id="ops-method" class="input" name="method" required>
            ${option('', '请选择', f?.method || '')}${Object.entries(methods).map(([k, v]) => option(k, v, f?.method)).join('')}</select>` };
    }
    if (kind === 'costs') {
      const f = view.rows.find(r => r.period === period && r.fuel === key)?.fact;
      return { title: '用能账单和费率', extra: {}, fact: f, form:
        `<label for="ops-period">月份</label><select class="input" data-ui-select name="period" id="ops-period" ${period ? 'disabled' : ''}>
          ${view.periods.map(p => option(p, p, period || view.periods.at(-1))).join('')}</select>
        <label for="ops-fuel">能源品种</label><select class="input" data-ui-select name="fuel" id="ops-fuel" ${key ? 'disabled' : ''}>
          ${view.fuels.map(fuel => option(fuel.name, fuel.name + '（' + fuel.unit + '）', key)).join('')}</select>`
        + field('invoiceYuan', '同期结算账单实付 (元)', f?.invoiceYuan)
        + field('priceYuan', '单位费率 (元/所选能源计量单位)', f?.priceYuan)
        + field('fixedYuan', '纳入测算的固定费用 (元)', f?.fixedYuan) };
    }
    const f = view.months.find(m => m.period === period).budget;
    return { title: period + ' · 月度预算', extra: {}, fact: f, form:
      field('energyTce', '用能预算 (tce)', f?.energyTce) + field('carbonTco2e', '碳排放预算 (tCO₂e)', f?.carbonTco2e) };
  }

  function openEditor(kind, view, button, load) {
    const p = button.dataset.operationsEdit, key = button.dataset.operationsKey;
    const config = editConfig(kind, view, p, key);
    const adjusts = kind === 'budgets' && key === 'adjust';
    const reason = adjusts ? `<p class="small muted">保留不调整的一项原金额。留空表示取消该项预算，至少保留一项。</p>
      <label for="ops-reason">调整理由</label><textarea id="ops-reason" class="input" rows="3" maxlength="1000"
        name="reason" required></textarea>` : '';
    const dialog = modal({ title: adjusts ? p + ' · 申请预算调整' : config.title,
      body: `<form class="stack" id="monthly-operations-edit">${config.form}${reason}${commonEvidence(adjusts ? null : config.fact)}
        <div role="alert" data-operations-error></div></form>`,
      foot: '<button class="btn" data-close>取消</button><button class="btn btn-primary" type="submit" form="monthly-operations-edit">'
        + (adjusts ? '提交调整申请' : '确认保存') + '</button>',
      onClose: () => { if (button.isConnected) button.focus(); } });
    const form = dialog.el.querySelector('form');
    form.querySelector('input:not([hidden]):not([disabled]), .sel-trigger:not([disabled])')?.focus();
    form.onsubmit = async event => {
      event.preventDefault();
      const save = dialog.el.querySelector('[type="submit"]');
      if (save.disabled) return;
      const values = new FormData(form);
      const period = p || values.get('period');
      const body = { ...config.extra, version: config.fact?.version ?? 0, evidence: values.get('evidence') };
      form.querySelectorAll('input[name]').forEach(input => { body[input.name] = values.get(input.name) || null; });
      if (kind === 'stages') body.method = values.get('method');
      if (kind === 'costs') body.fuel = key || values.get('fuel');
      const endpoint = paths[kind] + (adjusts ? '/adjustments/months/' : '/') + period + (kind === 'stages' ? '/' + key : '');
      if (adjusts) {
        body.baseVersion = body.version;
        delete body.version;
        body.reason = values.get('reason');
      }
      const release = busy(save, '保存中');
      try {
        await CarbonAPI.request(adjusts ? 'POST' : 'PUT', endpoint, body);
        dialog.close();
        if (await load()) toast('ok', adjusts ? '调整申请已提交' : '已保存并读取最新记录');
      } catch (e) {
        dialog.el.querySelector('[data-operations-error]').textContent = e.message;
      } finally { release(); }
    };
  }

  function previousMonths() {
    const today = new Date();
    const format = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
    return { from: format(new Date(today.getFullYear(), today.getMonth() - 3, 1)),
      to: format(new Date(today.getFullYear(), today.getMonth() - 1, 1)) };
  }

  function mount(root, kind, range, onSaved) {
    const host = root.querySelector('[data-energy-operations-content]');
    if (!host) return;
    const render = { stages: stageTable, costs: costTable, budgets: budgetTable }[kind];
    let generation = 0;
    let scopes;
    const load = async () => {
      const current = ++generation;
      if (kind === 'budgets') loadForecast(current);
      try {
        const query = '?' + new URLSearchParams(range);
        const dataRequest = CarbonAPI.request('GET', paths[kind] + query);
        const planningRequest = kind === 'budgets' ? CarbonAPI.request('GET', paths[kind] + '/adjustments' + query) : null;
        const [data, planning] = await Promise.all([dataRequest, planningRequest]);
        if (!host.isConnected || current !== generation) return false;
        host.innerHTML = render(data, planning) + (planning ? adjustmentTable(planning) : '');
        host.querySelectorAll('[data-operations-edit]').forEach(b => b.onclick = () => openEditor(kind, data, b, async () => {
          const ready = await load();
          if (ready) onSaved?.();
          return ready;
        }));
        if (planning) {
          const adjustmentById = new Map(planning.adjustments.map(item => [String(item.record.id), item]));
          host.querySelectorAll('[data-adjustment-detail]').forEach(b => b.onclick = () => {
            const item = adjustmentById.get(b.dataset.adjustmentDetail);
            modal({ title: '预算调整申请', body: adjustmentDetail(item.record) + BudgetDecomposition.approvalDetails(item) });
          });
          host.querySelectorAll('[data-adjustment-decision]').forEach(b => b.onclick = () =>
            reviewAdjustment(adjustmentById.get(b.dataset.adjustmentDecision), load));
          scopes.setMonths(data.months.map(m => m.period));
          host.querySelectorAll('[data-budget-decomposition]').forEach(b => b.onclick = () =>
            scopes.select(b.dataset.budgetDecomposition, true));
        }
        return true;
      } catch (e) {
        if (!host.isConnected || current !== generation) return false;
        host.innerHTML = `<p role="alert">${esc(e.message)}</p><button class="btn btn-sm" data-operations-retry>重试</button>`;
        host.querySelector('[data-operations-retry]').onclick = load;
        return false;
      }
    };
    async function loadForecast(current) {
      const panel = root.querySelector('[data-budget-forecast]');
      try {
        const data = await CarbonAPI.request('GET', paths.budgets + '/forecast');
        if (!panel.isConnected || current !== generation) return;
        panel.innerHTML = forecastTable(data);
        panel.querySelector('[data-budget-forecast-range]').onclick = () => {
          const form = root.querySelector('[data-budget-filters]');
          form.elements.from.value = data.from;
          form.elements.to.value = data.to;
          [form.elements.from, form.elements.to].forEach(input => input.dispatchEvent(new Event('change')));
          form.requestSubmit();
        };
      } catch (e) {
        if (!panel.isConnected || current !== generation) return;
        panel.innerHTML = `<p role="alert">滚动预测读取失败：${esc(e.message)}</p><button class="btn btn-sm">重试</button>`;
        panel.querySelector('button').onclick = () => loadForecast(current);
      }
    }
    if (kind === 'budgets') {
      range = budgetRange ||= previousMonths();
      host.insertAdjacentHTML('beforebegin', `<div class="card-body" data-budget-forecast aria-live="polite">
        <p class="muted">正在读取滚动预测…</p></div><form class="card-body filters" data-budget-filters>
        <div class="field"><label for="budget-from">开始月份</label>
        <input class="input" type="month" data-ui-month id="budget-from" name="from" required value="${esc(range.from)}"></div>
        <div class="field"><label for="budget-to">结束月份</label>
        <input class="input" type="month" data-ui-month id="budget-to" name="to" required value="${esc(range.to)}"></div>
        <div class="field"><button class="btn btn-primary" type="submit">查询预算</button></div></form>`);
      UI.enhanceForm(root.querySelector('[data-budget-filters]'));
      root.querySelector('[data-budget-filters]').onsubmit = e => {
        e.preventDefault();
        const fields = new FormData(e.currentTarget);
        Object.assign(range, { from: fields.get('from'), to: fields.get('to') });
        host.innerHTML = '<p class="muted">正在读取数据…</p>';
        load();
      };
      host.insertAdjacentHTML('afterend', '<div class="card-body" data-budget-scopes aria-live="polite">正在读取预算分解…</div>');
      scopes = BudgetDecomposition.mount(root.querySelector('[data-budget-scopes]'), load);
    }
    load();
  }

  window.EnergyOperations = { shell, mount };
})();
