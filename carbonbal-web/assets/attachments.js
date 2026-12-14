window.attachmentScriptUrl = document.currentScript.src;
// PDF.js 4.10.38 legacy build is served locally. Render only pages near the visible area.
window.renderAttachmentPdf = async function (host, blob, signal) {
  const base = new URL('../vendor/pdfjs/', window.attachmentScriptUrl).href;
  const pdf = await import(base + 'build/pdf.min.js?v=compat1');
  pdf.GlobalWorkerOptions.workerSrc = base + 'build/pdf.worker.min.js?v=compat1';
  const data = await blob.arrayBuffer();
  if (signal.aborted) return;
  const task = pdf.getDocument({
    data, isEvalSupported: false, cMapUrl: base + 'cmaps/', cMapPacked: true,
    standardFontDataUrl: base + 'standard_fonts/', maxImageSize: 32000000
  });
  let observer;
  signal.addEventListener('abort', () => {
    observer?.disconnect();
    task.destroy();
  }, { once: true });
  const doc = await task.promise;
  const first = await doc.getPage(1);
  if (signal.aborted) return;
  const size = first.getViewport({ scale: 1 });
  host.className = 'pdf-paper';
  host.tabIndex = 0;
  host.setAttribute('aria-label', 'PDF 正文，共 ' + doc.numPages + ' 页');
  host.replaceChildren();
  const active = new Map();
  async function paint(slot) {
    const state = {};
    active.set(slot, state);
    try {
      const page = await doc.getPage(Number(slot.dataset.page));
      if (signal.aborted || active.get(slot) !== state) return;
      const { width, height } = page.getViewport({ scale: 1 });
      slot.style.aspectRatio = width + ' / ' + height;
      const scale = Math.min(Math.max(1100, slot.clientWidth * 2) / width,
        Math.sqrt(4000000 / (width * height)), 8192 / Math.max(width, height));
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      canvas.setAttribute('aria-label', '第 ' + page.pageNumber + ' 页');
      state.render = page.render({ canvasContext: canvas.getContext('2d'), viewport });
      await state.render.promise;
      if (!signal.aborted && active.get(slot) === state) slot.replaceChildren(canvas);
    } catch {
      if (!signal.aborted && active.get(slot) === state) slot.textContent = '此页无法显示，请打开原件查看。';
    }
  }
  observer = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (isIntersecting) paint(target);
      else {
        active.get(target)?.render?.cancel();
        active.delete(target);
        target.replaceChildren();
      }
    }
  }, { root: host, rootMargin: '400px 0px' });
  for (let i = 1; i <= doc.numPages; i++) {
    const slot = document.createElement('div');
    slot.dataset.page = i;
    slot.style.aspectRatio = size.width + ' / ' + size.height;
    host.append(slot);
    observer.observe(slot);
  }
};
// 页面只传入自身授权范围内的附件路径；仅点击后获取文件。
window.createAttachmentUI = function ({ esc, modal, download }) {
  function list(files) {
    return files.map((file, index) => `<div class="file-chip">
          <button type="button" class="file-name source-name" data-preview-index="${index}" title="${esc(file.name || file.id)}">${esc(file.name || file.id)}</button>
          <button type="button" class="btn btn-sm" data-preview-index="${index}" aria-label="预览 ${esc(file.name || file.id)}">预览</button>
          <button type="button" class="btn btn-sm" data-source-file="${esc(file.id)}" aria-label="下载 ${esc(file.name || file.id)}">下载</button>
        </div>`).join('');
  }
  function bind(wrap, files) {
    wrap.querySelectorAll('[data-preview-index]').forEach(b => {
      b.onclick = () => previewAttachment(files[b.dataset.previewIndex]);
    });
    wrap.querySelectorAll('[data-source-file]').forEach((b, i) => {
      b.onclick = () => download(files[i].path);
    });
  }
  function original(file) {
    const base = '/files/' + encodeURIComponent(file.id);
    return { ...file, path: base + '/download', preview: base + '/preview' };
  }
  function report(file) {
    const base = '/reports/' + encodeURIComponent(file.id);
    return { ...file, path: base + '/download', preview: base + '/preview' };
  }
  // 原件接口只返回二进制。按文件头识别安全的预览类型，不直接嵌入上传网址。
  function previewAttachment({ id, name, path, preview, local }) {
    const title = name || '附件 ' + id;
    const controller = new AbortController();
    const { signal } = controller;
    let url;
    modal({
      title: '附件预览 · ' + title, width: 900,
      body: '<div class="source-preview" aria-live="polite">正在加载附件…</div>',
      foot: local ? '<button class="btn btn-primary" data-close>返回表单</button>' : '<button class="btn" data-download>下载原件</button><button class="btn btn-primary" data-close>返回详情</button>',
      onMount(wrap) {
        if (!local) wrap.querySelector('[data-download]').onclick = () => download(path);
        show(wrap.querySelector('.source-preview'));
      },
      onClose() {
        controller.abort();
        if (url) URL.revokeObjectURL(url);
      }
    });
    async function show(host) {
      try {
        const res = local || await fetch('/api' + path, { credentials: 'same-origin', signal });
        if (signal.aborted) return;
        if (!local && !res.ok) {
          host.textContent = res.status === 403 ? '没有该附件的查看权限' : res.status === 401 ? '登录已失效，请重新登录' : '附件不可用，请重试或联系档案维护人';
          return;
        }
        const blob = local || await res.blob();
        const head = String.fromCharCode(...new Uint8Array(await blob.slice(0, 16).arrayBuffer()));
        if (signal.aborted) return;
        const type = head.startsWith('%PDF-') ? 'application/pdf'
          : head.startsWith('\x89PNG\r\n\x1a\n') ? 'image/png'
          : head.startsWith('\xff\xd8\xff') ? 'image/jpeg'
          : /^GIF8[79]a/.test(head) ? 'image/gif'
          : /^RIFF[\s\S]{4}WEBP/.test(head) ? 'image/webp' : null;
        if (!type) {
          if (/\.(txt|csv)$/i.test(title) && blob.size <= 1024 * 1024) {
            const text = await blob.text();
            if (signal.aborted) return;
            const pre = document.createElement('pre');
            pre.textContent = text || '附件内容为空';
            host.replaceChildren(pre);
          } else host.textContent = local ? '此文件暂不支持预览，请在本机打开原件核对。' : '此附件暂不支持在线预览，请下载原件查看。';
          return;
        }
        const pdf = type === 'application/pdf';
        if (!pdf || local) url = URL.createObjectURL(blob.slice(0, blob.size, type));
        const src = pdf && !local ? '/api' + preview : url;
        const open = document.createElement('a');
        open.href = src;
        open.target = '_blank';
        open.rel = 'noopener';
        open.textContent = '新窗口查看原件';
        const media = document.createElement(pdf ? 'div' : 'img');
        host.replaceChildren(open, media);
        if (pdf) {
          media.textContent = '正在加载正文…';
          try { await renderAttachmentPdf(media, blob, signal); }
          catch { if (!signal.aborted) media.textContent = '无法预览，请在新窗口查看原件。'; }
        } else {
          media.title = media.alt = title;
          media.onerror = () => { if (!signal.aborted) media.replaceWith('预览失败，请打开原件查看。'); };
          media.src = src;
        }
      } catch {
        if (!signal.aborted) host.textContent = '附件加载失败，请重新预览。';
      }
    }
  }



  function picker(input, existing = [], change = () => {}, replace = true) {
    const root = document.createElement('div');
    root.className = 'attachment-picker';
    input.before(root);
    input.hidden = true;
    root.innerHTML = '<div class="saved-files">' + list(existing) + '</div>' +
      '<button type="button" class="btn" data-choose></button>' +
      '<div class="pending-files" aria-live="polite"></div>';
    bind(root, existing);
    const choose = root.querySelector('[data-choose]');
    const pending = root.querySelector('.pending-files');
    choose.disabled = input.disabled;
    choose.onclick = () => input.click();
    function update() {
      const files = Array.from(input.files);
      choose.textContent = (files.length ? '重新选择' : '选择文件') + (input.multiple ? '（可多选）' : '');
      pending.replaceChildren();
      if (replace && files.length && existing.length) pending.textContent = '保存后将替换全部原附件，移除所有待上传文件可保留原附件。';
      files.forEach((file, i) => {
        const row = document.createElement('div');
        row.className = 'file-chip';
        row.innerHTML = '<button type="button" class="source-name"></button><span>待上传</span>' +
          '<button type="button" class="btn btn-sm">预览</button><button type="button" class="btn btn-sm">移除</button>';
        const [name, view, remove] = row.querySelectorAll('button');
        name.textContent = file.name;
        view.setAttribute('aria-label', '预览 ' + file.name);
        remove.setAttribute('aria-label', '移除 ' + file.name);
        name.onclick = view.onclick = () => previewAttachment({ name: file.name, local: file });
        remove.onclick = () => {
          const next = new DataTransfer();
          files.forEach((f, index) => { if (index !== i) next.items.add(f); });
          input.files = next.files;
          update();
          choose.focus();
        };
        pending.append(row);
      });
      change(files[0]);
    }
    input.onchange = update;
    root.ondragover = e => e.preventDefault();
    root.ondrop = e => {
      e.preventDefault();
      const files = e.dataTransfer.files;
      if (input.disabled || !files.length) return;
      if (!input.multiple && files.length > 1) {
        update();
        pending.prepend('一次只能选择一个文件，本次拖入未生效。');
        return;
      }
      input.files = files;
      update();
    };
    update();
  }

  return { list, bind, original, report, picker };
};
