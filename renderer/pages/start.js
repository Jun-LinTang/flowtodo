/* 开始使用：选模板 → 使用确认 */
(function () {
  'use strict';
  window.Pages = window.Pages || {};

  function splitEnv(value) {
    return String(value || '')
      .split(/[,，、;；]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }

  function cardHtml(t) {
    const v = t.versions[t.versions.length - 1];
    return `
      <div class="start-card" data-id="${t.id}">
        <div class="start-card-top">
          <div class="start-card-name">${UI.esc(v.name)}</div>
          <button class="tpl-star ${t.favorite ? 'on' : ''}" data-act="fav" title="收藏">${UI.icon(
      'star',
      17
    )}</button>
        </div>
        <div class="start-card-desc">${UI.esc(v.description || '没有写说明')}</div>
        <div class="start-card-foot">
          <span class="chip">v${v.version}</span>
          <span>${v.steps.length} 步</span>
          <span>·</span>
          <span>${v.fields.length} 个变量</span>
          <span class="go">使用 ${UI.icon('chevronRight', 13)}</span>
        </div>
      </div>`;
  }

  async function listView(root, app) {
    const all = await window.api.templates.list();
    const list = all.filter((t) => t.enabled);

    root.innerHTML = `
      <div class="page">
        <div class="page-head">
          <div class="page-head-left">
            <div class="eyebrow">使用模式</div>
            <div class="page-title">开始使用</div>
            <div class="page-sub">选一个模板，填写本次的值，生成独立实例</div>
          </div>
          <div class="head-actions">
            <div class="search">
              ${UI.icon('search', 15)}
              <input class="input" id="tpl-search" placeholder="搜索模板名称或标签" />
            </div>
          </div>
        </div>
        ${
          list.length
            ? `<div class="start-grid" id="start-grid">${list.map(cardHtml).join('')}</div>`
            : `<div class="empty">
                 <div class="empty-ico">${UI.icon('play', 24)}</div>
                 <div class="empty-title">没有可用的模板</div>
                 <div class="empty-text">请先到「模板库」新建并启用模板，再回来发起部署。</div>
                 <button class="btn" data-act="go-templates">去模板库</button>
               </div>`
        }
        <div class="hint" style="margin-top:14px">收藏的模板会排在前面</div>
      </div>`;

    const search = root.querySelector('#tpl-search');
    if (search) {
      search.addEventListener('input', () => {
        const q = search.value.trim().toLowerCase();
        root.querySelectorAll('.start-card').forEach((card) => {
          const t = list.find((x) => x.id === card.dataset.id);
          const v = t ? t.versions[t.versions.length - 1] : null;
          const text = [v.name, v.description, (v.tags || []).join(' ')].join(' ').toLowerCase();
          card.classList.toggle('hidden', Boolean(q) && !text.includes(q));
        });
      });
    }

    root.onclick = async (e) => {
      const favBtn = e.target.closest('[data-act="fav"]');
      const card = e.target.closest('.start-card');

      if (favBtn && card) {
        const tpl = await window.api.templates.get(card.dataset.id);
        if (!tpl) return;
        tpl.favorite = !tpl.favorite;
        await window.api.templates.save(tpl);
        app.refresh();
        return;
      }
      if (card) {
        app.go('start', { id: card.dataset.id });
        return;
      }
      if (e.target.closest('[data-act="go-templates"]')) app.go('templates');
    };
  }

  async function confirmView(root, app, id) {
    const tpl = await window.api.templates.get(id);
    if (!tpl) {
      root.innerHTML = '<div class="error-box">模板不存在或已删除。</div>';
      return;
    }
    const version = tpl.versions[tpl.versions.length - 1];
    const values = {};
    (version.fields || []).forEach((f) => {
      values[f.key] = f.default || '';
    });

    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const autoName = `${version.name}-${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(
      d.getHours()
    )}${pad(d.getMinutes())}`;
    const envList = splitEnv(version.environment);

    function fieldHtml(f) {
      const label = `<label class="label">${UI.esc(f.label)}${
        f.required ? '<span class="req">*</span>' : ''
      }</label>`;
      const hint = `<div class="hint">会替换步骤里的 <span class="mono">{${UI.esc(
        f.key
      )}}</span></div>`;
      let control = '';
      if (f.type === 'select') {
        control = `<select class="select" data-fkey="${UI.esc(f.key)}">${(f.options || [])
          .map((o) => `<option ${o === f.default ? 'selected' : ''}>${UI.esc(o)}</option>`)
          .join('')}</select>`;
      } else if (f.type === 'textarea') {
        control = `<textarea class="textarea" rows="3" data-fkey="${UI.esc(
          f.key
        )}">${UI.esc(f.default || '')}</textarea>`;
      } else {
        control = `<input class="input" data-fkey="${UI.esc(f.key)}" value="${UI.esc(
          f.default || ''
        )}" placeholder="请输入${UI.esc(f.label)}" />`;
      }
      return `<div class="field" style="margin-bottom:14px">${label}${control}${hint}</div>`;
    }

    function readValues() {
      root.querySelectorAll('[data-fkey]').forEach((el) => {
        values[el.dataset.fkey] = el.value;
      });
      return values;
    }

    function updatePreview() {
      const box = root.querySelector('#preview-steps');
      if (!box) return;
      const current = readValues();
      const previewValues = {};
      Object.keys(current).forEach((k) => {
        previewValues[k] = String(current[k] || '').trim() ? current[k] : '{' + k + '}';
      });
      const rendered = FTModels.renderSteps(version, previewValues);
      box.innerHTML =
        rendered
          .map(
            (s, i) => `
        <div class="preview-step">
          <div class="preview-step-title">${i + 1}. ${UI.esc(s.title || '（未填写标题）')}</div>
          ${s.definition ? `<div class="preview-step-def">${UI.esc(s.definition)}</div>` : ''}
        </div>`
          )
          .join('') || '<div class="hint">模板还没有步骤。</div>';
    }

    root.innerHTML = `
      <div class="page">
        <div class="page-head">
          <div class="page-head-left">
            <div class="eyebrow">
              <button class="back-link" data-act="back">${UI.icon('arrowLeft', 13)}重新选择</button>
              <span>使用确认</span>
            </div>
            <div class="page-title">${UI.esc(version.name)}<span class="chip">v${version.version}</span></div>
            <div class="page-sub">填好这次要用的值，开始后生成独立实例，字段值会被快照锁定</div>
          </div>
          <div class="head-actions">
            <button class="btn btn-primary" data-act="start">开始执行 ${UI.icon('arrowRight', 15)}</button>
          </div>
        </div>

        <div class="confirm-grid">
          <div style="display:flex;flex-direction:column;gap:14px;min-width:0">
            <div class="card">
              <div class="card-head"><div class="card-title"><span class="dot"></span>实例信息</div></div>
              <div class="card-body">
                <div class="field" style="margin-bottom:14px">
                  <label class="label">实例名<span class="req">*</span></label>
                  <input class="input" id="inst-name" value="${UI.esc(autoName)}" />
                  <div class="hint">默认按模板名 + 时间生成，可以改</div>
                </div>
                <div class="field-grid">
                  <div>
                    <label class="label">环境</label>
                    <input class="input" id="inst-env" list="env-list" value="${UI.esc(
                      envList[0] || ''
                    )}" placeholder="测试 / 生产" />
                    <datalist id="env-list">${envList
                      .map((e) => `<option value="${UI.esc(e)}">`)
                      .join('')}</datalist>
                  </div>
                  <div>
                    <label class="label">操作人</label>
                    <input class="input" id="inst-operator" placeholder="谁在操作" />
                  </div>
                  <div>
                    <label class="label">验收人</label>
                    <input class="input" id="inst-acceptor" placeholder="谁来验收" />
                  </div>
                  <div>
                    <label class="label">回滚负责人</label>
                    <input class="input" id="inst-owner" placeholder="出问题时找谁" />
                  </div>
                </div>
                <div class="mt-16">
                  <label class="switch">
                    <input type="checkbox" id="shot-toggle" checked />
                    <span class="switch-track"></span>
                    <span class="switch-label">勾选步骤时静默截图（默认主屏）</span>
                  </label>
                </div>
              </div>
            </div>

            ${
              (version.fields || []).length
                ? `<div class="card">
                     <div class="card-head">
                       <div class="card-title"><span class="dot"></span>变量</div>
                       <div class="card-sub">${version.fields.length} 个</div>
                     </div>
                     <div class="card-body">${version.fields.map(fieldHtml).join('')}</div>
                   </div>`
                : ''
            }
          </div>

          <div class="side-stack preview-panel">
            <div class="card">
              <div class="card-head">
                <div class="card-title"><span class="dot"></span>渲染后的步骤</div>
                <div class="card-sub">${version.steps.length} 步</div>
              </div>
              <div class="card-body preview-steps" id="preview-steps"></div>
            </div>
            ${
              (version.acceptance || []).length
                ? `<div class="card">
                     <div class="card-head"><div class="card-title">验收清单</div></div>
                     <div class="card-body">
                       ${version.acceptance
                         .map((a) => `<div class="kv"><span class="v" style="text-align:left">☐ ${UI.esc(a)}</span></div>`)
                         .join('')}
                     </div>
                   </div>`
                : ''
            }
          </div>
        </div>
      </div>`;

    root.oninput = (e) => {
      if (e.target.dataset.fkey) updatePreview();
    };
    root.onchange = () => updatePreview();

    root.onclick = async (e) => {
      const btn = e.target.closest('[data-act]');
      if (!btn) return;
      if (btn.dataset.act === 'back') {
        app.go('start');
        return;
      }
      if (btn.dataset.act !== 'start') return;

      readValues();
      const missing = FTModels.missingRequired(version, values);
      if (missing.length) {
        UI.toast('还有必填项没填：' + missing.map((f) => f.label).join('、'), 'err');
        const first = root.querySelector(`[data-fkey="${missing[0].key}"]`);
        if (first) first.focus();
        return;
      }
      const name = root.querySelector('#inst-name').value.trim();
      if (!name) {
        UI.toast('实例名不能为空', 'err');
        return;
      }
      const ownerField = version.rollback_owner_field;
      const ownerInput = root.querySelector('#inst-owner');
      let owner = ownerInput.value.trim();
      if (!owner && ownerField) owner = String(values[ownerField] || '').trim();

      btn.disabled = true;
      try {
        const inst = await window.api.instances.create({
          templateId: tpl.id,
          versionNumber: version.version,
          name,
          values,
          environment: root.querySelector('#inst-env').value.trim(),
          operator: root.querySelector('#inst-operator').value.trim(),
          acceptor: root.querySelector('#inst-acceptor').value.trim(),
          rollbackOwner: owner,
          screenshotEnabled: root.querySelector('#shot-toggle').checked,
        });
        UI.toast('实例已创建，开始执行');
        try {
          await window.api.overlay.open(inst.id, { minimizeMain: true });
        } catch (err) {
          console.error(err);
        }
        app.go('instance', { id: inst.id });
      } catch (err) {
        btn.disabled = false;
        UI.toast('创建失败：' + ((err && err.message) || err), 'err');
      }
    };

    updatePreview();
  }

  window.Pages.start = async function (root, params, app) {
    if (params && params.id) return confirmView(root, app, params.id);
    return listView(root, app);
  };
})();
