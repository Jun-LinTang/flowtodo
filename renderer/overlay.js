/* 悬浮小窗：勾选、暂停/阻塞、完成部署 */
(function () {
  'use strict';

  const vm = window.FTModels;
  const esc = UI.esc;
  const id = new URLSearchParams(location.search).get('id');
  const $ = (sel) => document.querySelector(sel);

  let inst = null;
  let busy = false;
  let fitted = false;

  function fitWindow() {
    if (fitted) return;
    fitted = true;
    requestAnimationFrame(() => {
      const head = document.getElementById('ov-head').offsetHeight;
      const sub = document.getElementById('ov-sub').offsetHeight;
      const foot = document.getElementById('ov-foot').offsetHeight;
      const items = Array.from(document.querySelectorAll('.ov-item'));
      const content = items.reduce((sum, el) => sum + el.offsetHeight, 0);
      const listHeight = Math.max(40, Math.min(content, 330));
      const total = head + sub + listHeight + foot + 4;
      window.api.overlay.fit(id, total);
    });
  }

  function metaHtml(step) {
    const bits = [];
    if (step.checked && step.checked_at) bits.push(`<span class="ok">✓ ${esc(step.checked_at.slice(5))}</span>`);
    if (step.skipped) bits.push(`<span class="warn">已跳过</span>`);
    if (step.shots && step.shots.length) bits.push(`<span>📷 ${step.shots.length}</span>`);
    if (step.checked && !(step.shots || []).length) bits.push(`<span class="err">截图失败</span>`);
    return bits.join('');
  }

  function render() {
    if (!inst) {
      $('#ov-name').textContent = '实例不存在';
      $('#ov-list').innerHTML = '<div class="ov-empty">实例已被删除</div>';
      $('#ov-foot').innerHTML = '';
      return;
    }

    const readonly = vm.isReadonly(inst);
    const next = vm.nextStep(inst);
    $('#ov-name').textContent = inst.name;
    $('#ov-progress').textContent = vm.progressText(inst);
    $('#ov-dot').style.background = vm.STATUS_COLORS[inst.status] || '#4f8bff';
    $('#ov-sub').textContent =
      `${vm.INSTANCE_STATUS[inst.status] || inst.status} · ${inst.template_name} v${inst.template_version}` +
      (inst.environment ? ` · ${inst.environment}` : '');

    $('#ov-list').innerHTML = inst.steps
      .map((step, i) => {
        const isNext = next && next.id === step.id && !readonly;
        const cls = ['ov-item'];
        if (step.checked) cls.push('done');
        if (step.skipped) cls.push('skipped');
        if (isNext) cls.push('next');
        const checkCls = step.checked ? 'on' : step.skipped ? 'skip' : '';
        return `
          <div class="${cls.join(' ')}" data-row="${i}">
            <button class="ov-check ${checkCls}" data-check="${i}" ${
          readonly ? 'disabled' : ''
        } title="${readonly ? '只读' : '勾选完成'}">${UI.icon('check', 11)}</button>
            <div class="ov-body">
              <div class="ov-title"><span class="ov-idx">${i + 1}.</span>${esc(step.title)}</div>
              ${metaHtml(step) ? `<div class="ov-meta">${metaHtml(step)}</div>` : ''}
            </div>
          </div>`;
      })
      .join('');

    const buttons = [];
    if (!readonly && ['running', 'paused', 'blocked'].includes(inst.status)) {
      if (inst.status === 'paused') {
        buttons.push('<button class="btn btn-primary" data-act="resume">继续执行</button>');
      } else {
        buttons.push('<button class="btn" data-act="pause">暂停</button>');
      }
      if (inst.status === 'blocked') {
        buttons.push('<button class="btn" data-act="resolve-block">解除阻塞</button>');
      } else {
        buttons.push('<button class="btn" data-act="block">阻塞</button>');
      }
      buttons.push('<button class="btn btn-primary" data-act="finish">完成部署</button>');
    } else if (inst.status === 'pending_accept') {
      buttons.push('<button class="btn btn-primary" data-act="finish">去验收</button>');
    } else {
      buttons.push('<button class="btn" data-act="expand">在主窗口查看</button>');
    }
    $('#ov-foot').innerHTML = buttons.join('');

    fitWindow();
  }

  async function reload() {
    inst = await window.api.instances.get(id);
    render();
  }

  async function toggle(i) {
    if (!inst || busy || vm.isReadonly(inst)) return;
    if (inst.status === 'paused' || inst.status === 'blocked') {
      UI.toast(inst.status === 'paused' ? '已暂停，先恢复再勾选' : '阻塞中，先解除再勾选', 'err');
      return;
    }
    if (toggle.busy) return;
    toggle.busy = true;
    busy = true;
    try {
      const step = inst.steps[i];
      if (step.checked) {
        step.checked = false;
        step.checked_at = '';
        await window.api.instances.save(inst);
        await window.api.instances.log(inst.id, `${i + 1}.${step.title}`, '取消勾选', '截图保留');
      } else {
        inst = await window.api.instances.check(inst.id, i);
        const st = inst.steps[i];
        const time = (st.checked_at || '').slice(11);
        if (st.shots && st.shots.length) UI.toast(`已记录 ${time} · 截图已保存`);
        else if (st.shot_error) UI.toast(`已记录 ${time} · 截图失败（不阻断）`, 'err');
        else UI.toast(`已记录 ${time}`);
      }
      render();
    } finally {
      busy = false;
      toggle.busy = false;
    }
  }

  async function pause() {
    const next = vm.nextStep(inst);
    const res = await UI.formModal({
      title: '暂停 · 填恢复卡',
      fields: [
        { name: 'where', label: '停在哪', required: true, value: next ? next.title : '' },
        { name: 'next_action', label: '下一步', required: true },
        { name: 'dont_touch', label: '不要动什么', required: true },
      ],
      okText: '暂停并记录',
    });
    if (!res) return;
    inst.pauses.push({
      at: vm.nowIso(),
      where: res.where,
      next_action: res.next_action,
      dont_touch: res.dont_touch,
      resumed_at: '',
    });
    inst.status = 'paused';
    await window.api.instances.save(inst);
    await window.api.instances.log(inst.id, '实例', '暂停', `${res.where} / 下一步 ${res.next_action}`);
    UI.toast('已暂停');
    render();
  }

  async function resume() {
    const card = vm.activePause(inst);
    if (!card) return;
    card.resumed_at = vm.nowIso();
    inst.status = 'running';
    await window.api.instances.save(inst);
    await window.api.instances.log(inst.id, '实例', '恢复', `暂停于 ${card.at}`);
    UI.toast('已恢复');
    render();
  }

  async function block() {
    const res = await UI.formModal({
      title: '记录阻塞',
      fields: [
        { name: 'reason', label: '原因', required: true },
        { name: 'waiting_for', label: '等待谁' },
        { name: 'next_action', label: '下一步动作' },
      ],
      okText: '记录阻塞',
    });
    if (!res) return;
    inst.blocks.push({
      at: vm.nowIso(),
      reason: res.reason,
      waiting_for: res.waiting_for,
      next_action: res.next_action,
      resolved_at: '',
    });
    inst.status = 'blocked';
    await window.api.instances.save(inst);
    await window.api.instances.log(inst.id, '实例', '阻塞', res.reason);
    UI.toast('已记录阻塞');
    render();
  }

  async function resolveBlock() {
    const card = vm.activeBlock(inst);
    if (!card) return;
    card.resolved_at = vm.nowIso();
    inst.status = 'running';
    await window.api.instances.save(inst);
    await window.api.instances.log(inst.id, '实例', '解除阻塞', card.reason);
    UI.toast('已解除阻塞');
    render();
  }

  document.getElementById('ov-close').addEventListener('click', () => {
    window.api.overlay.close(id);
  });
  document.getElementById('ov-expand').addEventListener('click', () => {
    window.api.overlay.focusMain({ route: 'instance', id });
  });

  document.getElementById('ov-list').addEventListener('click', (e) => {
    const check = e.target.closest('[data-check]');
    const row = e.target.closest('[data-row]');
    const idx = check ? Number(check.dataset.check) : row ? Number(row.dataset.row) : -1;
    if (idx >= 0) toggle(idx);
  });

  document.getElementById('ov-foot').addEventListener('click', async (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act;
    try {
      if (act === 'pause') return await pause();
      if (act === 'resume') return await resume();
      if (act === 'block') return await block();
      if (act === 'resolve-block') return await resolveBlock();
      if (act === 'finish') return window.api.overlay.focusMain({ route: 'verify', id });
      if (act === 'expand') return window.api.overlay.focusMain({ route: 'instance', id });
    } catch (err) {
      console.error(err);
      UI.toast('操作失败：' + ((err && err.message) || err), 'err');
    }
  });

  window.api.onInstanceChanged(async (changed) => {
    if (changed !== id) return;
    inst = await window.api.instances.get(id);
    render();
  });

  window.api.onCaptureState((waiting) => {
    const el = document.getElementById('ov-busy');
    if (el) el.hidden = !waiting;
  });

  reload();
})();
