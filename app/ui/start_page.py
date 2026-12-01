"""使用模式：选模板 → 使用确认页（字段表单 / 预览 / 开始）。"""
from __future__ import annotations

import tkinter as tk
from datetime import datetime
from tkinter import messagebox, ttk

from .. import models
from .common import ScrollFrame
from .theme import BG, BORDER, CARD, FONT, INK, MUTED, PRIMARY


class StartPage(ttk.Frame):
    def __init__(self, master: tk.Misc, app) -> None:
        super().__init__(master, style="Bg.TFrame")
        self.app = app
        self.store = app.store
        self.search_var = tk.StringVar()
        self.selected: models.Template | None = None
        self.container = tk.Frame(self, bg=BG)
        self.container.pack(fill="both", expand=True)
        self.show_list()

    def _clear(self) -> None:
        for child in self.container.winfo_children():
            child.destroy()

    # ==================================================================
    # 模板选择
    # ==================================================================
    def show_list(self) -> None:
        self._clear()
        header = tk.Frame(self.container, bg=BG)
        header.pack(fill="x", padx=28, pady=(24, 10))
        tk.Label(header, text="开始使用", bg=BG, fg=INK, font=(FONT, 20, "bold")).pack(anchor="w")
        tk.Label(
            header,
            text="选择一个模板，填写本次字段值，生成独立实例。",
            bg=BG,
            fg=MUTED,
            font=(FONT, 9),
        ).pack(anchor="w", pady=(4, 0))

        search = tk.Frame(self.container, bg=BG)
        search.pack(fill="x", padx=28, pady=(4, 10))
        tk.Label(search, text="搜索", bg=BG, fg=MUTED, font=(FONT, 9)).pack(side="left", padx=(0, 8))
        entry = ttk.Entry(search, textvariable=self.search_var, width=36)
        entry.pack(side="left")
        entry.bind("<KeyRelease>", lambda _e: self.refresh())
        ttk.Button(search, text="清空", command=lambda: (self.search_var.set(""), self.refresh())).pack(
            side="left", padx=8
        )

        body = tk.Frame(self.container, bg=BG)
        body.pack(fill="both", expand=True, padx=28, pady=(0, 20))
        body.columnconfigure(0, weight=3)
        body.columnconfigure(1, weight=2)
        body.rowconfigure(0, weight=1)

        table = tk.Frame(body, bg=CARD, highlightthickness=1, highlightbackground=BORDER)
        table.grid(row=0, column=0, sticky="nsew", padx=(0, 14))

        columns = ("name", "version", "steps", "used", "fav")
        self.tree = ttk.Treeview(table, columns=columns, show="headings", selectmode="browse")
        for key, text, width, anchor in (
            ("name", "模板名称", 280, "w"),
            ("version", "版本", 70, "center"),
            ("steps", "步骤", 60, "center"),
            ("used", "最近使用", 140, "center"),
            ("fav", "收藏", 60, "center"),
        ):
            self.tree.heading(key, text=text)
            self.tree.column(key, width=width, anchor=anchor, stretch=(key == "name"))
        vsb = ttk.Scrollbar(table, orient="vertical", command=self.tree.yview)
        self.tree.configure(yscrollcommand=vsb.set)
        vsb.pack(side="right", fill="y")
        self.tree.pack(side="left", fill="both", expand=True)
        self.tree.bind("<<TreeviewSelect>>", lambda _e: self._on_select())
        self.tree.bind("<Double-1>", lambda _e: self._on_use())

        self.preview = tk.Frame(body, bg=CARD, highlightthickness=1, highlightbackground=BORDER)
        self.preview.grid(row=0, column=1, sticky="nsew")

        self._templates: dict[str, models.Template] = {}
        self.refresh()

    def refresh(self) -> None:
        if not hasattr(self, "tree"):
            return
        query = self.search_var.get().strip().lower()
        self.tree.delete(*self.tree.get_children())
        self._templates = {}
        shown = 0
        for tpl in self.store.templates():
            if not tpl.enabled:
                continue
            text = f"{tpl.name} {' '.join(tpl.current.tags)}".lower()
            if query and query not in text:
                continue
            self._templates[tpl.id] = tpl
            self.tree.insert(
                "",
                "end",
                iid=tpl.id,
                values=(
                    tpl.name,
                    f"v{tpl.current.version}",
                    len(tpl.current.steps),
                    models.fmt_ts(tpl.last_used_at) or "—",
                    "★" if tpl.favorite else "",
                ),
            )
            shown += 1
        if shown and not self.tree.selection():
            first = self.tree.get_children()[0]
            self.tree.selection_set(first)
            self.tree.focus(first)
            self._on_select()
        elif not shown:
            self._render_empty_preview()

    def _on_select(self) -> None:
        sel = self.tree.selection()
        if not sel:
            return
        self.selected = self._templates.get(sel[0])
        if self.selected:
            self._render_preview(self.selected)

    def _render_empty_preview(self) -> None:
        for child in self.preview.winfo_children():
            child.destroy()
        tk.Label(
            self.preview,
            text="没有可用模板\n\n请先到「模板库」新建并启用模板。",
            bg=CARD,
            fg=MUTED,
            font=(FONT, 10),
            justify="center",
        ).pack(expand=True)

    def _render_preview(self, tpl: models.Template) -> None:
        for child in self.preview.winfo_children():
            child.destroy()
        v = tpl.current
        pad = {"padx": 18}
        top = tk.Frame(self.preview, bg=CARD)
        top.pack(fill="x", pady=(16, 0), **pad)
        tk.Label(top, text=v.name, bg=CARD, fg=INK, font=(FONT, 14, "bold"), anchor="w", justify="left").pack(
            anchor="w"
        )
        tk.Label(
            top,
            text=f"v{v.version} · {len(v.steps)} 步 · {len(v.fields)} 个字段"
            + (f" · {'，'.join(v.tags)}" if v.tags else ""),
            bg=CARD,
            fg=MUTED,
            font=(FONT, 9),
            anchor="w",
        ).pack(anchor="w", pady=(4, 0))

        if v.description:
            tk.Label(
                self.preview,
                text=v.description,
                bg=CARD,
                fg="#4b5563",
                font=(FONT, 9),
                wraplength=340,
                justify="left",
                anchor="w",
            ).pack(anchor="w", pady=(8, 0), **pad)

        tk.Label(self.preview, text="步骤", bg=CARD, fg=INK, font=(FONT, 10, "bold")).pack(
            anchor="w", pady=(14, 4), **pad
        )
        steps_text = tk.Text(
            self.preview,
            height=9,
            bg="#fbfbfd",
            fg=INK,
            font=(FONT, 9),
            relief="flat",
            bd=0,
            wrap="word",
            padx=8,
            pady=6,
        )
        for i, s in enumerate(v.steps, 1):
            steps_text.insert("end", f"{i}. {s.title}\n")
            if s.definition:
                steps_text.insert("end", f"    {s.definition}\n")
        steps_text.configure(state="disabled")
        steps_text.pack(fill="both", expand=True, padx=16, pady=(0, 8))

        if v.acceptance:
            tk.Label(
                self.preview,
                text=f"验收清单 {len(v.acceptance)} 项",
                bg=CARD,
                fg=MUTED,
                font=(FONT, 9),
            ).pack(anchor="w", padx=18)

        btns = tk.Frame(self.preview, bg=CARD)
        btns.pack(fill="x", padx=18, pady=14)
        ttk.Button(btns, text="收藏" if not tpl.favorite else "取消收藏", command=self._toggle_fav).pack(
            side="left"
        )
        ttk.Button(btns, text="使用此模板 →", style="Primary.TButton", command=self._on_use).pack(
            side="right"
        )

    def _toggle_fav(self) -> None:
        if not self.selected:
            return
        tpl = self.store.template(self.selected.id)
        if not tpl:
            return
        tpl.favorite = not tpl.favorite
        self.store.save_template(tpl)
        self.selected = tpl
        self.refresh()
        self._render_preview(tpl)

    def _on_use(self) -> None:
        if not self.selected:
            messagebox.showinfo("提示", "请先选择一个模板。", parent=self)
            return
        self.show_confirm(self.selected)

    # ==================================================================
    # 使用确认
    # ==================================================================
    def show_confirm(self, tpl: models.Template) -> None:
        self._clear()
        self.tpl = tpl
        self.version = tpl.current
        self.field_widgets: dict[str, dict] = {}

        top = tk.Frame(self.container, bg=BG)
        top.pack(fill="x", padx=24, pady=(18, 8))
        ttk.Button(top, text="← 重新选择模板", command=self.show_list).pack(side="left")
        tk.Label(
            top,
            text=f"使用确认 · {self.version.name} v{self.version.version}",
            bg=BG,
            fg=INK,
            font=(FONT, 16, "bold"),
        ).pack(side="left", padx=14)
        ttk.Button(top, text="开始执行 →", style="Primary.TButton", command=self._start).pack(side="right")

        body = tk.Frame(self.container, bg=BG)
        body.pack(fill="both", expand=True, padx=24, pady=(4, 16))
        body.columnconfigure(0, weight=3)
        body.columnconfigure(1, weight=2)
        body.rowconfigure(0, weight=1)

        scroll = ScrollFrame(body, bg=BG)
        scroll.grid(row=0, column=0, sticky="nsew", padx=(0, 14))
        form = scroll.body

        card1 = tk.Frame(form, bg=CARD, highlightthickness=1, highlightbackground=BORDER)
        card1.pack(fill="x", pady=(0, 10))
        tk.Label(card1, text="实例信息", bg=CARD, fg=INK, font=(FONT, 12, "bold")).pack(
            anchor="w", padx=16, pady=(14, 6)
        )
        inner = tk.Frame(card1, bg=CARD)
        inner.pack(fill="x", padx=16, pady=(0, 14))

        auto_name = f"{self.version.name}-{datetime.now().strftime('%m%d-%H%M')}"
        self.name_var = tk.StringVar(value=auto_name)
        self._entry_row(inner, "实例名 *", self.name_var)

        env_values = [x for x in self.version.environment.split("，") if x]
        env_row = tk.Frame(inner, bg=CARD)
        env_row.pack(fill="x", pady=4)
        tk.Label(env_row, text="环境", bg=CARD, fg="#374151", width=10, anchor="w").pack(side="left")
        self.env_var = tk.StringVar(value=env_values[0] if env_values else "")
        ttk.Combobox(env_row, textvariable=self.env_var, values=env_values).pack(
            side="left", fill="x", expand=True
        )

        self.operator_var = tk.StringVar()
        self.acceptor_var = tk.StringVar()
        self.rb_owner_var = tk.StringVar()
        self._entry_row(inner, "操作人", self.operator_var)
        self._entry_row(inner, "验收人", self.acceptor_var)
        self._entry_row(inner, "回滚负责人", self.rb_owner_var)

        self.shot_var = tk.BooleanVar(value=True)
        ttk.Checkbutton(
            inner, text="勾选步骤时静默截图（默认主屏）", variable=self.shot_var, style="Card.TCheckbutton"
        ).pack(anchor="w", pady=(6, 0))

        # 字段表单
        if self.version.fields:
            card2 = tk.Frame(form, bg=CARD, highlightthickness=1, highlightbackground=BORDER)
            card2.pack(fill="x", pady=(0, 10))
            tk.Label(card2, text="字段", bg=CARD, fg=INK, font=(FONT, 12, "bold")).pack(
                anchor="w", padx=16, pady=(14, 2)
            )
            tk.Label(
                card2,
                text="带 * 为必填；这些值会写进实例快照并渲染到步骤文本。",
                bg=CARD,
                fg=MUTED,
                font=(FONT, 9),
            ).pack(anchor="w", padx=16, pady=(0, 8))
            finner = tk.Frame(card2, bg=CARD)
            finner.pack(fill="x", padx=16, pady=(0, 14))
            for f in self.version.fields:
                self._field_row(finner, f)

        preview_card = tk.Frame(body, bg=CARD, highlightthickness=1, highlightbackground=BORDER)
        preview_card.grid(row=0, column=1, sticky="nsew")
        tk.Label(preview_card, text="渲染后的步骤", bg=CARD, fg=INK, font=(FONT, 12, "bold")).pack(
            anchor="w", padx=16, pady=(14, 4)
        )
        tk.Label(
            preview_card,
            text="开始后字段值锁定，不再随模板变化。",
            bg=CARD,
            fg=MUTED,
            font=(FONT, 9),
        ).pack(anchor="w", padx=16)
        self.preview_text = tk.Text(
            preview_card,
            bg="#fbfbfd",
            fg=INK,
            font=(FONT, 9),
            relief="flat",
            bd=0,
            wrap="word",
            padx=10,
            pady=8,
        )
        self.preview_text.pack(fill="both", expand=True, padx=16, pady=12)
        self.preview_text.configure(state="disabled")

        scroll.bind_wheel()
        self._bind_preview_updates()
        self._update_preview()

    def _entry_row(self, parent: tk.Misc, label: str, var: tk.StringVar) -> None:
        row = tk.Frame(parent, bg=CARD)
        row.pack(fill="x", pady=4)
        tk.Label(row, text=label, bg=CARD, fg="#374151", width=10, anchor="w").pack(side="left")
        entry = ttk.Entry(row, textvariable=var)
        entry.pack(side="left", fill="x", expand=True)

    def _field_row(self, parent: tk.Misc, f: models.FieldDef) -> None:
        row = tk.Frame(parent, bg=CARD)
        row.pack(fill="x", pady=5)
        label = f"{f.label} *" if f.required else f.label
        tk.Label(row, text=label, bg=CARD, fg="#374151", width=14, anchor="w").pack(anchor="w")
        if f.type == "select":
            var = tk.StringVar(value=f.default)
            widget = ttk.Combobox(row, textvariable=var, values=f.options, state="readonly")
            widget.pack(fill="x")
            widget.bind("<<ComboboxSelected>>", lambda _e: self._update_preview(), add="+")
            self.field_widgets[f.key] = {"type": "select", "var": var, "widget": widget, "def": f}
        elif f.type == "textarea":
            widget = tk.Text(
                row,
                height=3,
                font=(FONT, 10),
                relief="solid",
                bd=1,
                wrap="word",
                padx=6,
                pady=4,
                bg="#ffffff",
            )
            if f.default:
                widget.insert("1.0", f.default)
            widget.pack(fill="x")
            self.field_widgets[f.key] = {"type": "textarea", "var": None, "widget": widget, "def": f}
        else:
            var = tk.StringVar(value=f.default)
            widget = ttk.Entry(row, textvariable=var)
            widget.pack(fill="x")
            self.field_widgets[f.key] = {"type": "text", "var": var, "widget": widget, "def": f}

    def _bind_preview_updates(self) -> None:
        def hook(widget):
            widget.bind("<KeyRelease>", lambda _e: self._update_preview(), add="+")
            for child in widget.winfo_children():
                hook(child)

        hook(self.container)

    def _values(self) -> dict[str, str]:
        values: dict[str, str] = {}
        for key, item in self.field_widgets.items():
            if item["type"] == "textarea":
                value = item["widget"].get("1.0", "end").strip()
            else:
                value = (item["var"].get() or "").strip()
            values[key] = value
        return values

    def _update_preview(self) -> None:
        if not hasattr(self, "preview_text"):
            return
        values = self._values()
        rendered = models.render_steps(self.version, values)
        self.preview_text.configure(state="normal")
        self.preview_text.delete("1.0", "end")
        for i, step in enumerate(rendered, 1):
            self.preview_text.insert("end", f"{i}. {step['title']}\n")
            if step["definition"]:
                self.preview_text.insert("end", f"    {step['definition']}\n\n")
        if self.version.acceptance:
            self.preview_text.insert("end", "\n验收清单：\n")
            for item in self.version.acceptance:
                self.preview_text.insert("end", f"☐ {item}\n")
        self.preview_text.configure(state="disabled")

    def _start(self) -> None:
        values = self._values()
        missing = [f.label for f in models.missing_required(self.version, values)]
        if missing:
            messagebox.showerror(
                "无法开始", "以下必填字段还没填：\n\n" + "\n".join(f"· {m}" for m in missing), parent=self
            )
            return
        name = (self.name_var.get() or "").strip()
        if not name:
            messagebox.showerror("无法开始", "实例名不能为空。", parent=self)
            return

        rb_owner = (self.rb_owner_var.get() or "").strip()
        if not rb_owner and self.version.rollback_owner_field:
            rb_owner = (values.get(self.version.rollback_owner_field) or "").strip()

        inst = models.build_instance(
            self.tpl,
            self.version,
            values,
            instance_id=self.store.new_id("inst"),
            name=name,
            environment=(self.env_var.get() or "").strip(),
            operator=(self.operator_var.get() or "").strip(),
            acceptor=(self.acceptor_var.get() or "").strip(),
            rollback_owner=rb_owner,
            screenshot_enabled=bool(self.shot_var.get()),
        )
        self.store.save_instance(inst)
        self.store.log(
            inst.id, "实例", "创建", f"模板 {self.tpl.name} v{self.version.version}，共 {len(inst.steps)} 步"
        )
        fresh = self.store.template(self.tpl.id)
        if fresh:
            fresh.use_count = (fresh.use_count or 0) + 1
            fresh.last_used_at = models.now_iso()
            self.store.save_template(fresh)
        self.app.open_instance(inst.id)
