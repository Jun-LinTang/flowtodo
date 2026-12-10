/* 待办：两周视图（上周 + 本周）与全部未完成 */
(function () {
  'use strict';
  window.Pages = window.Pages || {};

  const pad = (n) => String(n).padStart(2, '0');

  function ymd(d) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function parseYmd(str) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(str || ''));
    if (!m) return null;
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return Number.isNaN(d.getTime()) ? null : d;
  }

  function mondayOf(date) {
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return d;
  }

  function addDays(date, n) {
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    d.setDate(d.getDate() + n);
    return d;
  }

  function planDateOf(item) {
    return String(item.plan_date || String(item.created_at || '').slice(0, 10));
  }

  function rangeText(monday) {
    return `${ymd(monday).replace(/-/g, '.')}–${ymd(addDays(monday, 4)).replace(/-/g, '.')}`;
  }

  function sortByCreated(a, b) {
    return String(a.created_at || '').localeCompare(String(b.created_at || ''));
  }

  function sortByDone(a, b) {
    return String(a.done_at || '').localeCompare(String(b.done_at || ''));
  }

  window.Pages.todos = async function (root, params, app) {
    let items = await window.api.todos.list();
    let view = 'weeks';
    const today = new Date();
    const thisMonday = mondayOf(today);
    let anchor = new Date(thisMonday); // 两周窗口的后一周

    function doneInWeek(item, monday) {
      const day = String(item.done_at || '').slice(0, 10);
      return day >= ymd(monday) && day <= ymd(addDays(monday, 6));
    }

    function weekLabel(monday) {
      const weeks = Math.round((thisMonday - monday) / (7 * 86400000));
      if (weeks === 0) return '本周';
      if (weeks === 1) return '上周';
      if (weeks === 2) return '两周前';
      return `${weeks} 周前`;
    }

    function weekPending(monday) {
      const start = ymd(monday);
      const end = ymd(addDays(monday, 6));
      return items
        .filter((i) => !i.done && planDateOf(i) >= start && planDateOf(i) <= end)
        .sort(
          (a, b) =>
            planDateOf(a).localeCompare(planDateOf(b)) || sortByCreated(a, b)
        );
    }

    function weekDone(monday) {
      return items.filter((i) => i.done && doneInWeek(i, monday)).sort(sortByDone);
    }

    function rowHtml(item) {
      const done = Boolean(item.done);
      const created = String(item.created_at || '').slice(5, 16);
      const doneAt = String(item.done_at || '').slice(5, 16);
      const time = done ? `创建 ${created} · 完成 ${doneAt}` : `创建 ${created}`;
      return `
      <div class="todo-row ${done ? 'is-done' : ''}" data-id="${item.id}">
        <button class="todo-check ${done ? 'on' : ''}" data-act="toggle" data-id="${item.id}" title="${
        done ? '取消完成' : '标记完成'
      }">${UI.icon('check', 12)}</button>
        <div class="todo-main">
          <div class="todo-title ${done ? 'done' : ''}" data-act="edit" data-id="${item.id}">${UI.esc(
        item.title
      )}</div>
          <div class="todo-note ${item.note ? 'has' : ''}" data-act="note" data-id="${
        item.id
      }" title="点击编辑说明">${item.note ? UI.esc(item.note) : '添加说明…'}</div>
        </div>
        <button class="todo-date" data-act="date" data-id="${item.id}" title="修改计划日期">${UI.esc(
        planDateOf(item).slice(5)
      )}</button>
        <span class="todo-time">${UI.esc(time)}</span>
        <button class="todo-del" data-act="del" data-id="${item.id}" title="删除">✕</button>
      </div>`;
    }

    function weekBlock(monday) {
      const pending = weekPending(monday);
      const isAnchor = ymd(monday) === ymd(anchor);
      const done = isAnchor ? weekDone(monday) : [];

      return `
        <section class="todo-week" data-week="${ymd(monday)}">
          <div class="todo-week-head">
            <span class="todo-week-label">${weekLabel(monday)}</span>
            <span class="todo-week-range">${rangeText(monday)}</span>
          </div>
          <div class="todo-list-head">未完成 <span>${pending.length}</span></div>
          <div class="todo-list">
            ${
              pending.length
                ? pending.map(rowHtml).join('')
                : '<div class="todo-empty">这一周没有未完成的任务</div>'
            }
          </div>
          ${
            isAnchor
              ? `<div class="todo-list-head done">已完成 <span>${done.length}</span></div>
                 <div class="todo-list done">
                   ${
                     done.length
                       ? done.map(rowHtml).join('')
                       : '<div class="todo-empty">本周还没有完成的事项</div>'
                   }
                 </div>`
              : ''
          }
        </section>`;
    }

    function allPendingHtml() {
      const pending = items
        .filter((i) => !i.done)
        .sort(
          (a, b) =>
            planDateOf(a).localeCompare(planDateOf(b)) || sortByCreated(a, b)
        );
      return `
        <div class="todo-sec">
          <div class="todo-sec-head">全部未完成 <span>${pending.length}</span></div>
          ${
            pending.length
              ? pending.map(rowHtml).join('')
              : '<div class="hint" style="padding:6px 2px">没有未完成的事项。</div>'
          }
        </div>`;
    }

    function counts() {
      if (view === 'all') {
        return { pending: items.filter((i) => !i.done).length, done: 0 };
      }
      const start = ymd(addDays(anchor, -7));
      const end = ymd(addDays(anchor, 6));
      const pending = items.filter(
        (i) => !i.done && planDateOf(i) >= start && planDateOf(i) <= end
      ).length;
      const done = items.filter((i) => i.done && doneInWeek(i, anchor)).length;
      return { pending, done };
    }

    function html() {
      const c = counts();
      const atNow = anchor.getTime() >= thisMonday.getTime();
      return `
      <div class="page" style="max-width:920px">
        <div class="page-head">
          <div class="page-head-left">
            <div class="eyebrow">事务清单</div>
            <div class="page-title">待办</div>
            <div class="page-sub">${
              view === 'weeks'
                ? `两周内未完成 ${c.pending} · 本周完成 ${c.done}`
                : `全部未完成 ${c.pending}`
            }</div>
          </div>
          <div class="head-actions">
            <button class="btn" data-act="window">${UI.icon('popup', 14)}打开悬浮窗</button>
          </div>
        </div>

        <div class="todo-tabs">
          <button class="todo-tab ${view === 'weeks' ? 'on' : ''}" data-act="view-weeks">两周</button>
          <button class="todo-tab ${view === 'all' ? 'on' : ''}" data-act="view-all">全部未完成</button>
        </div>

        <div class="row mb-12">
          <input class="input" id="todo-input" placeholder="要做什么？回车添加（默认今天）" />
          <button class="btn btn-primary" data-act="add">添加</button>
        </div>

        ${
          view === 'weeks'
            ? `
          <div class="todo-nav">
            <button class="btn btn-sm" data-act="prev-weeks">‹ 上一组</button>
            <span class="todo-range">${rangeText(addDays(anchor, -7))}</span>
            <button class="btn btn-sm" data-act="next-weeks" ${atNow ? 'disabled' : ''}>下一组 ›</button>
            <button class="btn btn-sm" data-act="this-weeks" ${atNow ? 'disabled' : ''}>最近两周</button>
          </div>
          ${weekBlock(addDays(anchor, -7))}
          ${weekBlock(anchor)}`
            : allPendingHtml()
        }
      </div>`;
    }

    function render(focusInput) {
      root.innerHTML = html();
      if (focusInput) {
        const input = root.querySelector('#todo-input');
        if (input) input.focus();
      }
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
        plan_date: ymd(new Date()),
        note: '',
        created_at: FTModels.nowIso(),
        done: false,
        done_at: '',
      });
      await save();
      // 新增后回到最近两周，确保刚加的待办可见
      anchor = new Date(thisMonday);
      view = 'weeks';
      render(true);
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

    async function editTitle(id) {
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

    async function editDate(id) {
      const item = items.find((x) => x.id === id);
      if (!item) return;
      const res = await UI.formModal({
        title: '修改计划日期',
        fields: [
          {
            name: 'plan_date',
            label: '计划日期',
            type: 'date',
            value: planDateOf(item),
            required: true,
          },
        ],
        okText: '保存',
      });
      if (!res) return;
      const parsed = parseYmd(res.plan_date);
      if (!parsed) {
        UI.toast('日期格式不对，应为 YYYY-MM-DD', 'err');
        return;
      }
      item.plan_date = ymd(parsed);
      await save();
      render();
    }

    function startNoteEdit(id) {
      const item = items.find((x) => x.id === id);
      const row = root.querySelector(`.todo-row[data-id="${id}"]`);
      const note = row && row.querySelector('.todo-note');
      if (!item || !note) return;

      const input = document.createElement('input');
      input.className = 'todo-note-input';
      input.value = item.note || '';
      input.placeholder = '这件事具体要干啥（可留空）';
      note.replaceWith(input);
      input.focus();

      let closed = false;
      const commit = async (saveIt) => {
        if (closed) return;
        closed = true;
        if (saveIt) {
          item.note = input.value.trim();
          await save();
        }
        render();
      };
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          commit(true);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          commit(false);
        }
      });
      input.addEventListener('blur', () => commit(true));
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

      if (act === 'view-weeks') {
        view = 'weeks';
        render();
        return;
      }
      if (act === 'view-all') {
        view = 'all';
        render();
        return;
      }
      if (act === 'prev-weeks') {
        anchor = addDays(anchor, -7);
        render();
        return;
      }
      if (act === 'next-weeks') {
        anchor = addDays(anchor, 7);
        if (anchor.getTime() > thisMonday.getTime()) anchor = new Date(thisMonday);
        render();
        return;
      }
      if (act === 'this-weeks') {
        anchor = new Date(thisMonday);
        render();
        return;
      }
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

      if (act === 'toggle') return toggle(id);
      if (act === 'del') return remove(id);
      if (act === 'edit') return editTitle(id);
      if (act === 'date') return editDate(id);
      if (act === 'note') return startNoteEdit(id);
    };

    app.todosChanged = async () => {
      items = await window.api.todos.list();
      render();
    };

    render();
  };
})();
