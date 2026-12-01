"""实例执行页：勾选 / 撤销 / 跳过 / 截图 / 暂停 / 阻塞 / 收集箱 / 完成验收。"""
from __future__ import annotations

import tkinter as tk
from pathlib import Path
from tkinter import filedialog, messagebox, simpledialog, ttk

from .. import capture, models, report
from .common import ScrollFrame
from .theme import BG, BORDER, CARD, FONT, INK, MUTED, PRIMARY


def do_check(store, inst: models.Instance, idx: int) -> models.StepState:
    """勾选一步：记时间 → 静默截图 → 写日志。截图失败不阻断。"""
    st = inst.steps[idx]
    shot = None
    error = ""
    if inst.screenshot_enabled:
        path = store.new_shot_path(inst.id, st.id)
        ok, err = capture.capture_primary(path)
        if ok:
            shot = {"file": f"shots/{path.name}", "at": models.now_iso(), "manual": False}
        else:
            error = err
            try:
                path.unlink(missing_ok=True)
            except OSError:
                pass
    inst.check_step(idx, shot=shot, error=error)
    store.save_instance(inst)
    result = f"截图 {shot['file']}" if shot else (f"截图失败：{error}" if error else "未截图")
    store.log(inst.id, f"{idx + 1}.{st.title}", "勾选", result)
    return st


