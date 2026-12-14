/* 企业月度双预算分解与实际、预测的对比。 */
const BudgetDecomposition = (() => {
  const { esc, num, modal, busy, toast } = UI;
  const rootPath = '/energy-budgets';
  const dimensions = { workshop: '车间', department: '责任部门' };
  const states = {
    missing_budget: ['tag-muted', '未分解本项'], pending_actual: ['tag-warn', '待确认实际'],
    insufficient: ['tag-warn', '预测样本不足'], within: ['tag-ok', '预算内'],
    actual_over: ['tag-danger', '实际已超'], forecast_over: ['tag-danger', '预计超预算']
  };
  const value = n => num(n, 4);
  const td = n => `<td class="num">${value(n)}</td>`;
  const field = (id, label, control) => `<div class="field"><label for="bdec-${id}">${label}</label>${control}</div>`;
  const input = (id, label, initial, attrs = '') => field(id, label,
    `<input class="input" id="bdec-${id}" name="${id}" value="${esc(initial ?? '')}" ${attrs}>`);
  const money = (id, label, initial) => input(id, label, initial, 'inputmode="decimal" pattern="[0-9]{1,14}([.][0-9]{1,4})?"');
  const area = (id, label, limit) => field(id, label,
    `<textarea class="input" id="bdec-${id}" name="${id}" rows="2" maxlength="${limit}" required></textarea>`);
  const option = (value, label, current) => `<option value="${esc(value)}" ${String(value) === String(current) ? 'selected' : ''}>${esc(label)}</option>`;
  const table = (title, labels, rows) => `<div class="table-wrap"><table class="tb" aria-label="${title}"><thead><tr>
    ${labels.map(l => '<th scope="col">' + l + '</th>').join('')}</tr></thead><tbody>${rows ||
    `<tr><td colspan="${labels.length}"><div class="tb-empty">暂无已批准的分解方案</div></td></tr>`}</tbody></table></div>`;
  const unitName = u => u.name + ' · ' + u.code;

  function editor(title, body, save, commit, reload, setup) {
    const dialog = modal({ title, body: `<form class="stack" id="budget-decomposition-form">${body}<div role="alert" data-bdec-error></div></form>`,
      foot: `<button type="button" class="btn" data-close>取消</button>
        <button type="submit" class="btn btn-primary" form="budget-decomposition-form">${save}</button>` });
    const form = dialog.el.querySelector('form');
    setup?.(form);
    form.onsubmit = async event => {
      event.preventDefault();
      const button = dialog.el.querySelector('[type="submit"]');
      if (button.disabled) return;
      const release = busy(button, '处理中');
      const error = form.querySelector('[data-bdec-error]');
      try {
        error.textContent = '';
        await commit(new FormData(form), form);
        dialog.close();
        await reload();
        toast('ok', '已保存');
      } catch (e) { error.textContent = e.message; }
      finally { release(); }
    };
  }

  function addDepartment(reload) {
    editor('登记预算责任部门',
      input('code', '部门编码', '', 'maxlength="64" required') + input('name', '部门名称', '', 'maxlength="120" required'),
      '保存责任部门', fd => CarbonAPI.request('POST', rootPath + '/decomposition/departments',
        { code: fd.get('code'), name: fd.get('name') }), reload);
  }

  function edit(view, reload) {
    const parent = view.enterprise;
    const previous = view.decomposition?.plan;
    const start = previous?.dimension || (view.options.workshops.length ? 'workshop' : 'department');
    let lineId = 0;
    editor('申请预算分解调整', `<p>月份 ${esc(view.period)} · 企业预算第 ${parent.version} 版</p>
      ${money('enterpriseEnergy', '拟生效企业用能预算 (tce)', parent.energyTce)}
      ${money('enterpriseCarbon', '拟生效企业碳排放预算 (tCO₂e)', parent.carbonTco2e)}
      ${field('dimension', '分解维度', `<select class="input" data-ui-select id="bdec-dimension" name="dimension">
        ${Object.entries(dimensions).map(([key, label]) => option(key, label, start)).join('')}</select>`)}
      <div data-bdec-lines class="stack"></div>
      <button type="button" class="btn btn-sm" data-bdec-add>添加分解单位</button>
      <p class="small muted" data-bdec-summary aria-live="polite"></p>
      ${area('reason', '调整理由', 1000)}${area('evidence', '预算和设备归属依据', 512)}`,
      '提交分解申请', (fd, form) => {
        const lines = [...form.querySelectorAll('[data-bdec-line]')].map(row => ({
          unitId: Number(row.querySelector('[data-bdec-unit]').value),
          energyTce: row.querySelector('[data-bdec-energy]').value || null,
          carbonTco2e: row.querySelector('[data-bdec-carbon]').value || null,
          deviceIds: [...row.querySelectorAll('[data-bdec-meter]:checked')].map(d => Number(d.value))
        }));
        return CarbonAPI.request('POST', rootPath + '/adjustments/months/' + view.period, {
          baseVersion: parent.version, energyTce: fd.get('enterpriseEnergy') || null, carbonTco2e: fd.get('enterpriseCarbon') || null,
          evidence: fd.get('evidence'), reason: fd.get('reason'), decomposition: { dimension: fd.get('dimension'), lines }
        });
      }, reload, form => {
        const dimension = form.elements.dimension;
        const host = form.querySelector('[data-bdec-lines]');
        const add = form.querySelector('[data-bdec-add]');
        const summary = form.querySelector('[data-bdec-summary]');
        const catalog = () => dimension.value === 'workshop' ? view.options.workshops : view.options.departments;
        const preview = () => {
          const sum = kind => [...host.querySelectorAll('[data-bdec-' + kind + ']')].reduce((total, i) => total + (Number(i.value) || 0), 0);
          const text = (enterprise, kind, title, unit) => {
            const assigned = sum(kind);
            return title + '已分解 ' + value(assigned) + ' ' + unit + (enterprise === '' ? '，企业未登记'
              : '，企业预留 ' + value(Number(enterprise) - assigned) + ' ' + unit);
          };
          summary.textContent = text(form.elements.enterpriseEnergy.value, 'energy', '用能', 'tce') + ' · '
            + text(form.elements.enterpriseCarbon.value, 'carbon', '碳排放', 'tCO₂e');
        };
        form.addEventListener('input', preview);
        const syncButtons = () => {
          const buttons = host.querySelectorAll('[data-bdec-remove]');
          buttons.forEach(b => { b.disabled = buttons.length === 1; });
          add.disabled = buttons.length >= Math.min(catalog().length, 100);
          preview();
        };
        const append = prior => {
          const id = ++lineId;
          const wrapper = document.createElement('fieldset');
          wrapper.className = 'stack fieldset-plain fieldset-panel';
          wrapper.dataset.bdecLine = '';
          wrapper.innerHTML = `<legend>分解单位</legend>
            ${field('unit-' + id, '选择单位', `<select class="input" data-ui-select id="bdec-unit-${id}" data-bdec-unit required>
              ${option('', '请选择', '')}${catalog().map(u => option(u.id, unitName(u), prior?.unit.id)).join('')}</select>`)}
            ${field('energy-' + id, '分解用能预算 (tce)', `<input class="input" id="bdec-energy-${id}" data-bdec-energy
              value="${esc(prior?.energyTce ?? '')}" inputmode="decimal" pattern="[0-9]{1,14}([.][0-9]{1,4})?">`)}
            ${field('carbon-' + id, '分解碳排放预算 (tCO₂e)', `<input class="input" id="bdec-carbon-${id}" data-bdec-carbon
              value="${esc(prior?.carbonTco2e ?? '')}" inputmode="decimal" pattern="[0-9]{1,14}([.][0-9]{1,4})?">`)}
            <div><b>本月计量设备</b>
              ${input('meter-filter-' + id, '搜索设备名称或编号', '', 'data-bdec-search')}
              <div class="stack" style="max-height:140px;overflow:auto" data-bdec-devices></div></div>
            <button type="button" class="btn btn-sm" data-bdec-remove>移除本行</button>`;
          const select = wrapper.querySelector('[data-bdec-unit]');
          const panel = wrapper.querySelector('[data-bdec-devices]');
          const search = wrapper.querySelector('[data-bdec-search]');
          const paintDevices = selected => {
            const devices = view.options.meters.filter(m => dimension.value === 'department' || m.facilityId === Number(select.value));
            panel.innerHTML = devices.map(m => `<label class="row check-choice" data-bdec-meter-name="${esc(unitName(m).toLowerCase())}">
              <input type="checkbox" data-bdec-meter value="${m.id}" ${selected.has(m.id) ? 'checked' : ''}>
              ${esc(unitName(m))} · ${esc(m.fuel)}</label>`).join('') || '<p class="muted">当前单位暂无可用设备</p>';
            search.value = '';
          };
          select.onchange = () => {
            if (dimension.value === 'workshop') paintDevices(new Set());
          };
          search.oninput = () => {
            const term = search.value.trim().toLowerCase();
            panel.querySelectorAll('[data-bdec-meter-name]').forEach(l => {
              l.style.display = l.dataset.bdecMeterName.includes(term) ? '' : 'none';
            });
          };
          wrapper.querySelector('[data-bdec-remove]').onclick = () => { wrapper.remove(); syncButtons(); };
          host.appendChild(wrapper);
          UI.enhanceForm(wrapper);
          paintDevices(new Set(prior?.meters.map(m => m.id)));
          syncButtons();
        };
        const reset = () => {
          host.innerHTML = '';
          if (!catalog().length) host.innerHTML = '<p class="muted">当前维度暂无可用单位，请先登记台账。</p>';
          else if (previous?.dimension === dimension.value) previous.lines.forEach(append);
          else append(null);
          syncButtons();
        };
        dimension.onchange = reset;
        add.onclick = () => append(null);
        reset();
      });
  }

  function measure(m) {
    const [cls, text] = states[m.status];
    return `${td(m.budget)}${td(m.actual)}${td(m.forecast)}
      <td class="num">${value(m.difference)}<div><span class="tag ${cls}">${text}</span></div></td>`;
  }

  function executionDetails(row, view) {
    const { actual, allocation, samples } = row;
    const ids = new URLSearchParams(allocation.meters.map(m => ['device', String(m.id)]));
    const allowedDevices = ['*', 'device.list'].some(code => (UI.state.pages || []).includes(code));
    modal({ title: '分解用量和排放依据', body: `<p>${esc(unitName(allocation.unit))} · ${esc(view.period)} · 分解版本 ${view.decomposition.effectiveVersion}</p>
      <p>本月设备 · ${allocation.meters.map(m => esc(unitName(m))).join('、')}</p>
      ${allowedDevices ? `<a class="btn btn-sm" href="#/carbon-facility/device/list?${ids}">查看关联设备</a>` : ''}
      <p class="small muted">已确认核算期按本月设备归属读取有效能耗及当期核算明细。缺读设备 ${actual.missingEnergyMeters} 台，
        排除读数 ${actual.excludedReadings} 条，缺排放明细设备 ${actual.missingCarbonMeters} 台。</p>
      ${samples.length ? `<p>预测使用近三个月同一分解单位、相同计量设备及能源品种的已确认实际值。</p>`
        + table('分解预算预测样本', ['月份','确认能耗(tce)','确认碳排放(tCO₂e)'],
          samples.map(s => `<tr><td>${esc(s.period)}</td>${td(s.energyTce)}${td(s.carbonTco2e)}</tr>`).join('')) : ''}` });
  }

  function approvalDetails(item) {
    const change = item.decomposition;
    if (!change) return '';
    const plan = change.proposed;
    const budget = item.record;
    const sum = key => plan.lines.reduce((acc, line) => acc + (line[key] || 0), 0);
    const reserve = (total, key) => total == null ? '—' : value(total - sum(key));
    const rows = data => data.lines.map(l => `<tr><td>${esc(unitName(l.unit))}</td>${td(l.energyTce)}${td(l.carbonTco2e)}
      <td style="white-space:normal">${l.meters.map(m => esc(unitName(m))).join('、')}</td></tr>`).join('');
    const headers = ['单位','用能预算(tce)','碳排放预算(tCO₂e)','计量设备'];
    return `<div><h4>拟生效分解 · ${dimensions[plan.dimension]}</h4>
      <p>企业预留 · 用能 ${reserve(budget.proposedEnergy, 'energyTce')} tce · 碳排放 ${reserve(budget.proposedCarbon, 'carbonTco2e')} tCO₂e</p>
      ${table('拟生效预算分解', headers, rows(plan))}
      ${change.previous ? `<details class="detail-disclosure"><summary>查看原分解方案（${dimensions[change.previous.dimension]}）</summary>
        ${table('原预算分解', headers, rows(change.previous))}</details>` : ''}</div>`;
  }

  function mount(host, reloadBudget) {
    let months = [];
    let active = '';
    let generation = 0;
    const paint = view => {
      const data = view.totals;
      const rows = view.units.map(r => `<tr><td>${esc(unitName(r.allocation.unit))}</td>${measure(r.energy)}${measure(r.carbon)}
        <td><button type="button" class="btn btn-sm" data-bdec-source="${r.allocation.unit.id}">查看分解依据</button></td></tr>`);
      host.innerHTML = `<h3 class="card-title">车间与责任部门预算分解</h3>
        <div class="toolbar budget-decomposition-toolbar">
        ${field('month', '分解月份', `<select class="input" data-ui-select id="bdec-month">${months.map(p => option(p,p,active)).join('')}</select>`)}
        ${view.canApply ? '<button type="button" class="btn btn-primary" data-bdec-edit>申请分解调整</button>' : ''}
        ${CarbonAPI.isAdmin() ? '<button type="button" class="btn" data-bdec-department>登记责任部门</button>' : ''}</div>
        ${view.pending ? '<p class="small muted" role="status">本月已有调整申请待审批，执行对比按当前生效预算计算。</p>' : ''}
        ${['approved','locked'].includes(view.accountingState) ? '<p class="small muted">本月核算已关闭。</p>' : ''}
        <p>维度 · ${dimensions[view.decomposition?.plan.dimension] || '待分解'}
          ${view.decomposition ? ' · 已生效第 ' + view.decomposition.effectiveVersion + ' 版' : ''}</p>
        <p>企业用能预算 ${value(view.enterprise?.energyTce)} tce，已分解 ${value(data.energyAssigned)}，企业预留 ${value(data.energyReserve)} tce。</p>
        <p>企业碳排放预算 ${value(view.enterprise?.carbonTco2e)} tCO₂e，已分解 ${value(data.carbonAssigned)}，企业预留 ${value(data.carbonReserve)} tCO₂e。</p>
        <p class="small muted">实际超预算优先按已确认实际值判断。预测按同单位、同设备范围的连续 3 个月确认数据计算。</p>
        ${view.enterprise ? table('预算分解执行与预警', ['单位','用能预算(tce)','用能实际','用能预测','用能差额/预警',
          '碳预算(tCO₂e)','排放实际','排放预测','碳差额/预警','操作'], rows.join('')) : '<div class="tb-empty">请先登记本月企业预算</div>'}`;
      UI.enhanceForm(host.querySelector('.budget-decomposition-toolbar'));
      host.querySelector('#bdec-month').onchange = event => select(event.target.value);
      host.querySelector('[data-bdec-edit]')?.addEventListener('click', () => edit(view, reloadBudget));
      host.querySelector('[data-bdec-department]')?.addEventListener('click', () => addDepartment(load));
      host.querySelectorAll('[data-bdec-source]').forEach(b => b.onclick = () =>
        executionDetails(view.units.find(r => r.allocation.unit.id === Number(b.dataset.bdecSource)), view));
    };
    const load = async () => {
      if (!active) return;
      const revision = ++generation;
      try {
        const data = await CarbonAPI.request('GET', rootPath + '/decomposition?' + new URLSearchParams({ period: active }));
        if (!host.isConnected || revision !== generation) return;
        const restoreFilter = document.activeElement?.id === 'bdec-month-picker';
        paint(data);
        if (restoreFilter) host.querySelector('#bdec-month-picker').focus();
      } catch (e) {
        if (!host.isConnected || revision !== generation) return;
        host.innerHTML = `<p role="alert">${esc(e.message)}</p><button type="button" class="btn btn-sm">重试</button>`;
        host.querySelector('button').onclick = load;
      }
    };
    function select(period, focus) {
      active = period;
      if (focus) host.scrollIntoView({ block: 'start' });
      load();
    }
    return { select, setMonths: periods => {
      months = periods;
      select(months.includes(active) ? active : months.at(-1));
    } };
  }
  return { mount, approvalDetails };
})();
