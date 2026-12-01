"""端到端自测（不依赖界面）：python -m app.selftest

覆盖五条验收标准：
1. 两个模板，字段/步骤不同
2. 同一模板跑两次，实例互不影响
3. 每步勾选有时间、有截图（或记录失败）、日志可查
4. 暂停后有恢复卡可接上
5. 未勾步骤不能直接完成，验收后才完成
"""
from __future__ import annotations

import os
import shutil
import sys
import uuid
from pathlib import Path

from . import models, report
from .storage import Store

FAILED: list[str] = []

try:  # 控制台编码兜底，避免中文乱码
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except (AttributeError, ValueError):
    pass


def check(cond: bool, message: str) -> None:
    if cond:
        print(f"  ✓ {message}")
    else:
        print(f"  ✗ {message}")
        FAILED.append(message)


def make_template(store: Store, name: str, fields, steps, acceptance) -> models.Template:
    stamp = models.now_iso()
    tpl = models.Template(
        id=store.new_id("tpl"), enabled=True, created_at=stamp, updated_at=stamp
    )
    version = models.TemplateVersion(
        version=1,
        saved_at=stamp,
        name=name,
        description=f"{name} 的说明",
        tags=["自测", "本地"],
        environment="测试，生产",
        fields=fields,
        steps=steps,
        acceptance=acceptance,
        rollback_note="回滚：恢复上一版安装包并重启服务。",
        rollback_owner_field="",
    )
    tpl.add_version(version)
    store.save_template(tpl)
    return tpl


