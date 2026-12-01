/* 完成部署 · 验收页 */
(function () {
  'use strict';
  window.Pages = window.Pages || {};

  const METHODS = ['现场确认', '截图确认', '口头确认', '书面确认', '其他'];

  window.Pages.verify = async function (root, params, app) {
    let inst = await window.api.instances.get(params.id);
    if (!inst) {
      root.innerHTML = '<div class="error-box">实例不存在或已删除。</div>';
      return;
    }
    if (!['running', 'paused', 'blocked', 'pending_accept'].includes(inst.status)) {
      root.innerHTML = '<div class="error-box">该实例已归档或已作废，不能重新提交验收。</div>';
      return;
    }

    const vm = FTModels;
    const state = {
      acceptor: inst.acceptor || '',
      method: inst.accept_method || '现场确认',
      rollback: inst.rollback_status || 'none',
      notes: Object.assign(
        {
          did: '',
          didnt: '',
          interrupt_count: String(inst.interrupts.length),
          next_change: '',
        },
        inst.notes || {}
      ),
      acceptance: inst.acceptance.map((a) => Object.assign({}, a)),
    };

    function html() {
      const unresolved = vm.unresolved(inst);
      const missing = vm.missingShots(inst);
      const done = vm.doneCount(inst);
      const total = inst.steps.length;

      return `
      <div class="page" style="max-width:980px">
        <div class="page-head">
          <div class="page-head-left">
            <div class="eyebrow">
              <button class="back-link" data-act="back">${UI.icon('arrowLeft', 13)}返回实例</button>
              <span>验收</span>
            </div>
            <div class="page-title">完成部署 · 验收</div>
            <div class="page-sub">${UI.esc(inst.name)} · 模板 ${UI.esc(
        inst.template_name
      )} v${inst.template_version} · 进度 ${done}/${total}</div>
          </div>
          <div class="head-actions">
            <button class="btn btn-primary" data-act="submit">提交验收</button>
          </div>
        </div>

        <div class="card mb-12">
          <div class="card-head">
            <div class="card-title"><span class="dot"></span>一、未勾步骤</div>
            <div class="card-sub">${
              unresolved.length ? `还有 ${unresolved.length} 项未完成` : '全部完成'
            }</div>
          </div>
          <div class="card-body">
            ${
              unresolved.length
                ? `<div class="hint mb-12">必须逐项勾选完成，或填写原因后跳过，才能提交验收。</div>
                   <div class="verify-list">
                     ${unresolved
                       .map((step) => {
                         const i = inst.steps.indexOf(step);
                         return `
                         <div class="verify-step">
                           <span class="t">${i + 1}. ${UI.esc(step.title)}</span>
                           <button class="btn btn-sm btn-primary" data-act="check" data-i="${i}">勾选完成</button>
                           <input class="input reason" data-reason="${i}" placeholder="或填写跳过原因" />
                           <button class="btn btn-sm" data-act="skip" data-i="${i}">跳过</button>
                         </div>`;
                       })
                       .join('')}
                   </div>`
                : `<div class="good-box">${UI.icon('check', 16)}所有步骤都已完成或已跳过</div>`
            }
          </div>
        </div>

        <div class="card mb-12">
          <div class="card-head">
            <div class="card-title"><span class="dot"></span>二、截图缺失</div>
            <div class="card-sub">${missing.length ? `${missing.length} 处缺图` : '截图齐全'}</div>
          </div>
          <div class="card-body">
            ${
              missing.length
                ? `<div class="hint mb-12">这些步骤没有截图，可以先补图，或者确认不阻断继续提交。</div>
                   <div class="verify-list">
                     ${missing
                       .map((step) => {
                         const i = inst.steps.indexOf(step);
                         return `<div class="verify-step">
                           <span class="t">${i + 1}. ${UI.esc(step.title)}</span>
                           <button class="btn btn-sm" data-act="shot" data-i="${i}">${UI.icon(
                           'camera',
                           13
                         )}补图</button>
                         </div>`;
                       })
                       .join('')}
                   </div>`
                : `<div class="good-box">${UI.icon('check', 16)}关键步骤截图齐全</div>`
            }
          </div>
        </div>

        <div class="card mb-12">
          <div class="card-head">
            <div class="card-title"><span class="dot"></span>三、验收清单</div>
            <div class="card-sub">${state.acceptance.filter((a) => a.checked).length}/${
        state.acceptance.length
      } 项已确认</div>
          </div>
          <div class="card-body">
            ${
              state.acceptance.length
                ? state.acceptance
                    .map(
                      (item, i) => `
              <label class="accept-item">
                <input type="checkbox" data-acc="${i}" ${item.checked ? 'checked' : ''} />
                <span>${UI.esc(item.text)}</span>
              </label>`
                    )
                    .join('')
                : `<div class="hint">模板没有定义验收清单，可直接提交。</div>`
            }
          </div>
        </div>

        <div class="card mb-12">
          <div class="card-head"><div class="card-title"><span class="dot"></span>四、验收信息</div></div>
          <div class="card-body">
            <div class="field-grid">
              <div>
                <label class="label">验收人<span class="req">*</span></label>
                <input class="input" data-bind="acceptor" value="${UI.esc(state.acceptor)}" placeholder="谁确认这次部署" />
              </div>
              <div>
                <label class="label">确认方式</label>
                <select class="select" data-bind="method">
                  ${METHODS.map(
                    (m) =>
                      `<option ${m === state.method ? 'selected' : ''}>${UI.esc(m)}</option>`
                  ).join('')}
                </select>
              </div>
              <div class="span-2">
                <label class="label">回滚状态</label>
                <div class="row" style="gap:18px;padding-top:2px">
                  ${Object.keys(vm.ROLLBACK_STATUS)
                    .map(
                      (k) => `
                    <label class="check-row">
                      <input type="radio" name="rollback" value="${k}" data-rollback="${k}" ${
                        state.rollback === k ? 'checked' : ''
                      } />
                      ${UI.esc(vm.ROLLBACK_STATUS[k])}
                    </label>`
                    )
                    .join('')}
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="card mb-12">
          <div class="card-head">
            <div class="card-title"><span class="dot"></span>五、部署小记</div>
            <div class="card-sub">四行就够，写给下次的自己</div>
          </div>
          <div class="card-body">
            ${[
              ['did', '做了什么'],
              ['didnt', '没做什么'],
              ['interrupt_count', '打断几次'],
              ['next_change', '下次改一个动作'],
            ]
              .map(
                ([key, label]) => `
              <div class="field" style="margin-bottom:12px">
                <label class="label">${label}</label>
                <input class="input" data-note="${key}" value="${UI.esc(state.notes[key] || '')}" />
              </div>`
              )
              .join('')}
          </div>
        </div>

        <div class="row" style="justify-content:flex-end;gap:8px;padding:6px 0 10px">
          <button class="btn" data-act="back">取消</button>
          <button class="btn btn-primary" data-act="submit">提交验收</button>
        </div>
      </div>`;
    }

    function render() {
      root.innerHTML = html();
    }

    function repaint() {
      const main = document.getElementById('main');
      const y = main.scrollTop;
      render();
      main.scrollTop = y;
    }

    root.oninput = (e) => {
      const el = e.target;
      if (el.dataset.bind === 'acceptor') state.acceptor = el.value;
      if (el.dataset.note) state.notes[el.dataset.note] = el.value;
    };

    root.onchange = (e) => {
      const el = e.target;
      if (el.dataset.bind === 'method') state.method = el.value;
      if (el.dataset.acc !== undefined) {
        const i = Number(el.dataset.acc);
        state.acceptance[i].checked = el.checked;
        state.acceptance[i].checked_at = el.checked ? FTModels.nowIso() : '';
        repaint();
      }
      if (el.dataset.rollback) state.rollback = el.dataset.rollback;
    };

    root.onclick = async (e) => {
      const el = e.target.closest('[data-act]');
      if (!el) return;
      const act = el.dataset.act;
      const i = Number(el.dataset.i);

      try {
        if (act === 'back') {
          app.go('instance', { id: inst.id });
          return;
        }
        if (act === 'check') {
          inst = await window.api.instances.check(inst.id, i);
          const st = inst.steps[i];
          UI.toast(
            st.shot_error
              ? `已勾选 · 截图失败（${st.shot_error}）`
              : '已勾选并截图'
          );
          repaint();
          return;
        }
        if (act === 'skip') {
          const input = root.querySelector(`[data-reason="${i}"]`);
          const reason = input ? input.value.trim() : '';
          if (!reason) {
            UI.toast('先填写跳过原因', 'err');
            if (input) input.focus();
            return;
          }
          inst.steps[i].skipped = true;
          inst.steps[i].skip_reason = reason;
          inst.steps[i].checked = false;
          inst.steps[i].checked_at = '';
          await window.api.instances.save(inst);
          await window.api.instances.log(inst.id, `${i + 1}.${inst.steps[i].title}`, '跳过', reason);
          UI.toast('已跳过');
          repaint();
          return;
        }
        if (act === 'shot') {
          const res = await window.api.instances.manualShot(inst.id, i);
          if (!res.canceled) {
            inst = res.inst;
            UI.toast('已补图');
            repaint();
          }
          return;
        }
        if (act === 'submit') await submit();
      } catch (err) {
        console.error(err);
        UI.toast('操作失败：' + ((err && err.message) || err), 'err');
      }
    };

    async function submit() {
      const unresolved = vm.unresolved(inst);
      if (unresolved.length) {
        UI.toast('还有 ' + unresolved.length + ' 个步骤未完成，先勾选或填原因跳过', 'err');
        return;
      }
      if (state.acceptance.length && !state.acceptance.every((a) => a.checked)) {
        UI.toast('验收清单还没有逐项确认', 'err');
        return;
      }
      if (!state.acceptor.trim()) {
        UI.toast('请填写验收人', 'err');
        return;
      }

      inst.acceptance = state.acceptance.map((a) => ({
        text: a.text,
        checked: Boolean(a.checked),
        checked_at: a.checked ? a.checked_at || FTModels.nowIso() : '',
      }));
      inst.acceptor = state.acceptor.trim();
      inst.accept_method = state.method;
      inst.rollback_status = state.rollback;
      inst.notes = Object.assign({}, state.notes);
      inst.status = 'pending_accept';
      inst.finished_at = FTModels.nowIso();
      await window.api.instances.save(inst);
      await window.api.instances.log(
        inst.id,
        '实例',
        '提交验收',
        `验收人 ${inst.acceptor}，回滚 ${vm.ROLLBACK_STATUS[inst.rollback_status]}`
      );
      UI.toast('已提交，状态变为待验收');
      app.go('instance', { id: inst.id });
    }

    render();
  };
})();
