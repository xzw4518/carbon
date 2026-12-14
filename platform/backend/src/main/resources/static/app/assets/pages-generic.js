/* 通用页面：台账（列表+表单）与分析（筛选+图表+明细） */
(function () {
  const { $, $$, esc, num, int, icon, toast, modal, confirm, busy, sleep, trendChart, donut, barChart, pager, bindPager, route } = UI;
  const localDate = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const localMonth = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');

  const CAL_ICO = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/></svg>';
  const monthRange = (back = 1) => {
    const now = new Date(); const from = new Date(now.getFullYear(), now.getMonth() - back, 1);
    const fmt = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
    return { from: fmt(from), to: fmt(now) };
  };
  const pick = (k, f, d = '—') => {
    const a = DB[k] || [];
    const v = a.length ? f(a[0]) : null;
    return v === null || v === undefined || v === '' ? d : v;
  };

  /* ================= 台账工厂 ================= */
  const dayStr = v => (v ? String(v).slice(0, 10) : '');
  const timeStr = v => (v ? String(v).replace('T', ' ').slice(0, 19) : '');
  const validStr = (a, b) => (a ? dayStr(a) + ' ~ ' + (b ? dayStr(b) : '') : '');
  const recId = (r, pre) => Object.assign({}, r, { dbId: r.id, id: pre + r.id });
  const rangeOf = (s, k) => s.filters[k] || {};


  async function downloadAttachment(id) {
    const message = '附件获取失败，请重试或联系档案维护人';
    try {
      if (!await CarbonAPI.download('/files/' + id + '/download', true)) toast('err', message);
    } catch (err) { toast('err', message, err.message); }
  }

  function takeLinkedMonths(state) {
    if (state.linkedHash === location.hash) return null;
    state.linkedHash = location.hash;
    return UI.linkedMonths();
  }

  function clearLinkedMonths(state) {
    if (!UI.linkedMonths()) return;
    history.replaceState(history.state, '', '#' + UI.state.route);
    state.linkedHash = '';
  }

  const SERVER_PAGES = {
    '产品列表': { api: '/products', query: s => ({ keyword: s.kw, type: s.filters.type }), map: r => recId(r, 'PD-') },
    '产品产值': { api: '/production-values', query: s => ({ keyword: s.kw, from: rangeOf(s, 'period').from, to: rangeOf(s, 'period').to }), map: r => Object.assign(recId(r, 'PV-'), { product: r.productName, value: r.outputValue }) },
    '生产总值': { api: '/total-values', query: s => ({ keyword: s.kw, from: rangeOf(s, 'period').from, to: rangeOf(s, 'period').to }), map: r => Object.assign(recId(r, 'TV-'), { value: r.outputValue }) },
    '碳配额资产管理': { api: '/carbon-assets', query: s => ({ keyword: s.kw, type: s.filters.type, year: s.filters.year }), map: r => Object.assign(recId(r, 'AS-'), { year: r.assetYear }) },
    '信用资产管理': { api: '/carbon-assets', query: s => ({ keyword: s.kw, year: s.filters.year, type: '信用资产' }), map: r => Object.assign(recId(r, 'CC-'), { year: r.assetYear, status: r.status }) },
    '交易管理': { api: '/carbon-trades', query: s => ({ assetId: s.assetId || undefined, assetType: s.filters.assetType, type: s.filters.type, from: rangeOf(s, 'date').from, to: rangeOf(s, 'date').to }), map: r => Object.assign(recId(r, 'TR-'), { asset: r.assetName, use: r.usePurpose, date: dayStr(r.tradeDate) }) },
    '原始凭证管理': { api: '/evidences', query: s => ({ keyword: s.kw, validState: ({ '已过期': 'expired', '未过期或无结束日期': 'valid' })[s.filters.expiry] }), map: r => Object.assign(recId(r, 'EV-'), { desc: r.description, valid: validStr(r.validFrom, r.validTo), fileIds: (r.files || []).map(f => f.id), files: (r.files || []).map(f => f.name) }) },
    '第三方报告管理': { api: '/third-party-reports', query: s => ({ keyword: s.kw }), map: r => Object.assign(recId(r, 'TP-'), { desc: r.description, valid: validStr(r.validFrom, r.validTo), fileId: r.file ? r.file.id : null }) },
    '设施管理': { api: '/facilities', query: s => ({ keyword: s.kw }), map: r => Object.assign(recId(r, 'FA-'), { parent: r.parentName || '—', parentId: r.parentId }) },
    '设备数据': { api: '/device-readings/page', query: s => ({ deviceId: s.deviceId, fuel: s.linkedFuel, keyword: s.kw, status: s.filters.status, from: rangeOf(s, 'date').from ? rangeOf(s, 'date').from + 'T00:00:00' : '', to: rangeOf(s, 'date').to ? rangeOf(s, 'date').to + 'T23:59:59' : '' }), map: r => Object.assign(recId(r, 'DD-'), { device: r.deviceName, date: String(r.ts ?? '').replace(' ', 'T').slice(0, 19) }) },
    '事件预警': { api: '/alert-events/page', query: s => ({ keyword: s.kw, type: s.filters.type }), map: r => recId(r, 'WE-') },
    '节能改造项目': { api: '/retrofits', query: s => ({ keyword: s.kw, year: s.filters.year }), map: r => Object.assign(recId(r, 'RP-'), { year: r.projectYear, at: dayStr(r.atDate) }) },
    '能源管理情况': { api: '/energy-mgmt', query: s => ({ keyword: s.kw, year: s.filters.year }), map: r => Object.assign(recId(r, 'EM-'), { at: dayStr(r.atDate), org: r.orgName, record: r.filing, system: r.systemName }) },
    '供应链碳管理': { api: '/suppliers', query: s => ({ keyword: s.kw || s.filters.product }), map: r => Object.assign(recId(r, 'SP-'), { date: dayStr(r.date) }) }
  };

  // 与 ImportService.template 的 CSV 表头保持一致，仅用于展示。
  const IMPORT_HEADERS = {
    'products': '编码,名称,规格型号,产品类型,产品分类,单位,1级能耗,2级能耗,3级能耗',
    'production-values': '月份,产品编码,产值,产值单位,产量,产量单位',
    'carbon-assets': '年度,资产名称,资产类型,数量,单位',
    'suppliers': '供应商名称,产品名称,产品单位,碳足迹值,碳足迹单位,碳足迹日期,核算范围,上级供应商',
    'facilities': '设施编码,设施名称,上级设施编码,排序,备注'
  };

  const IMPORT_RES = {
    '产品列表': 'products',
    '产品产值': 'production-values',
    '碳配额资产管理': 'carbon-assets',
    '信用资产管理': 'carbon-assets',
    '供应链碳管理': 'suppliers',
    '设施管理': 'facilities'
  };

  function listPage(cfg) {
    const sp = SERVER_PAGES[cfg.title] || {};
    const api = cfg.api || sp.api || null;
    const buildQuery = cfg.query || sp.query;
    const mapRow = cfg.map || sp.map;
    const server = !!api;
    const firstCol = (cfg.columns || [])[0] || {};
    const rowsFn = typeof cfg.rows === 'function' ? cfg.rows : null;
    const dataKey = (server || rowsFn) ? null : Object.keys(window.DB || {}).find(k => Array.isArray(DB[k]) && DB[k] === cfg.rows);
    let source = cfg.rows;
    const st = { page: 1, size: cfg.size || 10, sort: { k: cfg.sortKey || firstCol.k, dir: ['num','int'].includes(firstCol.type) ? 'desc' : 'asc' }, kw: '', filters: {}, sel: new Set(), collapsed: new Set(), rows: server ? [] : (rowsFn ? rowsFn() : cfg.rows.slice()), total: 0, loading: false, loaded: false, seq: 0 };

    let activityPending = false;
    const loadPage = async (reportError = true) => {
      if (!server) return;
      const seq = ++st.seq;
      st.loading = true;
      const qs = new URLSearchParams({ page: String(st.page), size: String(st.size) });
      const q = buildQuery ? buildQuery(st) : {};
      Object.keys(q).forEach(k => { const v = q[k]; if (v !== undefined && v !== null && v !== '') qs.set(k, v); });
      try {
        const r = await CarbonAPI.request('GET', api + '?' + qs.toString());
        if (seq !== st.seq) return;
        st.loadError = '';
        st.rows = (r.rows || []).map(mapRow || (x => x));
        st.total = r.total || 0;
        st.loaded = true;
        if (st.page > 1 && !st.rows.length && st.total > 0) { st.page -= 1; return loadPage(reportError); }
      } catch (e) {
        if (seq !== st.seq) return;
        st.rows = [];
        st.total = 0;
        st.sel.clear();
        st.loadError = e.message || '请求失败';
        if (!reportError) throw e;
      }
      finally { if (seq === st.seq) st.loading = false; }
    };
    const totalCount = () => (server ? st.total : filtered().length);
    const pageRows = () => (server ? st.rows : filtered().slice((st.page - 1) * st.size, st.page * st.size));

    const filtered = () => {
      if (rowsFn) st.rows = rowsFn();
      else if (dataKey && Array.isArray(DB[dataKey]) && DB[dataKey] !== source) {
        source = DB[dataKey]; st.rows = source.slice(); st.sel.clear(); st.page = 1;
      }
      let rows = st.rows.slice();
      if (st.kw) { const q = st.kw.toLowerCase(); rows = rows.filter(r => (cfg.kwFields || ['name']).some(k => String(r[k] ?? '').toLowerCase().includes(q))); }
      Object.entries(st.filters).forEach(([k, v]) => {
        if (!v || v === '全部') return;
        if (typeof v === 'object') {
          const conf = (cfg.filters || []).find(x => x.key === k) || {};
          const field = conf.field || k;
          const mode = conf.type === 'monthRange' ? 7 : 10;
          rows = rows.filter(r => {
            const cur = String(r[field] ?? '').slice(0, mode);
            if (v.from && cur < v.from) return false;
            if (v.to && cur > v.to) return false;
            return true;
          });
          return;
        }
        rows = rows.filter(r => String(r[k] ?? '').includes(v));
      });
      if (cfg.filterValue) rows = rows.filter(cfg.filterValue);
      // 树模式：命中子节点时保留其祖先链，避免筛选后看不到层级
      if (cfg.tree && rows.length && rows.length < source.length) {
        const hit = new Set(rows.map(r => r.dbId));
        let changed = true;
        while (changed) {
          changed = false;
          source.forEach(r => {
            if (hit.has(r.dbId) && r.parentId != null && !hit.has(r.parentId)) { hit.add(r.parentId); changed = true; }
          });
        }
        rows = source.filter(r => hit.has(r.dbId));
      }
      if (st.sort.k) rows.sort((a, b) => {
        const va = a[st.sort.k], vb = b[st.sort.k];
        const c = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va ?? '').localeCompare(String(vb ?? ''));
        return st.sort.dir === 'asc' ? c : -c;
      });
      return rows;
    };

    const cellHTML = (r, c) => {
      const v = r[c.k];
      if (c.render) return c.render(r);
      if (c.type === 'num') return `<span class="num">${typeof v === 'number' ? num(v, c.d ?? 1) : esc(v ?? '—')}</span>`;
      if (c.type === 'int') return `<span class="num">${typeof v === 'number' ? int(v) : esc(v ?? '—')}</span>`;
      if (c.type === 'tag') return `<span class="tag ${(c.map && c.map[v]) || 'tag-muted'} dot">${esc(v ?? '—')}</span>`;
      if (c.type === 'bool') return v ? '<span class="tag tag-ok dot">启用</span>' : '<span class="tag tag-muted dot">停用</span>';
      if (c.type === 'main') return `<b>${esc(v)}</b>${c.sub ? `<div class="small muted">${esc(r[c.sub] ?? '')}</div>` : ''}`;
      return esc(v ?? '—');
    };

    /** 树模式：按 parentId 组树并展开可见行（折叠节点的后代跳过）。 */
    function treeVisible() {
      const list = st.rows;
      const ids = new Set(list.map(r => r.dbId));
      const byParent = new Map();
      list.forEach(r => {
        const p = r.parentId != null && ids.has(r.parentId) ? r.parentId : 0;
        if (!byParent.has(p)) byParent.set(p, []);
        byParent.get(p).push(r);
      });
      const out = [];
      const walk = (arr, depth) => arr.forEach(r => {
        const kids = byParent.get(r.dbId) || [];
        out.push(Object.assign({}, r, { __depth: depth, __kids: kids.length }));
        if (kids.length && !st.collapsed.has(r.dbId)) walk(kids, depth + 1);
      });
      walk(byParent.get(0) || [], 0);
      return out;
    }

    function treeCell(r, c) {
      const pad = 6 + (r.__depth || 0) * 18;
      const caret = r.__kids
        ? `<span class="caret" data-caret="${r.dbId}" style="display:inline-block;width:14px;cursor:pointer;color:#94a3b8">${st.collapsed.has(r.dbId) ? '▸' : '▾'}</span>`
        : '<span style="display:inline-block;width:14px"></span>';
      const body = c.type === 'main'
        ? `<b>${esc(r[c.k])}</b>${c.sub ? `<div class="small muted">${esc(r[c.sub] ?? '')}</div>` : ''}`
        : esc(r[c.k] ?? '—');
      return `<span style="display:inline-block;padding-left:${pad}px">${caret}${body}</span>`;
    }

    function table() {
      const rows = cfg.tree ? treeVisible() : pageRows();
      const allChecked = rows.length > 0 && rows.every(r => st.sel.has(r.id));
      const acts = (cfg.actions || ['edit', 'delete']).filter(a => {
        const api = window.CarbonAPI || {};
        if (a === 'edit' || a === 'addChild' || a === 'disable' || a === 'toggle') return api.canWrite && api.canWrite();
        if (a === 'delete') return api.isAdmin && api.isAdmin();
        return true;
      });
      const colCount = cfg.columns.length + (cfg.bulk === false ? 0 : 1) + 1;
      return `<div class="table-wrap"><table class="tb"><thead><tr>
        ${cfg.bulk === false ? '' : `<th style="width:34px"><input type="checkbox" data-all ${allChecked ? 'checked' : ''} aria-label="全选"></th>`}
        ${cfg.columns.map(c => `<th style="${c.w ? 'width:' + c.w + 'px' : ''}">${esc(c.t)}</th>`).join('')}
        <th style="width:${acts.includes('download') || acts.length > 2 ? 160 : 110}px">操作</th></tr></thead>
        <tbody>${rows.length ? rows.map(r => `<tr class="${st.sel.has(r.id) ? 'selected' : ''}">
          ${cfg.bulk === false ? '' : `<td><input type="checkbox" data-check="${esc(r.id)}" aria-label="选择 ${esc(r[cfg.nameKey] || r.id)} · ${esc(r.id)}" ${st.sel.has(r.id) ? 'checked' : ''}></td>`}
          ${cfg.columns.map((c, ci) => `<td class="${c.type === 'num' || c.type === 'int' ? 'num' : ''}">${cfg.tree && ci === 0 ? treeCell(r, c) : cellHTML(r, c)}</td>`).join('')}
          <td class="actions">${acts.map(a =>
            a === 'edit' ? `<button class="btn btn-sm" data-edit="${r.id}">编辑</button>`
            : a === 'delete' ? `<button class="btn btn-sm btn-ghost" data-del="${r.id}">删除</button>`
            : a === 'disable' ? `<button class="btn btn-sm btn-ghost" data-disable="${r.id}" ${activityPending ? 'disabled' : ''}>${r.inactive ? '启用' : '禁用'}</button>`
            : a === 'download' ? `<button class="btn btn-sm btn-ghost" data-dl="${r.id}" ${!r.fileId && !r.fileIds?.length ? 'disabled' : ''}>${r.fileIds?.length > 1 ? '选择附件' : '下载'}</button>`
            : a === 'toggle' ? `<button class="btn btn-sm btn-ghost" data-toggle="${r.id}">${r.enabled ? '禁用' : '启用'}</button>`
            : a === 'view' ? `<button class="btn btn-sm btn-ghost" data-view="${r.id}">查看</button>`
            : a === 'addChild' ? `<button class="btn btn-sm btn-ghost" data-child="${r.id}" ${r.inactive ? 'disabled title="已禁用的设施不能添加下级"' : ''}>${cfg.title === '设施管理' && !r.parentId ? '添加车间' : cfg.childText || '添加下级'}</button>` : '').join('')}</td>
        </tr>`).join('') : `<tr><td colspan="${colCount}"><div class="tb-empty">${icon('file')}<div>${server && !st.loaded ? '加载中…' : (cfg.emptyText || '暂无数据')}</div><div class="small">${server && !st.loaded ? '正在读取服务端数据' : (cfg.emptyHint || '可点击右上角新建')}</div></div></td></tr>`}</tbody></table></div>
        ${cfg.tree ? '' : pager(totalCount(), st.page, st.size)}`;
    }

    function syncBulk() {
      const n = st.sel.size, b = $('#g-bulk');
      if (b) { b.disabled = n === 0; b.textContent = '批量删除' + (n ? `（${n}）` : ''); }
      const tip = $('#g-sel'); if (tip) tip.textContent = '已选 ' + n + ' 项';
    }

    function refresh(host) {
      if (!host.isConnected) return;
      if (st.loadError) {
        host.innerHTML = `<div class="tb-empty" role="alert"><div>加载失败 · ${esc(st.loadError)}</div><button class="btn btn-sm" data-list-retry>重试</button></div>`;
        const retry = host.querySelector('[data-list-retry]');
        retry.onclick = async () => { retry.disabled = true; await loadPage(); refresh(host); };
        $('#g-total').textContent = '加载失败';
        syncBulk();
        return;
      }
      host.innerHTML = table();
      bind(host);
      syncBulk();
      const t = $('#g-total');
      if (t) t.textContent = '共 ' + totalCount() + ' 条';
    }

    function bind(host) {
      const rows = cfg.tree ? treeVisible() : pageRows();
      host.querySelectorAll('[data-caret]').forEach(b => b.onclick = (e) => {
        e.stopPropagation();
        const id = Number(b.dataset.caret);
        if (st.collapsed.has(id)) st.collapsed.delete(id); else st.collapsed.add(id);
        refresh(host);
      });
      const allBox = host.querySelector('[data-all]');
      if (allBox) allBox.onchange = () => { rows.forEach(r => allBox.checked ? st.sel.add(r.id) : st.sel.delete(r.id)); refresh(host); };
      host.querySelectorAll('[data-check]').forEach(c => c.onchange = () => { c.checked ? st.sel.add(c.dataset.check) : st.sel.delete(c.dataset.check); refresh(host); });
      host.querySelectorAll('[data-check-output]').forEach(btn => btn.onclick = () => {
        const row = st.rows.find(r => r.id === btn.dataset.checkOutput);
        if (row) EnergyIntensity.inspectLedger(row, cfg.title === '产品产值');
      });
      host.querySelectorAll('[data-edit]').forEach(b => b.onclick = async () => {
        const row = st.rows.find(x => x.id === b.dataset.edit);
        if (!row) return;
        if (cfg.title !== '能源管理情况') return openForm(row);
        b.disabled = true;
        try {
          const record = await CarbonAPI.request('GET', '/energy-mgmt/' + row.dbId + '/edit');
          if (b.isConnected && record.id === row.dbId) openForm(SERVER_PAGES[cfg.title].map(record));
        } catch (err) {
          if (b.isConnected) toast('err', '无法读取编辑资料，请重新查询', err.message);
        } finally { b.disabled = false; }
      });
      host.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
        const r = st.rows.find(x => x.id === b.dataset.del);
        const ok = await confirm({ title: '提示', content: cfg.title === '交易管理' ? `删除交易 ${r.id} 将${r.type === '购入' ? '扣减' : '恢复'}库存 ${r.qty}，库存不足时不能冲销。` : '确定要删除选中项吗？', okText: '删除', danger: true });
        if (!ok) return;
        await CarbonAPI.deleteRow(cfg, r);
      });
      host.querySelectorAll('[data-dl]').forEach(b => b.onclick = async () => {
        const r = st.rows.find(x => x.id === b.dataset.dl);
        if (r?.fileIds?.length > 1) return host.querySelector(`[data-view="${r.id}"]`).click();
        const fid = r && (r.fileId || (r.fileIds && r.fileIds[0]));
        if (fid) {
          await downloadAttachment(fid);
        }
        else toast('warn', '该记录没有附件');
      });
      host.querySelectorAll('[data-disable]').forEach(b => b.onclick = async () => {
        const r = st.rows.find(x => x.id === b.dataset.disable);
        if (!r || activityPending) return;
        const path = UI.state.route;
        const action = r.inactive ? 'enable' : 'disable';
        const label = r.inactive ? '启用' : '禁用';
        activityPending = true;
        const done = busy(b, label + '中');
        host.querySelectorAll('[data-disable]').forEach(button => { button.disabled = true; });
        try {
          const updated = await CarbonAPI.request('POST', api + '/' + r.dbId + '/' + action, { version: r.version });
          const [rows, snapshot] = await Promise.allSettled([loadPage(false), CarbonAPI.refreshSnapshot()]);
          if (rows.status === 'rejected') {
            const current = st.rows.find(x => x.id === r.id);
            if (current && current.version === r.version) {
              current.inactive = updated.inactive;
              current.version = updated.version;
            }
          }
          const refreshError = [rows, snapshot].find(result => result.status === 'rejected');
          if (refreshError) toast('warn', '已' + label + '，刷新数据失败', '请刷新页面后重试：' + refreshError.reason.message);
          else toast('ok', '已' + label, r.name);
        } catch (e) { toast('err', e.message); }
        finally {
          done();
          activityPending = false;
          const current = UI.state.route === path && $('#g-table');
          if (current) refresh(current);
        }
      });
      host.querySelectorAll('[data-view]').forEach(b => b.onclick = () => {
        const r = st.rows.find(x => x.id === b.dataset.view);
        if (cfg.detailGroups) {
          const labels = new Map(cfg.fields.map(f => [f.k, f.label]));
          const body = cfg.detailGroups.map(([title, keys]) => `<section class="detail-group">
            <h3 class="card-title">${esc(title)}</h3><dl class="detail-fields">${keys.map(key =>
              `<div class="${String(r[key] || '').length > 20 ? 'detail-full' : ''}"><dt>${esc(labels.get(key))}</dt>
              <dd style="white-space:pre-wrap">${esc(r[key] || '—')}</dd></div>`).join('')}</dl></section>`).join('');
          modal({title: '能源管理情况 · ' + r.id, body, width: 700, foot: '<button class="btn" data-close>关闭</button>'});
          return;
        }
        const fs2 = (cfg.fields || []).filter(f => f.type !== 'file' && f.type !== 'files');
        const files = cfg.title === '原始凭证管理'
          ? r.fileIds.map((id, i) => ({ id, name: r.files[i] }))
          : cfg.title === '第三方报告管理' && r.fileId ? [r.file] : [];
        const sources = files.map(UI.attachments.original);
        const attachments = UI.attachments.list(sources);
        let summary = '';
        if (cfg.title === '交易管理') summary = `交易 ${esc(r.id)} · ${r.assetId ? '资产 AS-' + esc(r.assetId) : '未关联资产'}`;
        if (cfg.title === '信用资产管理') summary = `共用编号 AS-${esc(r.dbId)} · ${esc(r.id)} · ${r.inactive ? '已停用' : '未停用'} · 资产状态 ${esc(r.status || '未登记')}。备案情况请核对登记凭证。`;
        if (cfg.title === '原始凭证管理') summary = `原始凭证 ${esc(r.id)} · ${esc(r.code || '未登记编码')} · ${r.fileIds.length ? '附件 ' + r.fileIds.length + ' 份' : '未上传附件'}。核算引用请按凭证编码对照原始台账。`;
        if (cfg.title === '第三方报告管理') summary = `第三方报告 ${esc(r.id)} · ${r.fileId ? '已上传原件' : '未登记附件'}。有效期限与报告期分开核对。${r.fileId ? '请从原件核对报告期、出具机构和版本。' : '请联系档案维护人补充报告原件。'}`;
        modal({
          onMount: wrap => UI.attachments.bind(wrap, sources),
          title: '查看 · ' + (r[cfg.nameKey || 'name'] || ''), width: 620,
          body: `${summary ? `<p class="page-desc">${summary}</p>` : ""}${attachments}<div class="grid grid-2" style="gap:2px 20px">${fs2.map(f => `<div class="between small" style="padding:7px 0;border-bottom:1px dashed var(--line)">
            <span class="muted">${esc(f.label)}</span><b style="text-align:right">${esc(r[f.k] ?? '—')}</b></div>`).join('')}</div>`,
          foot: `<button class="btn" data-close>关闭</button>`
        });
      });
      host.querySelectorAll('[data-child]').forEach(b => b.onclick = () => {
        const r = st.rows.find(x => x.id === b.dataset.child);
        if (!r || r.inactive) return;
        openForm(null, { parentId: r.dbId, __title: cfg.childTitle || cfg.formTitle || '添加下级' });
      });
      host.querySelectorAll('[data-toggle]').forEach(b => b.onclick = async () => {
        const r = st.rows.find(x => x.id === b.dataset.toggle);
        if (r.enabled) { const ok = await confirm({ title: '停用事件', content: `停用后「${r.name}」不再产生预警，确认？`, okText: '停用' }); if (!ok) return; }
        const next = r.enabled ? 0 : 1;
        try {
          await CarbonAPI.request('POST', '/alert-events/' + r.dbId + '/toggle?enabled=' + next);
          r.enabled = next; refresh(host); toast(next ? 'ok' : 'warn', next ? '已启用' : '已停用', r.name);
        } catch (e) { toast('err', e.message); }
      });
      bindPager(host, async n => { st.page = n; st.sel.clear(); await loadPage(); refresh(host); });
    }

    function openForm(rec, preset) {
      const editing = !!rec;
      const fields = cfg.fields || [];
      const inner = fields.map(f => {
        const val = editing ? (rec[f.k] ?? '') : ((preset && preset[f.k] !== undefined) ? preset[f.k] : (f.def ?? ''));
        const ro = (editing && f.ro) || f.alwaysRo;
        const ctl = f.type === 'select'
          ? (() => {
              const raw = typeof f.options === 'function' ? f.options(rec) : (f.options || []);
              const opts = raw.map(o => (o && typeof o === 'object')
                ? { label: String(o.label == null ? o.value : o.label), value: String(o.value) }
                : { label: String(o), value: String(o) });
              return `<select class="select" name="${f.k}" ${ro ? 'disabled' : ''}>${f.empty ? `<option value="">${esc(f.emptyLabel || '')}</option>` : ''}${opts.map(o => `<option value="${esc(o.value)}" ${o.value === String(val) ? 'selected' : ''}>${esc(f.k === 'fpUnit' ? UI.carbonUnit(o.label) : o.label)}</option>`).join('')}</select>`;
            })()
          : f.type === 'dateRange' ? (() => { const parts = String(val || '').split('~').map(x => x.trim()); return UI.rangePicker({ mode: 'date', from: parts[0] || '', to: parts[1] || '', ph: f.ph || '开始日期 ~ 结束日期' }); })()
          : f.type === 'files' ? '<input type="file" multiple data-fadd hidden>'
          : f.type === 'month' ? `<div class="pick" data-mpick><input class="input" name="${f.k}" value="${esc(val)}" placeholder="选择月份" readonly ${ro ? 'disabled' : ''}><span class="pick-ico">${CAL_ICO}</span><div class="pick-pop"><div class="pick-head"><button type="button" data-my="-1" aria-label="上一年">‹</button><b></b><button type="button" data-my="1" aria-label="下一年">›</button></div><div class="pick-grid months"></div></div></div>`
          : f.type === 'file' ? `<input type="file" name="${f.k}" accept="${f.accept}" ${ro ? 'disabled' : ''} hidden>`
          : f.type === 'textarea' ? `<textarea class="input" name="${f.k}" maxlength="${f.max || 500}" placeholder="${esc(f.ph || '')}" ${ro ? 'readonly' : ''}>${esc(val)}</textarea>`
          : `<input class="input" name="${f.k}" type="${f.type || 'text'}" maxlength="${f.max || 120}" value="${esc(val)}" placeholder="${esc(f.ph || '')}" ${f.step ? `step="${f.step}"` : ''} ${ro ? 'readonly' : ''}>`;
        const exist = ['file','files'].includes(f.type) ? '<div class="small muted">' + esc(f.hint) + '，保存时上传</div>' : '';
        return `${f.section ? `<h3 class="card-title" style="grid-column:1/-1">${esc(f.section)}</h3>` : ''}<div class="field" data-f="${f.k}" style="margin-bottom:10px${['files','file'].includes(f.type) ? ';grid-column:1 / -1' : ''}"><label class="${f.req ? 'req' : ''}">${esc(f.label)}${f.unit ? `（${f.unit}）` : ''}</label>${exist}${ctl}<div class="err-msg"></div></div>`;
      }).join('');
      const body = `<form id="gf">${fields.length > 6 ? `<div class="grid grid-2" style="gap:0 14px">${inner}</div>` : inner}</form>`;
      modal({
        title: editing ? (cfg.editTitle || '编辑') : ((preset && preset.__title) || cfg.formTitle || '添加'), width: cfg.formWidth || 620, body,
        foot: `<button class="btn" data-close>取消</button><button class="btn btn-primary" id="gf-save">保存</button>`,
        onMount(wrap, close) {
          const form = wrap.querySelector('#gf');
          cfg.bindFields?.(form, rec);
          const setE = (n, m) => { const f = form.querySelector(`[data-f="${n}"]`); if (!f) return; f.classList.toggle('error', !!m); f.querySelector('.err-msg').textContent = m || ''; };
          form.querySelectorAll('input,select,textarea').forEach(i => i.oninput = () => setE(i.name, ''));
          // 字段联动：某字段变化后回填其它字段（如选产品自动带出单位）
          fields.forEach(f => {
            if (typeof f.onChange !== 'function') return;
            const el = form.querySelector(`[name="${f.k}"]`);
            if (!el) return;
            el.addEventListener('change', () => {
              f.onChange(el.value, form, setE);
              el.dispatchEvent(new Event('input', { bubbles: true }));
            });
          });
          UI.bindRangePickers(wrap);
          form.querySelectorAll('input[type=file]').forEach(input => {
            const saved = !editing ? [] : input.multiple
              ? rec.fileIds.map((id, i) => ({ id, name: rec.files[i] })) : rec.fileId ? [rec.file] : [];
            UI.attachments.picker(input, saved.map(UI.attachments.original));
          });
          // 月份选择器（内联面板，避免被弹窗裁切）
          form.querySelectorAll('[data-mpick]').forEach(box => {
            const inp = box.querySelector('input'), pop = box.querySelector('.pick-pop'), head = box.querySelector('.pick-head b'), grid = box.querySelector('.pick-grid');
            if (inp.disabled) return;
            let y = Number((inp.value || localMonth()).slice(0, 4));
            const pad = n => String(n).padStart(2, '0');
            const paint = () => {
              head.textContent = y + ' 年';
              grid.innerHTML = Array.from({ length: 12 }, (_, i) => { const m = pad(i + 1); return `<button type="button" data-m="${m}" class="${inp.value === y + '-' + m ? 'on' : ''}">${i + 1}月</button>`; }).join('');
              grid.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { inp.value = y + '-' + b.dataset.m; pop.classList.remove('open'); setE(inp.name, ''); });
            };
            inp.onclick = () => { paint(); pop.classList.toggle('open'); };
            box.querySelectorAll('[data-my]').forEach(b => b.onclick = () => { y += Number(b.dataset.my); paint(); });
          });
          wrap.addEventListener('click', e => { if (!e.target.closest('[data-mpick]')) form.querySelectorAll('[data-mpick] .pick-pop.open').forEach(x => x.classList.remove('open')); });
          wrap.querySelector('#gf-save').onclick = async (e) => {
            const d = Object.fromEntries(new FormData(form));
            fields.filter(f => f.type === 'dateRange').forEach(f => {
              const box = form.querySelector(`[data-f="${f.k}"] [data-rp]`);
              if (box) d[f.k] = box.dataset.from ? box.dataset.from + ' ~ ' + (box.dataset.to || '') : '';
            });
            let bad = false;
            fields.forEach(f => {
              if (f.type === 'file') return;
              const v = d[f.k];
              const empty = v == null || String(v).trim() === '';
              if (f.type === 'datetime-local' && form.elements[f.k].validity.badInput) {
                setE(f.k, '请选择有效的数据时间'); bad = true; return;
              }
              if (f.req && empty) { setE(f.k, f.label + ' 必填'); bad = true; return; }
              if (f.type !== 'number' || empty) return;
              const n = Number(v);
              if (!Number.isFinite(n)) { setE(f.k, f.label + ' 必须为数字'); bad = true; return; }
              const min = f.min ?? 0;
              if (n < min) { setE(f.k, f.label + '不能小于 ' + min); bad = true; }
              else if (f.max != null && n > f.max) { setE(f.k, f.label + '不能大于 ' + f.max); bad = true; }
            });
            if (!bad && cfg.validate) { const msg = cfg.validate(d, st.rows, rec); if (msg) { setE(msg.k, msg.m); bad = true; } }
            if (bad) { toast('err', '参数验证错误，请仔细填写表单数据!'); return; }
            if (cfg.assetLedger && d.type !== (editing ? rec.type : '配额资产')) {
              const ok = await confirm({title: '确认资产类别', content: '保存后将在当前台账按「' + d.type +
                '」展示，可能影响配额推算。不会自动转入其他台账。', okText: '确认保存'});
              if (!ok) return;
            }
            const handled = await CarbonAPI.saveListPage(cfg, d, rec, editing, form);
            if (handled === false) toast('warn', '该页写操作尚未接入后端', cfg.title);
            if (handled === true) close();
          };
        }
      });
    }

    return {
      title: cfg.title, group: cfg.group,
      render() {
        if (cfg.title === '交易管理') {
          const id = new URLSearchParams(location.hash.split('?')[1] || '').get('assetId');
          const assetId = /^[1-9]\d*$/.test(id) ? id : '';
          if ((st.assetId || '') !== assetId) {
            st.assetId = assetId;
            st.loaded = false;
            st.total = 0;
            st.filters = {};
            st.page = 1;
            st.sel.clear();
            st.rows = [];
          }
        }
        if (cfg.title === '设备数据' && st.linkedHash !== location.hash) {
          const id = new URLSearchParams(location.hash.split('?')[1] || '').get('deviceId');
          const fuel = new URLSearchParams(location.hash.split('?')[1] || '').get('fuel')?.trim();
          if (id || st.deviceId || fuel || st.linkedFuel) {
            st.linkedFuel = fuel || '';
            st.deviceId = /^[1-9]\d*$/.test(id) ? id : '';
            st.filters = {};
            st.kw = '';
            st.page = 1;
            st.sel.clear();
            st.rows = [];
          }
        }
        const linked = cfg.linkedFilter && takeLinkedMonths(st);
        if (linked) {
          const [year, month] = linked.to.split('-').map(Number);
          st.filters = {};
          st.kw = '';
          st.rows = [];
          if (cfg.title === '设备数据' && st.linkedFuel) st.filters.status = '正常';
          st.filters[cfg.linkedFilter] = cfg.linkedFilter === 'date'
            ? { from: linked.from + '-01', to: linked.to + '-' + new Date(year, month, 0).getDate() }
            : linked;
          st.page = 1;
          st.sel.clear();
        }
        const writable = !!(window.CarbonAPI && CarbonAPI.canWrite && CarbonAPI.canWrite());
        const admin = !!(window.CarbonAPI && CarbonAPI.isAdmin && CarbonAPI.isAdmin());
        return `<div class="page">
          <div class="page-head"><div><h1 class="page-title">${cfg.title}</h1><p class="page-desc">${cfg.desc || ''}</p>
            ${cfg.title === '事件预警' ? [['alert.setting', 'setting', '配置触发规则'], ['alert.record', 'record', '查看已有记录']]
              .filter(([code]) => (UI.state.pages || []).some(p => p === '*' || p === code))
              .map(([, path, label]) => `<a class="btn btn-sm" href="#/common-warning/${path}/list">${label}</a>`).join(' ') : ''}</div>
            <div class="page-actions">
              ${!writable || cfg.import === false || !IMPORT_RES[cfg.title] ? '' : `<button class="btn" id="g-import">${icon('upload', 15)} ${cfg.title === '供应链碳管理' ? '导入供应商名录' : '导入'}</button>`}
              ${cfg.export === false ? '' : `<button class="btn" id="g-export">${icon('download', 15)} ${st.assetId ? '导出交易（不带筛选）' : st.linkedFuel || st.deviceId ? '导出读数（不带筛选）' : '导出'}</button>`}
              ${cfg.childTop && writable ? `<button class="btn" id="g-child">添加下级</button>` : ''}
              ${writable ? `<button class="btn btn-primary" id="g-new">${icon('plus', 15)} 新建</button>` : ''}</div></div>
          ${st.linkedFuel ? `<p class="page-desc" data-linked-fuel>按能源品种筛选 · ${esc(st.linkedFuel)} · <a href="#/carbon-facility/device-data/list">退出关联筛选</a></p>` : ''}
          ${st.assetId ? `<p class="page-desc">仅显示资产 AS-${st.assetId} 的交易 · <a href="#/carbon-asset/trade/list">退出关联筛选</a></p>` : ''}
          ${st.deviceId ? `<p class="page-desc">当前仅显示设备 #${st.deviceId} 的读数 · <a href="#/carbon-facility/device-data/list">退出关联筛选</a></p>` : ''}
          <section class="card" style="margin-bottom:13px"><div class="card-body"><div class="filters">
            ${(cfg.filters || [{ label: cfg.filterLabel || '名称', type: 'text', key: 'kw' }]).map(f => {
              const isRange = f.type === 'monthRange' || f.type === 'dateRange';
              return `<div class="field" ${isRange ? `data-rfilter="${f.key}" style="min-width:236px"` : ''}><label>${esc(f.label)}</label>${isRange
                ? UI.rangePicker({ mode: f.type === 'monthRange' ? 'month' : 'date',
                  ...(cfg.linkedFilter === f.key ? rangeOf(st, f.key) : {}), ph: f.ph || '开始 ~ 结束' })
                : f.type === 'select'
                  ? UI.selectMenu({ key: f.key, value: st.filters[f.key] || '', options: ['全部', ...(typeof f.options === 'function' ? f.options() : (f.options || []))] })
                  : `<input class="input" aria-label="${esc(f.label)}" data-filter="${f.key}" placeholder="${esc(f.ph || ('输入' + f.label))}">`}</div>`;
            }).join('')}
            <div class="field"><label>&nbsp;</label><div class="toolbar"><button class="btn btn-primary" id="g-search">查询</button><button class="btn" id="g-reset">重置</button></div></div>
            ${cfg.bulk === false || !(window.CarbonAPI && CarbonAPI.isAdmin && CarbonAPI.isAdmin()) ? '' : `<div class="field f-actions"><label>&nbsp;</label><button class="btn btn-danger" id="g-bulk" disabled>批量删除</button></div>`}
          </div></div></section>
          <section class="card"><div class="card-head"><h2 class="card-title">${cfg.title.endsWith('列表') ? cfg.title : cfg.title + '列表'}</h2>
            <span class="card-sub" id="g-total">${server && !st.loaded ? '加载中…' : '共 ' + totalCount() + ' 条'}</span>
            ${cfg.bulk === false ? '' : `<span class="small muted right" id="g-sel">已选 0 项</span>`}</div>
            <div id="g-table">${table()}</div></section>
          ${cfg.supplierCollection ? '<section class="card" style="margin-top:13px"><div class="card-head"><h2 class="card-title">上游供应商月度数据采集</h2></div><div class="card-body" data-supplier-activity aria-live="polite">正在读取采集记录…</div></section>' : ''}
          </div>`;
      },
      mount() {
        const host = $('#g-table');
        if (cfg.title === '能源管理情况') {
          $('[data-filter="kw"]').value = st.kw || '';
          $('[data-filter="year"]').value = st.filters.year || '';
        }
        UI.bindRangePickers(document.querySelector('.page'));
        UI.bindSelects(document.querySelector('.page'));
        const paint = async () => {
          await loadPage();
          if (!st.loading) refresh(host);
        };
        if (server) paint(); else { bind(host); syncBulk(); }
        if (cfg.supplierCollection) SupplierActivities.mount(document.querySelector('[data-supplier-activity]'), false);
        const readFilters = () => {
          if (cfg.linkedFilter && !st.linkedFuel && !st.deviceId) clearLinkedMonths(st);
          st.filters = {}; st.kw = '';
          document.querySelectorAll('[data-filter]').forEach(el => {
            const k = el.dataset.filter, v = (el.value || '').trim();
            if (!v || v === '全部') return;
            if (k === 'kw') st.kw = v; else st.filters[k] = v;
          });
          document.querySelectorAll('[data-rfilter]').forEach(f => {
            const box = f.querySelector('[data-rp]'); if (!box) return;
            const from = box.dataset.from || '', to = box.dataset.to || '';
            if (from || to) st.filters[f.dataset.rfilter] = { from, to };
          });
        };
        $('#g-search').onclick = async () => {
          if (cfg.title === '能源管理情况') {
            const year = document.querySelector('[data-filter="year"]');
            if (year.value.trim() && !/^[1-9]\d{3}$/.test(year.value.trim())) {
              year.focus();
              return toast('warn', '请输入四位填报年度，例如 2026');
            }
          }
          readFilters(); st.page = 1; st.sel.clear(); await paint(); if (!st.loadError && !st.loading && host.isConnected) toast('ok', '查询完成', totalCount() + ' 条'); };
        $('#g-reset').onclick = async () => {
          if (st.assetId) {
            location.hash = '#/carbon-asset/trade/list';
            return;
          }
          if (st.deviceId || st.linkedFuel) {
            location.hash = '#/carbon-facility/device-data/list';
            return;
          }
          if (cfg.linkedFilter) clearLinkedMonths(st);
          document.querySelectorAll('[data-filter]').forEach(el => { el.value = el.tagName === 'SELECT' ? '全部' : ''; });
          UI.resetSelects(document.querySelector('.page'));
          document.querySelectorAll('[data-rfilter] [data-rp]').forEach(box => { box.dataset.from = ''; box.dataset.to = ''; box.querySelector('input').value = ''; });
          st.filters = {}; st.kw = ''; cfg.filterValue = null; st.page = 1; st.sel.clear();
          await paint();
        };
        document.querySelectorAll('[data-filter]').forEach(el => el.onkeydown = e => { if (e.key === 'Enter') $('#g-search').click(); });
        const gnew = $('#g-new');
        if (gnew) gnew.onclick = () => openForm();
        const gc = $('#g-child');
        if (gc) gc.onclick = () => openForm();
        const exp = $('#g-export');
        if (exp) exp.onclick = async (e) => {
          await CarbonAPI.exportResource(cfg, {year: st.filters.year, keyword: st.kw});
        };
        const imp = $('#g-import');
        if (imp) imp.onclick = () => {
          modal({ title: '导入' + cfg.title.replace(/管理$/, '') + '数据', width: 540,
            body: `<div class="stack">
              <button class="btn" id="imp-tpl" style="justify-content:center">${icon('download', 16)} 下载 CSV 模板</button>
              ${UI.filePicker('imp-file', 'file', 'CSV 文件（UTF-8）', { accept: '.csv', required: false })}
              <div class="small muted">列顺序：${esc(IMPORT_HEADERS[IMPORT_RES[cfg.title]].replaceAll(',', '、'))}</div>
              <div class="hr" style="margin:8px 0"></div>
              <div class="small" style="font-weight:600">导入说明：</div>
              <ol class="small muted" style="padding-left:18px;margin:4px 0">
                <li>请先下载标准模板，按照模板格式填写数据</li>
                <li>只能上传一个 CSV 文件</li>
                <li>可更换或移除已选文件</li></ol>
            </div>`,
            foot: `<button class="btn" data-close>取消</button><button class="btn btn-primary" id="imp-run">开始导入</button>`,
            onMount(w, c) {
              const { field: file, message } = UI.bindFilePicker(w, w.querySelector('#imp-run'));
              w.querySelector('#imp-tpl').onclick = e => CsvImport.template(e.currentTarget, '/import/template?resource=' + IMPORT_RES[cfg.title]);
              w.querySelector('#imp-run').onclick = async (e) => {
                if (!file.files[0]) { toast('err', '请先上传 CSV 文件'); return; }
                const done = busy(e.currentTarget, '导入中');
                try {
                  const fd = new FormData();
                  fd.append('file', file.files[0]);
                  const res = IMPORT_RES[cfg.title];
                  const r = await CarbonAPI.request('POST',
                    res ? '/import?resource=' + res : '/device-readings/import', fd);
                  done(); c();
                  if (r.failed || r.warnings?.length) {
                    modal({ title: '导入结果', body: '<div data-csv-result></div>',
                      foot: '<button class="btn btn-primary" data-close>知道了</button>',
                      onMount: el => CsvImport.result(el.querySelector('[data-csv-result]'), r) });
                  } else toast('ok', '导入完成', '已成功 ' + r.success + ' 条');
                  await CarbonAPI.reloadQuiet();
                } catch (err) { done(); message(err.message || '导入失败，请核对模板后重试。', true); }
              };
            } });
        };
        const bulk = $('#g-bulk');
        if (bulk) bulk.onclick = async () => {
          const rows = st.rows.filter(r => st.sel.has(r.id));
          if (!rows.length) return;
          const ok = await confirm({ title: '批量删除', content: `将删除选中的 ${rows.length} 条记录，删除后不可恢复。`, okText: '删除', danger: true });
          if (!ok) return;
          const r = await CarbonAPI.deleteRows(cfg, rows);
          st.sel.clear();
          toast(r.fail ? 'warn' : 'ok', '批量删除完成', '成功 ' + r.ok + ' 条，失败 ' + r.fail + ' 条');
          await CarbonAPI.reloadQuiet();
        };
      }
    };
  }

  /* ================= 台账页面注册 ================= */
  const flatFacilities = () => {
    const out = [];
    const walk = (nodes, parent, level) => nodes.forEach(n => {
      const path = parent ? parent + " / " + n.name : n.name;
      if (n.children) {
        out.push({ id: n.id, dbId: n.dbId, name: n.name, code: n.id, path, parent: parent || '—', level, status: '正常', inactive: n.inactive, remark: n.remark || '' });
        walk(n.children, path, level + 1);
      }
    });
    walk(DB.facilities, '', 1);
    return out;
  };

  route('/carbon-product/product/list', listPage({
    title: '产品列表', group: '产值管理', desc: '产值与足迹引用产品档案。能效对标按同单位单耗从 1 级起依次比较，低于或等于该级阈值即达标。分级依据请核对备注，未登记时待核实。',
    rows: DB.products, nameKey: 'name', kwFields: ['name', 'code'], idPrefix: 'PD-',
    filters: [{ label: '产品名称', type: 'text', key: 'kw', ph: '输入产品名称' },
      { label: '产品类型', type: 'select', key: 'type', options: ['一般产品', '低碳产品', '零碳产品'] }],
    columns: [
      { k: 'name', t: '产品名称', type: 'main', sub: 'id' },
      { k: 'type', t: '产品类型' }, { k: 'model', t: '规格型号' },
      { k: 'cls', t: '产品分类' }, { k: 'unit', t: '单位' },
      { k: 'l1', t: '1级单耗上限', render: r => r.l1 == null ? '—' : num(r.l1, 2) + (r.unit ? ' tce/' + esc(r.unit) : '（单位待核实）') },
      { k: 'l2', t: '2级单耗上限', render: r => r.l2 == null ? '—' : num(r.l2, 2) + (r.unit ? ' tce/' + esc(r.unit) : '（单位待核实）') },
      { k: 'l3', t: '3级单耗上限', render: r => r.l3 == null ? '—' : num(r.l3, 2) + (r.unit ? ' tce/' + esc(r.unit) : '（单位待核实）') },
      { k: 'orgName', t: '企业', render: () => esc(DB.org.short) },
      { k: 'disabled', t: '使用状态', render: r => r.disabled ? '<span class="tag tag-muted dot">已禁用</span>' : '<span class="tag tag-ok dot">启用</span>' },
      { k: 'remark', t: '备注', render: r => r.remark ? esc(r.remark) : '<span class="muted">—</span>' }],
    fields: [
      { k: 'name', label: '产品名称', req: true },
      { k: 'model', label: '规格型号' },
      { k: 'type', label: '产品类型', type: 'select', req: true, def: '一般产品', options: ['一般产品', '低碳产品', '零碳产品'] },
      { k: 'cls', label: '产品分类', type: 'select', req: true, def: '工业产品', options: ['工业产品', '农业产品', '其他产品'] },
      { k: 'unit', label: '单位', type: 'select', req: true, empty: true, options: ['吨', '千吨', '万吨', '克', '千克', '个', '万个', '件', '万件', '箱'] },
      { k: 'l1', label: '1级单位产品能耗值', type: 'number', step: '0.01' },
      { k: 'l2', label: '2级单位产品能耗值', type: 'number', step: '0.01' },
      { k: 'l3', label: '3级单位产品能耗值', type: 'number', step: '0.01' },
      { k: 'remark', label: '备注', type: 'textarea' }],
    formWidth: 720,
  }));

  function intensityLink(r, label) {
    if (!(UI.state.pages || []).some(p => p === '*' || p === 'report.energy') || !/^\d{4}-\d{2}$/.test(r.period)) return '—';
    const product = r.id.startsWith('PV-');
    const link = '#/carbon-report/energy-utilization-report/query?from=' + r.period + '&to=' + r.period
      + (product ? '&productionId=' + r.dbId : '&intensityTab=output');
    return `<div class="toolbar"><button class="btn btn-sm" data-check-output="${esc(r.id)}">${product ? '归集进度' : '两账对照'}</button>
      <a href="${esc(link)}">${label}</a></div>`;
  }

  route('/carbon-output/production-value/list', listPage({
    title: '产品产值', group: '产值管理', desc: '按产品与月份登记产值、产量，服务强度指标',
    linkedFilter: 'period',
    rows: DB.prodValue, nameKey: 'product', kwFields: ['product', 'period'], idPrefix: 'PV-',
    filters: [{ label: '产品名称', type: 'text', key: 'kw', ph: '输入产品名称' }, { label: '日期', type: 'monthRange', key: 'period', field: 'period', ph: '开始月份 ~ 结束月份' }],
    columns: [
      { k: 'period', t: '日期', type: 'main', sub: 'id' }, { k: 'product', t: '产品名称' },
      { k: 'value', t: '产值', type: 'num', d: 4 }, { k: 'unit', t: '产值单位' },
      { k: 'type', t: '产值类型', render: () => '产品产值' },
      { k: 'intensity', t: '当月归集', render: r => intensityLink(r, '查看单耗') },
      { k: 'qty', t: '产量', type: 'num', d: 4 }, { k: 'qtyUnit', t: '产量单位' },
      { k: 'remark', t: '备注', render: r => r.remark ? esc(r.remark) : '<span class="muted">—</span>' },
      { k: 'orgName', t: '企业', render: () => esc(DB.org.short) }],
    fields: [
      { k: 'product', label: '产品', type: 'select', req: true, empty: true, options: () => (DB.products || []).map(p => p.name) },
      { section: '金额', k: 'value', label: '产值', type: 'number', req: true },
      { k: 'unit', label: '产值单位', def: CarbonAPI.outputValueUnit, alwaysRo: true },
      { section: '实物产量', k: 'qty', label: '产量', type: 'number', req: true },
      { k: 'qtyUnit', label: '产量单位', type: 'select', empty: true, options: ['吨', '千吨', '万吨', '克', '千克', '个', '万个', '件', '万件', '箱'] },
      { k: 'period', label: '月份', type: 'month', req: true },
      { k: 'remark', label: '备注', type: 'textarea' }],
  }));

  route('/carbon-output/total-value/list', listPage({
    title: '生产总值', group: '产值管理', desc: '全厂按月登记。强度计算优先采用产品产值汇总，生产总值用于补缺。点击月份对应的计算来源核对采用金额和记录。',
    linkedFilter: 'period',
    rows: DB.totalValue, nameKey: 'name', kwFields: ['name', 'period'], idPrefix: 'TV-',
    filters: [{ label: '日期', type: 'monthRange', key: 'period', field: 'period', ph: '开始月份 ~ 结束月份' }],
    columns: [
      { k: 'period', t: '日期', type: 'main', sub: 'id' }, { k: 'name', t: '生产总值名称' },
      { k: 'qty', t: '总产量', type: 'num', d: 4 }, { k: 'qtyUnit', t: '总产量单位' },
      { k: 'value', t: '总产值', type: 'num', d: 4 }, { k: 'unit', t: '总产值单位' },
      { k: 'type', t: '产值类型', render: () => '生产总值' },
      { k: 'intensity', t: '计算来源', render: r => intensityLink(r, '核对采用金额') },
      { k: 'remark', t: '备注', render: r => r.remark ? esc(r.remark) : '<span class="muted">—</span>' },
      { k: 'orgName', t: '企业', render: () => esc(DB.org.short) }],
    fields: [
      { k: 'period', label: '月份', type: 'month', req: true },
      { k: 'name', label: '生产总值名称' },
      { k: 'qty', label: '总产量', type: 'number', req: true },
      { k: 'qtyUnit', label: '总产量单位', type: 'select', req: true, empty: true, options: ['吨', '千吨', '万吨', '克', '千克', '个', '万个', '件', '万件', '箱'] },
      { k: 'value', label: '总产值', type: 'number', req: true },
      { k: 'unit', label: '总产值单位', def: CarbonAPI.outputValueUnit, alwaysRo: true },
      { k: 'remark', label: '备注', type: 'textarea' }],
  }));

  route('/carbon-asset/asset/list', listPage({
    title: '碳配额资产管理', group: '碳资产管理', assetLedger: true, desc: '本台账同时保留配额与信用资产。按原登记类别展示，疑似不一致的记录请核对原始凭证。',
    rows: DB.assets, nameKey: 'name', kwFields: ['name', 'type'], idPrefix: 'AS-', actions: ['edit', 'delete', 'disable'],
    filters: [{ label: '年度', type: 'select', key: 'year', options: (() => { const y = new Date().getFullYear(); return [String(y), String(y - 1)]; })() },
      { label: '资产类型', type: 'select', key: 'type', options: ['配额资产', '信用资产'] }],
    columns: [
      { k: 'name', t: '资产名称', type: 'main', sub: 'id' }, { k: 'qty', t: '资产数量', type: 'num', render: r => esc(UI.groupNumber(r.qty)) },
      { k: 'unit', t: '单位', render: r => esc(UI.carbonUnit(r.unit) || '—') }, { k: 'type', t: '资产类型', render: r => esc(r.type || '未登记') +
        ((!r.type || /绿证|绿电/.test(r.name) || (r.type === '配额资产' ? /CCER|信用/i.test(r.name) : /配额/.test(r.name)))
          ? ' <span class="tag tag-warn">类别待核对</span>' : '') },
      { k: 'remark', t: '备注', render: r => r.remark ? esc(r.remark) : '<span class="muted">—</span>' },
      { k: 'orgName', t: '企业', render: () => esc(DB.org.short) },
      { k: 'year', t: '年度' },
      { k: 'inactive', t: '禁用状态', render: r => r.inactive ? '<span class="tag tag-muted dot">已禁用</span>' : '<span class="tag tag-ok dot">启用</span>' }],
    fields: [
      { k: 'name', label: '资产名称', req: true },
      { k: 'qty', label: '资产数量', type: 'number', req: true },
      { k: 'unit', label: '单位', type: 'select', empty: true, options: r => [...new Set(['万元', 'tCO₂e', 'kgCO₂e', 'gCO₂e', 'CO₂e', '张', 'MW·h', r?.unit].filter(Boolean))] },
      { k: 'type', label: '资产类型', type: 'select', def: '配额资产', options: ['配额资产', '信用资产'] },
      { k: 'remark', label: '备注', type: 'textarea' },
      { k: 'year', label: '年度', type: 'number', ro: true }],
  }));

  route('/carbon-asset/ccer/list', listPage({
    title: '信用资产管理', group: '碳资产管理', desc: '资产状态来自资产台账，备案情况请核对登记凭证。资产停用后不能发起新交易，历史流水保留。',
    actions: ['view', 'edit', 'delete'], rows: DB.ccers, nameKey: 'name', kwFields: ['name', 'type'], idPrefix: 'CC-',
    filters: [{ label: '年度', type: 'select', key: 'year', options: (() => { const y = new Date().getFullYear(); return [String(y), String(y - 1)]; })() }],
    columns: [
      { k: 'name', t: '资产名称', type: 'main', sub: 'id' }, { k: 'qty', t: '资产数量', type: 'num', render: r => esc(UI.groupNumber(r.qty)) },
      { k: 'unit', t: '单位', render: r => esc(UI.carbonUnit(r.unit) || '—') }, { k: 'type', t: '资产类型' },
      { k: 'dbId', t: '共用编号', render: r => (UI.state.pages || []).some(p => p === '*' || p === 'trade.list')
        ? `<a class="btn btn-sm btn-ghost" href="#/carbon-asset/trade/list?assetId=${esc(r.dbId)}">AS-${esc(r.dbId)} · 查看交易</a>` : 'AS-' + esc(r.dbId) },
      { k: 'status', t: '资产状态', type: 'tag', map: { 已备案: 'tag-ok', 待核证: 'tag-warn', 待审定: 'tag-warn', 待申请: 'tag-muted' } },
      { k: 'remark', t: '备注', render: r => r.remark ? esc(r.remark) : '<span class="muted">—</span>' },
      { k: 'orgName', t: '企业', render: () => esc(DB.org.short) }, { k: 'year', t: '年度' }],
    fields: [
      { k: 'name', label: '资产名称', req: true },
      { k: 'qty', label: '资产数量', type: 'number', req: true },
      { k: 'unit', label: '单位', type: 'select', req: true, empty: true, options: ['万元', 'tCO₂e', 'kgCO₂e', 'gCO₂e', 'CO₂e', '张', 'MW·h'] },
      { k: 'type', label: '资产类型', type: 'select', req: true, def: '光热发电', options: ['光热发电', '海上风力发电', '公路隧道照明', '红树林营造', '煤矿瓦斯利用', '造林碳汇', '中深层地热能井下换热供暖', '可再生能源电解水制氢', '公共建筑', '海上油田伴生气回收利用'] },
      { k: 'status', label: '资产状态', type: 'select', req: true, def: '待申请', options: ['待申请', '待审定', '已签发', '已交易'] },
      { k: 'remark', label: '备注', type: 'textarea' },
      { k: 'year', label: '年度', type: 'number', ro: true }],
  }));

  route('/carbon-asset/trade/list', listPage({
    title: '交易管理', group: '碳资产管理', desc: '购入增加库存，售出扣减库存。更正需先删除原交易冲销库存，再登记正确流水。',
    rows: DB.trades, nameKey: 'asset', kwFields: ['asset', 'party'], idPrefix: 'TR-',
    actions: ['view', 'delete'],
    filters: [{ label: '成交日期', type: 'dateRange', key: 'date', field: 'date', ph: '开始日期 ~ 结束日期' },
      { label: '资产类型', type: 'select', key: 'assetType', options: ['配额资产', '信用资产'] },
      { label: '交易方向', type: 'select', key: 'type', options: ['购入', '售出'] }],
    columns: [
      { k: 'asset', t: '资产名称', type: 'main', sub: 'id' }, { k: 'assetId', t: '共用编号', render: r => r.assetId ? 'AS-' + esc(r.assetId) : '未关联' }, { k: 'qty', t: '交易数量', type: 'num', d: 4 },
      { k: 'price', t: '单价（元）', type: 'num', d: 4 }, { k: 'amount', t: '交易金额(元)', type: 'num', d: 4 },
      { k: 'type', t: '交易类型', type: 'tag', map: { 购入: 'tag-info', 售出: 'tag-warn', 买入: 'tag-info', 卖出: 'tag-warn' } },
      { k: 'party', t: '购买／出售方' }, { k: 'use', t: '用途' }, { k: 'date', t: '交易日期' }],
    fields: [
      { k: 'asset', label: '资产名称', type: 'select', req: true, empty: true,
        options: () => (DB.assets || []).filter(a => !a.inactive).map(a => ({ value: a.dbId, label: a.name })) },
      { k: 'qty', label: '交易数量（tCO₂e）', type: 'number', req: true },
      { k: 'price', label: '交易单价(元)', type: 'number', req: true },
      { k: 'amount', label: '交易金额(元)', type: 'number', ph: '数量×单价', ro: true },
      { k: 'assetType', label: '资产类型', type: 'select', req: true, def: '信用资产', options: ['配额资产', '信用资产'] },
      { k: 'type', label: '交易类型', type: 'select', def: '购入', options: ['购入', '售出'] },
      { k: 'party', label: '购买／出售方' },
      { k: 'use', label: '用途', ph: '选填' },
      { k: 'date', label: '成交日期', type: 'date', req: true, def: localDate() }],
    bindFields(form) {
      const note = document.createElement('p');
      note.className = 'page-desc';
      note.style.gridColumn = '1/-1';
      note.setAttribute('role', 'status');
      form.append(note);
      const preview = () => {
        const d = Object.fromEntries(new FormData(form));
        const asset = DB.assets.find(a => String(a.dbId) === d.asset);
        note.textContent = asset ? `本次${d.type} ${asset.name} · ${d.qty || '待填'} ${asset.unit || ''} × ${d.price || '待填'} 元。保存后${d.type === '售出' ? '扣减' : '增加'}库存，金额以保存结果为准。` : '选择资产后可核对库存变化。';
      };
      form.addEventListener('input', preview);
      form.addEventListener('change', preview);
      preview();
    },
    validate(d) {
      if (d.qty && d.price && Number(d.qty) * Number(d.price) <= 0) return { k: 'qty', m: '交易数量×单价需大于 0' };
      return null;
    },
  }));

  route('/carbon-verify/evidence/list', listPage({
    title: '原始凭证管理', group: '碳核查支撑', desc: '核算留痕的原始凭证归档，支持下载核对',
    rows: DB.evidences, nameKey: 'name', kwFields: ['name', 'code'], idPrefix: 'EV-',
    import: false, export: false, actions: ['view', 'edit', 'delete', 'download'],
    filters: [{ label: '凭证名称', type: 'text', key: 'kw', ph: '输入凭证名称' },
      { label: '有效期限', type: 'select', key: 'expiry', options: ['已过期', '未过期或无结束日期'] }],
    columns: [
      { k: 'name', t: '凭证名称', type: 'main' }, { k: 'code', t: '凭证编码' }, { k: 'files', t: '附件数', render: r => String(r.fileIds.length) }, { k: 'desc', t: '凭证描述' },
      { k: 'valid', t: '有效期限' },
      { k: 'remark', t: '备注', render: r => r.remark ? esc(r.remark) : '<span class="muted">—</span>' },
      { k: 'orgName', t: '企业', render: () => esc(DB.org.short) }],
    fields: [
      { k: 'name', label: '凭证名称', req: true }, { k: 'code', label: '凭证编码' },
      { k: 'desc', label: '凭证描述' },
      { k: 'valid', label: '有效期限', type: 'dateRange' },
      { k: 'remark', label: '备注' },
      { k: 'files', label: '上传文件', type: 'files', hint: '上传文件大小 5MB 以内' }],
  }));

  route('/carbon-verify/report/list', listPage({
    title: '第三方报告管理', group: '碳核查支撑', desc: '第三方出具。有效期限与报告期分别核对，替换前请先下载留存原件。',
    rows: DB.thirdReports, nameKey: 'name', kwFields: ['name', 'desc'], idPrefix: 'TP-',
    import: false, export: false, actions: ['view', 'edit', 'delete', 'download'],
    filters: [{ label: '报告名称', type: 'text', key: 'kw', ph: '输入报告名称' }],
    columns: [
      { k: 'name', t: '报告名称', type: 'main', sub: 'id' }, { k: 'desc', t: '报告描述' },
      { k: 'file', t: '报告文件', render: r => !r.fileId ? '未登记' : `<span class="tag tag-info">PDF</span> ${esc(r.file.name || "已上传")}` },
      { k: 'valid', t: '有效期限' },
      { k: 'remark', t: '备注', render: r => r.remark ? esc(r.remark) : '<span class="muted">—</span>' },
      { k: 'orgName', t: '企业', render: () => esc(DB.org.short) }],
    fields: [
      { k: 'name', label: '报告名称', req: true }, { k: 'desc', label: '报告描述', type: 'textarea' },
      { k: 'file', label: '报告文件', type: 'file', accept: '.pdf,application/pdf', req: true, hint: '支持 PDF，≤10MB，仅限一个' },
      { k: 'valid', label: '有效期限', ph: '开始日期 ~ 结束日期', ro: true },
      { k: 'remark', label: '备注', type: 'textarea' }],
  }));

  route('/carbon-facility/facility/list', listPage({
    title: '设施管理', group: '设备设施', desc: '点击添加车间或下级设施前，请核对所属路径。变更归属前请检查设备及预算分解。',
    rows: flatFacilities, nameKey: 'name', kwFields: ['name', 'code'], idPrefix: 'FA-', sortKey: 'id',
    bulk: false, actions: ['edit', 'delete', 'disable', 'addChild'], childText: '添加下级', formTitle: '添加设施', editTitle: '编辑设施',
    filters: [{ label: '设施名称', type: 'text', key: 'kw', ph: '输入设施名称' }],
    columns: [
      { k: 'name', t: '设施名称', type: 'main', sub: 'code' }, { k: 'code', t: '设施编码' },
      { k: 'devices', t: '直属设备数', render: r => (UI.state.pages || []).some(p => p === '*' || p === 'device.list')
        ? String(DB.devices.filter(d => d.facilityId === r.dbId).length) : '—' },
      { k: 'parent', t: '所属路径', render: r => esc(flatFacilities().find(f => f.dbId === r.dbId)?.path || [r.parentName, r.name].filter(Boolean).join(' / ')) },
      { k: 'remark', t: '备注', render: r => r.remark ? esc(r.remark) : '<span class="muted">—</span>' },
      { k: 'orgName', t: '企业', render: () => esc(DB.org.short) },
      { k: 'inactive', t: '状态', render: r => r.inactive ? '<span class="tag tag-muted dot">已禁用</span>' : '<span class="tag tag-ok dot">正常</span>' }],
    fields: [
      { k: 'parentId', label: '上级设施', type: 'select', def: '0', options: (rec) => [
        { value: '0', label: '—' },
        ...flatFacilities().filter(f => !f.inactive || f.dbId === rec?.parentId)
          .map(f => ({ value: f.dbId, label: f.path + ' · ' + f.code + (f.inactive ? '（已禁用）' : '') }))
      ] },
      { k: 'name', label: '设施名称', req: true },
      { k: 'code', label: '设施编码', req: true },
      { k: 'sort', label: '排序', type: 'number', def: 1 },
      { k: 'remark', label: '备注' }],
  }));

  function readingFields(form, rec) {
    const device = form.elements.deviceId, unit = form.elements.unit;
    const hint = document.createElement('div');
    hint.className = 'small muted';
    hint.setAttribute('aria-live', 'polite');
    form.querySelector('[data-f="rate"]').append(hint);
    const sync = () => {
      const selected = DB.devices.find(d => String(d.dbId) === device.value);
      const related = { MWh:['kWh','W·h'], '万Nm3':['Nm3'], '吨':['L','kg','t'], GJ:[] };
      const units = new Set([selected?.unit, selected?.activityUnit, rec?.unit, ...(related[selected?.activityUnit] || []),
        'kWh', 'MWh', 'Nm3', '万Nm3', 'GJ', 'L', '吨', 'mm', 'cm', 'm', 'g', 'kg', 't', 'Pa', 'KPa', 'MPa', 'W·h'].filter(Boolean));
      unit.replaceChildren(new Option('请选择', ''), ...Array.from(units, u => new Option(u, u)));
      unit.value = rec ? rec.unit || '' : selected?.unit || '';
      if (!rec) form.elements.rate.value = selected?.activityUnit && selected.unit !== selected.activityUnit ? '' : '1';
      hint.textContent = (selected?.activityUnit ? '换算目标为 ' + selected.activityUnit + '。' : '') +
        (rec && rec.unit !== selected?.unit ? '保留原单位，请核对换算率。' : '请按实际单位核对换算率。');
      if (unit.dataset.enhanced) {
        unit.nextElementSibling?.matches('[data-fsel]') && unit.nextElementSibling.remove();
        delete unit.dataset.enhanced;
        UI.enhanceForm(unit.closest('.field'));
      }
    };
    unit.addEventListener('change', () => {
      const selected = DB.devices.find(d => String(d.dbId) === device.value);
      if (rec && unit.value === rec.unit) form.elements.rate.value = rec.rate;
      else form.elements.rate.value = unit.value && unit.value === selected?.activityUnit ? '1' : '';
      hint.textContent = '请核对 ' + (unit.value || '原单位') + ' 到 ' + (selected?.activityUnit || '因子单位') + ' 的换算率。';
    });
    device.addEventListener('change', sync);
    sync();
  }

  route('/carbon-facility/device-data/list', listPage({
    title: '设备数据', group: '设备设施', desc: '采集与补录的设备读数，单位换算率需人工确认',
    linkedFilter: 'date', bindFields: readingFields,
    rows: DB.deviceData, nameKey: 'device', kwFields: ['device', 'id'], idPrefix: 'DD-',
    filters: [{ label: '设备', type: 'text', key: 'kw', ph: '输入设备名称' },
      { label: '日期', type: 'dateRange', key: 'date', field: 'date', ph: '开始日期 ~ 结束日期' },
      { label: '状态', type: 'select', key: 'status', options: ['正常', '异常', '未知'] }],
    columns: [
      { k: 'device', t: '设备', type: 'main', sub: 'id' }, { k: 'date', t: '日期', render: r => esc(timeStr(r.date) || '—') },
      { k: 'qty', t: '数值', render: r => esc(r.qty ?? '—') }, { k: 'unit', t: '单位' },
      { k: 'rate', t: '换算率', render: r => esc(r.rate ?? '—') },
      { k: 'source', t: '来源', type: 'tag', map: { 自动采集: 'tag-info', 手工补录: 'tag-warn' } },
      { k: 'status', t: '状态', type: 'tag', map: { 正常: 'tag-ok', 异常: 'tag-danger' } },
      { k: 'remark', t: '备注', render: r => r.remark ? esc(r.remark) : '<span class="muted">—</span>' }],
    fields: [
      { k: 'deviceId', label: '设备', type: 'select', req: true, ro: true, empty: true, emptyLabel: '请选择设备',
        options: rec => rec ? [{ value: rec.deviceId, label: rec.device + ' · ' + rec.deviceCode }]
          : DB.devices.map(d => ({ value: d.dbId, label: d.name + ' · ' + d.code })) },
      { k: 'date', label: '日期', type: 'datetime-local', req: true, step: 1, def: localDate() + 'T08:00' },
      { k: 'qty', label: '数值', type: 'number', req: true },
      { k: 'unit', label: '单位', type: 'select', req: true, options: [] },
      { k: 'rate', label: '换算率', type: 'number', req: true, def: 1 },
      { k: 'source', label: '来源', type: 'select', options: rec => [...new Set(['自动采集', '手工补录', rec?.source].filter(Boolean))] },
      { k: 'status', label: '状态', type: 'select', options: rec => [...new Set(['正常', '异常', '未知', rec?.status].filter(Boolean))] },
      { k: 'remark', label: '备注', type: 'textarea' }],
    validate(d) {
      if (!CarbonAPI.readingTime(d.date)) return { k: 'date', m: '请选择有效的数据时间' };
      return null;
    },
  }));

  route('/common-warning/event/list', listPage({
    title: '事件预警', group: '预警管理', desc: '预警事件类型 · 内置事件由系统维护，不能删除。',
    rows: DB.warningEvents, nameKey: 'name', kwFields: ['name', 'code'], idPrefix: 'WE-',
    import: false, export: false, actions: ['edit', 'delete', 'toggle'],
    filters: [{ label: '事件类型', type: 'select', key: 'type', options: ['系统', '碳排放', '能耗'] },
      { label: '事件名称', type: 'text', key: 'kw', ph: '输入事件名称' }],
    columns: [
      { k: 'name', t: '事件名称', type: 'main' },
      { k: 'type', t: '事件类型', type: 'tag', map: { 系统: 'tag-info', 碳排放: 'tag-warn', 能耗: 'tag-muted' } },
      { k: 'remark', t: '备注', render: r => r.remark ? esc(r.remark) : '<span class="muted">—</span>' },
      { k: 'builtin', t: '内置', render: r => r.builtin ? '<span class="tag tag-info">内置</span>' : '<span class="tag tag-muted">自定义</span>' },
      { k: 'enabled', t: '状态', type: 'bool' }],
    fields: [
      { k: 'name', label: '事件名称', req: true },
      { k: 'type', label: '事件类型', type: 'select', req: true, options: ['系统', '碳排放', '能耗'] },
      { k: 'remark', label: '备注', type: 'textarea' }],
  }));

  const defaultSavingUnit = 'tce/年';
  route('/carbon-economize/renovation-project/list', listPage({
    title: '节能改造项目', group: '节能管理', desc: '项目年度与计量周期可能不同。登记节能量仅供追溯，未提供计量依据时不能作为复核实绩。',
    rows: DB.retrofits, nameKey: 'name', kwFields: ['name'], idPrefix: 'RP-',
    filters: [{ label: '年度', type: 'select', key: 'year', options: (() => { const y = new Date().getFullYear(); return [String(y), String(y - 1)]; })() },
      { label: '项目名称', type: 'text', key: 'kw', ph: '输入项目名称' }],
    columns: [
      { k: 'year', t: '年度' }, { k: 'name', t: '项目名称', type: 'main', sub: 'id' },
      { k: 'invest', t: '投资金额', type: 'num', d: 0 }, { k: 'investUnit', t: '投资金额单位', render: r => r.investUnit || '万元' },
      { k: 'saving', t: '登记节能量', type: 'num', d: 4 }, { k: 'savingUnit', t: '节能量单位', render: r => esc(r.savingUnit || defaultSavingUnit) },
      { k: 'contract', t: '合同模式', type: 'tag', map: { 是: 'tag-info', 否: 'tag-muted' } },
      { k: 'done', t: '项目进度', type: 'tag', map: { 是: 'tag-ok', 否: 'tag-warn', 已完成: 'tag-ok', 进行中: 'tag-warn' } },
      { k: 'orgName', t: '企业', render: () => esc(DB.org.short) },
      { k: 'remark', t: '备注', render: r => r.remark ? esc(r.remark) : '<span class="muted">—</span>' }],
    fields: [
      { k: 'year', label: '年度', type: 'number', req: true, ro: true },
      { k: 'name', label: '项目名称', req: true },
      { k: 'invest', label: '投资金额', type: 'number' },
      { k: 'investUnit', label: '投资金额单位', type: 'select', options: ['万元', '十万元', '百万元', '千万元', '亿元', '千元', '百元', '元'] },
      { k: 'saving', label: '节能量', type: 'number' },
      { k: 'savingUnit', label: '节能量单位', type: 'select', def: defaultSavingUnit, options: (rec) => {
        const unit = rec?.savingUnit;
        return unit && unit !== defaultSavingUnit
          ? [defaultSavingUnit, { value: unit, label: unit + '（历史单位）' }]
          : [defaultSavingUnit];
      } },
      { k: 'contract', label: '是否合同能源管理模式', type: 'select', def: '否', options: ['是', '否'] },
      { k: 'done', label: '项目是否已完成', type: 'select', def: '否', options: ['是', '否'] },
      { k: 'remark', label: '备注', type: 'textarea' }],
    formWidth: 760,
  }));

  route('/carbon-economize/management-situation/list', listPage({
    title: '能源管理情况', group: '节能管理', desc: '年度按填报日期划分。查看人员分工、制度备案和联系方式，请打开详情。导出沿用已查询的筛选条件。',
    emptyText: '未查到登记记录', emptyHint: '请核对填报年度和机构名称，或重置筛选条件。',
    rows: DB.energyMgmt, nameKey: 'org', kwFields: ['org', 'duty'], idPrefix: 'EM-',
    import: false, actions: ['view', 'edit', 'delete'],
    filters: [{ label: '填报年度', type: 'text', key: 'year', ph: '四位年份，留空查全部' },
      { label: '机构或管理负责人', type: 'text', key: 'kw', ph: '输入机构名称或负责人' }],
    columns: [
      { k: 'org', t: '能源管理机构', type: 'main', sub: 'id' },
      { k: 'duty', t: '能源管理负责人' }, { k: 'at', t: '填报日期' },
      { k: 'registration', t: '填报状态', render: () => '<span class="tag tag-ok">已登记</span>' },
      { k: 'charge', t: '填报负责人' }, { k: 'filler', t: '实际填报人' }],
    detailGroups: [
      ['机构与人员分工', ['org', 'at', 'duty', 'post', 'team']],
      ['制度与备案', ['record', 'system', 'instName', 'stat', 'promo', 'training', 'subsidy', 'report']],
      ['填报与联系方式', ['charge', 'filler', 'contact', 'remark']]
    ],
    fields: [
      { k: 'at', label: '填报日期', req: true, ph: 'YYYY-MM-DD' },
      { k: 'org', label: '能源管理机构名称或所在部门', req: true },
      { k: 'team', label: '机构管理人员名单及分工' },
      { k: 'post', label: '能源管理岗位' },
      { k: 'duty', label: '能源管理负责人', req: true },
      { k: 'record', label: '报管理节能工作部门备案情况' },
      { k: 'system', label: '能源管理体系建立情况' },
      { k: 'instName', label: '节能管理制度名称' },
      { k: 'stat', label: '能源统计、能源计量管理情况' },
      { k: 'promo', label: '节能宣传情况' },
      { k: 'training', label: '节能教育及培训情况' },
      { k: 'subsidy', label: '是否有无偿提供能源使用或发放能源补贴', type: 'select', options: ['是', '否'] },
      { k: 'report', label: '是否按要求报送上年度《能源利用状况报告》', type: 'select', options: ['是', '否'] },
      { k: 'charge', label: '填报负责人' },
      { k: 'filler', label: '实际填报人' },
      { k: 'contact', label: '电话' },
      { k: 'remark', label: '备注' }],
    formWidth: 760,
  }));

  route('/carbon-footprint/supplier-footprint/list', listPage({
    title: '供应链碳管理', group: '碳足迹管理', desc: '供应商维度建档，记录产品碳足迹与核算范围',
    supplierCollection: true,
    rows: DB.suppliers, nameKey: 'name', kwFields: ['name', 'product'], idPrefix: 'SP-',
    tree: true, bulk: false, actions: ['edit', 'delete', 'addChild'], childText: '添加下级',
    filters: [{ label: '供应商名称', type: 'text', key: 'kw', ph: '输入供应商名称' },
      { label: '产品名称', type: 'text', key: 'product', ph: '输入产品名称' }],
    columns: [
      { k: 'name', t: '供应商名称', type: 'main', sub: 'id' }, { k: 'product', t: '产品名称' },
      { k: 'unit', t: '产品单位' },
      { k: 'footprint', t: '碳足迹值', type: 'num', d: 2 },
      { k: 'fpUnit', t: '碳足迹单位', render: r => esc(UI.carbonUnit(r.fpUnit) || '—') },
      { k: 'date', t: '碳足迹日期' },
      { k: 'target', t: '核算范围' },
      { k: 'orgName', t: '企业', render: () => esc(DB.org.short) },
      { k: 'level', t: '层级', render: r => `<span class="tag ${r.level === '一级' ? 'tag-info' : 'tag-muted'}">${esc(r.level || '一级')}</span>` },
      { k: 'remark', t: '备注', render: r => r.remark ? esc(r.remark) : '<span class="muted">—</span>' }],
    fields: [
      { k: 'parentId', label: '上级供应商', type: 'select', empty: true, emptyLabel: '无（一级供应商）',
        options: (rec) => {
          const all = DB.suppliers || [];
          if (!rec) return all.map(s => ({ label: s.name, value: s.dbId }));
          const banned = new Set([rec.dbId]);
          let changed = true;
          while (changed) {
            changed = false;
            all.forEach(s => { if (s.parentId != null && banned.has(s.parentId) && !banned.has(s.dbId)) { banned.add(s.dbId); changed = true; } });
          }
          return all.filter(s => !banned.has(s.dbId)).map(s => ({ label: s.name, value: s.dbId }));
        } },
      { k: 'name', label: '供应商名称', req: true },
      { k: 'product', label: '产品名称', type: 'select', req: true, empty: true, emptyLabel: '请选择产品',
        options: (rec) => {
          const list = (DB.products || []).map(p => ({ label: p.name, value: p.name }));
          // 历史记录的 product 可能不在产品列表里，保留原值，避免编辑时被下拉默认项覆盖
          const cur = rec && rec.product;
          if (cur && !list.some(o => o.value === cur)) {
            list.unshift({ label: cur + '（原值，已不在产品列表）', value: cur });
          }
          return list;
        },
        // 选中产品后把该产品在产品列表里登记的单位带过来
        onChange: (name, form, setE) => {
          const p = (DB.products || []).find(x => x.name === name);
          const u = form.querySelector('input[name="unit"]');
          if (u) u.value = p ? (p.unit || '') : '';
          setE('unit', '');
        } },
      { k: 'unit', label: '产品单位', alwaysRo: true, ph: '选择产品后自动带入' },
      { k: 'footprint', label: '碳足迹值', type: 'number', req: true, step: '0.01' },
      { k: 'fpUnit', label: '碳足迹单位', type: 'select', req: true, empty: true, options: ['tCO2e/t', 'kgCO2e/kg', 'gCO2e/g', 'tCO2e/万Nm³', 'tCO2e/Nm³', 'tCO2e/万个', 'kgCO2e/个', 'tCO2e/万件', 'kgCO2e/件', 'tCO2e/万m'] },
      { k: 'date', label: '碳足迹日期', type: 'date', req: true, def: localDate() },
      { k: 'target', label: '核算范围', type: 'select', def: '范围三', options: ['范围一', '范围二', '范围三'] },
      { k: 'sort', label: '排序', type: 'number', def: 1 },
      { k: 'remark', label: '备注', type: 'textarea' }],
  }));

  /* ================= 分析工厂 ================= */
  const PALETTE = ['#0f7a5a', '#f59e0b', '#64748b', '#94a3b8', '#cbd5e1'];

  const fmtV = (v, d = 2) => typeof v === 'number'
    ? v.toLocaleString('zh-CN', { minimumFractionDigits: d, maximumFractionDigits: d })
    : (v ?? '');

  function chartShell(title, sub, body, full) {
    return `<section class="card"${full ? ' style="grid-column:1/-1"' : ''}>
      <div class="card-head"><h2 class="card-title">${esc(title || '')}</h2>${sub ? `<span class="card-sub">${esc(sub)}</span>` : ''}</div>
      <div class="card-body"${full ? ' style="max-width:860px;margin:0 auto"' : ''}>${body}</div></section>`;
  }

  function legend(items) {
    return `<div class="row small" style="gap:16px;margin-bottom:8px;flex-wrap:wrap">${items.map(s =>
      `<span><i style="display:inline-block;width:12px;height:3px;border-radius:2px;background:${s.color};margin-right:6px;vertical-align:middle"></i>${esc(s.name)}</span>`).join('')}</div>`;
  }

  /* 横向条形图：右侧带数值标签 */
  function hBar(rows, unit = '') {
    const w = 680, rowH = 46, pad = { l: 112, r: 112, t: 6, b: 22 };
    const h = pad.t + pad.b + rows.length * rowH;
    const max = Math.max(...rows.map(r => Math.abs(r.value))) || 1;
    const bars = rows.map((r, i) => {
      const y = pad.t + i * rowH + 10;
      const bw = Math.max(2, (Math.abs(r.value) / max) * (w - pad.l - pad.r));
      return `<g><text x="${pad.l - 10}" y="${y + 14}" text-anchor="end" font-size="11" fill="#64748b">${esc(r.name)}</text>
        <rect x="${pad.l}" y="${y}" width="${w - pad.l - pad.r}" height="18" rx="4" fill="#f1f5f9"/>
        <rect x="${pad.l}" y="${y}" width="${bw}" height="18" rx="4" fill="${r.color || PALETTE[0]}"/>
        <text x="${pad.l + bw + 8}" y="${y + 13}" font-size="11" font-weight="600" fill="#0f172a">${fmtV(r.value, r.d ?? 2)} ${esc(r.unit || unit)}</text></g>`;
    }).join('');
    return `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="横向条形图">${bars}</svg>`;
  }

  /* 折线图：单/双轴、多序列 */
  function lineChart(labels, series, opts = {}) {
    const w = 700, h = opts.height || 210, pad = { l: 48, r: 48, t: 12, b: 26 };
    const left = series.filter(s => s.axis !== 'right');
    const right = series.filter(s => s.axis === 'right');
    const maxOf = arr => Math.max(...arr.flatMap(s => s.values.map(v => Math.abs(v))), 1) * 1.15;
    const maxL = maxOf(left.length ? left : series), maxR = right.length ? maxOf(right) : 1;
    const x = i => pad.l + (i * (w - pad.l - pad.r)) / Math.max(1, labels.length - 1);
    const yL = v => pad.t + (h - pad.t - pad.b) * (1 - v / maxL);
    const yR = v => pad.t + (h - pad.t - pad.b) * (1 - v / maxR);
    const grid = [0, 1, 2, 3].map(k => {
      const yy = pad.t + ((h - pad.t - pad.b) * k) / 3;
      const tv = maxL * (1 - k / 3);
      const lbl = tv >= 10000 ? (tv / 1000).toFixed(0) + 'k' : tv >= 100 ? tv.toFixed(0) : fmtV(tv, opts.axisD ?? 1);
      return `<line x1="${pad.l}" y1="${yy}" x2="${w - pad.r}" y2="${yy}" stroke="#eef2f6"/>
        <text x="${pad.l - 8}" y="${yy + 4}" text-anchor="end" font-size="10" fill="#94a3b8">${lbl}</text>`;
    }).join('');
    const paths = series.map(s => {
      const y = s.axis === 'right' ? yR : yL;
      const d = UI.linePath(s.values, x, y);
      const dots = s.values.map((v, i) => v == null ? '' : `<circle cx="${x(i)}" cy="${y(v)}" r="2.6" fill="${s.color}"/>`).join('');
      return `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2"/>${dots}`;
    }).join('');
    const xLabels = labels.map((l, i) => `<text x="${x(i)}" y="${h - 8}" text-anchor="middle" font-size="10" fill="#94a3b8">${esc(l)}</text>`).join('');
    return `${legend(series)}<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="折线图">${grid}${paths}${xLabels}</svg>`;
  }

  /* 雷达图 */
  function radar(axes, series) {
    const w = 380, h = 220, cx = w / 2, cy = h / 2 + 6, R = 72;
    const n = axes.length;
    const pt = (i, k) => {
      const a = (-Math.PI / 2) + (i * 2 * Math.PI) / n;
      return [cx + Math.cos(a) * R * k, cy + Math.sin(a) * R * k];
    };
    const rings = [0.25, 0.5, 0.75, 1].map(k =>
      `<polygon points="${axes.map((_, i) => pt(i, k).join(',')).join(' ')}" fill="none" stroke="#eef2f6"/>`).join('');
    const spokes = axes.map((_, i) => `<line x1="${cx}" y1="${cy}" x2="${pt(i, 1)[0]}" y2="${pt(i, 1)[1]}" stroke="#eef2f6"/>`).join('');
    const dots = axes.map((a, i) => {
      const p = pt(i, 1.16);
      return `<text x="${p[0]}" y="${p[1] + 3}" text-anchor="middle" font-size="10" fill="#64748b">${esc(a)}</text>`;
    }).join('');
    const polys = series.map(s => {
      const max = Math.max(...s.values, 1);
      const pts = s.values.map((v, i) => pt(i, Math.max(0.06, v / max)).join(',')).join(' ');
      return `<polygon points="${pts}" fill="${s.color}22" stroke="${s.color}" stroke-width="1.8"/>`;
    }).join('');
    return `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="雷达图">${rings}${spokes}${polys}${dots}</svg>`;
  }

  /* 桑基图：三层流向（总能耗 → 类别 → 品种） */
  function sankey(layers, links) {
    const w = 1040, h = 470, gap = 2, nodeW = 9;
    const xOf = i => [64, 430, 860][i] || 64;
    const pos = {};
    layers.forEach((layer, li) => {
      const total = layer.reduce((s, n) => s + Math.abs(n.value), 0) || 1;
      const usable = h - 56 - gap * (layer.length - 1);
      let y = 30;
      const even = li === 0 ? usable : Math.min(48, Math.max(22, (usable - gap * (layer.length - 1)) / layer.length));
      layer.forEach(n => {
        const hh = li === 0 ? usable : even;
        pos[n.id] = { x: xOf(li), y, h: hh, li, ...n };
        y += hh + gap;
      });
    });
    const total = layers[0].reduce((s, n) => s + Math.abs(n.value), 0) || 1;
    const outSum = {}, inSum = {};
    links.forEach(l => {
      const lv = l.value != null ? l.value : ((pos[l.to] || {}).value || 0);
      outSum[l.from] = (outSum[l.from] || 0) + lv;
      inSum[l.to] = (inSum[l.to] || 0) + lv;
    });
    const metas = links.map(l => {
      const a = pos[l.from], b = pos[l.to];
      if (!a || !b) return null;
      const lv = l.value != null ? l.value : (b.value || 0);
      const aH = a.h * (lv / (outSum[l.from] || lv));
      const bH = b.h * (lv / (inSum[l.to] || lv));
      return { l, a, b, lv, thick: Math.max(2, Math.min(aH, bH) - 1) };
    }).filter(Boolean);
    const fromTotal = {}, toTotal = {};
    metas.forEach(m => { fromTotal[m.l.from] = (fromTotal[m.l.from] || 0) + m.thick + 1; toTotal[m.l.to] = (toTotal[m.l.to] || 0) + m.thick + 1; });
    const outCur = {}, inCur = {};
    const ribbons = metas.map((m, i) => {
      const { l, a, b, lv, thick } = m;
      const aStart = a.y + Math.max(0, (a.h - fromTotal[l.from]) / 2);
      const bStart = b.y + Math.max(0, (b.h - toTotal[l.to]) / 2);
      const ay = aStart + (outCur[l.from] || 0) + thick / 2;
      const by = bStart + (inCur[l.to] || 0) + thick / 2;
      outCur[l.from] = (outCur[l.from] || 0) + thick + 1;
      inCur[l.to] = (inCur[l.to] || 0) + thick + 1;
      const x1 = a.x + nodeW, x2 = b.x, cx = (x1 + x2) / 2;
      return `<path class="sk-link" data-i="${i}" data-from="${esc(a.name)}" data-to="${esc(b.name)}" data-v="${lv}"
        d="M${x1},${ay} C${cx},${ay} ${cx},${by} ${x2},${by}" fill="none" stroke="${b.color || '#0f7a5a'}"
        stroke-opacity=".26" stroke-width="${thick}" stroke-linecap="round"><title>${esc(a.name)} → ${esc(b.name)}：${fmtV(lv, 2)} tce</title></path>`;
    }).join('');
    const nodes = Object.values(pos).map(n => {
      let tx = n.x + nodeW + 8, ty = n.y + n.h / 2 + 4, anchor = 'start';
      if (n.li === 0) { tx = n.x - 8; anchor = 'end'; }
      else if (n.li === 1) { tx = n.x; ty = n.y - 6; }
      const txt = `${n.name}${n.value !== undefined ? '：' + fmtV(n.value, 2) + ' tce' : ''}`;
      const chip = n.li === 1 ? `<rect x="${tx - 3}" y="${ty - 13}" width="${Math.min(240, txt.length * 7.4 + 10)}" height="17" rx="4" fill="#fff" fill-opacity=".82"/>` : '';
      return `<g class="sk-node" data-name="${esc(n.name)}" data-v="${n.value ?? ''}">
        <rect x="${n.x}" y="${n.y}" width="${nodeW}" height="${n.h}" rx="3" fill="${n.color || '#0f7a5a'}"/>
        ${chip}<text x="${tx}" y="${ty}" text-anchor="${anchor}" font-size="10.5" fill="#334155" stroke="#fff" stroke-width="3" paint-order="stroke">${esc(txt)}</text></g>`;
    }).join('');
    return `<div class="sankey-wrap"><svg class="chart" viewBox="0 0 ${w} ${h}" data-total="${total}" style="max-width:980px;display:block;margin:0 auto" role="img" aria-label="能流分析桑基图">
      ${ribbons}${nodes}</svg></div>`;
  }

  function bindSankey(scope) {
    const svg = scope.querySelector('.sankey-wrap svg');
    if (!svg) return;
    let tip = document.getElementById('sk-tip');
    if (!tip) { tip = document.createElement('div'); tip.id = 'sk-tip'; tip.className = 'sk-tip'; document.body.appendChild(tip); }
    const total = Number(svg.dataset.total) || 1;
    /* 悬浮提示：只用 DOM 文本节点写入，dataset 值绝不进 innerHTML（P1-5 存储型 XSS） */
    const setTip = (title, detail) => {
      const b = document.createElement('b');
      b.textContent = title;
      const span = document.createElement('span');
      span.textContent = detail;
      tip.replaceChildren(b, span);
    };
    const hide = () => { tip.classList.remove('show'); svg.classList.remove('sk-hover'); svg.querySelectorAll('.on').forEach(x => x.classList.remove('on')); };
    const move = (e) => { tip.style.left = Math.min(e.clientX + 14, innerWidth - 250) + 'px'; tip.style.top = Math.min(e.clientY + 14, innerHeight - 90) + 'px'; };
    svg.querySelectorAll('.sk-link').forEach(el => {
      el.addEventListener('mouseenter', () => {
        svg.classList.add('sk-hover'); el.classList.add('on');
        const v = Number(el.dataset.v) || 0;
        setTip(`${el.dataset.from} → ${el.dataset.to}`, `${fmtV(v, 2)} tce · 占比 ${(v / total * 100).toFixed(2)}%`);
        tip.classList.add('show');
      });
      el.addEventListener('mousemove', move);
      el.addEventListener('mouseleave', hide);
    });
    svg.querySelectorAll('.sk-node').forEach(g => {
      g.addEventListener('mouseenter', () => {
        svg.classList.add('sk-hover'); g.classList.add('on');
        setTip(g.dataset.name, `${fmtV(Number(g.dataset.v) || 0, 2)} tce · 占比 ${(Number(g.dataset.v) / total * 100).toFixed(2)}%`);
        tip.classList.add('show');
      });
      g.addEventListener('mousemove', move);
      g.addEventListener('mouseleave', hide);
    });
  }

  /* 供应链链路图 */
  function chain(steps) {
    const w = 760, h = 230, bw = 200, bh = 88, y = 66;
    const gapX = (w - steps.length * bw) / (steps.length + 1);
    return `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="供应链链路">
      ${steps.map((s, i) => {
        const x = gapX + i * (bw + gapX);
        const link = i < steps.length - 1
          ? `<line x1="${x + bw}" y1="${y + bh / 2}" x2="${x + bw + gapX}" y2="${y + bh / 2}" stroke="#cbd5e1" stroke-width="2"/>
             <circle cx="${x + bw + gapX / 2}" cy="${y + bh / 2}" r="5" fill="#fff" stroke="#cbd5e1" stroke-width="2"/>` : '';
        return `${link}<rect x="${x}" y="${y}" width="${bw}" height="${bh}" rx="8" fill="${s.color}"/>
          <text x="${x + bw / 2}" y="${y + 26}" text-anchor="middle" font-size="10.5" fill="#fff">${esc((s.name || '').slice(0, 12))}</text>
          <text x="${x + bw / 2}" y="${y + 41}" text-anchor="middle" font-size="10.5" fill="#fff">${esc((s.name || '').slice(12, 26))}</text>
          <text x="${x + bw / 2}" y="${y + 62}" text-anchor="middle" font-size="14" font-weight="700" fill="#fff">${esc(s.value)}</text>
          <text x="${x + bw / 2}" y="${y + 78}" text-anchor="middle" font-size="9.5" fill="#ffffffcc">${esc(s.sub || '')}</text>`;
      }).join('')}</svg>`;
  }

  /* 层级链路图：供应商按层级分列，父子之间连线，直观呈现供货链路 */
  function treeChart(nodes) {
    if (!nodes || !nodes.length) return '';
    const byId = new Map();
    nodes.forEach(n => byId.set(String(n.id), Object.assign({}, n, { children: [] })));
    const roots = [];
    byId.forEach(n => {
      const p = n.pid == null ? null : byId.get(String(n.pid));
      if (p) p.children.push(n); else roots.push(n);
    });
    if (!roots.length) return '';

    // 叶子按顺序占槽位，父节点纵向居中于其子节点，连线不会交叉
    let slots = 0;
    const place = (n, depth) => {
      n.depth = depth;
      if (!n.children.length) { n.slot = slots++; return; }
      n.children.forEach(c => place(c, depth + 1));
      n.slot = (n.children[0].slot + n.children[n.children.length - 1].slot) / 2;
    };
    roots.forEach(r => place(r, 0));

    const maxDepth = Math.max(...nodes.map(n => byId.get(String(n.id)).depth || 0));
    const rowCount = Math.max(1, slots);
    // 层级多时压缩节点宽度，保证整图不超过卡片内容宽度
    const NW = Math.max(112, Math.min(158, Math.floor((820 - 20 - maxDepth * 52) / (maxDepth + 1))));
    const NH = 54, GX = 52, GY = 14, PAD = 10;
    const w = PAD * 2 + (maxDepth + 1) * NW + maxDepth * GX;
    const h = PAD * 2 + rowCount * NH + (rowCount - 1) * GY;
    const xOf = d => PAD + d * (NW + GX);
    const yOf = n => PAD + n.slot * (NH + GY);

    const palette = ['#0f7a5a', '#2f9b78', '#63b79a', '#9ad2bd', '#c6e5d9'];
    const links = [], boxes = [];
    byId.forEach(n => {
      const x = xOf(n.depth), y = yOf(n), cy = y + NH / 2;
      n.children.forEach(c => {
        const x2 = xOf(c.depth), y2 = yOf(c) + NH / 2, x1 = x + NW;
        const dx = Math.max(16, (x2 - x1) / 2);
        links.push(`<path d="M${x1},${cy} C${x1 + dx},${cy} ${x2 - dx},${y2} ${x2},${y2}" fill="none" stroke="#cbd5e1" stroke-width="1.6" marker-end="url(#treeArrow)"/>`);
      });
      const bg = palette[Math.min(n.depth, palette.length - 1)];
      const fg = n.depth >= 3 ? '#0b3d2e' : '#ffffff';
      const name = String(n.name || '');
      // 公司全名普遍 10~14 字：先按可用宽度自适应字号，仍放不下才截断；层级角标挪到右下，把整行宽度让给名称
      const nameFont = Math.min(11, Math.max(9, (NW - 22) / Math.max(1, name.length)));
      const maxChars = Math.max(6, Math.floor((NW - 22) / 9));
      const short = name.length > maxChars ? name.slice(0, maxChars - 1) + '…' : name;
      const val = n.value == null ? '—' : fmtV(Number(n.value), 4);
      boxes.push(`<g><title>${esc(name)}｜${val} ${esc(n.unit || '')}｜${esc(n.level || '')}</title>
        <rect x="${x}" y="${y}" width="${NW}" height="${NH}" rx="9" fill="${bg}"/>
        <text x="${x + 11}" y="${y + 22}" font-size="${nameFont.toFixed(1)}" font-weight="600" fill="${fg}">${esc(short)}</text>
        <text x="${x + 11}" y="${y + 41}" font-size="12.5" font-weight="700" fill="${fg}">${val}<tspan font-size="8.5" font-weight="400" opacity=".8"> ${esc(n.unit || '')}</tspan></text>
        <text x="${x + NW - 9}" y="${y + NH - 7}" text-anchor="end" font-size="8" fill="${fg}" opacity=".7">${esc(n.level || '')}</text></g>`);
    });
    return `<svg class="chart" viewBox="0 0 ${w} ${h}" style="max-height:${Math.min(h, 520)}px" role="img" aria-label="供应链层级链路">
      <defs><marker id="treeArrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#b7c6d4"/></marker></defs>
      ${links.join('')}${boxes.join('')}</svg>`;
  }

  /* 树形表：parent 行可折叠，末行为汇总行 */
  function treeTable(cfg) {
    const cols = cfg.cols;
    const head = `<thead><tr>${cols.map(c => `<th class="${c.num ? 'num' : ''}"${c.w ? ` style="width:${c.w}px"` : ''}>${esc(c.t)}</th>`).join('')}</tr></thead>`;
    const body = cfg.rows.map(r => {
      if (r.sum) return `<tr class="sum"><td><b>${esc(r.name)}</b></td><td class="num" colspan="${cols.length - 1}"><b>${fmtV(r.value, r.d ?? 2)}</b></td></tr>`;
      const indent = 8 + (r.depth || 0) * 18;
      const caret = r.children
        ? `<span class="caret" data-caret="${r.id}" style="display:inline-block;width:14px;cursor:pointer;color:#94a3b8">▾</span>`
        : `<span style="display:inline-block;width:14px"></span>`;
      return `<tr data-row="${r.id}"${r.parent ? ` data-parent="${r.parent}"` : ''}>
        <td><span style="display:inline-block;padding-left:${indent}px">${caret}${r.bold ? `<b>${esc(r.name)}</b>` : esc(r.name)}</span></td>
        ${cols.slice(1).map(c => `<td class="${c.num ? 'num' : ''}">${r[c.k] === undefined || r[c.k] === '' ? '—' : esc(typeof r[c.k] === 'number' ? fmtV(r[c.k], c.d ?? 2) : r[c.k])}</td>`).join('')}</tr>`;
    }).join('');
    return `<div class="table-wrap"><table class="tb tree">${head}<tbody>${body}</tbody></table></div>`;
  }

  const ANALYSIS_ENDPOINTS = {
    '能耗查询': '/analysis/energy-consumption',
    '碳排放查询': '/analysis/carbon-emission',
    '能效对标': '/analysis/energy-efficiency',
    '能流分析': '/analysis/energy-flow',
    '能源消费分析与策略推荐': '/analysis/strategy',
    '碳配额核算': '/analysis/quota',
    '碳足迹分析': '/analysis/footprint',
    '供应链碳管理分析': '/analysis/supply-chain'
  };
  const A_PALETTE = ['#0f7a5a', '#f59e0b', '#64748b', '#94a3b8', '#cbd5e1'];

  function analysisPage(cfg) {
    const st = { tab: 0, filters: {}, data: null, loading: false, error: '', request: 0 };

    const panel = () => (cfg.tabPanels && cfg.tabPanels[st.tab]) ? Object.assign({}, cfg, cfg.tabPanels[st.tab]) : cfg;

    function defaultRange() {
      const f = (cfg.filters || []).find(x => x.type === 'monthRange') || {};
      return { from: f.from, to: f.to };
    }

    function queryString() {
      const dr = defaultRange();
      const from = st.filters.from || dr.from;
      const to = st.filters.to || dr.to;
      const qs = [];
      if (from) qs.push('from=' + encodeURIComponent(from));
      if (to) qs.push('to=' + encodeURIComponent(to));
      if (cfg.quotaYear) qs.push('year=' + (st.filters.year || new Date().getFullYear()));
      (cfg.filters || []).forEach(f => {
        if (cfg.quotaYear || !f.key || f.type === 'monthRange' || f.key === 'from' || f.key === 'to') return;
        const raw = st.filters[f.key];
        if (raw == null || raw === '') return;
        const val = typeof f.toParam === 'function' ? f.toParam(raw) : raw;
        if (val == null || val === '') return;
        qs.push(encodeURIComponent(f.param || f.key) + '=' + encodeURIComponent(val));
      });
      return qs.length ? '?' + qs.join('&') : '';
    }

    function liveCharts(d) {
      const out = [];
      if (d.sankey && (d.sankey.layers || []).length) {
        const layers = d.sankey.layers.map((layer, li) => layer.map(n => ({
          id: n.id, name: n.name, value: Number(n.value), color: A_PALETTE[li % A_PALETTE.length]
        })));
        out.push({ kind: 'sankey', title: '设备用能分布', sub: '总能耗 → 品种 → 设备', layers,
          links: (d.sankey.links || []).map(l => ({ from: l.from, to: l.to, value: Number(l.value) })) });
        return out;
      }
      const cols = (d.table && d.table.columns) || [], rows = (d.table && d.table.rows) || [];
      // 供应链页：按层级画链路图，一级 → 二级 → 三级，连线表示供货关系
      if (cfg.treeChart && rows.length) {
        out.push({
          kind: 'tree', title: cfg.trendTitle || '供应链链路', sub: '按层级展示供货关系', full: true,
          nodes: rows.map(r => ({
            id: r.id, pid: r.pid, name: r.supplier,
            value: r.footprint, unit: r.unit, level: r.level
          }))
        });
      }
      const list = (d.series || []).filter(x => (x.values || []).length);
      if (!cfg.treeChart && list.length) {
        const s0 = list[0];
        const labels0 = s0.labels || [];
        // 按语义选图形：月份轴是趋势，用折线；离散分类（阶段/品种/产品/供应商）是对比，用条形。
        // 早先按"条目数 ≤ 6"判断，供应商一旦超过 6 家就被画成折线，离散点连成折线毫无意义。
        const timeAxis = labels0.length > 0 && labels0.every(l => /^\d{4}-\d{2}$/.test(l));
        if (timeAxis && new Set(list.map(s => s.unit)).size > 1) {
          list.forEach((s, i) => out.push({ kind: 'line', full: true, title: s.name, sub: s.unit || '单位待核实',
            labels: s.labels, series: [{ name: s.name, color: A_PALETTE[i % A_PALETTE.length],
              values: s.values.map(v => v == null ? null : Number(v)) }], opts: { axisD: 1 } }));
          return out;
        }
        if (s0.type === 'bar' && !timeAxis) {
          out.push({ kind: 'hbar', title: cfg.trendTitle || '构成', sub: s0.unit || '', unit: '',
            rows: labels0.map((l, i) => ({ name: l, value: Number((s0.values || [])[i]) || 0, color: A_PALETTE[0] })) });
        } else {
          out.push({ kind: 'line', title: cfg.trendTitle || '月度趋势', sub: s0.unit || '', labels: labels0,
            series: list.slice(0, 4).map((x, i) => ({ name: x.name, color: A_PALETTE[i % A_PALETTE.length],
              values: (x.values || []).map(value => value == null ? null : Number(value)) })), opts: { axisD: 1 } });
        }
      }
      // 名称列优先业务主体（产品/供应商/名称），避免退化成日期等辅助列
      const nameCol = ['product', 'supplier', 'name'].map(k => cols.find(c => c.key === k)).find(Boolean) || cols[0] || {};
      const nameKey = nameCol.key;
      const prefer = ['tce', 'emission', 'footprint', 'value', 'amount', 'qty'];
      const nums = cols.filter(c => c.type === 'number' && c.key !== 'share');
      const numCol = prefer.map(k => nums.find(c => c.key === k)).find(Boolean) || nums[0];
      if (!cfg.supplierSource && !cfg.footprintRecords && numCol && rows.length) {
        out.push({ kind: 'hbar', title: cfg.tableChartTitle || '构成', sub: numCol.label, unit: '',
          rows: rows.filter(r => r.fuel !== '合计' && r[numCol.key] != null).slice(0, 8).map(r => ({ name: String(r[nameKey] == null ? '' : r[nameKey]),
            value: Number(r[numCol.key]) || 0, color: A_PALETTE[0] })) });
      }
      return out;
    }

    function supplierGroups(rows) {
      const groups = new Map();
      rows.forEach(row => {
        const key = JSON.stringify([row.unit, row.boundary]);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(row);
      });
      return `<div class="stack"><p class="small muted">按功能单位与核算范围分组。核查覆盖按所选年度有已核查活动记录的供应商统计，不代表产品足迹已认证。下方来源可独立筛选。</p>${[...groups.values()].map(group => {
        const first = group[0];
        const covered = group.filter(row => row.approvedCount > 0).length;
        return `<section class="card" data-supplier-group><div class="card-head">
          <h2 class="card-title">${esc(first.unit || '单位待核实')} · ${esc(first.boundary || '范围待核实')}</h2>
          <span class="card-sub">采集核查覆盖 ${covered} / ${group.length} 家</span></div>
          <div class="table-wrap"><table class="tb"><thead><tr><th>供应商及层级路径</th><th>供应产品</th>
          <th>单位足迹</th><th>核算日期</th><th>已核查采集记录</th></tr></thead><tbody>
          ${group.map(row => `<tr><td>${esc(row.supplier)} · ${esc(row.level)}<div class="small muted">${esc(row.path)}</div></td>
          <td>${esc(row.product)}</td><td>${row.footprint == null ? '—' : num(row.footprint, 4)} ${esc(row.unit)}</td>
          <td>${esc(row.date || '—')}</td><td>${row.approvedCount} 条</td></tr>`).join('')}</tbody></table></div></section>`;
      }).join('')}</div>`;
    }

    function readingLink(from, to, label, fuel) {
      if (!(UI.state.pages || []).some(p => p === '*' || p === 'device.data')) return esc(label);
      const query = new URLSearchParams({ from, to });
      if (fuel) query.set('fuel', fuel);
      return `<a href="#/carbon-facility/device-data/list?${esc(query.toString())}">${esc(label)}</a>`;
    }

    function coveragePanel() {
      const months = st.data?.readingCoverage;
      if (cfg.title !== '能耗查询' || !months?.length) return '';
      const excluded = months.reduce((n, m) => n + m.excluded, 0);
      const latest = months.filter(m => m.latestIncluded).at(-1)?.latestIncluded;
      return `<section class="card" style="margin-bottom:13px"><div class="card-body">
        <details class="detail-disclosure"><summary>月度计量来源 · 排除 ${excluded} 条 · 最近有效读数 ${esc(timeStr(latest) || '暂无')}</summary>
        <p class="small muted">按月查看全部原始读数。仅纳入状态正常且设备能源品种支持折标的记录。下方品种链接只列该品种的正常读数。</p>
        <div class="table-wrap"><table class="tb" aria-label="月度计量来源"><thead><tr>
        <th>月份</th><th>纳入条数</th><th>排除条数</th><th>最近有效读数</th><th>数据状态</th></tr></thead><tbody>
        ${months.map(m => `<tr><td>${readingLink(m.period, m.period, m.period)}</td>
          <td>${m.included}</td><td>${m.excluded}</td><td>${esc(timeStr(m.latestIncluded) || '—')}</td>
          <td>${m.included ? m.excluded ? '部分排除' : '已纳入' : m.excluded ? '全部排除' : '无读数'}</td></tr>`).join('')}
        </tbody></table></div></details></div></section>`;
    }

    function liveTable(d) {
      if (!d.table) return null;
      return {
        title: d.table.title,
        cols: (d.table.columns || []).map(c => ({ k: c.key, t: d.quotaBasis ? UI.carbonUnit(c.label) : c.label, num: c.type === 'number', d: cfg.columnDigits?.[c.key] })),
        rows: d.table.rows || []
      };
    }

    function liveView(v) {
      if (!st.data) return Object.assign({}, v, { kpis: [], info: null, charts: [], metrics: null, table: null });
      const d = st.data;
      return Object.assign({}, v, {
        kpis: (d.kpis || []).map(k => d.quotaBasis ? {
          label: k.label, value: esc(UI.groupNumber(k.value)), unit: UI.carbonUnit(k.unit),
          foot: k.foot?.replace(/^剩余 (-?[\d.]+)$/, (_, n) => '剩余 ' + UI.groupNumber(n) + ' tCO₂e')
        } : k),
        charts: liveCharts(d).map(c => d.quotaBasis ? { ...c, sub: UI.carbonUnit(c.sub) } : c),
        metrics: null,
        info: cfg.title === '能耗查询' && d.series?.[0] ? [
          ['选择月数', d.series[0].labels.length], ['有读数月数', d.series[0].values.filter(v => v != null).length],
          ['统计单位', '吨标准煤（tce）']
        ] : d.quotaBasis ? [
          ['年度登记额', d.quotaBasis.registered], ['资产推算额', d.quotaBasis.estimated],
          ['登记减推算', d.quotaBasis.difference, UI.differenceTag(d.quotaBasis.difference)]
        ].map(([k, v, tag]) => [k, v == null ? '—' : UI.groupNumber(v) + ' tCO₂e', tag]) : null,
        table: liveTable(d)
      });
    }

    async function fetchOnly() {
      const ep = ANALYSIS_ENDPOINTS[cfg.title];
      if (!ep) return;
      const request = ++st.request;
      st.loading = true; st.error = '';
      try {
        const data = await CarbonAPI.request('GET', ep + queryString());
        if (request !== st.request) return false;
        st.data = data;
        return true;
      } catch (e) {
        if (request !== st.request) return false;
        st.data = null; st.error = e.message;
        return false;
      } finally {
        if (request === st.request) st.loading = false;
      }
    }

    return {
      title: cfg.title, group: cfg.group,
      render() {
        const linked = cfg.linkedMonths && takeLinkedMonths(st);
        if (linked) {
          Object.assign(st.filters, linked);
          st.data = null;
          st.error = '';
          st.loading = false;
          st.request += 1;
        }
        const fs = cfg.filters || [];
        const filterHTML = fs.map(f => {
          if (cfg.quotaYear) {
            const y = new Date().getFullYear();
            const years = new Set([...(DB.quota.history || []).map(r => r.year),
              ...Array.from({length: 16}, (_, i) => y + 5 - i)]);
            return `<div class="field"><label>履约年度</label>${UI.selectMenu({ key: 'year',
              value: String(st.filters.year || y), options: [...years].sort((a, b) => b - a).map(String) })}</div>`;
          }
          if (f.type === 'monthRange') {
            let end = '';
            if (f.to) { const [yy, mm] = String(f.to).split('-').map(Number); const last = new Date(yy, mm, 0).getDate(); end = f.to + '-' + String(last).padStart(2, '0'); }
            const from = st.filters.from || f.from, to = (st.filters.to || f.to);
            const endDate = to ? (() => { const [yy, mm] = String(to).split('-').map(Number); const last = new Date(yy, mm, 0).getDate(); return to + '-' + String(last).padStart(2, '0'); })() : end;
            return `<div class="field" style="min-width:240px"><label>${esc(f.label)}</label>${UI.rangePicker({ mode: 'date', from: from ? from + '-01' : '', to: endDate, ph: '开始日期 ~ 结束日期' })}</div>`;
          }
          return `<div class="field"><label>${esc(f.label)}</label>${UI.selectMenu({ key: f.key || '', value: st.filters[f.key] || '', options: ['全部', ...(typeof f.options === 'function' ? f.options() : f.options)] })}</div>`;
        }).join('');

        const view = liveView(panel());
        const tabs = cfg.tabs ? `<div class="tabs" id="a-tabs" style="margin:0 0 12px">${cfg.tabs.map((t, i) =>
          `<button data-tab="${i}" class="${i === st.tab ? 'active' : ''}">${esc(t)}</button>`).join('')}</div>` : '';

        const kpis = view.kpis ? `<div class="grid ${view.kpis.length >= 5 ? 'grid-5' : 'grid-' + Math.min(4, view.kpis.length)}" style="margin-bottom:13px">${view.kpis.map(k =>
          `<div class="kpi"><div class="kpi-label">${esc(k.label)}</div>
            <div class="kpi-value">${k.value}<small>${esc(k.unit || '')}</small></div>
            <div class="kpi-foot">${esc(k.foot || '')}</div></div>`).join('')}</div>` : '';

        const info = view.info ? `<section class="card" style="margin-bottom:13px"><div class="card-body">
          <div class="grid grid-3" style="gap:9px 22px">${view.info.map(([k, v, tag]) => `<div class="small" style="overflow-wrap:anywhere"><span class="muted">${esc(k)}：</span><b>${esc(typeof v === 'function' ? v() : v)}</b> ${tag || ''}</div>`).join('')}</div></div></section>` : '';

        const charts = (view.charts || []).map(c => {
          const full = c.full || view.charts.length === 1 || !!cfg.stackCharts;
          if (c.kind === 'donut') return chartShell(c.title, c.sub, `<div class="row" style="justify-content:center">${donut(c.data)}</div>
            <div class="stack" style="margin-top:8px">${c.data.map(m => `<div class="between small"><span><i style="display:inline-block;width:9px;height:9px;border-radius:3px;background:${m.color};margin-right:7px"></i>${esc(m.name)}</span><b class="mono">${m.value}%</b></div>`).join('')}</div>`, full);
          if (c.kind === 'hbar') return chartShell(c.title, c.sub, hBar(c.rows, c.unit), full);
          if (c.kind === 'line') return chartShell(c.title, c.sub, lineChart(c.labels, c.series, c.opts), full);
          if (c.kind === 'radar') return chartShell(c.title, c.sub, radar(c.axes, c.series), full);
          if (c.kind === 'sankey') return chartShell(c.title, c.sub, sankey(c.layers, c.links), full);
          if (c.kind === 'chain') return chartShell(c.title, c.sub, chain(c.steps), full);
          if (c.kind === 'tree') return chartShell(c.title, c.sub, treeChart(c.nodes), c.full || full);
          return '';
        }).join('');

        const metrics = view.metrics ? `<span class="card-sub">${view.metrics.map(m =>
          `${esc(m.label)} <b class="mono" style="color:var(--ink-900)">${esc(m.value)}</b>`).join('　')}</span>` : '';

        const table = view.table ? (() => {
          if (view.table.tree) return `<section class="card"><div class="card-head"><h2 class="card-title">${esc(view.table.title || '明细')}</h2>${metrics}
            <span class="card-sub">${view.table.rows.length} 行</span></div>${treeTable(view.table)}</section>`;
          if (cfg.footprintRecords && view.table.rows.length) {
            const groups = new Map();
            for (const r of view.table.rows) {
              const key = JSON.stringify([r.unit, r.boundary]);
              if (!groups.has(key)) groups.set(key, []);
              groups.get(key).push(r);
            }
            return [...groups.values()].map(rows => `<section class="card" style="margin-bottom:13px">
              <div class="card-head"><h2 class="card-title">${esc(rows[0].unit)} · ${esc(rows[0].boundary || '边界待核实')}</h2>
              <span class="card-sub">${rows.length} 条记录</span></div>
              <div class="table-wrap"><table class="tb"><thead><tr><th>产品记录</th><th>核算日期</th><th>本批数量</th><th>单位产品原足迹</th></tr></thead>
              <tbody>${rows.map(r => `<tr><td>${esc(r.product)} · #${esc(r.id)}</td><td>${esc(r.date)}</td><td>${esc(r.qty ?? '—')}</td>
              <td>${r.footprint == null ? '—' : num(r.footprint, 4)} ${esc(r.unit)}</td></tr>`).join('')}</tbody></table></div></section>`).join('');
          }
          if (cfg.supplierSource && view.table.rows.length) return supplierGroups(view.table.rows);
          const cols = view.table.cols;
          const coverage = st.data?.readingCoverage;
          return `<section class="card"><div class="card-head"><h2 class="card-title">${esc(view.table.title || '明细')}</h2>${metrics}
            <span class="card-sub">${view.table.rows.length} 行</span></div>
            <div class="table-wrap"><table class="tb"><thead><tr>${cols.map(c => `<th class="${c.num ? 'num' : ''}">${esc(c.t)}</th>`).join('')}</tr></thead>
              <tbody>${view.table.rows.map(r => `<tr>${cols.map(c => `<td class="${c.num ? 'num' : ''}">${c.k === 'fuel' && coverage?.length && r.fuel !== '合计'
                ? readingLink(coverage[0].period, coverage.at(-1).period, r.fuel, r.fuel)
                : c.tag ? `<span class="tag ${c.tag(r)} dot">${esc(r[c.k])}</span>` : esc(cfg.quotaYear && c.num ? UI.groupNumber(r[c.k]) : r[c.k] ?? '—')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
            </section>`;
        })() : '';

        const banner = st.error ? `<div style="border:1px solid #F3D9A4;background:#FFFBEB;color:#7A4A05;border-radius:10px;padding:9px 12px;font-size:12.5px;margin-bottom:12px">数据加载失败 · ${esc(st.error)} <button class="btn btn-sm" data-analysis-retry>重试</button></div>` : '';

        const pages = UI.state.pages || [];
        const showBalance = cfg.balanceLink && (pages.includes('*') || pages.includes('analysis.balance'));
        const dr = defaultRange();
        const balanceQuery = showBalance ? new URLSearchParams({ from: st.filters.from || dr.from, to: st.filters.to || dr.to }) : '';
        return `<div class="page">
          <div class="page-head"><div><h1 class="page-title">${cfg.title}</h1><p class="page-desc">${cfg.desc || ''}</p></div>
          ${showBalance ? `<div class="page-actions"><a class="btn" href="#/carbon-analysis/energy-balance/index?${balanceQuery}">能效平衡和优化</a></div>` : ''}</div>
          <section class="card" style="margin-bottom:13px"><div class="card-body"><div class="filters">
            ${filterHTML}
            <div class="field"><label>&nbsp;</label><div class="toolbar"><button class="btn btn-primary" id="a-query">查询</button><button class="btn" id="a-reset">重置</button></div></div>
          </div></div></section>
          ${tabs}${banner}${kpis}${info}${coveragePanel()}
          ${charts ? `<div class="grid ${view.charts.length > 1 ? 'grid-2' : ''}" style="margin-bottom:13px">${charts}</div>` : ''}
          ${cfg.energyCosts && CarbonAPI.me()?.role === 'admin' ? EnergyOperations.shell('costs', '用能成本与账单核对') : ''}
          ${cfg.energyCosts ? '<section class="card" style="margin-bottom:13px"><div class="card-head"><h2 class="card-title">工序与设备用能策略</h2></div><div class="card-body" data-scoped-strategy aria-live="polite">正在读取策略建议…</div></section>' : ''}
          ${cfg.scopedBenchmark ? '<section class="card" style="margin-bottom:13px" data-scoped-benchmark></section>' : ''}
          ${table}
          ${cfg.energyBoundary ? EnergyBoundary.panel('月度边界计量') : ''}
          ${cfg.energyBoundary ? EnergyOperations.shell('stages', '分环节能流与损失') : ''}
          ${cfg.supplierSource ? '<section class="card" style="margin-top:13px"><div class="card-head"><h2 class="card-title">供应商活动数据来源</h2></div><div class="card-body" data-supplier-activity aria-live="polite">正在读取已核查记录…</div></section>' : ''}
        </div>`;
      },
      mount(root) {
        UI.bindRangePickers(root);
        UI.bindSelects(root);
        bindSankey(root);
        root.querySelector('[data-analysis-retry]')?.addEventListener('click', async e => {
          const button = e.currentTarget;
          button.disabled = true;
          await fetchOnly();
          if (button.isConnected) UI.render();
        });
        if (ANALYSIS_ENDPOINTS[cfg.title] && !st.data && !st.loading && !st.error) {
          fetchOnly().then(() => { if (root.isConnected) UI.render(); });
        }
        if (cfg.supplierSource && (st.data || st.error)) SupplierActivities.mount(root.querySelector('[data-supplier-activity]'), true);
        if ((cfg.energyBoundary || cfg.energyCosts || cfg.scopedBenchmark) && (st.data || st.error)) {
          const dates = defaultRange();
          const range = { from: st.filters.from || dates.from, to: st.filters.to || dates.to };
          if (cfg.energyBoundary) {
            EnergyBoundary.mount(root.querySelector('[data-boundary-panel]'), range, 'flow');
            EnergyOperations.mount(root.querySelector('[data-energy-operations="stages"]'), 'stages', range);
          }
          const costPanel = root.querySelector('[data-energy-operations="costs"]');
          const refreshStrategy = cfg.energyCosts ? ScopedEfficiency.mountStrategy(root.querySelector('[data-scoped-strategy]'), range) : null;
          if (costPanel) EnergyOperations.mount(costPanel, 'costs', range, refreshStrategy);
          if (cfg.scopedBenchmark) ScopedEfficiency.mount(root.querySelector('[data-scoped-benchmark]'), 'benchmark', range);
        }
        $('#a-query').onclick = async (e) => {
          if (cfg.linkedMonths) clearLinkedMonths(st);
          const rp = root.querySelector('[data-rp]');
          if (rp) {
            st.filters.from = (rp.dataset.from || '').slice(0, 7);
            st.filters.to = (rp.dataset.to || '').slice(0, 7);
          }
          root.querySelectorAll('[data-filter]').forEach(el => {
            const k = el.dataset.filter; if (k) st.filters[k] = el.value || '';
          });
          st.data = null;
          const done = busy(e.currentTarget, '查询中');
          const success = await fetchOnly();
          done();
          if (!root.isConnected) return;
          UI.render();
          if (success) toast('ok', '查询完成');
        };
        $('#a-reset').onclick = () => {
          if (cfg.linkedMonths) clearLinkedMonths(st);
          st.filters = {}; st.data = null; st.error = ''; st.loading = false; st.request += 1;
          UI.render(); toast('ok', '已重置条件');
        };
        const t = $('#a-tabs');
        if (t) t.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => {
          const idx = Number(b.dataset.tab);
          if (idx === st.tab) return;
          st.tab = idx; st.data = null; st.error = ''; st.loading = false; st.request += 1;
          UI.render();
        });
        root.querySelectorAll('[data-caret]').forEach(c => c.onclick = () => {
          const id = c.dataset.caret, open = c.textContent === '▾';
          c.textContent = open ? '▸' : '▾';
          root.querySelectorAll(`[data-parent="${id}"]`).forEach(r => { r.style.display = open ? 'none' : ''; });
        });
      }
    };
  }

  /* ================= 分析页面注册 ================= */
  route('/carbon-analysis/energy-consumption-query/index', analysisPage({
    title: '能耗查询', group: '能碳分析', desc: '活动数据按品种保留实物单位，折标煤统一按 tce 汇总。无有效读数的月份不按零能耗展示。',
    linkedMonths: true,
    filters: [{ label: '日期范围', type: 'monthRange', from: monthRange().from, to: monthRange().to }],
  }));

  route('/carbon-analysis/energy-usage-management/index', analysisPage({
    title: '碳排放查询', group: '能碳分析', desc: '按月汇总排放量。总量与范围一、范围二分别保留两位小数，分项相加可能与总量相差 0.01 tCO₂e。',
    linkedMonths: true,
    filters: [{ label: '日期范围', type: 'monthRange', from: monthRange().from, to: monthRange().to }],
  }));

  route('/carbon-analysis/energy-efficiency-benchmarking/index', analysisPage({
    title: '能效对标', group: '能碳分析', desc: '产品单耗按产值分摊能耗估算。核对登记的归集量，请查看“能源消费量和强度计算”。工序与设备单耗按有效读数和有效产出计算。',
    linkedMonths: true, balanceLink: true, scopedBenchmark: true, columnDigits: { intensity: 4, l1: 4, l2: 4, l3: 4 },
    filters: [{ label: '日期范围', type: 'monthRange', from: monthRange().from, to: monthRange().to }],
  }));

  route('/carbon-analysis/energy-structure-analysis/index', analysisPage({
    title: '能流分析', group: '能碳分析', desc: '首图按设备读数展示用能分布。按边界看损失时，以核查发布的计量为准，差额不计作损失。',
    linkedMonths: true, balanceLink: true, energyBoundary: true,
    filters: [{ label: '日期范围', type: 'monthRange', from: monthRange().from, to: monthRange().to }],
  }));

  route('/carbon-analysis/energy-strategy-recommend/index', analysisPage({
    title: '能源消费分析与策略推荐', group: '能碳分析', desc: '分析能耗结构、账单费用与用能策略',
    linkedMonths: true, energyCosts: true,
    filters: [{ label: '日期范围', type: 'monthRange', from: monthRange().from, to: monthRange().to }],
  }));

  route('/carbon-analysis/carbon-quota-calculation/index', analysisPage({
    title: '碳配额核算', group: '能碳分析', desc: '配额、排放与履约缺口的一屏核算',
    quotaYear: true, filters: [{ label: '履约年度', type: 'year', key: 'year' }],
  }));

  route('/carbon-footprint/product-footprint-analysis/index', analysisPage({
    title: '碳足迹分析', group: '碳足迹管理', desc: '按产品与年度对比足迹，定位热点阶段',
    footprintRecords: true, trendTitle: '当前记录 · 阶段构成',
    filters: [{ label: '日期', type: 'year', key: 'year', param: 'year', options: (() => { const y = new Date().getFullYear(); return [String(y), String(y - 1)]; })() },
      { label: '产品名称', type: 'select', key: 'product', param: 'product', options: () => [...new Set((DB.footprint || []).map(p => p.name))] }],
  }));

  route('/carbon-footprint/supplier-footprint-analysis/index', analysisPage({
    title: '供应链碳管理分析', group: '碳足迹管理', desc: '沿供应链链路查看各环节碳足迹与传递关系',
    supplierSource: true,
    trendTitle: '供应链链路', treeChart: true, stackCharts: true,
    filters: [{ label: '供应商名称', type: 'select', key: 'supplier', param: 'supplier',
      // 只列一级供应商：选中一级即代表整条链，下级不再作为独立筛选项
      options: () => (DB.suppliers || []).filter(s => !s.parentId).map(s => s.name) },
      { label: '日期', type: 'year', key: 'year', param: 'year', options: (() => { const y = new Date().getFullYear(); return [String(y), String(y - 1)]; })() }],
  }));

})();
