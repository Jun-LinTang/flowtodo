/* 导出 Markdown 部署报告。 */
'use strict';

const models = require('./models');

function esc(value) {
  const text = value === undefined || value === null ? '' : String(value);
  return text.replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>');
}

function reportMarkdown(inst, evidenceDir) {
  const lines = [];
  const add = (line) => lines.push(line);

  add(`# 部署报告：${inst.name}`);
  add('');
  add(`- 实例 ID：\`${inst.id}\``);
  add(`- 模板：${inst.template_name}（v${inst.template_version}）`);
  add(`- 状态：${models.INSTANCE_STATUS[inst.status] || inst.status}`);
  add(`- 创建时间：${inst.created_at || '—'}`);
  add(`- 完成时间：${inst.finished_at || '—'}`);
  add(`- 环境：${inst.environment || '—'}`);
  add(`- 操作人：${inst.operator || '—'}`);
  add(`- 验收人：${inst.acceptor || '—'}（${inst.accept_method || '—'}）`);
  add(`- 回滚负责人：${inst.rollback_owner || '—'}`);
  add(`- 回滚状态：${models.ROLLBACK_STATUS[inst.rollback_status] || inst.rollback_status || '—'}`);
  add(`- 证据目录：\`${evidenceDir}\``);
  add(`- 进度：${models.progressText(inst)}`);
  if (inst.void_reason) add(`- 作废原因：${inst.void_reason}`);
  add('');

  add('## 一、字段值快照');
  add('');
  const fieldKeys = Object.keys(inst.field_values || {});
  if (fieldKeys.length) {
    add('| 字段 | 值 |');
    add('| --- | --- |');
    for (const key of fieldKeys) add(`| ${esc(key)} | ${esc(inst.field_values[key])} |`);
  } else {
    add('（该模板没有定义字段）');
  }
  add('');

  add('## 二、步骤时间线');
  add('');
  add('| # | 步骤 | 状态 | 勾选时间 | 截图 | 备注 |');
  add('| --- | --- | --- | --- | --- | --- |');
  (inst.steps || []).forEach((step, i) => {
    let state = '未完成';
    if (step.skipped) state = `已跳过：${step.skip_reason}`;
    else if (step.checked) state = '已完成';
    const shots =
      (step.shots || []).map((s) => s.file).join('、') || (step.shot_error ? '截图失败' : '—');
    add(
      `| ${i + 1} | ${esc(step.title)} | ${esc(state)} | ${esc(step.checked_at || '—')} | ${esc(
        shots
      )} | ${esc(step.note || step.shot_error || '')} |`
    );
  });
  add('');

  add('## 三、截图清单');
  add('');
  const shotRows = [];
  (inst.steps || []).forEach((step, i) => {
    for (const shot of step.shots || []) {
      shotRows.push(`- 步骤 ${i + 1}「${step.title}」：\`${shot.file}\`（${shot.at || ''}）`);
    }
    if (step.shot_error) {
      shotRows.push(`- 步骤 ${i + 1}「${step.title}」：截图失败 —— ${step.shot_error}`);
    }
  });
  add(shotRows.length ? shotRows.join('\n') : '（无截图）');
  add('');

  add('## 四、跳过 / 阻塞记录');
  add('');
  const skipped = (inst.steps || [])
    .map((s, i) => ({ s, i }))
    .filter((x) => x.s.skipped);
  if (skipped.length) {
    for (const { s, i } of skipped) add(`- 步骤 ${i + 1}「${s.title}」跳过：${s.skip_reason}`);
  } else {
    add('- 无跳过步骤。');
  }
  if ((inst.blocks || []).length) {
    add('');
    add('阻塞记录：');
    for (const b of inst.blocks) {
      const state = b.resolved_at ? '已解除' : '未解除';
      add(`- ${b.at} 阻塞（${state}）：原因 ${b.reason}；等待 ${b.waiting_for || '—'}；下一步 ${b.next_action || '—'}`);
    }
  }
  add('');

  if ((inst.pauses || []).length) {
    add('## 五、暂停 / 恢复记录');
    add('');
    for (const p of inst.pauses) {
      add(
        `- ${p.at} 暂停于「${p.where}」：下一步 ${p.next_action}；不要动 ${p.dont_touch}；` +
          (p.resumed_at ? `已恢复 ${p.resumed_at}` : '尚未恢复')
      );
    }
    add('');
  }

  if ((inst.interrupts || []).length) {
    add('## 六、打断收集箱');
    add('');
    for (const it of inst.interrupts) {
      add(`- [${it.p0 ? 'P0' : 'P?'}] ${it.at} ${it.text}（${it.done ? '已处理' : '未处理'}）`);
    }
    add('');
  }

  add('## 七、验收清单');
  add('');
  if ((inst.acceptance || []).length) {
    for (const item of inst.acceptance) add(`- [${item.checked ? 'x' : ' '}] ${item.text}`);
  } else {
    add('（模板未定义验收清单）');
  }
  add('');

  add('## 八、部署小记');
  add('');
  const notes = inst.notes || {};
  add(`- 做了什么：${notes.did || '—'}`);
  add(`- 没做什么：${notes.didnt || '—'}`);
  add(`- 打断几次：${notes.interrupt_count || '0'}`);
  add(`- 下次改一个动作：${notes.next_change || '—'}`);
  add('');

  return lines.join('\n');
}

module.exports = { reportMarkdown };
