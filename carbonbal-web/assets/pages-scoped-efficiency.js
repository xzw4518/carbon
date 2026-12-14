/* 工序与设备月度对标、优化任务和执行记录。 */
const ScopedEfficiency = (() => {
  const { esc, num, modal, busy, toast, pager, bindPager } = UI;
  const benchmarkPath = '/analysis/energy-efficiency/scoped';
  const taskPath = '/analysis/energy-balance/optimization';
  const balanceRoute = '/carbon-analysis/energy-balance/index';
  const kind = { process: '工序', device: '设备' };
  const state = { submitted: '待审批', approved: '待执行回填', rejected: '已驳回', completed: '已完成' };
  const label = { incomplete: '待核对读数', above: '超过对标值', within: '达到对标值' };
  const dateText = value => esc(value ? String(value).replace('T', ' ').slice(0, 19) : '—');
  const monthParams = period => new URLSearchParams({ from: period, to: period });
  const allowed = page => ['*', page].some(code => (UI.state.pages || []).includes(code));
  const cell = (value, digits) => '<td class="num">' + num(value, digits) + '</td>';
  const action = (label, key, id) => `<button class="btn btn-sm" data-${key}="${id}">${label}</button>`;
  const header = title => `<div class="card-head"><h2 class="card-title">${title}</h2></div>`;
  const empty = text => `<div class="tb-empty">${text}</div>`;
  const table = (title, columns, rows, emptyText) => rows.length
    ? `<div class="table-wrap"><table class="tb" aria-label="${title}"><thead><tr>${columns.map(x => '<th scope="col">' + x + '</th>').join('')}</tr></thead>
      <tbody>${rows.join('')}</tbody></table></div>` : empty(emptyText);
  const stamp = (r, date, actor) => [r[date] ? dateText(r[date]) : '', r[actor] ? esc(r[actor]) : ''].filter(Boolean).join(' · ') || '—';
  const option = (value, labelText, selected) =>
    `<option value="${esc(value)}" ${value === selected ? 'selected' : ''}>${esc(labelText)}</option>`;
  const field = (id, labelText, control) => `<div class="field"><label for="se-${id}">${labelText}</label>${control}</div>`;
  const input = (id, labelText, value, attrs = '') => field(id, labelText,
    `<input class="input" id="se-${id}" name="${id}" value="${esc(value ?? '')}" ${attrs}>`);
  const textarea = (id, labelText, max, value = '') => field(id, labelText,
    `<textarea class="input" id="se-${id}" name="${id}" maxlength="${max}" rows="3" required>${esc(value)}</textarea>`);

  const scopeName = (b, meters) => b.kind === 'device' && meters[0]
    ? meters[0].name + ' · ' + meters[0].code : b.name + ' · ' + b.code;

  function deviceLinks(meters) {
    const names = meters.map(m => esc(m.name + '（' + m.code + '）')).join('、');
    if (!meters.length || !allowed('device.list')) return names || '—';
    const params = new URLSearchParams(meters.map(m => ['device', String(m.id)]));
    return `<div>${names}</div><a class="btn btn-sm" href="#/carbon-facility/device/list?${params}">查看关联设备</a>`;
  }

  function basis(c) {
    const b = c.benchmark;
    return `<dl class="detail-fields"><div><dt>对象与月份</dt><dd>${esc(scopeName(b, c.meters))} · ${esc(b.period)}</dd></div>
      <div><dt>计量设备</dt><dd>${deviceLinks(c.meters)}</dd></div>
      <div><dt>有效产出与依据</dt><dd>${num(b.outputQty, 4)} ${esc(b.outputUnit)} · ${esc(b.outputEvidence)}</dd></div>
      <div><dt>对标值与依据</dt><dd>${num(b.target, 8)} tce/${esc(b.outputUnit)} · ${esc(b.targetEvidence)}</dd></div>
      <div><dt>计量与对标结果</dt><dd>${num(c.energyTce, 4)} tce · 单耗 ${num(c.intensity, 8)} tce/${esc(b.outputUnit)}</dd></div>
      ${c.status === 'above' ? `<div><dt>达到目标的节能估算</dt><dd>${num(c.savingTce, 4)} tce（按当月产出）</dd></div>` : ''}</dl>`;
  }

  function strategyBasis(c, strategy) {
    return `${basis(c)}<p><b>建议动作</b> · ${esc(strategy.action)}</p>
      <p class="small muted">预计节能量 = 当月有效读数折标量 − 目标单耗 × 当月产出。按各能源当月折标能耗占比分摊。</p>
      ${table('分能源有效读数', ['能源品种','折标能耗(tce)','纳入读数'], (c.fuels || []).map(f =>
        `<tr><td>${esc(f.fuel)}</td>${cell(f.tce, 4)}${cell(f.readings, 0)}</tr>`), '缺少分能源有效读数')}`;
  }

  function costDetails(cost) {
    if (!cost) return '<p class="muted">本任务暂无费率测算记录</p>';
    const cards = cost.fuels.map(f => {
      const t = f.tariff;
      return `<section class="detail-group"><h4>${esc(f.fuel)}</h4><dl class="detail-fields">
        <div><dt>分摊节能量 (tce)</dt><dd>${num(f.allocatedTce, 8)}</dd></div>
        <div><dt>原单位节能量</dt><dd>${num(f.estimatedActivity, 8)} ${esc(f.unit)}</dd></div>
        <div><dt>单位费率 (元)</dt><dd>${num(t?.priceYuan, 4)}</dd></div>
        <div><dt>预计节约费 (元)</dt><dd>${num(f.estimatedYuan, 2)}</dd></div>
        <div><dt>企业账单实付 (元)</dt><dd>${num(t?.invoiceYuan, 2)}</dd></div>
        <div><dt>已登记固定费 (元)</dt><dd>${num(t?.fixedYuan, 2)}</dd></div>
        <div class="detail-full"><dt>费率凭证与版本</dt><dd>${t ? `第 ${esc(t.version)} 版 · ${esc(t.evidence)}` : '未登记费率依据'}</dd></div>
        </dl></section>`;
    }).join('');
    return `<p>当月企业费率依据 · ${esc(cost.period)}</p>
      <p class="small muted">预计节约费按分摊节能量换算回原能源单位，再乘以变动费率。账单实付和固定费用在此供核对。</p>
      ${cost.estimatedYuan == null ? `<p role="status">待核对费率 · ${esc(cost.missingTariffs.join('、'))}</p>`
          : `<p><b>预计节约费 ${num(cost.estimatedYuan, 2)} 元</b></p>`}
      ${cards || empty('暂无可分摊的能源')}`;
  }

  function strategyTaskBasis(task) {
    const source = task.source;
    if (!source.strategy) return '';
    return strategyBasis(source, source.strategy) + (CarbonAPI.isAdmin() && allowed('analysis.strategy') ?
      '<details class="detail-disclosure" data-se-task-cost><summary>查看发起时的成本依据</summary><div data-se-cost-result></div></details>' : '');
  }

  function loadTaskCost(host, id) {
    const section = host.querySelector('[data-se-task-cost]');
    if (!section) return;
    const result = section.querySelector('[data-se-cost-result]');
    section.ontoggle = async () => {
      if (!section.open || section.dataset.load) return;
      section.dataset.load = 'pending';
      result.textContent = '正在读取发起时的成本依据…';
      try {
        const cost = await CarbonAPI.request('GET', taskPath + '/' + id + '/strategy-cost');
        if (result.isConnected) result.innerHTML = costDetails(cost);
        section.dataset.load = 'ready';
      } catch (e) {
        delete section.dataset.load;
        if (result.isConnected) result.textContent = e.message;
      }
    };
  }

  function editor(title, body, buttonText, submit, refresh, configure) {
    const dialog = modal({ title, body: `<form class="stack" id="scoped-efficiency-form">${body}<div role="alert" class="err-msg" data-se-error></div></form>`,
      foot: `<button class="btn" data-close>取消</button><button class="btn btn-primary" type="submit" form="scoped-efficiency-form">${buttonText}</button>` });
    const form = dialog.el.querySelector('form');
    configure?.(form);
    form.onsubmit = async event => {
      event.preventDefault();
      const button = dialog.el.querySelector('[type="submit"]');
      if (button.disabled) return;
      const done = busy(button, '保存中');
      const error = form.querySelector('[data-se-error]');
      try {
        error.textContent = '';
        await submit(new FormData(form));
        dialog.close();
        if (await refresh()) toast('ok', '已保存');
      } catch (e) {
        error.textContent = e.message;
      } finally {
        done();
      }
    };
  }

  function editBenchmark(view, comparison, refresh) {
    const b = comparison?.benchmark;
    const selected = comparison?.meters || [];
    const meters = [...new Map([...view.meters, ...selected].map(m => [m.id, m])).values()];
    const meterChoices = meters.map(m => {
      const id = m.id;
      return `<label class="row check-choice" data-se-meter-text="${esc((m.name + ' ' + m.code).toLowerCase())}">
        <input type="checkbox" name="meter" value="${id}" ${selected.some(x => x.id === id) ? 'checked' : ''}
          ${b?.kind === 'device' && !selected.some(x => x.id === id) ? 'disabled' : ''}>
        ${esc(m.name + ' · ' + m.code + (m.disabled ? '（已禁用）' : ''))}</label>`;
    }).join('');
    const startKind = b?.kind || 'process';
    editor(b ? '修订月度对标' : '登记月度对标',
      field('period', '月份', `<select class="input" data-ui-select id="se-period" name="period" ${b ? 'disabled' : ''}>
        ${view.periods.map(p => option(p, p, b?.period || view.periods.at(-1))).join('')}</select>`)
      + field('kind', '对象类别', `<select class="input" data-ui-select id="se-kind" name="kind" ${b ? 'disabled' : ''}>
        ${Object.entries(kind).map(([key, text]) => option(key, text, startKind)).join('')}</select>`)
      + `<div class="stack" data-se-process>
        ${input('code', '工序编码', b?.code, 'maxlength="64"' + (b ? ' readonly' : ''))}
        ${input('name', '工序名称', b?.name, 'maxlength="120"' + (b ? ' readonly' : ''))}</div>`
      + `<fieldset class="stack fieldset-plain fieldset-panel"><legend>计量设备</legend>${input('meter-filter', '搜索设备名称或编号', '')}
        <div class="stack" style="max-height:160px;overflow:auto">${meterChoices || empty('当前无支持折标的设备')}</div></fieldset>`
      + input('outputQty', '当月有效产出量', b?.outputQty, 'type="number" min="0.0001" step="0.0001" required')
      + input('outputUnit', '产出单位（如件、吨）', b?.outputUnit, 'maxlength="32" required')
      + '<p class="small muted" role="status" data-meter-preview></p>'
      + input('target', '目标单耗（tce / 产出单位）', b?.target, 'type="number" min="0.00000001" step="0.00000001" required')
      + textarea('outputEvidence', '产出依据', 512, b?.outputEvidence)
      + textarea('targetEvidence', '对标依据', 512, b?.targetEvidence),
      '保存对标', fd => {
        const data = Object.fromEntries(fd);
        const selectedKind = b?.kind || data.kind;
        let ids = fd.getAll('meter').map(Number);
        if (b?.kind === 'device') ids = selected.map(m => m.id);
        return CarbonAPI.request('PUT', benchmarkPath, {
          id: b?.id, version: b?.version ?? 0, period: b?.period || data.period, kind: selectedKind,
          code: data.code, name: data.name, deviceIds: ids, outputQty: data.outputQty, outputUnit: data.outputUnit,
          target: data.target, outputEvidence: data.outputEvidence, targetEvidence: data.targetEvidence
        });
      }, refresh, form => {
        const select = form.elements.kind;
        const sync = () => {
          const process = select.value === 'process';
          form.querySelector('[data-se-process]').style.display = process ? '' : 'none';
          form.elements.code.required = process;
          form.elements.name.required = process;
        };
        const preview = () => {
          const names = [...form.querySelectorAll('[name="meter"]:checked')].map(el => el.closest('label').textContent.trim());
          form.querySelector('[data-meter-preview]').textContent =
            '已选 ' + names.length + ' 台 · ' + (names.join('、') || '请选择计量设备') + ' · 单耗单位 tce/' + (form.elements.outputUnit.value.trim() || '待填产出单位');
        };
        form.addEventListener('input', preview);
        form.addEventListener('change', preview);
        preview();
        select.onchange = sync;
        sync();
        form.querySelector('#se-meter-filter').oninput = event => {
          const term = event.target.value.trim().toLowerCase();
          form.querySelectorAll('[data-se-meter-text]').forEach(row => {
            row.hidden = !row.dataset.seMeterText.includes(term);
            row.style.display = row.hidden ? 'none' : '';
          });
        };
        form.querySelectorAll('input[name="meter"]').forEach(box => box.onchange = () => {
          if (select.value === 'device' && box.checked) form.querySelectorAll('input[name="meter"]:checked')
            .forEach(other => { if (other !== box) other.checked = false; });
        });
      });
  }

  function benchmarkContent(host, data, refresh) {
    const comparisons = data.comparisons;
    const draw = (page = 1) => {
      const rows = comparisons.slice((page - 1) * 10, page * 10).map(c => {
        const b = c.benchmark;
        const params = monthParams(b.period);
        params.set('benchmark', b.id);
        return `<tr><td>${esc(b.period)}</td><td>${kind[b.kind]}</td><td>${esc(scopeName(b, c.meters))}</td>
          ${cell(c.energyTce, 4)}<td>${num(b.outputQty, 4)} ${esc(b.outputUnit)}</td>
          ${cell(c.intensity, 8)}${cell(b.target, 8)}<td>${label[c.status]}
            ${c.status === 'incomplete' ? `<div class="small muted">缺读设备 ${c.missingMeters} 台，排除 ${c.excludedReadings} 条</div>` : ''}</td>
          <td><div class="toolbar">${action('查看对标依据', 'se-basis', b.id)}
            ${data.canEdit ? action('修订', 'se-edit', b.id) : ''}
            ${c.status === 'above' && allowed('analysis.balance') ? `<a class="btn btn-sm" href="#${balanceRoute}?${params}">查看优化建议</a>` : ''}</div></td></tr>`;
      });
      host.innerHTML = `<div class="card-head"><h2 class="card-title">工序与设备能效对标</h2>
        ${data.canEdit ? '<button class="btn btn-sm btn-primary right" data-se-create>登记月度对标</button>' : ''}</div>
        <div class="card-body"><p class="small muted">实际单耗 = 当月有效设备读数折标量 ÷ 当月有效产出。工序和设备两层单独比较。</p></div>
        ${table('工序与设备能效对标', ['月份','类别','对标对象','计量能耗(tce)','有效产出','实际单耗','目标单耗','结果','操作'], rows, '选定月份尚无工序或设备对标记录')}
        ${pager(comparisons.length, page, 10)}`;
      bindPager(host, draw);
      host.querySelector('[data-se-create]')?.addEventListener('click', () => editBenchmark(data, null, refresh));
      host.querySelectorAll('[data-se-edit]').forEach(button => button.onclick = () =>
        editBenchmark(data, comparisons.find(c => c.benchmark.id === Number(button.dataset.seEdit)), refresh));
      host.querySelectorAll('[data-se-basis]').forEach(button => button.onclick = () => {
        const c = comparisons.find(row => row.benchmark.id === Number(button.dataset.seBasis));
        modal({ title: '月度对标依据', body: basis(c) });
      });
    };
    draw();
  }

  function submitTask(c, refresh, strategy) {
    const source = strategy ? strategyBasis(c, strategy) : basis(c);
    editor('发起优化任务', source + textarea('plan', '拟执行方案', 1000), '提交审批',
      fd => CarbonAPI.request('POST', taskPath, {
        benchmarkId: c.benchmark.id, benchmarkVersion: c.benchmark.version, plan: fd.get('plan'), origin: strategy ? 'strategy' : undefined
      }), refresh);
  }

  function decideTask(task, refresh) {
    const r = task.record;
    editor('人工审批', `<p>拟执行方案 · ${esc(r.plan)}</p>` + strategyTaskBasis(task)
      + field('decision', '审批结果', '<select class="input" data-ui-select id="se-decision" name="decision" required><option value="">请选择</option><option value="approve">批准</option><option value="reject">驳回</option></select>')
      + textarea('note', '审批意见', 1000), '提交审批结果',
      fd => CarbonAPI.request('POST', taskPath + '/' + r.id + '/decision', {
        version: r.version, approved: fd.get('decision') === 'approve', note: fd.get('note')
      }), refresh, host => loadTaskCost(host, r.id));
  }

  function executeTask(task, refresh) {
    const r = task.record;
    editor('执行回填', `<p>已批准方案 · ${esc(r.plan)}</p>`
      + input('executedOn', '执行日期（批准当天或之后）', '', `type="date" min="${esc(r.decidedAt.slice(0, 10))}" required`)
      + textarea('note', '执行结果', 1000) + textarea('evidence', '执行依据', 512)
      + input('actualSavingTce', '实测节能量 (tce，可留空)', '', 'type="number" step="0.0001"'), '提交执行结果',
      fd => CarbonAPI.request('POST', taskPath + '/' + r.id + '/execution', {
        version: r.version, executedOn: fd.get('executedOn'), note: fd.get('note'), evidence: fd.get('evidence'),
        actualSavingTce: fd.get('actualSavingTce') || null
      }), refresh, form => {
        const native = form.querySelector('input[type="date"]');
        const picker = form.querySelector('[data-fdate] input');
        if (picker) {
          picker.id = native.id;
          native.removeAttribute('id');
          picker.removeAttribute('name');
        }
      });
  }

  function taskDetails(task) {
    const r = task.record;
    modal({ title: '优化任务 #' + r.id, body: (task.source.strategy ? strategyTaskBasis(task) : basis(task.source)) + `
      <section class="detail-group"><h4>发起</h4><p class="small muted">${stamp(r, 'submittedAt', 'submittedBy')}</p><p>${esc(r.plan)}</p></section>
      ${r.decidedAt ? `<section class="detail-group"><h4>审批</h4><p class="small muted">${stamp(r, 'decidedAt', 'decidedBy')}</p><p>${esc(r.decisionNote)}</p></section>` : ''}
      ${r.executedOn ? `<section class="detail-group"><h4>执行回填</h4><p class="small muted">${stamp(r, 'recordedAt', 'recordedBy')}</p><p>执行日期 ${dateText(r.executedOn)}</p>
        <p>${esc(r.executionNote)}</p><p>依据 · ${esc(r.executionEvidence)}</p><p>实测节能量 ${num(r.actualSavingTce, 4)} tce</p></section>` : ''}`,
      onMount: host => loadTaskCost(host, r.id) });
  }

  function taskContent(host, data, refresh, settings) {
    const scope = settings.scope;
    const suggestions = scope ? data.suggestions.filter(x => x.benchmark.id === scope) : data.suggestions;
    const tasks = scope ? data.tasks.filter(x => x.record.benchmarkId === scope) : data.tasks;
    const filtered = settings.state ? tasks.filter(t => t.record.state === settings.state) : tasks;
    const rows = suggestions.slice((settings.suggestionPage - 1) * 10, settings.suggestionPage * 10).map(c => {
      const b = c.benchmark;
      return `<tr><td>${esc(b.period)}</td><td>${kind[b.kind]} · ${esc(scopeName(b, c.meters))}</td>
        <td>核查超出目标的单耗并制定调整方案</td>${cell(c.savingTce, 4)}<td><div class="toolbar">
        ${action('查看建议依据', 'se-suggestion', b.id)}${data.canSubmit ? action('发起优化任务', 'se-submit', b.id) : ''}</div></td></tr>`;
    });
    const taskRows = filtered.slice((settings.taskPage - 1) * 10, settings.taskPage * 10).map(t => {
      const r = t.record, c = t.source;
      return `<tr><td>#${r.id}</td><td>${esc(r.period)}</td><td>${esc(scopeName(c.benchmark, c.meters))}</td><td>${state[r.state]}</td>
        <td>${stamp(r, 'submittedAt', 'submittedBy')}</td><td>${stamp(r, 'decidedAt', 'decidedBy')}</td><td>${dateText(r.executedOn)}</td>
        <td><div class="toolbar">${action('任务详情', 'se-task', r.id)}
        ${t.canDecide ? action('审批', 'se-decide', r.id) : ''}${t.canRecord ? action('回填执行', 'se-execute', r.id) : ''}</div></td></tr>`;
    });
    host.innerHTML = `${header('工序与设备优化建议')}${scope ? '<div class="card-body"><button class="btn btn-sm" data-se-clear-scope>显示本期全部建议和任务</button></div>' : ''}
      ${table('工序与设备优化建议', ['数据月份','优化对象','建议动作','预计节能(tce)','操作'], rows, '当前无达到发起条件的建议')}
      <div data-se-suggestion-pages>${pager(suggestions.length, settings.suggestionPage, 10)}</div>
      <div class="card-head"><h2 class="card-title">人工优化任务</h2>
        <div class="field inline-filter right"><label for="se-task-status">任务状态</label>
          <select class="input" data-ui-select id="se-task-status">${option('', '全部', settings.state)}
            ${Object.entries(state).map(([key, text]) => option(key, text, settings.state)).join('')}</select></div></div>
      ${table('人工优化任务', ['任务','建议月份','优化对象','任务状态','发起','审批','执行日期','操作'], taskRows, '当前条件下暂无任务')}
      <div data-se-task-pages>${pager(filtered.length, settings.taskPage, 10)}</div>`;
    const draw = () => taskContent(host, data, refresh, settings);
    host.querySelector('[data-se-clear-scope]')?.addEventListener('click', () => {
      settings.scope = 0;
      const params = new URLSearchParams(location.hash.split('?')[1]);
      params.delete('benchmark');
      history.replaceState(history.state, '', '#' + balanceRoute + '?' + params);
      draw();
    });
    UI.enhanceForm(host.querySelector('.inline-filter'));
    host.querySelector('#se-task-status').onchange = event => {
      settings.state = event.target.value;
      settings.taskPage = 1;
      draw();
      host.querySelector('#se-task-status-picker').focus();
    };
    bindPager(host.querySelector('[data-se-task-pages]'), page => { settings.taskPage = page; draw(); });
    bindPager(host.querySelector('[data-se-suggestion-pages]'), page => { settings.suggestionPage = page; draw(); });
    const bind = (key, source, id, handler) => host.querySelectorAll(`[data-${key}]`).forEach(button => {
      button.onclick = () => handler(source.find(row => id(row) === Number(button.getAttribute('data-' + key))), refresh);
    });
    bind('se-suggestion', suggestions, c => c.benchmark.id, c => modal({ title: '优化建议依据', body: basis(c) }));
    bind('se-submit', suggestions, c => c.benchmark.id, submitTask);
    bind('se-task', tasks, t => t.record.id, taskDetails);
    bind('se-decide', tasks, t => t.record.id, decideTask);
    bind('se-execute', tasks, t => t.record.id, executeTask);
  }

  function mount(host, type, range) {
    if (!host) return;
    const path = type === 'benchmark' ? benchmarkPath : taskPath;
    const scope = type === 'tasks' ? Number(new URLSearchParams(location.hash.split('?')[1]).get('benchmark')) : 0;
    const settings = { scope, state: '', taskPage: 1, suggestionPage: 1 };
    let first = true;
    const refresh = async () => {
      try {
        const data = await CarbonAPI.request('GET', path + '?' + new URLSearchParams(range));
        if (!host.isConnected) return false;
        settings.taskPage = 1;
        settings.suggestionPage = 1;
        if (type === 'benchmark') benchmarkContent(host, data, refresh);
        else taskContent(host, data, refresh, settings);
        if (first && scope) host.scrollIntoView({ block: 'start' });
        first = false;
        return true;
      } catch (e) {
        if (!host.isConnected) return false;
        host.innerHTML = `<div class="card-body"><div role="alert">${esc(e.message)}</div><button class="btn btn-sm">重试</button></div>`;
        host.querySelector('button').onclick = refresh;
        return false;
      }
    };
    host.innerHTML = '<div class="tb-empty" role="status">数据加载中…</div>';
    refresh();
  }

  function mountStrategy(host, range) {
    const query = '?' + new URLSearchParams(range);
    let generation = 0;
    const refresh = async () => {
      const version = ++generation;
      try {
        const data = await CarbonAPI.request('GET', '/analysis/strategy/scoped' + query);
        if (!host.isConnected || version !== generation) return false;
        paint(data);
        return true;
      } catch (e) {
        if (!host.isConnected || version !== generation) return false;
        host.innerHTML = `<p role="alert">${esc(e.message)}</p><button type="button" class="btn btn-sm">重试</button>`;
        host.querySelector('button').onclick = refresh;
        return false;
      }
    };
    function paint(data, page = 1) {
      const showCost = data.canSeeCost;
      const display = data.suggestions.slice((page - 1) * 10, page * 10);
      const rows = display.map(s => {
        const c = s.comparison, b = c.benchmark;
        const params = monthParams(b.period);
        params.set('benchmark', b.id);
        const tracked = s.taskId ? (allowed('analysis.balance') ? `<a class="btn btn-sm" href="#${balanceRoute}?${params}">查看任务</a>` : '')
          : data.canSubmit ? action('发起优化任务', 'se-strategy-submit', b.id) : '';
        return `<tr><td>${esc(b.period)}</td><td>${kind[b.kind]}</td><td>${esc(scopeName(b, c.meters))}</td>
          <td>${num(c.intensity, 8)} / ${num(b.target, 8)} tce/${esc(b.outputUnit)}</td>${cell(c.savingTce, 4)}
          ${showCost ? `<td>${s.cost?.estimatedYuan == null ? '待核对费率' : num(s.cost.estimatedYuan, 2)}</td>` : ''}
          <td>${s.taskState ? state[s.taskState] : data.canSubmit ? '可发起' : '仅查看'}</td>
          <td><div class="toolbar" style="flex-wrap:wrap">${action('查看策略依据', 'se-strategy-basis', b.id)}${tracked}</div></td></tr>`;
      });
      const columns = ['月份','对象类别','工序或设备','实际 / 目标单耗','预计节能(tce)',
        ...(showCost ? ['预计节约费(元)'] : []),'任务状态','操作'];
      const trackedCount = data.suggestions.filter(s => s.taskId).length;
      const actionable = data.canSubmit ? data.suggestions.length - trackedCount : 0;
      host.innerHTML = `<p>可发起任务 ${actionable} 项 · 已关联任务 ${trackedCount} 项 · 仅查看 ${data.suggestions.length - trackedCount - actionable} 项</p>`
        + '<p class="small muted">选择超出目标单耗的工序或设备查看策略依据。工序与设备可能使用同一计量数据，建议值按对象查看。</p>'
        + table('工序与设备用能策略', columns, rows, '当前月份范围内暂无有完整计量依据的超标对象')
        + pager(data.suggestions.length, page, 10);
      bindPager(host, next => paint(data, next));
      const byId = new Map(display.map(s => [String(s.comparison.benchmark.id), s]));
      host.querySelectorAll('[data-se-strategy-basis]').forEach(button => button.onclick = () => {
        const s = byId.get(button.dataset.seStrategyBasis);
        modal({ title: '用能策略依据', body: strategyBasis(s.comparison, s.strategy)
          + (showCost ? `<details class="detail-disclosure"><summary>查看分能源成本依据</summary>${costDetails(s.cost)}</details>` : '') });
      });
      host.querySelectorAll('[data-se-strategy-submit]').forEach(button => button.onclick = () => {
        const s = byId.get(button.dataset.seStrategySubmit);
        submitTask(s.comparison, refresh, s.strategy);
      });
    }
    refresh();
    return refresh;
  }

  return { mount, mountStrategy };
})();
