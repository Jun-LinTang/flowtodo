/* 周报：采集本周完成待办 -> 本地模型规整 -> 编辑确认 -> 生成 Excel -> 发送 */
(function () {
  'use strict';
  window.Pages = window.Pages || {};

  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const fmtShort = (d) => `${String(d.getFullYear()).slice(2)}.${d.getMonth() + 1}.${d.getDate()}`;

  function splitNumbered(text) {
    const s = String(text || '').replace(/\r\n?/g, '\n').trim();
    if (!s) return [];
    const re = /(?:^|[\s;；。:：,，]|[（(])[（(]?(\d{1,2})[)）.、．]\s*/g;
    const marks = [];
    let m;
    while ((m = re.exec(s))) {
      const start = m.index + m[0].length;
      if (start >= s.length || /\d/.test(s[start])) continue;
      marks.push({
        num: Number(m[1]),
        pos: m.index,
        numPos: m.index + m[0].search(/\d/),
        start,
      });
    }
    if (!marks.length) return [s];
    const lead = s.slice(0, marks[0].numPos).trim().replace(/[（(]$/, '');
    const points = [];
    marks.forEach((mk, i) => {
      const end = i + 1 < marks.length ? marks[i + 1].pos : s.length;
      let body = s.slice(mk.start, end).trim().replace(/[\s;；。:：,，]+$/, '');
      if (i === 0 && lead) body = lead + body;
      if (body) points.push({ num: mk.num, title: body });
    });
    const batches = [];
    let cur = [];
    points.forEach((p) => {
      if (cur.some((x) => x.num === p.num)) {
        batches.push(cur);
        cur = [];
      }
      cur.push(p);
    });
    if (cur.length) batches.push(cur);
    return batches.flatMap((b) =>
      b
        .map((p, i) => ({ p, i }))
        .sort((a, b) => a.p.num - b.p.num || a.i - b.i)
        .map((x) => x.p.title)
    );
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

  window.Pages.report = async function (root, params, app) {
    const info = await window.api.report.info();
    let todos = await window.api.todos.list();
    const thisMonday = mondayOf(new Date());
    let anchor = new Date(thisMonday);

    const state = {
      items: [],
      titles: [],
      dirty: new Set(),
      busy: false,
      polishing: false,
      logs: [],
      form: {
        name: info.defaults.name || '',
        project: info.defaults.project || '',
        worktype: info.defaults.worktype || '',
        demand: info.defaults.demand || '',
        done: String(info.defaults.done != null ? info.defaults.done : 1),
        planDate: '',
      },
    };

    const rangeStart = () => anchor;
    const rangeEnd = () => addDays(anchor, 4);
    const periodStr = () => fmtShort(rangeStart()) + '-' + fmtShort(rangeEnd());

    function doneInRange(item) {
      const day = String(item.done_at || '').slice(0, 10);
      return day >= ymd(rangeStart()) && day <= ymd(rangeEnd());
    }

    function collect() {
      const logs = [];
      const done = todos.filter((i) => i.done && doneInRange(i));
      state.items = [];
      done.forEach((i) => {
        const note = (i.note || '').trim();
        const parts = splitNumbered(i.title);
        parts.forEach((title, idx) => {
          state.items.push({
            title,
            note: idx === 0 ? note : '',
            done_at: i.done_at || '',
          });
        });
        if (parts.length > 1) {
          logs.push(`拆分：${String(i.title || '').trim()} → ${parts.length} 条`);
        }
      });
      state.titles = state.items.map((i) => i.title);
      state.dirty = new Set();
      state.form.planDate = ymd(rangeEnd());
      return { total: done.length, logs };
    }

    function itemRows() {
      if (!state.items.length) {
        return '<div class="empty">这一周没有已完成的待办</div>';
      }
      return state.items
        .map(
          (it, idx) => `
        <div class="rpt-row" data-idx="${idx}">
          <div class="rpt-row-main">
            <input class="input rpt-title" data-idx="${idx}" value="${UI.esc(
            state.titles[idx] || ''
          )}" placeholder="任务名" />
            ${it.note ? `<div class="muted rpt-note">备注：${UI.esc(it.note)}</div>` : ''}
          </div>
          <button class="btn btn-sm" data-act="del-item" data-idx="${idx}" title="删除">✕</button>
        </div>`
        )
        .join('');
    }

    function field(name, label, value, type) {
      const id = 'r-' + name;
      let ctrl;
      if (type === 'textarea') {
        ctrl = `<textarea class="textarea" id="${id}" data-form="${name}" rows="2">${UI.esc(
          value || ''
        )}</textarea>`;
      } else if (type === 'date') {
        ctrl = `<input class="input" type="date" id="${id}" data-form="${name}" value="${UI.esc(
          value || ''
        )}" />`;
      } else {
        ctrl = `<input class="input" id="${id}" data-form="${name}" value="${UI.esc(
          value || ''
        )}" />`;
      }
      return `<div class="field"><label class="label" for="${id}">${label}</label>${ctrl}</div>`;
    }

    function html() {
      const atNow = anchor.getTime() >= thisMonday.getTime();
      return `
      <div class="page" style="max-width:980px">
        <div class="page-head">
          <div class="page-head-left">
            <div class="eyebrow">周报</div>
            <div class="page-title">一键周报</div>
            <div class="page-sub">周期 ${periodStr()} · 本周完成 ${state.items.length} 项${
        state.polishing ? ' · AI 规整中…' : ''
      }</div>
          </div>
          <div class="head-actions">
            <button class="btn btn-sm" data-act="prev">‹ 上一周</button>
            <button class="btn btn-sm" data-act="next" ${atNow ? 'disabled' : ''}>下一周 ›</button>
            <button class="btn btn-sm" data-act="this" ${atNow ? 'disabled' : ''}>本周</button>
          </div>
        </div>

        <div class="card" style="padding:16px;margin-bottom:16px">
          <div class="row" style="align-items:center;margin-bottom:10px">
            <div class="label" style="margin:0">本周工作内容</div>
            <span class="muted" style="font-size:12px">AI 规整结果作为默认值，可逐条修改</span>
            <button class="btn btn-sm" data-act="repolish" style="margin-left:auto" ${
              state.polishing ? 'disabled' : ''
            }>AI 规整</button>
          </div>
          <div id="item-list">${itemRows()}</div>
          <button class="btn btn-sm" data-act="add-item" style="margin-top:10px">+ 添加一条</button>
        </div>

        <div class="card" style="padding:16px;margin-bottom:16px">
          <div class="label" style="margin-bottom:10px">周报信息（默认值优先，可修改）</div>
          <div class="rpt-grid">
            ${field('project', '项目名称', state.form.project)}
            ${field('worktype', '工作类型', state.form.worktype)}
            ${field('demand', '工作需求', state.form.demand, 'textarea')}
            ${field('done', '完成情况(0~1)', state.form.done)}
            ${field('planDate', '计划完成时间', state.form.planDate, 'date')}
          </div>
          <div class="muted" style="font-size:12px;margin-top:8px">
            周报目录：${UI.esc(info.baseDir)}　　收件人：${UI.esc(
        (info.mail.to || []).join(', ') || '（未配置）'
      )}
          </div>
        </div>

        <div class="row" style="gap:10px">
          <button class="btn btn-primary" data-act="build" ${state.busy ? 'disabled' : ''}>生成周报</button>
          <button class="btn btn-primary" data-act="send" ${state.busy ? 'disabled' : ''}>生成并发送</button>
          <button class="btn" data-act="open">打开周报目录</button>
        </div>

        <div class="card" style="padding:14px;margin-top:16px">
          <div class="row" style="align-items:center;margin-bottom:8px">
            <div class="label" style="margin:0">运行日志</div>
            <button class="btn btn-sm" data-act="log-copy" style="margin-left:auto">复制</button>
            <button class="btn btn-sm" data-act="log-clear">清空</button>
          </div>
          <div class="rpt-log" id="rpt-log">${logHtml()}</div>
        </div>
      </div>`;
    }

    function render() {
      root.innerHTML = html();
    }

    function nowHms() {
      const d = new Date();
      return [d.getHours(), d.getMinutes(), d.getSeconds()]
        .map((n) => String(n).padStart(2, '0'))
        .join(':');
    }

    function logHtml() {
      if (!state.logs.length) return '<div class="rpt-log-empty">暂无日志</div>';
      return state.logs
        .map(
          (l) => `<div class="rpt-log-line ${l.kind || ''}"><span class="rpt-log-time">${
            l.t
          }</span>${UI.esc(l.text)}</div>`
        )
        .join('');
    }

    function updateLog() {
      const box = root.querySelector('#rpt-log');
      if (box) box.innerHTML = logHtml();
      if (box) box.scrollTop = box.scrollHeight;
    }

    function log(text, kind) {
      state.logs.push({ t: nowHms(), text: String(text), kind: kind || '' });
      if (state.logs.length > 500) state.logs.shift();
      updateLog();
    }

    function updateSub() {
      const sub = root.querySelector('.page-sub');
      if (sub) sub.textContent = `周期 ${periodStr()} · 本周完成 ${state.items.length} 项`;
      const b = root.querySelector('[data-act="repolish"]');
      if (b) b.disabled = state.polishing;
    }

    async function autoPolish(force) {
      if (!state.items.length || state.polishing) return;
      if (force) state.dirty = new Set();
      state.polishing = true;
      updateSub();
      const b = root.querySelector('[data-act="repolish"]');
      if (b) b.disabled = true;
      log(`开始规整 ${state.items.length} 条（模型 ${info.ollamaModel}）…`);
      try {
        const res = await window.api.report.polish(state.items.map((i) => i.title));
        const details = (res && res.details) || [];
        const list = (res && res.titles) || [];
        list.forEach((t, idx) => {
          if (!t) return;
          if (!force && state.dirty.has(idx)) return;
          state.titles[idx] = t;
          const el = root.querySelector(`.rpt-title[data-idx="${idx}"]`);
          if (el) el.value = t;
        });
        details.forEach((d, idx) => {
          if (d.ok) {
            log(`[${idx + 1}] 原：${d.raw}\n     新：${d.polished}（${d.ms} ms）`);
          } else {
            log(`[${idx + 1}] 规整失败：${d.response || '未知原因'}（保留原文）`, 'err');
          }
        });
        if (res && res.ok === false) {
          UI.toast('本地模型不可用，沿用原始任务名', 'err');
          log('本地模型不可用，沿用原始任务名', 'err');
        } else {
          log('规整完成', 'ok');
        }
      } catch (e) {
        const msg = (e && e.message) || e;
        UI.toast('本地模型规整失败：' + msg, 'err');
        log('规整失败：' + msg, 'err');
      } finally {
        state.polishing = false;
        updateSub();
      }
    }

    function load() {
      const stats = collect();
      log(
        `采集 ${periodStr()}：完成 ${stats.total} 条，拆分后 ${state.items.length} 条（点「AI 规整」才会调用本地模型）`
      );
      stats.logs.forEach((t) => log(t));
      render();
    }

    function details() {
      return state.items.map((it, idx) => {
        const t = (state.titles[idx] || '').trim();
        return `${idx + 1}、${t}${it.note ? '（' + it.note + '）' : ''}`;
      });
    }

    function buildPayload() {
      const done = Number(state.form.done);
      return {
        start: ymd(rangeStart()),
        end: ymd(rangeEnd()),
        project: state.form.project.trim(),
        worktype: state.form.worktype.trim(),
        demand: state.form.demand.trim(),
        plan_date: state.form.planDate || ymd(rangeEnd()),
        done: Number.isNaN(done) ? 1 : done,
        name: state.form.name,
        items: details(),
      };
    }

    function validate() {
      if (!state.items.length) {
        UI.toast('本周没有工作内容', 'err');
        return false;
      }
      if (!state.form.project.trim()) {
        UI.toast('请填写项目名称', 'err');
        return false;
      }
      return true;
    }

    async function doBuild() {
      if (!validate()) return null;
      state.busy = true;
      render();
      log('生成周报…');
      try {
        const res = await window.api.report.build(buildPayload());
        UI.toast('周报已生成');
        log('生成成功：' + res.path, 'ok');
        return res;
      } catch (e) {
        const msg = (e && e.message) || e;
        UI.toast('生成失败：' + msg, 'err');
        log('生成失败：' + msg, 'err');
        return null;
      } finally {
        state.busy = false;
        render();
      }
    }

    async function doSend() {
      const res = await doBuild();
      if (!res) return;
      log('唤起 Foxmail…');
      try {
        await window.api.report.send({ week: res.period, subject: '本周周报' });
        UI.toast('已唤起 Foxmail，请在正文 Ctrl+V 粘贴后发送');
        log('已唤起 Foxmail，正文 Ctrl+V 后手动发送', 'ok');
      } catch (e) {
        const msg = (e && e.message) || e;
        UI.toast('发送失败：' + msg, 'err');
        log('发送失败：' + msg, 'err');
      }
    }

    root.oninput = (e) => {
      const t = e.target.closest('.rpt-title');
      if (t) {
        const idx = Number(t.dataset.idx);
        state.titles[idx] = t.value;
        state.dirty.add(idx);
        return;
      }
      const f = e.target.closest('[data-form]');
      if (f) state.form[f.dataset.form] = f.value;
    };

    root.onchange = (e) => {
      const f = e.target.closest('[data-form]');
      if (f) state.form[f.dataset.form] = f.value;
    };

    root.onclick = async (e) => {
      const el = e.target.closest('[data-act]');
      if (!el) return;
      const act = el.dataset.act;

      if (act === 'prev') {
        anchor = addDays(anchor, -7);
        load();
        return;
      }
      if (act === 'next') {
        if (anchor.getTime() < thisMonday.getTime()) {
          anchor = addDays(anchor, 7);
          if (anchor.getTime() > thisMonday.getTime()) anchor = new Date(thisMonday);
          load();
        }
        return;
      }
      if (act === 'this') {
        anchor = new Date(thisMonday);
        load();
        return;
      }
      if (act === 'repolish') {
        autoPolish(true);
        return;
      }
      if (act === 'add-item') {
        state.items.push({ title: '', note: '', done_at: '' });
        state.titles.push('');
        state.dirty.add(state.items.length - 1);
        render();
        const inputs = root.querySelectorAll('.rpt-title');
        if (inputs.length) inputs[inputs.length - 1].focus();
        return;
      }
      if (act === 'del-item') {
        const idx = Number(el.dataset.idx);
        state.items.splice(idx, 1);
        state.titles.splice(idx, 1);
        state.dirty = new Set();
        render();
        return;
      }
      if (act === 'build') {
        await doBuild();
        return;
      }
      if (act === 'send') {
        await doSend();
        return;
      }
      if (act === 'log-clear') {
        state.logs = [];
        updateLog();
        return;
      }
      if (act === 'log-copy') {
        UI.copyText(state.logs.map((l) => `${l.t} ${l.text}`).join('\n'));
        return;
      }
      if (act === 'open') {
        UI.openPath(info.baseDir);
        return;
      }
    };

    app.todosChanged = async () => {
      todos = await window.api.todos.list();
    };

    load();
  };
})();
