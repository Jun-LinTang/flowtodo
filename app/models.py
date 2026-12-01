"""数据模型：模板、版本、实例、步骤状态、校验与渲染。"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any

PLACEHOLDER_RE = re.compile(r"\{([^{}]+)\}")

FIELD_TYPES = {
    "text": "单行文本",
    "textarea": "多行文本",
    "select": "单选",
}
FIELD_TYPE_KEYS = {v: k for k, v in FIELD_TYPES.items()}

INSTANCE_STATUS = {
    "running": "进行中",
    "paused": "暂停",
    "blocked": "阻塞",
    "pending_accept": "待验收",
    "done": "已完成",
    "voided": "已作废",
}

STATUS_COLORS = {
    "running": "#2563eb",
    "paused": "#d97706",
    "blocked": "#dc2626",
    "pending_accept": "#7c3aed",
    "done": "#059669",
    "voided": "#6b7280",
}

ROLLBACK_STATUS = {
    "none": "未回滚",
    "rolled_back": "已回滚",
    "not_needed": "不需要",
}


def now_iso() -> str:
    return datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def fmt_ts(value: str | None) -> str:
    if not value:
        return ""
    return value[5:16] if len(value) >= 16 else value


# --------------------------------------------------------------------------
# 模板定义
# --------------------------------------------------------------------------

@dataclass
class FieldDef:
    key: str = ""
    label: str = ""
    type: str = "text"
    default: str = ""
    required: bool = False
    options: list[str] = field(default_factory=list)

    def to_dict(self) -> dict:
        return {
            "key": self.key,
            "label": self.label,
            "type": self.type,
            "default": self.default,
            "required": self.required,
            "options": list(self.options),
        }

    @classmethod
    def from_dict(cls, d: dict) -> "FieldDef":
        return cls(
            key=d.get("key", ""),
            label=d.get("label", ""),
            type=d.get("type", "text"),
            default=d.get("default", ""),
            required=bool(d.get("required", False)),
            options=list(d.get("options") or []),
        )


@dataclass
class StepDef:
    id: str = ""
    title: str = ""
    definition: str = ""

    def to_dict(self) -> dict:
        return {"id": self.id, "title": self.title, "definition": self.definition}

    @classmethod
    def from_dict(cls, d: dict) -> "StepDef":
        return cls(
            id=d.get("id", ""),
            title=d.get("title", ""),
            definition=d.get("definition", ""),
        )


@dataclass
class TemplateVersion:
    version: int = 1
    saved_at: str = ""
    name: str = ""
    description: str = ""
    tags: list[str] = field(default_factory=list)
    environment: str = ""
    fields: list[FieldDef] = field(default_factory=list)
    steps: list[StepDef] = field(default_factory=list)
    acceptance: list[str] = field(default_factory=list)
    rollback_note: str = ""
    rollback_owner_field: str = ""

    def to_dict(self) -> dict:
        return {
            "version": self.version,
            "saved_at": self.saved_at,
            "name": self.name,
            "description": self.description,
            "tags": list(self.tags),
            "environment": self.environment,
            "fields": [f.to_dict() for f in self.fields],
            "steps": [s.to_dict() for s in self.steps],
            "acceptance": list(self.acceptance),
            "rollback_note": self.rollback_note,
            "rollback_owner_field": self.rollback_owner_field,
        }

    @classmethod
    def from_dict(cls, d: dict) -> "TemplateVersion":
        return cls(
            version=int(d.get("version", 1)),
            saved_at=d.get("saved_at", ""),
            name=d.get("name", ""),
            description=d.get("description", ""),
            tags=list(d.get("tags") or []),
            environment=d.get("environment", ""),
            fields=[FieldDef.from_dict(x) for x in d.get("fields") or []],
            steps=[StepDef.from_dict(x) for x in d.get("steps") or []],
            acceptance=list(d.get("acceptance") or []),
            rollback_note=d.get("rollback_note", ""),
            rollback_owner_field=d.get("rollback_owner_field", ""),
        )


@dataclass
class Template:
    id: str = ""
    enabled: bool = True
    favorite: bool = False
    created_at: str = ""
    updated_at: str = ""
    last_used_at: str = ""
    use_count: int = 0
    versions: list[TemplateVersion] = field(default_factory=list)

    @property
    def current(self) -> TemplateVersion:
        return self.versions[-1]

    @property
    def name(self) -> str:
        return self.current.name if self.versions else ""

    def next_version_number(self) -> int:
        return (self.current.version + 1) if self.versions else 1

    def add_version(self, version: TemplateVersion) -> None:
        self.versions.append(version)
        self.updated_at = version.saved_at or now_iso()

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "enabled": self.enabled,
            "favorite": self.favorite,
            "created_at": self.created_at,
            "updated_at": self.updated_at,
            "last_used_at": self.last_used_at,
            "use_count": self.use_count,
            "versions": [v.to_dict() for v in self.versions],
        }

    @classmethod
    def from_dict(cls, d: dict) -> "Template":
        return cls(
            id=d.get("id", ""),
            enabled=bool(d.get("enabled", True)),
            favorite=bool(d.get("favorite", False)),
            created_at=d.get("created_at", ""),
            updated_at=d.get("updated_at", ""),
            last_used_at=d.get("last_used_at", ""),
            use_count=int(d.get("use_count", 0) or 0),
            versions=[TemplateVersion.from_dict(x) for x in d.get("versions") or []],
        )


def placeholders(text: str) -> set[str]:
    return {m.group(1).strip() for m in PLACEHOLDER_RE.finditer(text or "")}


def render(text: str, values: dict[str, Any]) -> str:
    def repl(m: re.Match) -> str:
        key = m.group(1).strip()
        if key in values:
            value = values.get(key)
            return "" if value is None else str(value)
        return m.group(0)

    return PLACEHOLDER_RE.sub(repl, text or "")


def validate_version(v: TemplateVersion) -> list[str]:
    errors: list[str] = []
    if not v.name.strip():
        errors.append("模板名称不能为空。")

    keys: list[str] = []
    for i, f in enumerate(v.fields, 1):
        key = f.key.strip()
        if not key:
            errors.append(f"字段 {i}：字段名不能为空。")
            continue
        if not re.fullmatch(r"[A-Za-z0-9_\u4e00-\u9fa5]+", key):
            errors.append(f"字段 {i}「{key}」：只能包含字母、数字、下划线或中文。")
        if key in keys:
            errors.append(f"字段名重复：{key}")
        keys.append(key)
        if not f.label.strip():
            errors.append(f"字段「{key}」：显示名不能为空。")
        if f.type == "select" and not [o for o in f.options if o.strip()]:
            errors.append(f"字段「{key}」：单选类型至少需要一个选项。")

    if not v.steps:
        errors.append("至少需要 1 个步骤。")

    for i, s in enumerate(v.steps, 1):
        if not s.title.strip():
            errors.append(f"步骤 {i}：标题不能为空。")
        for ph in sorted(placeholders(s.title) | placeholders(s.definition)):
            if ph not in keys:
                errors.append(f"步骤 {i} 引用了不存在的字段：{{{ph}}}")

    return errors


def missing_required(v: TemplateVersion, values: dict[str, Any]) -> list[FieldDef]:
    """返回仍为空白的必填字段。"""
    return [
        f
        for f in v.fields
        if f.required and not str(values.get(f.key, "") or "").strip()
    ]


def render_steps(v: TemplateVersion, values: dict[str, Any]) -> list[dict[str, str]]:
    return [
        {
            "id": s.id or f"s{i + 1}",
            "title": render(s.title, values),
            "definition": render(s.definition, values),
        }
        for i, s in enumerate(v.steps)
    ]


# --------------------------------------------------------------------------
# 实例
# --------------------------------------------------------------------------

@dataclass
class StepState:
    id: str
    title: str
    definition: str = ""
    checked: bool = False
    checked_at: str = ""
    skipped: bool = False
    skip_reason: str = ""
    shots: list[dict[str, Any]] = field(default_factory=list)
    shot_error: str = ""
    note: str = ""

    @property
    def done(self) -> bool:
        return self.checked or self.skipped

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "title": self.title,
            "definition": self.definition,
            "checked": self.checked,
            "checked_at": self.checked_at,
            "skipped": self.skipped,
            "skip_reason": self.skip_reason,
            "shots": list(self.shots),
            "shot_error": self.shot_error,
            "note": self.note,
        }

    @classmethod
    def from_dict(cls, d: dict) -> "StepState":
        return cls(
            id=d.get("id", ""),
            title=d.get("title", ""),
            definition=d.get("definition", ""),
            checked=bool(d.get("checked", False)),
            checked_at=d.get("checked_at", ""),
            skipped=bool(d.get("skipped", False)),
            skip_reason=d.get("skip_reason", ""),
            shots=list(d.get("shots") or []),
            shot_error=d.get("shot_error", ""),
            note=d.get("note", ""),
        )


@dataclass
class AcceptItem:
    text: str = ""
    checked: bool = False
    checked_at: str = ""

    def to_dict(self) -> dict:
        return {"text": self.text, "checked": self.checked, "checked_at": self.checked_at}

    @classmethod
    def from_dict(cls, d: dict) -> "AcceptItem":
        return cls(
            text=d.get("text", ""),
            checked=bool(d.get("checked", False)),
            checked_at=d.get("checked_at", ""),
        )


@dataclass
class PauseCard:
    at: str = ""
    where: str = ""
    next_action: str = ""
    dont_touch: str = ""
    resumed_at: str = ""

    def to_dict(self) -> dict:
        return {
            "at": self.at,
            "where": self.where,
            "next_action": self.next_action,
            "dont_touch": self.dont_touch,
            "resumed_at": self.resumed_at,
        }

    @classmethod
    def from_dict(cls, d: dict) -> "PauseCard":
        return cls(
            at=d.get("at", ""),
            where=d.get("where", ""),
            next_action=d.get("next_action", ""),
            dont_touch=d.get("dont_touch", ""),
            resumed_at=d.get("resumed_at", ""),
        )


@dataclass
class BlockCard:
    at: str = ""
    reason: str = ""
    waiting_for: str = ""
    next_action: str = ""
    resolved_at: str = ""

    def to_dict(self) -> dict:
        return {
            "at": self.at,
            "reason": self.reason,
            "waiting_for": self.waiting_for,
            "next_action": self.next_action,
            "resolved_at": self.resolved_at,
        }

    @classmethod
    def from_dict(cls, d: dict) -> "BlockCard":
        return cls(
            at=d.get("at", ""),
            reason=d.get("reason", ""),
            waiting_for=d.get("waiting_for", ""),
            next_action=d.get("next_action", ""),
            resolved_at=d.get("resolved_at", ""),
        )


@dataclass
class Interrupt:
    at: str = ""
    text: str = ""
    p0: bool = False
    done: bool = False

    def to_dict(self) -> dict:
        return {"at": self.at, "text": self.text, "p0": self.p0, "done": self.done}

    @classmethod
    def from_dict(cls, d: dict) -> "Interrupt":
        return cls(
            at=d.get("at", ""),
            text=d.get("text", ""),
            p0=bool(d.get("p0", False)),
            done=bool(d.get("done", False)),
        )


@dataclass
class Instance:
    id: str = ""
    name: str = ""
    template_id: str = ""
    template_name: str = ""
    template_version: int = 1
    status: str = "running"
    created_at: str = ""
    updated_at: str = ""
    finished_at: str = ""
    accepted_at: str = ""
    environment: str = ""
    operator: str = ""
    acceptor: str = ""
    rollback_owner: str = ""
    accept_method: str = ""
    screenshot_enabled: bool = True
    field_values: dict[str, Any] = field(default_factory=dict)
    steps: list[StepState] = field(default_factory=list)
    acceptance: list[AcceptItem] = field(default_factory=list)
    pauses: list[PauseCard] = field(default_factory=list)
    blocks: list[BlockCard] = field(default_factory=list)
    interrupts: list[Interrupt] = field(default_factory=list)
    rollback_status: str = "none"
    notes: dict[str, str] = field(default_factory=dict)
    void_reason: str = ""
    archived: bool = False

    # ---- 派生状态 -------------------------------------------------------
    @property
    def status_text(self) -> str:
        return INSTANCE_STATUS.get(self.status, self.status)

    @property
    def status_color(self) -> str:
        return STATUS_COLORS.get(self.status, "#6b7280")

    @property
    def done_count(self) -> int:
        return sum(1 for s in self.steps if s.done)

    @property
    def progress_text(self) -> str:
        return f"{self.done_count}/{len(self.steps)}"

    @property
    def next_step(self) -> StepState | None:
        for s in self.steps:
            if not s.done:
                return s
        return None

    @property
    def has_skipped(self) -> bool:
        return any(s.skipped for s in self.steps)

    @property
    def active_pause(self) -> PauseCard | None:
        for p in reversed(self.pauses):
            if not p.resumed_at:
                return p
        return None

    @property
    def active_block(self) -> BlockCard | None:
        for b in reversed(self.blocks):
            if not b.resolved_at:
                return b
        return None

    @property
    def readonly(self) -> bool:
        return self.archived or self.status in ("pending_accept", "done", "voided")

    def touch(self) -> None:
        self.updated_at = now_iso()

    # ---- 步骤操作 -------------------------------------------------------
    def check_step(self, index: int, shot: dict | None = None, error: str = "") -> StepState:
        st = self.steps[index]
        st.checked = True
        st.skipped = False
        st.skip_reason = ""
        st.checked_at = now_iso()
        if shot:
            st.shots.append(shot)
            st.shot_error = ""
        if error:
            st.shot_error = error
        self.touch()
        return st

    def uncheck_step(self, index: int) -> StepState:
        st = self.steps[index]
        st.checked = False
        st.checked_at = ""
        self.touch()
        return st

    def skip_step(self, index: int, reason: str) -> StepState:
        st = self.steps[index]
        st.skipped = True
        st.skip_reason = reason.strip()
        st.checked = False
        st.checked_at = ""
        self.touch()
        return st

    def unresolved(self) -> list[StepState]:
        return [s for s in self.steps if not s.done]

    def missing_shots(self) -> list[StepState]:
        return [s for s in self.steps if s.checked and not s.shots and not s.shot_error]

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "name": self.name,
            "template_id": self.template_id,
            "template_name": self.template_name,
            "template_version": self.template_version,
            "status": self.status,
            "created_at": self.created_at,
            "updated_at": self.updated_at,
            "finished_at": self.finished_at,
            "accepted_at": self.accepted_at,
            "environment": self.environment,
            "operator": self.operator,
            "acceptor": self.acceptor,
            "rollback_owner": self.rollback_owner,
            "accept_method": self.accept_method,
            "screenshot_enabled": self.screenshot_enabled,
            "field_values": dict(self.field_values),
            "steps": [s.to_dict() for s in self.steps],
            "acceptance": [a.to_dict() for a in self.acceptance],
            "pauses": [p.to_dict() for p in self.pauses],
            "blocks": [b.to_dict() for b in self.blocks],
            "interrupts": [i.to_dict() for i in self.interrupts],
            "rollback_status": self.rollback_status,
            "notes": dict(self.notes),
            "void_reason": self.void_reason,
            "archived": self.archived,
        }

    @classmethod
    def from_dict(cls, d: dict) -> "Instance":
        return cls(
            id=d.get("id", ""),
            name=d.get("name", ""),
            template_id=d.get("template_id", ""),
            template_name=d.get("template_name", ""),
            template_version=int(d.get("template_version", 1) or 1),
            status=d.get("status", "running"),
            created_at=d.get("created_at", ""),
            updated_at=d.get("updated_at", ""),
            finished_at=d.get("finished_at", ""),
            accepted_at=d.get("accepted_at", ""),
            environment=d.get("environment", ""),
            operator=d.get("operator", ""),
            acceptor=d.get("acceptor", ""),
            rollback_owner=d.get("rollback_owner", ""),
            accept_method=d.get("accept_method", ""),
            screenshot_enabled=bool(d.get("screenshot_enabled", True)),
            field_values=dict(d.get("field_values") or {}),
            steps=[StepState.from_dict(x) for x in d.get("steps") or []],
            acceptance=[AcceptItem.from_dict(x) for x in d.get("acceptance") or []],
            pauses=[PauseCard.from_dict(x) for x in d.get("pauses") or []],
            blocks=[BlockCard.from_dict(x) for x in d.get("blocks") or []],
            interrupts=[Interrupt.from_dict(x) for x in d.get("interrupts") or []],
            rollback_status=d.get("rollback_status", "none"),
            notes=dict(d.get("notes") or {}),
            void_reason=d.get("void_reason", ""),
            archived=bool(d.get("archived", False)),
        )


def build_instance(
    template: Template,
    version: TemplateVersion,
    field_values: dict[str, Any],
    *,
    instance_id: str,
    name: str,
    environment: str = "",
    operator: str = "",
    acceptor: str = "",
    rollback_owner: str = "",
    screenshot_enabled: bool = True,
) -> Instance:
    rendered = render_steps(version, field_values)
    steps = [StepState(id=r["id"], title=r["title"], definition=r["definition"]) for r in rendered]
    created = now_iso()
    return Instance(
        id=instance_id,
        name=name,
        template_id=template.id,
        template_name=version.name,
        template_version=version.version,
        status="running",
        created_at=created,
        updated_at=created,
        environment=environment,
        operator=operator,
        acceptor=acceptor,
        rollback_owner=rollback_owner,
        screenshot_enabled=screenshot_enabled,
        field_values=dict(field_values),
        steps=steps,
        acceptance=[AcceptItem(text=t) for t in version.acceptance if t.strip()],
    )
