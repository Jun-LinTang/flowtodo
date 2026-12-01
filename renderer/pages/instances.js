/* 实例列表 */
(function () {
  'use strict';
  window.Pages = window.Pages || {};

  const PILL = {
    running: 'pill-blue',
    paused: 'pill-amber',
    blocked: 'pill-red',
    pending_accept: 'pill-purple',
    done: 'pill-green',
    voided: 'pill-gray',
  };

  function rowHtml(inst) {
    const done = FTModels.doneCount(inst);
    const total = inst.steps.length;
    const pct = total ? Math.round((done / total) * 100) : 0;
    return `
      <div class="inst-row" data-id="${inst.id}">
        <div class="inst-row-main">
          <div class="inst-row-name">${UI.esc(inst.name)}</div>
          <div class="inst-row-meta">
            <span class="pill ${PILL[inst.status] || 'pill-gray'}"><span class="dot"></span>${
      FTModels.INSTANCE_STATUS[inst.status] || inst.status
    }</span>
            <span>${UI.esc(inst.template_name)} v${inst.template_version}</span>
            <span>·</span>
            <span>${UI.esc(inst.created_at)}</span>
            ${inst.acceptor ? `<span>·</span><span>验收人 ${UI.esc(inst.acceptor)}</span>` : ''}
          </div>
        </div>
        <div class="inst-row-progress">
          <div class="progress ${done === total ? 'ok' : ''}"><i style="width:${pct}%"></i></div>
          <div class="t">${done}/${total}</div>
        </div>
        <div class="inst-row-actions">
          <button class="btn btn-sm" data-act="open">打开</button>
          <button class="btn btn-sm btn-ghost" data-act="report" title="导出报告">${UI.icon(
            'download',
            13
          )}</button>
          ${
            inst.status === 'voided'
              ? ''
              : `<button class="btn btn-sm btn-ghost" data-act="void" title="作废">${UI.icon(
                  'trash',
                  13
                )}</button>`
          }
        </div>
      </div>`;
  }

  window.Pages.instances = async function (root, params, app) {
    const list = await window.api.instances.list();
    const groups = [
      ['进行中', list.filter((i) => ['running', 'paused', 'blocked'].includes(i.status))],
      ['待验收', list.filter((i) => i.status === 'pending_accept')],
      ['已完成', list.filter((i) => i.status === 'done')],
      ['已作废', list.filter((i) => i.status === 'voided')],
    ];

    root.innerHTML = `
      <div class="page">
        <div class="page-head">
          <div class="page-head-left">
            <div class="eyebrow">记录</div>
            <div class="page-title">实例列表</div>
            <div class="page-sub">共 ${list.length} 个实例 · 历史实例按当时锁定的模板版本展示</div>
          </div>
          <div class="head-actions">
            <button class="btn" data-act="refresh">${UI.icon('refresh', 14)}刷新</button>
          </div>
        </div>
        ${
          list.length
            ? groups
                .filter(([, items]) => items.length)
                .map(
                  ([title, items]) => `
              <div class="group">
                <div class="group-head">${title}<span class="count">${items.length}</span></div>
                ${items.map(rowHtml).join('')}
              </div>`
                )
                .join('')
            : `<div class="empty">
                 <div class="empty-ico">${UI.icon('list', 24)}</div>
                 <div class="empty-title">还没有实例</div>
                 <div class="empty-text">到「开始使用」选一个模板，填好字段值就能生成第一个实例。</div>
                 <button class="btn btn-primary" data-act="go-start">开始使用</button>
               </div>`
        }
        <div class="hint" style="margin-top:6px">已完成、已作废的实例只读；双击行可直接打开</div>
      </div>`;

    root.onclick = async (e) => {
      const el = e.target.closest('[data-act]');
      const row = e.target.closest('.inst-row');

      if (el && el.dataset.act === 'refresh') {
        app.refresh();
        return;
      }
      if (el && el.dataset.act === 'go-start') {
        app.go('start');
        return;
      }
      if (!row) return;

      const id = row.dataset.id;
      const act = el ? el.dataset.act : 'open';

      if (act === 'open') {
        app.go('instance', { id });
        return;
      }

      if (act === 'report') {
        try {
          const file = await window.api.reports.export(id);
          UI.toast('报告已导出：' + file);
        } catch (err) {
          UI.toast('导出失败：' + ((err && err.message) || err), 'err');
        }
        return;
      }

      if (act === 'void') {
        const inst = await window.api.instances.get(id);
        if (!inst) return;
        const first = await UI.confirm({
          title: '作废实例',
          message: `确认作废「${inst.name}」？\n作废后只能只读查看，记录与截图保留。`,
          okText: '继续',
          danger: true,
        });
        if (!first) return;
        const second = await UI.confirm({
          title: '二次确认',
          message: '再次确认作废？此操作不可撤销。',
          okText: '确认作废',
          danger: true,
        });
        if (!second) return;
        inst.status = 'voided';
        inst.void_reason = '手动作废';
        inst.archived = true;
        await window.api.instances.save(inst);
        await window.api.instances.log(inst.id, '实例', '作废', '手动作废');
        UI.toast('已作废');
        app.refresh();
      }
    };

    root.ondblclick = (e) => {
      const row = e.target.closest('.inst-row');
      if (row) app.go('instance', { id: row.dataset.id });
    };
  };
})();
