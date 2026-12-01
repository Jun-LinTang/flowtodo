"""实例列表：按状态分组、只读查看、作废、导出报告。"""
from __future__ import annotations

import tkinter as tk
from tkinter import messagebox, ttk

from .. import models, report
from .theme import BG, BORDER, CARD, FONT, INK, MUTED


class InstancesPage(ttk.Frame):
    def __init__(self, master: tk.Misc, app) -> None:
        super().__init__(master, style="Bg.TFrame")
        self.app = app
        self.store = app.store
        self._build()
        self.refresh()

    def _build(self) -> None:
        header = tk.Frame(self, bg=BG)
        header.pack(fill="x", padx=28, pady=(24, 10))
        tk.Label(header, text="实例列表", bg=BG, fg=INK, font=(FONT, 20, "bold")).pack(anchor="w")
        self.count_label = tk.Label(header, text="", bg=BG, fg=MUTED, font=(FONT, 9))
        self.count_label.pack(anchor="w", pady=(4, 0))

        actions = tk.Frame(header, bg=BG)
        actions.pack(side="right", pady=4)
        ttk.Button(actions, text="打开", style="Primary.TButton", command=self.on_open).pack(
            side="left", padx=4
        )
        ttk.Button(actions, text="导出报告", command=self.on_export).pack(side="left", padx=4)
        ttk.Button(actions, text="作废", style="Danger.TButton", command=self.on_void).pack(
            side="left", padx=4
        )
        ttk.Button(actions, text="刷新", command=self.refresh).pack(side="left", padx=4)

        table = tk.Frame(self, bg=CARD, highlightthickness=1, highlightbackground=BORDER)
        table.pack(fill="both", expand=True, padx=28, pady=(6, 12))

        columns = ("name", "template", "version", "status", "progress", "created", "updated")
        self.tree = ttk.Treeview(table, columns=columns, show="tree headings", selectmode="browse")
        self.tree.column("#0", width=110, stretch=False)
        self.tree.heading("#0", text="分组")
        for key, text, width, anchor in (
            ("name", "实例名", 300, "w"),
            ("template", "模板", 220, "w"),
            ("version", "版本", 70, "center"),
            ("status", "状态", 90, "center"),
            ("progress", "进度", 80, "center"),
            ("created", "创建时间", 150, "center"),
            ("updated", "更新时间", 150, "center"),
        ):
            self.tree.heading(key, text=text)
            self.tree.column(key, width=width, anchor=anchor, stretch=(key in ("name", "template")))

        vsb = ttk.Scrollbar(table, orient="vertical", command=self.tree.yview)
        self.tree.configure(yscrollcommand=vsb.set)
        vsb.pack(side="right", fill="y")
        self.tree.pack(side="left", fill="both", expand=True)
        self.tree.bind("<Double-1>", lambda _e: self.on_open())

        ttk.Label(
            self,
            text="历史实例以当时锁定的模板版本展示；已完成/已作废的实例只读。",
            style="Muted.TLabel",
        ).pack(anchor="w", padx=28, pady=(0, 18))

    def refresh(self) -> None:
        self.tree.delete(*self.tree.get_children())
        insts = self.store.instances()
        groups = [
            ("进行中", [i for i in insts if i.status in ("running", "paused", "blocked")]),
            ("待验收", [i for i in insts if i.status == "pending_accept"]),
            ("已完成", [i for i in insts if i.status == "done"]),
            ("已作废", [i for i in insts if i.status == "voided"]),
        ]
        for title, items in groups:
            parent = self.tree.insert("", "end", text=f"{title}（{len(items)}）", open=True)
            for inst in items:
                self.tree.insert(
                    parent,
                    "end",
                    iid=inst.id,
                    values=(
                        inst.name,
                        inst.template_name,
                        f"v{inst.template_version}",
                        inst.status_text,
                        inst.progress_text,
                        inst.created_at,
                        inst.updated_at,
                    ),
                    tags=("voided",) if inst.status == "voided" else (),
                )
        self.tree.tag_configure("voided", foreground="#9aa1ad")
        self.count_label.configure(text=f"共 {len(insts)} 个实例 · 双击可打开")

    def _selected(self) -> models.Instance | None:
        sel = self.tree.selection()
        if not sel:
            messagebox.showinfo("提示", "请先选择一个实例。", parent=self)
            return None
        inst = self.store.instance(sel[0])
        if inst is None:
            messagebox.showwarning("提示", "实例读取失败。", parent=self)
        return inst

    def on_open(self) -> None:
        sel = self.tree.selection()
        if not sel:
            messagebox.showinfo("提示", "请先选择一个实例。", parent=self)
            return
        if not self.store.instance(sel[0]):
            messagebox.showwarning("提示", "实例读取失败。", parent=self)
            return
        self.app.open_instance(sel[0])

    def on_export(self) -> None:
        inst = self._selected()
        if not inst:
            return
        text = report.report_markdown(inst, self.store.instance_dir(inst.id))
        path = self.store.write_report(inst, text)
        self.store.log(inst.id, "实例", "导出报告", str(path))
        messagebox.showinfo("报告已导出", f"已写入：\n{path}", parent=self)

    def on_void(self) -> None:
        inst = self._selected()
        if not inst:
            return
        if inst.status == "voided":
            messagebox.showinfo("提示", "该实例已经作废。", parent=self)
            return
        if not messagebox.askyesno(
            "作废实例",
            f"确认作废「{inst.name}」？\n作废后只能只读查看，记录与截图保留。",
            parent=self,
        ):
            return
        if not messagebox.askyesno("二次确认", "再次确认作废？此操作不可撤销。", icon="warning", parent=self):
            return
        inst.status = "voided"
        inst.void_reason = "手动作废"
        inst.archived = True
        inst.touch()
        self.store.save_instance(inst)
        self.store.log(inst.id, "实例", "作废", "手动作废")
        self.refresh()
