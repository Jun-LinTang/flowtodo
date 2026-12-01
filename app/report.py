"""导出 Markdown 部署报告。"""
from __future__ import annotations

from pathlib import Path

from . import models


def _esc(value: object) -> str:
    text = "" if value is None else str(value)
    return text.replace("|", "\\|").replace("\n", "<br>")


def report_markdown(inst: models.Instance, evidence_dir: Path) -> str:
    lines: list[str] = []
    add = lines.append

    add(f"# 部署报告：{inst.name}")
    add("")
    add(f"- 实例 ID：`{inst.id}`")
    add(f"- 模板：{inst.template_name}（v{inst.template_version}）")
    add(f"- 状态：{inst.status_text}")
    add(f"- 创建时间：{inst.created_at}")
    add(f"- 完成时间：{inst.finished_at or '—'}")
    add(f"- 环境：{inst.environment or '—'}")
    add(f"- 操作人：{inst.operator or '—'}")
    add(f"- 验收人：{inst.acceptor or '—'}（{inst.accept_method or '—'}）")
    add(f"- 回滚负责人：{inst.rollback_owner or '—'}")
    add(f"- 回滚状态：{models.ROLLBACK_STATUS.get(inst.rollback_status, inst.rollback_status)}")
    add(f"- 证据目录：`{evidence_dir}`")
    add(f"- 进度：{inst.progress_text}")
    if inst.void_reason:
        add(f"- 作废原因：{inst.void_reason}")
    add("")

    add("## 一、字段值快照")
    add("")
    if inst.field_values:
        add("| 字段 | 值 |")
        add("| --- | --- |")
        for key, value in inst.field_values.items():
            add(f"| {_esc(key)} | {_esc(value)} |")
    else:
        add("（该模板没有定义字段）")
    add("")

    add("## 二、步骤时间线")
    add("")
    add("| # | 步骤 | 状态 | 勾选时间 | 截图 | 备注 |")
    add("| --- | --- | --- | --- | --- | --- |")
    for i, step in enumerate(inst.steps, 1):
        if step.skipped:
            state = f"已跳过：{step.skip_reason}"
        elif step.checked:
            state = "已完成"
        else:
            state = "未完成"
        shots = "、".join(s.get("file", "") for s in step.shots) or ("截图失败" if step.shot_error else "—")
        add(
            f"| {i} | {_esc(step.title)} | {_esc(state)} | {_esc(step.checked_at or '—')} "
            f"| {_esc(shots)} | {_esc(step.note or step.shot_error or '')} |"
        )
    add("")

    add("## 三、截图清单")
    add("")
    shot_rows: list[str] = []
    for i, step in enumerate(inst.steps, 1):
        for shot in step.shots:
            shot_rows.append(f"- 步骤 {i}「{step.title}」：`{shot.get('file')}`（{shot.get('at', '')}）")
        if step.shot_error:
            shot_rows.append(f"- 步骤 {i}「{step.title}」：截图失败 —— {step.shot_error}")
    add("\n".join(shot_rows) if shot_rows else "（无截图）")
    add("")

    add("## 四、跳过 / 阻塞记录")
    add("")
    skipped = [(i, s) for i, s in enumerate(inst.steps, 1) if s.skipped]
    if skipped:
        for i, s in skipped:
            add(f"- 步骤 {i}「{s.title}」跳过：{s.skip_reason}")
    else:
        add("- 无跳过步骤。")
    if inst.blocks:
        add("")
        add("阻塞记录：")
        for b in inst.blocks:
            state = "已解除" if b.resolved_at else "未解除"
            add(
                f"- {b.at} 阻塞（{state}）：原因 {b.reason}；等待 {b.waiting_for}；"
                f"下一步 {b.next_action}"
            )
    add("")

    if inst.pauses:
        add("## 五、暂停 / 恢复记录")
        add("")
        for p in inst.pauses:
            add(f"- {p.at} 暂停于「{p.where}」：下一步 {p.next_action}；不要动 {p.dont_touch}；"
                f"{'已恢复 ' + p.resumed_at if p.resumed_at else '尚未恢复'}")
        add("")

    if inst.interrupts:
        add("## 六、打断收集箱")
        add("")
        for it in inst.interrupts:
            flag = "P0" if it.p0 else "P?"
            state = "已处理" if it.done else "未处理"
            add(f"- [{flag}] {it.at} {it.text}（{state}）")
        add("")

    add("## 七、验收清单")
    add("")
    if inst.acceptance:
        for item in inst.acceptance:
            mark = "x" if item.checked else " "
            add(f"- [{mark}] {item.text}")
    else:
        add("（模板未定义验收清单）")
    add("")

    add("## 八、部署小记")
    add("")
    notes = inst.notes or {}
    add(f"- 做了什么：{notes.get('did', '') or '—'}")
    add(f"- 没做什么：{notes.get('didnt', '') or '—'}")
    add(f"- 打断几次：{notes.get('interrupt_count', '') or '0'}")
    add(f"- 下次改一个动作：{notes.get('next_change', '') or '—'}")
    add("")

    return "\n".join(lines)
