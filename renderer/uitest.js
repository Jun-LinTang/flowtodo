/* UI 自动化脚本：由主进程 executeJavaScript 执行，返回结果对象。 */
(async () => {
  const out = [];
  const record = (name, cond, detail) => out.push({ name, ok: Boolean(cond), detail: detail || '' });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, ms, label) {
    const limit = ms || 10000;
    const t0 = Date.now();
    while (Date.now() - t0 < limit) {
      try {
        if (fn()) return true;
      } catch (e) {
        /* ignore */
      }
      await sleep(100);
    }
    record('等待超时：' + (label || '条件'), false);
    return false;
  }
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));
  const click = (sel) => {
    const el = $(sel);
    if (!el) throw new Error('找不到元素 ' + sel);
    el.click();
  };
  const setVal = (sel, value) => {
    const el = $(sel);
    if (!el) throw new Error('找不到输入框 ' + sel);
    el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const text = () => document.body.innerText;
  const modalOk = async () => {
    const btns = $$('.modal-foot .btn');
    if (!btns.length) throw new Error('没有弹窗按钮');
    btns[btns.length - 1].click();
    await sleep(150);
  };

  try {
    // 1 模板库
    await waitFor(() => $('.tpl-row'), 15000, '模板库渲染');
    record('模板库渲染', $$('.tpl-row').length >= 1, $$('.tpl-row').length + ' 个模板');

    // 2 开始使用
    await App.go('start');
    await waitFor(() => $('.start-card'), 8000, '开始使用');
    record('开始使用卡片', !!$('.start-card'));
    $('.start-card').click();

    // 3 使用确认
    await waitFor(() => $('#inst-name'), 8000, '使用确认页');
    record('使用确认页', !!$('#inst-name') && text().includes('渲染后的步骤'));

    setVal('[data-fkey="host"]', '10.1.1.1');
    await waitFor(() => $('#preview-steps').innerText.includes('10.1.1.1'), 4000, '预览渲染');
    record('预览渲染变量', $('#preview-steps').innerText.includes('10.1.1.1'));

    click('[data-act="start"]');
    await waitFor(() => $('.step-check'), 12000, '实例执行页');
    record('实例执行页', text().includes('进行中') && $$('.step').length === 3);

    // 4 勾选步骤 1（含截图）
    $('.step-check').click();
    await waitFor(() => $$('.step.checked').length === 1, 20000, '勾选完成');
    const meta1 = ($('.step.checked .step-meta') || {}).innerText || '';
    record('勾选记时间+截图', $$('.step.checked').length === 1 && /截图/.test(meta1), meta1);
    record('进度更新', text().includes('1/3'));

    // 5 暂停
    click('[data-act="pause"]');
    await waitFor(() => $('.modal'), 5000, '暂停弹窗');
    setVal('.modal [name="where"]', '步骤 2');
    setVal('.modal [name="next_action"]', '继续替换程序包');
    setVal('.modal [name="dont_touch"]', '不要动数据库');
    await modalOk();
    await waitFor(() => $('[data-act="resume"]'), 8000, '恢复卡');
    record('暂停并记录恢复卡', text().includes('已暂停') && text().includes('不要动数据库'));

    // 6 恢复
    click('[data-act="resume"]');
    await waitFor(() => !$('[data-act="resume"]') && !$('.banner-amber'), 8000, '恢复');
    record('恢复执行', !$('[data-act="resume"]') && text().includes('进行中'));

    // 7 跳过步骤 2
    $$('[data-act="skip"]')[0].click();
    await waitFor(() => $('.modal'), 5000, '跳过弹窗');
    setVal('.modal [name="reason"]', '本次先跳过');
    await modalOk();
    await waitFor(() => $$('.step.skipped').length === 1, 8000, '跳过记录');
    record('跳过需原因', $$('.step.skipped').length === 1 && text().includes('有跳过'));

    // 8 勾选步骤 3
    $$('.step-check')[2].click();
    await waitFor(() => $$('.step.checked').length === 2, 20000, '步骤3勾选');
    record('第二步勾选', $$('.step.checked').length === 2);

    // 9 完成部署 → 验收页
    click('[data-act="finish"]');
    await waitFor(() => text().includes('完成部署 · 验收'), 8000, '验收页');
    record('进入验收页', text().includes('一、未勾步骤'));
    record('未勾步骤已清空', text().includes('所有步骤都已完成或已跳过'));

    // 10 验收清单 + 信息
    const accCount = $$('[data-acc]').length;
    for (let i = 0; i < accCount; i += 1) {
      const el = $(`[data-acc="${i}"]`);
      if (el) el.click();
      await sleep(250);
    }
    setVal('[data-bind="acceptor"]', '自动化验收人');
    setVal('[data-note="did"]', '完成发布');
    setVal('[data-note="next_change"]', '提前准备回滚包');
    click('[data-act="submit"]');
    await waitFor(() => $('.pill.pill-purple'), 10000, '待验收');
    record('提交验收→待验收', !!$('.pill.pill-purple'));

    // 11 验收通过
    click('[data-act="accept"]');
    await waitFor(() => $('.modal'), 5000, '验收确认');
    await modalOk();
    await waitFor(() => $('.pill.pill-green'), 10000, '已完成');
    record('验收通过并归档', !!$('.pill.pill-green') && $$('.step-check[disabled]').length === 3);
    record('只读后无操作按钮', !$('[data-act="pause"]'));

    // 12 实例列表
    await App.go('instances');
    await waitFor(() => text().includes('实例列表'), 8000, '实例列表');
    record('实例列表分组', text().includes('已完成'));

    // 13 模板编辑页
    await App.go('editor', { id: 'tpl-uitest' });
    await waitFor(() => $('.step-card'), 8000, '编辑页');
    record('模板编辑页渲染', $$('.field-card').length === 1 && $$('.step-card').length === 3);

    // 14 模板草稿：输入 → 切走 → 回来仍在 → 丢弃
    const nameInput = $('[data-bind="name"]');
    nameInput.value = '草稿测试名称';
    nameInput.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(250);
    await App.go('templates');
    await App.go('editor', { id: 'tpl-uitest' });
    await waitFor(() => $('[data-bind="name"]'), 8000, '草稿恢复');
    record('切走再回来草稿还在', $('[data-bind="name"]').value === '草稿测试名称');
    const discard = $('[data-act="discard-draft"]');
    if (discard) discard.click();
    await sleep(300);
    record('丢弃草稿后恢复原内容', $('[data-bind="name"]').value === 'UI 测试模板');

    // 15 工作记录
    const wl = await window.api.worklogs.create({ name: '自动化工作记录' });
    wl.entries = [
      { at: '2026-11-23 10:00:00', text: '重启服务', note: '', shots: [] },
      { at: '2026-11-23 10:05:00', text: '检查健康接口', note: '', shots: [] },
    ];
    await window.api.worklogs.save(wl);
    await App.go('worklogs');
    await waitFor(() => $('.tpl-row'), 8000, '工作记录列表');
    record('工作记录列表', text().includes('自动化工作记录'));
    await App.go('worklog', { id: wl.id });
    await waitFor(() => $('.wl-entry'), 8000, '工作记录详情');
    record('工作记录详情', $$('.wl-entry').length === 2 && text().includes('重启服务'));
    await window.api.worklogs.openOverlay(wl.id);
    await sleep(700);
    record('记录悬浮窗可打开', (await window.api.worklogs.overlayStatus()) === true);
    await window.api.worklogs.closeOverlay();
    await sleep(300);
    record('记录悬浮窗可关闭', (await window.api.worklogs.overlayStatus()) === false);

    const wl2 = await window.api.worklogs.create({ name: '删除测试记录' });
    await App.go('worklog', { id: wl2.id });
    await waitFor(() => text().includes('删除测试记录'), 8000, '记录详情');
    await window.api.worklogs.remove(wl2.id);
    await waitFor(() => $('.error-box'), 5000, '删除后提示');
    record(
      '工作记录删除后不崩溃',
      !!$('.error-box') && text().includes('不存在或已删除')
    );

    // 16 待办清单：未完成全部 + 已完成按周
    const pad2 = (n) => String(n).padStart(2, '0');
    const toYmd = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
    const nowD = new Date();
    const monD = new Date(nowD.getFullYear(), nowD.getMonth(), nowD.getDate());
    monD.setDate(monD.getDate() - ((monD.getDay() + 6) % 7));
    const lastMonD = new Date(monD);
    lastMonD.setDate(lastMonD.getDate() - 7);
    const oldD = new Date(monD);
    oldD.setDate(oldD.getDate() - 21);
    const satD = new Date(monD);
    satD.setDate(satD.getDate() + 5);
    const ts = (d, h, m) => `${toYmd(d)} ${pad2(h)}:${pad2(m)}:00`;
    const monStr = toYmd(monD);
    const lastMonStr = toYmd(lastMonD);
    const oldStr = toYmd(oldD);
    const satStr = toYmd(satD);
    const todayStr = toYmd(nowD);

    await window.api.todos.save([
      {
        id: 'td-a',
        title: '本周未完成A',
        plan_date: monStr,
        note: '',
        created_at: ts(monD, 9, 0),
        done: false,
        done_at: '',
      },
      {
        id: 'td-b',
        title: '本周未完成B',
        plan_date: monStr,
        note: '',
        created_at: ts(monD, 9, 5),
        done: false,
        done_at: '',
      },
      {
        id: 'td-c',
        title: '本周已完成',
        plan_date: monStr,
        note: '',
        created_at: ts(monD, 8, 0),
        done: true,
        done_at: ts(nowD, 10, 0),
      },
      {
        id: 'td-d',
        title: '上周未完成',
        plan_date: lastMonStr,
        note: '',
        created_at: ts(lastMonD, 8, 10),
        done: false,
        done_at: '',
      },
      {
        id: 'td-e',
        title: '上周已完成',
        plan_date: lastMonStr,
        note: '',
        created_at: ts(lastMonD, 8, 20),
        done: true,
        done_at: ts(lastMonD, 18, 0),
      },
      {
        id: 'td-f',
        title: '周末事项',
        plan_date: satStr,
        note: '',
        created_at: ts(monD, 9, 10),
        done: false,
        done_at: '',
      },
      {
        id: 'td-g',
        title: '跨周完成',
        plan_date: lastMonStr,
        note: '',
        created_at: ts(lastMonD, 8, 30),
        done: true,
        done_at: ts(nowD, 11, 0),
      },
      {
        id: 'td-h',
        title: '长期未完成',
        plan_date: oldStr,
        note: '',
        created_at: ts(oldD, 9, 0),
        done: false,
        done_at: '',
      },
    ]);
    await App.go('todos');
    await waitFor(() => $('.todo-list.done'), 8000, '待办页');
    const pendingRows = () => $$('.todo-list:not(.done) .todo-row');
    const doneRows = () => $$('.todo-list.done .todo-row');
    const rowTitles = (nodes) =>
      nodes.map((r) => r.querySelector('.todo-title').textContent.trim());

    const pendingTitles = rowTitles(pendingRows());
    record(
      '待办：未完成全部展示',
      pendingTitles.length === 5 &&
        pendingTitles.includes('长期未完成') &&
        pendingTitles.includes('上周未完成') &&
        pendingTitles.includes('周末事项'),
      pendingTitles.join('|')
    );

    const doneTitles = rowTitles(doneRows());
    record(
      '待办：已完成默认本周',
      doneTitles.length === 2 &&
        doneTitles.includes('本周已完成') &&
        doneTitles.includes('跨周完成') &&
        !doneTitles.includes('上周已完成'),
      doneTitles.join('|')
    );
    record(
      '待办：已完成独立列表',
      doneTitles.includes('本周已完成') && !pendingTitles.includes('本周已完成')
    );
    const doneRow = doneRows().find(
      (r) => r.querySelector('.todo-title').textContent.trim() === '本周已完成'
    );
    const doneTime = doneRow ? doneRow.querySelector('.todo-time').textContent : '';
    record(
      '待办：已完成显示创建+完成时间',
      /创建/.test(doneTime) && /完成/.test(doneTime),
      doneTime
    );

    click('[data-act="prev-weeks"]');
    await sleep(300);
    const prevDoneTitles = rowTitles(doneRows());
    record(
      '待办：周切换只影响已完成',
      prevDoneTitles.includes('上周已完成') &&
        !prevDoneTitles.includes('本周已完成') &&
        pendingRows().length === 5,
      prevDoneTitles.join('|')
    );
    click('[data-act="this-weeks"]');
    await sleep(300);

    const noteRow = pendingRows().find(
      (r) => r.querySelector('.todo-title').textContent.trim() === '本周未完成A'
    );
    noteRow.querySelector('.todo-note').click();
    const noteInput = $('.todo-note-input');
    noteInput.value = '先联系运维';
    noteInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await sleep(500);
    const savedNote = (await window.api.todos.list()).find((t) => t.id === 'td-a');
    record('待办：说明可写入', Boolean(savedNote) && savedNote.note === '先联系运维', savedNote && savedNote.note);

    const noteRow2 = pendingRows().find(
      (r) => r.querySelector('.todo-title').textContent.trim() === '本周未完成A'
    );
    noteRow2.querySelector('.todo-note').click();
    const noteInput2 = $('.todo-note-input');
    noteInput2.value = '';
    noteInput2.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await sleep(500);
    const cleared = (await window.api.todos.list()).find((t) => t.id === 'td-a');
    record('待办：说明可清空', Boolean(cleared) && cleared.note === '');

    setVal('#todo-input', '新增测试');
    click('[data-act="add"]');
    await sleep(500);
    const added = (await window.api.todos.list()).find((t) => t.title === '新增测试');
    record(
      '待办：新增默认今天',
      Boolean(added) && added.plan_date === todayStr,
      added ? added.plan_date : '未新增'
    );

    await window.api.todos.openWindow();
    await sleep(700);
    record('待办悬浮窗可打开', (await window.api.todos.windowStatus()) === true);
    await window.api.todos.closeWindow();
    await sleep(300);
    record('待办悬浮窗可关闭', (await window.api.todos.windowStatus()) === false);

    // 17 截图路径与查看
    const doneInst = (await window.api.instances.list()).find((i) => i.status === 'done');
    const shotPaths = await window.api.instances.paths(doneInst.id);
    record('截图目录含 instances', /instances/i.test(shotPaths.dir), shotPaths.dir);
    await App.go('instance', { id: doneInst.id });
    await waitFor(() => $('.shot-thumb'), 8000, '步骤截图');
    record('已完成实例显示步骤截图', $$('.shot-thumb').length >= 2, $$('.shot-thumb').length + ' 张');
    await waitFor(() => {
      const im = $('.shot-thumb img');
      return im && im.naturalWidth > 0;
    }, 8000, '缩略图加载');
    const thumbImg = $('.shot-thumb img');
    record(
      '截图缩略图实际加载',
      Boolean(thumbImg && thumbImg.naturalWidth > 0),
      thumbImg ? thumbImg.naturalWidth + 'px' : '无图'
    );
    record(
      '截图显示时间',
      /\d{2}:\d{2}:\d{2}/.test(($('.shot-time') || {}).textContent || ''),
      ($('.shot-time') || {}).textContent || ''
    );
    const thumb = $('.shot-thumb');
    if (thumb) {
      thumb.click();
      await waitFor(() => $('.lightbox'), 5000, '大图预览');
      record('点击截图打开预览', !!$('.lightbox img'));
      const footBtns = $$('.modal-foot .btn');
      if (footBtns.length) footBtns[footBtns.length - 1].click();
      await sleep(300);
    } else {
      record('点击截图打开预览', false, '没有截图可点');
    }

    // 18 悬浮小窗多开
    // 开始使用页创建实例时会自动打开一个悬浮窗，先清理掉
    for (const leftover of await window.api.overlay.states()) {
      await window.api.overlay.close(leftover);
    }
    await sleep(400);

    const instA = (
      await window.api.instances.create({
        templateId: 'tpl-uitest',
        values: { host: '10.1.1.2' },
        name: '多开测试A',
      })
    ).id;
    const instB = (
      await window.api.instances.create({
        templateId: 'tpl-uitest',
        values: { host: '10.1.1.3' },
        name: '多开测试B',
      })
    ).id;

    await window.api.overlay.open(instA);
    await window.api.overlay.open(instB);
    await sleep(800);
    record(
      '两个悬浮窗可同时打开',
      (await window.api.overlay.status(instA)) === true &&
        (await window.api.overlay.status(instB)) === true
    );
    const states = await window.api.overlay.states();
    record(
      '悬浮窗状态按实例区分',
      states.includes(instA) && states.includes(instB),
      states.join(',')
    );
    const boundsA = await window.api.overlay.bounds(instA);
    record('悬浮窗有位置信息', Boolean(boundsA && boundsA.width > 0 && boundsA.height > 0));

    await window.api.overlay.close(instA);
    await sleep(500);
    record(
      '关闭一个不影响另一个',
      (await window.api.overlay.status(instA)) === false &&
        (await window.api.overlay.status(instB)) === true
    );

    await window.api.overlay.close(instB);
    await sleep(500);
    record('全部关闭后无残留窗口', (await window.api.overlay.states()).length === 0);

    await window.api.overlay.open(instA);
    await sleep(700);
    const reopened = await window.api.overlay.bounds(instA);
    record(
      '重开记住窗口位置',
      Boolean(reopened && reopened.x === boundsA.x && reopened.y === boundsA.y),
      reopened ? `${reopened.x},${reopened.y}` : '未恢复'
    );
    await window.api.overlay.close(instA);
    await sleep(300);

    // 19 截图串行化：并发勾选两个实例
    const [checkedA, checkedB] = await Promise.all([
      window.api.instances.check(instA, 0),
      window.api.instances.check(instB, 0),
    ]);
    const shotsA = checkedA.steps[0].shots || [];
    const shotsB = checkedB.steps[0].shots || [];
    record(
      '并发勾选截图都成功',
      shotsA.length === 1 &&
        shotsB.length === 1 &&
        !checkedA.steps[0].shot_error &&
        !checkedB.steps[0].shot_error,
      `${shotsA.length} / ${shotsB.length}`
    );
  } catch (err) {
    record('脚本异常', false, String((err && err.stack) || err));
  }

  return {
    ok: out.every((x) => x.ok),
    out,
    root: window.FT && window.FT.root,
  };
})();
