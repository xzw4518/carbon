// 本地只读取文件样例，最终校验和入账仍由各业务接口负责。
window.CsvImport = (() => {
  function bind(root, commit, preview, reset = () => {}) {
    const field = root.querySelector('input[type=file]');
    const pick = root.querySelector('[data-file-pick]');
    const chip = root.querySelector('[data-file-chip]');
    const remove = root.querySelector('[data-file-remove]');
    const name = chip.querySelector('.file-name');
    const status = document.createElement('div');
    status.className = 'csv-feedback';
    status.setAttribute('role', 'status');
    root.classList.add('csv-picker');
    root.append(status);
    const message = (text, error = false) => {
      status.classList.toggle('csv-error', error);
      status.textContent = text;
    };
    let ready = false;
    function setDisabled(value) {
      field.disabled = pick.disabled = remove.disabled = value;
      if (preview) preview.disabled = value || !ready;
    }
    async function update() {
      ready = false;
      const file = field.files[0];
      reset();
      commit.disabled = true;
      if (preview) preview.disabled = true;
      pick.querySelector('span').textContent = file ? '更换文件' : '选择 CSV 文件';
      name.textContent = name.title = file?.name || '';
      chip.classList.toggle('hide', !file);
      message('');
      if (!file) return;
      if (!/\.csv$/i.test(file.name) && file.type !== 'text/csv')
        return message('文件格式不符，请选择按模板填写的 CSV 文件。', true);
      try {
        const sample = await file.slice(0, 65536).text();
        if (field.files[0] !== file) return;
        if (!sample.trim() && file.size <= 65536) return message('文件为空，请填写数据后重新选择。', true);
        ready = true;
        if (preview) {
          preview.disabled = false;
          message('请先预览校验，通过后再确认导入。');
        } else {
          message('文件预览（前 4 行）· 确认后执行业务校验，合格行可能直接保存。');
          const pre = document.createElement('pre');
          pre.textContent = sample.split(/\r\n?|\n/, 4).map(s => s.length > 240 ? s.slice(0,240) + '…' : s).join('\n');
          status.append(pre);
          commit.disabled = false;
        }
      } catch {
        if (field.files[0] === file) message('文件读取失败，请重新选择。', true);
      }
    }
    pick.onclick = () => field.click();
    field.onchange = update;
    remove.onclick = () => { field.value = ''; update(); pick.focus(); };
    if (preview) {
      preview.textContent = '预览校验';
      preview.addEventListener('click', () => message(''));
    } else commit.textContent = '确认导入';
    commit.addEventListener('click', () => {
      // 提交时锁定当前选择，不能禁用文件字段，否则 FormData 会漏掉文件。
      pick.disabled = remove.disabled = true;
      if (preview) preview.disabled = true;
      const observer = new MutationObserver(() => {
        if (!commit.disabled) { observer.disconnect(); setDisabled(false); }
      });
      observer.observe(commit, { attributes:true, attributeFilter:['disabled'] });
      queueMicrotask(() => { if (!commit.disabled) { observer.disconnect(); setDisabled(false); } });
    });
    update();
    return { field, setDisabled, message, clear() { setDisabled(false); field.value = ''; update(); } };
  }
  function result(host, data) {
    const box = document.createElement('div');
    box.className = 'csv-feedback csv-error';
    box.setAttribute('role', 'alert');
    box.textContent = '已成功 ' + data.success + ' 条，失败 ' + data.failed + ' 条。' +
      (data.failed ? '只需补正并重传失败行。' : '请核对以下提示。');
    for (const item of [...(data.errors || []), ...(data.warnings || [])]) {
      const line = document.createElement('div');
      line.textContent = (item.line ? '第 ' + item.line + ' 行 · ' : '') + (item.phone ? item.phone + ' · ' : '') + (item.reason || item.message || '请核对模板字段');
      box.append(line);
    }
    host.append(box);
  }
  async function template(button, path) {
    button.disabled = true;
    try {
      if (!await CarbonAPI.download(path, true)) throw new Error();
    } catch { UI.toast('err', '模板下载失败，请检查权限或稍后重试'); }
    finally { button.disabled = false; }
  }
  return { bind, result, template };
})();