class InstancePage(ttk.Frame):
    def __init__(self, master: tk.Misc, app, instance_id: str) -> None:
        super().__init__(master, style="Bg.TFrame")
        self.app = app
        self.store = app.store
        self.instance_id = instance_id
        self.inst = self.store.instance(instance_id)
        self.scroll: ScrollFrame | None = None
        self._build()

    # ---- 刷新 -----------------------------------------------------------
    def refresh(self, keep_scroll: bool = True) -> None:
        frac = 0.0
        if self.scroll is not None:
            try:
                frac = self.scroll.canvas.yview()[0]
            except tk.TclError:
                frac = 0.0
        self.inst = self.store.instance(self.instance_id)
        if self.inst is None:
            for child in self.winfo_children():
                child.destroy()
            ttk.Label(self, text="实例不存在或已删除。", style="H1.TLabel").pack(pady=40)
            return
        for child in self.winfo_children():
            child.destroy()
        self._build()
        if keep_scroll and self.scroll is not None:
            self.scroll.canvas.yview_moveto(frac)

    def _later_refresh(self) -> None:
        self.after(20, self.refresh)

    # ---- 骨架 -----------------------------------------------------------
    def _build(self) -> None:
        inst = self.inst
        if inst is None:
            ttk.Label(self, text="实例不存在或已删除。", style="H1.TLabel").pack(pady=40)
            return

        top = tk.Frame(self, bg=BG)
        top.pack(fill="x", padx=24, pady=(16, 4))
        ttk.Button(top, text="← 实例列表", command=self.app.show_instances).pack(side="left")
        tk.Label(top, text=inst.name, bg=BG, fg=INK, font=(FONT, 17, "bold")).pack(
            side="left", padx=12
        )
        tk.Label(
            top,
            text=f"  {inst.status_text}  ",
            bg=inst.status_color,
            fg="#ffffff",
            font=(FONT, 9, "bold"),
        ).pack(side="left", padx=4)
        if inst.has_skipped:
            tk.Label(top, text="  有跳过  ", bg="#fef3c7", fg="#92400e", font=(FONT, 9)).pack(
                side="left", padx=4
            )
        tk.Label(
            top, text=f"进度 {inst.progress_text}", bg=BG, fg=INK, font=(FONT, 11, "bold")
        ).pack(side="right", padx=6)

        sub = tk.Frame(self, bg=BG)
        sub.pack(fill="x", padx=24, pady=(0, 2))
        parts = [
            f"模板 {inst.template_name} v{inst.template_version}",
            f"环境 {inst.environment or '—'}",
            f"操作人 {inst.operator or '—'}",
            f"创建 {inst.created_at}",
        ]
        tk.Label(sub, text=" · ".join(parts), bg=BG, fg=MUTED, font=(FONT, 9)).pack(anchor="w")

        nxt = inst.next_step
        next_line = (
            f"当前下一步：{nxt.title}" if nxt else "全部步骤已完成，可以点「完成部署」进入验收。"
        )
        tk.Label(
            self, text=next_line, bg=BG, fg=PRIMARY if nxt else "#059669", font=(FONT, 10, "bold")
        ).pack(anchor="w", padx=24, pady=(4, 8))

        self._build_actions()
        self._build_banner()

        self.scroll = ScrollFrame(self, bg=BG)
        self.scroll.pack(fill="both", expand=True, padx=24, pady=(6, 4))
        self._build_steps(self.scroll.body)
        self.scroll.bind_wheel()

        self._build_footer()

    def _build_actions(self) -> None:
        inst = self.inst
        bar = tk.Frame(self, bg=BG)
        bar.pack(fill="x", padx=24, pady=(2, 4))
        active = inst.status in ("running", "paused", "blocked") and not inst.archived

        if active:
            ttk.Button(bar, text="暂停", command=self.on_pause).pack(side="left", padx=(0, 6))
            ttk.Button(bar, text="阻塞", command=self.on_block).pack(side="left", padx=(0, 6))
            ttk.Button(bar, text="打断收集箱", command=self.on_inbox).pack(side="left", padx=(0, 6))
            ttk.Button(
                bar, text="完成部署 →", style="Primary.TButton", command=self.on_finish
            ).pack(side="left", padx=(6, 6))
        if inst.status == "pending_accept":
            ttk.Button(
                bar, text="验收通过并归档", style="Primary.TButton", command=self.on_accept
            ).pack(side="left", padx=(0, 6))
            ttk.Button(bar, text="重新打开验收页", command=self.on_finish).pack(side="left", padx=(0, 6))

        ttk.Button(bar, text="导出报告", command=self.on_export_report).pack(side="right")
        ttk.Button(bar, text="打开证据目录", command=self.on_open_dir).pack(side="right", padx=6)

    def _build_banner(self) -> None:
        inst = self.inst
        if inst.active_pause:
            p = inst.active_pause
            box = tk.Frame(self, bg="#fffbeb", highlightthickness=1, highlightbackground="#fcd34d")
            box.pack(fill="x", padx=24, pady=(2, 6))
            head = tk.Frame(box, bg="#fffbeb")
            head.pack(fill="x", padx=14, pady=(10, 2))
            tk.Label(
                head, text=f"恢复卡 · 暂停于 {p.at}", bg="#fffbeb", fg="#92400e", font=(FONT, 10, "bold")
            ).pack(side="left")
            ttk.Button(head, text="继续执行", command=self.on_resume).pack(side="right")
            for label, value in (
                ("停在哪", p.where),
                ("下一步", p.next_action),
                ("不要动", p.dont_touch),
            ):
                row = tk.Frame(box, bg="#fffbeb")
                row.pack(fill="x", padx=14, pady=1)
                tk.Label(row, text=label, bg="#fffbeb", fg="#92400e", width=8, anchor="w").pack(side="left")
                tk.Label(
                    row, text=value, bg="#fffbeb", fg="#78350f", font=(FONT, 9), anchor="w", justify="left"
                ).pack(side="left", fill="x", expand=True)
            tk.Frame(box, bg="#fffbeb", height=8).pack()

        if inst.active_block:
            b = inst.active_block
            box = tk.Frame(self, bg="#fef2f2", highlightthickness=1, highlightbackground="#fca5a5")
            box.pack(fill="x", padx=24, pady=(2, 6))
            head = tk.Frame(box, bg="#fef2f2")
            head.pack(fill="x", padx=14, pady=(10, 2))
            tk.Label(
                head, text=f"阻塞 · {b.at}", bg="#fef2f2", fg="#991b1b", font=(FONT, 10, "bold")
            ).pack(side="left")
            ttk.Button(head, text="解除阻塞", command=self.on_resolve_block).pack(side="right")
            for label, value in (
                ("原因", b.reason),
                ("等待谁", b.waiting_for),
                ("下一步", b.next_action),
            ):
                row = tk.Frame(box, bg="#fef2f2")
                row.pack(fill="x", padx=14, pady=1)
                tk.Label(row, text=label, bg="#fef2f2", fg="#991b1b", width=8, anchor="w").pack(side="left")
                tk.Label(
                    row, text=value, bg="#fef2f2", fg="#7f1d1d", font=(FONT, 9), anchor="w", justify="left"
                ).pack(side="left", fill="x", expand=True)
            tk.Frame(box, bg="#fef2f2", height=8).pack()

    def _build_steps(self, parent: tk.Misc) -> None:
        inst = self.inst
        card = tk.Frame(parent, bg=CARD, highlightthickness=1, highlightbackground=BORDER)
        card.pack(fill="x", pady=(0, 10))

        readonly = inst.readonly
        next_id = inst.next_step.id if inst.next_step else None

        for i, step in enumerate(inst.steps):
            is_next = step.id == next_id and not readonly
            bg = "#f8fbff" if is_next else CARD
            box = tk.Frame(
                card,
                bg=bg,
                highlightthickness=1,
                highlightbackground=PRIMARY if is_next else "#eef0f4",
            )
            box.pack(fill="x", padx=12, pady=6)

            head = tk.Frame(box, bg=bg)
            head.pack(fill="x", padx=10, pady=(8, 0))

            var = tk.BooleanVar(value=step.checked)
            cb = tk.Checkbutton(
                head,
                text=f"{i + 1}. {step.title}",
                variable=var,
                command=lambda v=var, idx=i: self._on_toggle(idx, v.get()),
                bg=bg,
                fg="#9aa1ad" if step.skipped else INK,
                activebackground=bg,
                activeforeground=INK,
                selectcolor="#ffffff",
                anchor="w",
                justify="left",
                font=(FONT, 11, "bold"),
                cursor="hand2" if not readonly else "arrow",
                bd=0,
                highlightthickness=0,
            )
            cb.pack(side="left", fill="x", expand=True)
            if readonly:
                cb.configure(state="disabled")

            meta_bits: list[str] = []
            if step.checked:
                meta_bits.append(f"完成于 {step.checked_at}")
            if step.shots:
                meta_bits.append(f"截图 {step.shots[-1].get('file', '')}")
            elif step.shot_error:
                meta_bits.append(f"截图失败：{step.shot_error}")
            if step.note:
                meta_bits.append(f"备注 {step.note}")
            if step.skipped:
                meta_bits.append(f"已跳过：{step.skip_reason}")

            if not readonly:
                actions = tk.Frame(head, bg=bg)
                actions.pack(side="right")
                if not step.done:
                    ttk.Button(
                        actions, text="跳过", width=4, command=lambda idx=i: self.on_skip(idx)
                    ).pack(side="left", padx=2)
                else:
                    ttk.Button(
                        actions, text="撤销", width=4, command=lambda idx=i: self.on_undo(idx)
                    ).pack(side="left", padx=2)
                if step.checked:
                    ttk.Button(
                        actions, text="补图", width=4, command=lambda idx=i: self.on_manual_shot(idx)
                    ).pack(side="left", padx=2)
                    ttk.Button(
                        actions, text="备注", width=4, command=lambda idx=i: self.on_note(idx)
                    ).pack(side="left", padx=2)

            if step.definition:
                tk.Label(
                    box,
                    text=step.definition,
                    bg=bg,
                    fg="#4b5563",
                    font=(FONT, 9),
                    anchor="w",
                    justify="left",
                    wraplength=900,
                ).pack(anchor="w", padx=34, pady=(2, 0))

            if meta_bits:
                tk.Label(
                    box,
                    text=" · ".join(meta_bits),
                    bg=bg,
                    fg="#059669" if step.checked else MUTED,
                    font=(FONT, 9),
                    anchor="w",
                    justify="left",
                    wraplength=900,
                ).pack(anchor="w", padx=34, pady=(2, 0))

            tk.Frame(box, bg=bg, height=8).pack()

    def _build_footer(self) -> None:
        inst = self.inst
        foot = tk.Frame(self, bg=BG)
        foot.pack(fill="x", padx=24, pady=(0, 14))
        ev = self.store.instance_dir(inst.id)
        tk.Label(
            foot,
            text=f"证据目录：{ev}   日志：{self.store.log_path(inst.id)}",
            bg=BG,
            fg=MUTED,
            font=(FONT, 8),
            anchor="w",
            justify="left",
        ).pack(side="left", fill="x", expand=True)

    # ---- 步骤操作 -------------------------------------------------------
    def _on_toggle(self, idx: int, checked: bool) -> None:
        if self.inst.readonly:
            return
        if checked:
            st = self.inst.steps[idx]
            if st.skipped:
                st.skipped = False
                st.skip_reason = ""
            do_check(self.store, self.inst, idx)
        else:
            st = self.inst.steps[idx]
            self.inst.uncheck_step(idx)
            self.store.save_instance(self.inst)
            self.store.log(self.inst.id, f"{idx + 1}.{st.title}", "取消勾选", "截图保留")
        self._later_refresh()

    def on_skip(self, idx: int) -> None:
        st = self.inst.steps[idx]
        reason = simpledialog.askstring(
            "跳过步骤", f"步骤 {idx + 1}「{st.title}」\n\n请填写跳过原因（必填）：", parent=self
        )
        if reason is None:
            return
        if not reason.strip():
            messagebox.showerror("无法跳过", "跳过原因不能为空。", parent=self)
            return
        self.inst.skip_step(idx, reason)
        self.store.save_instance(self.inst)
        self.store.log(self.inst.id, f"{idx + 1}.{st.title}", "跳过", reason.strip())
        self._later_refresh()

    def on_undo(self, idx: int) -> None:
        st = self.inst.steps[idx]
        if st.checked:
            self.inst.uncheck_step(idx)
            action = "取消勾选"
        else:
            st.skipped = False
            st.skip_reason = ""
            self.inst.touch()
            action = "撤销跳过"
        self.store.save_instance(self.inst)
        self.store.log(self.inst.id, f"{idx + 1}.{st.title}", action, "历史保留，截图不删除")
        self._later_refresh()

    def on_manual_shot(self, idx: int) -> None:
        st = self.inst.steps[idx]
        filename = filedialog.askopenfilename(
            parent=self,
            title="选择要补的截图",
            filetypes=[("图片", "*.png *.jpg *.jpeg *.bmp *.webp"), ("全部文件", "*.*")],
        )
        if not filename:
            return
        ok, name, err = capture.copy_manual(
            Path(filename), self.store.shot_dir(self.inst.id), st.id
        )
        if not ok:
            messagebox.showerror("补图失败", err, parent=self)
            return
        st.shots.append({"file": f"shots/{name}", "at": models.now_iso(), "manual": True})
        st.shot_error = ""
        self.inst.touch()
        self.store.save_instance(self.inst)
        self.store.log(self.inst.id, f"{idx + 1}.{st.title}", "手动补图", name)
        self._later_refresh()

    def on_note(self, idx: int) -> None:
        st = self.inst.steps[idx]
        note = simpledialog.askstring(
            "步骤备注", "备注内容：", initialvalue=st.note or "", parent=self
        )
        if note is None:
            return
        st.note = note.strip()
        self.inst.touch()
        self.store.save_instance(self.inst)
        self.store.log(self.inst.id, f"{idx + 1}.{st.title}", "备注", st.note)
        self._later_refresh()

    # ---- 暂停 / 阻塞 / 收集箱 -------------------------------------------
    def on_pause(self) -> None:
        PauseDialog(self, self.inst, self._after_dialog)

    def _after_dialog(self) -> None:
        self._later_refresh()

    def on_resume(self) -> None:
        card = self.inst.active_pause
        if not card:
            return
        card.resumed_at = models.now_iso()
        self.inst.status = "running"
        self.inst.touch()
        self.store.save_instance(self.inst)
        self.store.log(self.inst.id, "实例", "恢复", f"暂停于 {card.at}")
        self._later_refresh()

    def on_block(self) -> None:
        BlockDialog(self, self.inst, self._after_dialog)

    def on_resolve_block(self) -> None:
        card = self.inst.active_block
        if not card:
            return
        card.resolved_at = models.now_iso()
        self.inst.status = "running"
        self.inst.touch()
        self.store.save_instance(self.inst)
        self.store.log(self.inst.id, "实例", "解除阻塞", card.reason)
        self._later_refresh()

    def on_inbox(self) -> None:
        InboxDialog(self, self.inst, self._after_dialog)

    # ---- 完成 / 验收 ----------------------------------------------------
    def on_finish(self) -> None:
        if self.inst.readonly and self.inst.status != "pending_accept":
            messagebox.showinfo("只读", "该实例已归档，只能查看。", parent=self)
            return
        dlg = VerifyDialog(self.app, self.inst)
        self.wait_window(dlg)
        self._later_refresh()

    def on_accept(self) -> None:
        if not messagebox.askyesno(
            "验收通过",
            "确认验收通过？通过后实例归档为只读，不能再修改。",
            parent=self,
        ):
            return
        self.inst.status = "done"
        self.inst.accepted_at = models.now_iso()
        self.inst.archived = True
        self.inst.touch()
        self.store.save_instance(self.inst)
        self.store.log(self.inst.id, "实例", "验收通过", f"验收人 {self.inst.acceptor}")
        self._later_refresh()

    def on_export_report(self) -> None:
        text = report.report_markdown(self.inst, self.store.instance_dir(self.inst.id))
        path = self.store.write_report(self.inst, text)
        self.store.log(self.inst.id, "实例", "导出报告", str(path))
        messagebox.showinfo("报告已导出", f"已写入：\n{path}", parent=self)

    def on_open_dir(self) -> None:
        try:
            import os

            os.startfile(str(self.store.instance_dir(self.inst.id)))
        except OSError as exc:
            messagebox.showerror("打开失败", str(exc), parent=self)


