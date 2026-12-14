/* 供应商月度活动采集与来源追溯。 */
const SupplierActivities = (() => {
  const { esc, num, modal, busy, toast, pager, bindPager, filePicker, bindFilePicker } = UI;
  const manage = '/suppliers/activities';
  const analysisApi = '/analysis/supply-chain/activities';
  const analysisRoute = '/carbon-footprint/supplier-footprint-analysis/index';
  const states = { draft: '草稿', submitted: '待核查', returned: '退回待补正', approved: '已核查' };
  const sources = { manual: '企业代录', csv: '企业导入' };
  const canReadAnalysis = () => ['*', 'supplier.analysis'].some(code => (UI.state.pages || []).includes(code));
  const number = value => num(value, 4);
  const td = value => '<td>' + esc(value) + '</td>';
  const formatDate = value => esc(String(value || '').replace('T', ' '));
  const table = (title, headings, rows) => `<div class="table-wrap"><table class="tb" aria-label="${title}">
    <thead><tr>${headings.map(h => '<th scope="col">' + h + '</th>').join('')}</tr></thead>
    <tbody>${rows || `<tr><td colspan="${headings.length}"><div class="tb-empty">当前条件下暂无记录</div></td></tr>`}</tbody></table></div>`;
  const action = (label, key, id) => `<button type="button" class="btn btn-sm" data-sa-${key}="${id}">${label}</button>`;
  const option = (value, label, chosen) =>
    `<option value="${esc(value)}" ${String(value) === String(chosen) ? 'selected' : ''}>${esc(label)}</option>`;
  const supplierLabel = s => s.name + ' · SP-' + s.id + ' · ' + s.product;
  const field = (name, label, control) => `<div class="field"><label for="sa-${name}">${label}</label>${control}</div>`;
  const input = (name, label, value, attrs = '') => field(name, label,
    `<input class="input" id="sa-${name}" name="${name}" value="${esc(value ?? '')}" ${attrs}>`);
  const note = (name, label, value = '', max = 512) => field(name, label,
    `<textarea class="input" id="sa-${name}" name="${name}" maxlength="${max}" rows="2" required>${esc(value)}</textarea>`);

  function editor(title, content, saveLabel, submit, refresh, setup) {
    const dialog = modal({ title, body: `<form class="stack" id="supplier-activity-form">${content}<div role="alert" data-sa-error></div></form>`,
      foot: `<button type="button" class="btn" data-close>取消</button>
        <button type="submit" class="btn btn-primary" form="supplier-activity-form">${saveLabel}</button>` });
    const form = dialog.el.querySelector('form');
    const submitButton = dialog.el.querySelector('[type="submit"]');
    setup?.(form, submitButton);
    form.onsubmit = async event => {
      event.preventDefault();
      if (submitButton.disabled) return;
      const done = busy(submitButton, '处理中');
      try {
        const value = await submit(new FormData(form));
        dialog.close();
        if (await refresh(value)) toast('ok', '已保存');
      } catch (e) { form.querySelector('[data-sa-error]').textContent = e.message; }
      finally { done(); }
    };
  }

  function edit(view, row, refresh) {
    const a = row?.activity;
    const fields = new Map(view.suppliers.map(s => [s.id, supplierLabel(s)]));
    if (a && !fields.has(a.supplierId)) fields.set(a.supplierId, a.supplierName + ' · SP-' + a.supplierId);
    let nextLine = 0;
    const line = e => {
      const n = ++nextLine;
      return `<fieldset class="stack fieldset-plain" data-sa-energy-line><legend>能源消费明细</legend>
        ${input('energy-' + n, '能源名称', e?.energy, 'maxlength="64" required data-energy="energy"')}
        <div class="grid grid-2">
          ${input('qty-' + n, '消费量', e?.quantity, 'type="number" min="0" step="0.0001" required data-energy="quantity"')}
          ${input('unit-' + n, '能源单位', e?.unit, 'maxlength="32" required data-energy="unit"')}
        </div>
        ${input('proof-' + n, '能源凭证编号或依据', e?.evidence, 'maxlength="512" required data-energy="evidence"')}
        <button type="button" class="btn btn-sm right" data-sa-remove-line>移除能源明细</button></fieldset>`;
    };
    editor(a ? '补正供应商采集数据' : '填报供应商采集数据',
      (a?.reviewNote ? `<p role="status">上次核查意见 · ${esc(a.reviewNote)}</p>` : '')
      + '<h3 class="card-title">采集来源</h3>'
      + field('supplier', '供应商', `<select class="input" data-ui-select id="sa-supplier" name="supplier" ${a ? 'disabled' : 'required'}>
        ${option('', '请选择', '')}${[...fields].map(([id, text]) => option(id, text, a?.supplierId)).join('')}</select>`)
      + input('period', '月份', a?.period || view.period, 'type="month" data-ui-month required' + (a ? ' readonly' : ''))
      + input('sourceParty', '供应商原提交方', a?.sourceParty, 'maxlength="120" required')
      + '<h3 class="card-title">材料用量与凭证</h3>'
      + input('materialCode', '材料编码', a?.materialCode, 'maxlength="64" required' + (a ? ' readonly' : ''))
      + input('materialName', '材料名称', a?.materialName, 'maxlength="120" required')
      + input('materialQty', '材料用量', a?.materialQty, 'type="number" min="0" step="0.0001" required')
      + input('materialUnit', '材料单位', a?.materialUnit, 'maxlength="32" required')
      + note('materialEvidence', '材料凭证编号或依据', a?.materialEvidence)
      + `<div class="stack" data-sa-energy-lines>${(row?.energies || [null]).map(line).join('')}</div>
        <button type="button" class="btn btn-sm" data-sa-add-line>添加能源明细</button>`,
      '保存采集数据', fd => {
        const data = Object.fromEntries(fd);
        const host = document.querySelector('#supplier-activity-form [data-sa-energy-lines]');
        const energies = [...host.querySelectorAll('[data-sa-energy-line]')].map(x =>
          Object.fromEntries([...x.querySelectorAll('[data-energy]')].map(i => [i.dataset.energy, i.value])));
        return CarbonAPI.request(a ? 'PUT' : 'POST', manage + (a ? '/' + a.id : ''), {
          version: a?.version ?? 0, supplierId: a?.supplierId || Number(data.supplier), period: data.period,
          materialCode: data.materialCode, materialName: data.materialName, materialQty: data.materialQty,
          materialUnit: data.materialUnit, materialEvidence: data.materialEvidence, sourceParty: data.sourceParty, energies
        });
      }, refresh, form => {
        const host = form.querySelector('[data-sa-energy-lines]');
        const add = form.querySelector('[data-sa-add-line]');
        const sync = () => {
          host.querySelectorAll('[data-sa-energy-line] legend').forEach((title, i) => {
            title.textContent = '能源消费明细 ' + (i + 1);
          });
          const buttons = host.querySelectorAll('[data-sa-remove-line]');
          buttons.forEach(b => { b.disabled = buttons.length === 1; b.onclick = () => { b.closest('fieldset').remove(); sync(); }; });
          add.disabled = buttons.length >= 20;
        };
        add.onclick = () => { host.insertAdjacentHTML('beforeend', line()); sync(); };
        sync();
      });
  }

  function proofFiles(row, readPath) {
    return row.attachments.map(file => {
      const path = readPath + '/' + row.activity.id + '/attachments/' + file.id;
      return { ...file, path, preview: path + '/preview' };
    });
  }
  function provenance(row, readPath) {
    const a = row.activity;
    return `<dl class="detail-fields"><div><dt>供应商与月份</dt><dd>${esc(a.supplierName)} · SP-${a.supplierId} · ${esc(a.period)}</dd></div>
      <div><dt>材料及用量</dt><dd>${esc(a.materialCode + ' · ' + a.materialName)} · ${number(a.materialQty)} ${esc(a.materialUnit)}</dd></div>
      <div><dt>材料凭证编号或依据</dt><dd style="overflow-wrap:anywhere">${esc(a.materialEvidence)}</dd></div>
      <div><dt>供应商原提交方</dt><dd>${esc(a.sourceParty)}</dd></div>
      <div><dt>首次采集渠道</dt><dd>${sources[a.sourceMethod]}</dd></div>
      <div><dt>最后保存</dt><dd>${esc(a.savedBy)} · ${formatDate(a.savedAt)}</dd></div>
      ${a.submittedBy ? `<div><dt>企业提交</dt><dd>${esc(a.submittedBy)} · ${formatDate(a.submittedAt)}</dd></div>` : ''}
      ${a.reviewedBy ? `<div><dt>最近核查</dt><dd>${esc(a.reviewedBy)} · ${formatDate(a.reviewedAt)}</dd></div>
        <div><dt>核查意见</dt><dd style="overflow-wrap:anywhere">${esc(a.reviewNote)}</dd></div>` : ''}
      <div class="detail-full"><dt>原件附件</dt><dd class="detail-attachments">${UI.attachments.list(proofFiles(row, readPath)) || '暂无附件'}</dd></div></dl>
      ${table('能源消费及凭证', ['能源名称','消费量','单位','凭证编号或依据'],
        row.energies.map(e => '<tr>' + td(e.energy) + td(number(e.quantity)) + td(e.unit) + td(e.evidence) + '</tr>').join(''))}`;
  }

  function review(row, refresh) {
    const a = row.activity;
    editor('核查供应商数据', provenance(row, manage)
      + field('decision', '核查结果', '<select class="input" data-ui-select id="sa-decision" name="decision" required><option value="">请选择</option><option value="approve">通过核查</option><option value="return">退回补正</option></select>')
      + note('decisionNote', '核查意见', '', 1000), '保存核查结果',
      fd => CarbonAPI.request('POST', manage + '/' + a.id + '/review',
        { version: a.version, approved: fd.get('decision') === 'approve', note: fd.get('decisionNote') }), refresh, scope => UI.attachments.bind(scope, proofFiles(row, manage)));
  }

  function upload(row, refresh) {
    editor('上传原件凭证', '<input id="sa-proof-file" type="file" name="proof-file" accept=".pdf,.png,.jpg,.jpeg" hidden>'
      + '<p class="small muted">支持 PDF、PNG、JPG，每个文件不超过 10 MB。</p>', '上传凭证',
      fd => {
        const data = new FormData();
        data.append('file', fd.get('proof-file'));
        data.append('version', row.activity.version);
        return CarbonAPI.request('POST', manage + '/' + row.activity.id + '/attachments', data);
      }, refresh, (form, submit) => {
        submit.disabled = true;
        UI.attachments.picker(form.querySelector('#sa-proof-file'), proofFiles(row, manage),
          selected => { submit.disabled = !selected; }, false);
      });
  }

  function importer(refresh) {
    let approvedPreview;
    editor('批量导入供应商采集数据', `<p class="small muted">使用供应商台账中的 SP- 编号。一种能源填一行，同一供应商、材料和月份的材料字段保持一致，导入后合并为一份草稿。</p>
      <button type="button" class="btn csv-template" data-csv-template>下载 CSV 模板</button>
      ${filePicker('sa-csv', 'csv', '采集 CSV 文件')}
      <button type="button" class="btn btn-sm" data-sa-preview>预览导入</button><div data-sa-preview-body aria-live="polite"></div>`,
      '导入为草稿', async fd => {
        if (!approvedPreview) throw new Error('请先预览并校验 CSV');
        const data = new FormData();
        data.append('file', fd.get('csv'));
        await CarbonAPI.request('POST', manage + '/import', data);
        return { period: approvedPreview.rows[0].data.period };
      }, refresh, (form, commit) => {
        const out = form.querySelector('[data-sa-preview-body]');
        const preview = form.querySelector('[data-sa-preview]');
        const clear = () => { approvedPreview = null; commit.disabled = true; out.innerHTML = ''; form.querySelector('[data-sa-error]').textContent = ''; };
        const { field: file, message, setDisabled } = bindFilePicker(form, commit, preview, clear);
        form.querySelector('[data-csv-template]').onclick = e => CsvImport.template(e.currentTarget, manage + '/template');
        clear();
        preview.onclick = async () => {
          clear();
          if (!file.files.length) { out.textContent = '请选择 CSV 文件'; return; }
          const picked = file.files[0];
          const data = new FormData();
          data.append('file', picked);
          const done = busy(preview, '校验中');
          setDisabled(true);
          try {
            const value = await CarbonAPI.request('POST', manage + '/preview', data);
            if (!form.isConnected || file.files[0] !== picked) return;
            approvedPreview = value.valid ? value : null;
            commit.disabled = !approvedPreview;
            message(approvedPreview ? '校验通过，可确认导入为草稿。' : '校验未通过，请修正下方错误后重新选择文件。', !approvedPreview);
            out.innerHTML = `<p>按供应商、材料编码和月份合并，可生成 ${value.submissions} 份月度草稿</p>` + table('供应商采集导入预览',
              ['行号','供应商编号','月份','材料','能源','校验结果'], value.rows.map(r => `<tr>${td(r.line)}
              ${td(r.data ? 'SP-' + r.data.supplierId : '—')}${td(r.data?.period || '—')}${td(r.data?.materialName || '—')}
              ${td(r.data?.energies[0]?.energy || '—')}${td(r.error || '通过')}</tr>`).join(''));
          } catch (e) {
            if (form.isConnected && file.files[0] === picked) message(e.message, true);
          }
          finally { done(); setDisabled(false); }
        };
      });
  }

  function mount(host, analysis) {
    if (!host) return;
    const params = new URLSearchParams(location.hash.split('?')[1]);
    const filters = analysis ? { period: params.get('activityPeriod') || '', supplierId: params.get('activitySupplier') || '', status: '' }
      : { period: '', supplierId: '', status: '' };
    const path = analysis ? analysisApi : manage;
    let generation = 0;
    let openId = analysis ? params.get('activityId') : null;
    const load = async (value) => {
      const changedPeriod = value?.period || value?.activity?.period;
      if (changedPeriod && changedPeriod !== filters.period) {
        filters.period = changedPeriod;
        filters.supplierId = '';
        filters.status = '';
      } else if (value?.activity) {
        if (filters.status && filters.status !== value.activity.status) filters.status = '';
        if (filters.supplierId && Number(filters.supplierId) !== value.activity.supplierId) filters.supplierId = '';
      }
      const current = ++generation;
      try {
        const query = new URLSearchParams(Object.entries(filters).filter(([, v]) => v));
        const data = await CarbonAPI.request('GET', path + '?' + query);
        if (!host.isConnected || current !== generation) return false;
        filters.period = data.period;
        paint(data);
        if (openId) {
          const row = data.records.find(r => String(r.activity.id) === openId);
          openId = null;
          if (row) show(row);
        }
        return true;
      } catch (e) {
        if (!host.isConnected || current !== generation) return false;
        host.innerHTML = `<div role="alert">${esc(e.message)}</div><button class="btn btn-sm">重试</button>`;
        host.querySelector('button').onclick = () => load();
        return false;
      }
    };
    const show = row => modal({ title: '供应商数据来源', body: provenance(row, path), onMount: scope => UI.attachments.bind(scope, proofFiles(row, path)) });
    function paint(view, page = 1) {
      const writable = !analysis && CarbonAPI.canWrite();
      const catalog = view.suppliers.slice();
      for (const { activity: a } of view.records) {
        if (!catalog.some(s => s.id === a.supplierId)) catalog.push({ id: a.supplierId, name: a.supplierName, product: '历史供应商' });
      }
      const rows = view.records.slice((page - 1) * 10, page * 10).map(row => {
        const a = row.activity;
        const editable = writable && ['draft', 'returned'].includes(a.status);
        const target = new URLSearchParams({ activityPeriod: a.period, activitySupplier: a.supplierId, activityId: a.id });
        return `<tr><td>${esc(a.supplierName)}<div class="small muted">SP-${a.supplierId}</div></td>${td(a.period)}
          <td>${esc(a.materialName)}<div class="small muted">${esc(a.materialCode)}</div></td>
          ${td(number(a.materialQty) + ' ' + a.materialUnit)}
          <td>${row.energies.map(e => `<div>${esc(e.energy)} · ${number(e.quantity)} ${esc(e.unit)}</div>`).join('')}</td>
          ${td(states[a.status])}<td><div class="toolbar" style="flex-wrap:wrap">
          ${action('查看来源', 'detail', a.id)}
          ${editable ? action(a.status === 'returned' ? '补正' : '编辑草稿', 'edit', a.id) + action('上传凭证', 'upload', a.id)
            + action(a.status === 'returned' ? '重新提交核查' : '提交核查', 'submit', a.id) : ''}
          ${!analysis && CarbonAPI.isAdmin() && a.status === 'submitted' ? action('核查', 'review', a.id) : ''}
          ${!analysis && a.status === 'approved' && canReadAnalysis() ? `<a class="btn btn-sm" href="#${analysisRoute}?${target}">查看分析来源</a>` : ''}
          </div></td></tr>`;
      }).join('');
      host.innerHTML = `<form class="filters" data-sa-filter>
        ${input('filter-period', '采集月份', filters.period, 'type="month" data-ui-month required')}
        ${field('filter-supplier', '采集供应商', `<select class="input" data-ui-select name="filter-supplier" id="sa-filter-supplier">
          ${option('', '全部', filters.supplierId)}${catalog.map(s => option(s.id, supplierLabel(s), filters.supplierId)).join('')}</select>`)}
        ${analysis ? '' : field('filter-status', '采集状态', `<select class="input" data-ui-select name="filter-status" id="sa-filter-status">
          ${option('', '全部', filters.status)}${Object.entries(states).map(([s, text]) => option(s, text, filters.status)).join('')}</select>`)}
        <div class="toolbar supplier-filter-actions"><button type="submit" class="btn ${writable ? '' : 'btn-primary'}">查询采集数据</button>
          ${writable ? '<button type="button" class="btn" data-sa-template>下载采集模板</button><button type="button" class="btn" data-sa-import>导入月度用量</button><button type="button" class="btn btn-primary" data-sa-new>填报采集数据</button>' : ''}</div></form>
        ${analysis ? '<p class="small muted">仅展示已核查的材料和能源活动数据，按原单位呈现。</p>' : ''}
        ${table(analysis ? '已核查供应商活动来源' : '供应商月度采集', ['供应商','月份','材料','材料用量','能源消费','状态','操作'], rows)}
        ${pager(view.records.length, page, 10)}`;
      UI.enhanceForm(host.querySelector('[data-sa-filter]'));
      host.querySelector('[data-sa-filter]').onsubmit = event => {
        event.preventDefault();
        const fd = new FormData(event.currentTarget);
        Object.assign(filters, { period: fd.get('filter-period'), supplierId: fd.get('filter-supplier'), status: fd.get('filter-status') || '' });
        load();
      };
      host.querySelector('[data-sa-template]')?.addEventListener('click', () => CarbonAPI.download(manage + '/template'));
      host.querySelector('[data-sa-new]')?.addEventListener('click', () => edit(view, null, load));
      host.querySelector('[data-sa-import]')?.addEventListener('click', () => importer(load));
      const byId = new Map(view.records.map(r => [String(r.activity.id), r]));
      const wire = (type, fn) => host.querySelectorAll('[data-sa-' + type + ']').forEach(b => {
        b.onclick = () => fn(byId.get(b.getAttribute('data-sa-' + type)), b);
      });
      wire('detail', show);
      wire('edit', row => edit(view, row, load));
      wire('upload', row => upload(row, load));
      wire('review', row => review(row, load));
      wire('submit', async (row, b) => {
        const a = row.activity;
        if (!await UI.confirm({ title: '提交企业核查', content: '确认已核对材料、能源用量及凭证编号？', okText: '确认提交' })) return;
        const done = busy(b, '提交中');
        try {
          const saved = await CarbonAPI.request('POST', manage + '/' + a.id + '/submit', { version: a.version });
          if (await load(saved)) toast('ok', '已提交核查');
        } catch (e) { toast('err', e.message); }
        finally { done(); }
      });
      bindPager(host, page => paint(view, page));
    }
    load();
  }

  return { mount };
})();
