/* 工作记录列表 */
(function () {
  'use strict';
  window.Pages = window.Pages || {};

  function cardHtml(worklog) {
    const count = (worklog.entries || []).length;
    const status = worklog.status === 'finished' ? '已结束' : '记录中';
    return `
      <div class="tpl-row" data-id="${worklog.id}">
        <div class="tpl-main">
          <div class="tpl-name-line">
            <span class="tpl-name">${UI.esc(worklog.name)}</span>
            <span class="chip">${status}</span>
            <span class="chip">${count} 条</span>
            ${
              worklog.extracted_template_id
                ? '<span class="chip" style="background:#e7f7f0;color:#047857">已提取模板</span>'
                : ''
            }
          </div>
          <div class="tpl-meta">
            <span>创建 ${UI.esc(worklog.created_at || '')}</span><i class="sep"></i>
            <span>更新 ${UI.esc(FTModels.fmtTs(worklog.updated_at) || '—')}</span>
          </div>
        </div>
        <div class="tpl-actions">
          <button class="btn btn-sm" data-act="record">继续记录</button>
          <button class="btn btn-sm" data-act="open">查看</button>
          <button class="btn btn-sm btn-ghost" data-act="delete">删除</button>
        </div>
      </div>`;
  }

  window.Pages.worklogs = async function (root, params, app) {
    const list = await window.api.worklogs.list();

    root.innerHTML = `
      <div class="page">
        <div class="page-head">
          <div class="page-head-left">
            <div class="eyebrow">先干活，后成模板</div>
            <div class="page-title">工作记录</div>
            <div class="page-sub">边做边记，结束后提取成模板；共 ${list.length} 条记录</div>
          </div>
          <div class="head-actions">
            <button class="btn btn-primary" data-act="new">${UI.icon('plus', 15)}新建记录</button>
          </div>
        </div>
        ${
          list.length
            ? `<div class="tpl-list">${list.map(cardHtml).join('')}</div>`
            : `<div class="empty">
                 <div class="empty-ico">${UI.icon('fileText', 24)}</div>
                 <div class="empty-title">还没有工作记录</div>
                 <div class="empty-text">新建一条记录，在悬浮小窗里一行一行写下你干了什么；做完之后可以让 DSH 提取成模板。</div>
                 <button class="btn btn-primary" data-act="new">${UI.icon('plus', 15)}新建第一条记录</button>
               </div>`
        }
        <div class="hint" style="margin-top:14px">
          记录保存在 data\\worklogs\\ 下；每条记录都能导出 Markdown 或交给 DSH 提取模板
        </div>
      </div>`;

    async function createAndRecord() {
      const worklog = await window.api.worklogs.create({});
      app.go('worklog', { id: worklog.id });
      try {
        await window.api.worklogs.openOverlay(worklog.id);
      } catch (err) {
        UI.toast('记录窗打开失败：' + ((err && err.message) || err), 'err');
      }
    }

    root.onclick = async (e) => {
      const el = e.target.closest('[data-act]');
      if (!el) return;
      const act = el.dataset.act;

      if (act === 'new') {
        await createAndRecord();
        return;
      }

      const row = e.target.closest('.tpl-row');
      if (!row) return;
      const id = row.dataset.id;
      const worklog = await window.api.worklogs.get(id);
      if (!worklog) {
        UI.toast('记录不存在', 'err');
        return;
      }

      if (act === 'open') {
        app.go('worklog', { id });
        return;
      }
      if (act === 'record') {
        await window.api.worklogs.openOverlay(id);
        app.go('worklog', { id });
        return;
      }
      if (act === 'delete') {
        const ok = await UI.confirm({
          title: '删除工作记录',
          message: `确认删除「${worklog.name}」？记录内容会一并删除。`,
          okText: '删除',
          danger: true,
        });
        if (!ok) return;
        await window.api.worklogs.remove(id);
        UI.toast('已删除');
        app.refresh();
      }
    };

    root.ondblclick = (e) => {
      const row = e.target.closest('.tpl-row');
      if (row) app.go('worklog', { id: row.dataset.id });
    };
  };
})();
