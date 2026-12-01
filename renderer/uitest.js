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

    // 16 待办清单
    await window.api.todos.save([
      { id: 'td-a', title: '写周报', created_at: '2026-11-25 09:00:00', done: false, done_at: '' },
      { id: 'td-b', title: '回滚测试环境', created_at: '2026-11-25 09:05:00', done: false, done_at: '' },
      { id: 'td-c', title: '修登录 bug', created_at: '2026-11-25 08:00:00', done: true, done_at: '2026-11-25 10:05:00' },
      { id: 'td-d', title: '发版', created_at: '2026-11-25 08:10:00', done: true, done_at: '2026-11-25 10:20:00' },
    ]);
    await App.go('todos');
    await waitFor(() => $$('.todo-row').length === 4, 8000, '待办页');
    const todoTitles = $$('.todo-title').map((el) => el.textContent.trim());
    record(
      '待办：未完成在上、已完成在下',
      todoTitles.join('|') === '写周报|回滚测试环境|修登录 bug|发版',
      todoTitles.join('|')
    );

    $$('.todo-check')[0].click();
    await waitFor(() => $$('.todo-title.done').length === 3, 8000, '勾选完成');
    const todoTitles2 = $$('.todo-title').map((el) => el.textContent.trim());
    record(
      '待办：新勾选的排在已完成最下面',
      todoTitles2.join('|') === '回滚测试环境|修登录 bug|发版|写周报',
      todoTitles2.join('|')
    );

    await window.api.todos.openWindow();
    await sleep(700);
    record('待办悬浮窗可打开', (await window.api.todos.windowStatus()) === true);
    await window.api.todos.closeWindow();
    await sleep(300);
    record('待办悬浮窗可关闭', (await window.api.todos.windowStatus()) === false);

    // 17 悬浮小窗
    const list = await window.api.instances.list();
    const instId = list[0] && list[0].id;
    await window.api.overlay.open(instId);
    await sleep(600);
    const opened = await window.api.overlay.status();
    record('悬浮窗可打开', opened === true);
    await window.api.overlay.close();
    await sleep(400);
    const closed = await window.api.overlay.status();
    record('悬浮窗可关闭', closed === false);
  } catch (err) {
    record('脚本异常', false, String((err && err.stack) || err));
  }

  return {
    ok: out.every((x) => x.ok),
    out,
    root: window.FT && window.FT.root,
  };
})();
