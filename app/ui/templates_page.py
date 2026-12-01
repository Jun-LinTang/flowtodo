"""模板库页：列表 + 新建 / 复制 / 编辑 / 停用 / 收藏。"""
from __future__ import annotations

import copy
import tkinter as tk
from tkinter import messagebox, ttk

from .. import models
from .theme import BG, CARD, FONT, INK, MUTED


class TemplatesPage(ttk.Frame):
    def __init__(self, master: tk.Misc, app) -> None:
        super().__init__(master, style="Bg.TFrame")
        self.app = app
        self.store = app.store
        self._build()
        self.refresh()

    def _build(self) -> None:
        header = ttk.Frame(self, style="Bg.TFrame")
        header.pack(fill="x", padx=28, pady=(24, 10))

        left = ttk.Frame(header, style="Bg.TFrame")
        left.pack(side="left")
        ttk.Label(left, text="模板库", style="H1.TLabel").pack(anchor="w")
        self.count_label = ttk.Label(left, text="", style="Muted.TLabel")
        self.count_label.pack(anchor="w", pady=(4, 0))

        actions = ttk.Frame(header, style="Bg.TFrame")
        actions.pack(side="right", pady=6)
        ttk.Button(actions, text="新建模板", style="Primary.TButton", command=self.on_new).pack(
            side="left", padx=4
        )
        ttk.Button(actions, text="复制", command=self.on_duplicate).pack(side="left", padx=4)
        ttk.Button(actions, text="编辑", command=self.on_edit).pack(side="left", padx=4)
        ttk.Button(actions, text="停用 / 启用", command=self.on_toggle).pack(side="left", padx=4)
        ttk.Button(actions, text="收藏 / 取消", command=self.on_favorite).pack(side="left", padx=4)

        table = tk.Frame(self, bg=CARD, highlightthickness=1, highlightbackground="#e4e7ec")
        table.pack(fill="both", expand=True, padx=28, pady=(6, 12))

        columns = ("name", "version", "steps", "updated", "status", "fav", "uses")
        self.tree = ttk.Treeview(table, columns=columns, show="headings", selectmode="browse")
        headings = {
            "name": ("模板名称", 300, "w"),
            "version": ("当前版本", 90, "center"),
            "steps": ("步骤数", 70, "center"),
            "updated": ("最近修改", 150, "center"),
            "status": ("状态", 80, "center"),
            "fav": ("收藏", 60, "center"),
            "uses": ("使用次数", 80, "center"),
        }
        for key, (text, width, anchor) in headings.items():
            self.tree.heading(key, text=text)
            self.tree.column(key, width=width, anchor=anchor, stretch=(key == "name"))

        vsb = ttk.Scrollbar(table, orient="vertical", command=self.tree.yview)
        self.tree.configure(yscrollcommand=vsb.set)
        vsb.pack(side="right", fill="y")
        self.tree.pack(side="left", fill="both", expand=True)
        self.tree.bind("<Double-1>", lambda _e: self.on_edit())

        self.tree.tag_configure("disabled", foreground="#9aa1ad")

        footer = ttk.Label(
            self,
            text="保存模板即生成新版本；进行中的实例锁定旧版本，不受影响。双击行可直接编辑。",
            style="Muted.TLabel",
        )
        footer.pack(anchor="w", padx=28, pady=(0, 18))

    def refresh(self) -> None:
        self.tree.delete(*self.tree.get_children())
        templates = self.store.templates()
        for tpl in templates:
            version = tpl.current
            self.tree.insert(
                "",
                "end",
                iid=tpl.id,
                values=(
                    tpl.name,
                    f"v{version.version}",
                    len(version.steps),
                    models.fmt_ts(tpl.updated_at),
                    "启用" if tpl.enabled else "停用",
                    "★" if tpl.favorite else "",
                    tpl.use_count or 0,
                ),
                tags=() if tpl.enabled else ("disabled",),
            )
        self.count_label.configure(
            text=f"共 {len(templates)} 个模板 · 仅启用状态会出现在「开始使用」列表"
        )

    def _selected(self) -> models.Template | None:
        sel = self.tree.selection()
        if not sel:
            messagebox.showinfo("提示", "请先在列表中选择一个模板。", parent=self)
            return None
        tpl = self.store.template(sel[0])
        if tpl is None:
            messagebox.showwarning("提示", "模板读取失败，可能已被移动。", parent=self)
        return tpl

    def on_new(self) -> None:
        self.app.open_editor(None)

    def on_edit(self) -> None:
        tpl = self._selected()
        if tpl:
            self.app.open_editor(tpl.id)

    def on_duplicate(self) -> None:
        tpl = self._selected()
        if not tpl:
            return
        stamp = models.now_iso()
        new_tpl = models.Template(
            id=self.store.new_id("tpl"),
            enabled=True,
            favorite=False,
            created_at=stamp,
            updated_at=stamp,
        )
        cloned = copy.deepcopy(tpl.current)
        cloned.version = 1
        cloned.saved_at = stamp
        cloned.name = f"{cloned.name}（副本）"
        new_tpl.add_version(cloned)
        self.store.save_template(new_tpl)
        self.refresh()
        messagebox.showinfo("已复制", f"已创建「{cloned.name}」。", parent=self)

    def on_toggle(self) -> None:
        tpl = self._selected()
        if not tpl:
            return
        tpl.enabled = not tpl.enabled
        self.store.save_template(tpl)
        self.refresh()

    def on_favorite(self) -> None:
        tpl = self._selected()
        if not tpl:
            return
        tpl.favorite = not tpl.favorite
        self.store.save_template(tpl)
        self.refresh()
