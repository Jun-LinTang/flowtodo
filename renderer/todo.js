/* 待办小窗：未完成在上，已完成在下，最新勾选的排最下面 */
(function () {
  'use strict';

  const $ = (sel) => document.querySelector(sel);
  let items = [];
  let fitted = false;

  function fitWindow() {
    if (fitted) return;
    fitted = true;
    requestAnimationFrame(() => {
      const head = document.querySelector('.td-head').offsetHeight;
      const foot = document.querySelector('.td-foot').offsetHeight;
      const list = document.querySelector('.td-list');
      const content = Array.from(list.children).reduce((sum, el) => sum + el.offsetHeight, 0);
      window.api.todos.fit(head + foot + Math.min(content, 420) + 4);
    });
  }

  function split() {
    const pending = items
      .filter((i) => !i.done)
      .sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')));
    const done = items
      .filter((i) => i.done)
      .sort((a, b) => String(a.done_at || '').localeCompare(String(b.done_at || '')));
    return { pending, done };
  }

  function rowHtml(item, done) {
    return `
      <div class="td-item ${done ? 'done' : ''}" data-id="${item.id}">
        <button class="td-check ${done ? 'on' : ''}" data-act="toggle" data-id="${item.id}">${UI.icon(
      'check',
      12
    )}</button>
        <div class="td-main">
          <div class="td-title" data-act="edit" data-id="${item.id}">${UI.esc(item.title)}</div>
          <div class="td-time">${done ? '完成 ' : '开始 '}${UI.esc(
      String(done ? item.done_at : item.created_at || '').slice(5, 16)
    )}</div>
        </div>
        <button class="td-del" data-act="del" data-id="${item.id}" title="删除">✕</button>
      </div>`;
  }

  function render() {
    const { pending, done } = split();
    $('#td-count').textContent = `${pending.length} 项未完成`;
    $('#td-list').innerHTML = `
      <div class="td-sec-head">未完成 <b>${pending.length}</b></div>
      ${
        pending.length
          ? pending.map((i) => rowHtml(i, false)).join('')
          : '<div class="td-empty">没有未完成的事项</div>'
      }
      <div class="td-sec-head done">已完成 <b>${done.length}</b></div>
      ${
        done.length
          ? done.map((i) => rowHtml(i, true)).join('')
          : '<div class="td-empty">勾选后会移到这里</div>'
      }`;
    fitWindow();
  }

  async function load() {
    items = await window.api.todos.list();
    render();
  }

  async function save() {
    await window.api.todos.save(items);
  }

  async function add() {
    const input = $('#td-input');
    const title = (input.value || '').trim();
    if (!title) return;
    items.push({
      id: 'td-' + Date.now().toString(36) + '-' + Math.random().toString(16).slice(2, 5),
      title,
      created_at: FTModels.nowIso(),
      done: false,
      done_at: '',
    });
    input.value = '';
    await save();
    render();
    input.focus();
  }

  async function toggle(id) {
    const item = items.find((x) => x.id === id);
    if (!item) return;
    item.done = !item.done;
    item.done_at = item.done ? FTModels.nowIso() : '';
    await save();
    render();
  }

  async function remove(id) {
    items = items.filter((x) => x.id !== id);
    await save();
    render();
  }

  async function edit(id) {
    const item = items.find((x) => x.id === id);
    if (!item) return;
    const res = await UI.formModal({
      title: '修改待办',
      fields: [{ name: 'title', label: '标题', value: item.title, required: true }],
      okText: '保存',
    });
    if (!res) return;
    item.title = res.title;
    await save();
    render();
  }

  $('#td-list').addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const id = el.dataset.id;
    if (el.dataset.act === 'toggle') toggle(id);
    else if (el.dataset.act === 'del') remove(id);
    else if (el.dataset.act === 'edit') edit(id);
  });

  $('#td-add').addEventListener('click', add);
  $('#td-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      add();
    }
  });
  $('#td-expand').innerHTML = UI.icon('popup', 13);
  $('#td-close').innerHTML = UI.icon('x', 13);
  $('#td-close').addEventListener('click', () => window.api.todos.closeWindow());
  $('#td-expand').addEventListener('click', () =>
    window.api.overlay.focusMain({ route: 'todos' })
  );

  window.api.onTodosChanged(load);
  load();
})();
