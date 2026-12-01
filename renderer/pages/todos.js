/* 待办：最轻的清单，只记开始和完成 */
(function () {
  'use strict';
  window.Pages = window.Pages || {};

  function split(items) {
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
      <div class="todo-row" data-id="${item.id}">
        <button class="todo-check ${done ? 'on' : ''}" data-act="toggle" data-id="${item.id}" title="${
      done ? '取消完成' : '标记完成'
    }">${UI.icon('check', 12)}</button>
        <div class="todo-title ${done ? 'done' : ''}" data-act="edit" data-id="${item.id}">${UI.esc(
      item.title
    )}</div>
        <span class="todo-time">${
          done ? '完成 ' + UI.esc(String(item.done_at || '').slice(5, 16)) : '开始 ' + UI.esc(String(item.created_at || '').slice(5, 16))
        }</span>
        <button class="todo-del" data-act="del" data-id="${item.id}" title="删除">✕</button>
      </div>`;
  }

  window.Pages.todos = async function (root, params, app) {
    let items = await window.api.todos.list();

    function html() {
      const { pending, done } = split(items);
      return `
      <div class="page" style="max-width:820px">
        <div class="page-head">
          <div class="page-head-left">
            <div class="eyebrow">事务清单</div>
            <div class="page-title">待办</div>
            <div class="page-sub">未完成 ${pending.length} · 已完成 ${done.length} · 只记开始和结果</div>
          </div>
          <div class="head-actions">
            <button class="btn" data-act="window">${UI.icon('popup', 14)}打开悬浮窗</button>
          </div>
        </div>

        <div class="row mb-12">
          <input class="input" id="todo-input" placeholder="要做什么？回车添加" />
          <button class="btn btn-primary" data-act="add">添加</button>
        </div>

        <div class="todo-sec">
          <div class="todo-sec-head">未完成 <span>${pending.length}</span></div>
          ${
            pending.length
              ? pending.map((i) => rowHtml(i, false)).join('')
              : '<div class="hint" style="padding:6px 2px">没有未完成的事项。</div>'
          }
        </div>

        <div class="todo-sec">
          <div class="todo-sec-head">已完成 <span>${done.length}</span></div>
          ${
            done.length
              ? done.map((i) => rowHtml(i, true)).join('')
              : '<div class="hint" style="padding:6px 2px">勾选后的事项会出现在这里，越晚勾选的越靠下。</div>'
          }
        </div>
      </div>`;
    }

    function render() {
      root.innerHTML = html();
      const input = root.querySelector('#todo-input');
      if (input) input.focus();
    }

    async function save() {
      await window.api.todos.save(items);
    }

    async function add() {
      const input = root.querySelector('#todo-input');
      const title = (input.value || '').trim();
      if (!title) return;
      items.push({
        id: 'td-' + Date.now().toString(36) + '-' + Math.random().toString(16).slice(2, 5),
        title,
        created_at: FTModels.nowIso(),
        done: false,
        done_at: '',
      });
      await save();
      render();
    }

    root.onkeydown = (e) => {
      if (e.key === 'Enter' && e.target.id === 'todo-input') {
        e.preventDefault();
        add();
      }
    };

    root.onclick = async (e) => {
      const el = e.target.closest('[data-act]');
      if (!el) return;
      const act = el.dataset.act;
      const id = el.dataset.id;

      if (act === 'add') {
        await add();
        return;
      }
      if (act === 'window') {
        await window.api.todos.openWindow();
        UI.toast('待办悬浮窗已打开');
        return;
      }

      const item = items.find((x) => x.id === id);
      if (!item) return;

      if (act === 'toggle') {
        item.done = !item.done;
        item.done_at = item.done ? FTModels.nowIso() : '';
        await save();
        render();
        return;
      }
      if (act === 'del') {
        items = items.filter((x) => x.id !== id);
        await save();
        render();
        return;
      }
      if (act === 'edit') {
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
    };

    app.todosChanged = async () => {
      items = await window.api.todos.list();
      render();
    };

    render();
  };
})();
