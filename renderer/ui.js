/* 通用 UI：图标、Toast、弹窗、表单。 */
(function () {
  'use strict';

  const ICON_PATHS = {
    layers:
      '<path d="M12 2 2 7l10 5 10-5-10-5Z"/><path d="m2 17 10 5 10-5"/><path d="m2 12 10 5 10-5"/>',
    play: '<polygon points="6 3 20 12 6 21 6 3"/>',
    list:
      '<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>',
    settings:
      '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/>',
    star:
      '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
    plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
    copy:
      '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    trash:
      '<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
    arrowLeft:
      '<line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/>',
    arrowRight:
      '<line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>',
    arrowUp: '<line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/>',
    arrowDown: '<line x1="12" y1="5" x2="12" y2="19"/><polyline points="19 12 12 19 5 12"/>',
    check: '<polyline points="20 6 9 17 4 12"/>',
    x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    camera:
      '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2Z"/><circle cx="12" cy="13" r="4"/>',
    folder:
      '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2Z"/>',
    clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
    pause: '<rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/>',
    alert:
      '<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
    inbox:
      '<polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11Z"/>',
    download:
      '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
    search:
      '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
    chevronRight: '<polyline points="9 18 15 12 9 6"/>',
    refresh:
      '<polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/>',
    fileText:
      '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
    alertCircle:
      '<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>',
    popup:
      '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>',
    checkSquare:
      '<polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
  };

  function icon(name, size) {
    const path = ICON_PATHS[name] || '';
    const s = size || 16;
    return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
  }

  function esc(value) {
    return String(value === undefined || value === null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function toast(message, type, ms) {
    const root = document.getElementById('toast-root');
    const node = document.createElement('div');
    node.className = 'toast ' + (type === 'err' ? 'err' : 'ok');
    node.innerHTML = icon(type === 'err' ? 'alertCircle' : 'check') + `<span>${esc(message)}</span>`;
    root.appendChild(node);
    setTimeout(() => {
      node.style.transition = 'opacity .2s';
      node.style.opacity = '0';
      setTimeout(() => node.remove(), 220);
    }, ms || 2600);
  }

  let modalCloser = null;

  function modal(opts) {
    const root = document.getElementById('modal-root');
    root.innerHTML = '';
    const card = document.createElement('div');
    card.className = 'modal';
    card.innerHTML =
      `<div class="modal-head">${esc(opts.title || '')}</div>` +
      (opts.sub ? `<div class="modal-sub">${esc(opts.sub)}</div>` : '') +
      `<div class="modal-body">${opts.body || ''}</div>` +
      `<div class="modal-foot"></div>`;
    const foot = card.querySelector('.modal-foot');
    (opts.actions || []).forEach((action) => {
      const btn = document.createElement('button');
      btn.className = 'btn ' + (action.kind || '');
      btn.textContent = action.label;
      if (action.disabled) btn.disabled = true;
      btn.addEventListener('click', () => action.onClick && action.onClick());
      foot.appendChild(btn);
    });

    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      root.classList.remove('show');
      root.innerHTML = '';
      if (modalCloser === close) modalCloser = null;
      if (opts.onClose) opts.onClose();
    };
    modalCloser = close;

    root.appendChild(card);
    root.classList.add('show');
    root.onclick = (e) => {
      if (e.target === root) close();
    };
    setTimeout(() => {
      const first = card.querySelector('input,textarea,select');
      if (first) {
        first.focus();
        if (first.select) first.select();
      }
    }, 40);
    return { root: card, body: card.querySelector('.modal-body'), close };
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modalCloser) {
      modalCloser();
      modalCloser = null;
    }
  });

  function confirmDialog(opts) {
    return new Promise((resolve) => {
      let done = false;
      const finish = (value) => {
        if (done) return;
        done = true;
        resolve(value);
      };
      const m = modal({
        title: opts.title,
        body: `<div class="muted" style="font-size:12.8px;line-height:1.8">${esc(
          opts.message || ''
        ).replace(/\n/g, '<br>')}</div>`,
        actions: [
          {
            label: opts.cancelText || '取消',
            onClick: () => {
              finish(false);
              m.close();
            },
          },
          {
            label: opts.okText || '确定',
            kind: opts.danger ? 'btn-danger' : 'btn-primary',
            onClick: () => {
              finish(true);
              m.close();
            },
          },
        ],
        onClose: () => finish(false),
      });
    });
  }

  function fieldHtml(f) {
    const id = 'fld_' + f.name;
    let control = '';
    if (f.type === 'textarea') {
      control = `<textarea class="textarea" id="${id}" name="${f.name}" rows="${
        f.rows || 3
      }" placeholder="${esc(f.placeholder || '')}">${esc(f.value || '')}</textarea>`;
    } else if (f.type === 'date') {
      control = `<input class="input" id="${id}" name="${f.name}" type="date" value="${esc(
        f.value || ''
      )}" />`;
    } else if (f.type === 'select') {
      control = `<select class="select" id="${id}" name="${f.name}">${(f.options || [])
        .map(
          (o) =>
            `<option value="${esc(o)}" ${String(o) === String(f.value) ? 'selected' : ''}>${esc(
              o
            )}</option>`
        )
        .join('')}</select>`;
    } else {
      control = `<input class="input" id="${id}" name="${f.name}" value="${esc(
        f.value || ''
      )}" placeholder="${esc(f.placeholder || '')}" />`;
    }
    return `<div class="field" style="margin-bottom:12px">
      <label class="label" for="${id}">${esc(f.label)}${
      f.required ? '<span class="req">*</span>' : ''
    }</label>${control}${f.hint ? `<div class="hint">${esc(f.hint)}</div>` : ''}
    </div>`;
  }

  function formModal(opts) {
    return new Promise((resolve) => {
      const fields = opts.fields || [];
      let done = false;
      const finish = (value) => {
        if (done) return;
        done = true;
        resolve(value);
      };
      let m;
      const submit = () => {
        const values = {};
        for (const f of fields) {
          const el = m.body.querySelector(`[name="${f.name}"]`);
          const value = (el && el.value ? el.value : '').trim();
          if (f.required && !value) {
            toast(`请填写「${f.label}」`, 'err');
            if (el) el.focus();
            return;
          }
          values[f.name] = value;
        }
        finish(values);
        m.close();
      };
      m = modal({
        title: opts.title,
        sub: opts.sub,
        body: fields.map(fieldHtml).join(''),
        actions: [
          {
            label: opts.cancelText || '取消',
            onClick: () => {
              finish(null);
              m.close();
            },
          },
          {
            label: opts.okText || '确定',
            kind: opts.danger ? 'btn-danger' : 'btn-primary',
            onClick: submit,
          },
        ],
        onClose: () => finish(null),
      });
    });
  }

  function fmtBytes(num) {
    let value = Number(num) || 0;
    const units = ['B', 'KB', 'MB', 'GB'];
    let i = 0;
    while (value >= 1024 && i < units.length - 1) {
      value /= 1024;
      i += 1;
    }
    return i === 0 ? `${Math.round(value)} B` : `${value.toFixed(1)} ${units[i]}`;
  }

  function fileUrl(absPath) {
    const normalized = String(absPath).replace(/\\/g, '/');
    return 'file:///' + encodeURI(normalized.replace(/^\/+/, ''));
  }

  function pathJoin() {
    return Array.prototype.join.call(arguments, '\\');
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        return ok;
      } catch {
        return false;
      }
    }
  }

  async function copyPath(target) {
    const ok = await copyText(target);
    if (ok) toast('路径已复制：' + target);
    else toast('复制失败，请手动记录路径', 'err');
    return ok;
  }

  async function openPath(target) {
    let res;
    try {
      res = await window.api.shell.openPath(target);
    } catch (err) {
      res = { ok: false, error: String((err && err.message) || err) };
    }
    if (typeof res === 'string') res = { ok: !res, error: res };
    if (res && res.ok) return true;

    const copied = await copyText(target);
    if (copied) toast('打开失败，路径已复制，可手动粘贴打开');
    else toast('打开失败：' + ((res && res.error) || '未知错误'), 'err');
    return false;
  }

  window.UI = {
    icon,
    esc,
    toast,
    modal,
    confirm: confirmDialog,
    formModal,
    fmtBytes,
    fileUrl,
    pathJoin,
    openPath,
    copyText,
    copyPath,
  };
})();
