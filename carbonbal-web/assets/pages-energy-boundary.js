(function () {
  const { esc, num, modal, busy, toast } = UI;
  const flowPath = '/carbon-analysis/energy-structure-analysis/index';
  const balancePath = '/carbon-analysis/energy-balance/index';
  const flowApi = '/analysis/energy-flow/monthly';
  const fields = [
    ['inputTce', '能源输入', 'inputSource'],
    ['utilizationTce', '终端利用', 'utilizationSource'],
    ['lossTce', '已计量损失', 'lossSource'],
    ['toleranceTce', '容差'],
  ];
  const value = n => n == null ? '—' : num(n, 4) + ' tce';
  const dateTime = t => String(t || '').replace('T', ' ').slice(0, 16);
  const url = (path, range, extra = {}) => '#' + path + '?' + new URLSearchParams({ ...range, ...extra });
  const has = code => (UI.state.pages || []).includes(code) || (UI.state.pages || []).includes('*');
  const complete = p => p && p.differenceTce != null;
  const missing = d => fields.filter(([key]) => d?.[key] == null).map(([, label]) => label);

  function status(p) {
    if (!complete(p)) return ['待补计量', 'tag-warn'];
    return p.overTolerance ? ['存在差额', 'tag-danger'] : ['已配平', 'tag-ok'];
  }

  function lossTable(months) {
    const percent = n => n == null ? '—' : num(n, 2) + '%';
    return `<div class="table-wrap"><table class="tb" aria-label="月度能效与损失分析">
      <thead><tr><th scope="col">月份</th><th scope="col">能源输入</th><th scope="col">终端利用</th>
        <th scope="col">终端利用率</th><th scope="col">已计量损失</th><th scope="col">损失率</th>
        <th scope="col">待解释差额</th><th scope="col">状态</th></tr></thead>
      <tbody>${months.map(row => {
        const p = row.published;
        const [label, tone] = status(p);
        return `<tr><td><button class="btn btn-sm btn-ghost" data-boundary-loss="${esc(row.period)}"
          aria-label="${esc(row.period)} 查看损失依据">${esc(row.period)}</button></td>
          <td>${value(p?.data.inputTce)}</td><td>${value(p?.data.utilizationTce)}</td>
          <td>${percent(p?.utilizationRate)}</td><td>${value(p?.data.lossTce)}</td>
          <td>${percent(p?.lossRate)}</td><td>${value(p?.differenceTce)}</td>
          <td><span class="tag ${tone}">${label}</span></td></tr>`;
      }).join('')}</tbody></table></div>
      <p class="small muted">终端利用率和损失率分别按已确认的终端利用量、已计量损失除以能源输入计算。输入为零或计量未齐时，比例留空。</p>`;
  }

  function openDialog(title, body, foot, onClose) {
    const dialog = modal({ title, body, foot, width: 680, onClose });
    dialog.el.querySelectorAll('a[href^="#"]').forEach(link => link.addEventListener('click', dialog.close));
    return dialog;
  }

  function sourceList(record) {
    if (!record) return '<p class="muted">本月还没有已确认的计量。</p>';
    const d = record.data || {};
    const meta = record.simulated ? '本记录含模拟计量分项。'
      : record.confirmedAt ? '第 ' + record.revision + ' 版，' + dateTime(record.confirmedAt) + ' 确认。'
      : record.updatedAt ? '更新于 ' + dateTime(record.updatedAt) : '历史记录。';
    return `<p class="small muted">${esc(meta)}</p><dl class="boundary-sources">${fields.map(([key, label, source]) =>
      `<dt>${esc(label)}</dt><dd>${esc(value(d[key]))}${source ? `<small>${esc(d[source] || '来源依据未登记')}</small>` : ''}</dd>`
    ).join('')}<dt>平衡差额</dt><dd>${esc(value(record.differenceTce))}</dd></dl>`;
  }

  function formFields(d) {
    return fields.map(([key, label, source]) => `<fieldset class="boundary-field">
      <legend>${esc(label)}</legend><label for="boundary-${key}">计量值（tce）</label>
      <input class="input" id="boundary-${key}" name="${key}" inputmode="decimal"
        pattern="[0-9]{1,14}([.][0-9]{1,4})?" title="最多 14 位整数和 4 位小数" value="${esc(d[key] ?? '')}">
      ${source ? `<label for="boundary-${source}">来源依据</label><textarea class="input" rows="2"
        id="boundary-${source}" name="${source}" maxlength="500"
        placeholder="设备编码、日期、原始单位和换算，或凭证编号">${esc(d[source] || '')}</textarea>` : ''}
      </fieldset>`).join('');
  }

  function historyDetails(row) {
    const snapshot = raw => {
      let data;
      try { data = JSON.parse(raw)?.data; } catch { return ''; }
      return data ? fields.map(([k, label, ref]) => `<div>${esc(label)} ${esc(value(data[k]))}${ref && data[ref] ?
        ' · ' + esc(data[ref]) : ''}</div>`).join('') : '';
    };
    const before = snapshot(row.before), after = snapshot(row.after);
    return `<details class="boundary-history detail-disclosure"><summary>${esc(dateTime(row.at))} · ${esc(row.action)} · ${esc(row.actor)}</summary>
      ${before ? '<p class="small muted">变更前</p>' + before : ''}${after ? '<p class="small muted">变更后</p>' + after : ''}</details>`;
  }

  function alertLink(p, period) {
    const ref = p?.alertId ? { recordId: p.alertId } : {};
    if ((!p?.overTolerance && !p?.alertId) || !has('alert.record')) return '';
    return `<a class="btn btn-sm" href="${esc(url('/common-warning/record/list', {from: period, to: period}, ref))}">
      ${p.alertId ? '查看预警 A-' + esc(p.alertId) : '查看当月预警'}</a>`;
  }

  function mount(host, range, mode) {
    if (!host || !range.from || !range.to) return;
    const inFlow = mode === 'flow';
    const endpoint = inFlow ? flowApi : '/analysis/energy-balance/monthly';
    let request = 0;
    let openMonth = inFlow ? new URLSearchParams(location.hash.split('?')[1] || '').get('month') : null;
    const info = host.querySelector('[data-boundary-content]');

    function showMonth(row, view) {
      const p = row.published, w = row.work, period = row.period;
      const editing = inFlow && view.canEdit && w?.state !== 'submitted';
      const reviewing = inFlow && view.canReview && w?.state === 'submitted';
      const initial = w?.data || (p?.simulated ? {} : p?.data) || {};
      const heading = inFlow ? '月度边界计量' : '计量明细';
      const body = `<div class="stack">
        <section aria-label="已确认计量">${sourceList(p)}</section>
        ${w?.reviewNote ? `<p class="small">退回原因 ${esc(w.reviewNote)}</p>` : ''}
        ${row.locked ? '<p class="small muted">本月核算期已锁定或批准。更正可保存草稿，确认前需按现有流程解锁或重新开启。</p>' : ''}
        ${editing ? `<form data-boundary-form><div class="boundary-edit-grid">${formFields(initial)}</div></form>`
          : w ? `<section class="boundary-work"><h4>${w.state === 'submitted' ? '待复核计量' : '草稿计量'}</h4>
            ${sourceList(w)}</section>` : ''}
        ${reviewing ? '<label for="boundary-reason">退回原因</label><textarea class="input" id="boundary-reason" rows="2" maxlength="500"></textarea>' : ''}
        <div class="toolbar">
          ${alertLink(p, period)}
          ${!inFlow && view.canEdit ? `<a class="btn btn-sm" href="${esc(url(flowPath, range, {month: period}))}">前往计量维护</a>` : ''}
          ${inFlow && has('analysis.balance') ? `<a class="btn btn-sm" href="${esc(url(balancePath, range))}">返回能效平衡</a>` : ''}
          <button class="btn btn-sm" data-boundary-history type="button">修订记录</button>
        </div>
        <div data-boundary-history-content aria-live="polite"></div>
        <p data-boundary-message class="err-msg" role="alert"></p></div>`;
      const foot = `<button class="btn" data-close>关闭</button>
        ${editing ? '<button class="btn" data-boundary-save>保存草稿</button><button class="btn btn-primary" data-boundary-submit>保存并提交</button>' : ''}
        ${reviewing ? `<button class="btn" data-boundary-return>退回补充</button>
          <button class="btn btn-primary" data-boundary-confirm ${row.locked ? 'disabled' : ''}>确认计量</button>` : ''}`;
      const dialog = openDialog(period + ' ' + heading, body, foot);
      const el = dialog.el, form = el.querySelector('[data-boundary-form]');
      form?.querySelector('input[value=""]')?.focus();
      const message = el.querySelector('[data-boundary-message]');
      const historyHost = el.querySelector('[data-boundary-history-content]');
      let writing = false, version = row.version;

      el.querySelector('[data-boundary-history]').onclick = async () => {
        historyHost.textContent = '正在读取修订记录…';
        try {
          const rows = await CarbonAPI.request('GET', endpoint + '/' + period + '/history');
          historyHost.innerHTML = rows.length ? rows.map(historyDetails).join('') : '<p class="small muted">暂无修订记录。</p>';
        } catch (e) { historyHost.textContent = e.message; }
      };

      async function act(action, button) {
        if (writing || (form && !form.reportValidity())) return;
        message.textContent = '';
        writing = true;
        let saved = false;
        const stop = busy(button);
        try {
          const path = flowApi + '/' + period;
          if (action === 'save' || action === 'submit') {
            const data = Object.fromEntries([...new FormData(form)].map(([key, v]) => [key, v.trim() || null]));
            const result = await CarbonAPI.request('PUT', path, {version, data});
            version = result.months[0].version;
            saved = true;
          }
          if (action !== 'save') {
            const reason = el.querySelector('#boundary-reason')?.value || null;
            await CarbonAPI.request('POST', path + '/' + action, {version, reason});
          }
          await load();
          dialog.close();
          focusMonth(period);
          toast('ok', {save: '草稿已保存', submit: '已提交复核', return: '已退回草稿', confirm: '计量已确认'}[action]);
        } catch (e) {
          message.textContent = (saved ? '草稿已保存。' : '') + e.message;
          if (saved || !el.isConnected) await load();
        } finally { stop(); writing = false; }
      }

      for (const action of ['save', 'submit', 'return', 'confirm']) {
        const btn = el.querySelector('[data-boundary-' + action + ']');
        if (btn) btn.onclick = () => act(action, btn);
      }
    }

    function showImport() {
      const dialog = openDialog('导入月度边界计量', `<div class="stack">
        <p class="small muted">使用 UTF-8 CSV 模板，每行一个月份，来源依据使用单行。预览可发现重复月份与已有记录。</p>
        <button class="btn btn-sm" type="button" data-boundary-template>下载 CSV 模板</button>
        ${UI.filePicker('boundary-file', 'file', '计量 CSV 文件', { required: false })}
        <div data-boundary-preview aria-live="polite"></div><p role="alert" class="err-msg" data-boundary-import-error></p>
        </div>`, '<button class="btn" data-close>关闭</button><button class="btn" data-preview>预览</button><button class="btn btn-primary" data-import disabled>导入草稿</button>');
      const el = dialog.el;
      const previewHost = el.querySelector('[data-boundary-preview]');
      const error = el.querySelector('[data-boundary-import-error]');
      const commit = el.querySelector('[data-import]');
      let reviewed = null, working = false;
      const invalidate = () => { reviewed = null; commit.disabled = true; previewHost.textContent = ''; error.textContent = ''; };
      const { field: file, setDisabled, message } = UI.bindFilePicker(el, commit, el.querySelector('[data-preview]'), invalidate);
      const display = result => {
        previewHost.innerHTML = `<ul class="boundary-preview">${result.rows.map(row => `<li>
          <b>第 ${esc(row.line)} 行 ${esc(row.period || '')}</b>
          ${row.error ? `<span>${esc(row.error)}</span>` : `<span>${fields.map(([k, label]) =>
            esc(label + ' ' + value(row.data[k]))).join(' · ')}</span>`}</li>`).join('')}</ul>`;
      };
      const send = async (apply, btn) => {
        if (working) return;
        const selected = file.files[0];
        if (!selected || (apply && selected !== reviewed)) {
          error.textContent = '请先选择并预览当前文件。';
          return;
        }
        working = true;
        error.textContent = '';
        const stop = busy(btn);
        setDisabled(true);
        const payload = new FormData();
        payload.append('file', selected);
        try {
          const result = await CarbonAPI.request('POST', flowApi + '/import' + (apply ? '' : '/preview'), payload);
          if (apply) {
            const period = result.rows[0].period;
            const inRange = period >= range.from && period <= range.to;
            if (inRange) await load();
            dialog.close();
            toast('ok', '已导入 ' + result.rows.length + ' 个月的草稿');
            if (inRange) focusMonth(period);
            else UI.go(url(flowPath, {from: period, to: period}, {month: period}));
          } else {
            display(result);
            reviewed = result.valid ? selected : null;
            message(reviewed ? '校验通过，可确认导入为草稿。' : '校验未通过，请修正下方错误后重新选择文件。', !reviewed);
          }
        } catch (e) {
          reviewed = null;
          error.textContent = e.message;
          if (e.detail?.rows) display(e.detail);
        } finally {
          stop();
          commit.disabled = !reviewed;
          setDisabled(false);
          working = false;
        }
      };
      el.querySelector('[data-boundary-template]').onclick = e => CsvImport.template(e.currentTarget, flowApi + '/template');
      el.querySelector('[data-preview]').onclick = e => send(false, e.currentTarget);
      commit.onclick = e => send(true, e.currentTarget);
    }

    function focusMonth(period) {
      [...info.querySelectorAll('[data-boundary-month]')].find(el => el.dataset.boundaryMonth === period)?.focus();
    }

    async function openCurrent(button) {
      const period = button.dataset.boundaryMonth;
      const stop = busy(button, '读取中');
      try {
        const view = await CarbonAPI.request('GET', endpoint + '?' + new URLSearchParams({from: period, to: period}));
        stop();
        if (button.isConnected) {
          button.focus();
          showMonth(view.months[0], view);
        }
      } catch (e) {
        stop();
        if (button.isConnected) toast('err', e.message);
      }
    }

    function paint(view) {
      const empty = view.months.filter(r => !complete(r.published)).length;
      const shortcutLabel = host.closest('#eb-result')?.querySelector('[data-eb-summary]');
      const gap = view.months.find(r => !complete(r.published));
      if (shortcutLabel) shortcutLabel.textContent = gap
        ? '边界待补 ' + empty + ' 个月 · ' + gap.period + ' ' + (missing(gap.published?.data).join('、') || '待确认')
        : '查看逐月边界计量';
      const warnings = view.months.filter(r => r.published?.overTolerance).length;
      const pending = view.months.filter(r => r.work?.state === 'submitted').length;
      const shortcut = empty === view.months.length && view.latestPeriod &&
        (view.latestPeriod < range.from || view.latestPeriod > range.to)
        ? `<a class="btn btn-sm" href="${esc(url(inFlow ? flowPath : balancePath, {from: view.latestPeriod, to: view.latestPeriod}))}">查看最近有计量的月份</a>` : '';
      info.innerHTML = `${inFlow ? `<h3 style="margin-top:0">能效与损失分析</h3>${lossTable(view.months)}` : ''}
      <div class="boundary-summary toolbar">
        <span>${view.months.length} 个月 · 待补计量 ${empty} · 超容差 ${warnings}${pending ? ' · 待复核 ' + pending : ''}</span>
        ${shortcut}${inFlow && view.canEdit ? '<button class="btn btn-sm" data-boundary-open-import>导入计量</button>' : ''}
      </div><ul class="boundary-months">${view.months.map(row => {
        const p = row.published, [label, tone] = status(p);
        const workflow = row.work?.state === 'submitted' ? '待复核' : row.work ? '有草稿' : '';
        const missingParts = !complete(p) ? missing(p?.data).join('、') : '';
        const buttonText = !inFlow || !view.canEdit ? '查看计量明细'
          : row.work?.state === 'submitted' ? '查看待复核' : row.work || p ? '查看或修订' : '补充计量';
        return `<li class="boundary-month"><div class="boundary-month-summary">
          <b>${esc(row.period)}</b><span class="tag ${tone}">${label}</span>${workflow ? `<span class="small">${workflow}</span>` : ''}
          <span class="small muted">${complete(p) ? '差额 ' + esc(value(p.differenceTce)) + ' · 容差 ' + esc(value(p.data.toleranceTce))
            : '待补 ' + esc(missingParts)}</span></div><div class="toolbar">
          <button class="btn btn-sm" data-boundary-month="${esc(row.period)}"
            aria-label="${esc(row.period + ' ' + buttonText)}">${esc(buttonText)}</button>${alertLink(p, row.period)}</div></li>`;
      }).join('')}</ul>`;
      if (inFlow && !view.canEdit) {
        info.insertAdjacentHTML('beforeend', '<p class="small muted">请联系拥有能流分析维护权限的企业成员补充计量。</p>');
      }
      const byMonth = new Map(view.months.map(row => [row.period, row]));
      info.querySelectorAll('[data-boundary-month]').forEach(btn => btn.onclick = () => openCurrent(btn));
      info.querySelectorAll('[data-boundary-loss]').forEach(btn => btn.onclick = () =>
        showMonth(byMonth.get(btn.dataset.boundaryLoss), { ...view, canEdit: false, canReview: false }));
      const importButton = info.querySelector('[data-boundary-open-import]');
      if (importButton) importButton.onclick = showImport;
      if (openMonth && byMonth.has(openMonth)) {
        const btn = [...info.querySelectorAll('[data-boundary-month]')].find(el => el.dataset.boundaryMonth === openMonth);
        openMonth = null;
        btn.scrollIntoView({ block: 'nearest' });
        btn.focus();
        btn.click();
      }
    }

    async function load() {
      const current = ++request;
      try {
        const view = await CarbonAPI.request('GET', endpoint + '?' + new URLSearchParams(range));
        if (host.isConnected && request === current) paint(view);
      } catch (e) {
        if (!host.isConnected || request !== current) return;
        const summary = host.closest('#eb-result')?.querySelector('[data-eb-summary]');
        if (summary) summary.textContent = '边界计量读取失败，前往重试';
        info.innerHTML = `<p role="alert">${esc(e.message)}</p><button class="btn btn-sm" data-boundary-retry>重试</button>`;
        info.querySelector('[data-boundary-retry]').onclick = () => load();
      }
    }

    load();
  }

  function panel(title) {
    return `<section class="card boundary-panel" data-boundary-panel style="margin-bottom:13px">
      <div class="card-head"><h2 class="card-title">${esc(title)}</h2></div>
      <div class="card-body" data-boundary-content aria-live="polite"><p class="small muted">正在读取月度计量…</p></div></section>`;
  }

  window.EnergyBoundary = { mount, panel };
})();
