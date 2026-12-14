/* 顶栏：折叠菜单 / 首页 / 网站设置 */
(function () {
  const { $, toast, go, drawer } = UI;

  const THEMES = {
    green: { 900: '#07241D', 800: '#0A3128', 700: '#0C5A44', 600: '#0F7A5A', 500: '#12A374', 100: '#D8F2E8', 50: '#EFFAF5' },
    blue: { 900: '#0b1e3a', 800: '#12294d', 700: '#1e3a8a', 600: '#2563eb', 500: '#3b82f6', 100: '#dbeafe', 50: '#eff6ff' },
    violet: { 900: '#22103f', 800: '#2e1655', 700: '#4c1d95', 600: '#7c3aed', 500: '#8b5cf6', 100: '#ede9fe', 50: '#f5f3ff' },
    amber: { 900: '#2b1a05', 800: '#3b2508', 700: '#78350f', 600: '#b45309', 500: '#d97706', 100: '#fef3c7', 50: '#fffbeb' },
  };
  const applyTheme = (k) => {
    const t = THEMES[k] || THEMES.green;
    const root = document.documentElement.style;
    Object.keys(t).forEach(n => root.setProperty('--brand-' + n, t[n]));
  };
  const applyRadius = (v) => {
    const root = document.documentElement.style;
    root.setProperty('--radius', v + 'px');
    root.setProperty('--radius-sm', Math.max(0, Number(v) - 4) + 'px');
  };
  const applySide = (v) => document.documentElement.style.setProperty('--side-w', v + 'px');

  const btnCollapse = $('#btn-collapse');
  if (btnCollapse) btnCollapse.onclick = () => {
    const app = document.querySelector('.app');
    app.classList.toggle('side-collapsed');
    toast('ok', app.classList.contains('side-collapsed') ? '已折叠菜单' : '已展开菜单');
  };
  const btnHome = $('#btn-home');
  if (btnHome) btnHome.onclick = () => go('/home');

  const names = {green:'松绿', blue:'深蓝', violet:'紫色', amber:'琥珀'};
  function readAppearance() {
    const style = getComputedStyle(document.documentElement);
    const color = style.getPropertyValue('--brand-600').trim().toLowerCase();
    return {
      theme: Object.keys(THEMES).find(k => THEMES[k][600].toLowerCase() === color) || 'green',
      radius: parseInt(style.getPropertyValue('--radius'), 10),
      small: style.getPropertyValue('--radius-sm'),
      side: parseInt(style.getPropertyValue('--side-w'), 10) || 240,
      tags: !document.body.classList.contains('no-tags'),
      foot: !document.body.classList.contains('no-foot'),
      wm: document.body.classList.contains('wm')
    };
  }
  const btnSettings = $('#btn-settings');
  if (btnSettings) btnSettings.onclick = () => drawer({
    title: '网站设置',
    body: `<div class="stack" style="gap:16px">
      <p class="page-desc">设置即时生效，仅影响当前页面。刷新后恢复默认外观。</p>
      <div>主题颜色 · <span id="st-color"></span></div>
      <div class="row" id="st-themes" style="gap:10px;flex-wrap:wrap">${Object.keys(THEMES).map(k =>
        `<button class="btn" data-theme="${k}" aria-label="${names[k]}" style="background:${THEMES[k][600]};color:white"></button>`).join('')}</div>
      <label>圆角大小 <span class="muted" id="rd-val"></span><input type="range" min="0" max="20" id="rd" style="width:100%"></label>
      <label>桌面菜单宽度 <span class="muted" id="sd-val"></span><input type="range" min="200" max="300" step="4" id="sd" style="width:100%"></label>
      ${[['tags','标签页'],['foot','页脚'],['wm','水印']].map(([key,label]) =>
        `<div class="between"><span>${label}</span><button class="switch" role="switch" id="sw-${key}" aria-label="${label}显示"></button></div>`).join('')}
      <div class="hr"></div><button class="btn" id="st-reset">恢复默认配置</button>
      <button class="btn" id="st-undo" disabled>撤销恢复</button></div>`,
    onMount(el) {
      const find = selector => el.querySelector(selector);
      const themes = el.querySelectorAll('[data-theme]');
      find('#sd').disabled = matchMedia('(max-width: 900px)').matches;
      const switches = {tags:'no-tags', foot:'no-foot', wm:'wm'};
      let previous;
      function sync() {
        const current = readAppearance();
        find('#st-color').textContent = names[current.theme];
        themes.forEach(b => {
          const active = b.dataset.theme === current.theme;
          b.setAttribute('aria-pressed', String(active));
          b.textContent = (active ? '✓ ' : '') + names[b.dataset.theme];
        });
        for (const [id, value] of [['rd',current.radius],['sd',current.side]]) {
          find('#' + id).value = value;
          find('#' + id).setAttribute('aria-valuetext', value + ' 像素');
          find('#' + id + '-val').textContent = value + ' px';
        }
        for (const key of Object.keys(switches)) {
          const b = find('#sw-' + key);
          b.classList.toggle('on', current[key]);
          b.setAttribute('aria-checked', String(current[key]));
        }
        find('#st-undo').disabled = !previous;
      }
      function change(fn) { previous = null; fn(); sync(); }
      themes.forEach(b => b.onclick = () => change(() => applyTheme(b.dataset.theme)));
      find('#rd').oninput = e => change(() => applyRadius(e.target.value));
      find('#sd').oninput = e => change(() => applySide(e.target.value));
      Object.entries(switches).forEach(([key, cls]) => {
        find('#sw-' + key).onclick = () => change(() => document.body.classList.toggle(cls));
      });
      find('#st-reset').onclick = () => {
        previous = previous || readAppearance();
        for (const key of [...Object.keys(THEMES.green).map(n => '--brand-' + n), '--radius', '--radius-sm', '--side-w']) {
          document.documentElement.style.removeProperty(key);
        }
        document.body.classList.remove(...Object.values(switches));
        sync();
        toast('ok', '已恢复默认外观，可以撤销');
      };
      find('#st-undo').onclick = () => {
        if (!previous) return;
        applyTheme(previous.theme);
        applyRadius(previous.radius);
        document.documentElement.style.setProperty('--radius-sm', previous.small);
        applySide(previous.side);
        Object.entries(switches).forEach(([key, cls]) => document.body.classList.toggle(cls, key === 'wm' ? previous[key] : !previous[key]));
        previous = null;
        sync();
        find('#st-reset').focus();
      };
      sync();
    }
  });
})();