# ==========================================================================
# 对话框
# ==========================================================================
class _Dialog(tk.Toplevel):
    def __init__(self, master, title: str, width: int = 560, height: int = 420) -> None:
        super().__init__(master)
        self.title(title)
        self.configure(bg=BG)
        self.geometry(f"{width}x{height}")
        self.transient(master.winfo_toplevel())
        self.grab_set()
        self.resizable(False, False)


class PauseDialog(_Dialog):
    def __init__(self, page: InstancePage, inst: models.Instance, on_done) -> None:
        super().__init__(page, "暂停 · 填恢复卡", 620, 400)
        self.page = page
        self.inst = inst
        self.on_done = on_done

        tk.Label(self, text="暂停恢复卡", bg=BG, fg=INK, font=(FONT, 14, "bold")).pack(
            anchor="w", padx=24, pady=(20, 2)
        )
        tk.Label(
            self,
            text="三行写清楚，回来时按卡接上。暂停期间不能勾选步骤。",
            bg=BG,
            fg=MUTED,
            font=(FONT, 9),
        ).pack(anchor="w", padx=24, pady=(0, 12))

        nxt = inst.next_step
        self.where_var = tk.StringVar(value=f"{nxt.title}" if nxt else "")
        self.next_var = tk.StringVar()
        self.touch_var = tk.StringVar()
        for label, var, hint in (
            ("停在哪", self.where_var, "当前做到的步骤"),
            ("下一步", self.next_var, "恢复后第一件事"),
            ("不要动什么", self.touch_var, "别碰的环境/文件/配置"),
        ):
            tk.Label(self, text=label, bg=BG, fg=INK, font=(FONT, 10, "bold")).pack(
                anchor="w", padx=24, pady=(6, 2)
            )
            ttk.Entry(self, textvariable=var).pack(fill="x", padx=24)
            tk.Label(self, text=hint, bg=BG, fg=MUTED, font=(FONT, 8)).pack(anchor="w", padx=24)

        btns = tk.Frame(self, bg=BG)
        btns.pack(fill="x", padx=24, pady=16)
        ttk.Button(btns, text="取消", command=self.destroy).pack(side="right")
        ttk.Button(btns, text="暂停并记录", style="Primary.TButton", command=self.submit).pack(
            side="right", padx=8
        )

    def submit(self) -> None:
        values = [self.where_var.get().strip(), self.next_var.get().strip(), self.touch_var.get().strip()]
        if not all(values):
            messagebox.showerror("请填完整", "三行恢复卡都需要填写。", parent=self)
            return
        card = models.PauseCard(
            at=models.now_iso(), where=values[0], next_action=values[1], dont_touch=values[2]
        )
        self.inst.pauses.append(card)
        self.inst.status = "paused"
        self.inst.touch()
        self.page.store.save_instance(self.inst)
        self.page.store.log(self.inst.id, "实例", "暂停", f"{values[0]} / 下一步 {values[1]}")
        self.destroy()
        self.on_done()


