/* 实例执行页 */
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

  window.Pages.instance = async function (root, params, app) {
    let inst = await window.api.instances.get(params.id);
    if (!inst) {
      root.innerHTML = '<div class="error-box">实例不存在或已删除。</div>';
      return;
    }

    const vm = FTModels;

    let overlayOpen = await window.api.overlay.status(params.id);

    let paths = await window.api.instances.paths(params.id);
    const refreshPaths = async () => {
      paths = await window.api.instances.paths(inst.id);
    };

    function shotPath(file) {
      const abs = (paths.shots || {})[file] || '';
      return { abs, url: abs ? UI.fileUrl(abs) : '' };
    }

    function allShots() {
      const list = [];
      inst.steps.forEach((step, i) => {
        (step.shots || []).forEach((sh) => list.push({ step, i, sh }));
      });
      return list;
    }

    function openPreview(file) {
      const list = allShots();
      if (!list.length) return;
      let index = list.findIndex((x) => x.sh.file === file);
      if (index < 0) index = 0;

      let modal = null;
      const onKey = (e) => {
        if (e.key === 'ArrowLeft' && index > 0) {
          index -= 1;
          paint();
        } else if (e.key === 'ArrowRight' && index < list.length - 1) {
          index += 1;
          paint();
        }
      };
      const paint = () => {
        const item = list[index];
        const p = shotPath(item.sh.file);
        modal.body.innerHTML = `
          <div class="lightbox">
            <div class="lightbox-stage">
              ${p.url ? `<img src="${p.url}" alt="截图" />` : '<div class="hint">图片文件不存在</div>'}
            </div>
            <div class="lightbox-meta">
              <div class="lightbox-step">${item.i + 1}. ${UI.esc(item.step.title)}</div>
              <div class="lightbox-time mono">${UI.esc(item.sh.at || '未知时间')} · ${UI.esc(
          item.sh.file
        )}</div>
            </div>
            <div class="lightbox-nav">
              <button class="btn btn-sm" data-nav="-1" ${
                index === 0 ? 'disabled' : ''
              }>上一张</button>
              <span class="hint">${index + 1} / ${list.length}</span>
              <button class="btn btn-sm" data-nav="1" ${
                index === list.length - 1 ? 'disabled' : ''
              }>下一张</button>
            </div>
          </div>`;
        modal.body.querySelectorAll('[data-nav]').forEach((btn) => {
          btn.addEventListener('click', () => {
            index += Number(btn.dataset.nav);
            index = Math.max(0, Math.min(list.length - 1, index));
            paint();
          });
        });
      };

      modal = UI.modal({
        title: '截图预览',
        body: '',
        actions: [
          {
            label: '在文件夹中打开',
            onClick: () => UI.openPath(shotPath(list[index].sh.file).abs),
          },
          { label: '关闭', kind: 'btn-primary', onClick: () => modal.close() },
        ],
        onClose: () => document.removeEventListener('keydown', onKey),
      });
      modal.root.style.width = 'min(1080px, 94vw)';
      document.addEventListener('keydown', onKey);
      paint();
    }

    function actionsHtml() {
      const parts = [];
      const active = ['running', 'paused', 'blocked'].includes(inst.status);
      if (active) {
        parts.push(`<button class="btn" data-act="pause">${UI.icon('pause', 14)}暂停</button>`);
        parts.push(`<button class="btn" data-act="block">${UI.icon('alert', 14)}阻塞</button>`);
        parts.push(
          `<button class="btn" data-act="inbox">${UI.icon('inbox', 14)}收集箱${
            inst.interrupts.length ? ` (${inst.interrupts.length})` : ''
          }</button>`
        );
        parts.push(`<button class="btn btn-primary" data-act="finish">完成部署 →</button>`);
      }
      if (inst.status === 'pending_accept') {
        parts.push(`<button class="btn btn-primary" data-act="accept">验收通过并归档</button>`);
        parts.push(`<button class="btn" data-act="finish">重新打开验收</button>`);
      }
      parts.push(`<button class="btn" data-act="report">${UI.icon('download', 14)}导出报告</button>`);
      parts.push(`<button class="btn${overlayOpen ? ' btn-primary' : ''}" data-act="overlay">${UI.icon('popup', 14)}${
        overlayOpen ? '聚焦悬浮窗' : '悬浮窗'
      }</button>`);
      parts.push(`<button class="btn btn-icon" data-act="dir" title="打开证据目录">${UI.icon('folder', 15)}</button>`);
      return parts.join('');
    }

    function stepHtml(step, i) {
      const readonly = vm.isReadonly(inst);
      const isNext = vm.nextStep(inst) === step;
      const cls = ['step'];
      if (step.checked) cls.push('checked');
      if (step.skipped) cls.push('skipped');
      if (isNext) cls.push('next');

      const meta = [];
      if (step.checked) meta.push(`<span class="ok">${UI.icon('check', 12)} ${UI.esc(step.checked_at.slice(5))}</span>`);
      if (step.shots && step.shots.length) {
        meta.push(
          `<span>${UI.icon('camera', 12)} ${step.shots.length} 张截图</span>`
        );
      } else if (step.checked) {
        meta.push(`<span class="warn">截图失败：${UI.esc(step.shot_error || '未截图')}</span>`);
      }
      if (step.note) meta.push(`<span>备注：${UI.esc(step.note)}</span>`);
      if (step.skipped) meta.push(`<span class="warn">已跳过：${UI.esc(step.skip_reason)}</span>`);

      const shotHtml = (step.shots || []).length
        ? `<div class="step-shots">${step.shots
            .map((sh) => {
              const p = shotPath(sh.file);
              return `<button class="shot-thumb" data-act="preview-shot" data-file="${UI.esc(
                sh.file
              )}" title="${UI.esc((sh.at || '') + ' ' + sh.file)}">
                ${
                  p.url
                    ? `<img src="${p.url}" alt="截图" />`
                    : '<span class="shot-broken">图片缺失</span>'
                }
                <span class="shot-time">${UI.esc(String(sh.at || '').slice(5, 19))}</span>
              </button>`;
            })
            .join('')}</div>`
        : '';

      const tools = [];
      if (!readonly) {
        if (vm.isDone(step)) {
          tools.push(`<button class="btn btn-sm" data-act="undo" data-i="${i}">撤销</button>`);
        } else {
          tools.push(`<button class="btn btn-sm" data-act="skip" data-i="${i}">跳过</button>`);
        }
        if (step.checked) {
          tools.push(`<button class="btn btn-sm" data-act="shot" data-i="${i}">补图</button>`);
          tools.push(`<button class="btn btn-sm" data-act="note" data-i="${i}">备注</button>`);
        }
      }

      return `
      <div class="${cls.join(' ')}" data-i="${i}">
        <button class="step-check" data-act="toggle" data-i="${i}" ${readonly ? 'disabled' : ''} title="${
        readonly ? '只读' : '勾选完成'
      }">${UI.icon('check', 13)}</button>
        <div class="step-body">
          <div class="step-title">${i + 1}. ${UI.esc(step.title)}</div>
          ${step.definition ? `<div class="step-def">${UI.esc(step.definition)}</div>` : ''}
          ${meta.length ? `<div class="step-meta">${meta.join('<i class="sep"></i>')}</div>` : ''}
          ${shotHtml}
        </div>
        ${tools.length ? `<div class="step-actions">${tools.join('')}</div>` : ''}
      </div>`;
    }

    function bannerHtml() {
      const pause = vm.activePause(inst);
      const block = vm.activeBlock(inst);
      let html = '';
      if (pause) {
        html += `
        <div class="banner banner-amber">
          <div class="banner-ico">${UI.icon('pause', 18)}</div>
          <div class="banner-body">
            <div class="banner-title">已暂停 · ${UI.esc(pause.at)}</div>
            <div class="banner-lines">
              <span class="k">停在哪</span><span class="v">${UI.esc(pause.where)}</span>
              <span class="k">下一步</span><span class="v">${UI.esc(pause.next_action)}</span>
              <span class="k">不要动</span><span class="v">${UI.esc(pause.dont_touch)}</span>
            </div>
          </div>
          <button class="btn btn-sm" data-act="resume">继续执行</button>
        </div>`;
      }
      if (block) {
        html += `
        <div class="banner banner-red">
          <div class="banner-ico">${UI.icon('alert', 18)}</div>
          <div class="banner-body">
            <div class="banner-title">阻塞 · ${UI.esc(block.at)}</div>
            <div class="banner-lines">
              <span class="k">原因</span><span class="v">${UI.esc(block.reason)}</span>
              <span class="k">等待谁</span><span class="v">${UI.esc(block.waiting_for || '—')}</span>
              <span class="k">下一步</span><span class="v">${UI.esc(block.next_action || '—')}</span>
            </div>
          </div>
          <button class="btn btn-sm" data-act="resolve-block">解除阻塞</button>
        </div>`;
      }
      return html;
    }

    function sideHtml() {
      const shots = [];
      for (const s of inst.steps) {
        for (const sh of s.shots || []) shots.push({ sh, step: s });
      }
      const recent = shots.slice(-6).reverse();
      const fields = Object.keys(inst.field_values || {});

      return `
      <div class="side-stack">
        <div class="card">
          <div class="card-head"><div class="card-title"><span class="dot"></span>执行信息</div></div>
          <div class="card-body">
            <div class="kv"><span class="k">模板</span><span class="v">${UI.esc(
              inst.template_name
            )} v${inst.template_version}</span></div>
            <div class="kv"><span class="k">环境</span><span class="v">${UI.esc(inst.environment || '—')}</span></div>
            <div class="kv"><span class="k">操作人</span><span class="v">${UI.esc(inst.operator || '—')}</span></div>
            <div class="kv"><span class="k">验收人</span><span class="v">${UI.esc(inst.acceptor || '—')}</span></div>
            <div class="kv"><span class="k">回滚负责人</span><span class="v">${UI.esc(inst.rollback_owner || '—')}</span></div>
            <div class="kv"><span class="k">创建时间</span><span class="v">${UI.esc(inst.created_at)}</span></div>
            ${
              inst.finished_at
                ? `<div class="kv"><span class="k">完成时间</span><span class="v">${UI.esc(inst.finished_at)}</span></div>`
                : ''
            }
          </div>
        </div>

        ${
          fields.length
            ? `<div class="card">
                 <div class="card-head"><div class="card-title">字段值快照</div></div>
                 <div class="card-body">
                   ${fields
                     .map(
                       (k) =>
                         `<div class="kv"><span class="k">${UI.esc(k)}</span><span class="v">${UI.esc(
                           inst.field_values[k]
                         )}</span></div>`
                     )
                     .join('')}
                 </div>
               </div>`
            : ''
        }

        <div class="card">
          <div class="card-head">
            <div class="card-title">证据</div>
            <div class="row" style="gap:6px">
              <button class="btn btn-sm btn-ghost" data-act="copy-dir">复制路径</button>
              <button class="btn btn-sm btn-ghost" data-act="dir">打开目录</button>
            </div>
          </div>
          <div class="card-body">
            <div class="evidence-path">${UI.esc(inst.id)}</div>
            <div class="hint">截图按「步骤ID_时间.png」保存在实例目录的 shots 下，日志为 events.log</div>
            ${
              recent.length
                ? `<div class="shots">${recent
                    .map(({ sh, step }) => {
                      const p = shotPath(sh.file);
                      return `<div class="shot" data-act="preview-shot" data-file="${UI.esc(
                        sh.file
                      )}" title="${UI.esc((sh.at || '') + ' ' + sh.file)}">
                        <img src="${p.url}" alt="截图" />
                        <span class="shot-cap">${UI.esc(String(sh.at || '').slice(5, 19))}</span>
                      </div>`;
                    })
                    .join('')}</div>`
                : `<div class="hint" style="margin-top:10px">还没有截图。</div>`
            }
          </div>
        </div>

        <div class="card">
          <div class="card-body" style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn btn-sm" data-act="report">${UI.icon('fileText', 13)}导出报告</button>
            <button class="btn btn-sm" data-act="inbox">${UI.icon('inbox', 13)}收集箱${
        inst.interrupts.length ? ` ${inst.interrupts.length}` : ''
      }</button>
          </div>
        </div>
      </div>`;
    }

    function html() {
      const done = vm.doneCount(inst);
      const total = inst.steps.length;
      const pct = total ? Math.round((done / total) * 100) : 0;
      const next = vm.nextStep(inst);
      const readonly = vm.isReadonly(inst);
      const metaBits = [
        `模板 ${UI.esc(inst.template_name)} v${inst.template_version}`,
        `环境 ${UI.esc(inst.environment || '—')}`,
        `操作人 ${UI.esc(inst.operator || '—')}`,
        `创建于 ${UI.esc(inst.created_at)}`,
      ];

      return `
      <div class="page wide">
        <div class="inst-head">
          <div class="page-head-left">
            <div class="eyebrow">
              <button class="back-link" data-act="back">${UI.icon('arrowLeft', 13)}实例列表</button>
              ${readonly ? '<span class="chip">只读</span>' : ''}
            </div>
            <div class="inst-title">
              ${UI.esc(inst.name)}
              <span class="pill ${PILL[inst.status] || 'pill-gray'}"><span class="dot"></span>${
                vm.INSTANCE_STATUS[inst.status] || inst.status
              }</span>
              ${vm.hasSkipped(inst) ? '<span class="chip chip-amber">有跳过</span>' : ''}
            </div>
            <div class="inst-meta">${metaBits.join('<i class="sep"></i>')}</div>
          </div>
          <div class="inst-actions">${actionsHtml()}</div>
        </div>

        <div class="card progress-card">
          <div class="progress-num">${done}<small>/${total}</small></div>
          <div class="progress-main">
            <div class="progress ${done === total ? 'ok' : ''}"><i style="width:${pct}%"></i></div>
            <div class="next-line ${next ? '' : 'done'}">
              ${
                next
                  ? `当前下一步：<b>${UI.esc(next.title)}</b>`
                  : '全部步骤已完成，可以点「完成部署」进入验收'
              }
            </div>
          </div>
          <div class="faint small" style="max-width:150px;text-align:right">
            ${inst.status === 'paused' ? '暂停中，恢复后可继续勾选' : ''}
            ${inst.status === 'blocked' ? '阻塞中，解除后可继续勾选' : ''}
            ${inst.status === 'pending_accept' ? '等待验收，通过后归档只读' : ''}
            ${inst.status === 'done' ? '已完成并归档' : ''}
            ${inst.status === 'voided' ? '已作废' : ''}
          </div>
        </div>

        ${bannerHtml()}

        <div class="inst-grid">
          <div class="steps">
            ${inst.steps.map(stepHtml).join('')}
          </div>
          ${sideHtml()}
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

    async function toggle(i) {
      if (vm.isReadonly(inst)) return;
      if (inst.status === 'paused' || inst.status === 'blocked') {
        UI.toast(inst.status === 'paused' ? '实例已暂停，先恢复再勾选' : '实例阻塞中，先解除再勾选', 'err');
        return;
      }
      if (toggle.busy) return;
      toggle.busy = true;
      try {
        const step = inst.steps[i];
        if (step.checked) {
          step.checked = false;
          step.checked_at = '';
          await window.api.instances.save(inst);
          await window.api.instances.log(
            inst.id,
            `${i + 1}.${step.title}`,
            '取消勾选',
            '截图保留，历史不删除'
          );
          UI.toast('已撤销勾选，截图保留');
          repaint();
          return;
        }

        const updated = await window.api.instances.check(inst.id, i);
        inst = updated;
        await refreshPaths();
        const st = inst.steps[i];
        const time = (st.checked_at || '').slice(11);
        if (st.shots && st.shots.length) UI.toast(`已记录 ${time} · 截图已保存`);
        else if (st.shot_error) UI.toast(`已记录 ${time} · 截图失败（不阻断）`, 'err');
        else UI.toast(`已记录 ${time}`);
        repaint();
      } finally {
        toggle.busy = false;
      }
    }

    async function saveAndLog(action, result) {
      await window.api.instances.save(inst);
      await window.api.instances.log(inst.id, '实例', action, result || '');
    }

    async function skipStep(i) {
      const step = inst.steps[i];
      const res = await UI.formModal({
        title: '跳过这一步',
        sub: `${i + 1}. ${step.title}`,
        fields: [
          {
            name: 'reason',
            label: '跳过原因',
            type: 'textarea',
            required: true,
            placeholder: '为什么跳过？后续怎么补？',
          },
        ],
        okText: '标记跳过',
      });
      if (!res) return;
      step.skipped = true;
      step.skip_reason = res.reason;
      step.checked = false;
      step.checked_at = '';
      await window.api.instances.save(inst);
      await window.api.instances.log(inst.id, `${i + 1}.${step.title}`, '跳过', res.reason);
      UI.toast('已跳过，实例标记「有跳过」');
      repaint();
    }

    async function undoStep(i) {
      const step = inst.steps[i];
      let action = '';
      if (step.checked) {
        step.checked = false;
        step.checked_at = '';
        action = '取消勾选';
      } else {
        step.skipped = false;
        step.skip_reason = '';
        action = '撤销跳过';
      }
      await window.api.instances.save(inst);
      await window.api.instances.log(inst.id, `${i + 1}.${step.title}`, action, '历史保留，截图不删除');
      UI.toast('已撤销');
      repaint();
    }

    async function manualShot(i) {
      const res = await window.api.instances.manualShot(inst.id, i);
      if (res.canceled) return;
      inst = res.inst;
      await refreshPaths();
      UI.toast('已补图');
      repaint();
    }

    async function note(i) {
      const step = inst.steps[i];
      const res = await UI.formModal({
        title: '步骤备注',
        sub: `${i + 1}. ${step.title}`,
        fields: [
          {
            name: 'note',
            label: '备注',
            type: 'textarea',
            value: step.note || '',
            placeholder: '比如：截图失败原因、临时处理方式',
          },
        ],
        okText: '保存备注',
      });
      if (!res) return;
      step.note = res.note;
      await window.api.instances.save(inst);
      await window.api.instances.log(inst.id, `${i + 1}.${step.title}`, '备注', res.note);
      UI.toast('备注已保存');
      repaint();
    }

    async function pause() {
      const next = vm.nextStep(inst);
      const res = await UI.formModal({
        title: '暂停 · 填恢复卡',
        sub: '写清三行，回来时按卡接上',
        fields: [
          {
            name: 'where',
            label: '停在哪',
            value: next ? next.title : '',
            required: true,
            placeholder: '当前做到哪一步',
          },
          {
            name: 'next_action',
            label: '下一步',
            required: true,
            placeholder: '恢复后第一件事',
          },
          {
            name: 'dont_touch',
            label: '不要动什么',
            required: true,
            placeholder: '别碰的环境 / 文件 / 配置',
          },
        ],
        okText: '暂停并记录',
      });
      if (!res) {
        return;
      }
      inst.pauses.push({
        at: FTModels.nowIso(),
        where: res.where,
        next_action: res.next_action,
        dont_touch: res.dont_touch,
        resumed_at: '',
      });
      inst.status = 'paused';
      await window.api.instances.save(inst);
      await window.api.instances.log(inst.id, '实例', '暂停', `${res.where} / 下一步 ${res.next_action}`);
      UI.toast('已暂停，恢复卡已记录');
      repaint();
    }

    async function resume() {
      const card = vm.activePause(inst);
      if (!card) return;
      card.resumed_at = FTModels.nowIso();
      inst.status = 'running';
      await window.api.instances.save(inst);
      await window.api.instances.log(inst.id, '实例', '恢复', `暂停于 ${card.at}`);
      UI.toast('已恢复，继续执行');
      repaint();
    }

    async function block() {
      const res = await UI.formModal({
        title: '记录阻塞',
        sub: '写清原因、在等谁、下一步动作',
        fields: [
          { name: 'reason', label: '原因', required: true, placeholder: '为什么卡住' },
          { name: 'waiting_for', label: '等待谁', placeholder: '人或系统' },
          { name: 'next_action', label: '下一步动作', placeholder: '解除后做什么' },
        ],
        okText: '记录阻塞',
      });
      if (!res) return;
      inst.blocks.push({
        at: FTModels.nowIso(),
        reason: res.reason,
        waiting_for: res.waiting_for,
        next_action: res.next_action,
        resolved_at: '',
      });
      inst.status = 'blocked';
      await window.api.instances.save(inst);
      await window.api.instances.log(inst.id, '实例', '阻塞', res.reason);
      UI.toast('已记录阻塞');
      repaint();
    }

    async function resolveBlock() {
      const card = vm.activeBlock(inst);
      if (!card) return;
      card.resolved_at = FTModels.nowIso();
      inst.status = 'running';
      await window.api.instances.save(inst);
      await window.api.instances.log(inst.id, '实例', '解除阻塞', card.reason);
      UI.toast('已解除阻塞');
      repaint();
    }

    function inbox() {
      let m;
      const body = document.createElement('div');
      const list = document.createElement('div');
      const addRow = document.createElement('div');
      addRow.className = 'row';
      addRow.style.marginTop = '12px';
      addRow.innerHTML = `
        <input class="input" id="inbox-text" placeholder="一行一条，记下打断你的事" />
        <label class="check-row" style="flex:0 0 auto"><input type="checkbox" id="inbox-p0" /> P0</label>
        <button class="btn btn-primary" id="inbox-add">添加</button>`;
      body.appendChild(list);
      body.appendChild(addRow);

      const renderList = () => {
        if (!inst.interrupts.length) {
          list.innerHTML = '<div class="hint">还没有记录。非 P0 的事先记下来，不切换当前流程。</div>';
          return;
        }
        list.innerHTML = inst.interrupts
          .map(
            (it, i) => `
          <div class="verify-step" style="margin-bottom:6px">
            <span class="chip ${it.p0 ? 'chip-amber' : ''}">${it.p0 ? 'P0' : 'P?'}</span>
            <span class="t" style="${it.done ? 'text-decoration:line-through;color:#98a2b3' : ''}">
              ${UI.esc(it.text)}
              <span class="faint small"> · ${UI.esc(it.at.slice(5))}</span>
            </span>
            <button class="btn btn-sm" data-done="${i}">${it.done ? '撤销' : '处理'}</button>
            <button class="btn btn-sm btn-ghost" data-del="${i}">${UI.icon('trash', 12)}</button>
          </div>`
          )
          .join('');
      };

      const persist = async () => {
        await window.api.instances.save(inst);
        renderList();
        repaint();
      };

      m = UI.modal({
        title: '打断收集箱',
        sub: '一行一条，非 P0 先记不切换',
        body: '<div id="inbox-slot"></div>',
        actions: [{ label: '关闭', onClick: () => m.close() }],
      });
      m.body.querySelector('#inbox-slot').appendChild(body);
      renderList();

      m.body.querySelector('#inbox-add').addEventListener('click', async () => {
        const input = m.body.querySelector('#inbox-text');
        const text = input.value.trim();
        if (!text) return;
        inst.interrupts.push({
          at: FTModels.nowIso(),
          text,
          p0: m.body.querySelector('#inbox-p0').checked,
          done: false,
        });
        input.value = '';
        await window.api.instances.log(inst.id, '收集箱', '记录', text);
        await persist();
      });

      m.body.querySelector('#inbox-text').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') m.body.querySelector('#inbox-add').click();
      });

      list.addEventListener('click', async (e) => {
        const doneBtn = e.target.closest('[data-done]');
        const delBtn = e.target.closest('[data-del]');
        if (doneBtn) {
          const i = Number(doneBtn.dataset.done);
          inst.interrupts[i].done = !inst.interrupts[i].done;
          await persist();
        }
        if (delBtn) {
          const i = Number(delBtn.dataset.del);
          inst.interrupts.splice(i, 1);
          await persist();
        }
      });
    }

    async function accept() {
      const ok = await UI.confirm({
        title: '验收通过',
        message: '确认验收通过？通过后实例归档为只读，不能再修改步骤和字段。',
        okText: '通过并归档',
      });
      if (!ok) return;
      inst.status = 'done';
      inst.accepted_at = FTModels.nowIso();
      inst.archived = true;
      await window.api.instances.save(inst);
      await window.api.instances.log(inst.id, '实例', '验收通过', `验收人 ${inst.acceptor || '—'}`);
      UI.toast('已验收并归档');
      repaint();
    }

    async function exportReport() {
      const file = await window.api.reports.export(inst.id);
      UI.toast('报告已导出：' + file);
    }

    function instanceDirPath() {
      return paths.dir;
    }

    function openDir() {
      UI.openPath(instanceDirPath());
    }

    function copyDir() {
      UI.copyPath(instanceDirPath());
    }

    render();

    app.instanceChanged = async (changedId) => {
      if (changedId !== inst.id) return;
      const fresh = await window.api.instances.get(inst.id);
      if (!fresh) return;
      inst = fresh;
      await refreshPaths();
      repaint();
    };

    app.overlayChanged = (payload) => {
      if (!payload || payload.id !== inst.id) return;
      overlayOpen = Boolean(payload.open);
      repaint();
    };

    root.onclick = async (e) => {
      const preview = e.target.closest('[data-act="preview-shot"]');
      if (preview) {
        openPreview(preview.dataset.file);
        return;
      }
      const openShot = e.target.closest('[data-act="open-shot"]');
      if (openShot) {
        UI.openPath(openShot.dataset.path);
        return;
      }
      const el = e.target.closest('[data-act]');
      if (!el) return;
      const act = el.dataset.act;
      const i = Number(el.dataset.i);

      try {
        if (act === 'back') return app.go('instances');
        if (act === 'toggle') return await toggle(i);
        if (act === 'skip') return await skipStep(i);
        if (act === 'undo') return await undoStep(i);
        if (act === 'shot') return await manualShot(i);
        if (act === 'note') return await note(i);
        if (act === 'pause') return await pause();
        if (act === 'resume') return await resume();
        if (act === 'block') return await block();
        if (act === 'resolve-block') return await resolveBlock();
        if (act === 'inbox') return inbox();
        if (act === 'finish') return app.go('verify', { id: inst.id });
        if (act === 'accept') return await accept();
        if (act === 'report') return await exportReport();
        if (act === 'overlay') {
          const isOpen = await window.api.overlay.status(inst.id);
          await window.api.overlay.open(inst.id);
          overlayOpen = true;
          repaint();
          UI.toast(isOpen ? '已聚焦悬浮窗' : '悬浮窗已打开，可拖到屏幕角落');
          return;
        }
        if (act === 'dir') return openDir();
        if (act === 'copy-dir') return copyDir();
      } catch (err) {
        console.error(err);
        UI.toast('操作失败：' + ((err && err.message) || err), 'err');
      }
    };
  };
})();
