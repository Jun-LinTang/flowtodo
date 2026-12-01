"""本地存储：用户数据目录、模板/实例 JSON、事件日志、截图与清理。"""
from __future__ import annotations

import json
import os
import shutil
import tempfile
import zipfile
from datetime import datetime
from pathlib import Path

from . import models

APP_DIR_NAME = "FlowTodo"


def data_root() -> Path:
    """用户数据目录，绝不写程序安装目录。"""
    override = os.environ.get("FLOWTODO_HOME")
    if override:
        return Path(override).expanduser().resolve()
    base = os.environ.get("LOCALAPPDATA") or os.environ.get("APPDATA")
    if base:
        return Path(base) / APP_DIR_NAME
    return Path.home() / f".{APP_DIR_NAME.lower()}"


def _now_stamp() -> str:
    return datetime.now().strftime("%Y%m%d-%H%M%S")


class Store:
    def __init__(self, root: Path | None = None) -> None:
        self.root = Path(root) if root else data_root()
        self.templates_dir = self.root / "templates"
        self.instances_dir = self.root / "instances"
        for d in (self.templates_dir, self.instances_dir):
            d.mkdir(parents=True, exist_ok=True)

    # ---- 基础读写 -------------------------------------------------------
    @staticmethod
    def _read_json(path: Path) -> dict | None:
        try:
            with path.open("r", encoding="utf-8") as fh:
                return json.load(fh)
        except (OSError, ValueError):
            return None

    @staticmethod
    def _write_json(path: Path, data: dict) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        fd, tmp = tempfile.mkstemp(dir=str(path.parent), suffix=".tmp")
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as fh:
                json.dump(data, fh, ensure_ascii=False, indent=2)
            os.replace(tmp, path)
        except BaseException:
            try:
                os.unlink(tmp)
            except OSError:
                pass
            raise

    def new_id(self, prefix: str) -> str:
        import secrets

        return f"{prefix}-{_now_stamp()}-{secrets.token_hex(2)}"

    # ---- 模板 -----------------------------------------------------------
    def template_path(self, template_id: str) -> Path:
        return self.templates_dir / template_id / "template.json"

    def templates(self) -> list[models.Template]:
        result: list[models.Template] = []
        for d in sorted(self.templates_dir.iterdir() if self.templates_dir.exists() else []):
            if not d.is_dir():
                continue
            data = self._read_json(d / "template.json")
            if not data:
                continue
            try:
                tpl = models.Template.from_dict(data)
            except (TypeError, ValueError):
                continue
            if tpl.versions:
                result.append(tpl)
        result.sort(key=lambda t: (t.favorite, t.updated_at or ""), reverse=True)
        return result

    def template(self, template_id: str) -> models.Template | None:
        data = self._read_json(self.template_path(template_id))
        if not data:
            return None
        tpl = models.Template.from_dict(data)
        return tpl if tpl.versions else None

    def save_template(self, template: models.Template) -> None:
        self._write_json(self.template_path(template.id), template.to_dict())

    # ---- 实例 -----------------------------------------------------------
    def instance_dir(self, instance_id: str) -> Path:
        return self.instances_dir / instance_id

    def instance_path(self, instance_id: str) -> Path:
        return self.instance_dir(instance_id) / "instance.json"

    def shot_dir(self, instance_id: str) -> Path:
        d = self.instance_dir(instance_id) / "shots"
        d.mkdir(parents=True, exist_ok=True)
        return d

    def new_shot_path(self, instance_id: str, step_id: str) -> Path:
        stamp = datetime.now().strftime("%H%M%S")
        path = self.shot_dir(instance_id) / f"{step_id}_{stamp}.png"
        n = 2
        while path.exists():
            path = self.shot_dir(instance_id) / f"{step_id}_{stamp}-{n}.png"
            n += 1
        return path

    def save_instance(self, inst: models.Instance) -> None:
        self.instance_dir(inst.id).mkdir(parents=True, exist_ok=True)
        self._write_json(self.instance_path(inst.id), inst.to_dict())

    def instance(self, instance_id: str) -> models.Instance | None:
        data = self._read_json(self.instance_path(instance_id))
        return models.Instance.from_dict(data) if data else None

    def instances(self) -> list[models.Instance]:
        result: list[models.Instance] = []
        if not self.instances_dir.exists():
            return result
        for d in self.instances_dir.iterdir():
            if not d.is_dir():
                continue
            data = self._read_json(d / "instance.json")
            if not data:
                continue
            try:
                result.append(models.Instance.from_dict(data))
            except (TypeError, ValueError):
                continue
        result.sort(key=lambda i: i.created_at or "", reverse=True)
        return result

    # ---- 事件日志 -------------------------------------------------------
    def log_path(self, instance_id: str) -> Path:
        return self.instance_dir(instance_id) / "events.log"

    def log(self, instance_id: str, step: str, action: str, result: str = "") -> None:
        path = self.log_path(instance_id)
        path.parent.mkdir(parents=True, exist_ok=True)
        line = f"{models.now_iso()}\t{step}\t{action}\t{result}\n"
        with path.open("a", encoding="utf-8") as fh:
            fh.write(line)

    def events(self, instance_id: str) -> list[str]:
        path = self.log_path(instance_id)
        if not path.exists():
            return []
        try:
            return [ln for ln in path.read_text(encoding="utf-8").splitlines() if ln.strip()]
        except OSError:
            return []

    # ---- 报告 -----------------------------------------------------------
    def report_path(self, instance_id: str) -> Path:
        return self.instance_dir(instance_id) / "report.md"

    def write_report(self, inst: models.Instance, text: str) -> Path:
        path = self.report_path(inst.id)
        path.write_text(text, encoding="utf-8")
        return path

    # ---- 清理 -----------------------------------------------------------
    def archive_shot(self, instance_id: str) -> Path | None:
        """把某个实例的截图打包成 shots.zip 并删除原图，返回 zip 路径。"""
        shots = self.instance_dir(instance_id) / "shots"
        if not shots.exists():
            return None
        files = [p for p in shots.iterdir() if p.is_file() and p.suffix.lower() != ".zip"]
        if not files:
            return None
        zip_path = self.instance_dir(instance_id) / "shots.zip"
        with zipfile.ZipFile(zip_path, "a", zipfile.ZIP_DEFLATED) as zf:
            existing = set(zf.namelist())
            for p in files:
                if p.name not in existing:
                    zf.write(p, arcname=p.name)
                p.unlink(missing_ok=True)
        return zip_path

    def delete_instance(self, instance_id: str) -> None:
        shutil.rmtree(self.instance_dir(instance_id), ignore_errors=True)

    def storage_size(self) -> int:
        total = 0
        for p in self.root.rglob("*"):
            try:
                if p.is_file():
                    total += p.stat().st_size
            except OSError:
                continue
        return total
