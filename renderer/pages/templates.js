/* 模板库 */
(function () {
  'use strict';
  window.Pages = window.Pages || {};

  function rowHtml(t) {
    const v = t.versions[t.versions.length - 1];
    return `
      <div class="tpl-row ${t.enabled ? '' : 'disabled'}" data-id="${t.id}">
        <button class="tpl-star ${t.favorite ? 'on' : ''}" data-act="fav" title="${
      t.favorite ? '取消收藏' : '收藏'
    }">${UI.icon('star', 17)}</button>
        <div class="tpl-main">
          <div class="tpl-name-line">
            <span class="tpl-name">${UI.esc(v.name)}</span>
            <span class="chip">v${v.version}</span>
            ${t.enabled ? '' : '<span class="chip chip-amber">已停用</span>'}
          </div>
          ${v.description ? `<div class="tpl-desc">${UI.esc(v.description)}</div>` : ''}
          <div class="tpl-meta">
            <span>${v.steps.length} 个步骤</span><i class="sep"></i>
            <span>${v.fields.length} 个变量</span><i class="sep"></i>
            <span>修改于 ${UI.esc(FTModels.fmtTs(t.updated_at))}</span><i class="sep"></i>
            <span>用过 ${t.use_count || 0} 次</span>
          </div>
        </div>
        <div class="tpl-actions">
          <button class="btn btn-sm" data-act="dup">${UI.icon('copy', 13)}复制</button>
          <button class="btn btn-sm" data-act="toggle">${
            t.enabled ? '停用' : '启用'
          }</button>
          <button class="btn btn-sm btn-primary" data-act="edit">编辑</button>
        </div>
      </div>`;
  }

  window.Pages.templates = async function (root, params, app) {
    const list = await window.api.templates.list();
    const enabledCount = list.filter((t) => t.enabled).length;

    root.innerHTML = `
      <div class="page">
        <div class="page-head">
          <div class="page-head-left">
            <div class="eyebrow">编辑模式</div>
            <div class="page-title">模板库</div>
            <div class="page-sub">共 ${list.length} 个模板 · ${enabledCount} 个启用 · 保存即生成新版本，进行中的实例锁定旧版本</div>
          </div>
          <div class="head-actions">
            <button class="btn btn-primary" data-act="new">${UI.icon('plus', 15)}新建模板</button>
          </div>
        </div>
        ${
          list.length
            ? `<div class="tpl-list">${list.map(rowHtml).join('')}</div>`
            : `<div class="empty">
                 <div class="empty-ico">${UI.icon('layers', 24)}</div>
                 <div class="empty-title">还没有模板</div>
                 <div class="empty-text">先建一个流程模板：写清楚步骤、需要填的变量和验收清单，之后每次部署就从这里发起。</div>
                 <button class="btn btn-primary" data-act="new">${UI.icon('plus', 15)}新建第一个模板</button>
               </div>`
        }
        <div class="hint" style="margin-top:14px">
          点击整行进入编辑 · 停用的模板不会出现在「开始使用」里
        </div>
      </div>`;

    root.onclick = async (e) => {
      const newBtn = e.target.closest('[data-act="new"]');
      if (newBtn) {
        app.go('editor', { id: null });
        return;
      }

      const row = e.target.closest('.tpl-row');
      if (!row) return;
      const actEl = e.target.closest('[data-act]');
      const action = actEl ? actEl.dataset.act : 'edit';
      const id = row.dataset.id;
      const tpl = await window.api.templates.get(id);
      if (!tpl) {
        UI.toast('模板读取失败', 'err');
        return;
      }

      if (action === 'edit') {
        app.go('editor', { id });
        return;
      }

      if (action === 'fav') {
        tpl.favorite = !tpl.favorite;
        await window.api.templates.save(tpl);
        app.refresh();
        return;
      }

      if (action === 'toggle') {
        tpl.enabled = !tpl.enabled;
        await window.api.templates.save(tpl);
        UI.toast(tpl.enabled ? '已启用' : '已停用，不会出现在开始使用列表');
        app.refresh();
        return;
      }

      if (action === 'dup') {
        const now = FTModels.nowIso();
        const latest = tpl.versions[tpl.versions.length - 1];
        const copy = {
          id: 'tpl-' + Date.now().toString(36) + '-' + Math.random().toString(16).slice(2, 6),
          enabled: true,
          favorite: false,
          created_at: now,
          updated_at: now,
          last_used_at: '',
          use_count: 0,
          versions: [
            Object.assign({}, JSON.parse(JSON.stringify(latest)), {
              version: 1,
              saved_at: now,
              name: latest.name + '（副本）',
            }),
          ],
        };
        await window.api.templates.save(copy);
        UI.toast('已复制为「' + copy.versions[0].name + '」');
        app.refresh();
      }
    };
  };
})();
