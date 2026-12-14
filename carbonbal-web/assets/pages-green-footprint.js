/* 绿电绿证凭证与产品足迹内部试算。 */
const GreenFootprint = (() => {
  const { esc, num, modal, busy, toast, pager, bindPager, confirm, filePicker, bindFilePicker } = UI;
  const evidencePath = '/footprints/green-evidences';
  const types = { green_power: '绿电', certificate: '绿证' };
  const states = { pending: '待核查', confirmed: '已核查', rejected: '未通过' };
  const trialPath = id => '/footprints/' + id + '/green-trial';
  const td = x => '<td>' + esc(x) + '</td>';
  const metric = (value, digits = 4) => num(value, digits);
  const date = v => String(v || '—').replace('T', ' ');
  const table = (label, columns, rows) => `<div class="table-wrap"><table class="tb" aria-label="${label}">
    <thead><tr>${columns.map(c => '<th scope="col">' + c + '</th>').join('')}</tr></thead>
    <tbody>${rows || `<tr><td colspan="${columns.length}"><div class="tb-empty">暂无记录</div></td></tr>`}</tbody></table></div>`;
  const field = (name, label, html) => `<div class="field"><label for="green-${name}">${label}</label>${html}</div>`;
  const input = (name, label, value, attrs) => field(name, label,
    `<input class="input" id="green-${name}" name="${name}" value="${esc(value ?? '')}" ${attrs}>`);
  const text = (name, label, value, max = 512) => field(name, label,
    `<textarea class="input" id="green-${name}" name="${name}" maxlength="${max}" required>${esc(value)}</textarea>`);
  const action = (label, selector, id) => `<button type="button" class="btn btn-sm" data-${selector}="${id}">${label}</button>`;
  const errorMessage = e => `<p role="alert">${esc(e.message)}</p>`;

  function editor(title, inner, label, submit, refresh, setup) {
    const dialog = modal({ title, body: `<form class="stack" id="green-footprint-form">${inner}<div role="alert" data-green-error></div></form>`,
      foot: `<button type="button" class="btn" data-close>取消</button>
        <button type="submit" class="btn btn-primary" form="green-footprint-form">${label}</button>` });
    const form = dialog.el.querySelector('form');
    const button = dialog.el.querySelector('[type="submit"]');
    setup?.(form, button);
    form.onsubmit = async event => {
      event.preventDefault();
      if (button.disabled) return;
      const done = busy(button, '处理中');
      const error = form.querySelector('[data-green-error]');
      try {
        error.textContent = '';
        await submit(new FormData(form));
        dialog.close();
        await refresh();
        toast('ok', '已保存');
      } catch (e) { error.textContent = e.message; }
      finally { done(); }
    };
  }

  function importer(refresh) {
    let validatedFile;
    editor('批量导入绿电绿证', `<p class="small muted">一个环境属性只登记一次。绿电交易和绿证使用同一属性编号时，只保留一条凭证。
      填写权属、结算或证书原件的编号与存放位置。</p>
      <button type="button" class="btn csv-template" data-csv-template>下载 CSV 模板</button>
      ${filePicker('green-file', 'file', '凭证 CSV 文件')}
      <button type="button" class="btn btn-sm" data-green-preview>预览校验</button>
      <div data-green-preview-list aria-live="polite"></div>`, '确认导入',
      fd => {
        if (!validatedFile) throw new Error('请先预览并通过校验');
        return CarbonAPI.request('POST', evidencePath + '/import', fd);
      }, refresh, (form, commit) => {
        const preview = form.querySelector('[data-green-preview]');
        const out = form.querySelector('[data-green-preview-list]');
        const clear = () => { validatedFile = null; commit.disabled = true; out.innerHTML = ''; form.querySelector('[data-green-error]').textContent = ''; };
        const { field, message, setDisabled } = bindFilePicker(form, commit, preview, clear);
        form.querySelector('[data-csv-template]').onclick = e => CsvImport.template(e.currentTarget, evidencePath + '/template');
        clear();
        preview.onclick = async () => {
          clear();
          if (!field.files.length) { out.textContent = '请先选择 CSV 文件'; return; }
          const file = field.files[0];
          const payload = new FormData();
          payload.append('file', file);
          const done = busy(preview, '校验中');
          setDisabled(true);
          try {
            const data = await CarbonAPI.request('POST', evidencePath + '/preview', payload);
            if (!form.isConnected || field.files[0] !== file) return;
            out.innerHTML = table('凭证导入预览', ['行号','属性编号','月份','电量(MWh)','校验'],
              data.rows.map(r => '<tr>' + td(r.line) + td(r.data?.serial || '—') + td(r.data?.period || '—')
                + td(metric(r.data?.quantity)) + td(r.error || '通过') + '</tr>').join(''));
            validatedFile = data.valid ? file : null;
            commit.disabled = !validatedFile;
            message(validatedFile ? '校验通过，可确认导入。' : '校验未通过，请修正下方错误后重新选择文件。', !validatedFile);
          } catch (e) {
            if (form.isConnected && field.files[0] === file) message(e.message, true);
          }
          finally { done(); setDisabled(false); }
        };
      });
  }

  function review(e, refresh) {
    editor('核查凭证', `<div><b>${esc(e.serial)}</b> · ${esc(e.period)} · ${metric(e.quantity)} MWh</div>
      <p style="overflow-wrap:anywhere">${esc(e.sourceRef)}</p>
      <p class="small muted">批准前核对原件、权属、适用月份、电量及绿电和绿证是否重复。核查通过后才可用于试算。</p>
      ${field('decision', '核查结果', '<select class="input" data-ui-select id="green-decision" name="decision" required><option value="">请选择</option><option value="yes">核查通过</option><option value="no">核查未通过</option></select>')}
      ${input('approvedQuantity', '核查通过电量 (MWh)', e.quantity, 'type="number" step="0.0001" min="0.0001"')}
      ${text('note', '核查意见及佐证', '', 1000)}`, '保存核查结果',
      fd => CarbonAPI.request('POST', evidencePath + '/' + e.id + '/review',
        { version: e.version, approved: fd.get('decision') === 'yes', approvedQuantity: fd.get('approvedQuantity') || null, note: fd.get('note') }), refresh,
      form => {
        const sync = () => {
          const pass = form.elements.decision.value === 'yes';
          form.elements.approvedQuantity.disabled = !pass;
          form.elements.approvedQuantity.required = pass;
        };
        form.elements.decision.onchange = sync;
        sync();
      });
  }

  function evidenceDetails(e) {
    modal({ title: '凭证 · ' + e.serial, body: `<dl class="detail-fields">
      <div><dt>权属和原件依据</dt><dd style="overflow-wrap:anywhere">${esc(e.sourceRef)}</dd></div>
      <div><dt>导入人及时间</dt><dd>${esc(e.importedBy)} · ${esc(date(e.importedAt))}</dd></div>
      <div><dt>核查状态</dt><dd>${states[e.state]}</dd></div>
      ${e.reviewer ? `<div><dt>核查人及时间</dt><dd>${esc(e.reviewer)} · ${esc(date(e.reviewedAt))}</dd></div>
        <div><dt>核查意见</dt><dd style="overflow-wrap:anywhere">${esc(e.reviewNote)}</dd></div>` : ''}</dl>` });
  }

  function ledger(host, data, refresh, page = 1) {
    const rows = data.slice((page - 1) * 10, page * 10).map(e => `<tr>${td(e.serial)}${td(types[e.kind])}${td(e.period)}
      ${td(metric(e.quantity))}${td(metric(e.approvedQuantity))}${td(metric(e.available))}${td(states[e.state])}
      <td>${action('查看凭证', 'green-evidence-detail', e.id)}
        ${CarbonAPI.isAdmin() && e.state === 'pending' ? action('核查', 'green-review', e.id) : ''}</td></tr>`).join('');
    host.innerHTML = `<div class="toolbar" style="flex-wrap:wrap">
      <button type="button" class="btn btn-sm" data-green-template>下载 CSV 模板</button>
      ${CarbonAPI.canWrite() ? '<button type="button" class="btn btn-sm btn-primary" data-green-import>导入绿电绿证</button>' : ''}</div>
      ${table('绿电绿证凭证台账', ['环境属性编号','类型','适用月份','导入电量(MWh)','已核查电量(MWh)','可用余额(MWh)','状态','操作'], rows)}
      ${pager(data.length, page, 10)}`;
    host.querySelector('[data-green-template]').onclick = async () => {
      try { await CarbonAPI.download(evidencePath + '/template'); }
      catch (e) { toast('err', e.message); }
    };
    host.querySelector('[data-green-import]')?.addEventListener('click', () => importer(refresh));
    const byId = new Map(data.map(e => [String(e.id), e]));
    host.querySelectorAll('[data-green-review]').forEach(b => b.onclick = () => review(byId.get(b.dataset.greenReview), refresh));
    host.querySelectorAll('[data-green-evidence-detail]').forEach(b => b.onclick = () => evidenceDetails(byId.get(b.dataset.greenEvidenceDetail)));
    bindPager(host, next => ledger(host, data, refresh, next));
  }

  function editTrial(id, data, refresh) {
    const t = data.trial;
    editor('绿电绿证抵扣试算', `<p>批次产品数量 ${metric(data.quantity)} ${esc(data.unit)}。填写对应批次的实际用电和因子依据。</p>
      ${input('period', '用电及凭证月份', data.period, 'type="month" data-ui-month required')}
      ${input('usageMwh', '批次用电量 (MWh)', t?.usageMwh, 'type="number" step="0.0001" min="0.0001" required')}
      ${text('usageBasis', '批次与用电依据', t?.usageBasis)}
      ${input('originalFactor', '原核算电力因子 (tCO₂e/MWh)', t?.originalFactor, 'type="number" step="0.00000001" min="0.00000001" required')}
      ${input('greenFactor', '绿电试算因子 (tCO₂e/MWh)', t?.greenFactor, 'type="number" step="0.00000001" min="0" required')}
      ${text('factorBasis', '两个因子的依据', t?.factorBasis)}
      <fieldset class="fieldset-plain green-evidence-group">
        <legend>用于试算的已核查凭证</legend>
        <div class="stack" data-green-options aria-live="polite"></div>
      </fieldset>`, '保存试算',
      fd => CarbonAPI.request('PUT', trialPath(id), {
        version: t?.version ?? 0, footprintVersion: data.footprintVersion, period: fd.get('period'), usageMwh: fd.get('usageMwh'),
        usageBasis: fd.get('usageBasis'), originalFactor: fd.get('originalFactor'), greenFactor: fd.get('greenFactor'),
        factorBasis: fd.get('factorBasis'), evidenceIds: fd.getAll('evidenceId').map(Number)
      }), refresh, (form, button) => {
        const months = form.elements.period;
        const options = form.querySelector('[data-green-options]');
        const selected = new Set(data.allocations.map(a => a.evidenceId));
        const paint = v => {
          options.innerHTML = v.candidates.map(e => `<label class="row check-choice">
            <input type="checkbox" name="evidenceId" value="${e.id}" ${selected.has(e.id) && e.available > 0 ? 'checked' : ''} ${e.available > 0 ? '' : 'disabled'}>
            <span class="green-evidence-option"><span>${esc(e.serial)}</span>
              <span class="small muted">可用 ${metric(e.available)} MWh</span></span>
          </label>`).join('') || '<p class="muted">本月没有已核查凭证。请返回下方“绿电绿证凭证台账”，导入或核查对应月份的凭证。</p>';
          button.disabled = !v.candidates.some(e => e.available > 0);
        };
        paint(data);
        months.onchange = async () => {
          const requested = months.value;
          button.disabled = true;
          options.textContent = '正在查询凭证…';
          if (!requested) return;
          try {
            const v = await CarbonAPI.request('GET', trialPath(id) + '?' + new URLSearchParams({ period: requested }));
            if (form.isConnected && months.value === requested) paint(v);
          } catch (e) { if (form.isConnected && months.value === requested) options.innerHTML = errorMessage(e); }
        };
      });
  }

  function result(host, id, data, refresh) {
    const t = data.trial;
    const active = t && !t.cancelled;
    const unit = ' tCO₂e/' + esc(active ? t.outputUnit : data.unit);
    host.innerHTML = `<div class="toolbar" style="flex-wrap:wrap"><b>${esc(data.name)}</b>
      ${CarbonAPI.canWrite() ? '<button type="button" class="btn btn-sm btn-primary" data-green-trial-edit>' + (active ? '重新试算' : '填写试算') + '</button>' : ''}
      ${active && CarbonAPI.canWrite() ? '<button type="button" class="btn btn-sm" data-green-trial-cancel>撤销并释放电量</button>' : ''}</div>
      <p class="small muted">仅供内部试算和凭证核查。覆盖量按批次用电和凭证可用余额确定。抵扣仅在制造阶段试算，按单位产品展示。</p>
      ${!active ? `<p>原足迹 ${metric(data.originalFootprint, 6)}${unit} · ${t ? '试算已撤销' : '暂无试算结果'}</p>` : `
      ${data.stale ? '<p role="alert">原足迹记录已有修订。以下为旧版试算，重新试算后更新结果。</p>' : ''}
      <div class="grid grid-3">
        <div><div class="small muted">原产品足迹</div><b>${metric(t.originalTotal, 6)}${unit}</b></div>
        <div><div class="small muted">单位产品试算抵扣量</div><b>${metric(t.deduction, 6)}${unit}</b></div>
        <div><div class="small muted">试算后产品足迹</div><b>${metric(t.adjustedTotal, 6)}${unit}</b></div>
      </div><p>凭证覆盖电量 ${metric(t.coveredMwh)} / ${metric(t.usageMwh)} MWh · ${esc(t.period)}</p>
      <details class="detail-disclosure"><summary>试算口径与凭证明细</summary>
        <p>批次数量 ${metric(t.batchQty)} ${esc(t.outputUnit)}。原制造排放 ${metric(t.originalMake, 6)}${unit}。
          因子差 ${metric(t.originalFactor, 8)} − ${metric(t.greenFactor, 8)} tCO₂e/MWh。</p>
        <p style="overflow-wrap:anywhere">用电依据 · ${esc(t.usageBasis)}</p><p style="overflow-wrap:anywhere">因子依据 · ${esc(t.factorBasis)}</p>
        ${table('试算分配凭证', ['环境属性编号','扣除本次前 (MWh)','本次覆盖 (MWh)','当前余额 (MWh)'], data.allocations.map(a => {
          const available = data.candidates.find(e => e.id === a.evidenceId)?.available;
          return '<tr>' + td(a.serial) + td(available == null ? '—' : metric(available)) + td(metric(a.usedMwh))
            + td(available == null ? '—' : metric(Number(available) - Number(a.usedMwh))) + '</tr>';
        }).join(''))}
        <p class="small muted">按当前其他批次的占用量还原扣除前余额。抵扣上限为原制造排放。</p>
      </details>`}`;
    host.querySelector('[data-green-trial-edit]')?.addEventListener('click', () => editTrial(id, data, refresh));
    host.querySelector('[data-green-trial-cancel]')?.addEventListener('click', async event => {
      const button = event.currentTarget;
      if (!await confirm({ title: '撤销内部试算', content: '撤销后会释放本次试算使用的凭证电量。', okText: '撤销试算' })) return;
      const done = busy(button, '撤销中');
      try { await CarbonAPI.request('POST', trialPath(id) + '/cancel', { version: t.version }); await refresh(); }
      catch (e) { toast('err', e.message); }
      finally { done(); }
    });
  }

  function mount(root, id) {
    const evidence = root.querySelector('[data-green-ledger]');
    const trial = root.querySelector('[data-green-trial-result]');
    let generation = 0;
    const refresh = async () => {
      const request = ++generation;
      const load = async (host, path, draw) => {
        try {
          const data = await CarbonAPI.request('GET', path);
          if (host.isConnected && request === generation) draw(data);
        } catch (e) {
          if (host.isConnected && request === generation) {
            host.innerHTML = errorMessage(e) + '<button type="button" class="btn btn-sm">重试</button>';
            host.querySelector('button').onclick = refresh;
          }
        }
      };
      await Promise.all([load(evidence, evidencePath, data => ledger(evidence, data, refresh)),
        id ? load(trial, trialPath(id), data => result(trial, id, data, refresh)) : Promise.resolve()]);
    };
    refresh();
  }

  return { mount };
})();
