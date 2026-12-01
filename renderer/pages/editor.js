/* 模板编辑：基本信息 / 变量 / 步骤 / 验收 / 回滚 */
(function () {
  'use strict';
  window.Pages = window.Pages || {};

  function splitList(value) {
    if (Array.isArray(value)) return value.map((v) => String(v).trim()).filter(Boolean);
    return String(value || '')
      .split(/[,，、;；\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
  }

  function blankModel() {
    return {
      version: 1,
      name: '',
      description: '',
      tags: [],
      environment: '',
      fields: [],
      steps: [{ id: 's1', title: '', definition: '' }],
      acceptance: [],
      rollback_note: '',
      rollback_owner_field: '',
    };
  }

  const TYPE_OPTIONS = Object.keys(FTModels.FIELD_TYPES)
    .map((k) => `<option value="${k}">${FTModels.FIELD_TYPES[k]}</option>`)
    .join('');

  window.Pages.editor = async function (root, params, app) {
    const tpl = params.id ? await window.api.templates.get(params.id) : null;
    if (params.id && !tpl) {
      root.innerHTML = '<div class="error-box">模板不存在或已删除。</div>';
      return;
    }

    const latest = tpl ? tpl.versions[tpl.versions.length - 1] : null;

    function normalize(m) {
      const out = Object.assign(blankModel(), m || {});
      if (!Array.isArray(out.fields)) out.fields = [];
      if (!Array.isArray(out.steps) || !out.steps.length) {
        out.steps = [{ id: 's1', title: '', definition: '' }];
      }
      if (!Array.isArray(out.acceptance)) out.acceptance = [];
      if (!Array.isArray(out.tags)) out.tags = [];
      return out;
    }

    let model = normalize(latest ? JSON.parse(JSON.stringify(latest)) : blankModel());
    const nextVersion = tpl ? latest.version + 1 : 1;

    const draftKey = 'ft.tpl.draft.' + (params.id || 'new');
    let draftSavedAt = '';
    let showDraftBanner = false;
    let dirty = false;

    function loadDraft() {
      try {
        const raw = localStorage.getItem(draftKey);
        if (!raw) return null;
        const data = JSON.parse(raw);
        return data && data.model ? data : null;
      } catch {
        return null;
      }
    }

    function stashDraft() {
      try {
        draftSavedAt = FTModels.nowIso();
        localStorage.setItem(draftKey, JSON.stringify({ savedAt: draftSavedAt, model }));
        const state = root.querySelector('#draft-state');
        if (state) state.textContent = '草稿已暂存 ' + draftSavedAt.slice(11, 16);
      } catch (err) {
        console.error('草稿保存失败', err);
      }
    }

    function clearDraft() {
      try {
        localStorage.removeItem(draftKey);
      } catch {
        /* ignore */
      }
      draftSavedAt = '';
      showDraftBanner = false;
    }

    const restoredDraft = loadDraft();
    if (restoredDraft) {
      model = normalize(restoredDraft.model);
      draftSavedAt = restoredDraft.savedAt || FTModels.nowIso();
      showDraftBanner = true;
    }

    const varChips = () =>
      model.fields
        .map((f) => String(f.key || '').trim())
        .filter(Boolean)
        .map((k) => `<span class="chip mono" data-act="copy-var" data-key="${UI.esc(k)}">{${UI.esc(k)}}</span>`)
        .join('');

    function fieldCardHtml(f, i) {
      const opts = Array.isArray(f.options) ? f.options.join('，') : f.options || '';
      const isSelect = (f.type || 'text') === 'select';
      return `
      <div class="field-card">
        <div class="field-card-top">
          <div>
            <div class="label">变量名</div>
            <div class="var-key">
              <span class="brace">{</span>
              <input data-fidx="${i}" data-k="key" value="${UI.esc(f.key || '')}" placeholder="host" />
              <span class="brace">}</span>
            </div>
          </div>
          <div>
            <div class="label">显示名</div>
            <input class="input" data-fidx="${i}" data-k="label" value="${UI.esc(
        f.label || ''
      )}" placeholder="例如：主机地址" />
          </div>
          <div>
            <div class="label">类型</div>
            <select class="select" data-fidx="${i}" data-k="type">
              ${TYPE_OPTIONS.replace(
                `value="${f.type || 'text'}"`,
                `value="${f.type || 'text'}" selected`
              )}
            </select>
          </div>
          <div>
            <div class="label">必填</div>
            <label class="switch" title="必填">
              <input type="checkbox" data-fidx="${i}" data-k="required" ${
        f.required ? 'checked' : ''
      } />
              <span class="switch-track"></span>
            </label>
          </div>
          <div>
            <div class="label">&nbsp;</div>
            <button class="btn btn-icon btn-ghost" data-act="del-field" data-idx="${i}" title="删除变量">${UI.icon(
        'trash',
        15
      )}</button>
          </div>
        </div>
        <div class="field-card-bottom">
          <div>
            <div class="label">默认值</div>
            <input class="input" data-fidx="${i}" data-k="default" value="${UI.esc(
        f.default || ''
      )}" placeholder="可留空" />
          </div>
          <div>
            <div class="label">选项 <span class="faint">（仅单选类型，逗号分隔）</span></div>
            <input class="input" data-fidx="${i}" data-k="options" value="${UI.esc(
        opts
      )}" placeholder="${isSelect ? '蓝绿，滚动，全量' : '仅单选类型使用'}" ${
        isSelect ? '' : 'disabled'
      } />
          </div>
        </div>
      </div>`;
    }

    function stepCardHtml(s, i) {
      return `
      <div class="step-card">
        <div class="step-index">${i + 1}</div>
        <div class="step-fields">
          <div class="step-line">
            <input class="input" data-sidx="${i}" data-k="title" value="${UI.esc(
        s.title || ''
      )}" placeholder="步骤标题，例如：备份 {主机} 当前版本" />
          </div>
          <textarea class="textarea" rows="2" data-sidx="${i}" data-k="definition" placeholder="完成定义，例如：备份文件存在且可用于回滚">${UI.esc(
        s.definition || ''
      )}</textarea>
        </div>
        <div class="step-tools">
          <button class="btn btn-icon btn-ghost" data-act="up-step" data-idx="${i}" title="上移" ${
        i === 0 ? 'disabled' : ''
      }>${UI.icon('arrowUp', 14)}</button>
          <button class="btn btn-icon btn-ghost" data-act="down-step" data-idx="${i}" title="下移" ${
        i === model.steps.length - 1 ? 'disabled' : ''
      }>${UI.icon('arrowDown', 14)}</button>
          <button class="btn btn-icon btn-ghost" data-act="del-step" data-idx="${i}" title="删除步骤">${UI.icon(
        'trash',
        14
      )}</button>
        </div>
      </div>`;
    }

    function html() {
      return `
      <div class="page" style="max-width:1000px">
        <div class="page-head">
          <div class="page-head-left">
            <div class="eyebrow">
              <button class="back-link" data-act="back">${UI.icon('arrowLeft', 13)}模板库</button>
              <span>${tpl ? '编辑模板' : '新建模板'}</span>
            </div>
            <div class="page-title">${UI.esc(tpl ? latest.name : '新建模板')}</div>
            <div class="page-sub">${
              tpl
                ? `当前 v${latest.version} · 保存后生成 v${nextVersion}`
                : '保存后生成 v1'
            } · 已进行中的实例继续使用旧版本</div>
          </div>
          <div class="head-actions">
            <span class="faint small" id="draft-state"></span>
            <button class="btn" data-act="stash">暂存草稿</button>
            <button class="btn btn-primary" data-act="save">保存（生成 v${nextVersion}）</button>
          </div>
        </div>

        ${
          showDraftBanner
            ? `<div class="draft-banner">
                 <span>已恢复未保存的草稿（${UI.esc(
                   String(draftSavedAt).slice(5, 16)
                 )}）· 保存后自动清除</span>
                 <button class="btn btn-sm" data-act="discard-draft">丢弃草稿</button>
               </div>`
            : ''
        }

        <div class="editor">
          <div class="sec">
            <div class="sec-head">
              <div>
                <div class="sec-title">基本信息</div>
                <div class="sec-desc">名称必填，其他可以留空</div>
              </div>
            </div>
            <div class="sec-body">
              <div class="field-grid">
                <div class="span-2">
                  <label class="label">模板名称<span class="req">*</span></label>
                  <input class="input" data-bind="name" value="${UI.esc(
                    model.name || ''
                  )}" placeholder="例如：Windows 服务发布" />
                </div>
                <div class="span-2">
                  <label class="label">说明</label>
                  <textarea class="textarea" rows="2" data-bind="description" placeholder="一句话说清这个流程做什么">${UI.esc(
                    model.description || ''
                  )}</textarea>
                </div>
                <div>
                  <label class="label">标签</label>
                  <input class="input" data-bind="tags" value="${UI.esc(
                    Array.isArray(model.tags) ? model.tags.join('，') : model.tags || ''
                  )}" placeholder="Windows，服务" />
                  <div class="hint">逗号分隔</div>
                </div>
                <div>
                  <label class="label">适用环境</label>
                  <input class="input" data-bind="environment" value="${UI.esc(
                    model.environment || ''
                  )}" placeholder="测试，生产" />
                  <div class="hint">会出现在使用确认页的环境下拉里</div>
                </div>
              </div>
            </div>
          </div>

          <div class="sec">
            <div class="sec-head">
              <div>
                <div class="sec-title">变量</div>
                <div class="sec-desc">在步骤里写 {变量名}，生成实例时自动替换为实际值</div>
              </div>
              <button class="btn btn-sm" data-act="add-field">${UI.icon('plus', 13)}添加变量</button>
            </div>
            <div class="sec-body">
              ${
                model.fields.length
                  ? `<div class="var-bar">现有变量：${varChips()}<span class="faint">点击可复制</span></div>`
                  : `<div class="hint" style="margin-bottom:12px">还没有变量。变量不是必填项，先用纯文本写步骤也可以，需要填值的地方再加。</div>`
              }
              ${model.fields.map(fieldCardHtml).join('')}
            </div>
          </div>

          <div class="sec">
            <div class="sec-head">
              <div>
                <div class="sec-title">步骤清单</div>
                <div class="sec-desc">按顺序执行，每步写清「做什么」和「完成定义」</div>
              </div>
              <button class="btn btn-sm" data-act="add-step">${UI.icon('plus', 13)}添加步骤</button>
            </div>
            <div class="sec-body">
              ${
                model.fields.length
                  ? `<div class="var-bar">可用变量：${varChips()}</div>`
                  : ''
              }
              ${model.steps.map(stepCardHtml).join('')}
            </div>
          </div>

          <div class="sec">
            <div class="sec-head">
              <div>
                <div class="sec-title">验收清单</div>
                <div class="sec-desc">部署后必须逐项确认的检查点</div>
              </div>
              <button class="btn btn-sm" data-act="add-acc">${UI.icon('plus', 13)}添加验收项</button>
            </div>
            <div class="sec-body">
              ${
                model.acceptance.length
                  ? model.acceptance
                      .map(
                        (text, i) => `
                <div class="step-line" style="margin-bottom:8px">
                  <input class="input" data-aidx="${i}" value="${UI.esc(text)}" placeholder="例如：健康检查通过" />
                  <button class="btn btn-icon btn-ghost" data-act="del-acc" data-idx="${i}">${UI.icon(
                          'trash',
                          15
                        )}</button>
                </div>`
                      )
                      .join('')
                  : `<div class="hint">没有验收项也可以保存，但建议至少写一条。</div>`
              }
            </div>
          </div>

          <div class="sec">
            <div class="sec-head">
              <div>
                <div class="sec-title">回滚信息</div>
                <div class="sec-desc">出问题时按这里的说明回退</div>
              </div>
            </div>
            <div class="sec-body">
              <div class="field-grid">
                <div class="span-2">
                  <label class="label">回滚说明</label>
                  <textarea class="textarea" rows="3" data-bind="rollback_note" placeholder="例如：恢复上一版安装包，重启服务，确认健康接口返回 200">${UI.esc(
                    model.rollback_note || ''
                  )}</textarea>
                </div>
                <div>
                  <label class="label">回滚负责人字段</label>
                  <select class="select" data-bind="rollback_owner_field">
                    <option value="">（不指定）</option>
                    ${model.fields
                      .map((f) => String(f.key || '').trim())
                      .filter(Boolean)
                      .map(
                        (k) =>
                          `<option value="${UI.esc(k)}" ${
                            model.rollback_owner_field === k ? 'selected' : ''
                          }>{${UI.esc(k)}}</option>`
                      )
                      .join('')}
                  </select>
                  <div class="hint">选中后，使用时会自动带出该字段的值</div>
                </div>
              </div>
            </div>
          </div>

          <div class="row" style="justify-content:flex-end;gap:8px;padding-bottom:10px">
            <button class="btn" data-act="back">取消</button>
            <button class="btn btn-primary" data-act="save">保存（生成 v${nextVersion}）</button>
          </div>
        </div>
      </div>`;
    }

    function render() {
      root.innerHTML = html();
      const state = root.querySelector('#draft-state');
      if (state && draftSavedAt) state.textContent = '草稿已暂存 ' + draftSavedAt.slice(11, 16);
    }

    function markDirty() {
      dirty = true;
      stashDraft();
    }

    root.oninput = (e) => {
      const el = e.target;
      markDirty();
      if (el.dataset.bind) {
        const key = el.dataset.bind;
        model[key] = el.value;
        return;
      }
      if (el.dataset.fidx !== undefined) {
        const i = Number(el.dataset.fidx);
        const k = el.dataset.k;
        const f = model.fields[i];
        if (!f) return;
        if (k === 'required') f.required = el.checked;
        else if (k === 'options') f.options = splitList(el.value);
        else if (k === 'type') f.type = el.value;
        else f[k] = el.value;
        return;
      }
      if (el.dataset.sidx !== undefined) {
        model.steps[Number(el.dataset.sidx)][el.dataset.k] = el.value;
        return;
      }
      if (el.dataset.aidx !== undefined) {
        model.acceptance[Number(el.dataset.aidx)] = el.value;
      }
    };

    root.onchange = (e) => {
      const el = e.target;
      if (el.tagName === 'SELECT' && el.dataset.fidx !== undefined) {
        model.fields[Number(el.dataset.fidx)].type = el.value;
        markDirty();
        render();
        return;
      }
      if (el.tagName === 'SELECT' && el.dataset.bind === 'rollback_owner_field') {
        model.rollback_owner_field = el.value;
        markDirty();
      }
      if (el.type === 'checkbox' && el.dataset.fidx !== undefined) {
        model.fields[Number(el.dataset.fidx)].required = el.checked;
        markDirty();
      }
    };

    root.onclick = async (e) => {
      const btn = e.target.closest('[data-act]');
      if (!btn) return;
      const act = btn.dataset.act;
      const idx = Number(btn.dataset.idx);

      if (act === 'back') {
        if (dirty) {
          stashDraft();
          UI.toast('草稿已暂存，下次打开可继续');
        }
        app.go('templates');
        return;
      }

      if (act === 'stash') {
        stashDraft();
        UI.toast('草稿已暂存 ' + draftSavedAt.slice(11, 16));
        return;
      }

      if (act === 'discard-draft') {
        clearDraft();
        model = normalize(latest ? JSON.parse(JSON.stringify(latest)) : blankModel());
        dirty = false;
        render();
        UI.toast('已丢弃草稿');
        return;
      }

      if (act === 'add-field') {
        model.fields.push({
          key: '',
          label: '',
          type: 'text',
          default: '',
          required: false,
          options: [],
        });
        markDirty();
        render();
        const inputs = root.querySelectorAll('[data-fidx][data-k="key"]');
        if (inputs.length) inputs[inputs.length - 1].focus();
        return;
      }

      if (act === 'del-field') {
        model.fields.splice(idx, 1);
        markDirty();
        render();
        return;
      }

      if (act === 'add-step') {
        model.steps.push({ id: 's' + (model.steps.length + 1), title: '', definition: '' });
        markDirty();
        render();
        const inputs = root.querySelectorAll('[data-sidx][data-k="title"]');
        if (inputs.length) inputs[inputs.length - 1].focus();
        return;
      }

      if (act === 'del-step') {
        if (model.steps.length <= 1) {
          UI.toast('至少保留 1 个步骤', 'err');
          return;
        }
        model.steps.splice(idx, 1);
        markDirty();
        render();
        return;
      }

      if (act === 'up-step' || act === 'down-step') {
        const j = act === 'up-step' ? idx - 1 : idx + 1;
        if (j < 0 || j >= model.steps.length) return;
        const tmp = model.steps[idx];
        model.steps[idx] = model.steps[j];
        model.steps[j] = tmp;
        markDirty();
        render();
        return;
      }

      if (act === 'add-acc') {
        model.acceptance.push('');
        markDirty();
        render();
        const inputs = root.querySelectorAll('[data-aidx]');
        if (inputs.length) inputs[inputs.length - 1].focus();
        return;
      }

      if (act === 'del-acc') {
        model.acceptance.splice(idx, 1);
        markDirty();
        render();
        return;
      }

      if (act === 'copy-var') {
        const text = '{' + btn.dataset.key + '}';
        try {
          await navigator.clipboard.writeText(text);
          UI.toast('已复制 ' + text);
        } catch {
          UI.toast('复制失败', 'err');
        }
        return;
      }

      if (act === 'save') {
        await save();
      }
    };

    async function save() {
      if (!String(model.name || '').trim()) {
        UI.toast('模板名称不能为空', 'err');
        const el = root.querySelector('[data-bind="name"]');
        if (el) el.focus();
        return;
      }

      const version = {
        version: nextVersion,
        saved_at: FTModels.nowIso(),
        name: String(model.name || '').trim(),
        description: String(model.description || '').trim(),
        tags: splitList(model.tags),
        environment: splitList(model.environment).join('，'),
        fields: model.fields.map((f) => ({
          key: String(f.key || '').trim(),
          label: String(f.label || '').trim(),
          type: f.type || 'text',
          default: String(f.default || ''),
          required: Boolean(f.required),
          options: splitList(f.options),
        })),
        steps: model.steps.map((s, i) => ({
          id: 's' + (i + 1),
          title: String(s.title || '').trim(),
          definition: String(s.definition || '').trim(),
        })),
        acceptance: model.acceptance.map((t) => String(t || '').trim()).filter(Boolean),
        rollback_note: String(model.rollback_note || '').trim(),
        rollback_owner_field: model.rollback_owner_field || '',
      };

      const errors = FTModels.validateVersion(version);
      if (
        version.rollback_owner_field &&
        !version.fields.some((f) => f.key === version.rollback_owner_field)
      ) {
        errors.push(`回滚负责人字段「${version.rollback_owner_field}」不在变量定义中。`);
      }
      if (errors.length) {
        const m = UI.modal({
          title: '还不能保存',
          body:
            '<div style="font-size:12.5px;line-height:1.9">' +
            errors.map((x) => '· ' + UI.esc(x)).join('<br>') +
            '</div>',
          actions: [{ label: '知道了', kind: 'btn-primary', onClick: () => m.close() }],
        });
        return;
      }

      let target = tpl;
      if (!target) {
        const now = FTModels.nowIso();
        target = {
          id: 'tpl-' + Date.now().toString(36) + '-' + Math.random().toString(16).slice(2, 6),
          enabled: true,
          favorite: false,
          created_at: now,
          updated_at: now,
          last_used_at: '',
          use_count: 0,
          versions: [],
        };
      }
      target.versions.push(version);
      target.updated_at = version.saved_at;
      await window.api.templates.save(target);
      dirty = false;
      clearDraft();
      UI.toast('已保存为 v' + version.version);
      app.go('templates');
    }

    render();

    app.beforeLeave = () => {
      if (dirty) stashDraft();
    };
  };
})();