class BlockDialog(_Dialog):
    def __init__(self, page: InstancePage, inst: models.Instance, on_done) -> None:
        super().__init__(page, "阻塞", 620, 420)
        self.page = page
        self.inst = inst
        self.on_done = on_done

        tk.Label(self, text="记录阻塞", bg=BG, fg=INK, font=(FONT, 14, "bold")).pack(
            anchor="w", padx=24, pady=(20, 2)
        )
        tk.Label(
            self, text="写清原因、在等谁、下一步动作；解除后回到进行中。", bg=BG, fg=MUTED, font=(FONT, 9)
        ).pack(anchor="w", padx=24, pady=(0, 12))

        self.reason_var = tk.StringVar()
        self.wait_var = tk.StringVar()
        self.next_var = tk.StringVar()
        for label, var, hint in (
            ("原因", self.reason_var, "为什么卡住（必填）"),
            ("等待谁", self.wait_var, "人或系统"),
            ("下一步动作", self.next_var, "解除后做什么"),
        ):
            tk.Label(self, text=label, bg=BG, fg=INK, font=(FONT, 10, "bold")).pack(
                anchor="w", padx=24, pady=(6, 2)
            )
            ttk.Entry(self, textvariable=var).pack(fill="x", padx=24)
            tk.Label(self, text=hint, bg=BG, fg=MUTED, font=(FONT, 8)).pack(anchor="w", padx=24)

        btns = tk.Frame(self, bg=BG)
        btns.pack(fill="x", padx=24, pady=16)
        ttk.Button(btns, text="取消", command=self.destroy).pack(side="right")
        ttk.Button(btns, text="记录阻塞", style="Primary.TButton", command=self.submit).pack(
            side="right", padx=8
        )

    def submit(self) -> None:
        reason = self.reason_var.get().strip()
        if not reason:
            messagebox.showerror("请填写原因", "阻塞原因不能为空。", parent=self)
            return
        card = models.BlockCard(
            at=models.now_iso(),
            reason=reason,
            waiting_for=self.wait_var.get().strip(),
            next_action=self.next_var.get().strip(),
        )
        self.inst.blocks.append(card)
        self.inst.status = "blocked"
        self.inst.touch()
        self.page.store.save_instance(self.inst)
        self.page.store.log(self.inst.id, "实例", "阻塞", reason)
        self.destroy()
        self.on_done()


