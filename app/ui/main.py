"""主窗口：侧边导航 + 页面路由 + 数据清理入口。"""
from __future__ import annotations

import os
import tkinter as tk
from pathlib import Path
from tkinter import messagebox, ttk

from .. import __version__
from ..storage import Store
from .theme import (
    BG,
    BORDER,
    CARD,
    FONT,
    INK,
    MUTED,
    PRIMARY,
    SIDEBAR,
    SIDEBAR_ACTIVE,
    SIDEBAR_HOVER,
    setup_style,
)


def _fmt_size(num: int) -> str:
    value = float(num)
    for unit in ("B", "KB", "MB", "GB"):
        if value < 1024 or unit == "GB":
            return f"{value:.0f} {unit}" if unit == "B" else f"{value:.1f} {unit}"
        value /= 1024
    return f"{value:.1f} GB"


class App(tk.Tk):
    def __init__(self, store: Store) -> None:
        super().__init__()
        self.store = store
        self.page: tk.Widget | None = None
        self._nav: dict[str, tk.Button] = {}
        self._active_key: str | None = None

        self.title("流程待办栏 · 纯本地")
        self.configure(bg=BG)
        self.minsize(1100, 720)
        self._center(1280, 840)
        setup_style(self)

        self._build_sidebar()
        self.content = tk.Frame(self, bg=BG)
        self.content.pack(side="left", fill="both", expand=True)

        self.show_templates()

    # ---- 布局 -----------------------------------------------------------
    def _center(self, width: int, height: int) -> None:
        sw = self.winfo_screenwidth()
        sh = self.winfo_screenheight()
        x = max(0, (sw - width) // 2)
        y = max(0, (sh - height) // 2 - 20)
        self.geometry(f"{width}x{height}+{x}+{y}")

    def _build_sidebar(self) -> None:
        side = tk.Frame(self, bg=SIDEBAR, width=212)
        side.pack(side="left", fill="y")
        side.pack_propagate(False)

        tk.Label(
            side, text="流程待办栏", bg=SIDEBAR, fg="#ffffff", font=(FONT, 15, "bold")
        ).pack(anchor="w", padx=20, pady=(26, 2))
        tk.Label(
            side, text="本地存储 · 全程留痕", bg=SIDEBAR, fg="#8b96ab", font=(FONT, 9)
        ).pack(anchor="w", padx=20, pady=(0, 24))

        self._nav_button(side, "templates", "  模板库", self.show_templates)
        self._nav_button(side, "start", "  开始使用", self.show_start)
        self._nav_button(side, "instances", "  实例列表", self.show_instances)

        bottom = tk.Frame(side, bg=SIDEBAR)
        bottom.pack(side="bottom", fill="x", pady=(0, 16))
        tk.Frame(bottom, bg="#2a3140", height=1).pack(fill="x", padx=16, pady=(0, 10))
        self._flat_button(bottom, "数据与清理", self.open_cleanup)
        self._flat_button(bottom, "打开数据目录", self.open_data_dir)
        tk.Label(
            bottom,
            text=f"v{__version__} · {self.store.root}",
            bg=SIDEBAR,
            fg="#727d92",
            font=(FONT, 8),
            wraplength=176,
            justify="left",
        ).pack(anchor="w", padx=20, pady=(8, 0))

    def _nav_button(self, parent: tk.Frame, key: str, text: str, command) -> None:
        btn = tk.Button(
            parent,
            text=text,
            command=command,
            anchor="w",
            padx=14,
            pady=11,
            bd=0,
            relief="flat",
            bg=SIDEBAR,
            fg="#c7cfdf",
            activebackground=SIDEBAR_ACTIVE,
            activeforeground="#ffffff",
            font=(FONT, 10),
            cursor="hand2",
        )
        btn.pack(fill="x", padx=10, pady=1)
        btn.bind(
            "<Enter>",
            lambda _e, k=key: btn.configure(bg=SIDEBAR_ACTIVE if self._active_key == k else SIDEBAR_HOVER),
        )
        btn.bind(
            "<Leave>",
            lambda _e, k=key: btn.configure(bg=SIDEBAR_ACTIVE if self._active_key == k else SIDEBAR),
        )
        self._nav[key] = btn

    def _flat_button(self, parent: tk.Frame, text: str, command) -> None:
        btn = tk.Button(
            parent,
            text=text,
            command=command,
            anchor="w",
            padx=20,
            pady=6,
            bd=0,
            relief="flat",
            bg=SIDEBAR,
            fg="#aeb8ca",
            activebackground=SIDEBAR_HOVER,
            activeforeground="#ffffff",
            font=(FONT, 9),
            cursor="hand2",
        )
        btn.pack(fill="x")

    def _set_nav(self, key: str | None) -> None:
        self._active_key = key
        for k, btn in self._nav.items():
            active = k == key
            btn.configure(bg=SIDEBAR_ACTIVE if active else SIDEBAR, fg="#ffffff" if active else "#c7cfdf")

    def _set_page(self, page: tk.Widget, nav_key: str | None) -> None:
        if self.page is not None:
            self.page.destroy()
        self.page = page
        page.pack(fill="both", expand=True)
        self._set_nav(nav_key)

    # ---- 页面路由 -------------------------------------------------------
    def show_templates(self) -> None:
        from .templates_page import TemplatesPage

        self._set_page(TemplatesPage(self.content, self), "templates")

    def show_start(self) -> None:
        from .start_page import StartPage

        self._set_page(StartPage(self.content, self), "start")

    def show_instances(self) -> None:
        from .instances_page import InstancesPage

        self._set_page(InstancesPage(self.content, self), "instances")

    def open_instance(self, instance_id: str) -> None:
        from .instance_page import InstancePage

        self._set_page(InstancePage(self.content, self, instance_id), None)

    def open_editor(self, template_id: str | None) -> None:
        from .template_edit import TemplateEditPage

        self._set_page(TemplateEditPage(self.content, self, template_id), "templates")

    # ---- 数据目录 -------------------------------------------------------
    def open_data_dir(self) -> None:
        try:
            os.startfile(str(self.store.root))
        except OSError as exc:
            messagebox.showerror("打开失败", str(exc), parent=self)

    def open_cleanup(self) -> None:
        CleanupDialog(self)


class CleanupDialog(tk.Toplevel):
    def __init__(self, app: App) -> None:
        super().__init__(app)
        self.app = app
        self.store = app.store
        self.title("数据与清理")
        self.configure(bg=BG)
        self.geometry("660x560")
        self.transient(app)
        self.grab_set()
        self.keep_var = tk.IntVar(value=20)

        pad = {"padx": 24}
        tk.Label(
            self, text="存储位置", bg=BG, fg=INK, font=(FONT, 13, "bold")
        ).pack(anchor="w", pady=(20, 4), **pad)
        tk.Label(
            self,
            text=str(self.store.root),
            bg=BG,
            fg=MUTED,
            font=(FONT, 9),
            wraplength=590,
            justify="left",
        ).pack(anchor="w", **pad)

        self.size_label = tk.Label(self, text="", bg=BG, fg=MUTED, font=(FONT, 9))
        self.size_label.pack(anchor="w", pady=(2, 14), **pad)

        line = tk.Frame(self, bg=BORDER, height=1)
        line.pack(fill="x", padx=24, pady=6)

        tk.Label(
            self, text="保留最近 N 次实例", bg=BG, fg=INK, font=(FONT, 11, "bold")
        ).pack(anchor="w", pady=(12, 2), **pad)
        tk.Label(
            self,
            text="超出 N 次的旧实例才会被压缩截图或删除；这些操作不会影响最近使用的实例。",
            bg=BG,
            fg=MUTED,
            font=(FONT, 9),
            wraplength=590,
            justify="left",
        ).pack(anchor="w", **pad)

        row = tk.Frame(self, bg=BG)
        row.pack(anchor="w", pady=10, **pad)
        ttk.Spinbox(row, from_=1, to=500, textvariable=self.keep_var, width=8).pack(side="left")
        tk.Label(row, text="次", bg=BG, fg=INK, font=(FONT, 10)).pack(side="left", padx=6)

        tk.Label(
            self,
            text="压缩：把旧实例的截图打包成 shots.zip，删除原图，报告与日志保留。",
            bg=BG,
            fg=MUTED,
            font=(FONT, 9),
            wraplength=590,
            justify="left",
        ).pack(anchor="w", **pad)
        tk.Label(
            self,
            text="删除：彻底移除超出 N 次、且已完成/已作废的实例目录，需要两次确认。",
            bg=BG,
            fg=MUTED,
            font=(FONT, 9),
            wraplength=590,
            justify="left",
        ).pack(anchor="w", pady=(2, 14), **pad)

        btns = tk.Frame(self, bg=BG)
        btns.pack(fill="x", padx=24, pady=4)
        ttk.Button(btns, text="压缩旧截图", command=self.on_compress).pack(side="left")
        ttk.Button(btns, text="删除旧实例", style="Danger.TButton", command=self.on_delete).pack(
            side="left", padx=8
        )
        ttk.Button(btns, text="打开目录", command=self.app.open_data_dir).pack(side="left")
        ttk.Button(btns, text="关闭", command=self.destroy).pack(side="right")

        self.refresh()

    def refresh(self) -> None:
        try:
            size = self.store.storage_size()
        except OSError:
            size = 0
        insts = self.store.instances()
        self.size_label.configure(text=f"共 {len(insts)} 个实例 · 占用约 {_fmt_size(size)}")

    def _split(self) -> tuple[list, list]:
        keep = max(1, int(self.keep_var.get() or 1))
        insts = sorted(self.store.instances(), key=lambda i: i.created_at or "", reverse=True)
        return insts[:keep], insts[keep:]

    def on_compress(self) -> None:
        _recent, olds = self._split()
        targets = [i for i in olds if i.status in ("done", "voided", "pending_accept")]
        if not targets:
            messagebox.showinfo("没有可压缩的实例", "超出保留数量的旧实例不存在。", parent=self)
            return
        if not messagebox.askyesno(
            "确认压缩", f"将压缩 {len(targets)} 个旧实例的截图并删除原图，是否继续？", parent=self
        ):
            return
        count = 0
        for inst in targets:
            if self.store.archive_shot(inst.id):
                count += 1
        self.refresh()
        messagebox.showinfo("完成", f"已压缩 {count} 个实例的截图。", parent=self)

    def on_delete(self) -> None:
        _recent, olds = self._split()
        targets = [i for i in olds if i.status in ("done", "voided")]
        if not targets:
            messagebox.showinfo("没有可删除的实例", "没有超出保留数量且已结束的实例。", parent=self)
            return
        if not messagebox.askyesno(
            "第一次确认",
            f"将删除 {len(targets)} 个旧实例（含截图、日志、报告），删除后无法恢复。",
            parent=self,
        ):
            return
        if not messagebox.askyesno(
            "第二次确认",
            "确认彻底删除这些实例目录吗？此操作不可撤销。",
            icon="warning",
            parent=self,
        ):
            return
        for inst in targets:
            self.store.delete_instance(inst.id)
        self.refresh()
        messagebox.showinfo("完成", f"已删除 {len(targets)} 个实例。", parent=self)
