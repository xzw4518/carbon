/* 核心页面：首页 / 企业信息 / 碳排放核算 / 配额 / 足迹 / 报告三页 / 设备管理 / 预警设置 / 预警记录 / 在线监测 */
(function () {
    const localDate = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const { $, $$, esc, num, int, icon, toast, modal, confirm, drawer, busy, sleep, trendChart, donut, barChart, pager, bindPager, route, go, state } = UI;
  const thisYear = () => new Date().getFullYear();
  const thisMonth = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
  const yearOptions = (n = 3) => Array.from({ length: n }, (_, i) => String(thisYear() - i));

  /* ============ 首页（欢迎条 + 2 指标 + 2 图 + 待办/预警） ============ */

  function niceMax(raw, parts = 3) {
    const rough = raw / parts;
    const mag = Math.pow(10, Math.floor(Math.log10(rough || 1)));
    const n = rough / mag;
    const step = (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag;
    return step * parts;
  }
  function areaChart(rows, key, color = '#0c5a44') {
    const w = 700, h = 190, pad = { l: 44, r: 14, t: 14, b: 26 };
    const max = niceMax(Math.max(...rows.map(r => r[key])) * 1.06 || 1, 3);
    const x = i => pad.l + (i * (w - pad.l - pad.r)) / Math.max(1, rows.length - 1);
    const y = v => pad.t + (h - pad.t - pad.b) * (1 - v / max);
    const line = rows.map((r, i) => `${i ? 'L' : 'M'}${x(i)},${y(r[key])}`).join(' ');
    const area = `${line} L${x(rows.length - 1)},${h - pad.b} L${pad.l},${h - pad.b} Z`;
    const grid = [0, 1, 2, 3].map(k => {
      const yy = pad.t + ((h - pad.t - pad.b) * k) / 3;
      const v = max * (1 - k / 3);
      const lbl = v === 0 ? '0' : max >= 1000 ? (v / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : v.toFixed(0);
      return `<line x1="${pad.l}" y1="${yy}" x2="${w - pad.r}" y2="${yy}" stroke="#eef2f6"/>
        <text x="${pad.l - 8}" y="${yy + 4}" text-anchor="end" font-size="10" fill="#94a3b8">${lbl}</text>`;
    }).join('');
    const dots = rows.map((r, i) => `<circle cx="${x(i)}" cy="${y(r[key])}" r="2.4" fill="#fff" stroke="${color}" stroke-width="1.6"/>`).join('');
    const labels = rows.map((r, i) => `<text x="${x(i)}" y="${h - 8}" text-anchor="middle" font-size="9.5" fill="#94a3b8">${esc(r.m)}</text>`).join('');
    return `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="趋势"><defs>
      <linearGradient id="ag" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".28"/><stop offset="1" stop-color="${color}" stop-opacity=".02"/></linearGradient></defs>
      ${grid}<path d="${area}" fill="url(#ag)"/><path d="${line}" fill="none" stroke="${color}" stroke-width="2"/>${dots}${labels}</svg>`;
  }

  function annualChange(value, base, unit) {
    if (value == null || !Number.isFinite(Number(value))) return '<span>无可比基期</span>';
    const pct = Number(value);
    const direction = pct > 0 ? 'up' : pct < 0 ? 'down' : '';
    const label = pct > 0 ? '▲ 增加' : pct < 0 ? '▼ 减少' : '持平';
    return `<span class="delta ${direction}">${label} ${Math.abs(pct)}%</span>
      <span>上年全年${base == null ? '' : ' ' + num(base, 2) + ' ' + unit}</span>`;
  }

  route('/home', {
    title: '首页', group: '',
    render() {
      const k = DB.kpi;
      const now = new Date(DB.refreshedAt || Date.now());
      const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const empt = (iconName, text) => `<div class="tb-empty" style="padding:34px 12px">${icon(iconName)}<div>${text}</div></div>`;
      return `<div class="page">
        <section class="card" style="margin-bottom:13px"><div class="card-body between" style="gap:14px">
          <div><h1 class="page-title" style="font-size:19px;margin:0 0 4px">欢迎使用，能碳管理平台</h1>
            <div class="small muted">数据刷新于 ${stamp}${DB.org.expireAt ? '　账户有效期：' + esc(DB.org.expireAt) : ''}</div></div>
          <div class="page-actions"><button class="btn" id="btn-refresh">${icon('refresh', 15)} 刷新</button></div>
        </div></section>

        <div class="grid grid-2" style="margin-bottom:13px">
          <div class="kpi"><div class="kpi-label">${thisYear()}年综合能耗(tce)</div>
            <div class="kpi-value">${num(k.energy, 2)}<small>tce</small></div>
            <div class="kpi-foot">${annualChange(k.energyYoY, k.priorEnergy, 'tce')}</div></div>
          <div class="kpi"><div class="kpi-label">${thisYear()}年碳排放总量(tCO₂e)</div>
            <div class="kpi-value">${num(k.emission, 2)}<small>tCO₂e</small></div>
            <div class="kpi-foot">${annualChange(k.emissionYoY, k.priorEmission, 'tCO₂e')}</div></div>
        </div>

        <div class="grid grid-home" style="gap:13px">
          <div class="stack" style="gap:13px">
            <section class="card"><div class="card-head"><h2 class="card-title">本年度月度能源消费量(tce)</h2></div>
              <div class="card-body">${barChart(DB.monthly, 'energy', '#0c5a44', 'tce')}</div></section>
            <section class="card"><div class="card-head"><h2 class="card-title">本年度月度碳排放量(tCO₂e)</h2></div>
              <div class="card-body">${areaChart(DB.monthly, 'emission')}</div></section>
          </div>
          <div class="stack" style="gap:13px">
            <section class="card"><div class="card-head"><h2 class="card-title">待办通知</h2>
                <span class="tag tag-warn right">${DB.todos.length} 项</span></div>
              <div class="card-body stack" id="todo-list">
                ${DB.todos.length ? DB.todos.map(t => `<div class="between" style="padding:9px 0;border-bottom:1px dashed var(--line)">
                  <div style="min-width:0"><div style="font-size:13px;font-weight:600">${esc(t.title)}</div>
                    <div class="small muted">${esc(t.meta)}</div></div>
                  <button class="btn btn-sm" data-todo="${esc(t.route)}" data-month="${t.title.match(/^\d{4}-(?:0[1-9]|1[0-2])\b/)?.[0] || ''}">${esc(t.action)}</button></div>`).join('') : empt('check', '暂无待办通知')}
              </div></section>
            <section class="card"><div class="card-head"><h2 class="card-title">预警记录</h2>
                <a class="right small" href="#/common-warning/record/list">查看全部</a></div>
              <div class="card-body">${DB.alertRecords.length ? `<div class="timeline">
                ${DB.alertRecords.slice(0, 4).map(a => `<div class="tl-item ${a.level === 'high' ? 'high' : a.level === 'mid' ? 'mid' : ''}">
                  <div class="tl-title">${esc(a.title)}</div><div class="tl-meta">${esc(a.value)} · ${esc(a.at)}</div></div>`).join('')}
                </div>` : empt('bell', '暂无预警记录')}</div></section>
          </div>
        </div>
      </div>`;
    },
    mount() {
      $('#btn-refresh').onclick = async (e) => {
        const done = busy(e.currentTarget, '刷新中');
        try { await CarbonAPI.refresh(); }
        finally { done(); }
      };
      $$('[data-todo]').forEach(b => b.onclick = () => {
        const {todo, month} = b.dataset;
        go(todo + (month && /calculation-complete|calculation-report/.test(todo) ? '?from=' + month + '&to=' + month : ''));
      });
    }
  });

  /* ============ 企业信息 ============ */
  const orgState = { data: null, loading: false };

  function orgEdit() {
    const v = orgState.data || {};
    const f = (k, label, type = 'text') => `<div class="field"><label>${label}</label><input class="input" name="${k}" type="${type}" value="${esc(v[k] == null ? '' : v[k])}"></div>`;
    modal({
      title: '编辑企业信息', width: 780,
      body: `<form id="org-form"><div class="grid grid-2" style="gap:0 14px">
        <div class="field"><label class="req">企业名称</label><input class="input" name="name" value="${esc(v.name || '')}"></div>
        ${f('shortName', '企业简称')}
        <div class="field"><label class="req">企业编码</label><input class="input" name="code" value="${esc(v.code || '')}"></div>
        ${f('orgType', '企业类型')}${f('legalPerson', '法定代表人')}${f('regDate', '注册日期', 'date')}
        ${f('regCapital', '注册资本')}${f('industry', '所属行业')}${f('scale', '企业规模')}${f('region', '所在地区')}
        ${f('contact', '联系人')}${f('phone', '联系人电话')}${f('email', '联系人邮箱', 'email')}
        <div class="field" style="grid-column:1/-1"><label>企业简介</label><textarea class="input" name="intro" rows="3">${esc(v.intro || '')}</textarea></div>
        <div class="field" style="grid-column:1/-1"><label>备注</label><input class="input" name="remark" value="${esc(v.remark || '')}"></div>
      </div></form>`,
      foot: `<button class="btn" data-close>取消</button><button class="btn btn-primary" id="org-save">保存</button>`,
      onMount(wrap, close) {
        wrap.querySelector('#org-save').onclick = async (e) => {
          const d = Object.fromEntries(new FormData(wrap.querySelector('#org-form')));
          if (!d.name || !d.code) { toast('err', '企业名称与企业编码必填'); return; }
          const done = busy(e.currentTarget, '保存中');
          try {
            const body = Object.assign({}, d, {
              regDate: d.regDate || null, version: v.version,
              logoFileId: v.logoFileId == null ? null : v.logoFileId,
              licenseFileId: v.licenseFileId == null ? null : v.licenseFileId
            });
            orgState.data = await CarbonAPI.request('PUT', '/org', body);
            done(); close(); toast('ok', '企业信息已保存'); UI.render();
          } catch (err) { done(); toast('err', err.message); }
        };
      }
    });
  }

  route('/enterprise/info', {
    title: '企业信息', group: '企业管理',
    render() {
      const a = orgState.data, o = DB.org || {};
      const v = (k) => (a ? (a[k] == null ? '' : a[k]) : (o[k] == null ? '' : o[k]));
      const rows = [
        ['企业名称', v('name')], ['企业简称', a ? v('shortName') : v('short')],
        ['企业类型', v('orgType')], ['企业编码', v('code')], ['统一社会信用代码', '待核实（无独立登记字段）'],
        ['法定代表人', v('legalPerson')], ['注册日期', v('regDate')],
        ['注册资本', v('regCapital')], ['所属行业', v('industry')],
        ['企业规模', v('scale')], ['所在地区', v('region')],
        ['联系人', v('contact')], ['联系人电话', v('phone')], ['联系人邮箱', v('email')],
        ['企业简介', v('intro')], ['备注', v('remark')]
      ];
      const canEdit = (CarbonAPI.me() && CarbonAPI.me().role === 'admin');
      return `<div class="page">
        <div class="page-head"><div><h1 class="page-title">企业信息</h1>
          <p class="page-desc">${canEdit ? '你可编辑企业档案，企业编码用于识别企业。' : '当前账号只读，如需更新请联系企业管理员。'}</p></div>
          ${canEdit ? `<div class="page-actions"><button class="btn btn-primary" id="org-edit">${icon('gear', 15)} 编辑</button></div>` : ''}</div>
        <section class="card"><div class="card-head"><h2 class="card-title">企业信息</h2>
          <span class="tag tag-muted">${canEdit ? '可编辑' : '只读'}</span></div>
          <div class="table-wrap"><table class="tb detail">
            <tbody>${rows.map(([k, val], i) => `${[0, 7, 11].includes(i) ? `<tr><th colspan="2">${i === 0 ? "企业身份" : i === 7 ? "经营信息" : "联系方式与说明"}</th></tr>` : ""}<tr><th style="width:180px;background:#f8fafb">${esc(k)}</th><td>${esc(val || '—')}</td></tr>`).join('')}</tbody>
          </table></div>
        </section></div>`;
    },
    mount(root) {
      if (!orgState.data && !orgState.loading) {
        orgState.loading = true;
        CarbonAPI.request('GET', '/org')
          .then(v => { orgState.data = v; orgState.loading = false; UI.render(); })
          .catch(() => { orgState.loading = false; });
      }
      const b = root.querySelector('#org-edit');
      if (b) b.onclick = () => orgEdit();
    }
  });

  /* ============ 碳排放核算 ============ */
  const acState = { page: 1, size: 10, sort: { k: 'period', dir: 'desc' }, kw: '', from: '', to: '', status: '', sel: new Set(), rows: DB.accounting.slice() };
  const acStatuses = {
    draft: { label: '草稿', tag: 'tag-muted' },
    calculated: { label: '已计算', tag: 'tag-warn' },
    submitted: { label: '已提交', tag: 'tag-info' },
    reviewed: { label: '已复核', tag: 'tag-info' },
    approved: { label: '已批准', tag: 'tag-ok' },
    locked: { label: '已锁定', tag: 'tag-ok' }
  };
  const acStatus = (row) => {
    const s = row.rawStatus || row.status;
    // 旧快照的 done 同时包含已提交和已锁定，只有服务端回读后才能区分。
    return s === 'review' ? 'calculated' : Object.hasOwn(acStatuses, s) ? s : '';
  };
  let acSyncing;
  /**
   * 进入核算列表时的轻量状态刷新（BUG-002）。
   * <p>
   * acState.rows 初始来自登录时的 bootstrap 快照；若期间被他人推进（例如已锁定），
   * 旧会话会一直显示「草稿 + 计算」，直到手动刷新。这里只拉「期间 / 状态 / 版本」三个字段合并回来，
   * 不重跑全量 bootstrap；状态实际变化才重绘，避免打断用户正在进行的操作。
   * 只发 GET，不产生任何写操作（幂等断言 I01/I03 不受影响）。
   */
  function acSyncStatus() {
    const snapshot = DB.accounting;
    if (acSyncing === snapshot) return;
    acSyncing = snapshot;
    CarbonAPI.request('GET', '/accounting-periods')
      .then((list) => {
        if (DB.accounting !== snapshot || !Array.isArray(list)) return;
        const byPeriod = new Map(list.map(x => [x.period, x]));
        let changed = false;
        snapshot.forEach((r) => {
          const s = byPeriod.get(r.period);
          if (!s) return;
          const rawStatus = acStatus(s);
          if (!rawStatus) return;
          const version = s.version ?? r.version;
          const calcVersion = s.calcVersion ?? r.calcVersion;
          if (r.rawStatus === rawStatus && r.version === version && r.calcVersion === calcVersion) return;
          Object.assign(r, { rawStatus, version, calcVersion });
          changed = true;
        });
        if (!changed) return;
        const host = $('#ac-table');
        if (host) acRefresh(host);
      })
      .catch(() => {})
      .finally(() => { if (acSyncing === snapshot) acSyncing = null; });
  }
  const acFiltered = () => {
    let rows = acState.rows.slice();
    if (acState.kw) rows = rows.filter(r => r.id.toLowerCase().includes(acState.kw.toLowerCase()) || r.period.includes(acState.kw));
    if (acState.from) rows = rows.filter(r => r.period >= acState.from);
    if (acState.to) rows = rows.filter(r => r.period <= acState.to);
    if (acState.status) rows = rows.filter(r => acStatus(r) === acState.status);
    rows.sort((a, b) => { const c = typeof a[acState.sort.k] === 'number' ? a[acState.sort.k] - b[acState.sort.k] : String(a[acState.sort.k]).localeCompare(String(b[acState.sort.k])); return acState.sort.dir === 'asc' ? c : -c; });
    return rows;
  };
  const stTag = (s) => {
    const entry = acStatuses[s];
    return entry ? `<span class="tag ${entry.tag} dot">${entry.label}</span>` : '—';
  };

  function acActions(r) {
    const s = acStatus(r);
    const api = window.CarbonAPI || {};
    const admin = api.isAdmin && api.isAdmin();
    const fill = api.canWrite && api.canWrite();
    const canRev = api.canReview && api.canReview();
    const canApp = api.canApprove && api.canApprove();
    const btn = (attr, text, cls) => `<button class="btn btn-sm ${cls || ''}" ${attr}="${r.period}">${text}</button>`;
    const view = btn('data-view', '查看', 'btn-ghost');
    if (s === 'locked') return view + (admin ? btn('data-unlock', '解锁') : '');
    if (s === 'approved') return view + (admin ? btn('data-lock', '锁定', 'btn-primary') : '');
    if (s === 'reviewed') return view + (canApp ? btn('data-approve', '批准', 'btn-primary') : '');
    if (s === 'submitted') return view + (canRev ? btn('data-review', '复核', 'btn-primary') : '');
    if (s === 'calculated') return view + (fill ? btn('data-submit', '提交', 'btn-primary') + btn('data-calc', '重算') : '');
    return view + (s === 'draft' && fill ? btn('data-calc', '计算', 'btn-primary') : '');
  }

  function acTable() {
    const all = acFiltered();
    acState.page = Math.min(acState.page, Math.max(1, Math.ceil(all.length / acState.size)));
    const rows = all.slice((acState.page - 1) * acState.size, acState.page * acState.size);
    return `<div class="table-wrap"><table class="tb"><thead><tr>
      <th>核算日期</th>
      <th>状态</th>
      <th>温室气体量</th>
      <th>温室气体单位</th>
      <th>能源量</th>
      <th>能源单位</th>
      <th>核算标准</th><th>企业</th>
      <th style="width:120px">操作</th></tr></thead>
      <tbody>${rows.length ? rows.map(r => `<tr>
        <td><b>${r.period}</b><div class="small muted">${r.id} · ${r.calcVersion ? 'v' + r.calcVersion : '未核算'}</div></td>
        <td>${stTag(acStatus(r))}<div class="small muted">${({draft:'待核算',calculated:'待提交，重算生成新版本',submitted:'待复核',reviewed:'待批准',approved:'可锁定，锁定后禁止修改',locked:'修改需先申请解锁'})[acStatus(r)] || '待核实'}</div></td>
        <td class="num"><b>${num(r.total, 1)}</b></td><td>tCO₂e</td>
        <td class="num">${num(r.energy, 1)}</td><td>tce</td>
        <td><details><summary>GB/T 32151.9</summary>GB/T 32151.9-2024 工业其他行业</details></td>
        <td>${esc(DB.org.short)}</td>
        <td class="actions">${acActions(r)}</td>
      </tr>`).join('') : `<tr><td colspan="9"><div class="tb-empty">${icon('ledger')}<div>没有匹配的核算记录</div><div class="small">试试清空筛选条件</div></div></td></tr>`}</tbody></table></div>
      ${pager(all.length, acState.page, acState.size)}`;
  }

  function acRefresh(host) {
    host.innerHTML = acTable();
    bindAc(host);
    syncBulk();
  }
  function syncBulk() {
    const n = acState.sel.size;
    const tip = $('#ac-sel'); if (tip) tip.textContent = '已选 ' + n + ' 项';
  }
  function bindAc(host) {
    const byPeriod = (p) => acState.rows.find(x => x.period === p) || {};
    host.querySelectorAll('[data-view]').forEach(b => b.onclick = () => acDetail(b.dataset.view));
    host.querySelectorAll('[data-calc]').forEach(b => b.onclick = async (e) => {
      const done = busy(e.currentTarget, '核算中');
      try {
        await CarbonAPI.request('POST', '/accounting-periods/' + b.dataset.calc + '/calculate');
        done(); toast('ok', '核算完成', b.dataset.calc);
        await CarbonAPI.refresh();
      } catch (err) { done(); toast('err', err.message); }
    });
    host.querySelectorAll('[data-submit]').forEach(b => b.onclick = async (e) => {
      const r = byPeriod(b.dataset.submit);
      const done = busy(e.currentTarget, '提交中');
      try {
        await CarbonAPI.request('POST', '/accounting-periods/' + r.period + '/submit', { version: r.version });
        done(); toast('ok', '提交成功', r.period);
        await CarbonAPI.refresh();
      } catch (err) { done(); toast('err', err.message); }
    });
    host.querySelectorAll('[data-review]').forEach(b => b.onclick = async (e) => {
      const r = byPeriod(b.dataset.review);
      const ok = await confirm({ title: '复核通过', content: `确认 ${r.period} 的计算结果与明细无误？复核后进入批准环节。`, okText: '复核通过' });
      if (!ok) return;
      const done = busy(e.currentTarget, '复核中');
      try {
        await CarbonAPI.request('POST', '/accounting-periods/' + r.period + '/review', { version: r.version });
        done(); toast('ok', '复核通过', r.period);
        await CarbonAPI.refresh();
      } catch (err) { done(); toast('err', err.message); }
    });
    host.querySelectorAll('[data-approve]').forEach(b => b.onclick = async (e) => {
      const r = byPeriod(b.dataset.approve);
      const ok = await confirm({ title: '批准', content: `批准 ${r.period} 的核算结果？批准后由管理员锁定。`, okText: '批准' });
      if (!ok) return;
      const done = busy(e.currentTarget, '批准中');
      try {
        await CarbonAPI.request('POST', '/accounting-periods/' + r.period + '/approve', { version: r.version });
        done(); toast('ok', '已批准', r.period);
        await CarbonAPI.refresh();
      } catch (err) { done(); toast('err', err.message); }
    });
    host.querySelectorAll('[data-lock]').forEach(b => b.onclick = async (e) => {
      const r = byPeriod(b.dataset.lock);
      const done = busy(e.currentTarget, '锁定中');
      try {
        await CarbonAPI.request('POST', '/accounting-periods/' + r.period + '/lock', { version: r.version });
        done(); toast('ok', '已锁定', r.period);
        await CarbonAPI.refresh();
      } catch (err) { done(); toast('err', err.message); }
    });
    host.querySelectorAll('[data-unlock]').forEach(b => b.onclick = () => {
      const r = byPeriod(b.dataset.unlock);
      modal({
        title: '解锁 · ' + r.period, width: 460,
        body: `<div class="field"><label class="req">解锁原因</label><textarea class="input" id="ac-reason" rows="3" placeholder="解锁会记入审计，请说明原因"></textarea><div class="err-msg"></div></div>
          <div class="small muted">${r.period} 解锁后重新开放，预算实际与预测可能暂缺，须重新核算并批准。历史报告保留原版本。</div>`,
        foot: `<button class="btn" data-close>取消</button><button class="btn btn-primary" id="ac-unlock-ok">确认解锁</button>`,
        onMount(wrap, close) {
          wrap.querySelector('#ac-unlock-ok').onclick = async (e) => {
            const reason = wrap.querySelector('#ac-reason').value.trim();
            if (!reason) { toast('err', '请填写解锁原因'); return; }
            const done = busy(e.currentTarget, '解锁中');
            try {
              await CarbonAPI.request('POST', '/accounting-periods/' + r.period + '/unlock', { version: r.version, reason });
              done(); close(); toast('ok', '已解锁', r.period);
              await CarbonAPI.refresh();
            } catch (err) { done(); toast('err', err.message); }
          };
        }
      });
    });
    bindPager(host, n => { acState.page = n; acRefresh(host); });
  }

  function acDetail(period) {
    CarbonAPI.request('GET', '/accounting-periods/' + period).then(v => {
      const lines = v.lines || [];
      const kpi = (label, value, unit) => `<div class="kpi"><div class="kpi-label">${esc(label)}</div>
        <div class="kpi-value">${esc(String(value == null ? '—' : value))}<small>${esc(unit)}</small></div></div>`;
      const body = `<div class="grid grid-4" style="margin-bottom:12px">
          ${kpi('范围一', num(v.scope1, 2), 'tCO₂e')}${kpi('范围二', num(v.scope2, 2), 'tCO₂e')}
          ${kpi('合计', num(v.total, 2), 'tCO₂e')}${kpi('核算版本', 'v' + (v.calcVersion || 0), '')}
        </div>
        <div class="table-wrap" style="max-height:400px;overflow:auto"><table class="tb"><thead><tr>
          <th>设备</th><th>范围</th><th class="num">活动数据</th><th>单位</th>
          <th class="num">排放因子</th><th>因子版本</th><th class="num">排放量(tCO₂e)</th>
        </tr></thead><tbody>${lines.length ? lines.map(l => `<tr>
          <td>${esc(l.deviceName || '')}</td><td>${esc(l.scopeType || '')}</td>
          <td class="num">${num(l.activity, 2)}</td><td>${esc(l.activityUnit || '')}</td>
          <td class="num">${num(l.factorValue, 4)}</td><td>${esc(l.factorVersion || '—')}</td>
          <td class="num"><b>${num(l.emission, 3)}</b></td></tr>`).join('')
          : '<tr><td colspan="7"><div class="tb-empty">该期间没有排放明细</div></td></tr>'}</tbody></table></div>
        <div class="small muted" style="margin-top:8px">状态：${acStatuses[acStatus(v)]?.label || '—'}　记录版本：${v.version}　锁定人：${esc(v.lockedBy || '—')}</div>`;
      modal({ title: '核算明细 · ' + period, width: 980, body, foot: `<button class="btn" data-close>关闭</button>` });
    }).catch(e => toast('err', e.message));
  }

  function acForm(rec) {
    const editing = !!rec;
    const now = new Date();
    const def = editing ? rec.period : `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    modal({
      title: editing ? '重算 · ' + def : '新建核算', width: 500,
      body: `<form id="ac-form">
        <div class="field" data-f="period"><label class="req">核算月份</label>${UI.formMonth('period', def)}<div class="err-msg"></div></div>
        <div class="small muted" style="margin-top:4px;line-height:1.7">系统按该月设备读数与已审核因子实时计算，生成新的核算版本；已锁定的期间不能重算。</div>
      </form>`,
      foot: `<button class="btn" data-close>取消</button><button class="btn btn-primary" id="ac-save">${editing ? '重新计算' : '开始核算'}</button>`,
      onMount(wrap, close) {
        UI.bindMonthPickers(wrap);
        const form = wrap.querySelector('#ac-form');
        wrap.querySelector('#ac-save').onclick = async (e) => {
          const period = new FormData(form).get('period');
          if (!period) { toast('err', '请选择核算月份'); return; }
          const done = busy(e.currentTarget, '核算中');
          try {
            await CarbonAPI.request('POST', '/accounting-periods/' + period + '/calculate');
            done(); close(); toast('ok', '核算完成', period);
            await CarbonAPI.refresh();
          } catch (err) { done(); toast('err', err.message); }
        };
      }
    });
  }

  route('/carbon-computation/calculation-complete/list', {
    title: '碳排放核算', group: '碳排放核算',
    render() {
      const linked = UI.linkedMonths();
      if (linked) Object.assign(acState, linked, {kw:'', status:'', page:1});
      acState.rows = DB.accounting.slice();
      return `<div class="page">
        <div class="page-head"><div><h1 class="page-title">碳排放核算</h1>
          <p class="page-desc">按核算期间归集范围一/范围二排放，提交后进入复核流程</p></div>
          <div class="page-actions">
          <button class="btn btn-primary" id="ac-new">${icon('plus', 15)} 选择月份并核算</button></div></div>
        <section class="card" style="margin-bottom:13px"><div class="card-body"><div class="filters">
          <div class="field" style="min-width:236px" data-acrange><label>核算日期</label>${UI.rangePicker({ mode: 'month', from: acState.from, to: acState.to, ph: '开始月份 ~ 结束月份' })}</div>
          <div class="field"><label for="ac-status">状态</label><select class="select" id="ac-status"><option value="">全部</option>${Object.entries(acStatuses).map(([value, entry]) =>
            `<option value="${value}" ${value === acState.status ? 'selected' : ''}>${entry.label}</option>`).join('')}</select></div>
          <div class="field"><label>&nbsp;</label><div class="toolbar"><button class="btn btn-primary" id="ac-search">查询</button><button class="btn" id="ac-reset">重置</button></div></div>
        </div></div></section>
        <section class="card"><div class="card-head"><h2 class="card-title">核算记录</h2>
          <span class="card-sub">共 ${acState.rows.length} 个期间</span></div>
          <div id="ac-table">${acTable()}</div></section>
      </div>`;
    },
    mount() {
      acState.sel.clear();
      bindAc($('#ac-table')); syncBulk();
      // 快照可能已过期：进入页面先按服务端最新状态校正一次（只读，不写）
      acSyncStatus();
      UI.bindRangePickers($('#view'));
      $('#ac-search').onclick = () => {
        const box = $('#view').querySelector('[data-acrange] [data-rp]');
        acState.from = box ? box.dataset.from || '' : ''; acState.to = box ? box.dataset.to || '' : '';
        acState.status = $('#ac-status').value;
        acState.page = 1; acRefresh($('#ac-table')); toast('ok', '查询完成', acFiltered().length + ' 条记录');
      };
      $('#ac-reset').onclick = () => {
        const box = $('#view').querySelector('[data-acrange] [data-rp]');
        if (box) { box.dataset.from = ''; box.dataset.to = ''; box.querySelector('input').value = ''; }
        $('#ac-status').value = '';
        if (UI.linkedMonths()) history.replaceState(history.state, '', '#' + state.route);
        acState.kw = ''; acState.from = ''; acState.to = ''; acState.status = ''; acState.page = 1; acState.sel.clear(); acRefresh($('#ac-table'));
      };
      $('#ac-new').onclick = () => acForm();
    }
  });

  /* ============ 用能与碳排放预算管理 ============ */
  function qChart(rows) {
    const w = 940, h = 260, pad = { l: 44, r: 16, t: 26, b: 46 };
    const max = niceMax(Math.max(...rows.flatMap(r => [r.total, r.next]), 1) * 1.08, 3);
    const gap = (w - pad.l - pad.r) / Math.max(rows.length, 1);
    const bw = Math.min(26, gap * 0.28);
    const y = v => pad.t + (h - pad.t - pad.b) * (1 - v / max);
    const grid = [0, 1, 2, 3].map(k => {
      const yy = pad.t + ((h - pad.t - pad.b) * k) / 3, v = max * (1 - k / 3);
      const lbl = v === 0 ? '0' : v >= 10000 ? (v / 10000).toFixed(1).replace(/\.0$/, '') + '万' : v.toFixed(0);
      return `<line x1="${pad.l}" y1="${yy}" x2="${w - pad.r}" y2="${yy}" stroke="#eef2f6"/>
        <text x="${pad.l - 8}" y="${yy + 4}" text-anchor="end" font-size="9.5" fill="#94a3b8">${lbl}</text>`;
    }).join('');
    const bars = rows.map((r, i) => {
      const cx = pad.l + gap * i + gap / 2;
      const a = `<rect x="${cx - bw - 3}" y="${y(r.total)}" width="${bw}" height="${h - pad.b - y(r.total)}" fill="#0f7a5a" rx="2"/>`;
      const b = r.next ? `<rect x="${cx + 3}" y="${y(r.next)}" width="${bw}" height="${h - pad.b - y(r.next)}" fill="#65a30d" rx="2"/>` : '';
      const t1 = r.total ? `<text x="${cx - bw / 2 - 3}" y="${y(r.total) - 4}" text-anchor="middle" font-size="9" fill="#475569">${r.total}</text>` : '';
      const t2 = r.next ? `<text x="${cx + bw / 2 + 3}" y="${y(r.next) - 4}" text-anchor="middle" font-size="9" fill="#475569">${r.next}</text>` : '';
      const lab = `<text x="${cx}" y="${h - pad.b + 16}" text-anchor="middle" font-size="9.5" fill="#94a3b8" transform="rotate(-24 ${cx} ${h - pad.b + 16})">配额 (${r.year}年)</text>`;
      return a + b + t1 + t2 + lab;
    }).join('');
    return `<div class="row small" style="gap:16px;margin-bottom:4px;justify-content:center">
        <span><i style="display:inline-block;width:10px;height:10px;border-radius:2px;background:#0f7a5a;margin-right:5px"></i>配额量</span>
        <span><i style="display:inline-block;width:10px;height:10px;border-radius:2px;background:#65a30d;margin-right:5px"></i>下年度配额量</span></div>
      <svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="配额图表">${grid}${bars}</svg>`;
  }

  const qTitle = '用能与碳排放预算管理';
  const qState = { custom: [], rows: null, loading: false, sel: new Set(), from: '', to: '', view: 'table' };
  const qRows = () => (qState.rows ? qState.rows : DB.quota.history.concat(qState.custom));

  route('/carbon-emission/quota/list', {
    title: qTitle, group: '预算管理',
    render() {
      const from = qState.from, to = qState.to;
      const rows = qRows().filter(r => (!from || r.year >= Number(from)) && (!to || r.year <= Number(to)));
      const sel = qState.sel;
      return `<div class="page">
        <div class="page-head"><div><h1 class="page-title">${qTitle}</h1>
          <p class="page-desc">按月对照用能、碳排放预算与实际，另行维护履约配额</p></div></div>
        <div class="toolbar" style="flex-wrap:wrap;margin-bottom:13px">
          ${[['forecast','滚动预测'],['filters','执行对比'],['adjustments','调整审批'],['scopes','预算分解'],['annual','年度履约配额']]
            .map(([key, title]) => `<button type="button" class="btn btn-sm" data-q-jump="${key}">${title}</button>`).join('')}
        </div>
        ${EnergyOperations.shell('budgets', '月度预算与执行对比')}

        <section class="card" style="margin-bottom:13px"><div class="card-head"><h2 class="card-title" data-budget-annual>年度履约配额</h2></div><div class="card-body"><div class="filters">
          <div class="field" style="min-width:236px" data-qrange><label>年度</label>${UI.rangePicker({ mode: 'year', from: from ? String(from) : '', to: to ? String(to) : '', ph: '开始年份 ~ 结束年份' })}</div>
          <div class="field"><label>&nbsp;</label><div class="toolbar">
            <button class="btn btn-primary" id="q-search">查询</button><button class="btn" id="q-reset">重置</button></div></div>
        </div></div></section>

        <section class="card"><div class="card-head">
          <div class="toolbar">
            <button class="btn btn-primary" id="q-new">${icon('plus', 15)} 新建</button>
            <button class="btn btn-danger" id="q-bulk" ${sel.size ? '' : 'disabled'}>批量删除${sel.size ? '（' + sel.size + '）' : ''}</button>
            <button class="btn" id="q-view">${icon('chart', 15)} ${qState.view === 'chart' ? '切换表格' : '切换图表'}</button>
          </div>
          <span class="card-sub right">已选 ${sel.size} 项</span></div>
          <div class="card-body" id="q-body">${qState.view === 'chart'
            ? `${qChart(rows.map(r => ({ year: r.year, total: r.total, next: r.next || (r.year === (DB.quota.year || thisYear()) ? DB.quota.next : 0) })))}
               <div class="between small" style="margin-top:6px"><span class="muted">共 ${rows.length} 条</span><span class="muted">每页 10 条</span></div>`
            : `<div class="table-wrap"><table class="tb"><thead><tr>
              <th style="width:34px"><input type="checkbox" data-q-all></th>
              <th>年度</th><th>配额量</th><th>配额量单位</th><th>下年度配额量</th><th>备注</th><th>企业</th><th style="width:130px">操作</th></tr></thead>
              <tbody>${rows.length ? rows.map(r => `<tr>
                <td><input type="checkbox" data-q-check="${r.year}" ${sel.has(String(r.year)) ? 'checked' : ''}></td>
                <td><b>${r.year}年</b></td><td class="num">${int(r.total)}</td><td>tCO₂e</td>
                <td class="num">${r.next ? int(r.next) : (r.year === (DB.quota.year || thisYear()) ? int(DB.quota.next) : '')}</td>
                <td>${r.note ? esc(r.note) : '<span class="muted">—</span>'}</td><td>${esc(DB.org.short)}</td>
                <td class="actions"><button class="btn btn-sm" data-q-edit="${r.year}">编辑</button>
                  <button class="btn btn-sm btn-ghost" data-q-del="${r.year}">删除</button></td></tr>`).join('')
                : `<tr><td colspan="8"><div class="tb-empty">${icon('wallet')}<div>暂无配额记录</div></div></td></tr>`}</tbody></table></div>
               ${pager(rows.length, 1, 10)}`}
          </div></section>
      </div>`;
    },
    mount(root) {
      root.querySelectorAll('[data-q-jump]').forEach(btn => btn.onclick = () => {
        const target = root.querySelector('[data-budget-' + btn.dataset.qJump + ']');
        if (!target) return toast('warn', '请先确认预算数据已加载');
        target.tabIndex = -1;
        target.focus({preventScroll:true});
        target.scrollIntoView({block:'start'});
      });
      EnergyOperations.mount(root.querySelector('[data-energy-operations="budgets"]'), 'budgets');
      if (!qState.rows && !qState.loading) {
        qState.loading = true;
        CarbonAPI.request('GET', '/quota-years').then(list => {
          qState.rows = list.map(q => ({
            dbId: q.id, year: q.quotaYear, total: q.totalQty, next: q.nextYearQty,
            note: q.note, version: q.version, used: q.used
          }));
          qState.loading = false; UI.render();
        }).catch(() => { qState.loading = false; });
      }
      const sel = qState.sel;
      const syncBulk = () => {
        const b = $('#q-bulk');
        if (b) { b.disabled = sel.size === 0; b.textContent = '批量删除' + (sel.size ? '（' + sel.size + '）' : ''); }
      };
      root.querySelectorAll('[data-q-check]').forEach(c => c.onchange = () => {
        c.checked ? sel.add(c.dataset.qCheck) : sel.delete(c.dataset.qCheck); syncBulk();
      });
      const all = root.querySelector('[data-q-all]');
      if (all) all.onchange = () => {
        root.querySelectorAll('[data-q-check]').forEach(c => {
          c.checked = all.checked;
          all.checked ? sel.add(c.dataset.qCheck) : sel.delete(c.dataset.qCheck);
        });
        syncBulk();
      };
      syncBulk();

      $('#q-view').onclick = () => { qState.view = qState.view === 'chart' ? 'table' : 'chart'; UI.render(); toast('ok', '已切换为' + (qState.view === 'table' ? '表格' : '图表') + '视图'); };
      UI.bindRangePickers($('#view'));
      $('#q-search').onclick = () => {
        const box = $('#view').querySelector('[data-qrange] [data-rp]');
        qState.from = box ? box.dataset.from || '' : ''; qState.to = box ? box.dataset.to || '' : '';
        sel.clear(); UI.render(); toast('ok', '查询完成');
      };
      $('#q-reset').onclick = () => {
        const box = $('#view').querySelector('[data-qrange] [data-rp]');
        if (box) { box.dataset.from = ''; box.dataset.to = ''; box.querySelector('input').value = ''; }
        qState.from = ''; qState.to = ''; sel.clear(); UI.render();
      };

      const openForm = (rec) => {
        const editing = !!rec;
        modal({ title: editing ? '编辑' : '添加', width: 720,
          body: `<form id="q-form">
            <div class="grid grid-2" style="gap:12px 14px">
              <div class="field" data-f="year"><label class="req">年度</label>
                <div class="pick" id="q-year-pick">
                  <input class="input" name="year" value="${editing ? rec.year : ''}" placeholder="选择年度" readonly>
                  <span class="pick-ico"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/></svg></span>
                  <div class="pick-pop" id="q-year-pop">
                    <div class="pick-head"><button type="button" data-dec="-1" aria-label="上一组">‹</button><b id="q-dec"></b><button type="button" data-dec="1" aria-label="下一组">›</button></div>
                    <div class="pick-grid" id="q-years"></div>
                  </div>
                </div>
                <div class="err-msg"></div></div>
              <div class="field"><label>备注</label><input class="input" name="note" placeholder="备注" value="${editing ? esc(rec.note || '') : ''}"></div>
              <div class="field" data-f="total"><label class="req">配额量</label>
                <div class="input-group"><input class="input" name="total" type="number" value="${editing ? rec.total : ''}" placeholder="配额量"><span class="unit">tCO₂e</span></div><div class="err-msg"></div></div>
              <div class="field"><label>下年度配额</label>
                <div class="input-group"><input class="input" name="next" type="number" value="${editing ? (rec.next || '') : ''}" placeholder="默认与本年配额量一致，可修改"><span class="unit">tCO₂e</span></div></div>
            </div>
          </form>`,
          foot: `<button class="btn" data-close>取消</button><button class="btn btn-primary" id="q-save">保存</button>`,
          onMount(wrap, close) {
            const form = wrap.querySelector('#q-form');
            const inp = form.querySelector('[name="year"]');
            const pop = wrap.querySelector('#q-year-pop'), grid = wrap.querySelector('#q-years'), decEl = wrap.querySelector('#q-dec');
            const setE = (n, m) => { const f = form.querySelector(`[data-f="${n}"]`); f.classList.toggle('error', !!m); f.querySelector('.err-msg').textContent = m || ''; };
            let ds = Math.floor((Number(inp.value) || thisYear()) / 10) * 10;
            const paint = () => {
              decEl.textContent = ds + ' – ' + (ds + 9);
              grid.innerHTML = Array.from({ length: 10 }, (_, i) => ds + i).map(y =>
                `<button type="button" data-y="${y}" class="${Number(inp.value) === y ? 'on' : ''}">${y}</button>`).join('');
              grid.querySelectorAll('[data-y]').forEach(b => b.onclick = () => {
                inp.value = b.dataset.y; pop.classList.remove('open'); setE('year', '');
              });
            };
            if (!editing) {
              inp.onclick = () => { paint(); pop.classList.toggle('open'); };
              wrap.querySelectorAll('[data-dec]').forEach(b => b.onclick = () => { ds += Number(b.dataset.dec) * 10; paint(); });
              wrap.addEventListener('click', e => { if (!e.target.closest('#q-year-pick')) pop.classList.remove('open'); });
            } else { inp.style.cursor = 'default'; }
            wrap.querySelector('#q-save').onclick = async (e) => {
              const d = Object.fromEntries(new FormData(form));
              let bad = false;
              const y = editing ? rec.year : Number(d.year), t = Number(d.total);
              setE('year', ''); setE('total', '');
              if (!editing && (!y || y < 2020 || y > 2100)) { setE('year', '年度 必填'); bad = true; }
              if (!editing && y && qRows().some(r => r.year === y)) { setE('year', '该年度已存在配额记录'); bad = true; }
              if (!t || t <= 0) { setE('total', '配额量 必填'); bad = true; }
              if (bad) return;
              const next = d.next ? Number(d.next) : t;
              const done = busy(e.currentTarget, '保存中');
              try {
                const body = { year: y, total: t, next, note: d.note || '' };
                if (editing) { body.version = rec.version; await CarbonAPI.request('PUT', '/quota-years/' + rec.dbId, body); }
                else await CarbonAPI.request('POST', '/quota-years', body);
                done(); close(); toast('ok', editing ? '配额已更新' : '配额年度已新增', String(y));
                await CarbonAPI.reloadQuiet();
              } catch (err) { done(); toast('err', err.message); }
            };
          } });
      };
      root.querySelectorAll('[data-q-edit]').forEach(b => b.onclick = () => {
        const y = Number(b.dataset.qEdit);
        openForm(qRows().find(r => r.year === y));
      });
      root.querySelectorAll('[data-q-del]').forEach(b => b.onclick = async () => {
        const y = Number(b.dataset.qDel);
        const ok = await confirm({ title: '删除配额', content: `确定删除 ${y} 年度配额记录？`, okText: '删除', danger: true });
        if (!ok) return;
        const row = qRows().find(r => r.year === y);
        try {
          await CarbonAPI.request('DELETE', '/quota-years/' + row.dbId);
          sel.delete(String(y)); toast('ok', '已删除', y + ' 年度');
          await CarbonAPI.reloadQuiet();
        } catch (err) { toast('err', err.message); }
      });
      $('#q-new').onclick = () => openForm(null);
      $('#q-bulk').onclick = async () => {
        const n = sel.size;
        const ok = await confirm({ title: '批量删除配额', content: `将删除 ${n} 条记录，确认？`, okText: '删除', danger: true });
        if (!ok) return;
        try {
          for (const row of qRows().filter(r => sel.has(String(r.year)))) {
            await CarbonAPI.request('DELETE', '/quota-years/' + row.dbId);
          }
          sel.clear(); toast('ok', '已删除 ' + n + ' 条');
          await CarbonAPI.reloadQuiet();
        } catch (err) { toast('err', err.message); }
      };
    }
  });

  /* ============ 碳足迹核算 ============ */
  const fpState = { pid: null, kw: '', from: '', to: '', boundary: '', sel: new Set() };

  route('/carbon-footprint/product-footprint/list', {
    title: '碳足迹核算', group: '碳足迹管理',
    render() {
      const list = DB.footprint || [];
      const kw = fpState.kw || '';
      const rows = list.filter(x => (!kw || (x.name + x.id).toLowerCase().includes(kw.toLowerCase())) && (!fpState.boundary || x.boundary === fpState.boundary) && (!fpState.from || String(x.date || '').slice(0, 7) >= fpState.from) && (!fpState.to || String(x.date || '').slice(0, 7) <= fpState.to));
      const p = rows.find(x => x.id === fpState.pid) || rows[0];
      const sel = fpState.sel;
      return `<div class="page">
        <div class="page-head"><div><h1 class="page-title">碳足迹核算</h1>
          <p class="page-desc">按功能单位核算产品生命周期碳足迹，支持阶段拆分与台账管理</p></div>
          <div class="page-actions">
            <button class="btn btn-primary" id="fp-new">${icon('plus', 15)} 新建</button></div></div>

        <section class="card" style="margin-bottom:13px"><div class="card-body"><div class="filters">
          <div class="field"><label>产品名称</label><input class="input" id="fp-kw" placeholder="输入名称/编号" value="${esc(kw)}"></div>
          <div class="field"><label>核算边界</label>${UI.selectMenu({ key: 'fp-boundary', options: ['全部', '摇篮到大门', '摇篮到坟墓'] })}</div>
          <div class="field"><label>核算日期</label>
            <div class="pick" id="fp-mpick">
              <input class="input" id="fp-period" value="${esc(fpState.from ? fpState.from + ' ~ ' + (fpState.to || '') : '')}" placeholder="选择月份范围" readonly>
              <span class="pick-ico"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/></svg></span>
              <div class="pick-pop floating" id="fp-mpop">
                <div class="pick-head"><button type="button" data-fmy="-1" aria-label="上一年">‹</button><b id="fp-my"></b><button type="button" data-fmy="1" aria-label="下一年">›</button></div>
                <div class="pick-grid months" id="fp-mgrid"></div>
              </div>
            </div></div>
          <div class="field"><label>&nbsp;</label><div class="toolbar">
            <button class="btn btn-primary" id="fp-search">查询</button><button class="btn" id="fp-reset">重置</button></div></div>
          <div class="field f-actions"><label>&nbsp;</label>
            <button class="btn btn-danger" id="fp-bulk" ${sel.size ? '' : 'disabled'}>批量删除${sel.size ? '（' + sel.size + '）' : ''}</button></div>
        </div></div></section>

        <div class="grid grid-main">
          <section class="card"><div class="card-head"><h2 class="card-title">产品清单</h2><span class="card-sub">共 ${rows.length} 个产品</span>
              <span class="small muted right">已选 ${sel.size} 项</span></div>
            <div class="table-wrap"><table class="tb"><thead><tr>
              <th style="width:34px"><input type="checkbox" data-fp-all></th>
              <th>产品名称</th><th>本批数量</th><th>产品单位</th><th>产品介绍</th><th>单位产品原足迹</th><th>碳足迹单位</th>
              <th>碳足迹日期</th><th>核算边界</th><th>备注</th><th>企业</th><th style="width:130px">操作</th></tr></thead>
              <tbody>${rows.map(x => `<tr class="${x.id === p?.id ? 'selected' : ''}" data-pick="${x.id}" style="cursor:pointer">
                <td><input type="checkbox" data-fp-check="${x.id}" ${sel.has(x.id) ? 'checked' : ''}></td>
                <td><b>${esc(x.name)}</b><div class="small muted">${x.id}</div></td>
                <td class="num">${int(x.qty)}</td><td>${x.unit}</td><td class="muted">—</td>
                <td class="num"><b>${x.footprint.toFixed(3)}</b></td><td>tCO₂e/${x.unit}</td>
                <td>${x.date}</td><td><span class="tag tag-info">${esc(x.boundary)}</span></td>
                <td>${x.remark ? esc(x.remark) : '<span class="muted">—</span>'}</td><td>${esc(DB.org.short)}</td>
                <td class="actions"><button class="btn btn-sm" data-fp-edit="${x.id}">编辑</button><button class="btn btn-sm btn-ghost" data-fp-del="${x.id}">删除</button></td></tr>`).join('')}
              </tbody></table></div>
          </section>

          <section class="card"><div class="card-head"><h2 class="card-title">阶段构成</h2><span class="card-sub">${p ? esc([p.name, p.id, p.date, p.boundary].join(' · ')) : '未选择产品'}</span></div>
            <div class="card-body">${p ? `
              ${[['原材料获取', p.stage.raw, '#0f7a5a'], ['运输', p.stage.transport, '#12a374'], ['生产制造', p.stage.make, '#f59e0b']].map(([n, v, c]) => `<div style="margin-bottom:11px">
                <div class="between small"><span>${n}</span><b class="mono">${Number(v || 0).toFixed(3)} tCO₂e</b></div>
                <div class="progress" style="margin-top:4px"><i style="width:${p.footprint ? (v / p.footprint * 100).toFixed(1) : 0}%;background:${c}"></i></div></div>`).join('')}
              <div class="hr"></div>
              <div class="between"><span class="muted">每 1 ${esc(p.unit)} 原足迹</span><b class="mono" style="font-size:16px">${Number(p.footprint || 0).toFixed(3)} tCO₂e</b></div>
              <div class="small muted" style="margin-top:6px">功能单位产品数量：${int(p.qty)} ${p.unit}</div>` : `<div class="tb-empty">${icon('chart')}<div>${list.length ? '当前筛选下没有产品足迹记录' : '还没有产品足迹数据'}</div></div>`}</div></section>
        </div>
        <section class="card" style="margin-top:13px">
          <div class="card-head"><h2 class="card-title">绿电绿证抵扣试算</h2></div>
          <div class="card-body" data-green-trial-result data-footprint-id="${p?.dbId || ''}" aria-live="polite">${p ? '正在读取试算…' : '请选择已核算的产品记录'}</div></section>
        <section class="card" style="margin-top:13px">
          <div class="card-head"><h2 class="card-title">绿电绿证凭证台账</h2></div>
          <div class="card-body" data-green-ledger aria-live="polite">正在读取凭证…</div></section>
      </div>`;
    },
    mount(root) {
      const sel = fpState.sel;
      GreenFootprint.mount(root, Number(root.querySelector('[data-green-trial-result]').dataset.footprintId));
      const syncBulk = () => {
        const b = $('#fp-bulk');
        if (b) { b.disabled = sel.size === 0; b.textContent = '批量删除' + (sel.size ? '（' + sel.size + '）' : ''); }
      };
      root.querySelectorAll('[data-pick]').forEach(tr => tr.onclick = (e) => {
        if (e.target.closest('button') || e.target.tagName === 'INPUT') return;
        fpState.pid = tr.dataset.pick; UI.render();
      });
      root.querySelectorAll('[data-fp-check]').forEach(c => c.onchange = () => {
        c.checked ? sel.add(c.dataset.fpCheck) : sel.delete(c.dataset.fpCheck);
        syncBulk();
      });
      const all = root.querySelector('[data-fp-all]');
      if (all) all.onchange = () => {
        root.querySelectorAll('[data-fp-check]').forEach(c => {
          c.checked = all.checked;
          all.checked ? sel.add(c.dataset.fpCheck) : sel.delete(c.dataset.fpCheck);
        });
        syncBulk();
      };
      syncBulk();

      const pInp = $('#fp-period'), pPop = $('#fp-mpop'), pGrid = $('#fp-mgrid'), pHead = $('#fp-my');
      if (pInp) {
        let ry = Number((fpState.to || fpState.from || thisMonth()).slice(0, 4));
        let from = fpState.from, to = fpState.to, first = true;
        const pad = n => String(n).padStart(2, '0');
        const paint = () => {
          pHead.textContent = ry + ' 年';
          pGrid.innerHTML = Array.from({ length: 12 }, (_, i) => {
            const m = pad(i + 1), v = ry + '-' + m;
            const cls = [from && to && v >= from && v <= to ? 'in' : '', v === from ? 'start' : '', v === to ? 'end' : ''].join(' ').trim();
            return `<button type="button" data-fm="${m}" class="${cls}">${i + 1}月</button>`;
          }).join('');
          pGrid.querySelectorAll('[data-fm]').forEach(b => b.onclick = (ev) => {
            ev.stopPropagation();
            const v = ry + '-' + b.dataset.fm;
            if (first) { from = v; to = ''; first = false; pInp.value = from + ' ~ '; pInp.dataset.from = from; delete pInp.dataset.to; }
            else {
              if (v < from) { to = from; from = v; } else to = v;
              first = true;
              pInp.value = from + ' ~ ' + to;
              pInp.dataset.from = from; pInp.dataset.to = to;
              pPop.classList.remove('open');
            }
            paint();
          });
        };
        pInp.onclick = () => { if (!pPop.classList.contains('open')) { first = true; paint(); pPop.classList.add('open'); } else pPop.classList.remove('open'); };
        root.querySelectorAll('[data-fmy]').forEach(b => b.onclick = (ev) => { ev.stopPropagation(); ry += Number(b.dataset.fmy); paint(); });
        root.addEventListener('click', e => { if (!e.target.closest('#fp-mpick')) pPop.classList.remove('open'); });
        UI.bindSelects(root);
      }
      $('#fp-search').onclick = () => {
        fpState.kw = $('#fp-kw').value.trim();
        const bsel = root.querySelector('[data-filter="fp-boundary"]');
        fpState.boundary = bsel ? bsel.value : '';
        const el = $('#fp-period');
        fpState.from = el && el.dataset.from ? el.dataset.from : '';
        fpState.to = el && el.dataset.to ? el.dataset.to : '';
        UI.render(); toast('ok', '查询完成');
      };
      $('#fp-reset').onclick = () => { fpState.kw = ''; fpState.from = ''; fpState.to = ''; fpState.boundary = ''; sel.clear(); UI.resetSelects($('#view')); UI.render(); };
      $('#fp-kw').onkeydown = e => { if (e.key === 'Enter') $('#fp-search').click(); };
      $('#fp-bulk').onclick = async () => {
        const n = sel.size;
        const ok = await confirm({ title: '提示', content: '确定要删除选中项吗？', okText: '删除', danger: true });
        if (!ok) return;
        try {
          const targets = DB.footprint.filter(x => sel.has(x.id));
          for (const x of targets) await CarbonAPI.request('DELETE', '/footprints/' + x.dbId);
          sel.clear(); toast('ok', '已删除 ' + n + ' 条');
          await CarbonAPI.reloadQuiet();
        } catch (err) { toast('err', err.message); }
      };
      root.querySelectorAll('[data-fp-del]').forEach(b => b.onclick = async (e) => {
        e.stopPropagation();
        const x = DB.footprint.find(v => v.id === b.dataset.fpDel);
        const ok = await confirm({ title: '提示', content: '确定要删除选中项吗？', okText: '删除', danger: true });
        if (!ok) return;
        try {
          await CarbonAPI.request('DELETE', '/footprints/' + x.dbId);
          sel.delete(x.id); toast('ok', '已删除', x.name);
          await CarbonAPI.reloadQuiet();
        } catch (err) { toast('err', err.message); }
      });
      root.querySelectorAll('[data-fp-edit]').forEach(b => b.onclick = (e) => {
        e.stopPropagation();
        const x = DB.footprint.find(v => v.id === b.dataset.fpEdit);
        const y0 = String(x.date || (thisYear() + '-01-01')).slice(0, 4);
        modal({ title: '编辑', width: 680,
          body: `<form id="fpe-form">
            <div class="grid grid-2">
              <div class="field"><label>年度</label><select class="select" name="year">${yearOptions().map(y => `<option ${y === y0 ? 'selected' : ''}>${y}</option>`).join('')}</select></div>
              <div class="field"><label>产品</label><select class="select" name="name">${DB.products.map(pp => `<option ${pp.name === x.name ? 'selected' : ''}>${esc(pp.name)}</option>`).join('')}</select></div>
            </div>
            <div class="grid grid-2" style="margin-top:10px">
              <div class="field"><label>产品单位</label><input class="input" name="unit" value="${esc(x.unit)}" readonly></div>
              <div class="field"><label>产品产量</label><input class="input" name="qty" type="number" value="${x.qty}"></div>
            </div>
            <div class="grid grid-2" style="margin-top:10px">
              <div class="field"><label>碳足迹值</label><input class="input" name="footprint" value="${x.footprint}" readonly></div>
              <div class="field"><label>碳足迹单位</label><select class="select" name="fpUnit">${['tCO₂e/t', 'kgCO₂e/kg', 'gCO₂e/g', 'tCO₂e/万Nm³', 'tCO₂e/Nm³', 'tCO₂e/万个', 'kgCO₂e/个', 'tCO₂e/万件', 'kgCO₂e/件', 'tCO₂e/万m'].map(u => `<option ${u === (x.fpUnit || 'tCO₂e/' + x.unit) ? 'selected' : ''}>${u}</option>`).join('')}</select></div>
            </div>
            <div class="grid grid-2" style="margin-top:10px">
              <div class="field"><label>核算边界</label><select class="select" name="boundary">${['摇篮到大门', '摇篮到坟墓'].map(v => `<option ${v === (x.boundary || '摇篮到大门') ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
              <div class="field"><label>备注</label><input class="input" name="remark" value="${esc(x.remark || '')}" placeholder="选填"></div>
            </div></form>`,
          foot: `<button class="btn" data-close>取消</button><button class="btn btn-primary" id="fpe-save">保存</button>`,
          onMount(w, c) {
            w.querySelector('#fpe-save').onclick = async (e) => {
              const d = Object.fromEntries(new FormData(w.querySelector('#fpe-form')));
              if (!d.qty || Number(d.qty) <= 0) { toast('err', '参数验证错误，请仔细填写表单数据!'); return; }
              const done = busy(e.currentTarget, '保存中');
              const mmdd = String(x.date || '').slice(4, 10) || '-01-01';
              const date = (d.year || y0) + mmdd;
              try {
                const st = x.stage || {};
                await CarbonAPI.request('PUT', '/footprints/' + x.dbId, {
                  productId: x.productId || null, name: d.name, unit: d.unit || x.unit,
                  qty: Number(d.qty), footprint: Number(d.footprint || x.footprint || 0) || 0.0001,
                  date, boundary: d.boundary || x.boundary || '摇篮到大门',
                  remark: d.remark || '',
                  stageRaw: st.raw == null ? null : Number(st.raw),
                  stageTransport: st.transport == null ? null : Number(st.transport),
                  stageMake: st.make == null ? null : Number(st.make),
                  version: x.version
                });
                done(); c(); toast('ok', '保存成功', d.name);
                await CarbonAPI.reloadQuiet();
              } catch (err) { done(); toast('err', err.message); }
            };
          } });
      });
      $('#fp-new').onclick = () => {
        const defYear = String(thisYear());
        modal({ title: '添加', width: 680,
          body: `<form id="fp-form">
            <div class="grid grid-2">
              <div class="field" data-f="year"><label class="req">年度</label>
                <select class="select" name="year">${yearOptions().map(y => `<option>${y}</option>`).join('')}</select><div class="err-msg"></div></div>
              <div class="field" data-f="name"><label class="req">产品</label>
                <select class="select" name="name">${DB.products.map(p => `<option>${esc(p.name)}</option>`).join('')}</select><div class="err-msg"></div></div>
            </div>
            <div class="grid grid-2" style="margin-top:10px">
              <div class="field" data-f="unit"><label class="req">产品单位</label><input class="input" name="unit" placeholder="如 吨"><div class="err-msg"></div></div>
              <div class="field" data-f="qty"><label class="req">产品产量</label><input class="input" name="qty" type="number" placeholder="如 5200"><div class="err-msg"></div></div>
            </div>
            <div class="grid grid-2" style="margin-top:10px">
              <div class="field" data-f="footprint"><label class="req">碳足迹值</label><input class="input" name="footprint" type="number" step="0.001" placeholder="如 1.842"><div class="err-msg"></div></div>
              <div class="field" data-f="fpUnit"><label class="req">碳足迹单位</label>
                <select class="select" name="fpUnit"><option>tCO₂e/t</option><option>kgCO₂e/kg</option><option>gCO₂e/g</option><option>tCO₂e/万Nm³</option><option>tCO₂e/Nm³</option><option>tCO₂e/万个</option><option>kgCO₂e/个</option><option>tCO₂e/万件</option><option>kgCO₂e/件</option><option>tCO₂e/万m</option></select><div class="err-msg"></div></div>
            </div>
            <div class="grid grid-2" style="margin-top:10px">
              <div class="field" data-f="boundary"><label class="req">核算边界</label>
                <select class="select" name="boundary"><option>摇篮到大门</option><option>摇篮到坟墓</option></select><div class="err-msg"></div></div>
              <div class="field"><label>备注</label><input class="input" name="remark" placeholder="选填"></div>
            </div></form>`,
          foot: `<button class="btn" data-close>取消</button><button class="btn btn-primary" id="fp-save">保存</button>`,
          onMount(wrap, close) {
            const form = wrap.querySelector('#fp-form');
            const setE = (n, m) => { const f = form.querySelector(`[data-f="${n}"]`); if (!f) return; f.classList.toggle('error', !!m); f.querySelector('.err-msg').textContent = m || ''; };
            form.querySelectorAll('input,select').forEach(i => i.oninput = () => setE(i.name, ''));
            wrap.querySelector('#fp-save').onclick = async (e) => {
              const d = Object.fromEntries(new FormData(form));
              let bad = false;
              if (!d.name) { setE('name', '产品 必填'); bad = true; }
              if (!d.unit || !d.unit.trim()) { setE('unit', '产品单位 必填'); bad = true; }
              if (!d.qty || Number(d.qty) <= 0) { setE('qty', '产品产量 必填'); bad = true; }
              if (!d.footprint || Number(d.footprint) <= 0) { setE('footprint', '碳足迹值 必填'); bad = true; }
              if (bad) { toast('err', '参数验证错误，请仔细填写表单数据!'); return; }
              const done = busy(e.currentTarget, '保存中');
              const fp = Number(d.footprint);
              try {
                const prod = (DB.products || []).find(x => x.name === d.name);
                await CarbonAPI.request('POST', '/footprints', {
                  productId: prod ? prod.dbId : null, name: d.name, unit: d.unit,
                  qty: Number(d.qty), footprint: fp, date: d.year + '-01-01',
                  boundary: d.boundary,
                  remark: d.remark || '',
                  stageRaw: Math.round(fp * 0.61 * 1000) / 1000,
                  stageTransport: Math.round(fp * 0.11 * 1000) / 1000,
                  stageMake: Math.round(fp * 0.28 * 1000) / 1000
                });
                done(); close(); toast('ok', '保存成功', d.name);
                await CarbonAPI.reloadQuiet();
              } catch (err) { done(); toast('err', err.message); }
            };
          } });
      };
    }
  });

  /* ============ 报告三页（共用生成流程） ============ */
  const REPORT_DEF = {
    emission: {
      path: '/carbon-report/calculation-report/query', title: '碳排放报告', group: '报告查询',
      desc: '按期间汇总范围一/二排放，含活动数据与因子明细',
      analysis: '/analysis/carbon-emission',
    },
    energy: {
      path: '/carbon-report/energy-utilization-report/query', title: '能源消费量和强度计算', group: '能碳分析',
      desc: '核对综合能耗、单位产品、单位产值和单位增加值综合能耗及计算依据',
      analysis: '/analysis/energy-intensity',
    },
    footprint: {
      path: '/carbon-report/product-footprint-report/query', title: '产品碳足迹报告', group: '报告查询',
      desc: '按记录生成原足迹报告，不含内部绿电绿证试算',
      analysis: '/analysis/footprint',
    },
  };

  function lastClosedDay() {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 0);
  }

  function reportPeriod() {
    const rp = document.querySelector('#view [data-rp]');
    const to = rp && rp.dataset.to ? rp.dataset.to : localDate(lastClosedDay());
    return to.slice(0, 7);
  }

  function reportFootprint() {
    const sel = document.querySelector('#view #r-product');
    const year = document.querySelector('#view #r-year')?.value;
    return (DB.footprint || []).find(f => String(f.dbId) === sel?.value && (!year || f.date?.startsWith(year + '-'))) || null;
  }

  function reportScope(kind) {
    if (kind === 'footprint') {
      const fp = reportFootprint();
      return fp ? [fp.name, fp.id, fp.date, fp.boundary, 'tCO₂e/' + fp.unit,
        fp.missingStages?.length ? '缺少阶段数据 ' + fp.missingStages.join('、') : '三阶段已登记'].join(' · ')
        : '请选取与年份一致的产品记录后生成，每份报告仅含一条记录。';
    }
    const period = reportPeriod();
    const row = DB.accounting.find(r => r.period === period);
    return '查询按整月汇总。生成报告取结束月 ' + period + ' · ' +
      (row ? (acStatuses[acStatus(row)]?.label || '状态待核实') + (row.calcVersion ? ' v' + row.calcVersion : '') : '暂无核算记录') +
      (kind === 'emission' ? '。因子以该版核算明细为准。' : '。');
  }

  const RPT_PALETTE = ['#0f7a5a', '#f59e0b', '#64748b', '#94a3b8', '#cbd5e1'];

  function liveKpis(v) {
    const k = v.kpis || [];
    if (!k.length) return '';
    return `<div class="grid grid-${Math.min(4, k.length)}" style="margin-bottom:13px">${k.map(x =>
      `<div class="kpi"><div class="kpi-label">${esc(x.label)}</div>
        <div class="kpi-value">${esc(String(x.value))}<small>${esc(x.unit || '')}</small></div>
        <div class="kpi-foot">${esc(x.foot || '')}</div></div>`).join('')}</div>`;
  }

  function liveTable(v) {
    if (!v.table) return '';
    const cols = v.table.columns || [], rows = v.table.rows || [];
    return `<div class="card-head"><h2 class="card-title">${esc(v.table.title || '明细')}</h2>
        <span class="card-sub">${rows.length} 行</span></div>
      <div class="table-wrap"><table class="tb"><thead><tr>${cols.map(c =>
        `<th class="${c.type === 'number' ? 'num' : ''}">${esc(c.label)}</th>`).join('')}</tr></thead>
        <tbody>${rows.length ? rows.map(r => `<tr>${cols.map(c =>
          `<td class="${c.type === 'number' ? 'num' : ''}">${esc(r[c.key] == null ? '—' : String(r[c.key]))}</td>`).join('')}</tr>`).join('')
          : `<tr><td colspan="${cols.length || 1}"><div class="tb-empty">该区间没有数据</div></td></tr>`}</tbody></table></div>`;
  }

  function liveCharts(v) {
    const list = (v.series || []).filter(x => (x.values || []).length);
    const cols = (v.table && v.table.columns) || [], rows = (v.table && v.table.rows) || [];
    const nameKey = (cols[0] || {}).key;
    const prefer = ['tce', 'emission', 'value', 'amount', 'qty'];
    const nums = cols.filter(c => c.type === 'number' && c.key !== 'share');
    const numCol = prefer.map(k => nums.find(c => c.key === k)).find(Boolean) || nums[0];
    const bars = numCol ? rows.filter(r => r.fuel !== '合计' && r[numCol.key] != null).slice(0, 8).map(r => ({ name: String(r[nameKey] == null ? '' : r[nameKey]), value: Number(r[numCol.key]) || 0, color: '#0f7a5a' })) : [];
    let html = liveKpis(v);
    if (list[0]?.name === '阶段构成') {
      const s = list[0];
      return html + `<section class="card"><div class="card-head"><h2 class="card-title">阶段构成</h2>
        <span class="card-sub">当前记录 · ${esc(s.unit)}</span></div><div class="card-body">${hbar(s.labels.map((name, i) =>
        ({ name, value: s.values[i], color: RPT_PALETTE[i] })), '')}</div></section>`;
    }
    if (new Set(list.map(s => s.unit)).size > 1) {
      return html + list.map((s, i) => `<section class="card"><div class="card-head">
        <h2 class="card-title">${esc(s.name)} · 月度趋势</h2><span class="card-sub">${esc(s.unit || '单位待核实')}</span></div>
        <div class="card-body">${multiLine(s.labels, [{ name: s.name, color: RPT_PALETTE[i % 5], values: s.values }])}</div></section>`).join('');
    }
    if (list.length) {
      const labels = list[0].labels || [];
      html += `<div class="grid grid-2" style="margin-bottom:13px">
        <section class="card"><div class="card-head"><h2 class="card-title">月度趋势</h2><span class="card-sub">${esc(list[0].unit || '')}</span></div>
          <div class="card-body">${multiLine(labels, list.slice(0, 4).map((x, i) => ({ name: x.name, color: RPT_PALETTE[i % 5], values: x.values })))}</div></section>
        ${bars.length ? `<section class="card"><div class="card-head"><h2 class="card-title">构成</h2><span class="card-sub">${esc(numCol.label)}</span></div>
          <div class="card-body">${hbar(bars, '')}</div></section>` : ''}
      </div>`;
    }
    return html;
  }

  function generateFlow(kind) {
    const label = REPORT_DEF[kind].title;
    const period = kind === 'footprint' ? null : reportPeriod();
    const steps = ['校验数据完整性', '渲染图表与明细', '合成 PDF 文件'];
    let closed = false;
    const m = modal({
      title: '生成 · ' + label + (period ? ' · ' + period : ''), width: 520,
      body: `<div class="between" style="margin-bottom:9px"><span class="small muted" id="gs">准备中…</span><b class="mono" id="gp">0%</b></div>
        <div class="progress"><i id="gb" style="width:0%"></i></div>
        <div class="stack" style="margin-top:14px" id="gsteps">${steps.map((s, i) => `<div class="row small" data-step="${i}" style="color:var(--ink-400)">
          <span class="spin" style="display:none;width:12px;height:12px;border:2px solid var(--brand-500);border-right-color:transparent;border-radius:50%"></span>
          <span class="dotmark" style="width:16px;height:16px;border-radius:50%;border:1.5px solid var(--line-strong);display:grid;place-items:center;font-size:10px">${i + 1}</span>${s}</div>`).join('')}</div>
        <div id="gres" style="margin-top:14px"></div>`,
      foot: `<button class="btn" data-close id="gclose">取消</button>`,
      onClose() { closed = true; }
    });
    const bar = m.el.querySelector('#gb'), pct = m.el.querySelector('#gp'), stepEl = m.el.querySelector('#gs');
    const host = m.el.querySelector('#gsteps'), res = m.el.querySelector('#gres'), closeBtn = m.el.querySelector('#gclose');
    const setStep = (i, st) => {
      const row = host.querySelector(`[data-step="${i}"]`); if (!row) return;
      const spin = row.querySelector('.spin'), mark = row.querySelector('.dotmark');
      if (st === 'run') { spin.style.display = 'inline-block'; mark.style.display = 'none'; row.style.color = 'var(--ink-700)'; }
      if (st === 'ok') { spin.style.display = 'none'; mark.style.display = 'grid'; mark.textContent = '✓'; mark.style.borderColor = 'var(--ok-600)'; mark.style.color = 'var(--ok-600)'; row.style.color = 'var(--ink-700)'; }
      if (st === 'fail') { spin.style.display = 'none'; mark.style.display = 'grid'; mark.textContent = '!'; mark.style.borderColor = 'var(--danger-600)'; mark.style.color = 'var(--danger-600)'; row.style.color = 'var(--danger-600)'; }
    };
    const finish = (meta) => {
      bar.style.width = '100%'; pct.textContent = '100%'; stepEl.textContent = '已完成';
      const sha = meta.sha256 ? `　指纹 ${String(meta.sha256).slice(0, 12)}…` : '';
      res.innerHTML = `<div style="background:var(--ok-100);border:1px solid #bfe6cb;border-radius:10px;padding:12px">
        <div style="font-weight:650;color:var(--ok-600)">报告已生成</div>
        <div class="small">${esc(meta.fileName || label)}${esc(sha)}</div>
        <div class="row" style="margin-top:9px"><button class="btn btn-sm btn-primary" id="gopen">下载 PDF</button></div></div>`;
      res.querySelector('#gopen').onclick = async (e) => {
        if (!meta.id) { toast('warn', '报告文件尚未就绪，请稍后重试'); return; }
        const b = busy(e.currentTarget, '下载中');
        try { await CarbonAPI.download('/reports/' + meta.id + '/download'); b(); }
        catch (err) { b(); toast('err', err.message); }
      };
      closeBtn.textContent = '完成';
      toast('ok', '报告生成成功', meta.fileName || label);
      setTimeout(() => CarbonAPI.reloadQuiet(), 300);
    };
    (async () => {
        setStep(0, 'run'); stepEl.textContent = steps[0]; await sleep(180); setStep(0, 'ok');
        setStep(1, 'run'); stepEl.textContent = steps[1];
        bar.style.width = '55%'; pct.textContent = '55%';
        let meta;
        try {
          const fp = kind === 'footprint' ? reportFootprint() : null;
          if (kind === 'footprint' && !fp) throw new Error((DB.footprint || []).length ? '请先选择要生成报告的产品' : '还没有产品足迹记录，无法生成');
          meta = await CarbonAPI.request('POST', '/reports', {
            type: kind === 'emission' ? 'carbon' : kind,
            period,
            footprintId: fp ? fp.dbId : null
          });
        } catch (err) {
          setStep(1, 'fail'); stepEl.textContent = '生成失败';
          if (closed) return;
          res.innerHTML = `<div role="alert" style="background:var(--danger-100);border:1px solid #f3c7c7;border-radius:10px;padding:12px">
            <div style="font-weight:650;color:var(--danger-600)">${esc(err.message)}</div></div>`;
          closeBtn.textContent = '关闭';
          return;
        }
        if (closed) return;
        setStep(1, 'ok'); setStep(2, 'run'); stepEl.textContent = steps[2];
        bar.style.width = '86%'; pct.textContent = '86%'; await sleep(280);
        if (closed) return;
        setStep(2, 'ok');
        finish(meta || {});
    })();
  }

  /* ---- 报告页图表助手 ---- */
  function donutC(items, centerTop, centerMain, size = 176) {
    const total = items.reduce((s, i) => s + i.value, 0) || 1;
    const r = 64, c = 2 * Math.PI * r;
    let acc = 0;
    const arcs = items.filter(it => it.value > 0).map(it => {
      const len = (it.value / total) * c;
      if (len < 3.2) { acc += len; return ''; }
      const seg = `<circle cx="88" cy="88" r="${r}" fill="none" stroke="${it.color}" stroke-width="18"
        stroke-dasharray="${len - 2.5} ${c - len + 2.5}" stroke-dashoffset="${-acc}" stroke-linecap="butt"><title>${it.name} ${it.value}%</title></circle>`;
      acc += len; return seg;
    }).join('');
    return `<svg viewBox="0 0 176 176" width="${size}" height="${size}" role="img" aria-label="构成">
      <circle cx="88" cy="88" r="${r}" fill="none" stroke="#f1f5f9" stroke-width="18"/>
      <g transform="rotate(-90 88 88)">${arcs}</g>
      <text x="88" y="76" text-anchor="middle" font-size="10.5" fill="#64748b">${esc(centerTop)}</text>
      <text x="88" y="96" text-anchor="middle" font-size="17" font-weight="700" fill="#0f172a">${esc(centerMain.split(' ')[0])}</text>
      <text x="88" y="112" text-anchor="middle" font-size="10" fill="#94a3b8">${esc(centerMain.split(' ').slice(1).join(' '))}</text></svg>`;
  }

  function hbar(rows, unit = '') {
    const w = 660, rowH = 30, pad = { l: 104, r: 130, t: 6, b: 18 };
    const h = pad.t + pad.b + rows.length * rowH;
    const max = Math.max(...rows.map(r => Math.abs(r.value))) || 1;
    return `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="横向条形图">${rows.map((r, i) => {
      const y = pad.t + i * rowH + 5;
      const bw = Math.max(2, (Math.abs(r.value) / max) * (w - pad.l - pad.r));
      return `<g><text x="${pad.l - 10}" y="${y + 13}" text-anchor="end" font-size="10.5" fill="#64748b">${esc(r.name)}</text>
        <rect x="${pad.l}" y="${y}" width="${w - pad.l - pad.r}" height="16" rx="3" fill="#f1f5f9"/>
        <rect x="${pad.l}" y="${y}" width="${bw}" height="16" rx="3" fill="${r.color || '#0f7a5a'}"/>
        <text x="${pad.l + bw + 7}" y="${y + 12}" font-size="10.5" font-weight="600" fill="#0f172a">${num(r.value, 2)} ${esc(unit)}</text></g>`;
    }).join('')}</svg>`;
  }

  function multiLine(labels, series) {
    const w = 700, h = 200, pad = { l: 46, r: 14, t: 10, b: 24 };
    const max = niceMax(Math.max(...series.flatMap(s => s.values), 1) * 1.06, 3);
    const x = i => pad.l + (i * (w - pad.l - pad.r)) / Math.max(1, labels.length - 1);
    const y = v => pad.t + (h - pad.t - pad.b) * (1 - v / max);
    const grid = [0, 1, 2, 3].map(k => {
      const yy = pad.t + ((h - pad.t - pad.b) * k) / 3;
      const v = max * (1 - k / 3);
      return `<line x1="${pad.l}" y1="${yy}" x2="${w - pad.r}" y2="${yy}" stroke="#eef2f6"/>
        <text x="${pad.l - 7}" y="${yy + 4}" text-anchor="end" font-size="9.5" fill="#94a3b8">${v === 0 ? '0' : max >= 1000 ? (v / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : v.toFixed(1)}</text>`;
    }).join('');
    const paths = series.map(s => `<path d="${UI.linePath(s.values, x, y)}" fill="none" stroke="${s.color}" stroke-width="2"/>`).join('');
    const dots = series.map(s => s.values.map((v, i) => v == null ? '' : `<circle cx="${x(i)}" cy="${y(v)}" r="2.2" fill="${s.color}"/>`).join('')).join('');
    const xl = labels.map((l, i) => `<text x="${x(i)}" y="${h - 6}" text-anchor="middle" font-size="9.5" fill="#94a3b8">${esc(l)}</text>`).join('');
    const legend = `<div class="row small" style="gap:14px;margin-bottom:4px">${series.map(s => `<span><i style="display:inline-block;width:12px;height:3px;border-radius:2px;background:${s.color};margin-right:5px;vertical-align:middle"></i>${esc(s.name)}</span>`).join('')}</div>`;
    return `${legend}<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="折线图">${grid}${paths}${dots}${xl}</svg>`;
  }

  function treeTable5(cols, rows) {
    return `<div class="table-wrap"><table class="tb tree"><thead><tr>${cols.map(c => `<th class="${c.num ? 'num' : ''}">${esc(c.t)}</th>`).join('')}</tr></thead>
      <tbody>${rows.map(r => r.sum
        ? `<tr class="sum"><td><b>${esc(r.name)}</b></td><td colspan="${cols.length - 1}" class="num"><b>${esc(r.value)}</b></td></tr>`
        : `<tr><td><span style="display:inline-block;padding-left:${8 + (r.depth || 0) * 18}px">${r.children ? '<span class="caret" style="color:#94a3b8;margin-right:4px">▾</span>' : ''}${r.bold ? `<b>${esc(r.name)}</b>` : esc(r.name)}</span></td>
          ${cols.slice(1).map(c => `<td class="${c.num ? 'num' : ''}">${esc(r[c.k] ?? '—')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }


  function reportDateRange(kind) {
    const linked = UI.linkedMonths();
    if (!linked) {
      const end = lastClosedDay();
      return { from: end.getFullYear() + '-01-01', to: localDate(end) };
    }
    const [year, month] = linked.to.split('-').map(Number);
    return { from: linked.from + '-01', to: localDate(new Date(year, month, 0)) };
  }

  const RPT_FILTERS = (kind) => `<div class="filters rpt-filters">
    ${kind === 'footprint'
      ? `<div class="field" style="min-width:240px"><label>日期</label>${UI.selectMenu({ id: 'r-year', options: yearOptions() })}</div>`
      : `<div class="field" style="min-width:240px"><label>日期范围</label>${UI.rangePicker({ mode: 'date', ...reportDateRange(kind), ph: '开始日期 ~ 结束日期' })}</div>`}
    ${kind === 'footprint'
      ? `<div class="field" style="min-width:200px"><label>产品记录</label>${UI.selectMenu({ id: 'r-product', options: ['全部', ...(DB.footprint || []).map(f => ({ label: [f.name, f.date, f.id].join(' · '), value: f.dbId }))] })}</div>`
      : ''}
    <div class="field"><label>&nbsp;</label><div class="toolbar">
      <button class="btn btn-primary" id="r-query">查询</button>
      <button class="btn" id="r-reset">重置</button>
      <button class="btn btn-brand" id="r-gen">${icon('file', 15)} 生成报告</button>
    </div></div></div>`;


  /* 核算日期统计页签：趋势图 + 分析表 */
  function emissionByMonth(data) {
    const series = data.series || [];
    if (!series[0]?.labels?.length) return reportEmpty;
    return liveTable({ table: { title: '按月统计', columns: [{key:'period',label:'月份'},
      ...series.map((s, i) => ({key:i, label:s.name + '（' + s.unit + '）', type:'number'}))],
      rows: series[0].labels.map((period, i) => ({period, ...series.map(s => s.values[i])})) } });
  }

  function reportAnalysisPath(kind, page) {
    const query = new URLSearchParams();
    if (kind === 'footprint') {
      const year = page.querySelector('#r-year').value;
      const product = page.querySelector('#r-product').value;
      if (year) query.set('year', year);
      if (product) query.set('footprintId', product);
    } else {
      const { from, to } = page.querySelector('[data-rp]').dataset;
      if (from && to) {
        query.set('from', from.slice(0, 7));
        query.set('to', to.slice(0, 7));
      }
    }
    const suffix = query.toString();
    return REPORT_DEF[kind].analysis + (suffix ? '?' + suffix : '');
  }

  function hasReportData(v) {
    if (v?.table?.rows?.some(row => row.fuel !== '合计')) return true;
    // 能耗与排放接口在没有明细时仍会返回零值趋势和合计行。
    if (v?.series?.some(series => series.values?.some(value => Number(value)))) return true;
    return !v?.table && !v?.series?.length && !!v?.kpis?.length;
  }

  const reportLoading = '<div class="card-body"><div class="tb-empty" role="status">数据加载中…</div></div>';
  const reportEmpty = '<div class="card-body"><div class="tb-empty" role="status">当前条件下暂无数据</div></div>';

  Object.entries(REPORT_DEF).forEach(([kind, def]) => {
    route(def.path, {
      title: def.title, group: def.group,
      render() {
        const hist = DB.reports.filter(r => r.kind === kind);
        const tabs = kind === 'emission' ? `<div class="tabs" id="r-tabs" style="margin:0 0 12px">
          <button data-rtab="0" class="active">核算数据统计</button><button data-rtab="1">核算日期统计</button></div>` : '';
        const canDelete = (CarbonAPI.me() && CarbonAPI.me().role === 'admin');
        const histCard = `<section class="card" style="margin-top:13px"><div class="card-head">
            <h2 class="card-title">报告历史</h2><span class="card-sub">${hist.length} 份</span>
            <button class="btn btn-sm right" id="r-bundle">${icon('download', 14)} 打包 ZIP</button></div>
          ${hist.length ? `<div class="table-wrap"><table class="tb"><thead><tr>
              <th>报告名称</th><th>期间</th><th>大小</th><th>生成时间</th><th style="width:150px">操作</th></tr></thead>
            <tbody>${hist.map(r => `<tr><td>${esc(r.name)}</td><td>${esc(r.period || '—')}${r.calcVersion ? ' · 生成 v' + r.calcVersion + ' / 当前 ' + (DB.accounting.find(a => a.period === r.period)?.calcVersion ? 'v' + DB.accounting.find(a => a.period === r.period).calcVersion : '—') : ''}</td>
              <td>${esc(r.size || '—')}</td><td>${esc(r.at || '—')}</td>
              <td class="actions"><button class="btn btn-sm btn-ghost" data-report-view="${r.dbId || ''}" ${r.dbId ? '' : 'disabled'}>查看</button><button class="btn btn-sm btn-ghost" data-dl="${r.dbId || ''}">下载</button>
              ${canDelete ? `<button class="btn btn-sm" data-del-rpt="${r.dbId || ''}">删除</button>` : ''}</td></tr>`).join('')}</tbody></table></div>`
            : `<div class="card-body"><div class="tb-empty">${icon('file')}<div>还没有生成过报告</div><div class="small">点右上角「生成报告」按当前期间合成 PDF</div></div></div>`}</section>`;

        return `<div class="page${kind === 'energy' ? ' intensity-page' : ''}">
          <div class="page-head"><div><h1 class="page-title">${def.title}</h1><p class="page-desc">${def.desc}</p></div></div>
          <section class="card" style="margin-bottom:13px"><div class="card-body">${RPT_FILTERS(kind)}<p class="small muted" id="r-scope" aria-live="polite"></p></div></section>
          ${tabs}
          <div id="r-charts"></div>
          <section class="card"><div id="r-main" aria-live="polite">${reportLoading}</div></section>
          ${histCard}
        </div>`;
      },
      mount(root) {
        const updateScope = () => { root.querySelector('#r-scope').textContent = '当前查询预览 · ' + reportScope(kind); };
        UI.bindRangePickers(root, updateScope);
        UI.bindSelects(root, updateScope);
        updateScope();
        const page = root.querySelector('.page');
        const charts = page.querySelector('#r-charts');
        const main = page.querySelector('#r-main');
        let tab = '0';
        let requestId = 0;
        let result = { main: reportLoading };
        const paint = () => {
          charts.hidden = tab === '1';
          charts.innerHTML = result.charts || '';
          main.innerHTML = tab === '1' && result.data ? emissionByMonth(result.data) : result.main;
          if (kind === 'energy' && result.data) {
            EnergyIntensity.bind(main, result.data, () => load(result.path));
          }
          const retry = main.querySelector('[data-report-retry]');
          if (retry) retry.onclick = () => load(result.retryPath);
        };
        const load = async (path) => {
          const id = ++requestId;
          const current = () => id === requestId && page.isConnected && state.route === def.path;
          result = { main: reportLoading };
          paint();
          try {
            const data = await CarbonAPI.request('GET', path);
            if (current() && kind === 'energy' && data.months?.some(m => m.locked) &&
                (state.pages || []).some(code => code === '*' || code === 'accounting.list')) {
              const periods = await CarbonAPI.request('GET', '/accounting-periods').catch(() => []);
              const states = new Map((Array.isArray(periods) ? periods : []).map(r => [r.period, r.status]));
              data.months.forEach(m => { m.accountingStatus = states.get(m.period); });
            }
            if (!current()) return false;
            result = kind === 'energy' ? { ...EnergyIntensity.render(data), data, path } : hasReportData(data)
              ? { charts: liveCharts(data), main: liveTable(data), data }
              : { main: reportEmpty };
          } catch (e) {
            if (!current()) return false;
            result = { main: `<div class="card-body"><div class="tb-empty">
              <div role="alert">报告数据加载失败<div class="small muted">${esc(e.message || '请稍后重试')}</div></div>
              <button class="btn btn-sm" style="margin-top:8px" data-report-retry>重试</button>
            </div></div>`, retryPath: path };
          }
          paint();
          return !result.retryPath;
        };
        $('#r-gen').onclick = () => generateFlow(kind);
        $('#r-query').onclick = async () => {
          updateScope();
          if (await load(reportAnalysisPath(kind, page))) toast('ok', '查询完成');
        };
        $('#r-reset').onclick = () => {
          if (kind !== 'footprint' && UI.linkedMonths()) history.replaceState(history.state, '', '#' + def.path);
          toast('ok', '已重置条件'); UI.render();
        };
        const bundleBtn = $('#r-bundle');
        if (bundleBtn) bundleBtn.onclick = async (e) => {
          const done = busy(e.currentTarget, '打包中');
          try {
            const type = kind === 'emission' ? 'carbon' : kind;
            await CarbonAPI.download('/reports/bundle?type=' + type + '&period=' + reportPeriod());
            done();
          } catch (err) { done(); toast('err', err.message); }
        };
        load(reportAnalysisPath(kind, page));
        const tb = $('#r-tabs');
        if (tb) {
          tb.querySelectorAll('[data-rtab]').forEach(b => b.onclick = () => {
            tb.querySelectorAll('[data-rtab]').forEach(x => x.classList.toggle('active', x === b));
            tab = b.dataset.rtab;
            paint();
            toast('ok', '已切换至' + b.textContent.trim());
          });
        }
        root.querySelectorAll('[data-report-view]').forEach(b => b.onclick = () => {
          const r = DB.reports.find(item => item.kind === kind && String(item.dbId) === b.dataset.reportView);
          if (!r) return toast('warn', '报告不存在，请刷新');
          const files = [UI.attachments.report({ id: r.dbId, name: r.name + '.pdf' })];
          UI.modal({ title: '查看 · 历史报告',
            body: `<p>期间 · ${esc(r.period || '—')}　生成时间 · ${esc(r.at || '—')}</p>
              <p>文件大小 · ${esc(r.size || '—')}　核算版本 · ${esc(r.calcVersion ?? '—')}</p>${UI.attachments.list(files)}`,
            foot: '<button class="btn" data-close>关闭</button>',
            onMount: wrap => UI.attachments.bind(wrap, files) });
        });
        root.querySelectorAll('[data-dl]').forEach(b => b.onclick = async (e) => {
          if (!b.dataset.dl) { toast('warn', '该报告缺少文件标识，无法下载'); return; }
          const done = busy(e.currentTarget, '下载中');
          try { await CarbonAPI.download('/reports/' + b.dataset.dl + '/download'); done(); }
          catch (err) { done(); toast('err', err.message); }
        });
        root.querySelectorAll('[data-del-rpt]').forEach(b => b.onclick = async () => {
          if (!b.dataset.delRpt) return;
          const ok = await confirm({ title: '删除报告', content: '删除后 PDF 不可恢复，确认删除？', okText: '删除', danger: true });
          if (!ok) return;
          try { await CarbonAPI.request('DELETE', '/reports/' + b.dataset.delRpt); toast('ok', '已删除'); await CarbonAPI.reloadQuiet(); }
          catch (err) { toast('err', err.message); }
        });
        root.querySelectorAll('[data-retry]').forEach(b => b.onclick = () => { state.demoReportFail = false; generateFlow(kind); });
      }
    });
  });

  /* ============ 设备管理（树 + 台账） ============ */
  const deviceEnergyTypes = ['外购电力', '天然气', '外购蒸汽', '柴油', '汽油', '其他'];
  const deviceStatuses = [['online', '在线'], ['offline', '离线']];
  const devicePageSize = 10;
  const deviceRoute = '/carbon-facility/device/list';
  const devState = { node: 'F1', kw: '', energy: '', status: '', page: 1, sel: new Set() };
  let deviceList;
  function deviceListForSnapshot() {
    const user = CarbonAPI.me();
    if (!deviceList || deviceList.user !== user || deviceList.snapshot !== DB.devices) {
      if (!deviceList || deviceList.user !== user) {
        Object.assign(devState, { node: 'F1', kw: '', energy: '', status: '', page: 1 });
      }
      devState.sel.clear();
      deviceList = { user, snapshot: DB.devices, rows: null, error: '', loading: false };
    }
    return deviceList;
  }

  const deviceRow = d => ({
    id: String(d.id), dbId: d.id, name: d.name, code: d.code,
    type: d.deviceType || '—', level: d.level || '—', energy: d.energyType,
    unit: d.unit, status: d.status || 'unknown', disabled: !!d.disabled,
    facility: d.facilityName || '—', facilityId: d.facilityId,
    remark: d.remark, version: d.version
  });

  // 台账包含禁用设备，业务快照仍只提供可参与业务的设备。
  async function loadDeviceRows(list) {
    list.loading = true;
    try {
      const rows = await CarbonAPI.request('GET', '/devices?includeDisabled=true');
      list.rows = rows.map(deviceRow);
      list.error = '';
    } catch (e) {
      list.error = e.message || '请稍后重试';
    } finally {
      list.loading = false;
    }
    if (list === deviceList && list.snapshot === DB.devices && list.user === CarbonAPI.me()
        && UI.state.route === deviceRoute) await UI.render();
  }

  async function refreshDeviceData() {
    const user = CarbonAPI.me();
    let snapshotError;
    try { await CarbonAPI.refreshSnapshot(); }
    catch (e) { snapshotError = e.message; }
    if (user !== CarbonAPI.me()) return false;

    // 已保存的操作必须触发新查询，避免复用写入前尚未完成的请求。
    const list = deviceList = { ...deviceListForSnapshot(), loading: false };
    await loadDeviceRows(list);
    if (snapshotError || list.error) {
      toast('warn', '刷新设备数据失败', snapshotError || list.error);
      return false;
    }
    return true;
  }

  const findNode = (id) => (DB.facilities || []).find(n => n.id === id) || null;
  const nodeDevices = (all) => {
    if (devState.node === 'all') return all;
    const names = new Set();
    const walk = (n) => { if (!n) return; names.add(n.name); (n.children || []).forEach(walk); };
    walk(findNode(devState.node));
    return names.size ? all.filter(d => names.has(d.facility)) : all;
  };

  const flatFacilities = () => {
    const out = [];
    const walk = (nodes) => (nodes || []).forEach(n => {
      out.push({ dbId: n.dbId, name: n.name, code: n.code, inactive: n.inactive });
      if (n.children) walk(n.children);
    });
    walk(DB.facilities);
    return out;
  };

  function deviceForm(d) {
    const editing = !!d;
    const currentFacilityId = d?.facilityId;
    const facs = flatFacilities().filter(f => !f.inactive || f.dbId === currentFacilityId);
    if (currentFacilityId != null && !facs.some(f => f.dbId === currentFacilityId)) {
      facs.unshift({ dbId: currentFacilityId, name: d.facility });
    }
    const selectedFacilityId = editing ? currentFacilityId : facs[0]?.dbId;
    const cur = editing ? d : { level: '主要用能设备', type: '电表', energy: '外购电力', status: 'online' };
    const energyOptions = cur.energy && !deviceEnergyTypes.includes(cur.energy) ? [...deviceEnergyTypes, cur.energy] : deviceEnergyTypes;
    modal({
      title: editing ? '编辑设备' : '添加设备', width: 760,
      body: `<form id="de-form">
        <div class="field"><label>所属设施</label><select class="select" name="facility">
          ${selectedFacilityId == null ? '<option value="0">—</option>' : ''}${facs.map(f =>
          `<option value="${f.dbId}" ${f.dbId === selectedFacilityId ? 'selected' : ''}>${esc(f.name)}${f.inactive ? '（已禁用）' : ''}</option>`).join('')}</select></div>
        <div class="grid grid-2" style="margin-top:10px">
          <div class="field" data-f="name"><label class="req">设备名称</label><input class="input" name="name" value="${esc(cur.name || '')}" placeholder="如 空压机 A3"><div class="err-msg"></div></div>
          <div class="field" data-f="code"><label class="req">设备编码</label><input class="input" name="code" value="${esc(cur.code || '')}" placeholder="EQ-A103"><div class="err-msg"></div></div>
        </div>
        <div class="grid grid-2" style="margin-top:10px">
          <div class="field"><label>设备类型</label><select class="select" name="type">${['电表', '水表', '蒸汽表', '燃气表', '油表', '电子秤', '其他'].map(t =>
            `<option ${t === cur.type ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
          <div class="field"><label>计量级别</label><select class="select" name="level">${['进出用能单位', '次级用能单位', '主要用能设备'].map(l =>
            `<option ${l === cur.level ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
        </div>
        <div class="grid grid-2" style="margin-top:10px">
          <div class="field"><label class="req">能源种类</label><select class="select" name="energy">${energyOptions.map(en =>
            `<option ${en === cur.energy ? 'selected' : ''}>${esc(en)}</option>`).join('')}</select></div>
          <div class="field"><label>状态</label><select class="select" name="status">${deviceStatuses.map(([v, t]) =>
            `<option value="${v}" ${v === cur.status ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
        </div>
        <div class="field" style="margin-top:10px"><label>备注</label><input class="input" name="remark" value="${esc(cur.remark || '')}" placeholder="选填"></div>
      </form>`,
      foot: `<button class="btn" data-close>取消</button><button class="btn btn-primary" id="de-save">保存</button>`,
      onMount(w, close) {
        const form = w.querySelector('#de-form');
        w.querySelector('#de-save').onclick = async (e) => {
          const dd = Object.fromEntries(new FormData(form));
          if (!dd.name || !dd.name.trim()) { toast('err', '设备名称必填'); return; }
          if (!dd.code || !dd.code.trim()) { toast('err', '设备编码必填'); return; }
          const body = {
            name: dd.name.trim(), code: dd.code.trim(), energyType: dd.energy,
            unit: (editing && d.unit) || null, status: dd.status,
            facilityId: Number(dd.facility) || null, deviceType: dd.type, level: dd.level,
            remark: dd.remark || ''
          };
          const done = busy(e.currentTarget, '保存中');
          try {
            if (editing) { body.version = d.version; await CarbonAPI.request('PUT', '/devices/' + d.dbId, body); }
            else await CarbonAPI.request('POST', '/devices', body);
            done(); close(); toast('ok', editing ? '设备已保存' : '设备已创建', body.name);
            await refreshDeviceData();
          } catch (err) { done(); toast('err', err.message); }
        };
      }
    });
  }

  route('/carbon-facility/device/list', {
    title: '设备管理', group: '设备设施',
    render() {
      const catalog = deviceListForSnapshot();
      const all = catalog.rows || [];
      const canWrite = CarbonAPI.canWrite();
      const admin = CarbonAPI.isAdmin();
      const linkedIds = new URLSearchParams(location.hash.split('?')[1]).getAll('device')
        .filter(id => /^[1-9]\d*$/.test(id));
      const fromLink = linkedIds.length > 0;
      let list = fromLink ? all.filter(d => linkedIds.includes(String(d.dbId))) : nodeDevices(all);
      if (!fromLink && devState.kw) list = list.filter(d => (d.name + d.code).toLowerCase().includes(devState.kw.toLowerCase()));
      if (!fromLink && devState.energy) list = list.filter(d => d.energy === devState.energy);
      if (!fromLink && devState.status) list = list.filter(d => d.status === devState.status);
      const energyTypes = [...new Set([...deviceEnergyTypes, ...all.map(d => d.energy).filter(Boolean)])];
      const active = list.filter(d => !d.disabled);
      const online = active.filter(d => d.status === 'online').length;
      if (catalog.rows) devState.page = Math.min(devState.page, Math.max(1, Math.ceil(list.length / devicePageSize)));
      const start = (devState.page - 1) * devicePageSize;
      const pageRows = list.slice(start, start + devicePageSize);
      const sel = devState.sel;
      const emptyText = catalog.error ? '设备加载失败，请刷新重试'
        : catalog.rows ? (fromLink ? '关联设备不可用' : '该节点下暂无设备') : '正在加载设备…';
      const tree = (nodes) => nodes.filter(n => n.children).map(n => {
        const kids = n.children.filter(c => c.children);
        return `<div><div class="tree-item ${devState.node === n.id ? 'active' : ''}" data-node="${n.id}">
          <span style="color:${kids.length ? 'var(--ink-400)' : 'var(--ink-300)'}">${kids.length ? '▾' : '·'}</span>${esc(n.name)}</div>
          ${kids.length ? `<div class="tree-children">${tree(n.children)}</div>` : ''}</div>`;
      }).join('');
      return `<div class="page">
        <div class="page-head"><div><h1 class="page-title">设备管理</h1>
          <p class="page-desc">按设施查看设备接入状态。打开设备详情可核对最近一次正常读数及采集时间。</p></div>
          <div class="page-actions">
            ${canWrite ? `<button class="btn" id="d-import">${icon('upload', 15)} 导入</button>` : ''}
            <button class="btn" id="d-export">${icon('download', 15)} 导出</button>
            ${canWrite ? `<button class="btn btn-primary" id="d-add">${icon('plus', 15)} 新建</button>` : ''}</div></div>

        <section class="card" style="margin-bottom:13px"><div class="card-body"><div class="filters">
          <div class="field"><label>设备名称</label><input class="input" id="d-kw" placeholder="输入关键词" value="${esc(devState.kw)}"></div>
          <div class="field"><label for="d-energy">能源种类</label><select class="select" id="d-energy"><option value="">全部</option>${energyTypes.map(en =>
            `<option ${en === devState.energy ? 'selected' : ''}>${esc(en)}</option>`).join('')}</select></div>
          <div class="field"><label for="d-status">状态</label><select class="select" id="d-status"><option value="">全部</option>${deviceStatuses.map(([value, label]) =>
            `<option value="${value}" ${value === devState.status ? 'selected' : ''}>${label}</option>`).join('')}</select></div>
          <div class="field"><label>&nbsp;</label><div class="toolbar">
            <button class="btn btn-primary" id="d-search">查询</button><button class="btn" id="d-reset">重置</button></div></div>
          ${admin ? `<div class="field f-actions"><label>&nbsp;</label>
            <button class="btn btn-danger" id="d-bulk" ${sel.size ? '' : 'disabled'}>批量删除${sel.size ? '（' + sel.size + '）' : ''}</button></div>` : ''}
        </div></div></section>

        <div class="grid" style="grid-template-columns:minmax(0,240px) minmax(0,1fr);align-items:start">
          <section class="card"><div class="card-head"><h2 class="card-title">设施列表</h2>
            <button class="btn btn-ghost btn-sm right" id="d-refresh" aria-label="刷新设备" ${catalog.loading ? 'disabled' : ''}>${icon('refresh', 14)}</button></div>
            <div class="card-body"><div class="tree">
              <div class="tree-item ${devState.node === 'all' ? 'active' : ''}" data-node="all">全部设备<span class="cnt">${catalog.rows ? all.length : '—'}</span></div>
              ${tree(DB.facilities || [])}</div></div></section>

          <section class="card"><div class="card-head"><h2 class="card-title">设备列表</h2>
            ${fromLink ? '<a class="btn btn-sm" href="#/carbon-facility/device/list">退出关联筛选</a>' : ''}
            <span class="tag tag-ok dot">在线 ${catalog.rows ? online : '—'}</span><span class="tag tag-muted dot">离线 ${catalog.rows ? active.length - online : '—'}</span>
            ${admin ? `<span class="small muted right" id="d-selected">已选 ${sel.size} 项</span>` : ''}</div>
            <div class="table-wrap"><table class="tb"><thead><tr>
              <th style="width:34px">${admin ? `<input type="checkbox" data-d-all ${pageRows.some(d => !d.disabled) ? '' : 'disabled'}>` : ''}</th>
              <!-- TODO(v1.1 单一来源)：本表列定义与后端 DeviceDtos/设备导出表头是两处维护，
                   跨语言（JS ↔ Java）统一需要构建期代码生成，本轮不改；改动任一侧必须同步另一侧。
                   权威定义：platform/backend/src/main/java/com/carbonbal/device/DeviceDtos.java -->
              <th>设备名称</th><th>设备编码</th><th>备注</th><th>企业</th><th>设备类型</th>
              <th>计量级别</th><th>能源种类</th><th>禁用状态</th><th style="width:170px">操作</th></tr></thead>
              <tbody>${pageRows.length ? pageRows.map(d => `<tr data-dev="${d.id}" ${d.disabled ? '' : 'style="cursor:pointer"'}>
                <td>${admin && !d.disabled ? `<input type="checkbox" data-d-check="${d.id}" ${sel.has(d.id) ? 'checked' : ''}>` : ''}</td>
                <td><button class="btn btn-sm btn-ghost" data-device-view ${d.disabled ? 'disabled' : ''}>${esc(d.name)}</button></td><td>${esc(d.code)}</td>
                <td class="muted">—</td><td>${esc(DB.org.short)}</td>
                <td>${esc(d.type)}</td>
                <td><span class="tag ${d.level === '一级' ? 'tag-info' : 'tag-muted'}">${d.level}</span></td>
                <td>${esc(d.energy)}</td>
                <td>${d.disabled ? '<span class="tag tag-muted dot">已禁用</span>' : '<span class="tag tag-ok dot">启用</span>'}</td>
                <td class="actions">${canWrite && !d.disabled ? `<button class="btn btn-sm" data-d-edit="${d.id}">编辑</button>` : ''}
                  ${admin && !d.disabled ? `<button class="btn btn-sm btn-ghost" data-d-del="${d.id}">删除</button>` : ''}
                  ${canWrite ? `<button class="btn btn-sm btn-ghost" data-d-disable="${d.id}">${d.disabled ? '启用' : '禁用'}</button>` : ''}</td></tr>`).join('')
                : `<tr><td colspan="10"><div class="tb-empty">${icon('cpu')}<div>${emptyText}</div></div></td></tr>`}</tbody></table></div>
            ${catalog.rows ? pager(list.length, devState.page, devicePageSize) : ''}</section>
        </div></div>`;
    },
    mount(root) {
      const catalog = deviceListForSnapshot();
      const clearDeviceLink = () => {
        const query = new URLSearchParams(location.hash.split('?')[1]);
        if (query.has('device')) history.replaceState(history.state, '', '#/carbon-facility/device/list');
      };
      if (!catalog.rows && !catalog.loading && !catalog.error) loadDeviceRows(catalog);
      const findDevice = id => catalog.rows?.find(d => d.id === id);
      const canWrite = CarbonAPI.canWrite();
      const sel = devState.sel;
      const syncBulk = () => {
        const b = $('#d-bulk');
        if (b) { b.disabled = sel.size === 0; b.textContent = '批量删除' + (sel.size ? '（' + sel.size + '）' : ''); }
        const selected = $('#d-selected');
        if (selected) selected.textContent = '已选 ' + sel.size + ' 项';
      };
      root.querySelectorAll('[data-node]').forEach(n => n.onclick = () => {
        clearDeviceLink();
        devState.node = n.dataset.node;
        devState.page = 1;
        sel.clear();
        UI.render();
      });
      bindPager(root, page => {
        const next = Math.floor(page);
        if (devState.page === next) return;
        devState.page = next;
        sel.clear();
        UI.render();
      });
      root.querySelectorAll('[data-d-check]').forEach(c => c.onchange = () => {
        c.checked ? sel.add(c.dataset.dCheck) : sel.delete(c.dataset.dCheck); syncBulk();
      });
      const allBox = root.querySelector('[data-d-all]');
      if (allBox) allBox.onchange = () => {
        root.querySelectorAll('[data-d-check]').forEach(c => {
          c.checked = allBox.checked;
          allBox.checked ? sel.add(c.dataset.dCheck) : sel.delete(c.dataset.dCheck);
        });
        syncBulk();
      };
      syncBulk();

      const openDetail = (id) => {
        const d = findDevice(id);
        if (!d || d.disabled) return;
        const allowed = key => (UI.state.pages || []).some(p => p === '*' || p === key);
        const path = (nodes, prefix = []) => {
          for (const n of nodes || []) {
            const current = [...prefix, n.name];
            if (n.dbId === d.facilityId) return current.join(' / ');
            const nested = path(n.children, current);
            if (nested) return nested;
          }
        };
        drawer({ title: d.name, body: `<div class="stack">
          <div class="row" style="flex-wrap:wrap"><b>${esc(d.code)}</b><span class="tag tag-ok">启用</span>
            <span class="tag tag-info">通信登记 · ${d.status === 'online' ? '在线' : d.status === 'offline' ? '离线' : '未知'}</span></div>
          <div class="small muted">所属路径</div><b>${esc(path(DB.facilities) || d.facility)}</b>
          <div>${esc(d.energy)} · ${esc(d.level)}计量</div>
          ${allowed('device.data') ? `<div class="hr"></div><h3 class="card-title">最近正常读数</h3>
            <div role="status" data-last-reading>正在查询…</div>
            <a class="btn btn-sm" href="#/carbon-facility/device-data/list?deviceId=${d.dbId}">查看设备读数</a>` : ''}
          ${allowed('alert.record') && d.code ? `<a class="btn btn-sm" href="#/common-warning/record/list?deviceCode=${encodeURIComponent(d.code)}">查看设备预警</a>` : ''}
          ${canWrite ? `<div class="hr"></div><button class="btn btn-primary" id="dv-add">${icon('plus', 15)} 补录一条数据</button>` : ''}</div>`,
          onMount(el, close) {
            el.querySelectorAll('a').forEach(a => a.addEventListener('click', () => close()));
            const host = el.querySelector('[data-last-reading]');
            const read = async () => {
              host.textContent = '正在查询…';
              try {
                const page = await CarbonAPI.request('GET', '/device-readings/page?' + new URLSearchParams({
                  deviceId: d.dbId, status: '正常', page: 1, size: 1
                }));
                const r = page.rows[0];
                host.textContent = r ? `${r.qty ?? '—'} ${r.unit || ''}\n采集时间 ${r.ts.replace('T', ' ')}\n${r.source || '来源未登记'} · ${r.status}` : '暂无正常读数';
              } catch (e) {
                host.textContent = '读取失败 · ' + e.message;
                const retry = document.createElement('button');
                retry.className = 'btn btn-sm';
                retry.textContent = '重试';
                retry.onclick = read;
                host.append(retry);
              }
            };
            if (host) read();
            const add = el.querySelector('#dv-add');
            if (!add) return;
            add.onclick = () => {
              modal({ title: '补录设备数据', width: 460,
                body: `<form id="dv-form">
                  <div class="field" data-f="date"><label class="req">数据时间</label><input class="input" type="datetime-local" name="date" value="${new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)}"><div class="err-msg"></div></div>
                  <div class="field" style="margin-top:10px" data-f="qty"><label class="req">数值（${esc(d.unit || 'kWh')}）</label><input class="input" type="number" name="qty" step="0.1" placeholder="如 128.5"><div class="err-msg"></div></div>
                  <div class="field" style="margin-top:10px" data-f="rate"><label class="req">换算率</label><input class="input" type="number" name="rate" value="1" step="0.1"><div class="err-msg"></div></div></form>`,
                foot: `<button class="btn" data-close>取消</button><button class="btn btn-primary" id="dv-save">保存</button>`,
                onMount(w, cl) {
                  const form = w.querySelector('#dv-form');
                  w.querySelector('#dv-save').onclick = async (e) => {
                    const dd = Object.fromEntries(new FormData(form));
                    const setE = (n, m) => { const f = form.querySelector(`[data-f="${n}"]`); f.classList.toggle('error', !!m); f.querySelector('.err-msg').textContent = m || ''; };
                    let bad = false;
                    if (!dd.date) { setE('date', '日期 必填'); bad = true; }
                    if (!dd.qty || Number(dd.qty) <= 0) { setE('qty', '数值 必填'); bad = true; }
                    if (!dd.rate || Number(dd.rate) <= 0) { setE('rate', '换算率 必填'); bad = true; }
                    if (bad) return;
                    const d0 = deviceListForSnapshot().rows?.find(x => x.id === id);
                    if (!d0 || d0.disabled) { toast('err', '设备不可用，请刷新后重试'); return; }
                    const done = busy(e.currentTarget, '保存中');
                    try {
                      await CarbonAPI.request('POST', '/device-readings', {
                        deviceId: d0.dbId, ts: String(dd.date).length === 16 ? dd.date + ':00' : dd.date,
                        qty: Number(dd.qty), unit: d0.unit || 'kWh', rate: Number(dd.rate),
                        source: '手工补录', status: '正常', remark: '设备详情补录',
                        clientRequestId: 'ui-' + Date.now()
                      });
                      done(); cl(); close(); toast('ok', '数据已补录', dd.qty + ' ' + (d0.unit || 'kWh'));
                      await CarbonAPI.reloadQuiet();
                    } catch (err) { done(); toast('err', err.message); }
                  };
                } });
            };
          } });
      };
      root.querySelectorAll('[data-dev]').forEach(tr => tr.onclick = (e) => {
        if ((e.target.closest('button') && !e.target.closest('[data-device-view]')) || e.target.tagName === 'INPUT') return;
        openDetail(tr.dataset.dev);
      });
      root.querySelectorAll('[data-d-edit]').forEach(b => b.onclick = (e) => {
        e.stopPropagation();
        const d = findDevice(b.dataset.dEdit);
        if (d && !d.disabled) deviceForm(d);
      });
      root.querySelectorAll('[data-d-del]').forEach(b => b.onclick = async (e) => {
        e.stopPropagation();
        const d = findDevice(b.dataset.dDel);
        if (!d || d.disabled) return;
        const done = busy(b, '删除中');
        try {
          const ok = await confirm({ title: '删除设备', content: `确定删除「${esc(d.name)}」？已有读数会被拒绝删除，可改为禁用。`, okText: '删除', danger: true });
          if (!ok || catalog.user !== CarbonAPI.me()) return;
          await CarbonAPI.request('DELETE', '/devices/' + d.dbId);
          sel.delete(d.id); toast('ok', '设备已删除', d.name);
          await refreshDeviceData();
        } catch (err) { toast('err', err.message); }
        finally { done(); }
      });
      root.querySelectorAll('[data-d-disable]').forEach(b => b.onclick = async (e) => {
        e.stopPropagation();
        const d = findDevice(b.dataset.dDisable);
        if (!d) return;
        const done = busy(b, d.disabled ? '启用中' : '禁用中');
        try {
          if (!d.disabled) {
            const ok = await confirm({ title: '禁用设备', content: `禁用后「${esc(d.name)}」不再参与核算与预警，确认？`, okText: '禁用' });
            if (!ok || catalog.user !== CarbonAPI.me()) return;
          }
          await CarbonAPI.request('POST', '/devices/' + d.dbId + (d.disabled ? '/enable' : '/disable'));
          toast('ok', d.disabled ? '已启用' : '已禁用', d.name);
          await refreshDeviceData();
        } catch (err) { toast('err', err.message); }
        finally { done(); }
      });

      $('#d-search').onclick = () => {
        clearDeviceLink();
        devState.kw = $('#d-kw').value.trim();
        devState.energy = $('#d-energy').value;
        devState.status = $('#d-status').value;
        devState.page = 1;
        sel.clear();
        UI.render();
        toast('ok', '查询完成');
      };
      $('#d-reset').onclick = () => {
        clearDeviceLink();
        devState.kw = '';
        devState.energy = '';
        devState.status = '';
        devState.page = 1;
        sel.clear();
        UI.render();
      };
      $('#d-kw').onkeydown = e => { if (e.key === 'Enter') $('#d-search').click(); };
      $('#d-refresh').onclick = async (e) => {
        const done = busy(e.currentTarget, '刷新中');
        if (await refreshDeviceData()) toast('ok', '设备已刷新');
        done();
      };
      $('#d-export').onclick = async (e) => {
        const done = busy(e.currentTarget, '导出中');
        try { await CarbonAPI.download('/export?resource=devices'); done(); }
        catch (err) { done(); toast('err', err.message); }
      };
      const importButton = $('#d-import');
      if (importButton) importButton.onclick = () => {
        modal({ title: '导入设备台账', width: 540,
          body: `<div class="stack">
            <button class="btn" id="di-tpl" style="justify-content:center">${icon('download', 16)} 下载 CSV 模板</button>
            ${UI.filePicker('di-file', 'file', 'CSV 文件（UTF-8）', { accept: '.csv', required: false })}
            <div class="small muted">列顺序：设备编码,设备名称,能源种类,单位,设施编码,设备类型,级别</div>
            </div>`,
          foot: `<button class="btn" data-close>取消</button><button class="btn btn-primary" id="di-run">开始导入</button>`,
          onMount(w, c) {
            const { field: f, message } = UI.bindFilePicker(w, w.querySelector('#di-run'));
            w.querySelector('#di-tpl').onclick = async (e) => {
              const done = busy(e.currentTarget, '生成中');
              const fac = flatFacilities().find(f => !f.inactive) || {};
              const rows = ['设备编码,设备名称,能源种类,单位,设施编码,设备类型,级别',
                'EQ-NEW01,示例电表,外购电力,mWh,' + (fac.code || '') + ',电表,主要用能设备'].join('\n');
              const blob = new Blob(['\uFEFF' + rows], { type: 'text/csv;charset=utf-8' });
              const a = document.createElement('a');
              a.href = URL.createObjectURL(blob); a.download = '设备台账导入模板.csv'; a.click();
              URL.revokeObjectURL(a.href); done(); toast('ok', '模板已下载');
            };
            w.querySelector('#di-run').onclick = async (e) => {
              if (!f.files[0]) { toast('err', '请先上传 CSV 文件'); return; }
              const done = busy(e.currentTarget, '导入中');
              try {
                const fd = new FormData(); fd.append('file', f.files[0]);
                const r = await CarbonAPI.request('POST', '/devices/import', fd);
                done(); c();
                if (r.failed) modal({ title: '导入结果', body: '<div data-csv-result></div>',
                  foot: '<button class="btn btn-primary" data-close>知道了</button>',
                  onMount: el => CsvImport.result(el.querySelector('[data-csv-result]'), r) });
                else toast('ok', '导入完成', '成功 ' + r.success + ' 台');
                await refreshDeviceData();
              } catch (err) { done(); message(err.message || '导入失败，请核对模板后重试。', true); }
            };
          } });
      };
      const bulk = $('#d-bulk');
      if (bulk) bulk.onclick = async () => {
        const selected = (catalog.rows || []).filter(d => !d.disabled && sel.has(d.id));
        if (!selected.length) return;
        const done = busy(bulk, '删除中');
        try {
          const ok = await confirm({ title: '批量删除设备', content: `将删除 ${selected.length} 台设备，已有读数的会被拒绝，确认？`, okText: '删除', danger: true });
          if (!ok || catalog.user !== CarbonAPI.me()) return;
          let doneN = 0, failN = 0;
          for (const d of selected) {
            try { await CarbonAPI.request('DELETE', '/devices/' + d.dbId); doneN++; }
            catch (err) { failN++; }
          }
          sel.clear();
          toast(failN ? 'warn' : 'ok', '批量删除完成', '成功 ' + doneN + ' 台，失败 ' + failN + ' 台');
          await refreshDeviceData();
        } finally {
          done();
          syncBulk();
        }
      };
      const add = $('#d-add');
      if (add) add.onclick = () => deviceForm(null);
    }
  });

  /* ============ 预警设置（规则台账） ============ */
  const warningLevels = new Map([
    ['紧急', 'tag-danger'], ['重要', 'tag-danger'], ['一般', 'tag-warn'], ['次要', 'tag-muted']
  ]);
  const maxRuleCooldown = 2147483647;
  const ruleCooldownField = value => `<div class="field" data-rule-cooldown>
    <label class="req" for="rule-cooldown">冷却时间（分钟）</label>
    <input class="input" id="rule-cooldown" name="cool" type="number" value="${esc(value ?? '')}"
      min="1" max="${maxRuleCooldown}" step="1" required aria-describedby="rule-cooldown-error">
    <div class="err-msg" id="rule-cooldown-error"></div></div>`;

  function bindRulePreview(form, existing) {
    const preview = document.createElement('div');
    preview.className = 'small';
    preview.setAttribute('role', 'status');
    preview.dataset.rulePreview = '';
    form.querySelector('[data-rule-cooldown]').parentElement.after(preview);
    const update = () => {
      const fields = Object.fromEntries(new FormData(form));
      const event = DB.warningEvents.find(row => row.name === fields.event);
      if (!existing && !event) {
        preview.textContent = '选择事件后可核对企业当月的触发条件。';
        return;
      }
      // 与 ScheduledJobs.scanOrg 的指标匹配顺序和创建时的默认值保持一致。
      const metric = existing ? existing.metric : event.metric || '能耗';
      const unit = existing ? existing.unit : event.unit || 'tce';
      const name = existing ? existing.name : event.name;
      const emission = metric?.includes('排放');
      const energy = !emission && metric?.includes('能耗');
      const op = existing ? existing.op ?? '大于' : fields.op;
      const mismatch = (energy && /排放|碳量/.test(name)) || (emission && /能耗|用能/.test(name))
        || ((energy || emission) && /离线|停机|断线|通信|温度|电压|电流|功率/.test(name));
      const valid = Number(fields.threshold) > 0 && Number.isInteger(Number(fields.cool))
        && Number(fields.cool) >= 1 && Number(fields.cool) <= maxRuleCooldown;
      const actual = emission ? '碳排放量' : energy ? '能耗' : metric || '未登记指标';
      if (!emission && !energy) {
        preview.textContent = '登记指标为' + actual + '（' + (unit || '单位待核实') + '），不在当前企业月度能耗和排放扫描范围内。';
        return;
      }
      const hint = mismatch ? '请核对：事件名称与实际指标不一致，系统按' + actual + '判断。' : '';
      preview.innerHTML = `<p>本企业当月${esc(actual)}${esc(op)} ${esc(fields.threshold || '待填阈值')} ${esc(unit || '单位待核实')} 时提醒，冷却 ${esc(fields.cool || '待填')} 分钟。</p>
        ${valid ? '' : '<p class="muted">阈值须大于 0，冷却时间须为有效正整数。</p>'}
        ${hint ? `<p class="tag tag-warn" style="white-space:normal">${esc(hint)}</p>` : ''}`;
    };
    form.addEventListener('input', update);
    form.addEventListener('change', update);
    update();
  }

  function readRuleCooldown(form) {
    const field = form.querySelector('[data-rule-cooldown]');
    const input = field.querySelector('input');
    const cool = Number(input.value);
    const valid = Number.isInteger(cool) && cool >= 1 && cool <= maxRuleCooldown;
    field.classList.toggle('error', !valid);
    input.setAttribute('aria-invalid', String(!valid));
    field.querySelector('.err-msg').textContent = valid ? '' : `冷却时间必须是 1 至 ${maxRuleCooldown} 分钟的整数`;
    if (!valid) input.focus();
    return valid ? cool : null;
  }

  const warnState = { cat: '全部', level: '全部', sel: new Set() };
  route('/common-warning/setting/list', {
    title: '预警设置', group: '预警管理',
    render() {
      const { cat, level: lv } = warnState;
      const rows = DB.alertRules.filter(r => {
        const c = r.metric === '排放量' ? '排放' : r.metric === '能耗' ? '能耗' : '设备';
        if (cat !== '全部' && c !== cat) return false;
        if (lv !== '全部' && r.level !== lv) return false;
        return true;
      });
      const sel = warnState.sel;
      return `<div class="page">
        <div class="page-head"><div><h1 class="page-title">预警设置</h1>
          <p class="page-desc">按企业当月累计能耗或排放量判断。预算超支等系统预警由对应业务模块生成。</p></div>
          <div class="page-actions">
            <button class="btn btn-primary" id="w-new">${icon('plus', 15)} 新建</button></div></div>

        <section class="card" style="margin-bottom:13px"><div class="card-body"><div class="filters">
          <div class="field"><label for="w-cat">预警类别</label><select class="select" id="w-cat">${['全部', '排放', '能耗', '设备'].map(c =>
            `<option ${c === cat ? 'selected' : ''}>${c}</option>`).join('')}</select></div>
          <div class="field"><label for="w-level">事件等级</label><select class="select" id="w-level">${['全部', '紧急', '重要', '一般'].map(l =>
            `<option ${l === lv ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
          <div class="field"><label>&nbsp;</label><div class="toolbar">
            <button class="btn btn-primary" id="w-search">查询</button><button class="btn" id="w-reset">重置</button></div></div>
          <div class="field f-actions"><label>&nbsp;</label>
            <button class="btn btn-danger" id="w-bulk" ${sel.size ? '' : 'disabled'}>批量删除${sel.size ? '（' + sel.size + '）' : ''}</button></div>
        </div></div></section>

        <section class="card"><div class="card-head"><h2 class="card-title">预警规则</h2>
          <span class="card-sub">${DB.alertRules.filter(r => r.enabled).length}/${DB.alertRules.length} 启用</span>
          <span class="small muted right">已选 ${sel.size} 项</span></div>
          <div class="table-wrap"><table class="tb"><thead><tr>
            <th style="width:34px"><input type="checkbox" data-w-all></th>
            <th>预警事件</th><th>预警类别</th><th>事件等级</th><th>预警条件</th><th>预警值</th>
            <th>冷却(分钟)</th><th>预警描述</th><th>备注</th><th>企业</th><th>状态</th><th style="width:120px">操作</th></tr></thead>
            <tbody>${rows.length ? rows.map(r => `<tr>
              <td><input type="checkbox" data-w-check="${r.id}" ${sel.has(r.id) ? 'checked' : ''}></td>
              <td><b>${esc(r.name)}</b></td>
              <td><span class="tag ${r.metric === '排放量' ? 'tag-info' : r.metric === '能耗' ? 'tag-warn' : 'tag-muted'}">${r.metric === '排放量' ? '排放' : r.metric === '能耗' ? '能耗' : '设备'}</span></td>
              <td><span class="tag ${warningLevels.get(r.level) || 'tag-muted'}">${esc(r.level || '—')}</span></td>
              <td class="mono">${esc(r.op)} ${esc(r.threshold)} ${esc(r.unit)}</td>
              <td class="num">${esc(r.threshold)}</td>
              <td>${r.cool}</td>
              <td class="muted">${esc(r.metric)}超限提醒</td>
              <td class="muted">—</td>
              <td>${esc(DB.org.short)}</td>
              <td><button class="switch ${r.enabled ? 'on' : ''}" data-toggle="${r.id}" aria-label="启停"></button></td>
              <td class="actions"><button class="btn btn-sm" data-edit-rule="${r.id}">编辑</button>
                <button class="btn btn-sm btn-ghost" data-del-rule="${r.id}">删除</button></td>
            </tr>`).join('') : `<tr><td colspan="12"><div class="tb-empty">${icon('bell')}<div>暂无预警规则</div></div></td></tr>`}</tbody></table></div>
        </section></div>`;
    },
    mount(root) {
      const sel = warnState.sel;
      const syncBulk = () => {
        const b = $('#w-bulk');
        if (b) { b.disabled = sel.size === 0; b.textContent = '批量删除' + (sel.size ? '（' + sel.size + '）' : ''); }
      };
      root.querySelectorAll('[data-w-check]').forEach(c => c.onchange = () => {
        c.checked ? sel.add(c.dataset.wCheck) : sel.delete(c.dataset.wCheck); syncBulk();
      });
      const all = root.querySelector('[data-w-all]');
      if (all) all.onchange = () => {
        root.querySelectorAll('[data-w-check]').forEach(c => {
          c.checked = all.checked;
          all.checked ? sel.add(c.dataset.wCheck) : sel.delete(c.dataset.wCheck);
        });
        syncBulk();
      };
      syncBulk();

      $('#w-search').onclick = () => {
        warnState.cat = $('#w-cat').value; warnState.level = $('#w-level').value;
        sel.clear();
        UI.render(); toast('ok', '查询完成');
      };
      $('#w-reset').onclick = () => { warnState.cat = '全部'; warnState.level = '全部'; sel.clear(); UI.render(); };

      root.querySelectorAll('[data-toggle]').forEach(b => b.onclick = async () => {
        const r = DB.alertRules.find(x => x.id === b.dataset.toggle);
        if (!r) return;
        b.disabled = true;
        try {
          if (r.enabled) {
            const ok = await confirm({ title: '禁用规则', content: `禁用后「${esc(r.name)}」不再触发预警，确认？`, okText: '禁用' });
            if (!ok) return;
          }
          await CarbonAPI.request('POST', '/alert-rules/' + r.dbId + '/toggle', {
            enabled: r.enabled ? 0 : 1, version: r.version
          });
          toast('ok', r.enabled ? '规则已禁用' : '规则已启用', r.name);
          await CarbonAPI.reloadQuiet();
        } catch (err) { toast('err', err.message); }
        finally { b.disabled = false; }
      });
      root.querySelectorAll('[data-del-rule]').forEach(b => b.onclick = async () => {
        const r = DB.alertRules.find(x => x.id === b.dataset.delRule);
        const ok = await confirm({ title: '删除规则', content: `确定删除「${r.name}」？删除后不可恢复。`, okText: '删除', danger: true });
        if (!ok) return;
        try {
          await CarbonAPI.request('DELETE', '/alert-rules/' + r.dbId);
          sel.delete(r.id); toast('ok', '规则已删除', r.name);
          await CarbonAPI.reloadQuiet();
        } catch (err) { toast('err', err.message); }
      });
      root.querySelectorAll('[data-edit-rule]').forEach(b => b.onclick = () => {
        const r = DB.alertRules.find(x => x.id === b.dataset.editRule);
        modal({ title: '编辑', width: 520, body: `<form id="rf">
          <div class="field"><label class="req">阈值</label><input class="input" name="threshold" type="number" value="${r.threshold}"><div class="small muted">单位：${esc(r.unit)}</div></div>
          <div style="margin-top:10px">${ruleCooldownField(r.cool)}</div></form>`,
          foot: `<button class="btn" data-close>取消</button><button class="btn btn-primary" id="rf-save">保存</button>`,
          onMount(w, c) {
            const form = w.querySelector('#rf');
            bindRulePreview(form, r);
            w.querySelector('#rf-save').onclick = async (e) => {
              const d = Object.fromEntries(new FormData(form));
              if (!d.threshold || Number(d.threshold) <= 0) { toast('err', '阈值必须大于 0'); return; }
              const cool = readRuleCooldown(form);
              if (cool === null) return;
              const done = busy(e.currentTarget, '保存中');
              try {
                await CarbonAPI.request('PUT', '/alert-rules/' + r.dbId, {
                  name: r.name, metric: r.metric, op: r.op, threshold: Number(d.threshold),
                  unit: r.unit, cool, level: r.level,
                  enabled: r.enabled ? 1 : 0, remark: r.remark || '', version: r.version
                });
                done(); c(); toast('ok', '规则已更新', r.name);
                await CarbonAPI.reloadQuiet();
              } catch (err) { done(); toast('err', err.message); }
            };
          } });
      });
      $('#w-bulk').onclick = async () => {
        const n = sel.size;
        const ok = await confirm({ title: '批量删除规则', content: `将删除 ${n} 条规则，确认？`, okText: '删除', danger: true });
        if (!ok) return;
        try {
          const targets = DB.alertRules.filter(r => sel.has(r.id));
          for (const r of targets) await CarbonAPI.request('DELETE', '/alert-rules/' + r.dbId);
          sel.clear(); toast('ok', '已删除 ' + n + ' 条规则');
          await CarbonAPI.reloadQuiet();
        } catch (err) { toast('err', err.message); }
      };
      $('#w-new').onclick = () => {
        modal({ title: '新建预警规则', width: 540, body: `<form id="wn">
          <div class="field" data-f="event"><label class="req">预警事件</label>
            <select class="select" name="event"><option value=""></option>${DB.warningEvents.map(e => `<option>${esc(e.name)}</option>`).join('')}</select><div class="err-msg"></div></div>
          <div class="grid grid-2" style="margin-top:10px">
            <div class="field"><label class="req">事件等级</label><select class="select" name="level"><option>紧急</option><option selected>重要</option><option>一般</option></select></div>
            <div class="field"><label class="req">预警条件</label><select class="select" name="op"><option selected>大于</option><option>小于</option><option>大于等于</option><option>小于等于</option><option>等于</option></select></div></div>
          <div class="grid grid-2" style="margin-top:10px">
            <div class="field" data-f="threshold"><label class="req">预警值</label><input class="input" name="threshold" type="number" placeholder="如 600"><div class="err-msg"></div></div>
            ${ruleCooldownField(60)}</div>
          <div class="field" style="margin-top:10px"><label>预警描述</label><textarea class="input" name="desc" placeholder="触发后的说明文案"></textarea></div>
          <div class="field" style="margin-top:10px"><label>备注</label><textarea class="input" name="remark"></textarea></div></form>`,
          foot: `<button class="btn" data-close>取消</button><button class="btn btn-primary" id="wn-save">保存</button>`,
          onMount(w, c) {
            const form = w.querySelector('#wn');
            bindRulePreview(form);
            w.querySelector('#wn-save').onclick = async (e) => {
              const d = Object.fromEntries(new FormData(form));
              const setE = (n, m) => { const f = form.querySelector(`[data-f="${n}"]`); f.classList.toggle('error', !!m); f.querySelector('.err-msg').textContent = m || ''; };
              let bad = false;
              if (!d.event) { setE('event', '预警事件 必填'); bad = true; }
              if (!d.threshold || Number(d.threshold) <= 0) { setE('threshold', '预警值 必填'); bad = true; }
              const cool = readRuleCooldown(form);
              if (bad || cool === null) return;
              const done = busy(e.currentTarget, '创建中');
              const ev = DB.warningEvents.find(x => x.name === d.event) || {};
              try {
                await CarbonAPI.request('POST', '/alert-rules', {
                  name: d.event, metric: ev.metric || '能耗', op: d.op, threshold: Number(d.threshold),
                  unit: ev.unit || 'tce', cool, level: d.level,
                  enabled: 1, remark: d.remark || ''
                });
                done(); c(); toast('ok', '规则已创建', d.event);
                await CarbonAPI.reloadQuiet();
              } catch (err) { done(); toast('err', err.message); }
            };
          } });
      };
    }
  });

  /* ============ 预警记录（服务端分页） ============ */
  function alertComparison(r) {
    const ops = { '大于': '>', '小于': '<', '等于': '=', '大于等于': '>=', '小于等于': '<=' };
    const op = ops[r.triggerOp] || r.triggerOp;
    const actual = r.metricValue, threshold = r.threshold;
    const unit = esc(UI.carbonUnit(r.unit));
    const display = v => v == null ? '—' : esc(UI.groupNumber(v)) + ' ' + unit;
    const valid = actual != null && threshold != null;
    const observed = actual > threshold ? '>' : actual < threshold ? '<' : '=';
    const hit = { '>': actual > threshold, '<': actual < threshold, '=': actual === threshold,
      '>=': actual >= threshold, '<=': actual <= threshold };
    const known = Object.hasOwn(hit, op);
    // 仅认可本轮明确的处理结论，不从阈值、标题或已处理状态推断。
    const resolved = valid && !known && r.status === 'handled' &&
      r.remark?.trim() === '初始化测试数据异常，历史条件缺失，非真实超限';
    const hint = resolved ? '历史条件缺失，仅显示数值关系' : !valid ? '信息不完整，待核实' : !known ? '仅显示数值关系，原触发条件待核实'
      : !hit[op] ? '与触发条件不符，待核实' : '';
    return `<td class="num">${display(actual)}</td><td class="mono">${esc(known ? op : valid ? observed : '—')}</td>
      <td class="num">${display(threshold)}${resolved ? '<div><span class="tag tag-muted">已核实非真实超限</span></div>' : ''}${hint ? `<div class="small muted">${hint}</div>` : ''}</td>`;
  }

  const recState = {
    page: 1, size: 10, total: 0, rows: [], stats: null,
    kw: '', level: '', read: '', status: '', metric: '', device: '', from: '', to: '',
    sel: new Set(), loading: false, loaded: false
  };
  const recMap = (r) => Object.assign({}, r, {
    dbId: r.id, id: 'A-' + r.id, read: r.isRead === 1,
    at: (r.occurredAt || '').replace('T', ' ').slice(0, 16),
    device: r.deviceCode || '',
    limit: r.threshold == null ? '' : String(r.threshold),
    value: (r.metricValue == null ? '' : String(r.metricValue)) + (r.unit || '')
  });
  const REC_STATUS = { '待处理': 'open', '已处理': 'handled', '已忽略': 'ignored' };

  async function recLoad() {
    const seq = recState.seq = (recState.seq || 0) + 1;
    const qs = new URLSearchParams({ page: String(recState.page), size: String(recState.size) });
    if (recState.recordId) qs.set('recordId', recState.recordId);
    if (recState.kw) qs.set('keyword', recState.kw);
    if (recState.level) qs.set('level', recState.level);
    if (recState.read === '未读') qs.set('isRead', '0');
    if (recState.read === '已读') qs.set('isRead', '1');
    if (REC_STATUS[recState.status]) qs.set('status', REC_STATUS[recState.status]);
    if (recState.metric) qs.set('metric', recState.metric);
    if (recState.device) qs.set('device', recState.device);
    if (recState.from) qs.set('from', recState.from + 'T00:00:00');
    if (recState.to) qs.set('to', recState.to + 'T23:59:59');
    try {
      const r = await CarbonAPI.request('GET', '/alert-records?' + qs.toString());
      if (seq !== recState.seq) return;
      recState.error = '';
      recState.rows = (r.rows || []).map(recMap);
      recState.total = r.total || 0;
      recState.loaded = true;
      const stats = await CarbonAPI.request('GET', '/alert-records/stats').catch(() => null);
      if (seq === recState.seq) recState.stats = stats;
    } catch (e) {
      if (seq !== recState.seq) return;
      recState.error = e.message; recState.loaded = true; recState.rows = []; recState.total = 0;
    }
  }

  route('/common-warning/record/list', {
    title: '预警记录', group: '预警管理',
    render() {
      if (recState.linkedHash !== location.hash) {
        recState.linkedHash = location.hash;
        const linked = UI.linkedMonths();
        const recordId = new URLSearchParams(location.hash.split('?')[1] || '').get('recordId') || '';
        const deviceCode = new URLSearchParams(location.hash.split('?')[1] || '').get('deviceCode') || '';
        if (linked || recordId || recState.recordId || deviceCode || recState.linkedDevice) {
          recState.linkedDevice = deviceCode;
          recState.seq = (recState.seq || 0) + 1;
          recState.loading = false;
          recState.error = '';
          recState.stats = null;
          Object.assign(recState, { from: '', to: '', recordId: /^[1-9]\d*$/.test(recordId) ? recordId : '',
            kw: '', level: '', read: '', status: '', metric: '', device: deviceCode, page: 1, rows: [], total: 0, loaded: false });
          recState.sel.clear();
        }
        if (linked) {
          const [year, month] = linked.to.split('-').map(Number);
          Object.assign(recState, { from: linked.from + '-01', to: localDate(new Date(year, month, 0)) });
        }
      }
      const sel = recState.sel;
      const rows = recState.rows;
      const linkedRecord = rows.find(r => String(r.dbId) === recState.recordId);
      const st = recState.stats || {};
      const canWrite = !!(window.CarbonAPI && CarbonAPI.canWrite && CarbonAPI.canWrite());
      const admin = !!(window.CarbonAPI && CarbonAPI.isAdmin && CarbonAPI.isAdmin());
      const levelTag = l => l === 'high' ? '<span class="tag tag-danger">重要</span>' : l === 'mid' ? '<span class="tag tag-warn">一般</span>' : '<span class="tag tag-muted">次要</span>';
      const statusTag = s => s === 'open' ? '<span class="tag tag-warn dot">待处理</span>' : s === 'handled' ? '<span class="tag tag-ok dot">已处理</span>' : '<span class="tag tag-muted dot">已忽略</span>';
      return `<div class="page">
        <div class="page-head"><div><h1 class="page-title">预警记录</h1>
          <p class="page-desc">查看预警的触发条件和处理记录${canWrite ? '，可标记已读和处理预警' : ''}${admin ? '，支持批量删除' : ''}</p></div>
          <div class="page-actions">
            ${canWrite ? '<button class="btn" id="rec-readall">全部已读</button>' : ''}</div></div>

        <section class="card" style="margin-bottom:13px"><div class="card-body"><div class="filters">
          <div class="field"><label>事件名称</label><input class="input" id="rec-kw" placeholder="输入事件/设备" value="${esc(recState.kw)}"></div>
          <div class="field"><label>等级</label>${UI.selectMenu({ id: 'rec-level', value: recState.level, options: [{ label: '全部', value: '' }, { label: '重要', value: 'high' }, { label: '一般', value: 'mid' }, { label: '次要', value: 'low' }] })}</div>
          <div class="field"><label>已读状态</label>${UI.selectMenu({ id: 'rec-read', value: recState.read, options: ['全部', '未读', '已读'] })}</div>
          <div class="field" style="min-width:236px" data-recrange><label>记录日期</label>${UI.rangePicker({ mode: 'date', from: recState.from, to: recState.to, ph: '开始日期 ~ 结束日期' })}</div>
          <div class="field"><label>处理状态</label>${UI.selectMenu({ id: 'rec-status', value: recState.status, options: ['全部', '待处理', '已处理', '已忽略'] })}</div>
          <div class="field"><label>指标</label>${UI.selectMenu({ id: 'rec-metric', value: recState.metric, options: ['全部', '排放量', '能耗', '离线时长'] })}</div>
          <div class="field"><label>设备编码</label><input class="input" id="rec-device" placeholder="如 EQ-A102" value="${esc(recState.device)}"></div>
          <div class="field"><label>&nbsp;</label><div class="toolbar">
            <button class="btn btn-primary" id="rec-search">查询</button><button class="btn" id="rec-reset">重置</button></div></div>
          ${admin ? `<div class="field f-actions"><label>&nbsp;</label>
            <button class="btn btn-danger" id="rec-bulk" ${sel.size ? '' : 'disabled'}>批量删除${sel.size ? '（' + sel.size + '）' : ''}</button></div>` : ''}
        </div></div></section>

        ${linkedRecord ? `<section class="card"><div class="card-body">
          <h2 class="card-title">${esc(linkedRecord.title)} · ${esc(linkedRecord.id)}</h2>
          <p>${levelTag(linkedRecord.level)} ${statusTag(linkedRecord.status)} · ${esc(linkedRecord.at)} · ${esc(linkedRecord.device || DB.org.short)}</p>
          <div class="table-wrap"><table class="tb"><thead><tr><th>指标</th><th>实测值</th><th>比较</th><th>阈值</th></tr></thead>
            <tbody><tr><td>${esc(linkedRecord.metric || '指标未登记')}</td>${alertComparison(linkedRecord)}</tr></tbody></table></div>
          ${linkedRecord.remark ? `<p>处理说明 · ${esc(linkedRecord.remark)}</p>` : ''}
        </div></section>` : ''}
        ${recState.recordId ? `<p class="small muted">正在查看关联预警 A-${esc(recState.recordId)}。点击「查询」查看当前条件下的全部记录。</p>` : ''}
        <div class="grid grid-4" style="margin-bottom:13px">${[
          ['未读预警', st.unread ?? '—', '条'],
          ['待处理预警', st.open ?? '—', '条'],
          ['重要待处理（含紧急）', st.highOpen ?? '—', '条'],
          ['一般待处理', st.midOpen ?? '—', '条'],
        ].map(([l, v, u]) => `<div class="kpi"><div class="kpi-label">${l}</div>
          <div class="kpi-value">${v}<small>${u}</small></div><div class="kpi-foot">${recState.stats ? "全部预警" : recState.loaded ? "统计暂不可用" : "加载中…"}</div></div>`).join('')}</div>

        <section class="card"><div class="card-head"><h2 class="card-title">记录</h2>
          <span class="card-sub">${recState.loaded ? '共 ' + recState.total + ' 条' : '加载中…'}</span>
          <span class="small muted right">已选 ${sel.size} 项</span></div>
          <div class="table-wrap"><table class="tb"><thead><tr>
            <th style="width:34px"><input type="checkbox" data-r-all></th>
            <th>未读</th><th>记录日期</th><th>等级</th><th>事件名称</th><th>企业</th><th>设备编码</th>
            <th>指标</th><th>实测值</th><th>比较</th><th>阈值</th><th>处理状态</th><th>处理人/时间</th><th style="width:130px">操作</th></tr></thead>
            <tbody>${rows.length ? rows.map(r => `<tr>
              <td><input type="checkbox" data-r-check="${r.id}" ${sel.has(r.id) ? 'checked' : ''}></td>
              <td>${r.read ? '<span class="tag tag-muted">已读</span>' : '<span class="tag tag-danger">未读</span>'}</td>
              <td>${esc(r.at)}</td><td>${levelTag(r.level)}</td><td><b>${esc(r.title)}</b></td>
              <td>${esc((DB.org && DB.org.short) || '')}</td><td>${esc(r.device)}</td>
              <td>${esc(r.metric || '—')}</td>
              ${alertComparison(r)}
              <td>${statusTag(r.status)}</td>
              <td>${r.status === 'open' ? '—' : esc(r.handledBy || '—') + '<div class="small muted">' + esc((r.handledAt || '').replace('T', ' ').slice(0, 16)) + '</div>' + (r.remark ? '<details><summary>处理说明</summary>' + esc(r.remark) + '</details>' : '')}</td>
              <td class="actions">${[
                r.status === 'open' && canWrite ? `<button class="btn btn-sm" data-handle="${r.id}">处理</button>` : '',
                canWrite && !r.read ? `<button class="btn btn-sm btn-ghost" data-read="${r.id}">标记已读</button>` : ''
              ].join('') || '<span class="muted">—</span>'}</td>
            </tr>`).join('') : `<tr><td colspan="14"><div class="tb-empty">${icon('bell')}<div>${recState.error ? esc(recState.error) + ' <button class="btn btn-sm" id="rec-retry">重试</button>' :
                !recState.loaded ? '加载中…' : recState.recordId ? '未找到关联预警，记录可能已撤回或权限已变更。' : '该条件暂无记录'}</div></div></td></tr>`}</tbody></table></div>
          ${pager(recState.total, recState.page, recState.size)}
        </section></div>`;
    },
    mount(root) {
      const sel = recState.sel;
      const paint = async () => { recState.loading = false; await recLoad(); UI.render(); };
      root.querySelector('#rec-retry')?.addEventListener('click', paint);
      if (!recState.loaded && !recState.loading) {
        recState.loading = true;
        const pending = recLoad();
        const current = recState.seq;
        pending.finally(() => {
          if (current !== recState.seq) return;
          recState.loading = false;
          UI.render();
        });
      }
      const syncBulk = () => {
        const b = $('#rec-bulk');
        if (b) { b.disabled = sel.size === 0; b.textContent = '批量删除' + (sel.size ? '（' + sel.size + '）' : ''); }
      };
      root.querySelectorAll('[data-r-check]').forEach(c => c.onchange = () => {
        c.checked ? sel.add(c.dataset.rCheck) : sel.delete(c.dataset.rCheck); syncBulk();
      });
      const all = root.querySelector('[data-r-all]');
      if (all) all.onchange = () => {
        root.querySelectorAll('[data-r-check]').forEach(c => {
          c.checked = all.checked;
          all.checked ? sel.add(c.dataset.rCheck) : sel.delete(c.dataset.rCheck);
        });
        syncBulk();
      };
      syncBulk();

      UI.bindRangePickers(root);
      UI.bindSelects(root);
      const readFilters = () => {
        recState.recordId = '';
        recState.kw = ($('#rec-kw') || {}).value ? $('#rec-kw').value.trim() : '';
        recState.level = ($('#rec-level') || {}).value || '';
        recState.read = ($('#rec-read') || {}).value || '';
        recState.status = ($('#rec-status') || {}).value || '';
        recState.metric = ($('#rec-metric') || {}).value || '';
        recState.device = ($('#rec-device') || {}).value ? $('#rec-device').value.trim() : '';
        const rb = root.querySelector('[data-recrange] [data-rp]');
        recState.from = rb ? rb.dataset.from || '' : '';
        recState.to = rb ? rb.dataset.to || '' : '';
      };
      $('#rec-search').onclick = async () => {
        readFilters(); recState.page = 1; sel.clear();
        await paint();
        toast('ok', '查询完成', recState.total + ' 条');
      };
      $('#rec-reset').onclick = async () => {
        Object.assign(recState, { kw: '', level: '', read: '', status: '', metric: '', device: '', from: '', to: '', recordId: '', page: 1 });
        sel.clear();
        await paint();
      };
      $('#rec-kw').onkeydown = e => { if (e.key === 'Enter') $('#rec-search').click(); };
      $('#rec-device').onkeydown = e => { if (e.key === 'Enter') $('#rec-search').click(); };
      bindPager(root, async n => { recState.page = n; sel.clear(); await paint(); });

      root.querySelectorAll('[data-read]').forEach(b => b.onclick = async () => {
        const a = recState.rows.find(x => x.id === b.dataset.read);
        if (!a) return;
        if (a.read) { toast('warn', '该记录已是已读'); return; }
        try { await CarbonAPI.request('POST', '/alert-records/' + a.dbId + '/read'); toast('ok', '已标记已读', a.id); await paint(); }
        catch (err) { toast('err', err.message); }
      });
      root.querySelectorAll('[data-handle]').forEach(b => b.onclick = () => {
        const a = recState.rows.find(x => x.id === b.dataset.handle);
        modal({ title: '处理预警', width: 500, body: `<div class="stack">
          <div class="small muted">${esc(a.title)} · ${esc(a.value)}</div>
          <div class="field"><label class="req">处理方式</label><select class="select" id="h-type"><option value="fix">已现场处置</option><option value="ignore">误报，忽略</option><option value="plan">列入整改计划</option></select></div>
          <div class="field"><label>处理说明</label><textarea class="input" id="h-note" placeholder="简要说明原因与措施"></textarea></div></div>`,
          foot: `<button class="btn" data-close>取消</button><button class="btn btn-primary" id="h-save">提交</button>`,
          onMount(w, c) {
            w.querySelector('#h-save').onclick = async (e) => {
              const type = w.querySelector('#h-type').value, note = w.querySelector('#h-note').value.trim();
              if (type !== 'ignore' && !note) { toast('err', '请填写处理说明'); return; }
              const done = busy(e.currentTarget, '提交中');
              const label = type === 'ignore' ? '误报忽略' : type === 'plan' ? '列入整改计划' : '已现场处置';
              try {
                await CarbonAPI.request('POST', '/alert-records/' + a.dbId + '/handle', { remark: label + (note ? '：' + note : '') });
                done(); c(); toast('ok', '预警已处理', a.id);
                await paint();
              } catch (err) { done(); toast('err', err.message); }
            };
          } });
      });
      const readAll = $('#rec-readall');
      if (readAll) readAll.onclick = async () => {
        const ok = await confirm({ title: '全部已读', content: '将本企业全部预警标为已读，包括当前筛选以外的记录。待处理状态不变。', okText: '标记已读' });
        if (!ok) return;
        try { await CarbonAPI.request('POST', '/alert-records/read-all'); toast('ok', '已全部标记已读'); await paint(); }
        catch (err) { toast('err', err.message); }
      };
      const bulk = $('#rec-bulk');
      if (bulk) bulk.onclick = async () => {
        const ids = recState.rows.filter(a => sel.has(a.id)).map(a => a.dbId);
        if (!ids.length) return;
        const ok = await confirm({ title: '批量删除记录', content: `将删除所选 ${ids.length} 条预警记录，包含跨页勾选的记录。确认删除？`, okText: '删除', danger: true });
        if (!ok) return;
        try {
          await CarbonAPI.request('POST', '/alert-records/batch-delete', { ids });
          sel.clear(); toast('ok', '已删除 ' + ids.length + ' 条记录');
          await paint();
        } catch (err) { toast('err', err.message); }
      };
    }
  });

  /* ============ 在线监测（空目录占位） ============ */
  route('/carbon-monitor', {
    title: '在线监测', group: '在线监测',
    render() {
      return `<div class="page">
        <div class="page-head"><div><h1 class="page-title">在线监测</h1>
          <p class="page-desc">该目录暂无子页面</p></div></div>
        <section class="card"><div class="card-body">
          <div class="tb-empty" style="padding:64px 16px">
            ${icon('cpu', 40)}
            <div style="font-size:15px;font-weight:600;color:var(--ink-700);margin-top:8px">模块未开通</div>
            <div class="small">该目录暂未配置页面入口，保留占位</div>
            <div class="row" style="justify-content:center;margin-top:14px">
              <a class="btn btn-sm" href="#/carbon-facility/device/list">前往设备管理</a>
            </div>
          </div>
        </div></section></div>`;
    }
  });
})();