class InboxDialog(_Dialog):
    def __init__(self, page: InstancePage, inst: models.Instance, on_done) -> None:
        super().__init__(page, "打断收集箱", 680, 520)
        self.page = page
        self.inst = inst
        self.on_done = on_done

        tk.Label(self, text="打断收集箱", bg=BG, fg=INK, font=(FONT, 14, "bold")).pack(
            anchor="w", padx=24, pady=(20, 2)
        )
        tk.Label(
            self,
            text="一行一条。非 P0 先记下来，不切换当前流程。",
            bg=BG,
            fg=MUTED,
            font=(FONT, 9),
        ).pack(anchor="w", padx=24, pady=(0, 10))

        add = tk.Frame(self, bg=BG)
        add.pack(fill="x", padx=24)
        self.text_var = tk.StringVar()
        entry = ttk.Entry(add, textvariable=self.text_var)
        entry.pack(side="left", fill="x", expand=True)
        entry.bind("<Return>", lambda _e: self.add())
        self.p0_var = tk.BooleanVar(value=False)
        ttk.Checkbutton(add, text="P0", variable=self.p0_var, style="TCheckbutton").pack(
            side="left", padx=6
        )
        ttk.Button(add, text="添加", command=self.add).pack(side="left")

        self.list_box = tk.Frame(self, bg=CARD, highlightthickness=1, highlightbackground=BORDER)
        self.list_box.pack(fill="both", expand=True, padx=24, pady=12)
        self._render()

        btns = tk.Frame(self, bg=BG)
        btns.pack(fill="x", padx=24, pady=(0, 16))
        ttk.Button(btns, text="关闭", command=self.close).pack(side="right")

    def _render(self) -> None:
        for child in self.list_box.winfo_children():
            child.destroy()
        if not self.inst.interrupts:
            tk.Label(
                self.list_box, text="还没有记录。", bg=CARD, fg=MUTED, font=(FONT, 9)
            ).pack(pady=30)
            return
        for i, item in enumerate(self.inst.interrupts):
            row = tk.Frame(self.list_box, bg=CARD)
            row.pack(fill="x", padx=12, pady=3)
            flag = "P0" if item.p0 else "P?"
            color = "#dc2626" if item.p0 else "#6b7280"
            tk.Label(row, text=flag, bg=CARD, fg=color, font=(FONT, 9, "bold"), width=4).pack(
                side="left"
            )
            text = item.text + ("（已处理）" if item.done else "")
            tk.Label(
                row, text=text, bg=CARD, fg=INK if not item.done else "#9aa1ad", anchor="w", justify="left"
            ).pack(side="left", fill="x", expand=True)
            ttk.Button(
                row, text="撤销处理" if item.done else "处理", width=8,
                command=lambda k=i: self.toggle(k),
            ).pack(side="right", padx=2)
            ttk.Button(row, text="删除", width=5, command=lambda k=i: self.remove(k)).pack(
                side="right", padx=2
            )

    def add(self) -> None:
        text = self.text_var.get().strip()
        if not text:
            return
        self.inst.interrupts.append(
            models.Interrupt(at=models.now_iso(), text=text, p0=bool(self.p0_var.get()))
        )
        self.inst.touch()
        self.page.store.save_instance(self.inst)
        self.page.store.log(self.inst.id, "收集箱", "记录", f"{'P0 ' if self.p0_var.get() else ''}{text}")
        self.text_var.set("")
        self.p0_var.set(False)
        self._render()

    def toggle(self, idx: int) -> None:
        item = self.inst.interrupts[idx]
        item.done = not item.done
        self.inst.touch()
        self.page.store.save_instance(self.inst)
        self._render()

    def remove(self, idx: int) -> None:
        del self.inst.interrupts[idx]
        self.inst.touch()
        self.page.store.save_instance(self.inst)
        self._render()

    def close(self) -> None:
        self.destroy()
        self.on_done()