def main() -> int:
    base = Path(os.environ.get("FLOWTODO_HOME") or (Path(__file__).resolve().parent.parent / ".selftest-data"))
    if base.name == ".selftest-data":
        base = base.with_name(f".selftest-data-{uuid.uuid4().hex[:8]}")
    tmp = base
    tmp.mkdir(parents=True, exist_ok=True)
    os.environ["FLOWTODO_HOME"] = str(tmp)
    print(f"数据目录：{tmp}\n")
    store = Store()

    # ------------------------------------------------------------------
    print("[1] 模板保存与版本")
    tpl_a = make_template(
        store,
        "Windows 服务发布",
        fields=[
            models.FieldDef("host", "主机", "text", "", True),
            models.FieldDef("port", "端口", "text", "8080", False),
            models.FieldDef("mode", "发布模式", "select", "蓝绿", False, ["蓝绿", "滚动", "全量"]),
            models.FieldDef("notes", "备注", "textarea", "", False),
        ],
        steps=[
            models.StepDef("s1", "备份 {host} 当前版本", "确认备份文件可用于回滚"),
            models.StepDef("s2", "在 {host}:{port} 上停服务并替换包", "使用 {mode} 模式发布"),
            models.StepDef("s3", "启动并检查健康接口", "健康接口返回 200"),
        ],
        acceptance=["健康检查通过", "回滚包已归档"],
    )
    tpl_b = make_template(
        store,
        "数据库变更",
        fields=[
            models.FieldDef("db", "实例名", "text", "", True),
            models.FieldDef("script", "变更脚本", "textarea", "", True),
        ],
        steps=[
            models.StepDef("s1", "在 {db} 上执行备份", "备份成功且有大小"),
            models.StepDef("s2", "执行变更脚本", "无报错"),
        ],
        acceptance=["数据核对一致"],
    )
    check(store.template(tpl_a.id) is not None, "模板 A 已落盘")
    check(store.template(tpl_b.id) is not None, "模板 B 已落盘")
    check(len(store.templates()) == 2, "模板库有 2 个模板")

    print("[2] 保存校验")
    bad = models.TemplateVersion(name="坏模板", fields=[], steps=[])
    check(bool(models.validate_version(bad)), "空步骤被拦截")
    dup = models.TemplateVersion(
        name="重复字段",
        fields=[
            models.FieldDef("a", "A", "text"),
            models.FieldDef("a", "B", "text"),
        ],
        steps=[models.StepDef("s1", "步骤", "")],
    )
    check(any("重复" in e for e in models.validate_version(dup)), "字段名重复被拦截")
    bad_ph = models.TemplateVersion(
        name="坏占位",
        fields=[models.FieldDef("a", "A", "text")],
        steps=[models.StepDef("s1", "使用 {nope}", "")],
    )
    check(any("nope" in e for e in models.validate_version(bad_ph)), "占位符引用不存在的字段被拦截")

    print("[3] 保存生成新版本，旧版本保留")
    reloaded = store.template(tpl_a.id)
    newer = models.TemplateVersion.from_dict(reloaded.current.to_dict())
    newer.version = 2
    newer.saved_at = models.now_iso()
    newer.steps.append(models.StepDef("s4", "发送完成通知", "通知到群里"))
    reloaded.add_version(newer)
    store.save_template(reloaded)
    reloaded = store.template(tpl_a.id)
    check(reloaded.current.version == 2, "模板 A 当前版本为 v2")
    check(len(reloaded.versions) == 2, "v1 快照仍保留")
    check(len(reloaded.versions[0].steps) == 3, "v1 仍是 3 步")

    # ------------------------------------------------------------------
    print("[4] 实例 1：生成快照")
    old_version = reloaded.versions[0]
    values = {"host": "10.0.0.5", "port": "8080", "mode": "蓝绿", "notes": "首次发布"}
    inst1 = models.build_instance(
        reloaded,
        old_version,
        values,
        instance_id=store.new_id("inst"),
        name="发布-实例A",
        environment="测试",
        operator="小王",
        acceptor="小李",
        screenshot_enabled=True,
    )
    check(inst1.template_version == 1, "实例锁定 v1")
    check("10.0.0.5" in inst1.steps[1].title, "占位符已渲染成主机")
    check(len(inst1.steps) == 3, "实例 1 是 3 步（不是 v2 的 4 步）")
    store.save_instance(inst1)
    store.log(inst1.id, "实例", "创建", "自测")

    print("[5] 勾选：时间 + 截图 + 日志")
    from .ui.instance_page import do_check

    for i in range(3):
        do_check(store, inst1, i)
    inst1 = store.instance(inst1.id)
    check(all(s.checked for s in inst1.steps), "三步全部勾选")
    check(all(s.checked_at for s in inst1.steps), "每步都有到秒的时间")
    shots = [s for s in inst1.steps if s.shots]
    errors = [s for s in inst1.steps if s.shot_error]
    check(bool(shots) or bool(errors), "截图成功或明确记录了失败")
    for step in shots:
        path = store.instance_dir(inst1.id) / step.shots[0]["file"]
        check(path.exists(), f"截图落盘：{path.name}")
    events = store.events(inst1.id)
    check(len([e for e in events if "勾选" in e]) >= 3, "事件日志有勾选记录")
    inst1 = store.instance(inst1.id)

    print("[6] 取消勾选：保留历史与截图")
    before = len(inst1.steps[0].shots)
    inst1.uncheck_step(0)
    store.save_instance(inst1)
    store.log(inst1.id, "1.备份", "取消勾选", "截图保留")
    inst1 = store.instance(inst1.id)
    check(not inst1.steps[0].checked, "取消勾选生效")
    check(len(inst1.steps[0].shots) == before, "截图没有被删除")
    check(any("取消勾选" in e for e in store.events(inst1.id)), "撤销事件已追加")
    do_check(store, inst1, 0)

    print("[7] 暂停 / 恢复卡")
    card = models.PauseCard(
        at=models.now_iso(), where="步骤 2", next_action="继续替换包", dont_touch="不要重启数据库"
    )
    inst1.pauses.append(card)
    inst1.status = "paused"
    store.save_instance(inst1)
    inst1 = store.instance(inst1.id)
    check(inst1.status == "paused" and inst1.active_pause is not None, "暂停后能读到恢复卡")
    check(inst1.active_pause.dont_touch == "不要重启数据库", "恢复卡三行内容完整")
    inst1.active_pause.resumed_at = models.now_iso()
    inst1.status = "running"
    store.save_instance(inst1)
    check(store.instance(inst1.id).status == "running", "恢复后回到进行中")

    print("[8] 跳过必须填原因")
    inst1 = store.instance(inst1.id)
    inst1.skip_step(2, "健康接口由监控代替验证")
    store.save_instance(inst1)
    inst1 = store.instance(inst1.id)
    check(inst1.steps[2].skipped and inst1.steps[2].skip_reason, "跳过原因已记录")
    check(inst1.has_skipped, "实例标记「有跳过」")

    print("[9] 完成部署必须过验收")
    inst1 = store.instance(inst1.id)
    inst1.uncheck_step(0)
    store.save_instance(inst1)
    inst1 = store.instance(inst1.id)
    blocked = bool(inst1.unresolved())
    check(blocked, "有未勾步骤时 unresolved 非空（界面据此拦截提交）")
    do_check(store, inst1, 0)
    inst1 = store.instance(inst1.id)
    check(not inst1.unresolved(), "全部勾选/跳过后才可提交")
    check(bool(inst1.acceptance), "验收清单已快照进实例")
    for item in inst1.acceptance:
        item.checked = True
        item.checked_at = models.now_iso()
    inst1.acceptor = "小李"
    inst1.accept_method = "现场确认"
    inst1.rollback_status = "none"
    inst1.notes = {"did": "发布", "didnt": "没做压测", "interrupt_count": "1", "next_change": "提前备好回滚包"}
    inst1.status = "pending_accept"
    inst1.finished_at = models.now_iso()
    store.save_instance(inst1)
    check(store.instance(inst1.id).status == "pending_accept", "提交后状态为待验收")

    inst1 = store.instance(inst1.id)
    inst1.status = "done"
    inst1.accepted_at = models.now_iso()
    inst1.archived = True
    store.save_instance(inst1)
    inst1 = store.instance(inst1.id)
    check(inst1.status == "done" and inst1.archived, "验收通过后归档只读")

    print("[10] 同一模板第二次使用：两个实例互不影响")
    inst2 = models.build_instance(
        store.template(tpl_a.id),
        store.template(tpl_a.id).current,
        {"host": "10.0.0.9", "port": "9090", "mode": "全量", "notes": "第二次"},
        instance_id=store.new_id("inst"),
        name="发布-实例B",
        environment="生产",
        operator="小王",
        acceptor="",
        screenshot_enabled=True,
    )
    store.save_instance(inst2)
    check(inst2.progress_text == "0/4", "新实例进度从 0 开始（v2 是 4 步）")
    do_check(store, inst2, 0)
    inst2 = store.instance(inst2.id)
    inst1 = store.instance(inst1.id)
    check(inst2.progress_text == "1/4", "实例 2 进度 1/4")
    check(inst1.progress_text == "3/3", "实例 1 不受影响")
    check(inst1.field_values["host"] == "10.0.0.5", "实例 1 字段快照未被改写")
    check(inst2.field_values["host"] == "10.0.0.9", "实例 2 字段是新的")

    print("[11] 报告导出")
    md = report.report_markdown(inst1, store.instance_dir(inst1.id))
    path = store.write_report(inst1, md)
    text = path.read_text(encoding="utf-8")
    check("10.0.0.5" in text, "报告含字段值")
    check("验收人" in text, "报告含验收人")
    check("健康接口由监控代替验证" in text, "报告含跳过原因")
    check("部署小记" in text, "报告含部署小记")

    print("[12] 清理：压缩旧截图")
    zip_path = store.archive_shot(inst2.id)
    check(zip_path is not None and zip_path.exists(), "生成 shots.zip")
    remaining = list((store.instance_dir(inst2.id) / "shots").glob("*.png"))
    check(not remaining, "原图已清理")

    print("\n" + "=" * 50)
    if FAILED:
        print(f"失败 {len(FAILED)} 项：")
        for item in FAILED:
            print(f"  - {item}")
        return 1
    print("全部通过 ✓  数据目录：", tmp)
    return 0


if __name__ == "__main__":
    sys.exit(main())
