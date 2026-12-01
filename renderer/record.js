/* 工作记录小窗：边干活边记录 */
(function () {
  'use strict';

  const esc = UI.esc;
  const $ = (sel) => document.querySelector(sel);
  let id = new URLSearchParams(location.search).get('id');
  let worklog = null;

  async function load() {
    worklog = await window.api.worklogs.get(id);
    render();
  }

  function render() {
    if (!worklog) {
      $('#rec-name').textContent = '记录不存在';
      $('#rec-list').innerHTML = '<div class="rec-empty">这条记录已被删除</div>';
      $('#rec-count').textContent = '';
      return;
    }
    $('#rec-name').textContent = worklog.name;
    $('#rec-count').textContent = (worklog.entries || []).length + ' 条';
    $('#rec-sub').textContent =
      worklog.status === 'finished' ? '已结束' : '记录中 · 自动保存 · 可拖动';

    const entries = worklog.entries || [];
    const list = $('#rec-list');
    if (!entries.length) {
      list.innerHTML = '<div class="rec-empty">还没有记录<br>在下面输入「刚做了什么」，回车添加</div>';
    } else {
      list.innerHTML = entries
        .map(
          (entry, i) => `
        <div class="rec-item">
          <span class="rec-time">${esc(String(entry.at || '').slice(11, 16))}</span>
          <div class="rec-text" data-edit="${i}">${esc(entry.text)}${
            entry.note ? `<div class="rec-note">备注：${esc(entry.note)}</div>` : ''
          }</div>
          <button class="rec-del" data-del="${i}" title="删除">✕</button>
        </div>`
        )
        .join('');
    }
    list.scrollTop = list.scrollHeight;
  }

  async function add() {
    if (!worklog) return;
    const input = $('#rec-input');
    const text = input.value.trim();
    if (!text) return;
    worklog.entries = worklog.entries || [];
    worklog.entries.push({ at: FTModels.nowIso(), text, note: '', shots: [] });
    input.value = '';
    await window.api.worklogs.save(worklog);
    render();
    input.focus();
  }

  async function edit(i) {
    const entry = worklog.entries[i];
    if (!entry) return;
    const res = await UI.formModal({
      title: '修改记录',
      fields: [
        { name: 'text', label: '做了什么', type: 'textarea', value: entry.text, required: true },
        { name: 'note', label: '备注', value: entry.note || '' },
      ],
      okText: '保存',
    });
    if (!res) return;
    entry.text = res.text;
    entry.note = res.note;
    await window.api.worklogs.save(worklog);
    render();
  }

  async function remove(i) {
    if (!worklog) return;
    worklog.entries.splice(i, 1);
    await window.api.worklogs.save(worklog);
    render();
  }

  $('#rec-add').addEventListener('click', add);
  $('#rec-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      add();
    }
  });
  $('#rec-close').addEventListener('click', () => window.api.worklogs.closeOverlay());
  $('#rec-finish').addEventListener('click', async () => {
    if (!worklog) return;
    worklog.status = 'finished';
    await window.api.worklogs.save(worklog);
    UI.toast('已保存');
    setTimeout(() => window.api.worklogs.closeOverlay(), 500);
  });

  $('#rec-list').addEventListener('click', (e) => {
    const del = e.target.closest('[data-del]');
    if (del) {
      remove(Number(del.dataset.del));
      return;
    }
    const ed = e.target.closest('[data-edit]');
    if (ed) edit(Number(ed.dataset.edit));
  });

  window.api.onWorklogChanged(async (changedId) => {
    if (changedId !== id) return;
    worklog = await window.api.worklogs.get(id);
    render();
  });

  window.api.onRecordWorklog(async (newId) => {
    if (!newId || newId === id) return;
    id = newId;
    await load();
  });

  load();
})();