class VerifyDialog(tk.Toplevel):
    def __init__(self, app, inst: models.Instance) -> None:
        super().__init__(app)
        self.app = app
        self.store = app.store
        self.inst = inst
        self.title("完成部署 · 验收")
        self.configure(bg=BG)
        self.geometry("940x780")
        self.transient(app)
        self.grab_set()

        top = tk.Frame(self, bg=BG)
        top.pack(fill="x", padx=24, pady=(16, 6))
        tk.Label(top, text="完成部署 · 验收", bg=BG, fg=INK, font=(FONT, 18, "bold")).pack(anchor="w")
        tk.Label(
            top,
            text=f"{inst.name} · 模板 {inst.template_name} v{inst.template_version} · 进度 {inst.progress_text}",
            bg=BG,
            fg=MUTED,
            font=(FONT, 9),
        ).pack(anchor="w")

        self.scroll = ScrollFrame(self, bg=BG)
        self.scroll.pack(fill="both", expand=True, padx=24)
        body = self.scroll.body

        # 1 未勾步骤
        self.step_section = tk.Frame(body, bg=CARD, highlightthickness=1, highlightbackground=BORDER)
        self.step_section.pack(fill="x", pady=6)
        tk.Label(
            self.step_section, text="一、未勾步骤", bg=CARD, fg=INK, font=(FONT, 12, "bold")
        ).pack(anchor="w", padx=16, pady=(14, 2))
        tk.Label(
            self.step_section,
            text="必须逐项勾选完成，或填写原因后跳过，才能提交验收。",
            bg=CARD,
            fg=MUTED,
            font=(FONT, 9),
        ).pack(anchor="w", padx=16, pady=(0, 8))
        self.unresolved_box = tk.Frame(self.step_section, bg=CARD)
        self.unresolved_box.pack(fill="x", padx=16, pady=(0, 12))

        # 2 缺图
        self.shot_section = tk.Frame(body, bg=CARD, highlightthickness=1, highlightbackground=BORDER)
        self.shot_section.pack(fill="x", pady=6)
        tk.Label(
            self.shot_section, text="二、截图缺失", bg=CARD, fg=INK, font=(FONT, 12, "bold")
        ).pack(anchor="w", padx=16, pady=(14, 2))
        self.shot_box = tk.Frame(self.shot_section, bg=CARD)
        self.shot_box.pack(fill="x", padx=16, pady=(0, 12))

        # 3 验收清单
        acc = tk.Frame(body, bg=CARD, highlightthickness=1, highlightbackground=BORDER)
        acc.pack(fill="x", pady=6)
        tk.Label(acc, text="三、验收清单", bg=CARD, fg=INK, font=(FONT, 12, "bold")).pack(
            anchor="w", padx=16, pady=(14, 6)
        )
        self.acc_vars: list[tk.BooleanVar] = []
        if self.inst.acceptance:
            for item in self.inst.acceptance:
                var = tk.BooleanVar(value=item.checked)
                self.acc_vars.append(var)
                ttk.Checkbutton(acc, text=item.text, variable=var, style="Card.TCheckbutton").pack(
                    anchor="w", padx=16, pady=2
                )
        else:
            tk.Label(acc, text="模板没有定义验收清单。", bg=CARD, fg=MUTED, font=(FONT, 9)).pack(
                anchor="w", padx=16, pady=4
            )
        tk.Frame(acc, bg=CARD, height=10).pack()

        # 4 验收信息
        info = tk.Frame(body, bg=CARD, highlightthickness=1, highlightbackground=BORDER)
        info.pack(fill="x", pady=6)
        tk.Label(info, text="四、验收信息", bg=CARD, fg=INK, font=(FONT, 12, "bold")).pack(
            anchor="w", padx=16, pady=(14, 6)
        )
        grid = tk.Frame(info, bg=CARD)
        grid.pack(fill="x", padx=16, pady=(0, 10))

        self.acceptor_var = tk.StringVar(value=self.inst.acceptor)
        self.method_var = tk.StringVar(value=self.inst.accept_method or "现场确认")
        self.rollback_var = tk.StringVar(value=self.inst.rollback_status)

        row = tk.Frame(grid, bg=CARD)
        row.pack(fill="x", pady=4)
        tk.Label(row, text="验收人", bg=CARD, fg="#374151", width=10, anchor="w").pack(side="left")
        ttk.Entry(row, textvariable=self.acceptor_var, width=20).pack(side="left")
        tk.Label(row, text="确认方式", bg=CARD, fg="#374151", width=10, anchor="w").pack(
            side="left", padx=(16, 0)
        )
        ttk.Combobox(
            row,
            textvariable=self.method_var,
            values=["现场确认", "截图确认", "口头确认", "书面确认", "其他"],
            state="readonly",
            width=16,
        ).pack(side="left")

        rb = tk.Frame(grid, bg=CARD)
        rb.pack(fill="x", pady=4)
        tk.Label(rb, text="回滚状态", bg=CARD, fg="#374151", width=10, anchor="w").pack(side="left")
        for key, text in models.ROLLBACK_STATUS.items():
            ttk.Radiobutton(
                rb, text=text, value=key, variable=self.rollback_var, style="Card.TCheckbutton"
            ).pack(side="left", padx=8)

        # 5 小记
        notes = tk.Frame(body, bg=CARD, highlightthickness=1, highlightbackground=BORDER)
        notes.pack(fill="x", pady=6)
        tk.Label(notes, text="五、部署小记", bg=CARD, fg=INK, font=(FONT, 12, "bold")).pack(
            anchor="w", padx=16, pady=(14, 6)
        )
        self.note_vars: dict[str, tk.StringVar] = {}
        for key, label in (
            ("did", "做了什么"),
            ("didnt", "没做什么"),
            ("interrupt_count", "打断几次"),
            ("next_change", "下次改一个动作"),
        ):
            row = tk.Frame(notes, bg=CARD)
            row.pack(fill="x", padx=16, pady=3)
            tk.Label(row, text=label, bg=CARD, fg="#374151", width=14, anchor="w").pack(side="left")
            var = tk.StringVar(value=str(self.inst.notes.get(key, "")))
            if key == "interrupt_count" and not var.get():
                var.set(str(len(self.inst.interrupts)))
            self.note_vars[key] = var
            ttk.Entry(row, textvariable=var).pack(side="left", fill="x", expand=True)
        tk.Frame(notes, bg=CARD, height=10).pack()

        btns = tk.Frame(self, bg=BG)
        btns.pack(fill="x", padx=24, pady=12)
        ttk.Button(btns, text="取消", command=self.destroy).pack(side="right")
        ttk.Button(btns, text="提交验收", style="Primary.TButton", command=self.submit).pack(
            side="right", padx=8
        )

        self.scroll.bind_wheel()
        self._render_dynamic()

    # ---- 动态区 ---------------------------------------------------------
    def _render_dynamic(self) -> None:
        for child in self.unresolved_box.winfo_children():
            child.destroy()
        unresolved = self.inst.unresolved()
        if not unresolved:
            tk.Label(
                self.unresolved_box, text="✓ 所有步骤都已完成或已跳过。", bg=CARD, fg="#059669", font=(FONT, 9)
            ).pack(anchor="w", pady=4)
        for idx, step in enumerate(self.inst.steps):
            if step.done:
                continue
            row = tk.Frame(self.unresolved_box, bg=CARD)
            row.pack(fill="x", pady=4)
            tk.Label(
                row, text=f"{idx + 1}. {step.title}", bg=CARD, fg=INK, font=(FONT, 10, "bold"), anchor="w"
            ).pack(side="left")
            reason_var = tk.StringVar()
            ttk.Entry(row, textvariable=reason_var, width=26).pack(side="right")
            ttk.Button(
                row,
                text="跳过",
                width=6,
                command=lambda i=idx, v=reason_var: self._skip(i, v),
            ).pack(side="right", padx=4)
            ttk.Button(
                row, text="勾选完成", width=9, command=lambda i=idx: self._check(i)
            ).pack(side="right", padx=4)

        for child in self.shot_box.winfo_children():
            child.destroy()
        missing = self.inst.missing_shots()
        if not missing:
            tk.Label(
                self.shot_box, text="✓ 关键步骤截图齐全。", bg=CARD, fg="#059669", font=(FONT, 9)
            ).pack(anchor="w", pady=4)
        else:
            tk.Label(
                self.shot_box,
                text="以下步骤没有截图（截图失败或未开启），可补图或写备注说明。",
                bg=CARD,
                fg="#b45309",
                font=(FONT, 9),
            ).pack(anchor="w", pady=(0, 4))
            for idx, step in enumerate(self.inst.steps):
                if not (step.checked and not step.shots and not step.shot_error):
                    continue
                row = tk.Frame(self.shot_box, bg=CARD)
                row.pack(fill="x", pady=2)
                tk.Label(row, text=f"{idx + 1}. {step.title}", bg=CARD, fg=INK, anchor="w").pack(side="left")
                ttk.Button(
                    row, text="补图 / 备注", command=lambda i=idx: self._manual(i)
                ).pack(side="right")

    def _check(self, idx: int) -> None:
        do_check(self.store, self.inst, idx)
        self._render_dynamic()

    def _skip(self, idx: int, var: tk.StringVar) -> None:
        reason = var.get().strip()
        if not reason:
            messagebox.showerror("需要原因", "跳过步骤必须填写原因。", parent=self)
            return
        self.inst.skip_step(idx, reason)
        self.store.save_instance(self.inst)
        self.store.log(self.inst.id, f"{idx + 1}.{self.inst.steps[idx].title}", "跳过", reason)
        self._render_dynamic()

    def _manual(self, idx: int) -> None:
        st = self.inst.steps[idx]
        filename = filedialog.askopenfilename(
            parent=self,
            title="选择要补的截图",
            filetypes=[("图片", "*.png *.jpg *.jpeg *.bmp *.webp"), ("全部文件", "*.*")],
        )
        if not filename:
            note = simpledialog.askstring(
                "截图说明", "没有补图，写一句说明也行：", parent=self
            )
            if note:
                st.note = (st.note + " " + note).strip()
                self.inst.touch()
                self.store.save_instance(self.inst)
            self._render_dynamic()
            return
        ok, name, err = capture.copy_manual(Path(filename), self.store.shot_dir(self.inst.id), st.id)
        if not ok:
            messagebox.showerror("补图失败", err, parent=self)
            return
        st.shots.append({"file": f"shots/{name}", "at": models.now_iso(), "manual": True})
        st.shot_error = ""
        self.inst.touch()
        self.store.save_instance(self.inst)
        self.store.log(self.inst.id, f"{idx + 1}.{st.title}", "手动补图", name)
        self._render_dynamic()

    def submit(self) -> None:
        unresolved = self.inst.unresolved()
        if unresolved:
            messagebox.showerror(
                "还不能提交",
                "以下步骤未完成，请勾选或填原因跳过：\n\n"
                + "\n".join(f"· {i + 1}. {s.title}" for i, s in enumerate(self.inst.steps) if not s.done),
                parent=self,
            )
            return
        if self.acc_vars and not all(v.get() for v in self.acc_vars):
            messagebox.showerror("验收清单未完成", "请逐项勾选验收清单。", parent=self)
            return
        acceptor = self.acceptor_var.get().strip()
        if not acceptor:
            messagebox.showerror("缺少验收人", "请填写验收人。", parent=self)
            return

        for item, var in zip(self.inst.acceptance, self.acc_vars):
            if var.get() and not item.checked:
                item.checked = True
                item.checked_at = models.now_iso()
        self.inst.acceptor = acceptor
        self.inst.accept_method = self.method_var.get()
        self.inst.rollback_status = self.rollback_var.get()
        self.inst.notes = {k: v.get().strip() for k, v in self.note_vars.items()}
        self.inst.status = "pending_accept"
        self.inst.finished_at = models.now_iso()
        self.inst.touch()
        self.store.save_instance(self.inst)
        self.store.log(
            self.inst.id,
            "实例",
            "提交验收",
            f"验收人 {acceptor}，回滚 {models.ROLLBACK_STATUS.get(self.inst.rollback_status, '')}",
        )
        self.destroy()
