/* 工作记录详情：编辑条目、导出、提取模板、导入提案 */
(function () {
  'use strict';
  window.Pages = window.Pages || {};

  function entryHtml(entry, i) {
    return `
      <div class="wl-entry" data-i="${i}">
        <span class="wl-time">${UI.esc(String(entry.at || '').slice(11, 16))}</span>
        <div class="wl-text">
          ${UI.esc(entry.text)}
          ${entry.note ? `<div class="wl-note">备注：${UI.esc(entry.note)}</div>` : ''}
        </div>
        <div class="wl-tools">
          <button class="btn btn-sm btn-ghost" data-act="edit-entry" data-i="${i}">改</button>
          <button class="btn btn-sm btn-ghost" data-act="del-entry" data-i="${i}">删</button>
        </div>
      </div>`;
  }

  function proposalPreview(p) {
    const fields = (p.fields || [])
      .map((f) => `${UI.esc(f.label)} <span class="mono faint">{${UI.esc(f.key)}}</span>`)
      .join('、');
    const steps = (p.steps || [])
      .map((s, i) => `<div style="padding:3px 0">${i + 1}. ${UI.esc(s.title)}</div>`)
      .join('');
    return `
      <div style="font-size:12.5px;line-height:1.8">
        <div><b>${UI.esc(p.name)}</b> ${p.description ? `<span class="muted">· ${UI.esc(p.description)}</span>` : ''}</div>
        <div class="mt-8">变量：${fields || '（无）'}</div>
        <div class="mt-8">${steps || '（没有步骤）'}</div>
        <div class="mt-8">验收：${(p.acceptance || []).map(UI.esc).join('、') || '（无）'}</div>
      </div>`;
  }

  window.Pages.worklog = async function (root, params, app) {
    const id = params.id;
    let worklog = await window.api.worklogs.get(id);
    if (!worklog) {
      root.innerHTML = '<div class="error-box">工作记录不存在或已删除。</div>';
      return;
    }
    let proposal = await window.api.proposals.get(id);

    function html() {
      const entries = worklog.entries || [];
      return `
      <div class="page" style="max-width:960px">
        <div class="page-head">
          <div class="page-head-left">
            <div class="eyebrow">
              <button class="back-link" data-act="back">${UI.icon('arrowLeft', 13)}工作记录</button>
              <span>${worklog.status === 'finished' ? '已结束' : '记录中'}</span>
            </div>
            <div class="page-title">${UI.esc(worklog.name)}</div>
            <div class="page-sub">${entries.length} 条记录 · 创建于 ${UI.esc(
        worklog.created_at
      )} · 更新于 ${UI.esc(FTModels.fmtTs(worklog.updated_at))}</div>
          </div>
          <div class="head-actions">
            <button class="btn" data-act="record">${UI.icon('popup', 14)}继续记录</button>
            <button class="btn" data-act="export">导出 Markdown</button>
            <button class="btn" data-act="rename">重命名</button>
            <button class="btn btn-primary" data-act="extract">提取模板</button>
          </div>
        </div>

        ${
          proposal.exists
            ? `<div class="card mb-12" style="border-color:#c7b7f7">
                 <div class="card-head">
                   <div class="card-title"><span class="dot" style="background:#7c3aed"></span>发现模板提案</div>
                   <div class="card-sub">${
                     proposal.errors && proposal.errors.length
                       ? '校验未通过'
                       : '可导入模板库'
                   }</div>
                 </div>
                 <div class="card-body">
                   <div style="font-size:12.5px">
                     <b>${UI.esc((proposal.proposal && proposal.proposal.name) || '未命名')}</b>
                     · ${((proposal.proposal && proposal.proposal.steps) || []).length} 个步骤
                     · ${((proposal.proposal && proposal.proposal.fields) || []).length} 个变量
                   </div>
                   ${
                     proposal.errors && proposal.errors.length
                       ? `<div class="hint" style="color:#b45309;margin-top:6px">${proposal.errors
                           .map(UI.esc)
                           .join('；')}</div>`
                       : ''
                   }
                   <div class="row mt-12">
                     <button class="btn btn-sm" data-act="preview-proposal">查看</button>
                     ${
                       proposal.errors && proposal.errors.length
                         ? ''
                         : '<button class="btn btn-sm btn-primary" data-act="import-proposal">导入模板库</button>'
                     }
                     <button class="btn btn-sm btn-ghost" data-act="discard-proposal">丢弃</button>
                     <button class="btn btn-sm btn-ghost" data-act="refresh-proposal">检查提案</button>
                   </div>
                 </div>
               </div>`
            : ''
        }

        <div class="card mb-12">
          <div class="card-head">
            <div class="card-title"><span class="dot"></span>记录内容</div>
            <div class="card-sub">${entries.length} 条</div>
          </div>
          <div class="card-body">
            ${
              entries.length
                ? `<div class="wl-list">${entries.map(entryHtml).join('')}</div>`
                : '<div class="hint">还没有记录。点「继续记录」打开记录小窗，或者直接在下面输入。</div>'
            }
            <div class="row" style="margin-top:14px">
              <input class="input" id="new-entry" placeholder="刚做了什么？回车添加" />
              <button class="btn btn-primary" data-act="add-entry">添加</button>
            </div>
          </div>
        </div>

        <div class="row" style="justify-content:flex-end;gap:8px">
          <button class="btn btn-danger" data-act="delete">删除这条记录</button>
        </div>
      </div>`;
    }

    function render() {
      root.innerHTML = html();
    }

    async function reload() {
      const fresh = await window.api.worklogs.get(id);
      if (!fresh) {
        root.innerHTML = '<div class="error-box">工作记录不存在或已删除。</div>';
        app.worklogChanged = null;
        return;
      }
      worklog = fresh;
      proposal = await window.api.proposals.get(id);
      render();
    }

    async function addEntry(text) {
      const value = String(text || '').trim();
      if (!value) return;
      if (!worklog) {
        UI.toast('工作记录已删除，无法继续记录', 'err');
        return;
      }
      worklog.entries = worklog.entries || [];
      worklog.entries.push({ at: FTModels.nowIso(), text: value, note: '', shots: [] });
      await window.api.worklogs.save(worklog);
      render();
    }

    root.onkeydown = (e) => {
      if (e.key === 'Enter' && e.target.id === 'new-entry') {
        e.preventDefault();
        addEntry(e.target.value);
      }
    };

    root.onclick = async (e) => {
      const el = e.target.closest('[data-act]');
      if (!el) return;
      const act = el.dataset.act;
      const idx = Number(el.dataset.i);

      try {
        if (act === 'back') {
          app.go('worklogs');
          return;
        }

        if (act === 'record') {
          await window.api.worklogs.openOverlay(id);
          return;
        }

        if (act === 'rename') {
          const res = await UI.formModal({
            title: '重命名工作记录',
            fields: [{ name: 'name', label: '名称', value: worklog.name, required: true }],
            okText: '保存',
          });
          if (!res) return;
          worklog.name = res.name;
          await window.api.worklogs.save(worklog);
          render();
          return;
        }

        if (act === 'export') {
          const file = await window.api.worklogs.exportMd(id);
          UI.toast('已导出：' + file);
          return;
        }

        if (act === 'add-entry') {
          await addEntry(root.querySelector('#new-entry').value);
          return;
        }

        if (act === 'edit-entry') {
          const entry = worklog.entries[idx];
          const res = await UI.formModal({
            title: '修改记录',
            fields: [
              { name: 'text', label: '做了什么', value: entry.text, required: true, type: 'textarea' },
              { name: 'note', label: '备注', value: entry.note || '' },
            ],
            okText: '保存',
          });
          if (!res) return;
          entry.text = res.text;
          entry.note = res.note;
          await window.api.worklogs.save(worklog);
          render();
          return;
        }

        if (act === 'del-entry') {
          worklog.entries.splice(idx, 1);
          await window.api.worklogs.save(worklog);
          render();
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
          app.go('worklogs');
          return;
        }

        if (act === 'extract') {
          const res = await window.api.worklogs.extract(id);
          const m = UI.modal({
            title: '提取 / 优化模板',
            sub: res.opened ? '已打开 DeepSeek Harness' : '未能自动打开 DeepSeek Harness',
            body: `<div style="font-size:12.5px;line-height:2">
              1. 提示词已复制到剪贴板（包含工作记录路径）<br />
              2. 在 DSH 里新建会话，工作区选 <span class="mono">${UI.esc(
                window.FT.root
              )}</span><br />
              3. 粘贴并发送，等它写出提案文件<br />
              4. 回到本页点「检查提案」
            </div>
            <div class="evidence-path" style="margin-top:10px">${UI.esc(res.proposalFile)}</div>`,
            actions: [
              {
                label: '复制提示词',
                onClick: () => {
                  UI.copyText(res.prompt);
                  UI.toast('提示词已复制');
                },
              },
              {
                label: '打开 DSH',
                kind: 'btn-primary',
                onClick: async () => {
                  const opened = await window.api.dsh.open();
                  UI.toast(opened ? '已尝试打开 DSH' : '没找到 DSH，请检查 config/settings.json', opened ? 'ok' : 'err');
                },
              },
              { label: '关闭', onClick: () => m.close() },
            ],
          });
          return;
        }

        if (act === 'refresh-proposal') {
          await reload();
          UI.toast(proposal.exists ? '发现提案' : '还没有提案文件');
          return;
        }

        if (act === 'preview-proposal') {
          const m = UI.modal({
            title: '模板提案预览',
            body: proposalPreview(proposal.proposal || {}),
            actions: [{ label: '关闭', onClick: () => m.close() }],
          });
          return;
        }

        if (act === 'import-proposal') {
          const res = await window.api.proposals.import(id);
          if (!res.ok) {
            UI.toast('导入失败：' + (res.errors || []).join('；'), 'err');
            return;
          }
          UI.toast('已导入模板「' + res.name + '」');
          app.go('templates');
          return;
        }

        if (act === 'discard-proposal') {
          const ok = await UI.confirm({
            title: '丢弃提案',
            message: '确认删除这份模板提案文件？',
            okText: '丢弃',
            danger: true,
          });
          if (!ok) return;
          await window.api.proposals.discard(id);
          await reload();
          UI.toast('已丢弃');
        }
      } catch (err) {
        console.error(err);
        UI.toast('操作失败：' + ((err && err.message) || err), 'err');
      }
    };

    app.worklogChanged = async (changedId) => {
      if (changedId !== id) return;
      await reload();
    };

    render();
  };
})();
