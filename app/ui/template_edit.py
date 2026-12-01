"""模板编辑页：基本信息 + 字段定义 + 步骤 + 验收 + 回滚，保存即新版本。"""
from __future__ import annotations

import re
import tkinter as tk
from tkinter import messagebox, ttk

from .. import models
from .common import ScrollFrame, section
from .theme import BG, BORDER, CARD, FONT, INK, MUTED

SPLIT_RE = re.compile(r"[,，、;；\s]+")


def _split(text: str) -> list[str]:
    return [x.strip() for x in SPLIT_RE.split(text or "") if x.strip()]


class TemplateEditPage(ttk.Frame):
    def __init__(self, master: tk.Misc, app, template_id: str | None) -> None:
        super().__init__(master, style="Bg.TFrame")
        self.app = app
        self.store = app.store
        self.template: models.Template | None = (
            self.store.template(template_id) if template_id else None
        )
        self.base: models.TemplateVersion | None = self.template.current if self.template else None
        self.field_rows: list[dict] = []
        self.step_rows: list[dict] = []
        self.accept_rows: list[dict] = []
        self._build()
        self._load()

    # ---- 骨架 -----------------------------------------------------------
    def _build(self) -> None:
        top = tk.Frame(self, bg=BG)
        top.pack(fill="x", padx=24, pady=(18, 10))

        ttk.Button(top, text="← 返回模板库", command=self.app.show_templates).pack(side="left")
        title_text = (
            f"编辑模板 · {self.base.name} v{self.base.version}" if self.base else "新建模板"
        )
        tk.Label(top, text=title_text, bg=BG, fg=INK, font=(FONT, 16, "bold")).pack(
            side="left", padx=14
        )
        ttk.Button(top, text="保存（生成新版本）", style="Primary.TButton", command=self.on_save).pack(
            side="right"
        )

        self.scroll = ScrollFrame(self, bg=BG)
        self.scroll.pack(fill="both", expand=True)
        body = self.scroll.body

        # 基本信息
        info = section(body, "基本信息", "名称必填；标签与适用环境用逗号分隔。")
        self.name_var = tk.StringVar()
        row = tk.Frame(info, bg=CARD)
        row.pack(fill="x", pady=4)
        tk.Label(row, text="名称", bg=CARD, fg="#374151", width=10, anchor="w").pack(side="left")
        ttk.Entry(row, textvariable=self.name_var).pack(side="left", fill="x", expand=True)

        tk.Label(info, text="说明", bg=CARD, fg="#374151", anchor="w").pack(anchor="w", pady=(10, 2))
        self.desc_text = self._text(info, 3)

        line2 = tk.Frame(info, bg=CARD)
        line2.pack(fill="x", pady=(10, 2))
        self.tags_var = tk.StringVar()
        self.env_var = tk.StringVar()
        tk.Label(line2, text="标签", bg=CARD, fg="#374151", width=10, anchor="w").pack(side="left")
        ttk.Entry(line2, textvariable=self.tags_var, width=30).pack(side="left", fill="x", expand=True)
        tk.Label(line2, text="适用环境", bg=CARD, fg="#374151", width=10, anchor="w").pack(
            side="left", padx=(14, 0)
        )
        ttk.Entry(line2, textvariable=self.env_var, width=26).pack(side="left", fill="x", expand=True)

        # 字段定义
        fields = section(body, "字段定义", "字段名用于 {占位符}，只能包含字母、数字、下划线或中文。")
        head = tk.Frame(fields, bg=CARD)
        head.pack(fill="x", pady=(0, 4))
        for text, width in (
            ("字段名", 14),
            ("显示名", 14),
            ("类型", 10),
            ("默认值", 14),
            ("选项（逗号分隔）", 20),
            ("必填", 6),
        ):
            tk.Label(head, text=text, bg=CARD, fg=MUTED, width=width, anchor="w", font=(FONT, 9)).pack(
                side="left", padx=2
            )
        self.fields_box = tk.Frame(fields, bg=CARD)
        self.fields_box.pack(fill="x")
        ttk.Button(fields, text="+ 添加字段", command=lambda: self._add_field_row(None)).pack(
            anchor="w", pady=(8, 0)
        )

        # 步骤
        steps = section(body, "步骤清单", "有序步骤；标题和完成定义都支持 {字段名} 占位。")
        self.steps_box = tk.Frame(steps, bg=CARD)
        self.steps_box.pack(fill="x")
        ttk.Button(steps, text="+ 添加步骤", command=lambda: self._add_step_row(None)).pack(
            anchor="w", pady=(8, 0)
        )

        # 验收
        acc = section(body, "验收清单", "部署后必须逐项确认的检查点。")
        self.accept_box = tk.Frame(acc, bg=CARD)
        self.accept_box.pack(fill="x")
        ttk.Button(acc, text="+ 添加验收项", command=lambda: self._add_accept_row(None)).pack(
            anchor="w", pady=(8, 0)
        )

        # 回滚
        rollback = section(body, "回滚信息", "回滚负责人可以绑定到某个字段，使用时自动带出。")
        tk.Label(rollback, text="回滚说明", bg=CARD, fg="#374151", anchor="w").pack(anchor="w")
        self.rollback_text = self._text(rollback, 3, pady=(2, 8))
        row3 = tk.Frame(rollback, bg=CARD)
        row3.pack(fill="x")
        tk.Label(row3, text="回滚负责人字段", bg=CARD, fg="#374151", width=16, anchor="w").pack(
            side="left"
        )
        self.owner_var = tk.StringVar(value="（不指定）")
        self.owner_combo = ttk.Combobox(row3, textvariable=self.owner_var, state="readonly", width=24)
        self.owner_combo.pack(side="left")

        bottom = tk.Frame(body, bg=BG)
        bottom.pack(fill="x", padx=24, pady=(4, 24))
        ttk.Button(bottom, text="保存（生成新版本）", style="Primary.TButton", command=self.on_save).pack(
            side="right"
        )

        self.scroll.bind_wheel()

    def _text(self, master: tk.Misc, height: int, pady=(2, 2)) -> tk.Text:
        wrap = tk.Frame(master, bg=CARD, highlightthickness=1, highlightbackground=BORDER)
        wrap.pack(fill="x", pady=pady)
        text = tk.Text(
            wrap,
            height=height,
            font=(FONT, 10),
            relief="flat",
            bd=0,
            wrap="word",
            padx=8,
            pady=6,
            bg="#ffffff",
            fg=INK,
        )
        text.pack(fill="x")
        return text

    # ---- 载入 -----------------------------------------------------------
    def _load(self) -> None:
        base = self.base
        if base:
            self.name_var.set(base.name)
            self.desc_text.insert("1.0", base.description)
            self.tags_var.set("，".join(base.tags))
            self.env_var.set(base.environment)
            self.rollback_text.insert("1.0", base.rollback_note)
            for f in base.fields:
                self._add_field_row(f)
            for s in base.steps:
                self._add_step_row(s)
            for a in base.acceptance:
                self._add_accept_row(a)
            if base.rollback_owner_field:
                self.owner_var.set(base.rollback_owner_field)
        else:
            self._add_step_row(None)
        self._refresh_owner_options()

    # ---- 行操作 ---------------------------------------------------------
    def _add_field_row(self, data: models.FieldDef | None) -> None:
        data = data or models.FieldDef()
        row = tk.Frame(self.fields_box, bg=CARD)
        row.pack(fill="x", pady=2)

        key = ttk.Entry(row, width=14)
        key.insert(0, data.key)
        key.pack(side="left", padx=2)

        label = ttk.Entry(row, width=14)
        label.insert(0, data.label)
        label.pack(side="left", padx=2)

        type_var = tk.StringVar(value=models.FIELD_TYPES.get(data.type, "单行文本"))
        type_combo = ttk.Combobox(
            row, textvariable=type_var, values=list(models.FIELD_TYPES.values()), state="readonly", width=9
        )
        type_combo.pack(side="left", padx=2)

        default = ttk.Entry(row, width=14)
        default.insert(0, data.default)
        default.pack(side="left", padx=2)

        options = ttk.Entry(row, width=20)
        options.insert(0, "，".join(data.options))
        options.pack(side="left", padx=2)

        required = tk.BooleanVar(value=data.required)
        ttk.Checkbutton(row, variable=required, style="Card.TCheckbutton").pack(side="left", padx=6)

        item = {
            "frame": row,
            "key": key,
            "label": label,
            "type": type_var,
            "default": default,
            "options": options,
            "required": required,
        }
        ttk.Button(
            row, text="删除", width=5, command=lambda it=item: self._remove_field(it)
        ).pack(side="left", padx=4)
        self.field_rows.append(item)
        self._refresh_owner_options()

    def _remove_field(self, item: dict) -> None:
        item["frame"].destroy()
        self.field_rows.remove(item)
        self._refresh_owner_options()

    def _add_step_row(self, data: models.StepDef | None, index: int | None = None) -> None:
        data = data or models.StepDef()
        row = tk.Frame(self.steps_box, bg=CARD)
        row.pack(fill="x", pady=2)
        row.columnconfigure(1, weight=3)
        row.columnconfigure(2, weight=4)

        idx = tk.Label(row, text="", bg=CARD, fg=MUTED, width=3, anchor="w")
        idx.grid(row=0, column=0, sticky="w")

        title = ttk.Entry(row)
        title.insert(0, data.title)
        title.grid(row=0, column=1, sticky="ew", padx=3)

        definition = ttk.Entry(row)
        definition.insert(0, data.definition)
        definition.grid(row=0, column=2, sticky="ew", padx=3)

        btns = tk.Frame(row, bg=CARD)
        btns.grid(row=0, column=3, sticky="e")
        item = {"frame": row, "index": idx, "title": title, "definition": definition}
        ttk.Button(btns, text="↑", width=3, command=lambda it=item: self._move_step(it, -1)).pack(
            side="left"
        )
        ttk.Button(btns, text="↓", width=3, command=lambda it=item: self._move_step(it, 1)).pack(
            side="left", padx=2
        )
        ttk.Button(btns, text="删除", width=5, command=lambda it=item: self._remove_step(it)).pack(
            side="left", padx=2
        )
        self.step_rows.append(item)
        self._renumber_steps()

    def _remove_step(self, item: dict) -> None:
        item["frame"].destroy()
        self.step_rows.remove(item)
        self._renumber_steps()

    def _move_step(self, item: dict, delta: int) -> None:
        i = self.step_rows.index(item)
        j = i + delta
        if not 0 <= j < len(self.step_rows):
            return
        self.step_rows[i], self.step_rows[j] = self.step_rows[j], self.step_rows[i]
        self._repack_steps()

    def _repack_steps(self) -> None:
        for item in self.step_rows:
            item["frame"].pack_forget()
        for item in self.step_rows:
            item["frame"].pack(fill="x", pady=2)
        self._renumber_steps()

    def _renumber_steps(self) -> None:
        for i, item in enumerate(self.step_rows, 1):
            item["index"].configure(text=f"{i}.")

    def _add_accept_row(self, text: str | None) -> None:
        row = tk.Frame(self.accept_box, bg=CARD)
        row.pack(fill="x", pady=2)
        entry = ttk.Entry(row)
        entry.insert(0, text or "")
        entry.pack(side="left", fill="x", expand=True, padx=2)
        item = {"frame": row, "entry": entry}
        ttk.Button(row, text="删除", width=5, command=lambda it=item: self._remove_accept(it)).pack(
            side="left", padx=2
        )
        self.accept_rows.append(item)

    def _remove_accept(self, item: dict) -> None:
        item["frame"].destroy()
        self.accept_rows.remove(item)

    def _refresh_owner_options(self) -> None:
        keys = [it["key"].get().strip() for it in self.field_rows if it["key"].get().strip()]
        self.owner_combo.configure(values=["（不指定）"] + keys)
        if self.owner_var.get() not in ("（不指定）",) + tuple(keys):
            self.owner_var.set("（不指定）")

    # ---- 保存 -----------------------------------------------------------
    def _collect(self) -> models.TemplateVersion:
        field_keys = []
        fields: list[models.FieldDef] = []
        for it in self.field_rows:
            key = it["key"].get().strip()
            field_keys.append(key)
            fields.append(
                models.FieldDef(
                    key=key,
                    label=it["label"].get().strip(),
                    type=models.FIELD_TYPE_KEYS.get(it["type"].get(), "text"),
                    default=it["default"].get().strip(),
                    required=bool(it["required"].get()),
                    options=_split(it["options"].get()),
                )
            )

        step_ids = [f"s{i}" for i in range(1, len(self.step_rows) + 1)]
        steps = [
            models.StepDef(
                id=step_ids[i],
                title=it["title"].get().strip(),
                definition=it["definition"].get().strip(),
            )
            for i, it in enumerate(self.step_rows)
        ]

        acceptance = [it["entry"].get().strip() for it in self.accept_rows if it["entry"].get().strip()]
        owner = self.owner_var.get().strip()
        owner = "" if owner == "（不指定）" else owner

        version_no = self.template.next_version_number() if self.template else 1
        return models.TemplateVersion(
            version=version_no,
            saved_at=models.now_iso(),
            name=self.name_var.get().strip(),
            description=self.desc_text.get("1.0", "end").strip(),
            tags=_split(self.tags_var.get()),
            environment="，".join(_split(self.env_var.get())),
            fields=fields,
            steps=steps,
            acceptance=acceptance,
            rollback_note=self.rollback_text.get("1.0", "end").strip(),
            rollback_owner_field=owner,
        )

    def on_save(self) -> None:
        version = self._collect()
        errors = models.validate_version(version)
        if version.rollback_owner_field and version.rollback_owner_field not in [
            f.key for f in version.fields
        ]:
            errors.append(f"回滚负责人字段「{version.rollback_owner_field}」不在字段定义中。")
        if errors:
            messagebox.showerror(
                "无法保存",
                "\n".join(f"· {e}" for e in errors),
                parent=self,
            )
            return

        if self.template is None:
            stamp = models.now_iso()
            self.template = models.Template(
                id=self.store.new_id("tpl"),
                enabled=True,
                created_at=stamp,
                updated_at=stamp,
            )
        self.template.add_version(version)
        self.store.save_template(self.template)
        messagebox.showinfo("已保存", f"已保存为 v{version.version}。", parent=self)
        self.app.show_templates()
