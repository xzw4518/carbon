/* 轻量框架：路由 / 组件 / 交互 / 图表 */
(function () {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (n, d = 1) => (n == null || isNaN(n)) ? '—' : Number(n).toLocaleString('zh-CN', { minimumFractionDigits: d, maximumFractionDigits: d });
  const int = (n) => (n == null || isNaN(n)) ? '—' : Number(n).toLocaleString('zh-CN');

  const ICONS = {
    home: '<path d="m3 10 9-7 9 7M5 9v11h14V9M10 20v-6h4v6"/>',
    building: '<path d="M4 21h16M6 21V5l9-2v18M15 9h3v12M9 8h3M9 12h3M9 16h3"/>',
    package: '<path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z"/><path d="m4 7.5 8 4.5 8-4.5M12 12v9M8 5.25l8 4.5"/>',
    calculator: '<rect x="5.5" y="3" width="13" height="18" rx="2"/><path d="M9 7h6M9 11h1m4 0h1m-6 3.5h1m4 0h1m-6 3.5h1m4 0h1"/>',
    footprints: '<path d="M5.1 13c-.4-1.7-1.8-3.2-1.6-5.9.1-2 1.1-3.7 3-3.7 2 0 3.4 1.9 3.5 4.1.1 1.9-1 3.5-1.3 5.2l-3.6.3Zm.4 2.8 3.2-.2.2 1.7a1.6 1.6 0 0 1-3.1.3l-.3-1.8Zm13.4-.3c.4-1.7 1.8-3.2 1.6-5.9-.1-2-1.1-3.7-3-3.7-2 0-3.4 1.9-3.5 4.1-.1 1.9 1 3.5 1.3 5.2l3.6.3Zm-.4 2.8-3.2-.2-.2 1.7a1.6 1.6 0 0 0 3.1.3l.3-1.8Z"/>',
    coins: '<ellipse cx="9" cy="6" rx="5.5" ry="2.5"/><path d="M3.5 6v7c0 1.4 2.5 2.5 5.5 2.5m5.5-9.5v4.5M3.5 9.5C3.5 10.9 6 12 9 12"/><circle cx="16" cy="16" r="5"/><path d="M16 14v4"/>',
    shield: '<path d="M12 22s7-3.6 7-9V5l-7-3-7 3v8c0 5.4 7 9 7 9Z"/><path d="m9 12 2 2 4-4"/>',
    activity: '<path d="M3 12h4l3-7 4 14 3-7h4"/>',
    layers: '<path d="m12 3 9 5-9 5-9-5 9-5ZM3 12l9 5 9-5M3 16l9 5 9-5"/>',
    chevron: '<path d="m9 5 7 7-7 7"/>',
    gauge: '<path d="M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z"/><path d="M13.4 10.6 17 7"/><path d="M20.4 16a9 9 0 1 0-16.8 0"/>',
    ledger: '<path d="M5 4h11l3 3v13H5z"/><path d="M8 9h8M8 13h8M8 17h5"/>',
    wallet: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M3 10h18"/><circle cx="16.5" cy="14" r="1.2"/>',
    leaf: '<path d="M5 19c0-7 5-12 14-13 0 9-5 14-11 14"/><path d="M5 19c3-4 6-6 9-7"/>',
    file: '<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v5h5"/><path d="M10 12h6M10 16h6"/>',
    cpu: '<rect x="7" y="7" width="10" height="10" rx="2"/><path d="M10 3v2M14 3v2M10 19v2M14 19v2M3 10h2M3 14h2M19 10h2M19 14h2"/>',
    bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5"/><path d="M4 16h16"/><path d="M10 19a2 2 0 0 0 4 0"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4"/>',
    user: '<circle cx="12" cy="8" r="3.4"/><path d="M4.5 20c.6-4 3.7-6 7.5-6s6.9 2 7.5 6"/>',
    search: '<circle cx="11" cy="11" r="6"/><path d="m16 16 4 4"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    download: '<path d="M12 4v10"/><path d="m8 11 4 4 4-4"/><path d="M5 19h14"/>',
    upload: '<path d="M12 16V6"/><path d="m8 9 4-4 4 4"/><path d="M5 19h14"/>',
    x: '<path d="m6 6 12 12M18 6 6 18"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    filter: '<path d="M4 6h16l-6 7v5l-4 2v-7z"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    alert: '<path d="M12 4 3 20h18z"/><path d="M12 10v4M12 17h.01"/>',
    trash: '<path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13"/>',
    eye: '<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2.6"/>',
    refresh: '<path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4v5h-5"/>',
    lock: '<rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
    chart: '<path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/>',
    tree: '<path d="M12 4v6M6 20v-4h12v4"/><rect x="9" y="10" width="6" height="4" rx="1"/>',
    contact: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10" r="1.8"/><path d="M5.5 15c.7-2.5 5.3-2.5 6 0M14 10h4M14 14h4"/>',
    list: '<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>',
    trend: '<path d="m3 17 6-6 4 4 7-8M15 7h5v5"/>',
    truck: '<path d="M3 16V6h11v10M14 9h4l3 3v4h-2M9 16h6M3 16h2"/><circle cx="7" cy="16" r="2"/><circle cx="17" cy="16" r="2"/>',
    badge: '<circle cx="12" cy="9" r="5"/><path d="m8 12-2 8 6-2 6 2-2-8m-6-3 1.5 1.5L14 8"/>',
    arrows: '<path d="M3 8h17m-4-4 4 4-4 4M21 16H4m4-4-4 4 4 4"/>',
    paperclip: '<path d="m8 13 6.5-6.5a2 2 0 0 1 2.8 2.8l-8 8a3.5 3.5 0 0 1-5-5L13 4a4.5 4.5 0 0 1 6.4 6.4L11 19"/>',
    bolt: '<path d="m13 2-8 12h6l-1 8 9-12h-6l1-8Z"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
    cloud: '<path d="M6.5 17.5h11a3.5 3.5 0 0 0 0-7c-.4-2.8-2.6-4.5-5.3-4.5a5.3 5.3 0 0 0-5.1 4 3.8 3.8 0 1 0-.6 7.5Z"/>',
    flow: '<rect x="3" y="9" width="5" height="6" rx="1"/><rect x="16" y="3" width="5" height="6" rx="1"/><rect x="16" y="15" width="5" height="6" rx="1"/><path d="M8 12h4m4-6h-2a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
    scale: '<path d="M12 3v17M8 20h8M4 7h16m-14 0-3 6h6L6 7Zm12 0-3 6h6l-3-6ZM3 13a3 3 0 0 0 6 0m6 0a3 3 0 0 0 6 0"/>',
    factory: '<path d="M3 20V9l6 4V9l6 4V5h4l2 8v7H3Z M7 16h1m3 0h1m3 0h1"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    wrench: '<path d="M20.4 4.4 17 7.8l-2.8-.7-.7-2.8L17 1.9a5.5 5.5 0 0 0-6.7 7.3l-7 7a2.5 2.5 0 0 0 3.5 3.5l7-7a5.5 5.5 0 0 0 6.6-8.3Z"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  };
  const icon = (name, size = 17) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>`;

  const state = { route: '', demoReportFail: true, density: 'comfortable', role: 'admin' };
  const can = (p) => state.role === 'admin' || !['export', 'report', 'delete'].includes(p);

  function toast(type, title, desc = '') {
    const box = $('#toasts');
    const node = document.createElement('div');
    node.className = 'toast ' + type;
    node.innerHTML = `<span style="color:${type === 'ok' ? 'var(--ok-600)' : type === 'err' ? 'var(--danger-600)' : type === 'warn' ? 'var(--accent-600)' : 'var(--brand-600)'}">${icon(type === 'ok' ? 'check' : type === 'err' ? 'alert' : 'bell')}</span>
      <div><b>${esc(title)}</b>${desc ? `<span>${esc(desc)}</span>` : ''}</div>`;
    box.appendChild(node);
    setTimeout(() => { node.style.transition = '.25s'; node.style.opacity = '0'; node.style.transform = 'translateX(10px)'; }, 3200);
    setTimeout(() => node.remove(), 3600);
  }

  const dialogs = [];
  let dialogId = 0;

  function manageDialog(panel, remove, onClose) {
    const origin = document.activeElement;
    const titleId = 'dialog-title-' + ++dialogId;
    panel.querySelector('.modal-title').id = titleId;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-labelledby', titleId);
    panel.tabIndex = -1;
    const previous = dialogs.at(-1);
    if (previous) previous.inert = true;
    dialogs.push(panel);
    document.body.style.overflow = 'hidden';
    let done = false;
    const close = () => {
      if (done) return; done = true;
      const wasTop = dialogs.at(-1) === panel;
      dialogs.splice(dialogs.indexOf(panel), 1);
      remove();
      if (!dialogs.length) document.body.style.overflow = '';
      document.removeEventListener('keydown', onKey);
      if (wasTop) {
        const active = dialogs.at(-1);
        if (active) active.inert = false;
        if (origin?.isConnected && (!active || active.contains(origin))) origin.focus();
        else active?.querySelector('[data-close]').focus();
      }
      onClose && onClose();
    };
    const onKey = e => {
      if (e.defaultPrevented || dialogs.at(-1) !== panel) return;
      if (e.key === 'Escape') { e.preventDefault(); close(); return; }
      if (e.key !== 'Tab') return;
      const targets = [...panel.querySelectorAll('button, a[href], input, select, textarea, summary, [tabindex]')]
        .filter(el => el.tabIndex >= 0 && !el.matches(':disabled') && el.getClientRects().length && getComputedStyle(el).visibility === 'visible');
      const edge = e.shiftKey ? targets[0] : targets.at(-1);
      if (!panel.contains(document.activeElement) || document.activeElement === panel || document.activeElement === edge) {
        e.preventDefault();
        ((e.shiftKey ? targets.at(-1) : targets[0]) || panel).focus();
      }
    };
    document.addEventListener('keydown', onKey);
    panel.querySelectorAll('[data-close]').forEach(b => b.onclick = close);
    return { close, focus: () => {
      if (dialogs.at(-1) === panel && !panel.contains(document.activeElement)) panel.querySelector('[data-close]').focus();
    } };
  }

  function modal({ title, body, foot = '', width = 620, onMount, onClose }) {
    const wrap = document.createElement('div');
    wrap.className = 'overlay';
    wrap.innerHTML = `<div class="modal" style="width:${width}px">
      <div class="modal-head"><h3 class="modal-title">${esc(title)}</h3>
        <button class="icon-btn modal-x" data-close aria-label="关闭">${icon('x', 16)}</button></div>
      <div class="modal-body">${body}</div>
      ${foot ? `<div class="modal-foot">${foot}</div>` : ''}</div>`;
    document.body.appendChild(wrap);
    const { close, focus } = manageDialog(wrap.firstElementChild, () => wrap.remove(), onClose);
    wrap.addEventListener('mousedown', (e) => { if (e.target === wrap) close(); });
    onMount && onMount(wrap, close);
    enhanceForm(wrap);
    focus();
    return { el: wrap, close };
  }

  function confirm({ title = '提示', content, okText = '确定', danger = false }) {
    return new Promise((resolve) => {
      let settled = false;
      const finish = (v) => { if (!settled) { settled = true; resolve(v); } };
      modal({
        title, width: 430,
        body: `<div style="font-size:13.5px;color:var(--ink-700)">${content}</div>`,
        foot: `<button class="btn" data-no>取消</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-yes>${esc(okText)}</button>`,
        onMount(wrap, close) {
          wrap.querySelector('[data-no]').onclick = () => { finish(false); close(); };
          wrap.querySelector('[data-yes]').onclick = () => { finish(true); close(); };
        },
        onClose: () => finish(false),
      });
    });
  }

  function drawer({ title, body, onMount }) {
    const mask = document.createElement('div');
    mask.className = 'drawer-mask';
    const d = document.createElement('div');
    d.className = 'drawer';
    d.innerHTML = `<div class="drawer-head"><h3 class="modal-title">${esc(title)}</h3>
      <button class="icon-btn right" data-close aria-label="关闭">${icon('x', 16)}</button></div>
      <div class="drawer-body">${body}</div>`;
    document.body.append(mask, d);
    const { close, focus } = manageDialog(d, () => { mask.remove(); d.remove(); });
    mask.onclick = close;
    onMount && onMount(d, close);
    enhanceForm(d);
    focus();
    return { el: d, close };
  }

  function filePicker(id, name, label, { accept = '.csv,text/csv', subject = 'CSV 文件', required = true } = {}) {
    return `<div class="stack" data-file-picker="${esc(subject)}">
      <div class="field">
        <span class="small muted" id="${esc(id)}-label">${esc(label)}</span>
        <button type="button" class="btn" aria-describedby="${esc(id)}-label" data-file-pick>
          ${icon('upload', 16)} <span>上传 ${esc(subject)}</span>
        </button>
        <input id="${esc(id)}" name="${esc(name)}" type="file" accept="${esc(accept)}" ${required ? 'required' : ''} hidden>
      </div>
      <div class="file-chip hide" data-file-chip>
        <span class="file-name" aria-live="polite"></span>
        <button type="button" class="btn btn-sm btn-ghost" data-file-remove>移除文件</button>
      </div>
    </div>`;
  }

  function bindFilePicker(scope, commit, preview, reset) {
    return CsvImport.bind(scope.querySelector('[data-file-picker]'), commit, preview, reset);
  }

  function busy(btn, label = '处理中') {
    if (!btn) return () => {};
    const html = btn.innerHTML;
    btn.classList.add('is-disabled');
    btn.disabled = true;
    btn.innerHTML = `<span class="spin"></span>${esc(label)}`;
    return () => { btn.classList.remove('is-disabled'); btn.disabled = false; btn.innerHTML = html; };
  }
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));

  function linePath(values, x, y) {
    return values.map((value, i) => value == null ? '' : `${i && values[i - 1] != null ? 'L' : 'M'}${x(i)},${y(value)}`).join(' ');
  }

  function trendChart(rows) {
    const w = 720, h = 240, pad = { l: 44, r: 16, t: 14, b: 26 };
    const iw = w - pad.l - pad.r, ih = h - pad.t - pad.b;
    const rawMax = Math.max(...rows.map(r => r.emission)) * 1.12;
    const step = Math.max(100, Math.ceil(rawMax / 4 / 100) * 100);
    const maxE = step * 4, maxN = Math.max(...rows.map(r => r.energy)) * 1.12;
    const x = i => pad.l + (iw * i) / (rows.length - 1 || 1);
    const yE = v => pad.t + ih - (v / maxE) * ih;
    const yN = v => pad.t + ih - (v / maxN) * ih;
    const barW = Math.min(18, iw / rows.length * 0.42);
    const grid = [0, 1, 2, 3, 4].map(k => {
      const y = pad.t + (ih * k) / 4, val = step * (4 - k);
      return `<line x1="${pad.l}" y1="${y}" x2="${w - pad.r}" y2="${y}" stroke="#eef2f6"/>
        <text x="${pad.l - 8}" y="${y + 4}" text-anchor="end" font-size="10" fill="#94a3b8">${val >= 1000 ? (val / 1000).toFixed(val % 1000 ? 1 : 0) + 'k' : val}</text>`;
    }).join('');
    const bars = rows.map((r, i) => `<rect x="${x(i) - barW / 2}" y="${yN(r.energy)}" width="${barW}" height="${pad.t + ih - yN(r.energy)}" rx="3" fill="#cfe3ea"><title>${r.m} 能耗 ${r.energy} tce</title></rect>`).join('');
    const pts = rows.map((r, i) => `${x(i)},${yE(r.emission)}`).join(' ');
    const dots = rows.map((r, i) => `<circle cx="${x(i)}" cy="${yE(r.emission)}" r="3.2" fill="#fff" stroke="#0f7a5a" stroke-width="2"><title>${r.m} 排放 ${r.emission} tCO₂e</title></circle>`).join('');
    const labels = rows.map((r, i) => `<text x="${x(i)}" y="${h - 8}" text-anchor="middle" font-size="10" fill="#94a3b8">${r.m}</text>`).join('');
    return `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="月度趋势">
      <defs><linearGradient id="g1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0f7a5a" stop-opacity=".22"/><stop offset="1" stop-color="#0f7a5a" stop-opacity="0"/></linearGradient></defs>
      ${grid}${bars}<polygon points="${pad.l},${pad.t + ih} ${pts} ${w - pad.r},${pad.t + ih}" fill="url(#g1)"/>
      <polyline points="${pts}" fill="none" stroke="#0f7a5a" stroke-width="2.2" stroke-linejoin="round"/>${dots}${labels}</svg>`;
  }

  function donut(items, size = 168) {
    const total = items.reduce((s, i) => s + i.value, 0);
    const r = 62, c = 2 * Math.PI * r;
    let acc = 0;
    const arcs = items.map(it => {
      const len = (it.value / total) * c;
      const seg = `<circle cx="84" cy="84" r="${r}" fill="none" stroke="${it.color}" stroke-width="17"
        stroke-dasharray="${len - 3} ${c - len + 3}" stroke-dashoffset="${-acc}" stroke-linecap="round"><title>${it.name} ${it.value}%</title></circle>`;
      acc += len; return seg;
    }).join('');
    return `<svg viewBox="0 0 168 168" width="${size}" height="${size}" role="img" aria-label="能源结构">
      <circle cx="84" cy="84" r="${r}" fill="none" stroke="#f1f5f9" stroke-width="17"/>
      <g transform="rotate(-90 84 84)">${arcs}</g>
      <text x="84" y="80" text-anchor="middle" font-size="12" fill="#64748b">能源结构</text>
      <text x="84" y="100" text-anchor="middle" font-size="15" font-weight="700" fill="#0f172a">${items.length} 类</text></svg>`;
  }


  function niceMax(raw, parts = 3) {
    const rough = raw / parts;
    const mag = Math.pow(10, Math.floor(Math.log10(rough || 1)));
    const n = rough / mag;
    const step = (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag;
    return step * parts;
  }
  function barChart(rows, key, color = '#0f7a5a', unit = '') {
    const w = 720, h = 210, pad = { l: 44, r: 14, t: 14, b: 28 };
    const rawMax = Math.max(...rows.map(r => r[key])) * 1.06 || 1;
    const max = niceMax(rawMax, 3);
    const bw = (w - pad.l - pad.r) / rows.length;
    const y = v => pad.t + (h - pad.t - pad.b) - (v / max) * (h - pad.t - pad.b);
    return `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="柱状图">
      ${[0, 1, 2, 3].map(k => {
        const yy = pad.t + (h - pad.t - pad.b) * k / 3, v = max * (1 - k / 3);
        const lbl = max >= 1000 ? (v / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : v.toFixed(0);
        return `<line x1="${pad.l}" y1="${yy}" x2="${w - pad.r}" y2="${yy}" stroke="#eef2f6"/>
          <text x="${pad.l - 7}" y="${yy + 4}" text-anchor="end" font-size="9.5" fill="#94a3b8">${lbl}</text>`;
      }).join('')}
      ${rows.map((r, i) => {
        const x = pad.l + bw * i + bw * .22, bh = (h - pad.t - pad.b) * (r[key] / max);
        return `<rect x="${x}" y="${y(r[key])}" width="${bw * .56}" height="${bh}" rx="4" fill="${color}"><title>${r.m || r.name} ${r[key]} ${unit}</title></rect>
          <text x="${x + bw * .28}" y="${h - 8}" text-anchor="middle" font-size="10" fill="#94a3b8">${r.m || r.name}</text>`;
      }).join('')}</svg>`;
  }

  function pager(total, page, size) {
    const pages = Math.max(1, Math.ceil(total / size));
    const nums = [];
    for (let i = 1; i <= pages; i++) {
      if (i === 1 || i === pages || Math.abs(i - page) <= 1) nums.push(i);
      else if (nums[nums.length - 1] !== '…') nums.push('…');
    }
    return `<div class="pager"><span>共 ${total} 条</span><span class="spacer"></span>
      <button data-go="${page - 1}" ${page <= 1 ? 'disabled' : ''} aria-label="上一页">‹</button>
      ${nums.map(n => n === '…' ? '<span class="muted">…</span>' : `<button data-go="${n}" class="${n === page ? 'active' : ''}">${n}</button>`).join('')}
      <button data-go="${page + 1}" ${page >= pages ? 'disabled' : ''} aria-label="下一页">›</button>
      <span class="small muted" style="margin-left:10px">${size} 条/页</span>
      ${pages > 1 ? `<span class="small muted" style="margin-left:10px">跳至</span>
      <input class="input pg-jump" data-jump="${pages}" value="${page}" aria-label="跳至页码" style="width:48px;height:28px;padding:0 6px;text-align:center;margin:0 4px">
      <span class="small muted">页</span>` : ''}</div>`;
  }
  function bindPager(root, onGo) {
    root.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { const n = Number(b.dataset.go); if (!b.disabled && n > 0) onGo(n); });
    root.querySelectorAll('[data-jump]').forEach(inp => {
      const jump = () => {
        const max = Number(inp.dataset.jump) || 1;
        const n = Math.min(max, Math.max(1, Number(inp.value) || 1));
        if (n !== Number(inp.value)) inp.value = n;
        onGo(n);
      };
      inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); jump(); } };
      inp.onblur = jump;
    });
  }

    const localMonth = (d = new Date()) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  const routes = {};
  const route = (path, cfg) => { routes[path] = cfg; };

  /** 菜单路径 → 页面编码（与后端 PageCatalog 一致）。 */
  function pageOfPath(path) {
    const g = guardOfPath(path);
    return g ? g.page : null;
  }

  /**
   * 路径的守卫信息：页面编码 + 菜单级限制。
   * 系统管理（adminOnly）与平台管理（platform）没有页面编码，必须靠菜单标记拦住直接输入 hash。
   */
  function guardOfPath(path) {
    const menu = window.MENU || [];
    for (const g of menu) {
      if (g.type === 'page' && g.path === path) {
        return { page: g.page || null, adminOnly: false, platform: false };
      }
      for (const c of (g.children || [])) {
        if (c.path !== path) continue;
        return { page: c.page || null, adminOnly: !!g.adminOnly, platform: !!g.platform };
      }
    }
    return null;
  }
  function canSeePage(code) {
    const pages = (state && state.pages) || ['*'];
    return pages.indexOf('*') >= 0 || pages.indexOf(code) >= 0;
  }

  const tenantHome = { path: '/home', title: '首页' };
  const platformHome = { path: '/platform/overview', title: '平台概览' };
  const homePage = () => state.platformAdmin ? platformHome : tenantHome;
  const openTabs = [];
  const CAL_ICO = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/></svg>';
  function rangePicker(o) {
    o = o || {};
    const mode = o.mode || 'date', from = o.from || '', to = o.to || '';
    const val = from ? from + ' ~ ' + (to || '') : '';
    return `<div class="pick rp" data-rp="${mode}" data-from="${from}" data-to="${to}">
      <input class="input" readonly aria-label="${esc(o.label || o.ph || (mode === 'year' ? '年份范围' : mode === 'month' ? '月份范围' : '日期范围'))}" value="${esc(val)}" placeholder="${esc(o.ph || (mode === 'year' ? '选择年份范围' : mode === 'month' ? '选择月份范围' : '选择日期范围'))}">
      <span class="pick-ico">${CAL_ICO}</span>
      <div class="pick-pop floating rp-pop"><div class="pick-head"><button type="button" data-rp-prev aria-label="上一页">‹</button><b class="rp-title"></b><button type="button" data-rp-next aria-label="下一页">›</button></div><div class="rp-body"></div></div>
    </div>`;
  }
  function bindRangePickers(root, onChange) {
    root.querySelectorAll('[data-rp]').forEach(box => {
      if (box.dataset.bound) return; box.dataset.bound = '1';
      const mode = box.dataset.rp, inp = box.querySelector('input'), pop = box.querySelector('.pick-pop'), body = box.querySelector('.rp-body'), title = box.querySelector('.rp-title');
      let from = box.dataset.from || '', to = box.dataset.to || '', first = true;
      const seed = from || to || '';
      const now = new Date();
      let vy = seed ? Number(seed.slice(0, 4)) : now.getFullYear(), vm = seed && seed.length > 7 ? Number(seed.slice(5, 7)) - 1 : now.getMonth();
      const pad = n => String(n).padStart(2, '0');
      const clsOf = v => [from && to && v >= from && v <= to ? 'in' : '', v === from ? 'start' : '', v === to ? 'end' : ''].join(' ').trim();
      const paint = () => {
        if (mode === 'year') {
          const ds = vy - vy % 10;
          title.textContent = ds + ' – ' + (ds + 9);
          body.className = 'rp-body pick-grid years';
          body.innerHTML = Array.from({ length: 10 }, (_, i) => { const v = String(ds + i); return `<button type="button" data-v="${v}" class="${clsOf(v)}">${v}</button>`; }).join('');
        } else if (mode === 'month') {
          title.textContent = vy + ' 年';
          body.className = 'rp-body pick-grid months';
          body.innerHTML = Array.from({ length: 12 }, (_, i) => { const v = vy + '-' + pad(i + 1); return `<button type="button" data-v="${v}" class="${clsOf(v)}">${i + 1}月</button>`; }).join('');
        } else {
          title.textContent = vy + ' 年 ' + pad(vm + 1) + ' 月';
          const start = new Date(vy, vm, 1).getDay(), days = new Date(vy, vm + 1, 0).getDate();
          body.className = 'rp-body';
          body.innerHTML = '<div class="rp-week">' + ['日','一','二','三','四','五','六'].map(x => `<span>${x}</span>`).join('') + '</div><div class="rp-grid">'
            + Array.from({ length: start }, () => '<i></i>').join('')
            + Array.from({ length: days }, (_, i) => { const v = vy + '-' + pad(vm + 1) + '-' + pad(i + 1); return `<button type="button" data-v="${v}" class="${clsOf(v)}">${i + 1}</button>`; }).join('') + '</div>';
        }
        body.querySelectorAll('[data-v]').forEach(b => b.onclick = ev => {
          ev.stopPropagation();
          const v = b.dataset.v;
          if (first) { from = v; to = ''; first = false; inp.value = from + ' ~ '; box.dataset.from = from; delete box.dataset.to; }
          else {
            if (v < from) { to = from; from = v; } else to = v;
            first = true; inp.value = from + ' ~ ' + to; box.dataset.from = from; box.dataset.to = to;
            pop.classList.remove('open'); onChange && onChange(from, to);
          }
          paint();
        });
      };
      inp.onclick = () => { if (!pop.classList.contains('open')) { first = true; paint(); pop.classList.add('open'); } else pop.classList.remove('open'); };
      box.querySelector('[data-rp-prev]').onclick = ev => { ev.stopPropagation(); if (mode === 'year') vy -= 10; else if (mode === 'month') vy--; else { vm--; if (vm < 0) { vm = 11; vy--; } } paint(); };
      box.querySelector('[data-rp-next]').onclick = ev => { ev.stopPropagation(); if (mode === 'year') vy += 10; else if (mode === 'month') vy++; else { vm++; if (vm > 11) { vm = 0; vy++; } } paint(); };
      root.addEventListener('click', e => { if (!e.target.closest('[data-rp]')) pop.classList.remove('open'); });
    });
  }

  const CHEV = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m6 9 6 6 6-6"/></svg>';
  function selectMenu(o) {
    o = o || {};
    const raw = o.options || [];
    // 支持两种入参：字符串（label=value，'全部' 取值空）与 { label, value }
    const opts = raw.map(x => typeof x === 'object' ? { label: String(x.label), value: String(x.value) } : { label: String(x), value: x === '全部' ? '' : String(x) });
    const cur = (o.value != null ? opts.find(x => x.value === String(o.value)) : null) || opts[0] || { label: '全部', value: '' };
    return `<div class="sel" data-sel>
      <button type="button" class="sel-trigger" aria-haspopup="listbox"><span>${esc(cur.label)}</span>${CHEV}</button>
      <div class="sel-pop" role="listbox">${opts.map(x => `<button type="button" role="option" data-v="${esc(x.value)}" data-l="${esc(x.label)}" class="${x.value === cur.value ? 'on' : ''}">${esc(x.label)}<i>✓</i></button>`).join('')}</div>
      <input type="hidden"${o.id ? ` id="${esc(o.id)}"` : ''} data-filter="${esc(o.key || '')}" value="${esc(cur.value)}">
    </div>`;
  }
  function bindSelects(root, onChange) {
    root.querySelectorAll('[data-sel]').forEach(box => {
      if (box.dataset.bound) return; box.dataset.bound = '1';
      const trig = box.querySelector('.sel-trigger'), pop = box.querySelector('.sel-pop'), inp = box.querySelector('input'), lab = trig.querySelector('span');
      trig.onclick = e => {
        e.stopPropagation();
        const open = pop.classList.contains('open');
        root.querySelectorAll('[data-sel] .sel-pop.open').forEach(x => { x.classList.remove('open'); x.parentElement.querySelector('.sel-trigger').classList.remove('open'); });
        if (!open) { pop.classList.add('open'); trig.classList.add('open'); }
      };
      pop.querySelectorAll('[data-v]').forEach(o => o.onclick = () => {
        inp.value = o.dataset.v;
        lab.textContent = o.dataset.l || o.dataset.v;
        pop.querySelectorAll('[data-v]').forEach(x => x.classList.remove('on'));
        o.classList.add('on');
        pop.classList.remove('open'); trig.classList.remove('open');
        onChange && onChange(inp.value);
      });
      root.addEventListener('click', e => { if (!e.target.closest('[data-sel]')) { pop.classList.remove('open'); trig.classList.remove('open'); } });
    });
  }
  function resetSelects(root) {
    root.querySelectorAll('[data-sel]').forEach(box => {
      const inp = box.querySelector('input'), lab = box.querySelector('.sel-trigger span');
      const first = box.querySelector('[data-v]');
      inp.value = first ? first.dataset.v : '';
      lab.textContent = first ? (first.dataset.l || first.dataset.v || '全部') : '全部';
      box.querySelectorAll('[data-v]').forEach((x, i) => x.classList.toggle('on', i === 0));
    });
  }

  /** 选项支持字符串或 {value,label}：标签与原值不同的下拉必须传对象，否则会丢 value。 */
  function formSelect(name, opts, val, disabled, allowEmpty = false) {
    const list = (opts || [])
      .map(x => (x && typeof x === 'object')
        ? { value: String(x.value == null ? '' : x.value), label: String(x.label == null ? x.value : x.label), disabled: x.disabled }
        : { value: String(x), label: String(x) })
      .filter(x => allowEmpty || x.value !== '');
    const cur = val == null ? null : list.find(x => x.value === String(val));
    return `<div class="sel fsel" data-fsel>
      <button type="button" class="sel-trigger" ${disabled ? 'disabled' : ''}><span>${cur ? esc(cur.label) : '请选择'}</span>${CHEV}</button>
      <div class="sel-pop">${list.map(x => `<button type="button" data-v="${esc(x.value)}" class="${cur && x.value === cur.value ? 'on' : ''}" ${x.disabled ? 'disabled' : ''}>${esc(x.label)}<i aria-hidden="true">✓</i></button>`).join('')}</div>
      <input type="hidden" name="${esc(name || '')}" value="${esc(cur ? cur.value : '')}">
    </div>`;
  }
  function formDate(name, val, disabled) {
    return `<div class="pick fdate" data-fdate>
      <input class="input" name="${esc(name)}" value="${esc(val || '')}" placeholder="选择日期" readonly ${disabled ? 'disabled' : ''}>
      <span class="pick-ico">${CAL_ICO}</span>
      <div class="pick-pop fdate-pop"><div class="pick-head"><button type="button" data-fd-prev aria-label="上个月">‹</button><b></b><button type="button" data-fd-next aria-label="下个月">›</button></div><div class="rp-body"></div></div>
    </div>`;
  }
  function setPopup(trigger, pop, open) {
    pop.classList.toggle('open', open);
    trigger.classList.toggle('open', open);
    trigger.setAttribute('aria-expanded', String(open));
  }

  function bindPopupKeys(box, trigger, pop, open) {
    trigger.setAttribute('aria-expanded', 'false');
    box.addEventListener('keydown', e => {
      if (e.key === 'Escape' && pop.classList.contains('open')) {
        e.preventDefault();
        setPopup(trigger, pop, false);
        trigger.focus();
      } else if (e.target === trigger && e.key === 'ArrowDown' && !trigger.disabled) {
        e.preventDefault();
        open();
        (pop.querySelector('.on:not(:disabled)') || pop.querySelector('button:not(:disabled)'))?.focus();
      }
    });
    box.addEventListener('focusout', e => {
      if (!box.contains(e.relatedTarget)) setPopup(trigger, pop, false);
    });
  }

  function bindFormWidgets(scope) {
    scope.querySelectorAll('[data-fsel]').forEach(box => {
      if (box.dataset.bound) return; box.dataset.bound = '1';
      const trig = box.querySelector('.sel-trigger'), pop = box.querySelector('.sel-pop'), inp = box.querySelector('input'), lab = trig.querySelector('span');
      if (trig.disabled) return;
      const setOpen = open => setPopup(trig, pop, open);
      bindPopupKeys(box, trig, pop, () => setOpen(true));
      trig.onclick = () => setOpen(!pop.classList.contains('open'));
      pop.querySelectorAll('[data-v]').forEach(o => o.onclick = ev => {
        ev.stopPropagation();
        inp.value = o.dataset.v;
        lab.textContent = o.firstChild.textContent.trim();
        const f0 = box.closest('.field'); if (f0) { f0.classList.remove('error'); const em = f0.querySelector('.err-msg'); if (em) em.textContent = ''; }
        pop.querySelectorAll('[data-v]').forEach(x => x.classList.remove('on')); o.classList.add('on');
        setOpen(false);
        trig.focus();
        inp.dispatchEvent(new Event('input', { bubbles: true }));
      });
      scope.addEventListener('click', e => { if (!box.contains(e.target)) setOpen(false); });
    });
    scope.querySelectorAll('[data-fdate]').forEach(box => {
      if (box.dataset.bound) return; box.dataset.bound = '1';
      const inp = box.querySelector('input'), pop = box.querySelector('.pick-pop'), body = box.querySelector('.rp-body'), title = pop.querySelector('.pick-head b');
      if (inp.disabled) return;
      const seed = inp.value || '';
      const now = new Date();
      let vy = seed ? Number(seed.slice(0, 4)) : now.getFullYear(), vm = seed ? Number(seed.slice(5, 7)) - 1 : now.getMonth();
      const pad = n => String(n).padStart(2, '0');
      const paint = () => {
        title.textContent = vy + ' 年 ' + pad(vm + 1) + ' 月';
        const start = new Date(vy, vm, 1).getDay(), days = new Date(vy, vm + 1, 0).getDate();
        body.innerHTML = '<div class="rp-week">' + ['日','一','二','三','四','五','六'].map(x => `<span>${x}</span>`).join('') + '</div><div class="rp-grid">'
          + Array.from({ length: start }, () => '<i></i>').join('')
          + Array.from({ length: days }, (_, i) => { const v = vy + '-' + pad(vm + 1) + '-' + pad(i + 1); return `<button type="button" data-d="${v}" class="${inp.value === v ? 'on' : ''}">${i + 1}</button>`; }).join('') + '</div>';
        body.querySelectorAll('[data-d]').forEach(b => b.onclick = ev => {
          ev.stopPropagation(); inp.value = b.dataset.d; pop.classList.remove('open'); inp.dispatchEvent(new Event('input', { bubbles: true }));
          const f0 = box.closest('.field'); if (f0) { f0.classList.remove('error'); const em = f0.querySelector('.err-msg'); if (em) em.textContent = ''; }
        });
      };
      inp.onclick = () => { if (!pop.classList.contains('open')) { paint(); pop.classList.add('open'); } else pop.classList.remove('open'); };
      pop.querySelector('[data-fd-prev]').onclick = ev => { ev.stopPropagation(); vm--; if (vm < 0) { vm = 11; vy--; } paint(); };
      pop.querySelector('[data-fd-next]').onclick = ev => { ev.stopPropagation(); vm++; if (vm > 11) { vm = 0; vy++; } paint(); };
      scope.addEventListener('click', e => { if (!e.target.closest('[data-fdate]')) pop.classList.remove('open'); });
    });
  }
  function formMonth(name, val) {
    return `<div class="pick" data-mpick>
      <input class="input" name="${esc(name)}" value="${esc(val || '')}" placeholder="选择月份" readonly>
      <span class="pick-ico">${CAL_ICO}</span>
      <div class="pick-pop"><div class="pick-head"><button type="button" data-my="-1" aria-label="上一年">‹</button><b></b><button type="button" data-my="1" aria-label="下一年">›</button></div><div class="pick-grid months"></div></div>
    </div>`;
  }
  function bindMonthPickers(scope) {
    scope.querySelectorAll('[data-mpick]').forEach(box => {
      if (box.dataset.bound) return; box.dataset.bound = '1';
      const inp = box.querySelector('input'), pop = box.querySelector('.pick-pop'), head = box.querySelector('.pick-head b'), grid = box.querySelector('.pick-grid');
      if (inp.disabled) return;
      if (box.hasAttribute('data-readonly')) return;
      let y;
      const pad = n => String(n).padStart(2, '0');
      const paint = () => {
        head.textContent = y + ' 年';
        grid.innerHTML = Array.from({ length: 12 }, (_, i) => { const m = pad(i + 1); return `<button type="button" data-m="${m}" class="${inp.value === y + '-' + m ? 'on' : ''}">${i + 1}月</button>`; }).join('');
        grid.querySelectorAll('[data-m]').forEach(b => b.onclick = ev => {
          ev.stopPropagation();
          inp.value = y + '-' + b.dataset.m; setPopup(inp, pop, false);
          inp.focus();
          inp.dispatchEvent(new Event('input', { bubbles: true }));
          const f0 = box.closest('.field'); if (f0) { f0.classList.remove('error'); const em = f0.querySelector('.err-msg'); if (em) em.textContent = ''; }
        });
      };
      const open = () => {
        if (pop.classList.contains('open')) return;
        y = Number((inp.value || localMonth()).slice(0, 4));
        paint();
        setPopup(inp, pop, true);
      };
      bindPopupKeys(box, inp, pop, open);
      inp.onclick = () => { if (pop.classList.contains('open')) setPopup(inp, pop, false); else open(); };
      inp.addEventListener('keydown', e => {
        if (['Enter', ' '].includes(e.key)) { e.preventDefault(); inp.click(); }
      });
      box.querySelectorAll('[data-my]').forEach(b => b.onclick = ev => { ev.stopPropagation(); y += Number(b.dataset.my); paint(); });
      scope.addEventListener('click', e => { if (!box.contains(e.target)) setPopup(inp, pop, false); });
    });
  }
  /**
   * 把原生 select/date 换成统一样式控件。
   * 原生元素保留在 DOM（隐藏）并双向同步：老代码按 id 读写 .value、绑 onchange 仍然有效；
   * 选项会被动态重填的下拉加 data-native，不做替换。
   */
  function enhanceForm(scope) {
    scope.querySelectorAll('select.select, select[data-ui-select]').forEach(sel => {
      if (sel.dataset.enhanced) return; sel.dataset.enhanced = '1';
      if (sel.hasAttribute('data-native')) return;
      if (sel.hasAttribute('data-ui-select')) {
        const opts = [...sel.options].map(o => ({ value: o.value, label: o.text.trim(), disabled: o.disabled }));
        enhanceControl(sel, formSelect('', opts, sel.value, sel.disabled, true), (widget, value) => {
          const options = [...widget.querySelectorAll('[data-v]')];
          options.forEach(option => option.classList.toggle('on', option.dataset.v === value));
          widget.querySelector('.sel-trigger span').textContent = opts.find(option => option.value === value)?.label || '请选择';
        });
        return;
      }
      const opts = [...sel.options].map(o => ({ value: o.value, label: o.text.trim() }));
      const box = document.createElement('div');
      box.innerHTML = formSelect(sel.name, opts, sel.value, sel.disabled);
      const w = box.firstElementChild;
      sel.after(w);
      sel.style.display = 'none';
      const hidden = w.querySelector('input');
      hidden.addEventListener('input', () => {
        if (sel.value === hidden.value) return;
        sel.value = hidden.value;
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      });
    });
    scope.querySelectorAll('input[type="date"].input').forEach(inp => {
      if (inp.dataset.enhanced) return; inp.dataset.enhanced = '1';
      const box = document.createElement('div');
      box.innerHTML = formDate(inp.name, inp.value, inp.disabled || inp.readOnly);
      const w = box.firstElementChild;
      inp.after(w);
      inp.style.display = 'none';
      const hidden = w.querySelector('input');
      hidden.addEventListener('input', () => {
        if (inp.value === hidden.value) return;
        inp.value = hidden.value;
        inp.dispatchEvent(new Event('change', { bubbles: true }));
      });
    });
    scope.querySelectorAll('input[type="month"][data-ui-month]').forEach(input => {
      if (input.dataset.enhanced) return;
      input.dataset.enhanced = '1';
      const widget = enhanceControl(input, formMonth('', input.value), (box, value) => { box.querySelector('input').value = value; });
      if (input.readOnly) widget.setAttribute('data-readonly', '');
      widget.querySelector('input').disabled = input.disabled;
    });
    bindFormWidgets(scope);
    bindMonthPickers(scope);
  }

  function enhanceControl(native, html, update) {
    const template = document.createElement('template');
    template.innerHTML = html;
    const widget = template.content.firstElementChild;
    const proxy = widget.querySelector('input');
    const trigger = widget.querySelector('.sel-trigger') || proxy;
    proxy.removeAttribute('name');
    const label = native.labels?.[0];
    if (label && native.id) {
      trigger.id = native.id + '-picker';
      label.htmlFor = trigger.id;
      if (trigger !== proxy) {
        const selected = trigger.querySelector('span');
        label.id ||= trigger.id + '-label';
        selected.id = trigger.id + '-value';
        trigger.setAttribute('aria-labelledby', label.id + ' ' + selected.id);
      }
    }
    if (native.required) trigger.setAttribute('aria-required', 'true');
    native.after(widget);
    native.hidden = true;
    proxy.addEventListener('input', () => {
      if (native.value === proxy.value) return;
      native.value = proxy.value;
      native.dispatchEvent(new Event('input', { bubbles: true }));
      native.dispatchEvent(new Event('change', { bubbles: true }));
    });
    native.addEventListener('change', () => update(widget, native.value));
    native.addEventListener('invalid', event => {
      event.preventDefault();
      trigger.setAttribute('aria-invalid', 'true');
      widget.closest('.field')?.classList.add('error');
      if (native.form?.querySelector(':invalid') === native) trigger.focus();
    });
    trigger.addEventListener('focus', () => {
      if (native.validity.valid) trigger.removeAttribute('aria-invalid');
    });
    return widget;
  }

  function pdfPreview(title, url) {
    const controller = new AbortController();
    modal({
      title: title || '报告预览', width: 900,
      body: `<div data-document>正在加载正文…</div>`,
      onClose: () => controller.abort(),
      async onMount(wrap) {
        const host = wrap.querySelector('[data-document]');
        try {
          const res = await fetch(url, { signal: controller.signal });
          if (!res.ok) throw new Error();
          await renderAttachmentPdf(host, await res.blob(), controller.signal);
        } catch { if (!controller.signal.aborted) host.textContent = '无法预览，请在新窗口查看。'; }
      },
      foot: `<a class="btn" href="${esc(url)}" target="_blank" rel="noopener">新窗口打开</a><button class="btn btn-primary" data-close>关闭</button>`
    });
  }

  function renderTags(active, title) {
    const home = homePage();
    if (openTabs[0]?.path !== home.path) openTabs.splice(0, openTabs.length, home);
    if (active && !openTabs.some(t => t.path === active)) openTabs.push({ path: active, title });
    const host = document.getElementById('tags');
    if (!host) return;
    const sameRoute = host.dataset.active === (active || '') && host.dataset.home === home.path;
    const menuOpen = sameRoute && !!host.querySelector('.tag-menu.open');
    const scrollLeft = host.querySelector('.tag-scroll')?.scrollLeft || 0;
    host.dataset.active = active || '';
    host.dataset.home = home.path;
    host.innerHTML = '<div class="tag-scroll">' + openTabs.map(t => `<span class="tag-item ${t.path === active ? 'active' : ''}" data-path="${esc(t.path)}">${esc(t.title)}${t.path === home.path ? '' : `<b data-close="${esc(t.path)}" aria-label="关闭">×</b>`}</span>`).join('') + '</div>'
      + `<button type="button" class="tag-more" id="tag-more" aria-label="页签操作" title="页签操作" aria-expanded="${menuOpen}" aria-controls="tag-menu">▾</button>`
      + `<div class="tag-menu${menuOpen ? ' open' : ''}" id="tag-menu">
          <input class="input tab-filter" aria-label="搜索已打开页签" placeholder="搜索已打开页签">
          ${openTabs.map(t => `<button data-tab-path="${esc(t.path)}">${esc(t.title)}</button>`).join('')}
          <button data-act="close">关闭当前</button>
          <button data-act="others">关闭其他</button>
          <button data-act="all">关闭全部</button>
        </div>`;
    const scroll = host.querySelector('.tag-scroll');
    scroll.scrollLeft = scrollLeft;
    const selected = scroll.querySelector('.active');
    if (selected && !sameRoute) {
      const left = selected.getBoundingClientRect().left - scroll.getBoundingClientRect().left;
      if (left < 0) scroll.scrollLeft += left;
      else if (left + selected.offsetWidth > scroll.clientWidth) scroll.scrollLeft += left + selected.offsetWidth - scroll.clientWidth;
    }
    host.querySelectorAll('.tag-item').forEach(el => el.onclick = (e) => {
      if (e.target.dataset.close) return;
      location.hash = el.dataset.path;
    });
    host.querySelectorAll('[data-close]').forEach(b => b.onclick = (e) => {
      e.stopPropagation();
      const p = b.dataset.close;
      const i = openTabs.findIndex(t => t.path === p);
      if (i >= 0) openTabs.splice(i, 1);
      if (p === active) location.hash = openTabs[Math.max(0, i - 1)].path;
      else renderTags(active, title);
    });
    const more = host.querySelector('#tag-more'), menu = host.querySelector('#tag-menu');
    const filter = menu.querySelector('.tab-filter');
    const entries = menu.querySelectorAll('[data-tab-path]');
    filter.oninput = () => entries.forEach(el => { el.style.display = el.textContent.includes(filter.value.trim()) ? '' : 'none'; });
    entries.forEach(el => el.onclick = () => {
      menu.classList.remove('open');
      more.setAttribute('aria-expanded','false');
      go(el.dataset.tabPath);
    });
    if (more) more.onclick = (e) => {
      e.stopPropagation();
      more.setAttribute('aria-expanded', String(menu.classList.toggle('open')));
    };
    if (menu) menu.querySelectorAll('[data-act]').forEach(b => b.onclick = () => {
      const act = b.dataset.act;
      if (act === 'close') {
        const i = openTabs.findIndex(t => t.path === active);
        if (i > 0) openTabs.splice(i, 1);
      } else if (act === 'others') {
        const keep = openTabs.filter(t => t.path === home.path || t.path === active);
        openTabs.length = 0; keep.forEach(t => openTabs.push(t));
      } else if (act === 'all') {
        openTabs.splice(1);
      }
      menu.classList.remove('open');
      more.setAttribute('aria-expanded', 'false');
      const target = openTabs.find(t => t.path === active) ? active : openTabs[openTabs.length - 1].path;
      if (target === active) renderTags(active, title);
      else location.hash = target;
    });
  }
  document.addEventListener('click', (e) => {
    if (e.target.closest('.tag-menu') || e.target.closest('.tag-more')) return;
    document.querySelectorAll('.tag-menu.open').forEach(m => {
      m.classList.remove('open');
      m.parentElement.querySelector('.tag-more')?.setAttribute('aria-expanded', 'false');
    });
  });

  const go = (p) => { location.hash = p; };

  function linkedMonths() {
    const params = new URLSearchParams(location.hash.split('?')[1] || '');
    const from = params.get('from') || '', to = params.get('to') || '';
    const month = /^\d{4}-(0[1-9]|1[0-2])$/;
    if (!month.test(from) || !month.test(to) || from > to) return null;
    const index = value => Number(value.slice(0, 4)) * 12 + Number(value.slice(5));
    return index(to) - index(from) < 24 ? { from, to } : null;
  }

  function applyRole(scope) {
    if (!scope) return;
    if (state.role !== 'admin') {
      scope.querySelectorAll('[data-del],[data-fp-del],[data-d-del],[data-q-del],[data-del-rule],#ac-bulk,#g-bulk,#q-bulk,#w-bulk,#rec-bulk,#fp-bulk,#d-bulk')
        .forEach(el => el.remove());
    }
    scope.querySelectorAll('button').forEach(b => {
      const id = b.id || '';
      if (/export/i.test(id) || b.dataset.dl) {
        b.addEventListener('click', (e) => {
          // 仅能源管理台账允许有该页权限的成员导出，服务端按角色脱敏并校验页面权限。
          const managementExport = id === 'g-export' && state.route === '/carbon-economize/management-situation/list'
            && (state.pages || []).some(p => p === '*' || p === 'energy.mgmt');
          if (!can('export') && !managementExport) {
            e.preventDefault();
            e.stopImmediatePropagation();
            toast('err', '当前账号没有导出或下载权限');
          }
        }, true);
      }
      if (id === 'r-gen' || id === 'gretry') {
        b.addEventListener('click', (e) => {
          if (!can('report')) { e.preventDefault(); e.stopImmediatePropagation(); toast('err', '对不起，您没有权限访问此内容哦~'); }
        }, true);
      }
    });
  }

  async function render() {
    const home = homePage();
    const h = location.hash.replace(/^#/, '');
    const path = h.split('?')[0] || home.path;
    const registered = !!routes[path];
    const cfg = routes[path];
    // 未知路由：渲染 404 页，而不是静默回退首页（BUG-003）。
    // 历史行为会把非法 hash 渲染成首页内容，用户以为链接正常，排障困难。
    // 这里保留 hash 不改写（便于定位错误链接），且不把非法路径写进 openTabs。
    // window.__pagesReady 由 index.html 在全部页面模块加载完成后置 true，
    // 加载竞态期间（路由尚未注册完）仍按旧逻辑直接返回，避免把合法路由误判成 404。
    if (!cfg && window.__pagesReady) {
      state.route = path;
      $$('.nav a.active').forEach(a => {
        a.classList.remove('active');
        a.removeAttribute('aria-current');
      });
      $('#crumb-title').textContent = '页面不存在';
      $('#crumb-group').textContent = '';
      document.title = '404 · 能碳管理平台';
      if (state.platformAdmin) renderTags();
      if (window.innerWidth <= 900) $('#side').classList.remove('open');
      $('#view').innerHTML = `<div class="page"><section class="card"><div class="card-body">
        <div class="tb-empty">${icon('lock')}<div>页面不存在（404）</div>
        <div class="small">链接可能已失效，请从左侧菜单重新进入</div>
        <button class="btn btn-primary" style="margin-top:12px" data-return-home>返回${home.title}</button>
        </div></div></section></div>`;
      $('#view [data-return-home]').onclick = () => go(home.path);
      window.scrollTo(0, 0);
      return;
    }
    if (!cfg) return; // 页面模块尚未加载完成（例如登录后立即跳转）
    state.route = path;

    $$('.nav a').forEach(a => {
      const current = a.getAttribute('href') === '#' + path;
      a.classList.toggle('active', current);
      if (current) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
    // 展开所属分组
    const active = document.querySelector('.nav a.active');
    const group = active?.closest('.nav-group');
    if (group) {
      group.classList.remove('collapsed');
      group.querySelector('[data-g]')?.setAttribute('aria-expanded', 'true');
    }
    $('#crumb-title').textContent = cfg.title;
    $('#crumb-group').textContent = cfg.group || '';
    document.title = cfg.title + ' · 能碳管理平台';
    document.body.classList.toggle('dense', state.density === 'compact');
    if (window.innerWidth <= 900) $('#side').classList.remove('open');

    const view = $('#view');
    // 页面级守卫：没有该页面权限时直接 403，不只藏菜单；
    // 系统管理与平台管理没有页面编码，按菜单标记（adminOnly / platform）拦截；
    // 已注册但未纳入菜单的路由没有页面编码，等同未授权入口，防止绕过页面权限。
    const guard = guardOfPath(path);
    const denied = (registered && !guard) || (!!guard && (
      (guard.page && !canSeePage(guard.page))
      || (guard.adminOnly && state.role !== 'admin')
      || (guard.platform && !state.platformAdmin)));
    renderTags(denied && state.platformAdmin ? undefined : path, cfg.title);
    if (denied) {
      $('#crumb-title').textContent = '无权访问';
      $('#crumb-group').textContent = '';
      view.innerHTML = `<div class="page"><section class="card"><div class="card-body">
        <div class="tb-empty">${icon('lock')}<div>没有该功能的访问权限</div>
        <div class="small">${path === '/carbon-monitor' ? '此入口暂不可用。' : '请联系管理员核对当前企业和角色的页面权限。'}</div>
        ${path === '/carbon-monitor' && !state.platformAdmin ? [['device.list','设备状态','device'],['device.data','设备读数','device-data']]
          .filter(([code]) => canSeePage(code)).map(([,label,key]) => `<a class="btn" href="#/carbon-facility/${key}/list">${label}</a>`).join('') : ''}
        <button class="btn btn-primary" style="margin-top:12px" data-return-home>返回${home.title}</button>
        </div></div></section></div>`;
      view.querySelector('[data-return-home]').onclick = () => go(home.path);
      return;
    }
    view.innerHTML = `<div class="page"><div class="skel" style="height:26px;width:200px;margin-bottom:14px"></div>
      <div class="grid grid-4">${Array(4).fill('<div class="skel" style="height:96px"></div>').join('')}</div>
      <div class="skel" style="height:260px;margin-top:12px"></div></div>`;
    await sleep(160);
    if (state.route !== path) return;
    try {
      view.innerHTML = cfg.render();
      if (cfg.mount) await cfg.mount(view);
      if (state.route !== path) return;
      applyRole(view);
    } catch (err) {
      if (state.route !== path) return;
      view.innerHTML = `<section class="card"><div class="card-body" role="alert">页面加载失败。${esc(err.message || '')}
        <button class="btn" data-retry-page>重试</button></div></section>`;
      view.querySelector('[data-retry-page]').onclick = () => render();
    }
    window.scrollTo(0, 0);
  }

  window.addEventListener('hashchange', () => {
    document.querySelectorAll('.overlay,.drawer,.drawer-mask').forEach(n => n.remove());
    document.body.style.overflow = '';
    render();
  });

  // 仅格式化展示文本，保留接口精度和缺失值。
  const groupNumber = v => v == null || v === '' ? '—' : String(v).replace(/^(-?)(\d+)(?=\.|$)/,
    (_, sign, digits) => sign + digits.replace(/\B(?=(\d{3})+(?!\d))/g, ','));
  const carbonUnit = unit => String(unit || '').replaceAll('CO2e', 'CO₂e');
  const differenceTag = delta => delta == null || delta === '' || !Number.isFinite(Number(delta))
    ? '<span class="tag tag-muted">待核对</span>'
    : Number(delta) === 0 ? '<span class="tag tag-ok">核对一致</span>' : '<span class="tag tag-warn">差异待核对</span>';
  window.UI = { groupNumber, carbonUnit, differenceTag, $, $$, esc, num, int, icon, toast, modal, confirm, drawer, filePicker, bindFilePicker, busy, sleep, linePath, trendChart, donut, barChart, pager, bindPager, route, go, render, state, routes, can, linkedMonths, rangePicker, bindRangePickers, selectMenu, bindSelects, resetSelects, formSelect, formDate, formMonth, bindMonthPickers, enhanceForm, pdfPreview };
  UI.attachments = createAttachmentUI({ esc, modal, download: async path => {
    try { await CarbonAPI.download(path); }
    catch (e) { toast('err', '附件下载失败', e.message); }
  } });
})();
